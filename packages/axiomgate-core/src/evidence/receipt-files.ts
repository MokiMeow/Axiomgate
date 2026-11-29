import { createHash } from "node:crypto";
import {
  appendFileSync,
  existsSync,
  lstatSync,
  mkdirSync,
  readFileSync,
} from "node:fs";
import { join, resolve } from "node:path";

import {
  loadMissionSnapshot,
  runCommand,
  type CommandRunner,
} from "../guard/index.js";
import {
  PersistedReasoningEffortSchema,
  stableStringify,
  toDisplayReasoningEffort,
} from "../mission/index.js";
import { missionDirectory } from "../runtime/mission-files.js";
import { publishTextFile } from "../runtime/local-state-file.js";
import { readVerificationFindings } from "../verification/findings-store.js";
import type { BuildReceipt } from "./build-receipt.js";
import {
  createBuildReceipt,
  renderReceiptMarkdown,
  verifyReceiptDocument,
  type ReceiptVerificationResult,
} from "./receipt.js";
import {
  loadMissionStatus,
  readApprovalRecords,
} from "./status.js";

function readJsonLines(path: string): Record<string, unknown>[] {
  if (!existsSync(path)) return [];
  return readFileSync(path, "utf8")
    .split(/\r?\n/u)
    .filter((line) => line.trim().length > 0)
    .map((line) => JSON.parse(line) as Record<string, unknown>);
}

function nonnegative(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0
    ? Math.floor(value)
    : 0;
}

function modelUsage(
  missionDir: string,
  contract: BuildReceipt["contract"],
): BuildReceipt["modelUsage"] {
  return readJsonLines(join(missionDir, "ledger.jsonl")).map((entry) => {
    const usage = typeof entry.usage === "object" && entry.usage !== null
      ? entry.usage as Record<string, unknown>
      : {};
    const model = typeof entry.model === "string" ? entry.model : "UNKNOWN";
    const parsedEffort = PersistedReasoningEffortSchema.safeParse(entry.effort);
    const effort = parsedEffort.success
      ? toDisplayReasoningEffort(parsedEffort.data)
      : "medium";
    const role = entry.role === "verifier" ? "verify" : undefined;
    const planned = contract.modelPlan.find(
      (phase) =>
        phase.model === model &&
        toDisplayReasoningEffort(phase.effort) === effort,
    );
    return {
      phase: role ?? planned?.phase ?? "observed",
      model,
      effort,
      tokens: {
        input: nonnegative(usage.input_tokens),
        output: nonnegative(usage.output_tokens),
        reasoning: nonnegative(usage.reasoning_output_tokens),
      },
    };
  });
}

function observedTotal(usage: BuildReceipt["modelUsage"]): number {
  return usage.reduce(
    (total, entry) => total + entry.tokens.input + entry.tokens.output,
    0,
  );
}

function commandValue(
  runner: CommandRunner,
  command: string,
  args: readonly string[],
  cwd: string,
): string {
  const result = runner(command, args, { cwd, timeoutMs: 15_000 });
  return result.status === "SUCCESS" && result.stdout.trim().length > 0
    ? result.stdout.trim()
    : "UNKNOWN";
}

export interface GenerateReceiptOptions {
  readonly currentRevision: string;
  readonly now?: () => Date;
  readonly runner?: CommandRunner;
}

export function generateReceipt(
  projectPath: string,
  missionId: string,
  options: GenerateReceiptOptions,
): BuildReceipt {
  const workspace = resolve(projectPath);
  const missionDir = missionDirectory(workspace, missionId);
  const loaded = loadMissionSnapshot(missionDir);
  if (loaded.status === "INVALID") {
    throw new Error(`Cannot generate receipt: ${loaded.reason}`);
  }
  const status = loadMissionStatus(workspace, missionId, {
    currentRevision: options.currentRevision,
  });
  const runner = options.runner ?? runCommand;
  const usage = modelUsage(missionDir, loaded.snapshot.contract);
  const approvalRecords = readApprovalRecords(missionDir);
  const actions = status.gate.permissionQuads.map((quad) => {
    const approvalRecord = approvalRecords.find(
      (record) => record.request.id === quad.actionRequestId && record.request.rawCommandHash === quad.commandHash,
    );
    return {
      request: approvalRecord?.request ?? null,
      approval: approvalRecord?.approval ?? null,
      permissionQuad: quad,
    };
  });
  const limitations = [
    "Receipt integrity is hash-chained but unsigned; offline verification proves internal consistency, not publisher authenticity.",
    ...(status.gate.permissionQuads.some((quad) => quad.actionRequestId === undefined)
      ? ["Non-approval hook events do not persist a full ActionRequest; their receipt action retains the hook-derived permission quad with a null request."]
      : []),
    ...(status.evidence.some((record) => record.command.startsWith("builtin-secret-scan"))
      ? ["Secret verification used the labelled built-in diff heuristic because gitleaks was unavailable."]
      : []),
    ...status.gate.permissionMismatches.map(
      (mismatch) => `Permission observation mismatch: ${mismatch}`,
    ),
  ];
  return createBuildReceipt({
    contract: loaded.snapshot.contract,
    repo: {
      remote: commandValue(runner, "git", ["remote", "get-url", "origin"], workspace),
      branch: commandValue(runner, "git", ["branch", "--show-current"], workspace),
      commit: options.currentRevision,
    },
    identities: {
      github: loaded.snapshot.identity.githubLogin.status === "RESOLVED"
        ? loaded.snapshot.identity.githubLogin.value
        : "UNKNOWN",
      vercel: loaded.snapshot.identity.vercelUser.status === "RESOLVED"
        ? loaded.snapshot.identity.vercelUser.value
        : "UNKNOWN",
    },
    modelUsage: usage,
    capacityLedger: {
      estimated: {
        reservePercent: loaded.snapshot.contract.budgetPolicy?.reservePercent ?? "UNKNOWN",
      },
      actual: { totalTokens: observedTotal(usage) },
      sourceLabels: { estimated: "contract", actual: "observed" },
    },
    actions,
    gate: status.gate,
    findings: readVerificationFindings(missionDir, missionId),
    evidence: status.evidence,
    limitations,
    generatedAt: (options.now ?? (() => new Date()))().toISOString(),
  });
}

export type ReceiptFormat = "json" | "md";

function receiptDigest(contents: string | Buffer): string {
  return createHash("sha256").update(contents).digest("hex");
}

function publishReceiptArchive(archivePath: string, contents: string): void {
  const existing = lstatSync(archivePath, { throwIfNoEntry: false });
  if (existing === undefined) {
    // Concurrent exports to this digest path publish the same bytes.
    publishTextFile(archivePath, contents);
    return;
  }
  if (!existing.isFile() || !readFileSync(archivePath).equals(Buffer.from(contents, "utf8"))) {
    throw new Error("Existing receipt archive differs from the expected file bytes.");
  }
}

export function writeMissionReceipt(
  projectPath: string,
  missionId: string,
  format: ReceiptFormat,
  options: GenerateReceiptOptions,
): { readonly path: string; readonly archivePath: string; readonly receipt: BuildReceipt; readonly sha256: string } {
  const receipt = generateReceipt(projectPath, missionId, options);
  const workspace = resolve(projectPath);
  const directory = join(workspace, "evidence");
  const archiveDirectory = join(workspace, ".axiomgate", "receipts");
  const path = join(directory, `${missionId}-receipt.${format}`);
  const contents = format === "json"
    ? `${stableStringify(receipt)}\n`
    : renderReceiptMarkdown(receipt);
  const sha256 = receiptDigest(contents);
  const archivePath = join(archiveDirectory, `${sha256}.${format}`);
  mkdirSync(archiveDirectory, { recursive: true });
  publishReceiptArchive(archivePath, contents);
  mkdirSync(directory, { recursive: true });
  publishTextFile(path, contents);
  appendFileSync(
    join(missionDirectory(workspace, missionId), "events.jsonl"),
    `${JSON.stringify({
      type: "proof.completed",
      ts: receipt.generatedAt,
      missionId,
      outcome: receipt.outcome,
      criteriaCount: receipt.criteria.filter((criterion) => criterion.verdict === "PASS" || criterion.verdict === "WAIVED").length,
      chainHead: receipt.evidenceChainHead,
      message: `Build Receipt generated with ${receipt.outcome}`,
      outputRef: archivePath,
    })}\n`,
    "utf8",
  );
  return { path, archivePath, receipt, sha256 };
}

export function verifyReceiptFile(
  path: string,
  expectedSha256?: string,
): ReceiptVerificationResult & { readonly sha256: string } {
  if (expectedSha256 !== undefined && !/^[0-9a-f]{64}$/iu.test(expectedSha256)) {
    throw new Error("Expected SHA-256 must contain 64 hexadecimal digits");
  }
  const contents = readFileSync(resolve(path));
  const sha256 = receiptDigest(contents);
  if (expectedSha256 !== undefined && sha256 !== expectedSha256.toLowerCase()) {
    return { valid: false, checks: [], errors: ["Receipt file SHA-256 does not match the expected digest"], sha256 };
  }
  const result = verifyReceiptDocument(contents.toString("utf8"));
  return {
    ...result,
    sha256,
    checks: expectedSha256 === undefined ? result.checks : ["expected file SHA-256", ...result.checks],
  };
}
