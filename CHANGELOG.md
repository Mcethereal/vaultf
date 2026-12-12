# Changelog

All notable changes to VaultF. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## [Unreleased]

### Added
- **Providers**: 32 services recognised from the name, URL, tag or a Service picker, with their logos (Simple Icons, CC0).
- **Credentials**: service chips with counts and a "By service" view, so several accounts per service sit together.
- **Connectors**: 13 new services (DigitalOcean, Hetzner, GitLab, Docker Hub, OpenRouter, Hugging Face, Slack, Telegram, Resend, Stripe, Notion, Linear), search, and "saved" counts.
- **MCP**: `list_accounts` lists every account grouped by service across the agent's profiles, without values. `list_secrets` takes a `provider` filter.
- **CLI**: `vaultf status`, `doctor`, `mcp-config` (Claude, Cursor, VS Code, Codex) and `providers`.
- **Mail module** (opt-in, `MAIL_ENABLED=true`): Zoho Mail via per-mailbox Self Client; agents search, read, draft and send only approved drafts. Tokens never reach agents.
- `connect-claude.bat` adds VaultF to Claude Desktop in one step. Agent keys can cover all profiles.
- Logo, favicon, README banner, architecture diagram, screenshots and setup GIF.
- CI on every pull request on Windows, macOS and Linux; `.bat` ASCII + CRLF guard; Dependabot; issue and PR templates; `SECURITY.md`.

### Changed
- MCP tools run inside the API server (`POST /mcp`); `dist/mcp/stdio.js` is a thin bridge.
- Redesigned unlock screen, top bar and Agents page (tool catalog).

### Removed
- The committed `graphify-out/` code graph (generated, now gitignored).

## [0.1.0]

- First release: encrypted local vault, profiles, agent keys with scoped tokens, audit log, web UI, MCP stdio server.
