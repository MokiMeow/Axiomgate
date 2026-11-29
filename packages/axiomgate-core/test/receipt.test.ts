import { createHash } from "node:crypto";
import {
  appendFileSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import {
  buildEvidenceChain,
  compareReceiptFiles,
  completionGate,
  createBuildReceipt,
  createMission,
  generateReceipt,
  hashContract,
  parseReceiptDocument,
  renderReceiptMarkdown,
  verifyBuildReceipt,
  verifyReceiptDocument,
  verifyReceiptFile,
  writeMissionReceipt,
  type BuildReceipt,
  type Evidence,
  type IdentityReport,
  type MissionContract,
} from "../src/index.js";

const HASH_A = `sha256:${"a".repeat(64)}` as const;
const HASH_B = `sha256:${"b".repeat(64)}` as const;
const REVISION = "WORKTREE:abc123";

function contract(): MissionContract {
  const value: MissionContract = {
    id: "msn_receipt",
    version: 1,
    hash: HASH_A,
    objective: "Produce offline proof",
    projectProfileId: "fixture",
    intentBoundary: "MODIFY_LOCAL",
    acceptanceCriteria: [
      {
        id: "criterion_test",
        statement: "Tests pass",
        risk: "high",
        evidenceTypes: ["test"],
        verdict: "UNVERIFIED",
        evidenceIds: [],
      },
    ],
    constraints: [],
    nonGoals: [],
    actionPolicy: [{ action: "verification.run", decision: "ALLOW" }],
    modelPlan: [
      {
        phase: "build",
        model: "gpt-5.6-sol",
        effort: "high",
        rationale: "primary implementation",
      },
    ],
    status: "ACTIVE",
    createdAt: "2026-07-15T18:00:00.000Z",
    updatedAt: "2026-07-15T18:00:00.000Z",
  };
  return { ...value, hash: hashContract(value) };
}

function evidence(id = "ev_test"): Evidence {
  return {
    id,
    missionId: "msn_receipt",
    criterionId: "criterion_test",
    source: "command",
    command: "npm test",
    exitCode: 0,
    outputHash: HASH_B,
    outputRef: ".axiomgate/test.log",
    capturedAt: "2026-07-15T18:01:00.000Z",
    freshForCommit: REVISION,
    label: "LIVE",
    redacted: true,
  };
}

function receipt(
  records: Evidence[] = [evidence()],
  mission = contract(),
  options?: Parameters<typeof completionGate>[3],
): BuildReceipt {
  return createBuildReceipt({
    contract: mission,
    repo: {
      remote: "https://github.com/MokiMeow/fixture.git",
      branch: "main",
      commit: REVISION,
    },
    identities: { github: "MokiMeow", vercel: "UNKNOWN" },
    modelUsage: [
      {
        phase: "build",
        model: "gpt-5.6-sol",
        effort: "high",
        tokens: { input: 10, output: 5, reasoning: 2 },
      },
    ],
    capacityLedger: {
      estimated: { reservePercent: 20 },
      actual: { totalTokens: 15 },
      sourceLabels: { actual: "observed" },
    },
    actions: [],
    gate: completionGate(mission, records, REVISION, options),
    findings: [],
    evidence: records,
    limitations: [],
    generatedAt: "2026-07-15T18:02:00.000Z",
  });
}

describe("Build Receipt projection", () => {
  it("verifies legacy waivers offline and rejects a changed bound scope", () => {
    const mission = contract();
    const waiver = {
      criterionId: "criterion_test",
      reason: "Fixture review",
      approver: "reviewer",
      riskAccepted: "Fixture risk accepted",
      ts: "2026-07-15T18:00:00.000Z",
    };
    const historic = receipt([], mission, { waivers: [waiver], allowLegacyUnboundWaivers: true });
    expect(historic.outcome).toBe("COMPLETE");
    expect(verifyBuildReceipt(historic).valid).toBe(true);

    const bound = { ...waiver, scope: { revision: REVISION, contractHash: mission.hash } };
    const current = receipt([], mission, { waivers: [bound] });
    expect(verifyBuildReceipt(current).valid).toBe(true);
    expect(verifyBuildReceipt({ ...current, waivers: [{ ...bound, scope: { ...bound.scope, revision: "other" } }] }))
      .toMatchObject({ valid: false, errors: expect.arrayContaining(["A waiver refers to a different revision or mission contract"]) });
  });
  it("is deterministic for identical stored inputs and contains no model finding prose", () => {
    const first = receipt();
    expect(receipt()).toEqual(first);
    expect(first.outcome).toBe("COMPLETE");
    expect(JSON.stringify(first)).not.toContain("model said this is fine");
    expect(verifyBuildReceipt(first)).toMatchObject({ valid: true });
  });

  it("deterministically projects fixture event files and omits advisory model prose", () => {
    const workspace = mkdtempSync(join(tmpdir(), "axiomgate-receipt-files-"));
    try {
      const capturedAt = "2026-07-15T18:00:00.000Z";
      const identity: IdentityReport = {
        githubLogin: { status: "RESOLVED", value: "MokiMeow", source: "gh api user", confidence: "HIGH", capturedAt },
        gitRemotes: { status: "RESOLVED", value: [], source: "git remote -v", confidence: "HIGH", capturedAt },
        vercelUser: { status: "UNAVAILABLE", source: "vercel whoami", reason: "not configured", capturedAt },
        vercelProject: { status: "UNAVAILABLE", source: ".vercel/project.json", reason: "not configured", capturedAt },
      };
      const created = createMission(
        workspace,
        {
          objective: "Project a stored receipt",
          criteria: [
            { id: "c_test", statement: "Tests pass", risk: "high", evidenceTypes: ["test"] },
            { id: "c_scan", statement: "Scan passes", risk: "high", evidenceTypes: ["security_scan"] },
            { id: "c_secret", statement: "Secrets pass", risk: "high", evidenceTypes: ["secret_scan"] },
          ],
        },
        {
          id: "msn_stored_receipt",
          hookConfigOptions: { cliEntryPath: join(workspace, "cli.js"), nodePath: process.execPath },
          resolveIdentity: () => identity,
        },
      );
      const stored = [
        { ...evidence("ev_test"), missionId: created.contract.id, criterionId: "c_test" },
        { ...evidence("ev_scan"), missionId: created.contract.id, criterionId: "c_scan", command: "npx patchpilot scan ." },
        { ...evidence("ev_secret"), missionId: created.contract.id, criterionId: "c_secret", command: "builtin-secret-scan --diff" },
      ];
      for (const record of stored) {
        appendFileSync(join(created.missionDir, "events.jsonl"), `${JSON.stringify(record)}\n`, "utf8");
      }
      appendFileSync(
        join(created.missionDir, "ledger.jsonl"),
        `${JSON.stringify({ model: "gpt-5.6-sol", effort: "high", role: "builder", usage: { input_tokens: 10, output_tokens: 5, reasoning_output_tokens: 2 } })}\n`,
        "utf8",
      );
      writeFileSync(
        join(created.missionDir, "findings.json"),
        JSON.stringify([{ criterionId: "c_test", verdict: "concern", concern: "model said this is fine" }]),
        "utf8",
      );
      const runner = ((command: string, args: readonly string[]) => ({
        command,
        args,
        status: "SUCCESS" as const,
        exitCode: 0,
        stdout: args.includes("--show-current") ? "main\n" : "https://github.com/MokiMeow/fixture.git\n",
        stderr: "",
        durationMs: 1,
      }));
      const options = {
        currentRevision: REVISION,
        now: () => new Date("2026-07-15T18:02:00.000Z"),
        runner,
      };

      const first = generateReceipt(workspace, created.contract.id, options);
      expect(generateReceipt(workspace, created.contract.id, options)).toEqual(first);
      expect(first.outcome).toBe("INCOMPLETE");
      expect(first.evidenceRecords.find(({ record }) => record.id === "ev_scan")?.record).toMatchObject({
        exitCode: 0, dependencyScan: { status: "UNKNOWN", scanConfidence: "unknown" },
      });
      expect(verifyBuildReceipt(first).valid).toBe(true);
      expect(first.findings).toEqual([]);
      expect(JSON.stringify(first)).not.toContain("model said this is fine");
      const before = writeMissionReceipt(workspace, created.contract.id, "json", options);
      expect(before.receipt).toEqual(first);

      appendFileSync(join(created.missionDir, "events.jsonl"), `${JSON.stringify({
        ...stored[1], id: "ev_scan_rerun", capturedAt: "2026-07-15T18:01:00.000Z",
        dependencyScan: { status: "PASS", scanConfidence: "lockfile" },
      })}\n`, "utf8");
      const rerun = generateReceipt(workspace, created.contract.id, options);
      expect(rerun.outcome).toBe("COMPLETE");
      expect(verifyBuildReceipt(rerun).valid).toBe(true);

      const after = writeMissionReceipt(workspace, created.contract.id, "json", options);
      expect(after.path).toBe(before.path);
      expect(after.archivePath).not.toBe(before.archivePath);
      expect(verifyReceiptFile(before.archivePath, before.sha256)).toMatchObject({ valid: true });
      expect(verifyReceiptFile(after.archivePath, after.sha256)).toMatchObject({ valid: true });
      expect(verifyReceiptFile(after.path, after.sha256)).toMatchObject({ valid: true });
      expect(compareReceiptFiles(before.archivePath, after.archivePath)).toMatchObject({
        baseline: { outcome: "INCOMPLETE" },
        candidate: { outcome: "COMPLETE" },
      });
      const markdown = writeMissionReceipt(workspace, created.contract.id, "md", options);
      expect(markdown.archivePath).toMatch(/\.md$/u);
      expect(verifyReceiptFile(markdown.archivePath, markdown.sha256)).toMatchObject({ valid: true });
      expect(writeMissionReceipt(workspace, created.contract.id, "json", options).archivePath)
        .toBe(after.archivePath);
      expect(readFileSync(join(created.missionDir, "events.jsonl"), "utf8"))
        .toContain(JSON.stringify({ outputRef: before.archivePath }).slice(1, -1));

      writeFileSync(after.archivePath, "manually edited archived bytes", "utf8");
      expect(() => writeMissionReceipt(workspace, created.contract.id, "json", options))
        .toThrow("Existing receipt archive differs");
      expect(readFileSync(after.archivePath, "utf8")).toBe("manually edited archived bytes");
      expect(verifyReceiptFile(after.path, after.sha256)).toMatchObject({ valid: true });
    } finally {
      rmSync(workspace, { recursive: true, force: true });
    }
  });

  it("renders a readable Markdown receipt with an offline-verifiable canonical payload", () => {
    const value = receipt();
    const markdown = renderReceiptMarkdown(value);
    expect(markdown).toContain("# AxiomGate Build Receipt");
    expect(markdown).toContain("| criterion_test | PASS | ev_test |");
    expect(markdown).toContain("| build | gpt-5.6-sol | High | 15 |");
    expect(parseReceiptDocument(markdown)).toEqual(value);
    expect(verifyReceiptDocument(markdown)).toMatchObject({ valid: true });
  });

  it("continues to verify a prior receipt that stored the legacy low label", () => {
    const value = structuredClone(receipt());
    value.contract.modelPlan[0]!.effort = "low";
    value.contract.hash = hashContract(value.contract);
    value.contractHash = value.contract.hash;
    value.modelUsage[0]!.effort = "low";

    expect(parseReceiptDocument(JSON.stringify(value))).toEqual(value);
    expect(verifyBuildReceipt(value)).toMatchObject({ valid: true });
  });
});

describe("evidence chain and offline receipt verification", () => {
  it("reads historical receipts whose successful scan predated coverage signals", () => {
    const mission = contract();
    mission.acceptanceCriteria[0]!.evidenceTypes = ["dependency_scan"];
    mission.hash = hashContract(mission);
    const legacy = { ...evidence(), command: "npx patchpilot-cli@0.1.3 scan . --json" };
    const historical = receipt([legacy], mission, { allowLegacyUnscopedDependencyEvidence: true });
    expect(historical.outcome).toBe("COMPLETE");
    expect(verifyBuildReceipt(historical).valid).toBe(true);
  });

  it("rejects a current receipt claiming clean dependency proof from direct-only coverage", () => {
    const mission = contract();
    mission.acceptanceCriteria[0]!.evidenceTypes = ["dependency_scan"];
    mission.hash = hashContract(mission);
    const record = {
      ...evidence(), command: "npx patchpilot-cli@0.1.3 scan . --json",
      dependencyScan: { status: "PASS", scanConfidence: "direct_manifest_only" } as const,
    };
    const current = receipt([record], mission);
    expect(current.outcome).toBe("INCOMPLETE");
    expect(verifyBuildReceipt(current).valid).toBe(true);
    current.criteria[0]!.verdict = "PASS";
    current.outcome = "COMPLETE";
    expect(verifyBuildReceipt(current).valid).toBe(false);
  });

  it("preserves offline verification of historical secret discovery records", () => {
    const mission = contract();
    mission.acceptanceCriteria[0]!.evidenceTypes = ["secret_scan"];
    mission.hash = hashContract(mission);
    const historical = receipt([{ ...evidence(), command: "gitleaks version" }], mission);
    expect(historical.outcome).toBe("COMPLETE");
    expect(verifyBuildReceipt(historical).valid).toBe(true);
  });

  it("retains offline interpretation of older receipts before secret scope was recorded", () => {
    const mission = contract();
    mission.acceptanceCriteria[0]!.evidenceTypes = ["security_scan", "secret_scan"];
    mission.hash = hashContract(mission);
    const earlier = receipt([
      { ...evidence(), command: "npx patchpilot-cli@0.1.3 scan . --json",
        dependencyScan: { status: "UNKNOWN", scanConfidence: "direct_manifest_only" } },
      { ...evidence("ev_legacy_gitleaks"), command: "gitleaks detect --source ." },
    ], mission);
    expect(earlier.outcome).toBe("COMPLETE");
    expect(verifyBuildReceipt(earlier).valid).toBe(true);
  });

  it("rejects a passing receipt when a later attempt of the same check failed", () => {
    const rerun = { ...evidence(), id: "ev_failed_rerun", exitCode: 1, capturedAt: "2026-07-15T18:03:00.000Z" };
    const receiptWithRerun = receipt([evidence(), rerun]);
    expect(receiptWithRerun.outcome).toBe("INCOMPLETE");
    expect(verifyBuildReceipt(receiptWithRerun).valid).toBe(true);
    receiptWithRerun.outcome = "COMPLETE";
    receiptWithRerun.criteria[0]!.verdict = "PASS";
    expect(verifyBuildReceipt(receiptWithRerun).valid).toBe(false);
  });

  it("requires evidence IDs to be unique and scoped to the receipt mission", () => {
    expect(verifyBuildReceipt(receipt([evidence(), evidence()]))).toMatchObject({
      valid: false,
      errors: expect.arrayContaining(["Evidence IDs are duplicated"]),
    });
    const unrelated = { ...evidence(), missionId: "another_mission" };
    expect(verifyBuildReceipt(receipt([unrelated]))).toMatchObject({
      valid: false,
      errors: expect.arrayContaining(["Evidence contains a different mission ID"]),
    });
  });

  it("checks embedded approval bindings and recomputes permission totals", () => {
    const result = receipt();
    result.permissionQuad = { requested: "1/1", approved: "0/1", applied: "0/1", observed: "0/1" };
    result.actions.push({
      request: {
        id: "request_fixture", missionId: result.missionId, semanticAction: "pull_request.create", mechanism: "cli",
        target: { type: "github", owner: "fixture", repo: "repo", verifiedOwnership: true },
        identity: { githubLogin: "reviewer", source: "fixture" },
        rawCommandHash: HASH_A, intentBoundaryRequired: "PUBLISH", risk: "high", rollback: "Close the PR",
        decision: "AWAITING_APPROVAL", requestedAt: "2026-07-15T18:00:00.000Z", expiresAt: "2026-07-15T19:00:00.000Z",
      },
      approval: {
        id: "approval_fixture", actionRequestId: "request_fixture", boundCommandHash: HASH_A, surface: "cli",
        approver: "reviewer", singleUse: true, grantedAt: "2026-07-15T18:00:00.000Z", expiresAt: "2026-07-15T19:00:00.000Z", consumedAt: null,
      },
      permissionQuad: {
        actionRequestId: "request_fixture", semanticAction: "pull_request.create", commandHash: HASH_A,
        requested: true, approved: false, applied: false, observed: false, mismatch: false, reasons: [],
      },
    });
    expect(verifyBuildReceipt(result).valid).toBe(true);
    result.actions[0]!.approval!.boundCommandHash = HASH_B;
    result.permissionQuad.applied = "1/1";
    expect(verifyBuildReceipt(result)).toMatchObject({
      valid: false,
      errors: expect.arrayContaining(["Action record 1 has an inconsistent approval binding", "Permission summary does not match the action records"]),
    });
  });

  it("compares verified JSON and Markdown receipts from the same mission", () => {
    const directory = mkdtempSync(join(tmpdir(), "axiomgate-receipt-compare-"));
    const baseline = join(directory, "baseline.json");
    const candidate = join(directory, "candidate.md");
    try {
      writeFileSync(baseline, JSON.stringify(receipt([])), "utf8");
      writeFileSync(candidate, renderReceiptMarkdown(receipt()), "utf8");
      expect(compareReceiptFiles(baseline, candidate)).toMatchObject({
        baseline: { outcome: "INCOMPLETE" },
        candidate: { outcome: "COMPLETE" },
        changedCriteria: [{
          id: "criterion_test", changes: ["verdict", "evidence"],
          before: { verdict: "UNVERIFIED", evidence: [] },
          after: { verdict: "PASS", evidence: [{ id: "ev_test" }] },
        }],
      });
      expect(compareReceiptFiles(candidate, candidate).changedCriteria).toEqual([]);
      const revisedContract = contract();
      revisedContract.acceptanceCriteria[0]!.statement = "Integration tests pass";
      revisedContract.hash = hashContract(revisedContract);
      const waiver = {
        criterionId: "criterion_test",
        reason: "Fixture waiver",
        approver: "reviewer",
        riskAccepted: "Integration coverage deferred",
        ts: "2026-07-15T18:00:00.000Z",
        scope: { revision: REVISION, contractHash: revisedContract.hash },
      };
      writeFileSync(candidate, renderReceiptMarkdown(receipt([], revisedContract, { waivers: [waiver] })), "utf8");
      expect(compareReceiptFiles(baseline, candidate).changedCriteria).toMatchObject([{
        changes: ["definition", "verdict", "waiver"],
        after: { definition: { statement: "Integration tests pass" }, verdict: "WAIVED", waivers: [waiver] },
      }]);
      const differentRepo = receipt();
      differentRepo.repo.remote = "https://example.invalid/unrelated.git";
      writeFileSync(baseline, JSON.stringify(differentRepo), "utf8");
      expect(() => compareReceiptFiles(baseline, candidate)).toThrow("same mission and repository");
      differentRepo.contractHash = HASH_B;
      writeFileSync(baseline, JSON.stringify(differentRepo), "utf8");
      expect(() => compareReceiptFiles(baseline, candidate)).toThrow("Baseline receipt failed verification");
    } finally {
      rmSync(directory, { force: true, recursive: true });
    }
  });
  it("compares the exact receipt bytes to an independently supplied digest", () => {
    const directory = mkdtempSync(join(tmpdir(), "axiomgate-receipt-digest-"));
    const path = join(directory, "receipt.md");
    const document = renderReceiptMarkdown(receipt());
    const expected = createHash("sha256").update(document).digest("hex");
    try {
      writeFileSync(path, document, "utf8");
      expect(verifyReceiptFile(path, expected.toUpperCase())).toMatchObject({
        valid: true,
        sha256: expected,
        checks: expect.arrayContaining(["expected file SHA-256"]),
      });
      expect(() => verifyReceiptFile(path, "invalid")).toThrow("64 hexadecimal digits");

      appendFileSync(path, "\n");
      expect(verifyReceiptFile(path).valid).toBe(true);
      expect(verifyReceiptFile(path, expected)).toMatchObject({
        valid: false,
        errors: ["Receipt file SHA-256 does not match the expected digest"],
      });
    } finally {
      rmSync(path, { force: true });
      rmSync(directory, { force: true, recursive: true });
    }
  });
  it("rejects a byte-flipped evidence record", () => {
    const value = structuredClone(receipt());
    value.evidenceRecords[0]!.record.outputHash =
      `sha256:${"c".repeat(64)}`;
    expect(verifyBuildReceipt(value)).toMatchObject({
      valid: false,
      errors: [expect.stringContaining("chain hash")],
    });
  });

  it("rejects reordered chained records", () => {
    const value = receipt([evidence("ev_first"), evidence("ev_second")]);
    value.evidenceRecords.reverse();
    expect(verifyBuildReceipt(value).valid).toBe(false);
  });

  it("rejects tampered contract and cited evidence hashes", () => {
    const contractTamper = structuredClone(receipt());
    contractTamper.contractHash = `sha256:${"d".repeat(64)}`;
    expect(verifyBuildReceipt(contractTamper).errors).toContain(
      "Contract hash does not match the embedded contract",
    );

    const citationTamper = structuredClone(receipt());
    citationTamper.criteria[0]!.evidenceHashes[0] =
      `sha256:${"e".repeat(64)}`;
    expect(verifyBuildReceipt(citationTamper).errors).toContain(
      "criterion_test cites an evidence hash that does not match ev_test",
    );
  });

  it("rejects a semantically stale PASS even when its chain is recomputed", () => {
    const value = structuredClone(receipt());
    value.evidenceRecords[0]!.record.freshForCommit = "older";
    value.evidenceRecords = buildEvidenceChain(
      value.evidenceRecords.map((entry) => entry.record),
    );
    value.evidenceChainHead = value.evidenceRecords.at(-1)!.hash;
    value.criteria[0]!.evidenceHashes = [value.evidenceRecords[0]!.hash];
    expect(verifyBuildReceipt(value).errors).toContain(
      "criterion_test claims PASS without fresh successful admissible evidence",
    );
  });

  it("rejects missing-evidence completion claims", () => {
    const value = structuredClone(receipt());
    value.evidenceRecords = [];
    value.evidenceChainHead = `sha256:${"0".repeat(64)}`;
    expect(verifyBuildReceipt(value).errors).toContain(
      "criterion_test cites missing evidence ev_test",
    );
    expect(verifyBuildReceipt(value).errors).toContain(
      "Receipt outcome COMPLETE does not match recomputed INCOMPLETE",
    );
  });

  it("rejects model-sourced evidence before semantic verification", () => {
    const value = structuredClone(receipt()) as unknown as {
      evidenceRecords: Array<{ record: { source: string } }>;
    };
    value.evidenceRecords[0]!.record.source = "model";
    expect(verifyBuildReceipt(value)).toMatchObject({
      valid: false,
      errors: [expect.stringContaining("schema validation failed")],
    });
  });
});
