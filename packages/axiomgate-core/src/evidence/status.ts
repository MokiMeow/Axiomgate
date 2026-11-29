import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

import {
  ApprovalRequestRecordSchema,
  HookDecisionEventSchema,
  loadMissionSnapshot,
  type ApprovalRequestRecord,
  type HookDecisionEvent,
} from "../guard/index.js";
import type { MissionContract } from "../mission/index.js";
import { missionDirectory } from "../runtime/mission-files.js";
import { checkCapturedOutputs } from "./captured-output.js";
import { EvidenceSchema, isPatchPilotCommand, type Evidence } from "./evidence.js";
import {
  assemblePermissionQuads,
  completionGate,
  type CompletionGateResult,
} from "./verdict.js";
import { readWaivers } from "./waivers.js";

function readJsonLines(path: string): unknown[] {
  if (!existsSync(path)) return [];
  return readFileSync(path, "utf8")
    .split(/\r?\n/u)
    .filter((line) => line.trim().length > 0)
    .map((line) => JSON.parse(line) as unknown);
}

export function readStoredEvidence(missionDir: string): Evidence[] {
  return readJsonLines(join(missionDir, "events.jsonl")).flatMap((value) => {
    const parsed = EvidenceSchema.safeParse(value);
    return parsed.success ? [parsed.data] : [];
  });
}

export function readStoredHookEvents(missionDir: string): HookDecisionEvent[] {
  return readJsonLines(join(missionDir, "events.jsonl")).flatMap((value) => {
    const parsed = HookDecisionEventSchema.safeParse(value);
    return parsed.success ? [parsed.data] : [];
  });
}

export function readApprovalRecords(missionDir: string): ApprovalRequestRecord[] {
  const directory = join(missionDir, "approvals");
  if (!existsSync(directory)) return [];
  return readdirSync(directory)
    .filter((name) => /^act_[A-Za-z0-9_-]+\.json$/u.test(name))
    .sort()
    .map((name) =>
      ApprovalRequestRecordSchema.parse(
        JSON.parse(readFileSync(join(directory, name), "utf8")),
      ),
    );
}

export interface MissionStatus {
  readonly missionDir: string;
  readonly contract: MissionContract;
  readonly currentRevision: string;
  readonly evidence: readonly Evidence[];
  readonly gate: CompletionGateResult;
}

export interface LoadMissionStatusOptions {
  readonly currentRevision: string;
}

export interface MissionSummary {
  readonly id: string;
  readonly objective: string;
  readonly boundary: MissionContract["intentBoundary"];
  readonly gate: CompletionGateResult["outcome"];
}

export function listMissionSummaries(
  projectPath: string,
  options: LoadMissionStatusOptions,
): MissionSummary[] {
  const root = join(projectPath, ".axiomgate", "missions");
  if (!existsSync(root)) return [];
  return readdirSync(root, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && /^msn_[A-Za-z0-9_-]+$/u.test(entry.name))
    .map((entry) => {
      const status = loadMissionStatus(projectPath, entry.name, options);
      return {
        id: status.contract.id,
        objective: status.contract.objective,
        boundary: status.contract.intentBoundary,
        gate: status.gate.outcome,
      };
    })
    .sort((left, right) => left.id.localeCompare(right.id));
}

export function loadMissionStatus(
  projectPath: string,
  missionId: string,
  options: LoadMissionStatusOptions,
): MissionStatus {
  const missionDir = missionDirectory(projectPath, missionId);
  const loaded = loadMissionSnapshot(missionDir);
  if (loaded.status === "INVALID") {
    throw new Error(`Cannot load mission status: ${loaded.reason}`);
  }
  // Keep the raw store and archived receipts intact. In live status and newly
  // generated receipts, explicitly record the unknown outcome of an old scan
  // that exited successfully without establishing lockfile coverage.
  const scopedEvidence = readStoredEvidence(missionDir).filter(
    (record) => record.source !== "command" || record.command !== "gitleaks version",
  ).map((record): Evidence => {
    if (record.checkKind === "secret.scan") return record;
    if (record.source === "command" &&
        (record.command.startsWith("gitleaks detect ") || record.command === "builtin-secret-scan --diff")) {
      return { ...record, checkKind: "secret.scan" };
    }
    if (record.dependencyScan === undefined && record.exitCode === 0 &&
        isPatchPilotCommand(record.command)) {
      return { ...record, dependencyScan: { status: "UNKNOWN", scanConfidence: "unknown" } };
    }
    return record;
  });
  const evidence = checkCapturedOutputs(projectPath, missionId, options.currentRevision, scopedEvidence);
  const approvals = readApprovalRecords(missionDir);
  const quads = assemblePermissionQuads(
    loaded.snapshot.contract,
    approvals.map((record) => record.request),
    approvals.flatMap((record) => record.approval === null ? [] : [record.approval]),
    readStoredHookEvents(missionDir),
    evidence,
    options.currentRevision,
  );
  return {
    missionDir,
    contract: loaded.snapshot.contract,
    currentRevision: options.currentRevision,
    evidence,
    gate: completionGate(
      loaded.snapshot.contract,
      evidence,
      options.currentRevision,
      { waivers: readWaivers(missionDir), permissionQuads: quads },
    ),
  };
}
