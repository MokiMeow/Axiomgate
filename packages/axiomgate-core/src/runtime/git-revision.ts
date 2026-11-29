import { createHash } from "node:crypto";
import { closeSync, constants, fstatSync, lstatSync, openSync, readSync, readlinkSync, realpathSync, type BigIntStats } from "node:fs";
import { dirname, isAbsolute, relative, resolve, sep } from "node:path";

import { UNKNOWN_EVIDENCE_REVISION } from "../evidence/evidence.js";
import { runCommand } from "../guard/identity/command.js";

const maxChangedBytes = 32n * 1024n * 1024n;
const receiptPath = /^evidence\/msn_[A-Za-z0-9_-]+-receipt\.(?:json|md)$/u;
const privatePath = /(?:^|\/)(?:\.env[^/]*|\.ssh|\.aws|\.gnupg|\.codex|\.npmrc|\.pypirc|\.netrc|credentials(?:\.json)?|auth\.json|signing-keys\.json|id_rsa|id_ed25519)(?:\/|$)|\.(?:pem|key|p12|pfx)$/iu;
const trackedEntry = /^1 ([.MTAD]{2}) (N\.\.\.|S[.C][.M][.U]) ([0-7]{6}) ([0-7]{6}) ([0-7]{6}) ([0-9a-f]+) ([0-9a-f]+) (.+)$/su;

function insideRepository(root: string, path: string): boolean {
  const location = relative(root, path);
  return location !== ".." && !location.startsWith(`..${sep}`) && !isAbsolute(location);
}

function sameFile(before: BigIntStats, after: BigIntStats): boolean {
  return before.dev === after.dev && before.ino === after.ino &&
    before.size === after.size && before.mtimeNs === after.mtimeNs && before.ctimeNs === after.ctimeNs;
}

function readTrackedFile(path: string, before: BigIntStats): Buffer | undefined {
  if (before.isSymbolicLink()) return readlinkSync(path, { encoding: "buffer" });
  if (!before.isFile()) return undefined;
  const fd = openSync(path, constants.O_RDONLY | (constants.O_NONBLOCK ?? 0) | (constants.O_NOFOLLOW ?? 0));
  try {
    if (!sameFile(before, fstatSync(fd, { bigint: true }))) return undefined;
    const bytes = Buffer.alloc(Number(before.size));
    let offset = 0;
    while (offset < bytes.length) {
      const count = readSync(fd, bytes, offset, bytes.length - offset, offset);
      if (count === 0) return undefined;
      offset += count;
    }
    return bytes;
  } finally {
    closeSync(fd);
  }
}

/** Resolve the Git revision that may be used for live evidence attribution. */
export function currentCommit(projectPath: string): string {
  const top = runCommand("git", ["--no-optional-locks", "rev-parse", "--show-toplevel"], { cwd: projectPath });
  if (top.status !== "SUCCESS") return UNKNOWN_EVIDENCE_REVISION;
  try {
    const root = realpathSync(top.stdout.replace(/\r?\n$/u, ""));
    const status = runCommand("git", [
      "--no-optional-locks", "status", "--porcelain=v2", "-z", "--branch",
      "--no-renames", "--untracked-files=all", "--ignore-submodules=none", "--",
      ".", ":(exclude,glob,top).axiomgate/**",
    ], { cwd: root });
    if (status.status !== "SUCCESS" || status.stdout.includes("\uFFFD")) return UNKNOWN_EVIDENCE_REVISION;

    const rows = status.stdout.split("\0").filter(Boolean);
    const head = rows.find((row) => row.startsWith("# branch.oid "))?.slice(13);
    if (head === undefined || !/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/u.test(head)) return UNKNOWN_EVIDENCE_REVISION;
    const changed = rows.filter((row) => !row.startsWith("# ") &&
      !(row.startsWith("? ") && receiptPath.test(row.slice(2)))).sort();
    if (changed.length === 0) return head;

    const fingerprint = createHash("sha256");
    let remaining = maxChangedBytes;
    for (const row of changed) {
      const match = trackedEntry.exec(row);
      if (!match) return UNKNOWN_EVIDENCE_REVISION;
      const [, , submodule, , , mode, , , file] = match;
      if (file === undefined || privatePath.test(file) || submodule !== "N...") return UNKNOWN_EVIDENCE_REVISION;
      fingerprint.update(row).update("\0");
      if (mode === "000000") continue;

      const path = resolve(root, file);
      if (!insideRepository(root, path) || !insideRepository(root, realpathSync(dirname(path)))) {
        return UNKNOWN_EVIDENCE_REVISION;
      }
      const before = lstatSync(path, { bigint: true });
      if (before.size > remaining) return UNKNOWN_EVIDENCE_REVISION;
      const data = readTrackedFile(path, before);
      if (data === undefined || BigInt(data.length) > remaining) return UNKNOWN_EVIDENCE_REVISION;
      if (!sameFile(before, lstatSync(path, { bigint: true }))) return UNKNOWN_EVIDENCE_REVISION;
      remaining -= BigInt(data.length);
      fingerprint.update(createHash("sha256").update(data).digest());
    }
    return `WORKTREE:${head}:${fingerprint.digest("hex")}`;
  } catch {
    return UNKNOWN_EVIDENCE_REVISION;
  }
}
