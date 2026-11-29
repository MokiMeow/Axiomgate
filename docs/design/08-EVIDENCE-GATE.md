# Evidence Gate

## Goal

Prevent unsupported completion claims and make human approval focused and understandable.

## Proof Graph

Each acceptance criterion links to evidence of the types available in the Build Week engine:

- test result;
- API response;
- Git state;
- deployment health (URL probe);
- security scan result;
- hook decision record;
- screenshot (manually reviewed);
- approval;
- waiver.

Conditional evidence types - only if the stretch work ships (X1/X2): browser trace, diff-size warning. A criterion requiring an evidence type the engine cannot produce is marked `UNKNOWN` or `BLOCKED`, never silently passed.

## Criterion state

A mission is complete only when every required criterion is:

- PASS; or
- explicitly WAIVED by an authorized user with reason and risk.

UNKNOWN and BLOCKED are not PASS.

Live verification identifies a clean source tree by its Git commit. A dirty
tree also records a SHA-256 fingerprint of its Git-visible tracked edits and
index state. A check must observe the same revision before and after it runs.
Stage intended new files before verifying. If Git cannot describe the revision,
or there are untracked inputs, conflicted changes, changed private paths or
dirty submodules, the gate stays unknown. The reader handles up to 32 MiB of
changed files before requiring a commit.

Git-ignored inputs, files hidden by index flags, local `.axiomgate` state and
untracked generated receipts are outside this evidence scope. The check uses
before-and-after observations.
Keep the working tree still throughout a check for reliable results. Rerun live
checks captured with the earlier coarse dirty-tree marker. Existing receipts
remain verifiable offline against the revision they recorded.

A waiver includes its attributed decision, reason, accepted risk, Git revision
and mission contract hash. The live gate uses it only for that scope. Rerun
`mission waive` after reviewing subsequent changes if the risk is still
acceptable. Offline verification accepts historical unbound waivers without
a revision claim. Keep the trusted file digest as part of the archive.

The pinned PatchPilot integration accepts published output and current
findings that omit a fixed version. A finding with an observed import has a
reachability signal. A transitive dependency relationship by itself leaves
reachability unknown. The gate records actual scanner exit codes alongside its
coverage and interpreted outcome. Known findings remain visible on incomplete
scans. Clean output needs explicit lockfile coverage to count as passing.
Rerun old unscoped PatchPilot checks before using them in a live mission. An
earlier standalone receipt preserves the meaning of its own saved records.

## Human Review Map

Prioritize human attention using:

- security boundary;
- authentication/authorization;
- persistent data;
- external side effects;
- low test coverage;
- model uncertainty;
- high-complexity diff;
- independent-review disagreement.

For each review item, explain what to inspect.

## Approval Relay

Approval surfaces:

- web dashboard;
- CLI;
- Telegram;
- MCP.

All surfaces consume the same typed action request. Telegram must not receive raw secrets or excessive source content.

## Effective permission verification

Compare:

1. requested permission;
2. user-approved permission;
3. runtime-applied permission;
4. observed action.

Record mismatches.

## Build Receipt

Generate:

- mission and contract hash;
- repository, branch, commit;
- models and phases;
- capability-policy snapshot and mechanisms actually used;
- identities and targets;
- intent boundary;
- capacity estimate and actual ledger;
- findings and remediation;
- acceptance criterion verdicts;
- approvals;
- outcome;
- evidence hashes;
- limitations.

Formats:

- JSON (core);
- Markdown (core);
- HTML (post-hackathon).

### Retain a receipt for comparison

`axiomgate mission receipt <id> --format json` prints the latest view, its local
archive path and the SHA-256 of the exported bytes. The latest view stays at
`evidence/<id>-receipt.json` and changes on the next export. The archive is stored
under `.axiomgate/receipts/` by digest, so later exports preserve the earlier file.

Save the printed archive path and digest together. Use them to check those exact
bytes and compare two exports for the same mission and repository.

```text
axiomgate receipt verify <archive-path> --sha256 <digest>
axiomgate receipt compare <earlier-archive> <later-archive>
```

The archive is local state and follows the project's retention practices.
An exact digest verifies against a value the operator already trusts. It does
not authenticate who produced the receipt.

## Integrity

Receipts must derive from stored events and evidence. Consider optional signing after the core flow is stable.
