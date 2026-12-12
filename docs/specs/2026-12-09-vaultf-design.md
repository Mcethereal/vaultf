# VaultF — Design Spec
**Date:** 2026-12-09  
**Author:** Ibrahim Harun  
**Status:** Draft — awaiting approval

---

## 1. Purpose

VaultF is a local-first, encrypted identity vault for a single owner. It stores credentials, MCP server configurations, environment variables, AI context strings, and personal notes across multiple isolated profiles. Any AI agent running on the same machine can query it via an MCP server — but only after the owner has unlocked the vault with their master passphrase, and only using a named agent key the owner issued.

The codebase is open-sourceable (MIT). The data never is.

---

## 2. Goals and Non-Goals

### Goals
- Encrypt all sensitive values at rest using libsodium (XSalsa20-Poly1305)
- Derive the encryption key solely from a master passphrase + salt (Argon2id); no key stored anywhere
- Require explicit passphrase unlock before any read is possible
- Issue per-agent named session tokens (scoped to a passphrase session) so the audit log identifies callers
- Expose an MCP server (stdio + HTTP) and a REST API, both on `127.0.0.1` only
- Serve an optional local web UI from the same process
- Log every credential read: timestamp, profile, item name, caller agent — never the value
- Produce a codebase a stranger can clone, build, and run without any of Ibrahim's data appearing

### Non-Goals
- Cloud sync or remote access
- Multi-user / team vaults
- Browser extension
- Jarvis integration (deferred)
- Electron packaging (deferred)

---

## 3. Profiles

Three profiles ship by default; more can be added in the UI.

| Handle | Display name | Contents |
|---|---|---|
| `webfixies` | Webfixies | Cloudflare account #1, Zoho workspace, project notes |
| `company` | Dad's Company | Cloudflare account #2, Zoho, Gmail, work notes |
| `personal` | Personal | Cloudflare account #3, Bitwarden, Discord, Gmail, personal notes |

Each profile is a logical namespace. Its secrets are encrypted independently — a bug or agent scoped to one profile cannot read another's values.

---

## 4. Data Model

### Storage location
```
%LOCALAPPDATA%\VaultF\
  vault.db          # SQLite database (fields encrypted, not whole-file)
  vault.db-wal      # SQLite WAL
  salt.bin          # 32-byte Argon2id salt, written once on init, never changes
  audit.log         # append-only JSONL, never contains secret values
  sessions/         # ephemeral session token files (cleared on lock/restart)
```

This path is **outside** the git repository. The repo root (`D:\Vault_F`) contains only code.

### Schema (logical — fields stored as encrypted blobs)

**profiles**
```
id          TEXT PRIMARY KEY   -- slug, e.g. "webfixies"
display     TEXT               -- "Webfixies"
color       TEXT               -- hex accent for UI
created_at  INTEGER
```

**secrets**
```
id          TEXT PRIMARY KEY   -- uuid
profile_id  TEXT               -- FK → profiles.id
category    TEXT               -- "credential" | "env" | "note" | "mcp" | "context"
label       TEXT ENCRYPTED     -- display name, e.g. "Cloudflare – Webfixies"
value       TEXT ENCRYPTED     -- primary secret value (token, password, key)
metadata    TEXT ENCRYPTED     -- JSON blob (see Credential Fields below)
created_at  INTEGER
updated_at  INTEGER
```

### Credential Fields (inside `metadata` JSON)

Every secret can carry structured fields. For `category = "credential"`:

```json
{
  "url": "https://dash.cloudflare.com",        // stored as-is; UI auto-links it
  "url_normalized": "dash.cloudflare.com",     // hostname extracted for display
  "username": "ibrahim@webfixies.com",
  "token": "<encrypted separately in value>",  // value field holds the primary token
  "secret_value": "...",                       // secondary secret (e.g. API secret key)
  "notes": "Zone ID: abc123",
  "tags": ["cloudflare", "dns"],
  "extras": [                                  // unlimited user-defined key/value pairs
    { "key": "Account ID", "value": "..." },
    { "key": "Zone ID",    "value": "..." }
  ]
}
```

For `category = "env"`: `{ "var_name": "CF_API_TOKEN", "notes": "" }`  
For `category = "mcp"`: `{ "command": "node", "args": [], "env": {}, "notes": "" }`  
For `category = "context"`: `{ "markdown": "...", "notes": "" }`  
For `category = "note"`: `{ "markdown": "...", "tags": [] }`

The UI renders a tailored form for each category. Unknown categories fall back to raw key/value extras.

**agent_keys**
```
id          TEXT PRIMARY KEY   -- uuid
name        TEXT               -- "freebuff", "kiro", "antigravity"
key_hash    TEXT               -- bcrypt of the raw agent key
profiles    TEXT               -- JSON array of profile slugs this agent may read
can_write   INTEGER            -- 0 = read-only, 1 = read-write
created_at  INTEGER
revoked_at  INTEGER            -- NULL = active
```

**audit_log** (append-only, written to both DB and `audit.log` file)
```
id          TEXT PRIMARY KEY
ts          INTEGER
profile_id  TEXT
item_id     TEXT
item_label  TEXT               -- label only, never the value
action      TEXT               -- "read" | "list" | "unlock" | "lock" | "create" | "delete"
caller      TEXT               -- agent name or "ui"
ip          TEXT               -- always 127.0.0.1 for local
```

---

## 5. Encryption Design

### Key derivation
```
salt        = random 32 bytes, written to salt.bin on first init, never regenerated
key         = Argon2id(passphrase, salt, m=65536, t=3, p=1) → 32 bytes
```

The derived key exists only in memory for the duration of a session. It is zeroed when the vault locks.

### Field encryption
Each `label`, `value`, and `metadata` field is encrypted individually:
```
nonce       = random 24 bytes per field
ciphertext  = XSalsa20-Poly1305(key, nonce, plaintext)
stored      = base64(nonce || ciphertext)
```

This means:
- Two identical values produce different ciphertexts (nonce is random)
- A single compromised field does not expose others
- The SQLite file is safe to inspect raw — no plaintext visible

### What is NOT encrypted
- Profile slugs and display names (low sensitivity; needed for fast profile listing without decryption)
- Audit log entries (by design — values are never written there)
- `agent_keys.key_hash` (bcrypt hash, not the key itself)

---

## 6. Session and Agent Authentication

### Unlock flow
1. Owner POSTs `{ passphrase }` to `POST /api/unlock` (or submits via UI)
2. Server derives the key via Argon2id; if the derived key successfully decrypts a known test blob, the passphrase is correct
3. Server stores the derived key in memory only, generates a random 256-bit **session token**, writes it to `sessions/<uuid>.token`
4. Session token is returned to the UI (stored in memory, never in localStorage) and also becomes available for agents

### Agent authentication (B + C combined)
Agents hold two things:
1. **Agent key** — a long random string the owner generates in the UI and gives to the agent once (stored in the agent's MCP config). This proves identity.
2. **Session token** — issued after the owner's unlock. Agents exchange their agent key + session token for a **scoped read token** valid for that session only.

```
POST /api/agent/auth
Body: { agent_key: "<raw key>", session_token: "<session token>" }
Response: { scoped_token: "<jwt>", profiles: [...], expires_at: ... }
```

The scoped token:
- Is a signed JWT (HS256, signed with a per-session secret)
- Contains the agent's allowed profiles and write permission
- Expires when the vault locks or after 6 hours, whichever comes first
- Must be passed as `Authorization: Bearer <scoped_token>` on every subsequent request

If the vault is locked (no active session), all agent auth attempts return `401 Vault locked`. Agents cannot read anything while the owner is away.

---

## 7. MCP Server

The vault exposes an MCP server on two transports simultaneously:

**stdio** — for agents launched as child processes (classic MCP pattern)  
**HTTP/SSE** — for agents connecting over loopback (`http://127.0.0.1:<port>/mcp`)

### MCP Tools

| Tool | Description | Required scope |
|---|---|---|
| `list_profiles` | List profiles the agent key is allowed to access | any valid scoped token |
| `list_secrets` | List secret labels + categories in a profile (no values) | profile read |
| `get_secret` | Retrieve a decrypted value by ID | profile read |
| `get_context` | Get the AI context string for a profile | profile read |
| `list_mcp_servers` | Get MCP server configs for a profile | profile read |
| `create_secret` | Create a new secret | profile write |
| `update_secret` | Update an existing secret | profile write |

Every tool call is written to the audit log before the response is returned. If the write fails, the tool call fails (audit-first).

### MCP server config (for agents to paste into their mcp.json)
```json
{
  "mcpServers": {
    "vaultf": {
      "command": "node",
      "args": ["D:\\Vault_F\\dist\\mcp-stdio.js"],
      "env": {
        "VAULTF_AGENT_KEY": "<agent key from UI>",
        "VAULTF_SESSION_FILE": "%LOCALAPPDATA%\\VaultF\\sessions\\current.token"
      }
    }
  }
}
```

---

## 8. REST API

All endpoints: `127.0.0.1` only. No CORS. Strict CSP on UI routes.

```
POST   /api/unlock                    # derive key, start session
POST   /api/lock                      # zero key, invalidate session
GET    /api/status                    # { locked: bool, profiles_count: int }

GET    /api/profiles                  # list profiles (UI auth)
POST   /api/profiles                  # create profile
PUT    /api/profiles/:id              # update profile
DELETE /api/profiles/:id              # delete profile + all its secrets

GET    /api/profiles/:id/secrets      # list (labels only unless ?reveal=1 + UI auth)
POST   /api/profiles/:id/secrets      # create secret
GET    /api/secrets/:id               # get secret + decrypted value (UI auth)
PUT    /api/secrets/:id               # update secret
DELETE /api/secrets/:id               # delete secret

GET    /api/agents                    # list agent keys (names + scopes, never raw keys)
POST   /api/agents                    # generate new agent key
DELETE /api/agents/:id                # revoke agent key
POST   /api/agent/auth                # exchange agent key + session token for scoped token

GET    /api/audit                     # paginated audit log
GET    /api/audit/export              # download as JSONL

POST   /api/backup                    # encrypted backup to chosen path
POST   /api/restore                   # restore from encrypted backup
```

---

## 9. Web UI

Served from `http://127.0.0.1:<port>/` by the same Node process. Rendered as a single-page app (vanilla TypeScript + Vite, no heavy framework — keeps the bundle auditable).

### Screens

**Unlock screen**
- Passphrase input (no show/hide toggle — prevents shoulder-surfing)
- "Unlock Vault" button
- Version + "first run" setup wizard if no vault exists yet

**Main layout**
- Left sidebar: profile switcher + nav (Credentials, MCP Servers, Context, Notes, Agents, Audit Log, Settings)
- Top bar: profile color accent, lock button, vault status indicator

**Credentials view**
- Card list of secrets (label, category icon, last-updated)
- Click to reveal value — 30-second auto-clear clipboard on copy
- Add / Edit / Delete with confirmation
- Search + filter by category

**MCP Servers view**
- List of MCP server configs per profile
- Inline JSON editor with schema validation
- One-click "copy to mcp.json snippet"

**Context view**
- Free-text AI context string per profile (what the agent should know about this identity)
- Markdown preview

**Agents view**
- List of agent keys (name, scopes, created, last used, revoked status)
- "Generate new agent key" — shows raw key once, never again
- Revoke button

**Audit Log view**
- Paginated table: time, profile, item, action, caller
- Filter by profile / caller / action
- Export as JSONL

**Settings**
- Change passphrase (re-encrypts all fields with new key)
- Auto-lock timer (5 / 15 / 30 / 60 min of inactivity)
- Backup / restore
- Danger zone: wipe vault

---

## 10. CLI

A thin CLI for headless use and scripting:

```bash
vaultf unlock                          # prompt passphrase, start daemon
vaultf lock                            # lock and zero key
vaultf status                          # print locked/unlocked
vaultf get <profile> <label>           # print decrypted value to stdout
vaultf list <profile>                  # list labels (no values)
vaultf add <profile> --label <l> --category <c>  # prompt for value
vaultf agents list
vaultf agents new --name <n> --profiles <p1,p2>
vaultf agents revoke <id>
vaultf audit --tail 20
vaultf backup --out <path>
```

---

## 11. Project Structure

```
D:\Vault_F\
├── src/
│   ├── server/
│   │   ├── index.ts          # Express app, routes, startup
│   │   ├── auth.ts           # unlock/lock, session management
│   │   ├── crypto.ts         # Argon2id key derivation, field encrypt/decrypt
│   │   ├── db.ts             # SQLite setup, migrations
│   │   ├── profiles.ts       # profile CRUD
│   │   ├── secrets.ts        # secrets CRUD
│   │   ├── agents.ts         # agent key management
│   │   ├── audit.ts          # audit log writer + reader
│   │   └── backup.ts         # encrypted backup/restore
│   ├── mcp/
│   │   ├── server.ts         # MCP tool definitions
│   │   ├── stdio.ts          # stdio transport entry point
│   │   └── http.ts           # HTTP/SSE transport
│   ├── ui/
│   │   ├── index.html
│   │   ├── main.ts           # SPA entry
│   │   ├── components/       # unlock, sidebar, credentials, agents, audit, settings
│   │   ├── api.ts            # typed fetch wrapper
│   │   └── styles/           # Tailwind config + base styles
│   ├── cli/
│   │   └── index.ts          # CLI entry (commander)
│   └── shared/
│       └── types.ts          # shared TypeScript interfaces
├── tests/
│   ├── crypto.test.ts        # encrypt/decrypt round-trip, wrong passphrase
│   ├── profile-isolation.test.ts  # profile A cannot read profile B
│   ├── audit.test.ts         # every read produces an audit entry
│   ├── agent-auth.test.ts    # locked vault rejects all agent reads
│   └── no-data-leak.test.ts  # fresh clone contains zero real data
├── docs/
│   └── specs/
│       └── 2026-12-09-vaultf-design.md   # this file
├── .gitignore                # excludes vault.db, salt.bin, sessions/, audit.log, .env
├── .env.example              # PORT=4737, UI_ENABLED=true — no secrets
├── package.json
├── tsconfig.json
├── vite.config.ts            # UI bundler
├── README.md
├── CONTRIBUTING.md
└── LICENSE                   # MIT
```

---

## 12. Security Constraints

| Constraint | Implementation |
|---|---|
| No plaintext at rest | All `label`, `value`, `metadata` fields encrypted before SQLite insert |
| No plaintext in logs | Audit log writer asserts `value` field is absent before writing |
| No plaintext in errors | Error messages redact any object containing a `value` or `passphrase` key |
| Localhost only | Express bound to `127.0.0.1`; IPv6 `::1` rejected |
| No telemetry | Zero outbound HTTP calls from the server process |
| CSP | `default-src 'self'; script-src 'self'; style-src 'self'; connect-src 'self'` |
| Rate limiting | `/api/unlock` → 5 attempts per minute; lockout 15 min on 5 consecutive fails |
| Clipboard hygiene | UI clears clipboard after 30 seconds via `navigator.clipboard.writeText('')` |
| Session expiry | Sessions expire after `AUTO_LOCK_MINUTES` of inactivity (default 60) |
| Backup encryption | Backups are encrypted with the same key before writing; never plaintext exports |
| Git safety | `salt.bin`, `vault.db`, `sessions/`, `audit.log`, `.env` in `.gitignore`; CI runs gitleaks |
| Agent write scope | Write operations require explicit `can_write: true` on the agent key |

---

## 13. Open Source Packaging

The repo ships with:
- **README.md** — setup guide, MCP integration snippet, security model explanation
- **CONTRIBUTING.md** — how to submit PRs, what goes in `.gitignore`, data path conventions
- **.gitignore** — excludes `%LOCALAPPDATA%\VaultF\` contents, `.env`, any `*.db`, `*.bin`, `sessions/`
- **GitHub Actions** — `gitleaks` scan on every push to prove no credentials leaked
- A test (`no-data-leak.test.ts`) that asserts a fresh clone produces an empty vault on `npm run init`

Ibrahim's actual credential data lives only in `%LOCALAPPDATA%\VaultF\` and is never committed.

---

## 14. Stack

| Layer | Choice | Reason |
|---|---|---|
| Runtime | Node.js 22 LTS | Stable, broad libsodium binding support |
| Language | TypeScript 5 | Type safety on crypto interfaces matters here |
| HTTP server | Express 4 | Minimal, well-audited |
| SQLite | better-sqlite3 | Synchronous, no async gotchas with encryption |
| Crypto | libsodium-wrappers | Audited, covers Argon2id + XSalsa20-Poly1305 |
| MCP | @modelcontextprotocol/sdk | Official SDK, stdio + HTTP transports |
| UI bundler | Vite | Fast, small output, easy CSP |
| UI styling | Tailwind CSS 4 | Utility-first, easy to audit |
| CLI | commander | Lightweight |
| Tests | Vitest | Same TS config as source |

**Total production dependencies target: under 15 packages.** Every dependency must be justifiable by name in the README.

---

## 15. Done Criteria

The system is complete when:

1. `npm install && npm run dev` starts the service and UI with no errors
2. Owner can unlock vault, create a profile, add a credential
3. An agent (Freebuff or Kiro) connects via MCP, calls `get_secret`, receives the decrypted value
4. The audit log shows that read: timestamp, profile, label, agent name — no value
5. Locking the vault causes the next agent `get_secret` call to return `401 Vault locked`
6. A fresh `git clone` followed by `npm install && npm run init` produces an empty vault — no Ibrahim data
7. All five test suites pass

---

*End of spec.*
