# Judge Quickstart

This path verifies the core governance and receipt claims without personal credentials. Use Node.js 24 and pnpm 10.33.0 for the workspace commands. The published CLI declares Node.js 20 or later.

## Clean-clone path

```powershell
git clone https://github.com/mokimeow/axiomgate.git
Set-Location axiomgate
pnpm install --frozen-lockfile
pnpm typecheck
pnpm test
pnpm build
node apps/cli/dist/index.js replay all
node apps/cli/dist/index.js receipt verify scripts/fixtures/publish-receipt.json
```

Expected results:

- `replay all` reports three `PASS` rows: `EXISTS_NOT_OWNED`, approval command-hash mismatch, and `INCOMPLETE / UNVERIFIED`;
- receipt verification reports `PASS · RECEIPT INTEGRITY` and exits 0.

## Live command-log proof

From the repo root, run the focused local fixture and the packed CLI checks.

```powershell
pnpm exec vitest run packages/axiomgate-core/test/verification-run.test.ts -t "treats missing or changed latest captured output"
pnpm build
pnpm publish:check
```

The focused fixture changes and removes its latest test log. Live status
becomes `UNKNOWN` and the previously saved receipt verifies offline. The
package check builds and installs a local tarball, then checks the installed
command, proof replay and receipt verification.

## Tamper proof

```powershell
node scripts/tamper-receipt.mjs scripts/fixtures/publish-receipt.json .local/tampered-receipt.json
node apps/cli/dist/index.js receipt verify .local/tampered-receipt.json
```

The second command must report `FAIL · RECEIPT INTEGRITY` and return a non-zero exit code. The tampered copy stays under ignored `.local/`.

## Published-package path

The published 0.1.3 clean-machine path is:

```powershell
npx -y axiomgate@0.1.3 doctor
npx -y axiomgate@0.1.3 replay all
npx -y axiomgate@0.1.3 receipt verify scripts/fixtures/publish-receipt.json
```

The receipt path in the last command assumes this repository is the current directory. No GitHub, Vercel, Telegram, or Codex login is used by replay or offline receipt verification.

## Optional authenticated lifecycle

With Codex authenticated on a disposable workspace:

```powershell
node apps/cli/dist/index.js mission create --objective "Add a tested local change" --project .
node apps/cli/dist/index.js mission run <mission-id> --project .
node apps/cli/dist/index.js mission review <mission-id> --project .
node apps/cli/dist/index.js mission verify <mission-id> --project .
node apps/cli/dist/index.js mission status <mission-id> --project .
node apps/cli/dist/index.js mission receipt <mission-id> --format json --project .
```

`<mission-id>` is intentional command output substitution, not an unfinished repository placeholder. Use only a disposable target: the mission guard can modify files within its declared boundary.

## Optional Telegram approval relay

Set `TELEGRAM_BOT_TOKEN` and a comma-separated `TELEGRAM_CHAT_ID` allowlist in the environment or ignored `.local/telegram.env`. Private chat is the default. For group or supergroup approvals, also set `TELEGRAM_USER_ID` to the comma-separated numeric IDs of users allowed to decide. Then run:

```powershell
node apps/cli/dist/index.js telegram test
node apps/cli/dist/index.js telegram watch --project <governed-workspace>
```

The relay uses Bot API long polling only: it opens no webhook or public listener. Every decision requires an allowlisted chat. Without `TELEGRAM_USER_ID`, only private-chat callbacks are accepted. With it, the clicking `callback.from.id` must also match; a group member cannot approve merely because the group is allowlisted. Approval records keep a masked actor and chat type while preserving exact-command binding, expiry, and single use. Stage notifications send objective, workspace, action, target, and a best-effort redacted command to Telegram. `TELEGRAM_NOTIFY=approvals` suppresses stage notifications; `TELEGRAM_NOTIFY=off` disables the surface; the default is `all` when configured.

## Labels and limitations

- The three built-in scenarios are labelled `REPLAY` and use deterministic synthetic data.
- The headline evidence pack is labelled `LIVE` where real Codex, test, and scan execution occurred.
- Workspace checks were verified on Windows 11 with Node.js 24. See the platform matrix in the [README](README.md#judge-path-and-platform-support).
- Production deployment is outside Build Week scope and is refused.
