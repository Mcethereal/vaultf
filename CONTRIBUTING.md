# Contributing to VaultF

Thanks for your interest. VaultF handles real credentials — the bar for correctness is high, and security-sensitive changes get extra scrutiny.

## Ground rules

- **No plaintext.** Values, passphrases, and keys must never appear in logs, error messages, comments, or test fixtures. Use `fake-test-value-xyz` style placeholders in tests.
- **No real data in the repo.** The `.gitignore` excludes `*.db`, `salt.bin`, `sessions/`, `audit.log`, and `.env`. Never bypass this.
- **Audit-first.** Any code path that reads a secret must call `writeAudit` before returning the value. If the audit write fails, the read must fail.
- **Tests before merging.** `npm test` must pass. Add a test for any new behaviour that touches crypto, auth, or MCP tools.

## Setup

```bash
git clone https://github.com/your-username/vaultf
cd vaultf
npm install
cp .env.example .env
npm test          # all five suites should pass on a clean clone
npm run lint      # zero TypeScript errors
```

## Project structure

```
src/
  server/     Express API — auth, crypto, db, profiles, secrets, audit
  mcp/        MCP server — tool definitions, stdio transport
  ui/         Vite SPA — vanilla TypeScript, no framework
  shared/     Types shared between server and UI
tests/        Vitest test suites
```

Data lives in `%LOCALAPPDATA%\VaultF` (Windows) or `~/.vaultf` (others), never in the repo.

## Running in dev

```bash
# Terminal 1 — API
npm run dev

# Terminal 2 — UI (hot reload)
npm run ui
```

## What to work on

Good first contributions:
- **Change passphrase** — the Settings page has a placeholder; needs a `/api/change-passphrase` endpoint that re-derives the key and re-encrypts all fields.
- **CLI** — `src/cli/` exists but is empty. The spec has a full command list.
- **Backup/restore** — `src/server/backup.ts` has the crypto; the UI Settings page and a `/api/backup` route still need to be wired up.
- **Linux/macOS testing** — most dev has been on Windows. Cross-platform CI coverage would help.

## Pull request checklist

- [ ] `npm test` passes
- [ ] `npm run lint` passes (zero TypeScript errors)
- [ ] No real credentials or vault data files committed
- [ ] Audit log coverage for any new secret-reading code path
- [ ] `README.md` updated if you added/changed a public interface (MCP tools, API routes, config options)

## Security issues

Please report vulnerabilities privately — open a GitHub Security Advisory rather than a public issue.
