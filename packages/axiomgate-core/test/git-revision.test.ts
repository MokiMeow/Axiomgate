import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { currentCommit, UNKNOWN_EVIDENCE_REVISION } from "../src/index.js";

describe("live Git evidence revision", () => {
  it("keeps clean commit IDs and distinguishes tracked edits and the index", () => {
    const workspace = mkdtempSync(join(tmpdir(), "axiomgate-revision-"));
    const git = (...args: string[]) => execFileSync("git", [
      "-c", "user.name=Fixture", "-c", "user.email=fixture@example.invalid",
      "-c", "commit.gpgSign=false", "-c", `core.hooksPath=${join(workspace, "no-hooks")}`, ...args,
    ], { cwd: workspace, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
    const source = join(workspace, "tracked file.txt");
    try {
      expect(currentCommit(workspace)).toBe(UNKNOWN_EVIDENCE_REVISION);
      git("init", "-q");
      writeFileSync(source, "base\n", "utf8");
      git("add", "--", "tracked file.txt");
      git("commit", "-qm", "Synthetic baseline");
      const head = git("rev-parse", "HEAD");
      expect(currentCommit(workspace)).toBe(head);

      mkdirSync(join(workspace, ".axiomgate", "missions"), { recursive: true });
      writeFileSync(join(workspace, ".axiomgate", "missions", "state.json"), "{}", "utf8");
      mkdirSync(join(workspace, "evidence"));
      writeFileSync(join(workspace, "evidence", "msn_fixture-receipt.md"), "fixture", "utf8");
      expect(currentCommit(workspace)).toBe(head);

      writeFileSync(source, "changed A\n", "utf8");
      const first = currentCommit(workspace);
      expect(first).toMatch(new RegExp(`^WORKTREE:${head}:[0-9a-f]{64}$`, "u"));
      expect(currentCommit(workspace)).toBe(first);
      writeFileSync(source, "changed B\n", "utf8");
      const second = currentCommit(workspace);
      expect(second).toMatch(new RegExp(`^WORKTREE:${head}:[0-9a-f]{64}$`, "u"));
      expect(second).not.toBe(first);
      git("add", "--", "tracked file.txt");
      expect(currentCommit(workspace)).not.toBe(second);

      writeFileSync(join(workspace, "new-source.txt"), "unstaged source", "utf8");
      expect(currentCommit(workspace)).toBe(UNKNOWN_EVIDENCE_REVISION);
      git("add", "--", "new-source.txt");
      expect(currentCommit(workspace)).toMatch(new RegExp(`^WORKTREE:${head}:[0-9a-f]{64}$`, "u"));
    } finally {
      rmSync(workspace, { recursive: true, force: true });
    }
  });
});
