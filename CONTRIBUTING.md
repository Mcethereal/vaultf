# Contributing to VaultF

Thanks for your interest. VaultF handles real credentials — the bar for correctness is high, and security-sensitive changes get extra scrutiny.

Everyone taking part is expected to follow the [Code of Conduct](CODE_OF_CONDUCT.md).

## Ground rules

- **No plaintext.** Values, passphrases, and keys must never appear in logs, error messages, comments, or test fixtures. Use `fake-test-value-xyz` style placeholders in tests.
- **No real data in the repo.** The `.gitignore` excludes `*.db`, `salt.bin`, `sessions/`, `audit.log`, and `.env`. Never bypass this.
- **Audit-first.** Any code path that reads a secret must call `writeAudit` before returning the value. If the audit write fails, the read must fail.
- **Tests before merging.** `npm test` must pass. Add a test for any new behaviour that touches crypto, auth, or MCP tools.

## Setup

```bash
git clone https://github.com/Mcethereal/vaultf
cd vaultf
npm install
cp .env.example .env
npm test          # every suite should pass on a clean clone
npm run lint      # zero TypeScript errors
```

## Project structure

```
src/
  server/     Express API — auth, crypto, db, profiles, secrets, audit
  mcp/        MCP server — tool definitions, stdio transport
  mail/       Opt-in mail module (Zoho), agent-opaque tokens
  cli/        `vaultf` command: status, doctor, mcp-config, providers
  ui/         Vite SPA — vanilla TypeScript, no framework
  shared/     Types and the provider registry shared by server, CLI and UI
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

## Adding a provider (logo, grouping, connector)

1. Add an entry to `PROVIDERS` in `src/shared/providers.ts`: id, name, brand colour, hosts, keywords.
2. Regenerate the logos from [Simple Icons](https://simpleicons.org) (CC0):
   ```bash
   npm pack simple-icons && tar xzf simple-icons-*.tgz
   npm run brands -- ./package/icons
   ```
   Providers Simple Icons does not carry get a monogram (set `mono`).
3. Redraw the README services wall: `npx tsx scripts/readme-art.ts`.
4. Optional: add a connector in `src/ui/components/connectors.ts` with the token page URL and fields.
5. Add a line to `tests/providers.test.ts` if detection needs a special case.

## Docs and graphics

- README graphics live in `.github/assets/`. `scripts/readme-art.ts` redraws the banner, architecture diagram and services wall from the app's own logo and provider list.
- Screenshots and the setup GIF must use a throwaway vault with fake values. Never record a real vault.
- The in-app Docs page (`src/ui/components/docs.ts`) should match the README when you add a tool or route.
- Refresh the code graph in `graphify-out/` with every change you push: `pip install graphifyy && graphify update .` (no API cost). Commit `graph.json`, `graph.html` and `GRAPH_REPORT.md`.

## What to work on

Good first contributions:
- **More connectors** — see "Adding a provider" above. Fly.io, Railway, Render and Neon are wanted.
- **Backup/restore** — an encrypted export of the vault from Settings.
- **CLI** — `src/cli/index.ts` has `status`, `doctor`, `mcp-config` and `providers`; `lock` and `audit tail` would help.
- **Mail providers** — Gmail and Microsoft 365 next to Zoho in `src/mail/`.

## Pull request checklist

- [ ] `npm test` passes
- [ ] `npm run lint` passes (zero TypeScript errors)
- [ ] `.bat` files stay ASCII + CRLF (`node scripts/check-bat.mjs`)
- [ ] Code graph refreshed (`graphify update .`)
- [ ] No real credentials or vault data files committed
- [ ] Audit log coverage for any new secret-reading code path
- [ ] `README.md` updated if you added/changed a public interface (MCP tools, API routes, config options)

## Security issues

Please report vulnerabilities privately — open a GitHub Security Advisory rather than a public issue.
