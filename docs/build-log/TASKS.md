# Master Task Board (v3 - consolidated, ADR-008)

This board is authoritative. Where a phase file conflicts, this board wins. Deadline: **submit by 2026-07-20 evening IST** (official deadline 2026-07-21 17:00 PT; ≥1 day buffer). Credits form before **2026-07-17 12:00 PT**.

26 core tasks. Each is a single-owner workstream sized for parallel agent execution. A checked task requires evidence.

## Status key

- `[ ]` Not started · `[-]` In progress · `[x]` Verified (evidence required) · `[!]` Blocked · `[~]` Deferred

## Foundation (target: Jul 14-15)

- [-] F1 `git init` ✓, baseline `58c1a0a` ✓, `HACKATHON_DELTA.md` ✓, primary thread designated ✓, `CODEX_COLLABORATION.md` ✓ - **remaining: credits form (user, before Jul 17 12:00 PT)**.
- [x] F2 **Hook gate** passed on codex-cli 0.144.0: JSON `permissionDecision:"deny"` enforces (even under bypass); bare exit-2 fails open - never rely on it. Evidence: [`docs/engineering/17-COMPATIBILITY-ADAPTERS.md`](../engineering/17-COMPATIBILITY-ADAPTERS.md), "F2 gate results". `PermissionRequest`/`exec --json` fields verified in G3/R1.
- [x] F3 Scaffold `packages/axiomgate-core` (modules: `mission/`, `runway/`, `guard/`, `runtime/`, `evidence/`) inside the PatchPilot-style monorepo + PatchPilot `packages/core` reuse map. Evidence: [`evidence/public/f3-f4-verification.md`](../../evidence/public/f3-f4-verification.md).
- [x] F4 Canonical schemas from [`docs/design/02-DOMAIN-MODEL.md`](../design/02-DOMAIN-MODEL.md) (contract, action request, approval, evidence, receipt) with validation and hashing. Evidence: [`evidence/public/f3-f4-verification.md`](../../evidence/public/f3-f4-verification.md).
- [x] F5 Demo fixture repo: sanitized synthetic login target, five canonical mission criteria, isolated live-copy preparation, credential-free wrong-target replay staging, a live out-of-scope block path, and a copy-paste headline runbook. Evidence: [`evidence/public/f5-demo-fixture-verification.md`](../../evidence/public/f5-demo-fixture-verification.md).
- [x] F6 Mission contract creation: one-line objective → contract with 3-6 criteria, evidence types, intent boundary → sandbox mapping, GPT-5.6 model plan (Sol/Terra/Luna + effort) with recorded rationale; editable; versioned; hashed. Evidence: [`evidence/public/f6-r1-verification.md`](../../evidence/public/f6-r1-verification.md).

## Environment Guard (target: Jul 15-17)

- [x] G1 Identity resolution (gh identity, git remote, Vercel project/team) + deploy-target existence/ownership proof with evidence capture. Evidence: [`evidence/public/g1-g2-verification.md`](../../evidence/public/g1-g2-verification.md).
- [x] G2 Semantic-action policy engine: ALLOW/DENY/REQUIRE_APPROVAL over the demo action set, target/identity restrictions. Evidence: [`evidence/public/g1-g2-verification.md`](../../evidence/public/g1-g2-verification.md).
- [x] G3 Hook integration: live-proven `PreToolUse` machine-JSON deny plus fixture-tested `PermissionRequest` routing; deny-wins; governed-state hard deny; conservative unknown-shell classification; fail-closed config-hash check at mission start; every received decision persisted as evidence. The non-interactive PermissionRequest limitation remains explicit. Evidence: [`evidence/public/g3-g4-verification.md`](../../evidence/public/g3-g4-verification.md), [`evidence/public/authority-hardening-verification.md`](../../evidence/public/authority-hardening-verification.md).
- [x] G4 Approval flow: exact command-hash binding, expiry, single-use canonical store, CLI/dashboard/Telegram surfaces, external-reviewer defer routing, redacted stage notifications, and live Telegram card/details/approve/deny/re-tap behavior are verified. Telegram decisions require an allowlisted chat plus either a private chat or an explicitly allowlisted clicking user; canonical records retain a masked actor and chat type. Evidence: [`evidence/public/g3-g4-verification.md`](../../evidence/public/g3-g4-verification.md), [`evidence/public/guard-closeout-verification.md`](../../evidence/public/guard-closeout-verification.md), [`evidence/public/telegram-verification.md`](../../evidence/public/telegram-verification.md), [`evidence/public/telegram-actor-auth-verification.md`](../../evidence/public/telegram-actor-auth-verification.md), `apps/web/test/security.test.mjs`.
- [x] G5 Negative test suite: wrong identity/target, approval substitution/mutation/expiry/reuse, boundary escalation, production and unknown-action denial, fail-closed snapshot/input handling, secret non-persistence, and permission mismatch. Evidence: [`evidence/public/guard-closeout-verification.md`](../../evidence/public/guard-closeout-verification.md).

## Codex Runtime + Runway lite (target: Jul 16-17)

- [x] R1 Session adapter: official SDK / `codex exec --json`; sandbox flags from intent boundary; event + token capture; primary session ID preserved. Evidence: [`evidence/public/f6-r1-verification.md`](../../evidence/public/f6-r1-verification.md).
- [x] R2 Builder + independent Verifier role contracts (fresh session, no builder-context inheritance); canonical mission state with stop/resume. Evidence: [`evidence/public/r2-r3-verification.md`](../../evidence/public/r2-r3-verification.md).
- [x] R3 Runway lite: token-actuals ledger, verification reserve, loop-signature detector (pause recommendation), source/confidence-labelled capacity snapshot + expiring-reset reminder, post-limit checkpoint + `mission resume`. Evidence: [`evidence/public/r2-r3-verification.md`](../../evidence/public/r2-r3-verification.md).
- [x] Q1 Real Codex capacity source: defensive `account/rateLimits/read` app-server probe, all reported windows, short cache, and honest UNAVAILABLE fallback. Evidence: [`evidence/public/q1-q4-verification.md`](../../evidence/public/q1-q4-verification.md).
- [x] Q2 Runway live wiring: app-server-first capacity, manual fallback, real-window reserve math, real banked-reset reminder, and post-limit details. Evidence: [`evidence/public/q1-q4-verification.md`](../../evidence/public/q1-q4-verification.md).
- [x] Q3 Model Director `max` tier: full reasoning-effort domain and risk-selected `gpt-5.6-sol/max` recommendation with recorded rationale. Evidence: [`evidence/public/q1-q4-verification.md`](../../evidence/public/q1-q4-verification.md).
- [x] Q4 CLI surfaces: live `runway status` table and doctor account-capacity signal with source/confidence labels. Evidence: [`evidence/public/q1-q4-verification.md`](../../evidence/public/q1-q4-verification.md).
- [x] Q5 Model Director effort labels: app vocabulary (`Light`, `Medium`, `High`, `Xhigh`, `Max`), empirically verified CLI wire mapping (`Light` -> `low`), legacy-contract migration, and an honest non-orchestrated Ultra capability note. Evidence: [`evidence/public/effort-labels-verification.md`](../../evidence/public/effort-labels-verification.md).
- [x] N1 Native AxiomGate skill: repo-discovered governed workflow plus validated global installer artifact. Evidence: [`evidence/public/skill-subagent-verification.md`](../../evidence/public/skill-subagent-verification.md).
- [x] N2 Native verifier artifact: versioned read-only Terra/high custom agent, idempotent `install-codex`, doctor presence checks, and honest fresh-session fallback because 0.144.4 lacks deterministic named-agent selection. Evidence: [`evidence/public/skill-subagent-verification.md`](../../evidence/public/skill-subagent-verification.md).

## Verification via PatchPilot (target: Jul 17-18)

- [x] V1 Mission-level verification API (typed runs, events, findings) with plan derived from criteria + diff. Evidence: [`evidence/public/v1-v4-verification.md`](../../evidence/public/v1-v4-verification.md).
- [x] V2 Check execution: target repo test/build, published PatchPilot OSV scan, and gitleaks-preferred secret scan with labelled heuristic fallback. Semgrep is outside ADR-014's published-CLI boundary. Evidence: [`evidence/public/v1-v4-verification.md`](../../evidence/public/v1-v4-verification.md).
- [x] V3 Validated finding → governed Codex remediation → affected-check rerun; stale evidence excluded when its revision marker differs. Evidence: [`evidence/public/v1-v4-verification.md`](../../evidence/public/v1-v4-verification.md).
- [x] V4 Published PatchPilot CLI integration verified end to end against a real vulnerable fixture, per ADR-014's reframing (PatchPilot remains unmodified). Evidence: [`evidence/public/v1-v4-verification.md`](../../evidence/public/v1-v4-verification.md).

## Evidence Gate + Product (target: Jul 18-19)

- [x] E1 Criterion→evidence verdict engine; completion gate (UNKNOWN/BLOCKED/FAIL/UNVERIFIED block); visible attributed waivers; permission quad mismatches flagged. Evidence: [`evidence/public/e1-e2-verification.md`](../../evidence/public/e1-e2-verification.md).
- [x] E2 Build Receipt JSON/Markdown projected from stored records with a 25-record evidence hash chain + offline `axiomgate receipt verify <file>` and live tamper rejection. Evidence: [`evidence/public/e1-e2-verification.md`](../../evidence/public/e1-e2-verification.md).
- [-] E3 Mission dashboard: the Plan → Guard → Run → Verify → Prove timeline, denial view, proof table, model plan, receipt state, and canonical approval mutations are verified. Richer per-block recovery guidance, explicit risk ordering, and first-run approval-budget UX remain.
- [x] E4 CLI (`doctor`, `mission create/run/resume/verify/receipt`, `receipt verify`, `replay`) + npm distribution. Public `axiomgate@0.1.3` is registry-verified with actor-authorized Telegram callbacks; the fresh-tarball and fresh-`npx` matrices pass, and GitHub contains the synchronized release source. Evidence: [`evidence/public/publish-prep-verification.md`](../../evidence/public/publish-prep-verification.md), [`evidence/public/repo-curation-verification.md`](../../evidence/public/repo-curation-verification.md), [`evidence/public/authority-hardening-verification.md`](../../evidence/public/authority-hardening-verification.md), [`evidence/public/telegram-actor-auth-verification.md`](../../evidence/public/telegram-actor-auth-verification.md), `packages/axiomgate-core/test/replay.test.ts`, `scripts/verify-published.mjs`.

## Submission (target: Jul 19-20)

- [x] S1 Hardening: 314 tests pass (one optional live identity smoke skipped), governed-state and Telegram actor-authorization regressions, receipt tamper rejection, current-tree and history secret/redaction audit, dependency/package/plugin review, Windows fresh-install and clean-clone judge paths, link validation, and docs accuracy/privacy passes are verified. Evidence: `JUDGE-QUICKSTART.md`, `packages/axiomgate-core/test/authority-hardening.test.ts`, `packages/axiomgate-core/test/telegram.test.ts`, `packages/axiomgate-core/test/negative-guard.test.ts`, `packages/axiomgate-core/test/redaction.test.ts`, `scripts/verify-packed.mjs`.
- [x] S2 Replay Lab: three production-logic scenarios are labelled REPLAY (wrong-target block, approved-command mutation denial, missing-evidence completion block), and the live vertical lockout mission is recorded end to end. Evidence: `packages/axiomgate-core/test/replay.test.ts`, [`evidence/public/headline-run-verification.md`](../../evidence/public/headline-run-verification.md).
- [-] S3 `HACKATHON_DELTA.md`, `CODEX_COLLABORATION.md`, submission README, judge path, sample receipt, screenshots, and public evidence pack are complete and sanitized. The primary-thread `/feedback` capture remains a user/session action; no install count or user quote was invented.
- [ ] S4 YouTube video <3:00 per [`docs/submission/14-HACKATHON-SUBMISSION.md`](../submission/14-HACKATHON-SUBMISSION.md) (script first, zero dead seconds, accurate LIVE/REPLAY labels) + Devpost fields with "proof-carrying missions" framing + [`docs/submission/26-OFFICIAL-RULES-COMPLIANCE.md`](../submission/26-OFFICIAL-RULES-COMPLIANCE.md) checklist verified in an independent browser session + **submit ≥1 day early**.

## Stretch - only if F-E are verified done by Jul 18 EOD

- [ ] X1 One scripted Playwright browser check on the fixture app (browser evidence type).
- [ ] X2 Diff-size/risky-path maintainability warning.
- [ ] X3 Scout phase (Luna repo-mapping pass feeding the contract).
- [x] X4 Multi-mechanism equivalence test: shell `gh pr create` and MCP `github_create_pull_request` classify as `pull_request.create`, receive identical policy reasons/verdicts, and persist separate hook evidence. Exact MCP tool matchers extend the generated hook configuration without a wildcard. Evidence: [`evidence/public/cli-mcp-plugin-verification.md`](../../evidence/public/cli-mcp-plugin-verification.md).
- [ ] X5 Malicious capability-description scan (DEFERRED): ADR-014 prevents importing PatchPilot source. Reconsider only when a supported published interface exists and can be verified without expanding the Build Week boundary.

## Deferred beyond Build Week (ADR-008)

- [~] Desktop (Electron/Tauri) app · full quota-scenario normalization (weekly/rolling/promo/team/multi-provider) · context-pressure and compaction management · model/provider transition safety and handoff packs · custom worktree/branch/port/process leases · general browser/e2e orchestration · console/network capture · maintainability engine · capability-discovery generalization · instruction-compilation NLP · non-Codex provider adapters · cross-provider portability proof · remaining 9 replay scenarios · MCP registry/gateway (ADR-004) · production deploy paths.

## Post-event hardening

- [x] H13 Keep dependency and secret evidence scoped to their checks.
- [x] H14 Verify exact local command output for live mission proof.

- [x] H12 Preserve exact receipt exports across repeated CLI invocations.
  Node 24 gates passed 398 tests with one optional live skip. The installed
  tarball verified both export digests and compared the earlier and later
  archives after the latest view changed.

- [x] H11 Preserve deterministic findings through advisory reviews and recover
  completed verification findings from older missions. Apply typed dependency
  verdicts across launcher names. On Node 24, 398 tests passed with one
  optional live skip, including the mixed advisory and deterministic workflow.
  The freshly packed CLI passed its release smoke.

- [x] H1 Local HTTP boundary and maintained verification (ADR-018): reject hostile
  Host/Origin, malformed URLs, unsafe methods and approval content types; preserve
  canonical approval semantics; update affected dependencies; pass full tests,
  package/replay/hosting/docs gates and registry audit; verify Linux/Windows CI.
  [Assessment](../engineering/22-PRE-IMPLEMENTATION-ASSESSMENT.md).
  Evidence: [HTTP hardening verification](../../evidence/public/http-boundary-verification.md),
  [successful Linux/Windows CI](https://github.com/MokiMeow/Axiomgate/actions/runs/42338722785).

- [x] H2 Optional exact receipt digest. Print SHA-256 when writing or reviewing a
  receipt. Verify a trusted expected digest against the same bytes used for
  receipt verification. A mismatch must fail. JSON and Markdown receipts
  remain compatible without the flag.
  Windows verification passed on Node 26 with 376 tests and one optional live
  skip. The fresh tarball accepted the matching digest and returned exit 1 for
  a mismatch. [Assessment](../engineering/22-PRE-IMPLEMENTATION-ASSESSMENT.md),
  [packed CLI check](../../scripts/verify-packed.mjs).

- [x] H5 Use latest evidence per source and command in mission status and
  offline receipt verification.
  Node 24 passed 382 tests with one optional live skip. The packed CLI
  passed the existing sample receipt and comparison checks.
  [Assessment](../engineering/22-PRE-IMPLEMENTATION-ASSESSMENT.md).

- [x] H6 Commit approval records atomically under the existing lock. Verify
  preservation after a failed replacement and that exactly one process can
  consume an approval.
  [Assessment](../engineering/22-PRE-IMPLEMENTATION-ASSESSMENT.md).

- [x] H7 Bind verification evidence to the observed Git revision. A tracked
  edit should make prior live evidence stale. Verification must detect a
  revision change across a check and fail closed for untracked inputs.
  Node 24 passed 387 tests with one optional live skip. A fresh tarball
  verified a local test result, rejected the later revision, and still
  verified the saved receipt offline.
  [Assessment](../engineering/22-PRE-IMPLEMENTATION-ASSESSMENT.md).

- [x] H8 Bind new waivers to the reviewed revision and contract. Preserve
  historical offline verification and verify that stale live waivers require
  a new local decision.
  Node 24 passed 388 tests and one optional live skip. The freshly packed CLI
  rejected a waiver after the next edit and verified the earlier receipt offline.
  [Assessment](../engineering/22-PRE-IMPLEMENTATION-ASSESSMENT.md).

- [x] H9 Serialize local waiver updates and publish complete records after a
  successful flush. Verify concurrent decisions and recovery after a failed
  publication. Node 24 passed 388 tests with one optional live skip. Two
  independently launched installed commands retained both decisions.
  [Assessment](../engineering/22-PRE-IMPLEMENTATION-ASSESSMENT.md).

- [x] H10 Preserve PatchPilot findings and dependency coverage in mission
  evidence. Verify direct-only, malformed and full lockfile results through
  status and receipt checks. Node 24 passed 397 tests with one optional
  live skip. The cold package and documentation gates passed.
  [Assessment](../engineering/22-PRE-IMPLEMENTATION-ASSESSMENT.md).

- [x] H4 Verify receipt evidence and criterion identity, action and approval
  references, and permission totals through the offline verifier.
  On Node 24, 379 tests passed with one optional live skip. The freshly
  packed CLI rejected a mismatched permission summary.
  [Assessment](../engineering/22-PRE-IMPLEMENTATION-ASSESSMENT.md),
  [packed CLI check](../../scripts/verify-packed.mjs).

- [x] H3 Compare two offline-verified Build Receipts. Reject unrelated pairs and
  report changes to outcomes, criterion definitions, verdicts, waivers and
  evidence citations. Expose a readable table and JSON.
  Windows verification passed on Node 26 with 377 tests and one optional live
  skip. The fresh tarball compared an incomplete receipt with a complete one,
  then rejected malformed and invalid-evidence candidates with exit 1.
  [Assessment](../engineering/22-PRE-IMPLEMENTATION-ASSESSMENT.md),
  [packed CLI check](../../scripts/verify-packed.mjs).
