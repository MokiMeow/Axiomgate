import { z } from "zod";

import {
  MissionContractSchema,
  AcceptanceCriterionSchema,
  AcceptanceVerdictSchema,
  Sha256Schema,
  type MissionContract,
} from "../mission/index.js";
import {
  ActionRequestSchema,
  ApprovalSchema,
  HookDecisionEventSchema,
  type ActionRequest,
  type Approval,
  type HookDecisionEvent,
} from "../guard/index.js";
import { EvidenceSchema, isPatchPilotCommand, UNKNOWN_EVIDENCE_REVISION, type Evidence } from "./evidence.js";

export const CriterionVerdictResultSchema = z.strictObject({
  criterionId: z.string().min(1),
  verdict: AcceptanceVerdictSchema,
  evidenceIds: z.array(z.string().min(1)),
  missingEvidenceTypes: z.array(z.string().min(1)),
  reasons: z.array(z.string().min(1)),
});

export type CriterionVerdictResult = z.infer<
  typeof CriterionVerdictResultSchema
>;

export const WaiverSchema = z.strictObject({
  criterionId: z.string().min(1),
  reason: z.string().min(1),
  approver: z.string().min(1),
  riskAccepted: z.string().min(1),
  ts: z.iso.datetime({ offset: true }),
  scope: z.strictObject({
    revision: z.string().min(1),
    contractHash: Sha256Schema,
  }).optional(),
});

export type Waiver = z.infer<typeof WaiverSchema>;

export const PermissionQuadSchema = z.strictObject({
  actionRequestId: z.string().min(1).optional(),
  semanticAction: z.string().min(1),
  commandHash: z.string().regex(/^sha256:[a-f0-9]{64}$/u),
  requested: z.boolean(),
  approved: z.boolean(),
  applied: z.boolean(),
  observed: z.boolean(),
  mismatch: z.boolean(),
  reasons: z.array(z.string().min(1)),
});

export type PermissionQuad = z.infer<typeof PermissionQuadSchema>;

const CriterionGateResultSchema = CriterionVerdictResultSchema.extend({
  waiver: WaiverSchema.optional(),
}).strict();

export const CompletionGateResultSchema = z.strictObject({
  missionId: z.string().min(1),
  outcome: z.enum(["COMPLETE", "INCOMPLETE"]),
  criteria: z.array(CriterionGateResultSchema),
  waivers: z.array(WaiverSchema),
  permissionQuads: z.array(PermissionQuadSchema),
  blockingReasons: z.array(z.string().min(1)),
  permissionMismatches: z.array(z.string().min(1)),
});

export type CompletionGateResult = z.infer<
  typeof CompletionGateResultSchema
>;

function isTypedDependencyScan(evidence: Evidence): boolean {
  return evidence.source === "command" && evidence.dependencyScan !== undefined;
}

function isDependencyScan(evidence: Evidence): boolean {
  return evidence.checkKind !== "secret.scan" &&
    (isTypedDependencyScan(evidence) || isPatchPilotCommand(evidence.command));
}

function normalizedEvidenceTypes(evidence: Evidence): Set<string> {
  const command = evidence.command.toLowerCase();
  const types = new Set<string>(["command"]);
  if (evidence.source === "hook") types.add("hook_decision");
  if (evidence.source === "api") types.add("api_response");
  if (evidence.checkKind === "secret.scan") {
    if (evidence.source === "command") types.add("secret_scan");
    return types;
  }
  if (isTypedDependencyScan(evidence)) {
    types.add("security_scan");
    types.add("dependency_scan");
    return types;
  }
  if (/\b(?:test|vitest|jest|pytest)\b/u.test(command)) {
    for (const type of ["test", "test_result", "unit_test", "integration_test", "regression_test"]) {
      types.add(type);
    }
  }
  if (/\bnpm\s+run\s+test:lockout\b/u.test(command)) {
    types.add("lockout_test");
  }
  if (/\b(?:build|tsc)\b/u.test(command)) types.add("build");
  if (/\bgit\s+(?:diff|status|rev-parse)\b/u.test(command)) {
    types.add("diff");
    types.add("git_state");
  }
  if (/\b(?:patchpilot|dependency.scan|npm audit|pip-audit)\b/u.test(command)) {
    types.add("security_scan");
    types.add("dependency_scan");
  }
  if (/\b(?:gitleaks|secret.scan|builtin-secret-scan)\b/u.test(command)) {
    types.add("secret_scan");
    types.add("security_scan");
  }
  return types;
}

interface CriterionEvidenceOptions {
  readonly allowLegacyUnscopedDependencyEvidence?: boolean;
}

function proofExitCode(evidence: Evidence, allowLegacy: boolean): number {
  if (evidence.outputIntegrity !== undefined) return 127;
  if (!isDependencyScan(evidence)) return evidence.exitCode;
  const scan = evidence.dependencyScan;
  if (scan === undefined) return evidence.exitCode === 0 && !allowLegacy ? 127 : evidence.exitCode;
  if (evidence.source !== "command") return 127;
  switch (scan.status) {
    case "PASS": return scan.scanConfidence === "lockfile" && evidence.exitCode === 0 ? 0 : 127;
    case "FAIL": return 1;
    case "BLOCKED": return 124;
    case "UNKNOWN": return 127;
  }
}

export function computeCriterionVerdict(
  criterionInput: MissionContract["acceptanceCriteria"][number],
  evidenceInputs: readonly Evidence[],
  currentRevision: string,
  options: CriterionEvidenceOptions = {},
): CriterionVerdictResult {
  const criterion = AcceptanceCriterionSchema.parse(criterionInput);
  if (currentRevision === UNKNOWN_EVIDENCE_REVISION) {
    return {
      criterionId: criterion.id,
      verdict: "UNKNOWN",
      evidenceIds: [],
      missingEvidenceTypes: criterion.evidenceTypes,
      reasons: ["Git revision could not be established. Stage intended files or verify a clean commit."],
    };
  }
  const evidence = evidenceInputs.map((record) => EvidenceSchema.parse(record));
  const matching = evidence.filter(
    (record) =>
      record.criterionId === criterion.id &&
      record.freshForCommit === currentRevision,
  );
  const dependencyScan = Symbol("dependency scan");
  const hasTypedScan = matching.some(isTypedDependencyScan);
  const latestChecks = new Map<string | symbol, Evidence>();
  for (const record of matching) {
    const key = hasTypedScan && record.source === "command" && isDependencyScan(record)
      ? dependencyScan
      : JSON.stringify([record.source, record.command]);
    const previous = latestChecks.get(key);
    if (previous === undefined || Date.parse(record.capturedAt) >= Date.parse(previous.capturedAt)) {
      latestChecks.set(key, record);
    }
  }
  const attempts = [...latestChecks.values()];
  const evidenceIds: string[] = [];
  const missingEvidenceTypes: string[] = [];
  const reasons: string[] = [];
  const failedTypes: string[] = [];
  const blockedTypes: string[] = [];
  const unknownTypes: string[] = [];
  for (const requiredType of criterion.evidenceTypes) {
    const typed = attempts.filter((record) => normalizedEvidenceTypes(record).has(requiredType))
      .map((record) => ({ record, code: proofExitCode(record, !hasTypedScan && options.allowLegacyUnscopedDependencyEvidence === true) }));
    const successful = typed.find(({ code }) => code === 0)?.record;
    if (successful !== undefined) {
      evidenceIds.push(successful.id);
      reasons.push(
        `Fresh successful evidence satisfies ${requiredType}: ${successful.id}`,
      );
    } else if (typed.length === 0) {
      missingEvidenceTypes.push(requiredType);
    } else {
      evidenceIds.push(...typed.map(({ record }) => record.id));
      if (typed.some(({ code }) => code === 124)) {
        blockedTypes.push(requiredType);
        reasons.push(`Evidence execution was blocked for ${requiredType}`);
      } else if (typed.some(({ code }) => code === 127)) {
        unknownTypes.push(requiredType);
        const outputIntegrity = typed.find(({ record }) => record.outputIntegrity !== undefined)?.record.outputIntegrity;
        const scan = typed.find(({ code, record }) => code === 127 && isDependencyScan(record))?.record;
        if (outputIntegrity === "MISSING") {
          reasons.push(`Captured command output is missing for ${requiredType}`);
        } else if (outputIntegrity === "MISMATCH") {
          reasons.push(`Captured command output digest changed for ${requiredType}`);
        } else if (outputIntegrity === "UNAVAILABLE") {
          reasons.push(`Captured command output could not be verified for ${requiredType}`);
        } else if (scan?.dependencyScan?.scanConfidence === "direct_manifest_only") {
          reasons.push(`PatchPilot covered only direct manifest dependencies for ${requiredType}`);
        } else if (scan !== undefined) {
          reasons.push(`PatchPilot did not establish a successful lockfile result for ${requiredType}`);
        } else {
          reasons.push(`Evidence mechanism was unavailable for ${requiredType}`);
        }
      } else {
        failedTypes.push(requiredType);
        reasons.push(`Fresh evidence failed for ${requiredType}`);
      }
    }
  }
  const verdict = failedTypes.length > 0
    ? "FAIL"
    : blockedTypes.length > 0
      ? "BLOCKED"
      : unknownTypes.length > 0
        ? "UNKNOWN"
        : missingEvidenceTypes.length > 0
          ? "UNVERIFIED"
          : "PASS";
  return CriterionVerdictResultSchema.parse({
    criterionId: criterion.id,
    verdict,
    evidenceIds: [...new Set(evidenceIds)],
    missingEvidenceTypes,
    reasons:
      reasons.length > 0
        ? reasons
        : [`Missing fresh successful evidence: ${missingEvidenceTypes.join(", ")}`],
  });
}

function consequential(action: string): boolean {
  return action !== "repository.read" && action !== "verification.run";
}

export function assemblePermissionQuads(
  missionInput: MissionContract,
  actionRequestInputs: readonly ActionRequest[],
  approvalInputs: readonly Approval[],
  hookEventInputs: readonly HookDecisionEvent[],
  evidenceInputs: readonly Evidence[],
  currentRevision: string,
): PermissionQuad[] {
  const mission = MissionContractSchema.parse(missionInput);
  const requests = actionRequestInputs.map((value) => ActionRequestSchema.parse(value));
  const approvals = approvalInputs.map((value) => ApprovalSchema.parse(value));
  const hookEvents = hookEventInputs
    .map((value) => HookDecisionEventSchema.parse(value))
    .filter((event) => event.missionId === mission.id && consequential(event.semanticAction));
  const evidence = evidenceInputs.map((value) => EvidenceSchema.parse(value));
  const commandHashes = new Set([
    ...requests.filter((request) => consequential(request.semanticAction)).map((request) => request.rawCommandHash),
    ...hookEvents.map((event) => event.commandHash),
  ]);

  return [...commandHashes].sort().map((commandHash) => {
    const request = requests.find((candidate) => candidate.rawCommandHash === commandHash);
    const hook = hookEvents.find((candidate) => candidate.commandHash === commandHash);
    const semanticAction = request?.semanticAction ?? hook?.semanticAction;
    if (semanticAction === undefined) {
      throw new Error(`Permission quad action is unavailable for ${commandHash}`);
    }
    const policy = mission.actionPolicy.find((entry) => entry.action === semanticAction);
    const approval = approvals.find(
      (candidate) =>
        candidate.boundCommandHash === commandHash &&
        (request === undefined || candidate.actionRequestId === request.id),
    );
    const requested = request !== undefined || hook !== undefined;
    const approved = policy?.decision === "ALLOW" ||
      (approval !== undefined && approval.consumedAt !== null);
    const applied = hook?.decision === "ALLOW";
    const observed = hook !== undefined && currentRevision !== UNKNOWN_EVIDENCE_REVISION && evidence.some(
      (record) =>
        record.missionId === mission.id &&
        record.freshForCommit === currentRevision &&
        proofExitCode(record, false) === 0 &&
        Date.parse(record.capturedAt) >= Date.parse(hook.ts),
    );
    const reasons: string[] = [];
    if (applied && !approved) reasons.push("action was applied without approval");
    if (approved && !applied) reasons.push("approved action was not applied");
    if (applied && !observed) reasons.push("applied action lacks post-action observation");
    return PermissionQuadSchema.parse({
      ...(request === undefined ? {} : { actionRequestId: request.id }),
      semanticAction,
      commandHash,
      requested,
      approved,
      applied,
      observed,
      mismatch: reasons.length > 0,
      reasons,
    });
  });
}

export interface CompletionGateOptions extends CriterionEvidenceOptions {
  readonly waivers?: readonly Waiver[];
  readonly permissionQuads?: readonly PermissionQuad[];
  readonly allowLegacyUnboundWaivers?: boolean;
}

export function completionGate(
  missionInput: MissionContract,
  evidence: readonly Evidence[],
  currentRevision: string,
  options: CompletionGateOptions = {},
): CompletionGateResult {
  const mission = MissionContractSchema.parse(missionInput);
  const waivers = (options.waivers ?? []).map((value) => WaiverSchema.parse(value));
  const applicableWaivers = currentRevision === UNKNOWN_EVIDENCE_REVISION ? [] : waivers.filter(({ scope }) =>
    scope === undefined ? options.allowLegacyUnboundWaivers === true
      : scope.revision === currentRevision && scope.contractHash === mission.hash,
  );
  const permissionQuads = (options.permissionQuads ?? []).map((value) =>
    PermissionQuadSchema.parse(value),
  );
  const criteria = mission.acceptanceCriteria.map((criterion) => {
    const waiver = applicableWaivers.find((candidate) => candidate.criterionId === criterion.id);
    const result = computeCriterionVerdict(criterion, evidence, currentRevision, options);
    if (waiver !== undefined) return CriterionGateResultSchema.parse({ ...result, verdict: "WAIVED", waiver });
    if (currentRevision !== UNKNOWN_EVIDENCE_REVISION && result.verdict !== "PASS" &&
        waivers.some((candidate) => candidate.criterionId === criterion.id)) {
      return CriterionGateResultSchema.parse({ ...result, reasons: [
        ...result.reasons,
        "Review the saved waiver against the current revision and mission contract.",
      ] });
    }
    return CriterionGateResultSchema.parse(result);
  });
  const blockingReasons = criteria
    .filter((criterion) => criterion.verdict !== "PASS" && criterion.verdict !== "WAIVED")
    .map(
      (criterion) =>
        `${criterion.criterionId} is ${criterion.verdict}: ${criterion.reasons.join("; ")}`,
    );
  const permissionMismatches = permissionQuads
    .filter((quad) => quad.mismatch)
    .map((quad) => `${quad.semanticAction} ${quad.commandHash}: ${quad.reasons.join("; ")}`);
  return CompletionGateResultSchema.parse({
    missionId: mission.id,
    outcome:
      blockingReasons.length === 0
        ? "COMPLETE"
        : "INCOMPLETE",
    criteria,
    waivers: applicableWaivers,
    permissionQuads,
    blockingReasons,
    permissionMismatches,
  });
}
