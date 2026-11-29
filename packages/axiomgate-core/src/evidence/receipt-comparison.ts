import { readFileSync } from "node:fs";

import { stableStringify } from "../mission/index.js";
import type { BuildReceipt } from "./build-receipt.js";
import { parseReceiptDocument, verifyBuildReceipt } from "./receipt.js";

function readVerifiedReceipt(path: string, role: "Baseline" | "Candidate"): BuildReceipt {
  let receipt: BuildReceipt;
  try {
    receipt = parseReceiptDocument(readFileSync(path, "utf8"));
  } catch (cause) {
    throw new Error(`${role} receipt could not be read or parsed`, { cause });
  }
  const result = verifyBuildReceipt(receipt);
  if (!result.valid) {
    throw new Error(`${role} receipt failed verification: ${result.errors.join(", ")}`);
  }
  if (new Set(receipt.criteria.map(({ id }) => id)).size !== receipt.criteria.length ||
      new Set(receipt.contract.acceptanceCriteria.map(({ id }) => id)).size !== receipt.contract.acceptanceCriteria.length) {
    throw new Error(`${role} receipt has duplicate criterion IDs`);
  }
  return receipt;
}

function criterionDefinition(criterion: BuildReceipt["contract"]["acceptanceCriteria"][number]) {
  const { statement, risk, evidenceTypes } = criterion;
  return { statement, risk, evidenceTypes };
}

function receiptSide(receipt: BuildReceipt) {
  return {
    revision: receipt.repo.commit,
    contractHash: receipt.contractHash,
    outcome: receipt.outcome,
    evidenceChainHead: receipt.evidenceChainHead,
  };
}

function criterionStates(receipt: BuildReceipt) {
  const definitions = new Map(receipt.contract.acceptanceCriteria.map((item) => [item.id, criterionDefinition(item)]));
  const waivers = new Map<string, BuildReceipt["waivers"]>();
  for (const waiver of receipt.waivers) {
    const group = waivers.get(waiver.criterionId) ?? [];
    group.push(waiver);
    waivers.set(waiver.criterionId, group);
  }
  return new Map(receipt.criteria.map((criterion) => [criterion.id, {
    definition: definitions.get(criterion.id),
    verdict: criterion.verdict,
    evidence: criterion.evidenceIds.map((id, index) => ({ id, hash: criterion.evidenceHashes[index] })),
    waivers: waivers.get(criterion.id) ?? [],
  }]));
}

export function compareReceiptFiles(baselinePath: string, candidatePath: string) {
  const baseline = readVerifiedReceipt(baselinePath, "Baseline");
  const candidate = readVerifiedReceipt(candidatePath, "Candidate");
  if (baseline.missionId !== candidate.missionId || baseline.repo.remote !== candidate.repo.remote) {
    throw new Error("Receipts must name the same mission and repository remote");
  }

  const priorStates = criterionStates(baseline);
  const currentStates = criterionStates(candidate);
  const changedCriteria = [];
  for (const id of new Set([...priorStates.keys(), ...currentStates.keys()])) {
    const before = priorStates.get(id) ?? null;
    const after = currentStates.get(id) ?? null;
    const changes: string[] = [];
    if (before === null) {
      changes.push("added");
    } else if (after === null) {
      changes.push("removed");
    } else {
      if (stableStringify(before.definition) !== stableStringify(after.definition)) changes.push("definition");
      if (before.verdict !== after.verdict) changes.push("verdict");
      if (stableStringify(before.evidence) !== stableStringify(after.evidence)) changes.push("evidence");
      if (stableStringify(before.waivers) !== stableStringify(after.waivers)) changes.push("waiver");
    }
    if (changes.length > 0) changedCriteria.push({ id, changes, before, after });
  }
  return {
    missionId: baseline.missionId,
    baseline: receiptSide(baseline),
    candidate: receiptSide(candidate),
    changedCriteria,
  };
}
