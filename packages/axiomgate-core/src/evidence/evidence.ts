import { z } from "zod";

import { IsoDateTimeSchema, Sha256Schema } from "../mission/index.js";

export const UNKNOWN_EVIDENCE_REVISION = "WORKTREE:UNAVAILABLE";

export const DependencyScanConfidenceSchema = z.enum(["lockfile", "direct_manifest_only", "unknown"]);
export type DependencyScanConfidence = z.infer<typeof DependencyScanConfidenceSchema>;

export const DependencyScanEvidenceSchema = z.strictObject({
  status: z.enum(["PASS", "FAIL", "BLOCKED", "UNKNOWN"]),
  scanConfidence: DependencyScanConfidenceSchema,
});
export type DependencyScanEvidence = z.infer<typeof DependencyScanEvidenceSchema>;

export const EvidenceSchema = z.strictObject({
  id: z.string().min(1),
  missionId: z.string().min(1),
  criterionId: z.string().min(1),
  source: z.enum(["command", "api", "hook"]),
  command: z.string().min(1),
  exitCode: z.number().int(),
  checkKind: z.literal("secret.scan").optional(),
  dependencyScan: DependencyScanEvidenceSchema.optional(),
  outputIntegrity: z.enum(["MISSING", "MISMATCH", "UNAVAILABLE"]).optional(),
  outputHash: Sha256Schema,
  outputRef: z.string().min(1),
  capturedAt: IsoDateTimeSchema,
  freshForCommit: z.string().min(1),
  label: z.enum(["LIVE", "SANDBOX", "REPLAY"]),
  redacted: z.boolean(),
});

export type Evidence = z.infer<typeof EvidenceSchema>;

export function isPatchPilotCommand(command: string): boolean {
  return /(?:^|\s)patchpilot(?:-cli)?(?:@\S+)?(?=\s|$)/iu.test(command);
}
