import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

import { z } from "zod";
import { publishJsonFile } from "../runtime/local-state-file.js";
import { VerificationFindingSchema, VerificationRunSchema, type VerificationFinding, type VerificationRun } from "./types.js";

const FindingsSchema = z.array(VerificationFindingSchema);

export function persistVerificationRun(missionDir: string, run: VerificationRun): void {
  const directory = join(missionDir, "verification");
  publishJsonFile(join(directory, `${run.id}.json`), run);
  publishJsonFile(join(directory, "findings.json"), run.findings);
}

function latestHistoricalRun(directory: string, missionId: string): VerificationRun | undefined {
  let latest: VerificationRun | undefined;
  for (const entry of readdirSync(directory, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    if (!entry.isFile() || !entry.name.endsWith(".json")) continue;
    let content: unknown;
    try {
      content = JSON.parse(readFileSync(join(directory, entry.name), "utf8"));
    } catch (error) {
      if (error instanceof SyntaxError) continue;
      throw error;
    }
    const parsed = VerificationRunSchema.safeParse(content);
    if (!parsed.success || parsed.data.endedAt === null || parsed.data.missionId !== missionId ||
        entry.name !== `${parsed.data.id}.json`) continue;
    if (!latest?.endedAt || Date.parse(parsed.data.endedAt) >= Date.parse(latest.endedAt)) {
      latest = parsed.data;
    }
  }
  return latest;
}

export function readVerificationFindings(missionDir: string, missionId: string): VerificationFinding[] {
  const directory = join(missionDir, "verification");
  const current = join(directory, "findings.json");
  if (existsSync(current)) {
    return FindingsSchema.parse(JSON.parse(readFileSync(current, "utf8")));
  }
  const historical = existsSync(directory) ? latestHistoricalRun(directory, missionId) : undefined;
  if (historical) return historical.findings;

  const legacy = join(missionDir, "findings.json");
  if (!existsSync(legacy)) return [];
  const value: unknown = JSON.parse(readFileSync(legacy, "utf8"));
  return Array.isArray(value) ? value.flatMap((item) => {
    const parsed = VerificationFindingSchema.safeParse(item);
    return parsed.success ? [parsed.data] : [];
  }) : [];
}
