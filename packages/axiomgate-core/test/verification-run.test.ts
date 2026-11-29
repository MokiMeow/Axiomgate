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
  createMission,
  generateReceipt,
  loadMissionStatus,
  missionDirectory,
  remediateMission,
  reviewMission,
  UNKNOWN_EVIDENCE_REVISION,
  verifyBuildReceipt,
  verifyMission,
  type CommandRunner,
  type IdentityReport,
} from "../src/index.js";

function verificationIdentity(capturedAt: string): IdentityReport {
  return {
    githubLogin: {
      status: "RESOLVED",
      value: "MokiMeow",
      source: "gh api user",
      confidence: "HIGH",
      capturedAt,
    },
    gitRemotes: {
      status: "RESOLVED",
      value: [],
      source: "git remote -v",
      confidence: "HIGH",
      capturedAt,
    },
    vercelUser: {
      status: "UNAVAILABLE",
      source: "vercel whoami",
      reason: "not needed",
      capturedAt,
    },
    vercelProject: {
      status: "UNAVAILABLE",
      source: ".vercel/project.json",
      reason: "not needed",
      capturedAt,
    },
  };
}

describe("verifyMission", () => {
  it.each([
    { name: "direct-only clean output", coverage: "direct_manifest_only", exitCode: 0, hasFinding: false, expected: "UNKNOWN" },
    { name: "legacy clean output", coverage: undefined, exitCode: 0, hasFinding: false, expected: "UNKNOWN" },
    { name: "lockfile clean output", coverage: "lockfile", exitCode: 0, hasFinding: false, expected: "PASS" },
    { name: "failed process with clean lockfile JSON", coverage: "lockfile", exitCode: 1, hasFinding: false, expected: "UNKNOWN" },
    { name: "direct-only output with an unfixed finding", coverage: "direct_manifest_only", exitCode: 0, hasFinding: true, expected: "FAIL" },
  ])("records real process codes and the interpreted verdict for $name", async ({ coverage, exitCode, hasFinding, expected }) => {
    const workspace = mkdtempSync(join(tmpdir(), "axiomgate-dependency-gate-"));
    const id = "msn_dependency_gate";
    const currentRevision = "fixture-lockfile-revision";
    const hookConfigOptions = { cliEntryPath: join(workspace, "cli.js"), nodePath: process.execPath };
    const resolveIdentity = () => verificationIdentity("2026-07-16T01:00:00.000Z");
    try {
      createMission(workspace, {
        objective: "Verify dependency coverage",
        criteria: ["inventory", "scope", "release"].map((id) => ({
          id, statement: `${id} dependency checks pass`,
          evidenceTypes: id === "inventory" ? ["security_scan", "secret_scan"] : ["dependency_scan"],
        })),
      }, { id, hookConfigOptions, resolveIdentity });
      const findings = hasFinding ? [{
        package: "fixture-package", ecosystem: "npm", currentVersion: "1.0.0", fixedVersion: null,
        severity: "high", advisory: "fixture-advisory", dependencyType: "direct",
        reachability: "not_imported", reachabilityNote: "No literal import observed",
      }] : [];
      const raw = JSON.stringify({
        target: "fixture", scanner: coverage === "lockfile" ? "osv-scanner" : "osv-api", scanConfidence: coverage,
        count: findings.length, findings,
      });
      const runner: CommandRunner = (command, args) => ({
        command: command === "npx" ? process.execPath : command,
        args: command === "npx" ? [join(workspace, "local dependency runner.mjs"), "."] : args,
        status: command === "npx" && exitCode !== 0 ? "FAILED" : "SUCCESS",
        exitCode: command === "npx" ? exitCode : 0,
        stdout: command === "npx" ? raw : "", stderr: "", durationMs: 1,
      });
      const result = verifyMission(workspace, id, {
        hookConfigOptions, resolveIdentity, runner, currentCommit: () => currentRevision,
      });
      expect(result.run.overall).toBe(expected);
      expect(result.run.checks).toMatchObject([
        { kind: "dependency.scan", status: expected, scanConfidence: coverage ?? "unknown" },
        { kind: "secret.scan", status: "PASS" },
      ]);
      expect(result.evidence).toHaveLength(4);
      for (const evidence of result.evidence.filter((item) => item.dependencyScan)) {
        expect(evidence).toMatchObject({ exitCode, dependencyScan: { status: expected, scanConfidence: coverage ?? "unknown" } });
      }
      const status = loadMissionStatus(workspace, id, { currentRevision });
      expect(status.gate.outcome).toBe(expected === "PASS" ? "COMPLETE" : "INCOMPLETE");
      expect(status.gate.criteria.map(({ verdict }) => verdict)).toEqual([expected, expected, expected]);
      if (hasFinding) {
        expect(result.run.findings).toMatchObject([{ package: "fixture-package", dependencyType: "direct", reachability: "unknown" }]);
        expect(result.run.findings[0]).not.toHaveProperty("fixedVersion");
        const missionDir = missionDirectory(workspace, id);
        const legacy = join(missionDir, "findings.json");
        const review = await reviewMission(workspace, id, {
          hookConfigOptions, resolveIdentity, diff: "", isGitRepository: true,
          codexLaunch: { command: process.execPath, argsPrefix: [] },
          currentCommit: () => currentRevision,
          runner: async (command, args) => ({
            command, args, status: "SUCCESS", exitCode: 0, stderr: "", durationMs: 1,
            stdout: JSON.stringify({ type: "item.completed", item: {
              type: "agent_message",
              text: JSON.stringify([{ criterionId: "inventory", verdict: "concern", concern: "Model suggestion" }]),
            } }),
          }),
        });
        expect(review.findings.status).toBe("VALID");
        const readReceipt = () => generateReceipt(workspace, id, { currentRevision, runner });
        expect(readReceipt().findings).toEqual(result.run.findings);
        expect(JSON.parse(readFileSync(legacy, "utf8"))).toMatchObject({ advisory: true });
        expect(JSON.stringify(readReceipt())).not.toContain("Model suggestion");

        // Simulate a historical mission whose shared findings file was
        // overwritten by an advisory review after deterministic verification.
        rmSync(join(missionDir, "verification", "findings.json"));
        expect(readReceipt().findings).toEqual(result.run.findings);
        await expect(remediateMission(workspace, id, result.run.findings[0]!.id, {
          runMissionFn: async (_project, _mission, options) => {
            expect(options?.prompt).toContain("fixture-package");
            throw new Error("Fixture stopped before execution");
          },
        })).rejects.toThrow("Fixture stopped before execution");
      }
    } finally {
      rmSync(workspace, { recursive: true, force: true });
    }
  });

  it("uses the actual secret scan and excludes an old discovery event from live proof", () => {
    const workspace = mkdtempSync(join(tmpdir(), "axiomgate-secret-proof-"));
    const id = "msn_secret_scope";
    const currentRevision = "fixture-revision";
    const hookConfigOptions = { cliEntryPath: join(workspace, "cli.js"), nodePath: process.execPath };
    const resolveIdentity = () => verificationIdentity("2026-07-16T01:00:00.000Z");
    try {
      createMission(workspace, {
        objective: "Observe the actual secret scan",
        criteria: [
          { id: "secret", statement: "Secret scan passes", evidenceTypes: ["secret_scan"] },
          { id: "config", statement: "Configuration passes the secret scan", evidenceTypes: ["secret_scan"] },
          { id: "docs", statement: "Documentation passes the secret scan", evidenceTypes: ["secret_scan"] },
        ],
      }, { id, hookConfigOptions, resolveIdentity });
      const runner: CommandRunner = (command, args) => {
        const failed = command === "gitleaks" && args[0] === "detect";
        return { command, args, status: failed ? "FAILED" : "SUCCESS",
          exitCode: failed ? 1 : 0, stdout: "", stderr: "", durationMs: 1 };
      };
      const result = verifyMission(workspace, id, {
        hookConfigOptions, resolveIdentity, runner, currentCommit: () => currentRevision,
      });
      expect(result.run.overall).toBe("FAIL");
      expect(result.evidence.map((evidence) => evidence.criterionId)).toEqual(["secret", "config", "docs"]);
      for (const evidence of result.evidence) {
        expect(evidence).toMatchObject({ command: expect.stringMatching(/^gitleaks detect /), exitCode: 1, checkKind: "secret.scan" });
      }
      const oldProbe = { ...result.evidence[0]!, checkKind: undefined, id: "ev_old_probe", command: "gitleaks version", exitCode: 0 };
      appendFileSync(join(missionDirectory(workspace, id), "events.jsonl"), `${JSON.stringify(oldProbe)}\n`, "utf8");

      const status = loadMissionStatus(workspace, id, { currentRevision });
      expect(status.gate.criteria[0]?.verdict).toBe("FAIL");
      expect(status.evidence).toEqual(result.evidence);
      const receipt = generateReceipt(workspace, id, { currentRevision, runner });
      expect(receipt.outcome).toBe("INCOMPLETE");
      expect(verifyBuildReceipt(receipt).valid).toBe(true);
    } finally {
      rmSync(workspace, { recursive: true, force: true });
    }
  });

  it("treats missing or changed latest captured output as unknown and preserves offline history", () => {
    const workspace = mkdtempSync(join(tmpdir(), "axiomgate-output-integrity-"));
    const id = "msn_output_integrity";
    const currentRevision = "fixture-revision";
    const hookConfigOptions = { cliEntryPath: join(workspace, "cli.js"), nodePath: process.execPath };
    const resolveIdentity = () => verificationIdentity("2026-01-01T00:00:00.000Z");
    const runner: CommandRunner = (command, args) => ({
      command, args, status: "SUCCESS", exitCode: 0,
      stdout: "the actual captured fixture output\n", stderr: "", durationMs: 1,
    });
    try {
      writeFileSync(join(workspace, "package.json"), '{"scripts":{"test":"node --test"}}', "utf8");
      createMission(workspace, {
        objective: "Confirm the captured test output",
        criteria: [
          { id: "suite", statement: "Test suite passes", evidenceTypes: ["test"] },
          { id: "regression", statement: "Regression tests pass", evidenceTypes: ["regression_test"] },
          { id: "runtime", statement: "Runtime tests pass", evidenceTypes: ["test"] },
        ],
      }, { id, hookConfigOptions, resolveIdentity });
      const run = (runId: string, date: string) => verifyMission(workspace, id, {
        hookConfigOptions, resolveIdentity, runner, currentCommit: () => currentRevision,
        checkKinds: ["target.test"], runId, now: () => new Date(date),
      });
      const status = () => loadMissionStatus(workspace, id, { currentRevision });
      expect(run("first_fixture_run", "2026-01-01T00:00:00.000Z").run.overall).toBe("PASS");
      const earlier = generateReceipt(workspace, id, { currentRevision, runner });
      expect(earlier.outcome).toBe("COMPLETE");

      const latest = run("second_fixture_run", "2026-01-01T00:01:00.000Z");
      expect(status().gate.outcome).toBe("COMPLETE");
      const outputPath = join(workspace, latest.evidence[0]!.outputRef);
      writeFileSync(outputPath, "locally edited fixture log\n", "utf8");
      expect(status().gate.criteria.map(({ verdict }) => verdict)).toEqual(["UNKNOWN", "UNKNOWN", "UNKNOWN"]);
      expect(status().gate.blockingReasons.join(" ")).toMatch(/command output.*digest/iu);

      rmSync(outputPath);
      expect(status().gate.criteria.map(({ verdict }) => verdict)).toEqual(["UNKNOWN", "UNKNOWN", "UNKNOWN"]);
      expect(status().gate.blockingReasons.join(" ")).toMatch(/command output.*missing/iu);
      const incomplete = generateReceipt(workspace, id, { currentRevision, runner });
      expect(incomplete.outcome).toBe("INCOMPLETE");
      expect(verifyBuildReceipt(incomplete).valid).toBe(true);
      expect(verifyBuildReceipt(earlier).valid).toBe(true);
    } finally {
      rmSync(workspace, { recursive: true, force: true });
    }
  });

  it("does not credit the baseline regression suite as lockout proof", () => {
    const workspace = mkdtempSync(join(tmpdir(), "axiomgate-verify-fanout-"));
    try {
      writeFileSync(
        join(workspace, "package.json"),
        JSON.stringify({
          scripts: {
            test: "node --test",
            "test:lockout": "node --test spec/lockout.behavior.mjs",
          },
        }),
        "utf8",
      );
      const hookConfigOptions = {
        cliEntryPath: join(workspace, "cli", "index.js"),
        nodePath: process.execPath,
      };
      createMission(
        workspace,
        {
          objective: "Verify shared test evidence",
          criteria: [
            { id: "criterion_lockout", statement: "Lockout passes", evidenceTypes: ["lockout_test"] },
            { id: "criterion_regression", statement: "Regression passes", evidenceTypes: ["regression_test"] },
            { id: "criterion_secret", statement: "No secrets", evidenceTypes: ["secret_scan"] },
          ],
        },
        {
          id: "msn_verify_fanout",
          hookConfigOptions,
          resolveIdentity: () => verificationIdentity("2026-07-16T01:00:00.000Z"),
        },
      );
      const runner: CommandRunner = (command, args) => {
        const lockout = command === "npm" && args.join(" ") === "run test:lockout";
        return {
          command,
          args,
          status:
            command === "gitleaks"
              ? "UNAVAILABLE"
              : lockout
                ? "FAILED"
                : "SUCCESS",
          exitCode: command === "gitleaks" ? 127 : lockout ? 1 : 0,
          stdout: command === "git" ? "" : lockout ? "lockout missing" : "passed",
          stderr: command === "gitleaks" ? "not installed" : "",
          durationMs: 1,
        };
      };

      const result = verifyMission(workspace, "msn_verify_fanout", {
        hookConfigOptions,
        resolveIdentity: () => verificationIdentity("2026-07-16T01:01:00.000Z"),
        runner,
        currentCommit: () => "abc123",
      });
      const testEvidence = result.evidence.filter(
        (record) => record.command === "npm test",
      );
      expect(testEvidence.map((record) => record.criterionId).sort()).toEqual([
        "criterion_regression",
      ]);
      const lockoutEvidence = result.evidence.filter(
        (record) => record.command === "npm run test:lockout",
      );
      expect(lockoutEvidence).toEqual([
        expect.objectContaining({ criterionId: "criterion_lockout", exitCode: 1 }),
      ]);
      expect(result.run.overall).toBe("FAIL");

      let edited = false;
      const drifted = verifyMission(workspace, "msn_verify_fanout", {
        hookConfigOptions,
        resolveIdentity: () => verificationIdentity("2026-07-16T01:01:00.000Z"),
        runner: (command, args, options) => {
          if (command === "npm" && args.join(" ") === "test") edited = true;
          return runner(command, args, options);
        },
        currentCommit: () => edited ? "after-source-edit" : "before-source-edit",
        checkKinds: ["target.test"],
      });
      expect(drifted.run.overall).toBe("UNKNOWN");
      expect(drifted.evidence).toEqual([expect.objectContaining({
        command: "npm test", exitCode: 0, freshForCommit: UNKNOWN_EVIDENCE_REVISION,
      })]);
    } finally {
      rmSync(workspace, { recursive: true, force: true });
    }
  });

  it("persists typed results and never reports PASS while a required scan is UNKNOWN", () => {
    const workspace = mkdtempSync(join(tmpdir(), "axiomgate-verify-run-"));
    try {
      writeFileSync(
        join(workspace, "package.json"),
        JSON.stringify({ scripts: { test: "node --test", build: "node --check index.js" } }),
        "utf8",
      );
      const hookConfigOptions = {
        cliEntryPath: join(workspace, "cli", "index.js"),
        nodePath: process.execPath,
      };
      createMission(
        workspace,
        { objective: "Verify fixture" },
        {
          id: "msn_verify_run",
          hookConfigOptions,
          resolveIdentity: () =>
            verificationIdentity("2026-07-15T22:00:00.000Z"),
        },
      );
      const runner: CommandRunner = (command, args) => {
        const joined = [command, ...args].join(" ");
        if (command === "git" && args.includes("--name-only")) {
          return {
            command,
            args,
            status: "SUCCESS",
            exitCode: 0,
            stdout: "package.json\n",
            stderr: "",
            durationMs: 1,
          };
        }
        if (command === "git") {
          return {
            command,
            args,
            status: "SUCCESS",
            exitCode: 0,
            stdout: "diff --git a/package.json b/package.json\n",
            stderr: "",
            durationMs: 1,
          };
        }
        if (command === "gitleaks") {
          return {
            command,
            args,
            status: "UNAVAILABLE",
            exitCode: 127,
            stdout: "",
            stderr: "Executable not found: gitleaks",
            durationMs: 1,
          };
        }
        if (command === "npx") {
          return {
            command,
            args,
            status: "SUCCESS",
            exitCode: 0,
            stdout: "malformed",
            stderr: "",
            durationMs: 1,
          };
        }
        return {
          command,
          args,
          status: "SUCCESS",
          exitCode: 0,
          stdout: `${joined} passed`,
          stderr: "",
          durationMs: 1,
        };
      };

      const result = verifyMission(workspace, "msn_verify_run", {
        runId: "verify_fixture",
        hookConfigOptions,
        resolveIdentity: () =>
          verificationIdentity("2026-07-15T22:01:00.000Z"),
        runner,
        currentCommit: () => "abc123",
        now: () => new Date("2026-07-15T22:02:00.000Z"),
      });

      expect(result.run.overall).toBe("UNKNOWN");
      expect(
        result.run.checks.find((check) => check.kind === "dependency.scan"),
      ).toMatchObject({
        status: "UNKNOWN",
        reason: "PatchPilot output is not valid JSON",
      });
      expect(result.evidence.find((record) => record.command.startsWith("npx "))).toMatchObject({
        exitCode: 0, dependencyScan: { status: "UNKNOWN", scanConfidence: "unknown" },
      });
      expect(result.run.events.at(-1)).toMatchObject({
        type: "verification.completed",
        status: "UNKNOWN",
      });
      const missionDir = missionDirectory(workspace, "msn_verify_run");
      expect(
        JSON.parse(
          readFileSync(
            join(missionDir, "verification", "verify_fixture.json"),
            "utf8",
          ),
        ),
      ).toMatchObject({ id: "verify_fixture", overall: "UNKNOWN" });
      const eventLines = readFileSync(join(missionDir, "events.jsonl"), "utf8")
        .trim()
        .split(/\r?\n/u)
        .map((line) => JSON.parse(line) as Record<string, unknown>);
      expect(eventLines.some((event) => event.type === "verification.completed")).toBe(true);
      expect(
        eventLines.filter((event) => event.source === "command").length,
      ).toBeGreaterThanOrEqual(4);
    } finally {
      rmSync(workspace, { recursive: true, force: true });
    }
  });

  it("resolves default identity commands from the governed workspace", () => {
    const workspace = mkdtempSync(join(tmpdir(), "axiomgate-verify-identity-"));
    try {
      const capturedAt = "2026-07-15T22:10:00.000Z";
      const identity: IdentityReport = {
        githubLogin: {
          status: "RESOLVED",
          value: "MokiMeow",
          source: "gh api user",
          confidence: "HIGH",
          capturedAt,
        },
        gitRemotes: {
          status: "RESOLVED",
          value: [
            {
              name: "origin",
              url: "https://github.com/MokiMeow/fixture.git",
              direction: "fetch",
            },
            {
              name: "origin",
              url: "https://github.com/MokiMeow/fixture.git",
              direction: "push",
            },
          ],
          source: "git remote -v",
          confidence: "HIGH",
          capturedAt,
        },
        vercelUser: {
          status: "RESOLVED",
          value: "mokimeow",
          source: "vercel whoami",
          confidence: "HIGH",
          capturedAt,
        },
        vercelProject: {
          status: "UNAVAILABLE",
          source: ".vercel/project.json",
          reason: "not configured",
          capturedAt,
        },
      };
      writeFileSync(
        join(workspace, "package.json"),
        JSON.stringify({ scripts: { test: "node --test", build: "node --check index.js" } }),
        "utf8",
      );
      const hookConfigOptions = {
        cliEntryPath: join(workspace, "cli", "index.js"),
        nodePath: process.execPath,
      };
      createMission(
        workspace,
        { objective: "Verify identity cwd" },
        {
          id: "msn_verify_identity",
          hookConfigOptions,
          resolveIdentity: () => identity,
        },
      );
      const identityRunner: CommandRunner = (command, args, options) => {
        expect(options?.cwd).toBe(workspace);
        const stdout = command === "gh"
          ? '{"login":"MokiMeow"}'
          : command === "git"
            ? "origin\thttps://github.com/MokiMeow/fixture.git (fetch)\norigin\thttps://github.com/MokiMeow/fixture.git (push)\n"
            : "mokimeow\n";
        return { command, args, status: "SUCCESS", exitCode: 0, stdout, stderr: "", durationMs: 1 };
      };
      const runner: CommandRunner = (command, args) => ({
        command,
        args,
        status: "SUCCESS",
        exitCode: 0,
        stdout: command === "npx" ? '{"target":"fixture","scanner":"osv-api","count":0,"findings":[]}' : "",
        stderr: "",
        durationMs: 1,
      });

      expect(() =>
        verifyMission(workspace, "msn_verify_identity", {
          hookConfigOptions,
          identityRunner,
          runner,
          currentCommit: () => "abc123",
        }),
      ).not.toThrow();
    } finally {
      rmSync(workspace, { recursive: true, force: true });
    }
  });
});
