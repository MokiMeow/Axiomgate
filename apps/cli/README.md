# AxiomGate

AxiomGate turns Codex work into proof-carrying missions. It bounds agent authority, verifies outcomes with machine evidence, and emits receipts that anyone can check offline.

## Quickstart

```sh
npx -y axiomgate@0.1.3 doctor
npx -y axiomgate@0.1.3 replay all
npx -y axiomgate@0.1.3 mission create --objective "Add a tested security fix" --project .
npx -y axiomgate@0.1.3 mission run <mission-id> --project .
npx -y axiomgate@0.1.3 mission verify <mission-id> --project .
npx -y axiomgate@0.1.3 mission receipt <mission-id> --format json --project .
npx -y axiomgate@0.1.3 receipt verify ./evidence/<mission-id>-receipt.json
```

The completion gate accepts fresh command, API, or hook evidence - never model prose. Consequential actions remain bound to the mission policy, identity, target, and exact approved command.

The CLI built from this checkout pins live verification to the clean Git commit
or a fingerprint of tracked edits and the Git index. Stage intended new files before
verifying. Verification cannot establish freshness when the revision is
unavailable or changes while a check runs. After editing or staging, rerun
verification before generating a receipt.

`mission waive` records a local risk decision for one criterion, the current
revision and the current mission contract. Source or contract changes require
reviewing the waiver again. Reissue legacy unbound decisions for live proof.
Offline verification accepts the historical unbound format, which carries no
revision claim. An independently recorded digest identifies the exact archived
receipt used for review.

Waiver writers serialize changes to the local waiver file. An interrupted
write leaves the last published decisions readable. If the command reports a
retained `waivers.json.lock`, confirm the original writer has stopped before
clearing the lock and retrying.

PatchPilot evidence preserves the subprocess exit code, the interpreted
result and the reported dependency coverage. A clean result passes when
lockfile coverage is explicit. A clean direct-only or unscoped result stays
unknown. Review findings even when the advisory provides no fixed version.
Dependency relationships alone carry no reachability verdict.
Displayed fixed versions come from the producer and remain unverified.

The CLI built from this repository prints a SHA-256 digest when writing or
verifying a receipt. Pass a digest obtained through a trusted channel to confirm
the exact JSON or Markdown bytes, including whitespace. Receipt verification
still checks the embedded contract, evidence chain, and completion verdict.

```sh
node apps/cli/dist/index.js receipt verify ./evidence/<mission-id>-receipt.json --sha256 <64-hex-digit-digest>
```

Compare two JSON or Markdown receipts for the same mission and recorded
repository remote. Both receipts must pass offline verification. The command
shows changes to outcomes, revisions and criterion proof. Use `--json` for the
before-and-after definitions, verdicts, waivers and exact evidence citations.

Offline verification checks receipt consistency against the claims in each
file, including mission-scoped evidence, approval references and permission
totals recomputed from action records. The comparison uses the mission and repository labels recorded in those
files. Verify any independently supplied trusted SHA-256 before relying on a
receipt from another party.

For each criterion, only the latest attempt of a check on the receipt revision
counts. Check identity includes its source and command. A historical receipt
whose verdict conflicts with a later recorded attempt must be regenerated.

```sh
node apps/cli/dist/index.js receipt compare before.json after.md --json
```

Telegram approval callbacks default to allowlisted private chats. Group use requires both an allowlisted chat and an explicit `TELEGRAM_USER_ID` actor allowlist.

Approval creation and updates publish a complete local record under its lock.
If an approval process stops abruptly, a retained lock can block further
changes to that approval. Review the local state before clearing a stale lock.

Repository and full documentation: [github.com/mokimeow/axiomgate](https://github.com/mokimeow/axiomgate)
