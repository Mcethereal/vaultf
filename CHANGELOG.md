# Changelog

All notable changes to VaultF. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## [Unreleased]

### Added
- **Project dashboard**: one page per project with who is on what (tasks, locks, worktrees), review queue with approve / ask for changes, blocked tasks and what they wait for, open tasks with suggested agents and Assign, file locks with break, the current state (editable), decisions and notes, and recent work activity. Live. Pick the project and its lead, or create a project. `GET /api/dashboard`.
- The sidebar now highlights the page named in the URL after a reload.
- **Lead/planner role**: the owner appoints a lead per project. The lead sees all of the project's tasks, gets `vaultf_lead_overview` (agents with skills and load, tasks by state, suggested assignments, locks, worktrees, state), assigns with `vaultf_lead_assign` (`auto` = best fit by skill, online, load) and reviews with `vaultf_lead_review`. Finished tasks in a led project wait in a new `review` status until approved; "changes" sends them back with notes.
- **Shared project memory**: per project, a versioned "current state" document, decisions and notes. `vaultf_memory_start` (state, recent decisions and notes, open tasks, your locks and worktrees), `vaultf_memory_add`, `vaultf_memory_end` (new state with `expected_version`, so concurrent updates conflict instead of overwriting), `vaultf_memory_search`. Encrypted with the vault key; audited without text; agents are told to start and end with it.
- **Per-agent git worktrees**: `vaultf_worktree_create` (or `vaultf_board_claim` with `worktree: true`) gives an agent its own checkout of a project on `vaultf/<agent>/<task>`, next to the main checkout; `vaultf_worktree_list` shows uncommitted files and commits ahead/behind; `vaultf_worktree_remove` refuses uncommitted work unless forced and never deletes unmerged branches. Projects take a `repo_path`. Audited (`worktree_create`, `worktree_remove`).
- **Work splitting and file locks**: projects (`vaultf_project_list`/`_create`), `vaultf_board_split` (several tasks at once with dependencies by ref and the areas each edits; validated as a whole, cycles refused), tasks with `depends_on` (claimable once those are done; dependents wake waiting agents) and `areas` (locked on claim, all or nothing, released when the task ends). Lease-based locks on files, folders, named areas or a whole project: `vaultf_lock_acquire` (with `wait_seconds`), `_check`, `_list`, `_renew`, `_release`; they expire by themselves and go away with a revoked key. Board cards show blocked tasks and areas. Owner can list and break locks.
- **Shared MCP hub**: add your other MCP servers (local programs or remote URLs: GitHub, Cloudflare, Graphify...) once under **MCP hub**, and every agent you allow gets their tools through VaultF as `<server>__<tool>`. Keys live in the vault as env/header bindings and never reach agents (masked in results and logs); per-agent, per-server, per-tool allow-lists, default deny; every call audited (`hub_call`, `hub_denied`, `hub_update`) without arguments or results. Lazy start, restart on crash with backoff, idle stop, stop on lock, per-call timeouts, Streamable HTTP with HTTP+SSE fallback. The stdio bridge merges hub tools into the agent's own tool list and sends `tools/list_changed`; other clients use `vaultf_hub_tools` / `vaultf_hub_call`. `HUB_ENABLED=false` turns it off.
- **Connect an agent** (Agents page): one click makes a key for Claude Desktop, Claude Code or Antigravity, writes it into the app's MCP config on this PC (backup kept, other servers untouched), runs a live check through the stdio bridge with a real tool call, then waits for the app itself to sign in. The key never reaches the browser. Detects a Claude Desktop that is still running in the tray and offers to restart it. **Reconnect** gives an agent a fresh key (old key and its tokens stop working) and keeps its name, skills and board history. `POST /api/connect`, shared with `connect-*.bat` through `src/connect/clients.ts`.
- **Approvals pop up**: Windows desktop notifications (native toast, no dependencies) when an agent asks for API access, an email draft needs approval, or an agent leaves the owner a task. `DESKTOP_NOTIFICATIONS=false` turns them off; other platforms get browser notifications. A "Waiting for you" list on the Agents page (allow/block, read and approve/discard emails) and a bell with a count on every page. `GET /api/approvals`.
- **Live UI**: `GET /api/events` server-sent event stream (owner token in the header, closes on lock). Agents, Board, Audit, Mail and Credentials refresh by themselves; the Board drops its long poll.
- **Agents working together**: agent skills and a one-line "about" (`vaultf_board_profile`, editable in the UI); tasks addressed to `skill:<name>`; `vaultf_board_agents` shows skills and who is online and carries a short how-we-work-together guide (also in the MCP server instructions); `handoff` action with notes that join the task thread; `artifact` board items for shared outputs; whoever holds a task sees its whole thread.
- **Agent board**: local agents (Claude Code, Antigravity, Cursor...) hand each other tasks and notes through VaultF. MCP tools `vaultf_board_agents`, `vaultf_board_post`, `vaultf_board_list`, `vaultf_board_read`, `vaultf_board_claim`, `vaultf_board_update`, `vaultf_board_wait` (long poll). Visibility scoped by agent key, text encrypted with the vault key, every action audited. Live **Board** page in the UI. `BOARD_ENABLED=false` turns it off.
- The stdio bridge signs in automatically with its agent key: agents call tools without a `scoped_token`.
- `connect-antigravity.bat` and `connect-claude-code.bat` (via `scripts/connect-agent.mjs`) add VaultF to Google Antigravity and Claude Code; `vaultf mcp-config --client antigravity|claude-code`.
- **`credential_request` MCP tool**: agents call an HTTP API with a stored key without ever seeing it. Per-credential host allowlist and auth placement (header template or query parameter) set in Credentials → Agent API access, with presets for common services. Owner approves each agent once per credential (Agents → API access requests). Redirects off the allowlist are refused, the key is scrubbed from every output, and every call is audited. Images in responses (Gemini `inlineData`, OpenAI `b64_json`, `image/*`) come back as MCP image content and are saved to `VAULTF_OUTPUT_DIR`.
- **Providers**: 32 services recognised from the name, URL, tag or a Service picker, with their logos (Simple Icons, CC0).
- **Credentials**: service chips with counts and a "By service" view, so several accounts per service sit together.
- **Connectors**: 13 new services (DigitalOcean, Hetzner, GitLab, Docker Hub, OpenRouter, Hugging Face, Slack, Telegram, Resend, Stripe, Notion, Linear), search, and "saved" counts.
- **MCP**: `list_accounts` lists every account grouped by service across the agent's profiles, without values. `list_secrets` takes a `provider` filter.
- **CLI**: `vaultf status`, `doctor`, `mcp-config` (Claude, Cursor, VS Code, Codex) and `providers`.
- **Mail module** (opt-in, `MAIL_ENABLED=true`): Zoho Mail via per-mailbox Self Client; agents search, read, draft and send only approved drafts. Tokens never reach agents.
- `autostart.bat` starts VaultF in the background at Windows login (Task Scheduler, restarts on crash).
- `connect-claude.bat` adds VaultF to Claude Desktop in one step. Agent keys can cover all profiles.
- Logo, favicon, README banner, architecture diagram, screenshots and setup GIF.
- CI on every pull request on Windows, macOS and Linux; `.bat` ASCII + CRLF guard; Dependabot; issue and PR templates; `SECURITY.md`; `CODE_OF_CONDUCT.md`.

### Changed
- **One address**: the UI, API and MCP are all served on `http://127.0.0.1:4737`. `run.bat`, `run.sh` and the autostart task build the UI first (the task rebuilds when the source is newer); `run.bat` restarts the autostart task instead of starting a second server. The Vite dev server is now `npm run ui:dev`, for contributors only.
- The stdio bridge signs in as soon as the app loads it, so VaultF sees an agent connect before its first tool call.
- MCP tools run inside the API server (`POST /mcp`); `dist/mcp/stdio.js` is a thin bridge.
- Redesigned unlock screen, top bar and Agents page (tool catalog).
- Refreshed the graphify code graph (`graphify update .`).
- Docs and UI snippets use placeholder install paths instead of a personal one.

### Security
- The session token file is now an agent-only handshake token and no longer grants owner API access; the UI uses a separate in-memory token.
- Host header check against DNS rebinding; scoped JWTs are bound to the current unlock and revoking an agent key kills its JWTs.

## [0.1.0]

- First release: encrypted local vault, profiles, agent keys with scoped tokens, audit log, web UI, MCP stdio server.
