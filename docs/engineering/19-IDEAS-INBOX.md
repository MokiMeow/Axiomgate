# Ideas Inbox

New ideas belong here before entering scope.

## Admission rule

An idea is accepted only if it:

- strengthens the one vertical mission;
- fits an existing product layer;
- solves a verified user problem;
- can be tested;
- does not materially threaten core completion;
- has a clear demo or long-term value.

## Idea template

```text
Title:
Date:
Source/evidence:
Problem:
Proposed behavior:
Product layer:
User value:
Implementation complexity:
Security/privacy risk:
Effect on three-minute demo:
Alternative:
Recommendation: Accept | Defer | Reject
Decision reference:
```

## Deferred ideas

- public skill marketplace;
- full enterprise team management;
- full mobile app;
- every cloud provider;
- universal provider parity;
- autonomous production deployment;
- social collaboration features.

## Rule for agents

Do not implement an inbox idea until it is accepted and converted into a task with acceptance criteria.

## Accepted: HTTP boundary and dependency hardening

- Date: 2026-11-07.
- Evidence: real local HTTP regressions reproduced untrusted Host data access and
  malformed URL process failure; the registry audit flagged 14 existing advisories.
- Problem: loopback reachability is not a browser origin boundary, and old test/core
  dependencies contain published security fixes absent from the lockfile.
- Proposed behavior: reject untrusted requests before routing, preserve canonical
  approvals, update affected pinned dependencies, and enforce cross-platform CI.
- Product layers: Environment Guard and dashboard adapter; Verification Engine tooling.
- Benefit: protected local state and repeatable proof on every main update.
- Complexity and risk: bounded HTTP adapter changes plus one test-runner major
  upgrade, validated by full tests and packed-distribution verification.
- Demo effect: no visual redesign or hosted data change; local approval clients must
  use same-origin JSON. The historical published release remains unchanged.
- Recommendation: Accept under the user's research-first security improvement scope.
- Decision reference: ADR-018 and task H1.

## Accepted: Exact receipt file verification

- Date: 2026-11-29.
- Evidence: offline receipt verification checks the embedded payload, while
  [SLSA artifact verification](https://slsa.dev/spec/v1.2/verifying-artifacts)
  also checks the digest of the artifact in hand.
- Proposed behavior: let reviewers give the existing CLI a trusted digest for
  the whole receipt file, including its presentation.
- Product layer: Evidence Gate.
- Benefit: verify the file under review even when a change leaves its embedded
  evidence internally consistent.
- Complexity and risk: one optional CLI argument and a standard-library hash.
  Trusted digest distribution remains the reviewer's responsibility.
- Demo effect: optional credential-free check of the existing sample receipt.
- Decision reference: task H2.

## Accepted: Compare Build Receipts offline

- Date: 2026-11-29.
- Problem: reviewers must compare mission receipts manually to find changed proof.
- Proposed behavior: compare verified receipts for one mission and report changes
  to outcomes, criterion definitions, verdicts, waivers and citations.
- Product layer: Evidence Gate.
- Evidence: the existing verifier already recomputes both sets of criterion
  verdicts. [Terraform JSON output](https://developer.hashicorp.com/terraform/internals/json-format)
  shows a structured before-and-after projection.
- Complexity and risk: one offline command with no new dependency or write path.
- Demo effect: inspect how evidence moves a criterion from unknown to passing.
- Decision reference: task H3.

## Accepted: Check receipt permission and evidence references

- Date: 2026-11-29.
- Problem: an offline reader needs to verify that receipt totals and references
  agree with the embedded records.
- Proposed behavior: verify evidence identity, approval bindings, and permission totals.
- Product layer: Evidence Gate.
- Prior art: [SLSA verification summaries](https://slsa.dev/spec/v1.2/verification_summary).
- Complexity and risk: no new schema or dependency. Inconsistent historical
  receipts will fail the stronger offline verification.
- Demo effect: the existing CLI identifies invalid references and totals.
- Decision reference: task H4.

## Accepted: Use the latest check attempt

- Date: 2026-11-29.
- Problem: a passing run can mask a newer failure of the same check.
- Proposed behavior: only the latest attempt for a source and command counts
  toward its criterion on the current revision.
- Product layer: Evidence Gate.
- Prior art: [GitHub check runs](https://docs.github.com/en/rest/checks/runs).
- Complexity and risk: one change in evidence selection. Old receipts with
  contradictions between their verdict and latest attempts may need regeneration.
- Demo effect: mission status shows when a retry invalidates earlier proof.
- Decision reference: task H5.

## Accepted: Commit approval records atomically

- Date: 2026-11-29.
- Problem: a partial direct write can make an approval unreadable.
- Proposed behavior: stage and flush the next record before replacing the
  canonical file under the existing process-exclusive lock.
- Product layer: Environment Guard.
- Complexity and risk: same local schema and lock semantics. Short Windows
  sharing conflicts receive a bounded retry.
- Demo effect: the prior record survives a failed replacement.
- Decision reference: task H6.

## Accepted: Bind verification evidence to the observed Git revision

- Date: 2026-11-29.
- Problem: every set of local edits at one HEAD used the same revision marker.
- Proposed behavior: fingerprint tracked edits and index state, and check the
  revision before and after verification.
- Product layer: Evidence Gate.
- Prior art: [Git porcelain status v2](https://git-scm.com/docs/git-status#_porcelain_format_version_2).
- Complexity and risk: keep clean SHA values and historical receipts. Live
  checks with old dirty-tree markers must be rerun. Untracked files require
  staging before verification.
- Demo effect: editing a tracked source file makes earlier live evidence stale.
- Decision reference: task H7.

## Bind live waivers to their reviewed scope

- Accepted on 2026-11-29 for the Evidence Gate.
- A saved risk decision could carry forward when the source or the mission
  contract changed. Store both identifiers with new decisions and require
  reissue for live use when either identifier differs.
- GitHub also requires review after a change to the reviewed state when the
  stale review rule is enabled. [GitHub stale review dismissal](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-protected-branches/about-protected-branches#require-pull-request-reviews-before-merging).
- Historical offline receipts can still carry unbound decisions. Live decisions
  require a known Git revision.
- In the demo, editing the source makes a previously waived criterion request
  a new decision.
- Task H8 records the decision.

## Serialize local waiver publication

- Accepted on 2026-11-29 for the Evidence Gate.
- Concurrent waiver commands can lose a decision or leave a partially written
  file. Apply the existing approval file lock and atomic replacement pattern.
- The local schema stays compatible. A retained lock may require local review.
  [Node filesystem flags](https://nodejs.org/docs/latest-v24.x/api/fs.html#file-system-flags).
- Concurrent CLI invocations can record different criteria in the same file.
- Task H9 records the decision.

## Interpret dependency evidence within its reported scope

- Accepted on 2026-11-29 for the Evidence Gate.
- PatchPilot can report a finding without a fixed version or return a limited
  scan with a successful process exit. Preserve known findings and attach
  interpreted coverage and outcome to current evidence.
- Only a successful clean lockfile result passes. The published producer pin
  and historical receipt reader stay compatible.
- The workflow shows direct-only results as unknown and retains unfixed findings
  for review. [OSV range semantics](https://ossf.github.io/osv-schema/#affectedrangesevents-fields).
- Task H10 records the decision.

## Preserve deterministic and advisory findings independently

Two producers currently share a path with incompatible schemas. Scope the
deterministic projection to verification, keep the advisory compatibility path,
and recover old findings from completed run records.
This is a local storage change with a single shared reader. It keeps verified
findings visible in demos that run both review modes. Risk centers on reading
older missions correctly. Task H11 records the decision to proceed.

## Preserve the exact bytes of each receipt export

The latest receipt path can be overwritten by a second export, invalidating
the digest saved from the first command. Keep the usual latest view and create
an archive entry keyed by the SHA-256 of each exported document. This keeps
older receipts available for offline verification and comparison without
operator copies. Use the local staged writer and retain existing file formats.
Task H12 records the decision to proceed.

## Apply typed check scopes to combined security criteria

Combined dependency and secret requirements can share a criterion. A
successful secret check must leave the typed dependency verdict intact.
Tool discovery should remain a diagnostic. Scope the gate and preserve
historical unsigned receipt verification. Task H13 records the change.
