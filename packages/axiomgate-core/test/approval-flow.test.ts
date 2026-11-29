import { spawn } from "node:child_process";
import { mkdtempSync, readdirSync, readFileSync, renameSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterEach, describe, expect, it, vi } from "vitest";

import {
  ActionRequestSchema,
  ApprovalRequestRecordSchema,
  approve,
  consumeApproval,
  createApprovalRequest,
  deny,
  listPending,
} from "../src/index.js";

vi.mock("node:fs", async (importOriginal) => {
  const actual = await importOriginal<typeof import("node:fs")>();
  return { ...actual, renameSync: vi.fn(actual.renameSync) };
});

const directories: string[] = [];
const NOW = "2026-07-15T15:00:00.000Z";
const COMMAND_HASH = `sha256:${"a".repeat(64)}`;

afterEach(() => {
  for (const directory of directories.splice(0)) {
    rmSync(directory, { recursive: true, force: true });
  }
});

function missionDir(): string {
  const directory = mkdtempSync(join(tmpdir(), "axiomgate-approval-"));
  directories.push(directory);
  return directory;
}

function actionRequest(id = "act_preview", hash = COMMAND_HASH) {
  return ActionRequestSchema.parse({
    id,
    missionId: "msn_hook",
    semanticAction: "preview.deploy",
    mechanism: "vercel_cli",
    target: {
      type: "github_repo",
      owner: "mokimeow",
      repo: "AxiomGate",
      project: "axiomgate-preview",
      verifiedOwnership: true,
    },
    identity: {
      githubLogin: "mokimeow",
      vercelUser: "mokimeow",
      source: "gh api user",
    },
    rawCommandHash: hash,
    intentBoundaryRequired: "DEPLOY_PREVIEW",
    risk: "high",
    rollback: "remove preview deployment",
    decision: "AWAITING_APPROVAL",
    requestedAt: NOW,
    expiresAt: "2026-07-15T15:15:00.000Z",
  });
}

describe("approval file flow", () => {
  it("leaves no canonical file if initial approval creation cannot publish", () => {
    const directory = missionDir();
    const request = actionRequest();
    const options = { now: () => new Date(NOW) };
    vi.mocked(renameSync).mockImplementationOnce(() => { throw new Error("fixture initial publication failed"); });
    expect(() => createApprovalRequest(directory, request, ["approval required"], options)).toThrow("fixture initial publication failed");
    expect(readdirSync(join(directory, "approvals"))).toEqual([]);
    expect(listPending(directory, options)).toEqual([]);
    expect(createApprovalRequest(directory, request, ["approval required"], options).status).toBe("PENDING");
  });

  it("preserves the canonical record when an atomic replacement fails", () => {
    const directory = missionDir();
    createApprovalRequest(directory, actionRequest(), ["approval required"], { now: () => new Date(NOW) });
    const approvals = join(directory, "approvals");
    const file = join(approvals, "act_preview.json");
    const previous = readFileSync(file, "utf8");
    vi.mocked(renameSync).mockImplementationOnce(() => { throw new Error("fixture replacement failed"); });
    expect(approve(directory, "act_preview", { approver: "fixture", now: () => new Date(NOW) }))
      .toMatchObject({ status: "REJECTED", reason: "fixture replacement failed" });
    expect(readFileSync(file, "utf8")).toBe(previous);
    expect(readdirSync(approvals)).toEqual(["act_preview.json"]);
    expect(approve(directory, "act_preview", { approver: "fixture", now: () => new Date(NOW) }).status).toBe("APPROVED");
  });

  it("allows exactly one of two processes to consume an approval", async () => {
    const directory = missionDir();
    createApprovalRequest(directory, actionRequest(), ["approval required"], { now: () => new Date(NOW) });
    approve(directory, "act_preview", { approver: "fixture", now: () => new Date(NOW) });
    const entry = new URL("../dist/index.js", import.meta.url).href;
    const consumers = [0, 1].map(() => {
      const child = spawn(process.execPath, ["--input-type=module", "-e", `
        import { consumeApproval } from ${JSON.stringify(entry)};
        process.stdout.write("ready\\n");
        await new Promise((resolve) => process.stdin.once("data", resolve));
        const outcome = consumeApproval(process.argv[1], "act_preview", process.argv[2], {
          now: () => new Date("2026-07-15T15:02:00.000Z"),
        });
        console.log(outcome.status);
      `, directory, COMMAND_HASH], { stdio: ["pipe", "pipe", "pipe"] });
      let stdout = "";
      const ready = new Promise<void>((resolve, reject) => {
        child.stdout.on("data", (chunk) => {
          stdout += chunk.toString();
          if (stdout.includes("ready\n")) resolve();
        });
        child.once("error", reject);
        child.once("close", () => reject(new Error("Consumer exited before reporting ready")));
      });
      const result = new Promise<string>((resolve, reject) => {
        child.once("error", reject);
        child.once("close", (code) => code === 0 ? resolve(stdout.trim().split(/\r?\n/u).at(-1)!) : reject(new Error(`Consumer exited with ${code}`)));
      });
      // The ready promise is awaited first. Keep an early result rejection handled.
      void result.catch(() => undefined);
      return { child, ready, result };
    });
    try {
      await Promise.all(consumers.map(({ ready }) => ready));
      for (const { child } of consumers) child.stdin.end("consume");
      const statuses = await Promise.all(consumers.map(({ result }) => result));
      expect(statuses.sort()).toEqual(["CONSUMED", "NOT_AUTHORIZED"]);
      const persisted = ApprovalRequestRecordSchema.parse(JSON.parse(readFileSync(join(directory, "approvals", "act_preview.json"), "utf8")));
      expect(persisted.approval?.consumedAt).toBe("2026-07-15T15:02:00.000Z");
    } finally {
      for (const { child } of consumers) {
        if (child.exitCode === null && child.signalCode === null) child.kill();
      }
    }
  }, 20000);

  it("consumes an exact bound command once and records consumedAt", () => {
    const directory = missionDir();
    createApprovalRequest(directory, actionRequest(), ["approval required"], {
      now: () => new Date(NOW),
    });
    expect(
      approve(directory, "act_preview", {
        approver: "fixture-user",
        now: () => new Date("2026-07-15T15:01:00.000Z"),
      }).status,
    ).toBe("APPROVED");

    expect(
      consumeApproval(directory, "act_preview", COMMAND_HASH, {
        now: () => new Date("2026-07-15T15:02:00.000Z"),
      }).status,
    ).toBe("CONSUMED");
    const record = ApprovalRequestRecordSchema.parse(
      JSON.parse(
        readFileSync(
          join(directory, "approvals", "act_preview.json"),
          "utf8",
        ),
      ),
    );
    expect(record.approval?.consumedAt).toBe("2026-07-15T15:02:00.000Z");

    expect(
      consumeApproval(directory, "act_preview", COMMAND_HASH, {
        now: () => new Date("2026-07-15T15:03:00.000Z"),
      }).status,
    ).toBe("NOT_AUTHORIZED");
  });

  it("rejects a mutated command hash without consuming approval", () => {
    const directory = missionDir();
    createApprovalRequest(directory, actionRequest(), ["approval required"], {
      now: () => new Date(NOW),
    });
    approve(directory, "act_preview", {
      approver: "fixture-user",
      now: () => new Date("2026-07-15T15:01:00.000Z"),
    });

    const result = consumeApproval(
      directory,
      "act_preview",
      `sha256:${"b".repeat(64)}`,
      { now: () => new Date("2026-07-15T15:02:00.000Z") },
    );
    expect(result.status).toBe("NOT_AUTHORIZED");
    expect(result.reason).toContain("hash");
  });

  it("rejects an expired approval", () => {
    const directory = missionDir();
    createApprovalRequest(directory, actionRequest(), ["approval required"], {
      now: () => new Date(NOW),
      ttlMs: 1_000,
    });
    approve(directory, "act_preview", {
      approver: "fixture-user",
      now: () => new Date("2026-07-15T15:00:00.500Z"),
    });

    expect(
      consumeApproval(directory, "act_preview", COMMAND_HASH, {
        now: () => new Date("2026-07-15T15:00:02.000Z"),
      }).status,
    ).toBe("NOT_AUTHORIZED");
  });

  it("rejects an approval for another action request", () => {
    const directory = missionDir();
    createApprovalRequest(directory, actionRequest(), ["approval required"], {
      now: () => new Date(NOW),
    });
    approve(directory, "act_preview", {
      approver: "fixture-user",
      now: () => new Date("2026-07-15T15:01:00.000Z"),
    });

    expect(
      consumeApproval(directory, "act_other", COMMAND_HASH, {
        now: () => new Date("2026-07-15T15:02:00.000Z"),
      }).status,
    ).toBe("NOT_AUTHORIZED");
  });

  it("lists pending requests and removes an explicitly denied request", () => {
    const directory = missionDir();
    createApprovalRequest(directory, actionRequest(), ["preview needs approval"], {
      now: () => new Date(NOW),
    });
    expect(listPending(directory, { now: () => new Date(NOW) })).toHaveLength(1);

    expect(
      deny(directory, "act_preview", {
        approver: "fixture-user",
        now: () => new Date("2026-07-15T15:01:00.000Z"),
      }).status,
    ).toBe("DENIED");
    expect(listPending(directory, { now: () => new Date(NOW) })).toHaveLength(0);
  });
});
