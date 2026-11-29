import { readFileSync } from "node:fs";
import { join } from "node:path";

import { z } from "zod";

import { loadMissionSnapshot } from "../guard/index.js";
import { currentCommit } from "../runtime/git-revision.js";
import { publishJsonFile, withExclusiveFileLock } from "../runtime/local-state-file.js";
import { missionDirectory } from "../runtime/mission-files.js";
import { UNKNOWN_EVIDENCE_REVISION } from "./evidence.js";
import { WaiverSchema, type Waiver } from "./verdict.js";

const WaiversSchema = z.array(WaiverSchema);

export interface RecordWaiverInput {
  readonly criterionId: string;
  readonly reason: string;
  readonly approver: string;
  readonly riskAccepted: string;
}

export interface RecordWaiverOptions {
  readonly now?: () => Date;
}

export function readWaivers(missionDir: string): Waiver[] {
  const path = join(missionDir, "waivers.json");
  try {
    return WaiversSchema.parse(JSON.parse(readFileSync(path, "utf8")));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw error;
  }
}

export function recordWaiver(
  projectPath: string,
  missionId: string,
  input: RecordWaiverInput,
  options: RecordWaiverOptions = {},
): Waiver & { readonly scope: NonNullable<Waiver["scope"]> } {
  const missionDir = missionDirectory(projectPath, missionId);
  const path = join(missionDir, "waivers.json");
  try {
    return withExclusiveFileLock(`${path}.lock`, () => {
      const loaded = loadMissionSnapshot(missionDir);
      if (loaded.status === "INVALID") throw new Error(`Cannot waive criterion: ${loaded.reason}`);
      if (!loaded.snapshot.contract.acceptanceCriteria.some((criterion) => criterion.id === input.criterionId)) {
        throw new Error(`Unknown mission criterion: ${input.criterionId}`);
      }
      const revision = currentCommit(projectPath);
      if (revision === UNKNOWN_EVIDENCE_REVISION) {
        throw new Error("Cannot record a waiver without a known Git revision. Stage intended files or use a clean commit.");
      }
      const scope = { revision, contractHash: loaded.snapshot.contract.hash };
      const waiver = WaiverSchema.parse({
        ...input,
        ts: (options.now ?? (() => new Date()))().toISOString(),
        scope,
      });
      const waivers = readWaivers(missionDir).filter((existing) => existing.criterionId !== waiver.criterionId);
      waivers.push(waiver);
      publishJsonFile(path, WaiversSchema.parse(waivers));
      return { ...waiver, scope };
    }, { waitForWriter: true });
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    if (code === "EEXIST") throw new Error("Waiver store is busy. Review its writer lock and retry.");
    if (code === "ENOENT") throw new Error("Cannot waive criterion: mission state is unavailable.");
    throw error;
  }
}
