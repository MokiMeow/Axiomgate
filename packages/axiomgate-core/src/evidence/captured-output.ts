import { createHash } from "node:crypto";
import { closeSync, constants, fstatSync, lstatSync, openSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";

import type { Evidence } from "./evidence.js";

type CapturedOutput = { digest: string } | { issue: "MISSING" | "UNAVAILABLE" };

function readCapturedOutput(projectPath: string, directories: readonly string[], name: string): CapturedOutput {
  try {
    let directory = resolve(projectPath);
    for (const part of directories) {
      directory = join(directory, part);
      if (!lstatSync(directory).isDirectory()) return { issue: "UNAVAILABLE" };
    }
    const path = join(directory, name);
    const before = lstatSync(path, { bigint: true });
    if (!before.isFile()) return { issue: "UNAVAILABLE" };
    const fd = openSync(path, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0));
    try {
      // Compare the opened file before reading its contents.
      const opened = fstatSync(fd, { bigint: true });
      if (!opened.isFile() || opened.dev !== before.dev || opened.ino !== before.ino) {
        return { issue: "UNAVAILABLE" };
      }
      const digest = createHash("sha256").update(readFileSync(fd)).digest("hex");
      return { digest: `sha256:${digest}` };
    } finally {
      closeSync(fd);
    }
  } catch (error) {
    return { issue: (error as NodeJS.ErrnoException).code === "ENOENT" ? "MISSING" : "UNAVAILABLE" };
  }
}

export function checkCapturedOutputs(
  projectPath: string,
  missionId: string,
  revision: string,
  records: readonly Evidence[],
): Evidence[] {
  const directories = [".axiomgate", "missions", missionId, "verification"];
  const prefix = `${directories.join("/")}/`;
  const captures = new Map<string, CapturedOutput>();
  return records.map((record) => {
    if (record.source !== "command" || record.freshForCommit !== revision || !record.outputRef.startsWith(prefix)) {
      return record;
    }
    const match = /^([A-Za-z0-9_-]+)\/([A-Za-z0-9_-]+\.log)$/u.exec(record.outputRef.slice(prefix.length));
    if (!match?.[1] || !match[2]) return { ...record, outputIntegrity: "UNAVAILABLE" };
    let captured = captures.get(record.outputRef);
    if (captured === undefined) {
      captured = readCapturedOutput(projectPath, [...directories, match[1]], match[2]);
      captures.set(record.outputRef, captured);
    }
    if ("issue" in captured) return { ...record, outputIntegrity: captured.issue };
    if (captured.digest !== record.outputHash) return { ...record, outputIntegrity: "MISMATCH" };
    return record;
  });
}
