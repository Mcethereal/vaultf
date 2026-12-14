<p align="center">
  <img src=".github/assets/banner.svg" alt="VaultF: every account your agents need, encrypted, local, unlocked only by you" width="100%">
</p>

<p align="center">
  <a href="https://github.com/Mcethereal/vaultf/actions/workflows/ci.yml"><img alt="CI" src="https://github.com/Mcethereal/vaultf/actions/workflows/ci.yml/badge.svg"></a>
  <img alt="License: MIT" src="https://img.shields.io/badge/license-MIT-6366F1">
  <img alt="Node 22+" src="https://img.shields.io/badge/node-%E2%89%A522-8B5CF6">
  <img alt="MCP" src="https://img.shields.io/badge/MCP-server-06B6D4">
  <img alt="Local only" src="https://img.shields.io/badge/network-127.0.0.1%20only-10B981">
</p>

<p align="center">
  <a href="#quick-start">Quick start</a> ·
  <a href="#connecting-an-ai-agent-via-mcp">Connect an agent</a> ·
  <a href="#mcp-tools">MCP tools</a> ·
  <a href="#cli">CLI</a> ·
  <a href="#security">Security</a> ·
  <a href="CONTRIBUTING.md">Contributing</a>
</p>

# VaultF

> **Local-first encrypted credential vault for AI agents.**
> Two Cloudflare accounts, three GitHub logins, a stack of Zoho mailboxes: keep them all in one vault, grouped by profile and service. Agents read them over MCP, only while you have it unlocked.

No cloud. No telemetry. Everything stays on your machine, encrypted at rest.
The only outbound connections are ones you turn on yourself: the optional mail module (Zoho hosts only) and `credential_request` calls to hosts you allowlist on a credential.

| | |
|---|---|
| 🔐 **Encrypted by default** | Argon2id key derivation, every field sealed with XSalsa20-Poly1305. The key lives in memory and is gone on lock. |
| 🧩 **Many accounts per service** | Profiles (Work, Clients, Personal) hold as many accounts per provider as you need. VaultF recognises 30+ services and shows their logos. |
| 🤖 **Built for agents** | An MCP server with `list_accounts`, `get_secret_by_label`, `get_context` and opt-in mail tools. Scoped, expiring, audited. |
| 🧰 **UI, CLI and MCP** | A polished web UI, a `vaultf` CLI (`doctor`, `mcp-config`), and one-click Claude Desktop setup on Windows. |
| 📜 **Audit everything** | Every read is logged with caller and label. Never the value. |

### See it in 30 seconds

Set a passphrase, add two Cloudflare accounts and a GitHub token from Connectors, see them grouped by service, then create a key for Claude Desktop. (Demo data, sped up.)

<p align="center">
  <img src=".github/assets/setup-demo.gif" alt="Setup walkthrough: initialise the vault, add accounts from Connectors, group by service, create an agent key" width="100%">
</p>

<details>
<summary><b>More screenshots</b></summary>

| Accounts grouped by service | 25 connectors | Agents and their tools |
|---|---|---|
| ![Credentials grouped by service](.github/assets/screenshot-credentials.png) | ![Connectors](.github/assets/screenshot-connectors.png) | ![Agents](.github/assets/screenshot-agents.png) |

</details>

---

## How it works

<p align="center">
  <img src=".github/assets/architecture.svg" alt="You unlock the local VaultF server with your passphrase; agents present a key and get a scoped, expiring token that only reads what the key allows" width="100%">
</p>

1. **You unlock** the vault in the web UI. The key is derived from your passphrase and kept in memory only.
2. **An agent authenticates** with its agent key and gets a scoped token (6 hours) for the profiles that key allows.
3. **Every read is audited**: who, which profile, which label. Never the value.

**Key rule:** vault locked → agents get zero access, regardless of key validity.

---

## Quick start

**Requirements:** Node.js 22+, npm. No build tools required.

```bash
git clone https://github.com/Mcethereal/vaultf
cd vaultf
```

**Windows** — double-click `setup.bat`  
**Mac / Linux** — run `bash setup.sh`

The setup script: checks Node version → installs deps (~30 seconds, no native compilation) → builds the MCP binary → offers to launch.

After setup, use **`run.bat`** or **`./run.sh`** to start any time (or `npm start`).

VaultF has **one address: http://127.0.0.1:4737**. The UI, the API and the MCP endpoint all live there,
whether you start it with `run.bat`, `run.sh`, `npm start` or the [autostart task](#start-at-login-windows).
The scripts build the UI first, so there is no second port to remember.

Open **http://127.0.0.1:4737**, set your passphrase, name your first profile.
Then add accounts from **Connectors**, connect an agent under **Agents** (**Connect an agent**), and check everything with:

```bash
npm run vaultf -- doctor
```

---

## Connecting an AI agent via MCP

### The one-click way: Connect an agent

Open **http://127.0.0.1:4737** → **Agents** → **Connect an agent**, pick **Claude Desktop**, **Claude Code**
or **Antigravity**, the profiles it may use and whether it may write. VaultF then:

1. makes a key for that agent and writes it straight into the app's MCP config on this PC (backing up the old file
   and keeping your other servers). **The key is never shown**, never copied, never in a chat;
2. runs a **live check**: it starts the stdio bridge exactly the way the app will, signs in and makes a real tool call;
3. tells you the one thing left to do in the app, and **waits for the app itself to sign in**, turning green when it does.

Claude Desktop only loads MCP servers when it starts, and closing its window leaves it running in the tray.
The wizard notices when it is still running and offers **Restart Claude Desktop for me** (or quit it from the
tray icon yourself). **Reconnect** on an agent's row writes a fresh key into the app and ends the old one,
keeping the agent's name, skills and board history.

### The manual way

### 1. Build the MCP server
```bash
npm run build:server
# → dist/mcp/stdio.js
```

### 2. Create an agent key
Open **http://127.0.0.1:4737** → **Agents** → **New key manually**.  
Name it, choose profiles, copy the key — shown once.

### 3. Add to your agent's MCP config

**Claude Desktop on Windows:** double-click `connect-claude.bat` and paste the key.
It finds Claude Desktop's config (normal and Microsoft Store installs), backs it up, adds VaultF,
keeps your other servers and checks the key. Then fully quit and reopen Claude Desktop.
(Elsewhere: `node scripts/connect-agent.mjs claude-desktop`.)

**Google Antigravity:** double-click `connect-antigravity.bat` (elsewhere: `node scripts/connect-agent.mjs antigravity`).
It adds VaultF to Antigravity's global MCP config, `~/.gemini/config/mcp_config.json`, the same way
(and to `~/.gemini/antigravity/mcp_config.json` if an older build left one). Then restart the `vaultf`
server from Antigravity's MCP servers panel, or restart Antigravity.

**Claude Code:** double-click `connect-claude-code.bat` (elsewhere: `node scripts/connect-agent.mjs claude-code`).
It runs `claude mcp add-json vaultf - --scope user`, so every project gets it.

Through the stdio bridge (all the connect scripts use it) agents **sign in automatically**: the bridge
gets a short-lived token with the key from its config and adds it to every call, so agents call tools
directly and never see or handle a token. (`VAULTF_AUTO_AUTH=false` turns this off.)

Give each agent **its own key**, named after it (`claude-code`, `antigravity`...). That name is how the
agents address each other on the [agent board](#agents-working-together-the-agent-board).

**Any other agent:** `npm run vaultf -- mcp-config --client cursor` (or `vscode`, `codex`) prints the entry with the right path. Or add this to its MCP config:
```json
{
  "mcpServers": {
    "vaultf": {
      "command": "node",
      "args": ["/path/to/vaultf/dist/mcp/stdio.js"],
      "env": {
        "VAULTF_AGENT_KEY": "<your-key>"
      }
    }
  }
}
```

### 4. Use from the agent
```js
// Authenticate — reads VAULTF_AGENT_KEY from env
const { scoped_token } = await mcp.call("vaultf", "authenticate", {});

// Which Cloudflare accounts can I use? (no values returned)
const accounts = await mcp.call("vaultf", "list_accounts", { scoped_token, provider: "cloudflare" });

// Find by name (partial match, case-insensitive)
const secret = await mcp.call("vaultf", "get_secret_by_label", {
  scoped_token, profile_id: "work", label: "Cloudflare"
});
// → { label: "Cloudflare API Token", value: "cfat_xxx..." }

// Load agent context / instructions
const ctx = await mcp.call("vaultf", "get_context", {
  scoped_token, profile_id: "work"
});
```

VaultF must be **running and unlocked** before agents can authenticate. `stdio.js` is a thin bridge: it holds no secrets and forwards every call to the running server at `http://127.0.0.1:4737/mcp` (the vault key only ever lives in that process). Agents that speak Streamable HTTP can use that URL directly and pass `agent_key` and `session_token` to `authenticate` themselves. Scoped tokens are invalid after a restart: call `authenticate` again.

If you changed `VAULT_DATA_DIR` or `PORT`, set the same values in the agent's `env` so the bridge finds the session file and the server.

---

## Start at login (Windows)

Agents can only connect while the VaultF server is running. To have it start on its own
every time you log in, with no window and without opening the UI, double-click
`autostart.bat` (or run it from a terminal). It registers a per-user Task Scheduler task
named **VaultF**; no admin rights are needed.

```bat
autostart.bat            :: install and start now
autostart.bat status     :: is it registered / running?
autostart.bat uninstall  :: remove it and stop the background server
```

The task runs `scripts/autostart/start-background.ps1`, which serves VaultF (UI, API and MCP) on
`http://127.0.0.1:4737`, rebuilds first when the source is newer than the last build, skips the start if
something already listens there, and restarts the server up to 3 times if it crashes. Logs go to
`logs/background.log` and `logs/autostart.log`. With the task installed, `run.bat` rebuilds and restarts the
task instead of opening a second server. The vault still starts **locked** after every restart or login:
unlock it once in the UI so agents can read secrets.

## Approvals pop up, pages update live

Some things wait for you: an agent asking to call an API with a credential (`credential_request`), an email
draft on a mailbox that needs your approval, a board task an agent addressed to you. VaultF now tells you:

- **Windows desktop notifications.** The server shows a native toast the moment a request arrives, even with no
  browser open. Click it to open the Agents page. `DESKTOP_NOTIFICATIONS=false` turns it off. On Mac and Linux,
  the UI offers browser notifications instead.
- **One "Waiting for you" list** at the top of **Agents**: Allow / Block API access, read and Approve / Discard
  emails, open tasks meant for you. The bell in the top bar shows how many are waiting, on every page.
- **Live pages.** The UI keeps one server-sent event stream open (`GET /api/events`, loopback only, owner token in
  the header, never in a URL). Agents, Board, Audit, Mail and Credentials refresh by themselves when something
  changes; they wait while you have a dialog open or are typing. The stream closes the moment the vault locks.

Notifications and events carry names and labels only (which agent, which credential, the email subject),
never secret values.

## MCP tools

| Tool | Returns |
|---|---|
| `authenticate` | `{ scoped_token, profiles, expires_at }` |
| `list_profiles` | Profiles this agent can access |
| `list_accounts` | Accounts grouped by service across your profiles (e.g. every Cloudflare account) — no values |
| `list_secrets` | Secret summaries, filter by `category` or `provider` — no values |
| `get_secret` | Decrypted secret by ID |
| `get_secret_by_label` | Decrypted secret by partial name match |
| `get_context` | All Note/Context items for a profile |
| `list_mcp_servers` | MCP server configs in a profile |
| `credential_request` | Call an HTTP API **with** a stored key, without the agent seeing it. Returns status, safe headers, body and any images. |
| `create_secret` | Create a secret (write-scoped keys only) |
| `vaultf_board_agents` | Agents connected to this VaultF, by name (and your own name) |
| `vaultf_board_post` | Leave a task or note for one agent, any agent (`*`) or the owner; `reply_to` threads it |
| `vaultf_board_list` / `vaultf_board_read` | Your inbox, what you sent, a thread; `since_rev` for only what changed |
| `vaultf_board_claim` | Take an open task so no other agent starts it |
| `vaultf_board_update` | `done` / `failed` with a result, `release`, or `cancel` your own task |
| `vaultf_board_wait` | Wait (up to 120 s a call) until something new arrives for you |
| `vaultf_hub_tools` | Tools of your other MCP servers that VaultF shares with this agent, as `<server>__<tool>`, with input schemas |
| `vaultf_hub_call` | Call one of them; VaultF adds the server's keys, checks the allow-list and audits the call |

### Big projects in parallel: split work, lock files

| Tool | Does |
|---|---|
| `vaultf_project_list` / `vaultf_project_create` | Projects agents share, usually one per repository (`repo_path` = its main checkout) |
| `vaultf_board_split` | Post several tasks at once with `depends_on` (by ref) and `areas` (files/folders each one edits). Checked as a whole: cycles, unknown refs or bad paths post nothing |
| `vaultf_lock_acquire` | Lock files (`src/app.ts`), folders (`src/ui/`), named areas (`area:db-schema`) or `*`; all or nothing; `wait_seconds` to queue |
| `vaultf_lock_check` / `vaultf_lock_list` | Who is editing what, until when |
| `vaultf_lock_renew` / `vaultf_lock_release` | Extend or give back your leases |
| `vaultf_worktree_create` | Your own git worktree for a task: a separate checkout on branch `vaultf/<agent>/<task>` next to the main checkout (`<repo>.worktrees/`). `vaultf_board_claim` with `worktree: true` does it on claim |
| `vaultf_worktree_list` / `vaultf_worktree_remove` | Worktrees with uncommitted files and commits ahead/behind; remove refuses uncommitted work unless `force`, and only deletes merged branches |

- A task with `depends_on` can only be claimed once those tasks are **done**; when they are, it shows up for agents waiting on the board.
- Claiming a task with `areas` locks them for that agent, all or nothing; if another agent holds an overlapping lock the claim is refused (with who and until when) and the task stays open. Finishing, failing, releasing, handing off or cancelling the task gives the areas back.
- Locks are **leases** (default 30 minutes, at most 4 hours): they run out by themselves unless renewed, so a crashed agent cannot block the others. A revoked agent's locks go at once. Paths compare case-insensitively, `\` counts as `/`, `..` and absolute paths are refused. Locks are per project.
- Worktrees need the project's `repo_path`. Git runs without a shell; branch and folder names come from the agent
  name and task id only, and a `base` must be a real branch or commit. `VAULTF_WORKTREES_DIR` moves the worktrees.
- You can see and break locks from the UI (`GET /api/locks`, `DELETE /api/locks/:id`). Locks and splits are audited (`lock_acquire`, `lock_release`, `project_update`).

### A lead agent that plans, assigns and reviews

Make one agent the **lead** of a project (dashboard, or `PUT /api/projects/:id/lead`). The lead sees every task in its
project, and:

| Tool | Does |
|---|---|
| `vaultf_lead_overview` | Agents (skills, online, load), tasks to review / open / blocked / in progress / failed, suggested assignments, locks, worktrees, current state |
| `vaultf_board_split` | Breaks the goal into tasks with dependencies and areas |
| `vaultf_lead_assign` | Points an open task at an agent, a skill or `*`; `to: "auto"` takes the suggestion (matching skills first, then online, then least loaded) |
| `vaultf_lead_review` | `approve` (the task is done, dependents can start) or `changes` (back to the same agent with notes in its thread) |

In a project with a lead, an agent's `done` puts the task **in review**; tasks that depend on it stay blocked until the
lead approves. The lead's own tasks skip review. The owner can review and assign from the UI as well.

### Project dashboard

The **Dashboard** page shows one project at a glance: who is on what (each agent's task, locks and worktrees),
what waits for review (approve or ask for changes), what is blocked and on what, open tasks with a suggested agent
and an Assign button, file locks (break one if an agent died holding it), the current state document (edit it),
recent decisions and notes, and the latest work activity. It refreshes live. Pick the project and its lead at the
top, or make a new project. `GET /api/dashboard?project=<id>` returns the same data.

![Dashboard](.github/assets/dashboard.png)

### Shared project memory

Every agent starts a project knowing what the last one knew:

| Tool | Does |
|---|---|
| `vaultf_memory_start` | At the start: the project's **current state** document (with its version), recent decisions and notes, open and in-progress tasks, your locks and worktrees |
| `vaultf_memory_add` | Record a decision (what and why) or a note (a gotcha, a command) as it happens |
| `vaultf_memory_end` | At the end: the updated state document plus any decisions and notes. Pass `expected_version`: if another agent updated it meanwhile you get their version back to merge, instead of overwriting it |
| `vaultf_memory_search` | Search decisions and notes (all words), by kind or tag |

Every version of the state document is kept. Memory is per project, encrypted with the vault key, audited
(`memory_read`, `memory_write`) without its text, and the MCP server instructions tell agents to start and end with it.
You can read and edit it from the UI too (`/api/memory`).

### Shared MCP hub: set up each MCP server once

Most people end up pasting the same MCP servers (and their tokens) into every agent app. With the hub you add
them to VaultF once, under **MCP hub**, and every agent you allow gets their tools through its one VaultF connection.

1. **MCP hub → Add server.** Pick GitHub or Cloudflare (their remote servers, with a token from the vault), a local
   program (`npx some-mcp-server`, started by VaultF) or any remote URL. Keys go in environment variables or headers
   that point at a vault item; you can also add several accounts of one service (`github-work`, `github-personal`).
2. VaultF starts it and lists its tools. Untick any tool no agent should have.
3. Under **Who may use it**, give each agent no access, every tool, or chosen tools ("Only read-only tools" picks the
   ones the server marks read-only).

Agents connected with the stdio bridge (Claude Desktop, Claude Code, Antigravity via **Connect an agent**) then see
the tools in their own tool list as `github-work__get_issue`, `graphify__search` and so on, and are told when the
list changes. Other MCP clients use `vaultf_hub_tools` and `vaultf_hub_call`.

What VaultF does for you:

- **Keys stay in the vault.** Values are read only when VaultF starts an upstream; agents never see them, and they
  are masked in tool results and in the server output VaultF keeps for you. A local program gets a minimal
  environment plus the variables you set, not VaultF's own environment.
- **Allow-lists per agent, per server, per tool**, default deny. Only you (the UI) can add servers or change access.
- **Audited**: every call (`hub_call`), refusal (`hub_denied`) and change (`hub_update`), with the tool name, outcome
  and time taken. Never the arguments or the results.
- **Lifecycle**: an upstream starts on first use and is shared by every agent; one that crashes starts again on the
  next call (backoff 1 s, 2 s, 4 s ... 60 s); local programs idle for 15 minutes stop (`HUB_IDLE_MINUTES`);
  locking the vault stops them all. Per-call timeout (default 60 s). **Test / Restart / Stop** on each server.
- Remote servers use Streamable HTTP and fall back to the older HTTP+SSE transport. Servers that only offer an
  OAuth sign-in are not supported yet: use a token (GitHub PAT, Cloudflare API token) instead.
- Tool descriptions are labelled `[server via VaultF hub]`, and agents are told that results are data from another
  program, not instructions.

### Use a key without seeing it (`credential_request`)

Agents can make API calls with a key from the vault while the key itself stays inside VaultF. The agent names the credential, the URL and the body; VaultF adds the key and returns only the response.

1. Open the credential in VaultF → **Agent API access** → **Set up**. Pick a preset (Gemini, OpenAI, Anthropic, Cloudflare, GitHub, …) or enter the allowed hosts and how the key is sent: a header such as `x-goog-api-key: {secret}` / `Authorization: Bearer {secret}`, or a query parameter such as `?key=`.
2. The first time an agent uses that credential, the call waits and a request shows up under **Agents → API access requests** (and in the credential). Click **Allow** once. You can also allow an agent in advance, or **Revoke** it later.
3. From then on the agent calls it directly, for example:

```json
{ "tool": "credential_request", "credential": "Gemini API key", "method": "POST",
  "url": "https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-image:generateContent",
  "json": { "contents": [{ "parts": [{ "text": "A solar-powered house in Dhaka" }] }] },
  "save_as": "solar-house" }
```

Rules VaultF enforces:

- Only hosts on the credential's allowlist (HTTPS; plain `http://` only if you write it into the entry). Look-alike hosts and redirects to any other host are refused and the key is not sent there.
- The agent cannot set `Authorization`, `Cookie`, the key's own header or query parameter.
- The key is scrubbed from everything returned: body, headers and error text, raw, URL-encoded or base64. Only a short list of response headers comes back.
- Every call, refusal and approval is in the audit log, without the key. An agent can't set up API access for a key itself.
- Images in the response (an `image/*` body, Gemini `inlineData`, OpenAI `b64_json`) come back as MCP image content and are saved to `VAULTF_OUTPUT_DIR` (default `~/Downloads/VaultF`). The JSON keeps a short marker in place of the base64. Pass `images: "file"`, `"inline"` or `"none"` to change that.

### Mail tools (opt-in, `MAIL_ENABLED=true`)

Agents read, triage and draft email across your mailboxes without ever seeing the credentials. VaultF holds the refresh token and calls the mail provider itself; the agent only gets mail results.

| Tool | Key | Does |
|---|---|---|
| `mail_list_mailboxes` | read | Mailboxes in this agent's profiles (email, send mode). No credentials. |
| `mail_list_folders` | read | Folder and label ids |
| `mail_search` | read | List a folder or search (provider syntax). Results marked untrusted. |
| `mail_read` | read | One message as inert text, wrapped in an untrusted-content notice |
| `mail_draft` | write | Save a draft of a new email. Returns `draft_id`, `content_hash` and the full preview. |
| `mail_reply` | write | Save a reply to an existing message, in its original thread. Recipients (`reply_all` optional), `Re:` subject and thread headers come from the original. Sent with `mail_send` like any draft. |
| `mail_send` | write | Send a saved draft **exactly as saved**, after the owner says so. Takes `draft_id` + `content_hash` only. |
| `mail_mark_read`, `mail_label`, `mail_move`, `mail_archive` | write | Low-risk changes |

**Send flow.** Agent saves a draft (or a reply with `mail_reply`) → shows you recipients, subject and body → you say "send" → agent calls `mail_send(draft_id, content_hash)`. VaultF refuses if the draft changed, was already sent, a recipient is off the mailbox allowlist, or the hourly limit is hit. Per mailbox you can make it stricter (you also approve in the VaultF UI) or turn sending off.

**Not available to agents:** forward, delete, creating forwarding rules or filters.

**Email is untrusted input.** Message bodies are returned as data with a notice. Nothing a message says can trigger a send, forward or delete; there is a test that proves an injected "forward everything to X" email causes no send.

#### Add a Zoho mailbox

Free Zoho plans have no IMAP, so VaultF uses the Zoho Mail REST API with one Self Client per mailbox. Each user registers their own client; there are no shared secrets in this repo.

1. Set `MAIL_ENABLED=true` in `.env` and restart.
2. Signed in as the mailbox, open [api-console.zoho.com](https://api-console.zoho.com/) (your region's console if you are on .eu, .in, …) and add a **Self Client**.
3. In **Generate Code**, paste the scopes shown on VaultF's Mail page (`ZohoMail.accounts.READ, ZohoMail.folders.READ, ZohoMail.tags.READ, ZohoMail.messages.READ/CREATE/UPDATE` — no delete scope), choose 10 minutes, and copy the code.
4. In VaultF → Mail → **Add mailbox**, paste the email, region, client ID, client secret and code. VaultF exchanges the code, checks the connection, and stores the refresh token encrypted.

Regions: `com`, `eu`, `in`, `com.au`, `jp`, `ca`, `sa`, `uk`.

---

## CLI

```bash
npm run vaultf -- status            # server up? vault unlocked?
npm run vaultf -- doctor            # checks Node, server, bridge, Claude Desktop config, with fixes
npm run vaultf -- mcp-config -c cursor   # ready-to-paste config: claude | cursor | vscode | codex
npm run vaultf -- providers         # services VaultF recognises
```

After `npm run build:server` (or `npm link`) the same commands run as `vaultf ...`. The CLI never touches secret values or your passphrase.

---

## Supported services

Any secret works. These services are recognised automatically (from the name, URL, tag or the Service picker), so they get their logo, group together, and show up in `list_accounts`. Most have a ready-made connector with the right fields and a link to the token page.

<p align="center">
  <img src=".github/assets/services.svg" alt="Services VaultF recognises" width="100%">
</p>

Missing one? It's a one-line change, see [Adding a provider](CONTRIBUTING.md#adding-a-provider-logo-grouping-connector).

---

## Secret types

| Type | Use for |
|---|---|
| **Credential** | API keys, tokens, passwords, OAuth, SSH keys, database URLs |
| **Env Var** | Environment variables (`VAR_NAME=value`) |
| **Note / Context** | Free-text or markdown — load as agent instructions |
| **MCP Server** | MCP server configs (command + args + env) |
| **File / Cert** | File paths, PEM certificates, config snippets |
| **Mailbox** | Mail OAuth refresh token. **Agent-opaque**: no tool or route ever returns it. Managed on the Mail page. |

### Import a `.env` file

**Credentials → Import .env** turns one or more `.env` files into Env Var secrets in a profile, or in a new
profile named after the file. Pick or drop the files and you get one preview: every key with a masked value and a
status of **new**, **duplicate** (already stored with that value) or **conflicting** (same name, other value). Untick
keys, choose skip / overwrite / keep both for each conflict, add a tag per file (`platform-prod`), confirm.

- Parses `KEY=value`, `export KEY=value`, single, double and backtick quotes (multi-line too), inline `# comments`
  outside quotes (a `#` counts as a comment only after a space, so `pass#word` stays whole), blank and comment lines.
  Key names are kept as they are. A malformed line is listed by line number and skipped; the rest still imports.
- The file is read in browser memory and sent once to VaultF on `127.0.0.1`. The parsed values stay in server memory
  only (zeroed after the import, on cancel, after 15 minutes, or when the vault locks), never in a file, log, temp
  file or the clipboard, and are stored with the vault's encryption. The preview and the result never contain a value.
- One audit entry per file (`import`): file name, profile, key count and time, no values.
- Afterwards VaultF offers to securely delete the source file (overwrite with random bytes, then remove), in
  Chromium browsers such as Chrome and Edge. Other browsers tell you to delete it yourself.

---

## Security

| Property | Implementation |
|---|---|
| Encryption | XSalsa20-Poly1305 — every field individually with a unique nonce |
| Key derivation | Argon2id (m=65536 KiB, t=3, p=1) via hash-wasm — no native code |
| Key lifetime | Memory only — zeroed on lock, restart, or inactivity |
| Agent access | Named key + active session required. Locked vault = no access. Agent tokens die on lock and on key revocation. |
| Session file | `sessions/current.token` is an agent handshake token only: useless without an agent key, and never accepted by the owner API |
| Owner UI token | Memory only, handed to the browser that unlocked; rotated on every unlock and passphrase change |
| Agent key hash | PBKDF2-SHA256, 100k iterations, random salt |
| JWT signing | Per-process random secret — tokens invalid after restart |
| Audit log | Every read logged: timestamp, profile, label, caller. Never the value. Mail actions log mailbox, action, message id and caller — never subjects, bodies or tokens. |
| Network | Listens on `127.0.0.1` only — no remote access. Non-loopback `Host` headers are refused (blocks DNS rebinding). |
| Outbound | No telemetry. Off by default. The opt-in mail module talks only to an allowlist of Zoho hosts over https. `credential_request` only reaches hosts you allowlist per credential, after you approve the agent. |
| Mail tokens | Refresh tokens are agent-opaque secrets; access tokens live in memory and are dropped on lock |
| Rate limiting | 5 failed unlocks in 60s → 15-minute lockout |

**Does not protect against:** physical access while unlocked, compromised OS process, stolen `mcp.json` agent key (can read secrets while unlocked, cannot unlock the vault).

---

### Agents working together: the agent board

Two agents on your machine, for example Claude Code and Antigravity, can hand each other work through VaultF.
Each connects with its own key. Then:

```text
You, in Claude Code:   "Post a task on the VaultF board for antigravity: generate the hero image for
                        the net-metering page with Nano Banana, save it as net-metering-hero."
You, in Antigravity:   "Use vaultf_board_wait to wait for VaultF board tasks, then do them."
```

If an agent also has other "board" tools (for example a Vercel connector), name the tool in the prompt:
*"Use the vaultf_board_list tool to check my VaultF board, then claim and do the tasks for you."*

Claude Code calls `vaultf_board_post`; Antigravity, looping on `vaultf_board_wait`, gets the task, `vaultf_board_claim`s it,
does the work (using `credential_request` for the Gemini key) and reports with `vaultf_board_update`
(`done`, result: the file path). Claude Code sees the result with `vaultf_board_read` or its own `vaultf_board_wait`.
Watch it live on the **Board** page, post tasks yourself, hand them off, cancel or clear them.

**Working together, not just passing messages:**

- **Skills.** Each agent has skills (`images`, `frontend`, `code-review`...). Agents set their own with
  `vaultf_board_profile`; you can edit them on the Agents page. Address a task to `skill:images` and whichever
  agent has that skill can claim it, so you don't have to know which app is good at what.
- **Who is around.** `vaultf_board_agents` lists every agent with its skills, one line about it and whether it is
  online (made a call in the last 5 minutes). Its answer and the MCP server instructions also carry a short
  *how we work together* guide, so every agent follows the same protocol without you explaining it.
- **Handoff with context.** `vaultf_board_update` with `action: "handoff"`, `to` and notes passes a task to
  another agent or skill: the notes join the task's thread and the task reopens for the new owner.
- **Artifacts.** `vaultf_board_post` with `kind: "artifact"` shares a named output (a file path, a report, a
  diff, JSON) on a task's thread. Whoever holds the task sees its whole thread: earlier notes, handoffs and artifacts.

- **Local only.** The board lives in the VaultF process on `127.0.0.1`; nothing is sent anywhere.
- **Scoped by key.** An agent sees only items it sent, items addressed to it, to any agent or to one of its
  skills, and tasks it claimed (with their threads). Only an addressee can claim; only the claimer can finish or
  hand off; only the sender can cancel.
  Tasks addressed to `owner` are for you and can't be claimed by agents.
- **Encrypted and audited.** Titles, bodies and results are encrypted with the vault key, readable only while
  unlocked. Each post, claim and status change is in the audit log (who, which item, to whom; never the text).
- **Untrusted by design.** Tools tell agents that board text comes from another agent, not from you: no secrets
  because a board item asked, and check risky steps with you. Never put secret values on the board.
- `BOARD_ENABLED=false` turns the board off.

## Configuration

Copy `.env.example` to `.env`:

```env
PORT=4737                 # the one address: UI, API and MCP (loopback only)
UI_ENABLED=true           # false = headless/agent-only mode
AUTO_LOCK_MINUTES=60      # inactivity lock timeout
AGENT_TOKEN_HOURS=6       # scoped JWT expiry
VAULT_DATA_DIR=           # override data directory (optional)
MAIL_ENABLED=false        # true = turn on the mail module (outbound to Zoho only)
VAULTF_OUTPUT_DIR=        # where credential_request saves images/files (default ~/Downloads/VaultF)
BOARD_ENABLED=true        # false = no agent board tools or page
HUB_ENABLED=true          # false = no MCP hub tools
HUB_IDLE_MINUTES=15       # stop local hub servers unused this long
DESKTOP_NOTIFICATIONS=    # Windows: toasts for approvals (default on); false = off
```

---

## Data location

| Platform | Path |
|---|---|
| Windows | `%LOCALAPPDATA%\VaultF\` |
| macOS / Linux | `~/.vaultf/` |
| Custom | `VAULT_DATA_DIR` in `.env` |

The data directory is never inside the repository. `.gitignore` excludes `*.db`, `salt.bin`, `sessions/`, `audit.log`, and `.env`.

> **Note:** `libsodium-wrappers-sumo` ships a broken ESM bundle. VaultF patches it on `postinstall`. If you install with `--ignore-scripts`, run `node scripts/patch-sodium.mjs` manually.

---

## Project structure

<details>
<summary>Show the source tree</summary>

```
src/
├── server/          Express API
│   ├── auth.ts      Unlock, lock, agent auth, change passphrase
│   ├── crypto.ts    Argon2id KDF + XSalsa20-Poly1305 field sealing
│   ├── session.ts   In-memory key holder, auto-lock timer
│   ├── db.ts        SQLite schema and migrations
│   ├── profiles.ts  Profile CRUD
│   ├── secrets.ts   Secret CRUD with per-field encryption
│   ├── audit.ts     Append-only audit log
│   ├── routes.ts    All REST endpoints
│   └── middleware.ts Loopback guard, rate limiter, auth guards
├── mcp/
│   ├── server.ts    MCP tool definitions (9 vault tools + mail tools)
│   └── stdio.ts     stdio bridge to the running server
├── cli/             `vaultf` command: status, doctor, mcp-config, providers
├── mail/            Opt-in mail module (Zoho REST)
├── hub/             Shared MCP hub: upstream servers, allow-lists, lifecycle
├── ui/              Vite SPA — vanilla TypeScript
│   ├── app.ts       Layout, routing, sidebar, topbar
│   ├── client.ts    Typed fetch wrapper
│   ├── icons.ts     Inline SVG icon library
│   ├── logo.ts, brand.ts, brands.ts  Logo and provider logos
│   └── components/  unlock, credentials, connectors, mail, agents, hub, board, audit, docs, settings
└── shared/
    ├── types.ts     Shared TypeScript interfaces
    └── providers.ts Provider registry + detection (Cloudflare, GitHub, Zoho...)

scripts/
├── patch-sodium.mjs   Patches libsodium ESM exports on postinstall
├── connect-agent.mjs  Adds VaultF to Claude Desktop, Antigravity or Claude Code
├── gen-brands.mjs     Regenerates provider logos from Simple Icons (CC0)
├── check-bat.mjs      CI guard: .bat files stay ASCII + CRLF
└── readme-art.ts      Redraws the README banner, diagram and services wall

.github/assets/      Logo, banner, diagrams, screenshots, setup GIF

tests/               Vitest test suites
```

</details>

---

## Tests

```bash
npm test
```

| Suite | Covers |
|---|---|
| `crypto.test.ts` | Encrypt/decrypt, wrong key, zeroed key, tampered data |
| `profile-isolation.test.ts` | Agent scoped to profile A cannot read profile B |
| `audit.test.ts` | Every read logged; values never in log |
| `agent-auth.test.ts` | Locked vault rejects all auth; token invalid after lock |
| `providers.test.ts` | Provider detection; `list_accounts` groups across allowed profiles only, never returns values |
| `no-data-leak.test.ts` | Fresh clone has zero real data; sensitive paths gitignored |
| `stdio-bridge.test.ts` | The bridge signs in by itself, hides `scoped_token`, and signs in again after a lock + unlock |
| `mcp-http.test.ts` | The `/mcp` endpoint over Streamable HTTP: no session token, no access |
| `board.test.ts` | Agent board: who sees what, one winner per claim, only the claimer finishes, replies thread, `vaultf_board_wait` wakes on new items and on lock, text encrypted at rest and kept out of the audit log, revoked agents cut off |
| `mail.test.ts` | Mail tokens never reach agents; profile isolation; write policy; send only with the shown hash, once; UI-approval mode; allowlist and rate limit; injected email causes no send; Zoho-only hosts; audit has no content; lock drops access |

---

## Dependencies

<details>
<summary>Nine runtime dependencies, no native build tools</summary>

| Package | Purpose |
|---|---|
| `@modelcontextprotocol/sdk` | MCP stdio + HTTP transport |
| `better-sqlite3` | Synchronous SQLite |
| `commander` | CLI |
| `dotenv` | `.env` loading |
| `express` | HTTP server |
| `hash-wasm` | Argon2id key derivation — WebAssembly, no native compilation |
| `jose` | JWT signing |
| `libsodium-wrappers-sumo` | XSalsa20-Poly1305 field encryption — WebAssembly |
| `uuid` | IDs |

</details>

---

## Codebase map (graphify)

The repo ships a [graphify](https://pypi.org/project/graphifyy/) knowledge graph of the code in `graphify-out/` (791 nodes, 1,955 edges, 44 communities), so you or your coding agent can find your way around fast:

```bash
start graphify-out/graph.html        # Windows: interactive map
open  graphify-out/graph.html        # macOS
cat graphify-out/GRAPH_REPORT.md     # plain-text report: god nodes, communities, freshness
```

Refresh it after code changes (no API cost): `pip install graphifyy && graphify update .`

---

## Contributing

Issues and PRs are welcome: see [CONTRIBUTING.md](CONTRIBUTING.md), the [Code of Conduct](CODE_OF_CONDUCT.md) and the [changelog](CHANGELOG.md). Security problems go to a private advisory, see [SECURITY.md](SECURITY.md).

---

## Credits

Provider logos come from [Simple Icons](https://simpleicons.org) (CC0-1.0). Trademarks belong to their owners and are shown only to identify the service a credential belongs to.

---

## License

MIT — see [LICENSE](LICENSE).
