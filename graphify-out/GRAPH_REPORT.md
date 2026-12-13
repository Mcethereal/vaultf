# Graph Report - vaultf  (2026-12-13)

## Corpus Check
- 116 files · ~102,666 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 12 file(s) not represented in the graph (top: .bat 6, (none) 5, .example 1)

## Summary
- 1273 nodes · 3708 edges · 52 communities (46 shown, 6 thin omitted)
- Extraction: 99% EXTRACTED · 1% INFERRED · 0% AMBIGUOUS · INFERRED: 48 edges (avg confidence: 0.84)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `2bfce5b8`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- app.ts
- auth.ts
- devDependencies
- client.ts
- board/store.ts
- ci.yml
- stdio.ts
- compilerOptions
- docs.ts
- scripts
- constants.ts
- icon
- clients.ts
- errors.ts
- run.sh script
- mail/service.ts
- VaultF
- credentials.ts
- escHtml
- attributes
- dependencies
- cli/index.ts
- body
- package.json
- updates
- secrets.ts
- connect-agent.mjs
- board.ts
- proxy/service.ts
- mailboxes.ts
- contact_links
- vite
- pull_request_template.md
- Contributing to VaultF
- Security policy
- [Unreleased]
- Code of Conduct
- Connecting an AI agent via MCP
- repository
- MCP tools
- notify.ts
- hub/store.ts
- hub.ts
- middleware.ts
- server/routes.ts
- proxy/routes.ts
- api-access.ts
- approvals.ts

## God Nodes (most connected - your core abstractions)
1. `getDb()` - 72 edges
2. `escHtml()` - 56 edges
3. `req()` - 54 edges
4. `icon()` - 52 edges
5. `toast()` - 49 edges
6. `buildMcpServer()` - 35 edges
7. `writeAudit()` - 33 edges
8. `agentAuth()` - 32 edges
9. `redactText()` - 29 edges
10. `createAgentKey()` - 25 edges

## Surprising Connections (you probably didn't know these)
- `Ground rules` --references--> `writeAudit()`  [INFERRED]
  CONTRIBUTING.md → src/server/audit.ts
- `tile()` --calls--> `getProvider()`  [EXTRACTED]
  scripts/readme-art.ts → src/shared/providers.ts
- `readTokenFile()` --calls--> `getSessionsDir()`  [EXTRACTED]
  tests/session-token.test.ts → src/server/paths.ts
- `approve()` --calls--> `getSecret()`  [EXTRACTED]
  tests/credential-request.test.ts → src/server/secrets.ts
- `registerBoardRoutes()` --indirect_call--> `requireUiAuth()`  [INFERRED]
  src/board/routes.ts → src/server/middleware.ts

## Import Cycles
- 2-file cycle: `src/ui/app.ts -> src/ui/components/agents.ts -> src/ui/app.ts`
- 2-file cycle: `src/ui/app.ts -> src/ui/components/audit.ts -> src/ui/app.ts`
- 2-file cycle: `src/ui/app.ts -> src/ui/components/board.ts -> src/ui/app.ts`
- 2-file cycle: `src/ui/app.ts -> src/ui/components/connectors.ts -> src/ui/app.ts`
- 2-file cycle: `src/ui/app.ts -> src/ui/components/credentials.ts -> src/ui/app.ts`
- 2-file cycle: `src/ui/app.ts -> src/ui/components/hub.ts -> src/ui/app.ts`
- 2-file cycle: `src/ui/app.ts -> src/ui/components/mail.ts -> src/ui/app.ts`
- 3-file cycle: `src/ui/app.ts -> src/ui/components/credentials.ts -> src/ui/components/api-access.ts -> src/ui/app.ts`
- 3-file cycle: `src/ui/app.ts -> src/ui/components/credentials.ts -> src/ui/brand.ts -> src/ui/app.ts`
- 3-file cycle: `src/ui/app.ts -> src/ui/components/connectors.ts -> src/ui/brand.ts -> src/ui/app.ts`

## Communities (52 total, 6 thin omitted)

### Community 0 - "app.ts"
Cohesion: 0.10
Nodes (35): buildSidebar(), buildTopbar(), ensureToastContainer(), navigateTo(), Page, PAGE_TITLE, PAGES, renderApp() (+27 more)

### Community 1 - "auth.ts"
Cohesion: 0.06
Nodes (93): express, @modelcontextprotocol/sdk, vitest, mountMcpHttp(), buildMcpServer(), BuildOptions, json(), locked() (+85 more)

### Community 2 - "devDependencies"
Cohesion: 0.12
Nodes (16): devDependencies, tsx@^4.19.2, @types/better-sqlite3@^7.6.12, @types/express@^5.0.0, @types/libsodium-wrappers-sumo@^0.7.8, @types/node@^22.10.1, @types/uuid@^10.0.0, typescript@^5.7.2 (+8 more)

### Community 3 - "client.ts"
Cohesion: 0.08
Nodes (43): ApiGrant, ApiGrantView, approveDraft(), BoardAgent, ClientId, ClientInfo, ConnectResult, createProfile() (+35 more)

### Community 4 - "board/store.ts"
Cohesion: 0.10
Nodes (61): Agent, auth(), box, fail(), json(), kinds, page(), registerBoardTools() (+53 more)

### Community 5 - "ci.yml"
Cohesion: 0.06
Nodes (37): concurrency, cancel-in-progress, group, GITHUB_TOKEN, jobs, secrets-scan, test, windows-scripts (+29 more)

### Community 6 - "stdio.ts"
Cohesion: 0.17
Nodes (20): BOARD_HOW_TO, addHubTools(), AUTO_INSTRUCTIONS, callWithToken(), firstText(), forward(), hideTokenArg(), HttpError (+12 more)

### Community 7 - "compilerOptions"
Cohesion: 0.07
Nodes (28): compilerOptions, incremental, module, moduleResolution, outDir, target, tsBuildInfoFile, exclude (+20 more)

### Community 8 - "docs.ts"
Cohesion: 0.36
Nodes (19): callout(), code(), DocSection, h2(), h3(), p(), pre(), renderSection() (+11 more)

### Community 9 - "scripts"
Cohesion: 0.12
Nodes (16): scripts, brands, build, build:server, build:ui, dev, init, lint (+8 more)

### Community 10 - "constants.ts"
Cohesion: 0.18
Nodes (8): APP_NAME, APP_VERSION, DEFAULT_IDLE_MINUTES, DEFAULT_PORT, LIMITS, LOCKOUT, PROFILE_NAME_RE, RATE

### Community 11 - "icon"
Cohesion: 0.15
Nodes (17): changePassphrase(), connectMailbox(), listMailboxes(), mailStatus(), wipe(), renderDocs(), render(), errMsg() (+9 more)

### Community 12 - "clients.ts"
Cohesion: 0.12
Nodes (33): addToClaudeCode(), antigravityFiles(), bridgePath(), checkKey(), claudeDesktopDirs(), claudeDesktopFiles(), claudeDesktopPids(), ClientId (+25 more)

### Community 13 - "errors.ts"
Cohesion: 0.25
Nodes (4): AppError, ErrorCode, PublicError, STATUS

### Community 14 - "run.sh script"
Cohesion: 0.50
Nodes (3): kill_port(), run.sh script, setup.sh script

### Community 15 - "mail/service.ts"
Cohesion: 0.11
Nodes (47): claimDraftForSend(), draftHash(), fromRow(), getDraftRecord(), releaseDraftClaim(), Row, saveDraftRecord(), StoredDraft (+39 more)

### Community 17 - "VaultF"
Cohesion: 0.10
Nodes (20): Agents working together: the agent board, Approvals pop up, pages update live, CLI, Codebase map (graphify), Configuration, Contributing, Credits, Data location (+12 more)

### Community 18 - "credentials.ts"
Cohesion: 0.09
Nodes (41): root, tile(), BY_ID, DetectInput, detectProvider(), getProvider(), hostOf(), ProviderInfo (+33 more)

### Community 19 - "escHtml"
Cohesion: 0.11
Nodes (34): AgentKey, AgentKeyCreated, escHtml(), connectAgent(), connectClients(), createAgent(), restartClaudeDesktop(), revokeAgent() (+26 more)

### Community 20 - "attributes"
Cohesion: 0.12
Nodes (15): description, label, options, placeholder, render, value, body, attributes (+7 more)

### Community 21 - "dependencies"
Cohesion: 0.13
Nodes (15): dependencies, better-sqlite3@^11.6.0, commander@^12.1.0, express@^4.21.1, hash-wasm@^4.13.0, jose@^5.9.6, libsodium-wrappers-sumo@^0.7.15, @modelcontextprotocol/sdk@^1.12.0 (+7 more)

### Community 22 - "cli/index.ts"
Cohesion: 0.12
Nodes (11): dotenv@^16.4.5, dotenv, BAD, BRIDGE, c, OK, PORT, program (+3 more)

### Community 23 - "body"
Cohesion: 0.15
Nodes (12): description, label, placeholder, body, attributes, id, type, validations (+4 more)

### Community 24 - "package.json"
Cohesion: 0.13
Nodes (14): author, bin, vaultf, bugs, url, description, engines, node (+6 more)

### Community 25 - "updates"
Cohesion: 0.18
Nodes (10): dependency-type, dev-dependencies, interval, updates, directory, groups, open-pull-requests-limit, package-ecosystem (+2 more)

### Community 26 - "secrets.ts"
Cohesion: 0.11
Nodes (27): WriteAuditInput, decryptSecret(), encryptSecret(), getSecret(), isOpaqueCategory(), listOpaqueSecrets(), normalizeUrl(), RawRow (+19 more)

### Community 27 - "connect-agent.mjs"
Cohesion: 0.09
Nodes (18): askHidden(), BRIDGE, fail(), LIB, main(), ROOT, say(), body (+10 more)

### Community 28 - "board.ts"
Cohesion: 0.13
Nodes (24): cancelBoardItem(), clearBoardFinished(), deleteBoardItem(), getBoard(), getBoardItem(), handoffBoardItem(), postBoard(), ago() (+16 more)

### Community 29 - "proxy/service.ts"
Cohesion: 0.08
Nodes (41): markGrantUsed(), FORBIDDEN_AGENT_HEADERS, HostEntry, isUrlAllowed(), normalizeHosts(), parseHostEntry(), refusedHeaders(), validateAuth() (+33 more)

### Community 30 - "mailboxes.ts"
Cohesion: 0.05
Nodes (49): assertAllowedUrl(), extractError(), idList(), MailHttpError, mailRequest(), quoteLongIntegers(), setMailFetch(), setMailTimeout() (+41 more)

### Community 31 - "contact_links"
Cohesion: 0.33
Nodes (5): blank_issues_enabled, contact_links, about, name, url

### Community 34 - "Contributing to VaultF"
Cohesion: 0.20
Nodes (10): Adding a provider (logo, grouping, connector), Contributing to VaultF, Docs and graphics, Ground rules, Project structure, Pull request checklist, Running in dev, Security issues (+2 more)

### Community 35 - "Security policy"
Cohesion: 0.40
Nodes (4): Design notes, Reporting a vulnerability, Scope, Security policy

### Community 36 - "[Unreleased]"
Cohesion: 0.29
Nodes (6): [0.1.0], Added, Changed, Changelog, Security, [Unreleased]

### Community 37 - "Code of Conduct"
Cohesion: 0.29
Nodes (5): Code of Conduct, Enforcement, In short, Reporting, Scope

### Community 38 - "Connecting an AI agent via MCP"
Cohesion: 0.29
Nodes (7): 1. Build the MCP server, 2. Create an agent key, 3. Add to your agent's MCP config, 4. Use from the agent, Connecting an AI agent via MCP, The manual way, The one-click way: Connect an agent

### Community 39 - "repository"
Cohesion: 0.67
Nodes (3): repository, type, url

### Community 40 - "MCP tools"
Cohesion: 0.40
Nodes (5): Add a Zoho mailbox, Mail tools (opt-in, `MAIL_ENABLED=true`), MCP tools, Shared MCP hub: set up each MCP server once, Use a key without seeing it (`credential_request`)

### Community 44 - "notify.ts"
Cohesion: 0.14
Nodes (19): hub, HubEvent, subscribe(), approvalsSafe(), registerLiveRoutes(), requireUiAuth(), Approval, approvalText() (+11 more)

### Community 45 - "hub/store.ts"
Cohesion: 0.06
Nodes (71): callUpstream(), discoverTools(), dropUpstream(), idleMs(), resolveBinding(), restartUpstream(), scrubFor(), stopAllUpstreams() (+63 more)

### Community 46 - "hub.ts"
Cohesion: 0.11
Nodes (23): createHubServer(), deleteHubServer(), getHub(), restartHubServer(), setHubAccess(), stopHubServer(), updateHubServer(), accessCell() (+15 more)

### Community 47 - "middleware.ts"
Cohesion: 0.12
Nodes (18): startHubHousekeeping(), isVaultInitialized(), app, __dirname, INIT_ONLY, PORT, start(), ALLOWED_HOSTNAMES (+10 more)

### Community 48 - "server/routes.ts"
Cohesion: 0.18
Nodes (13): discardDraftRecord(), markDraftApproved(), getDb(), deleteProfile(), getProfile(), updateProfile(), mailWrap(), deleteSecret() (+5 more)

### Community 49 - "proxy/routes.ts"
Cohesion: 0.24
Nodes (15): deleteGrant(), findGrant(), getGrant(), requestGrant(), Row, setGrant(), toGrant(), ok() (+7 more)

### Community 50 - "api-access.ts"
Cohesion: 0.20
Nodes (13): presetForProvider(), clearApiAccess(), getApiAccess(), grantApiAccess(), setApiAccess(), authText(), renderApiAccess(), form() (+5 more)

### Community 51 - "approvals.ts"
Cohesion: 0.39
Nodes (8): isBoardEnabled(), listDraftRecords(), isMailEnabled(), listMailboxes(), listGrants(), listPendingApprovals(), PendingApproval, ApprovalKind

## Knowledge Gaps
- **6 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `writeAudit()` connect `auth.ts` to `Contributing to VaultF`, `board/store.ts`, `clients.ts`, `hub/store.ts`, `mail/service.ts`, `server/routes.ts`, `proxy/routes.ts`, `proxy/service.ts`?**
  _High betweenness centrality (0.097) - this node is a cross-community bridge._
- **Should `app.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.0951219512195122 - nodes in this community are weakly interconnected._
- **Why does `Ground rules` connect `Contributing to VaultF` to `auth.ts`?**
  _High betweenness centrality (0.086) - this node is a cross-community bridge._
- **Should `auth.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.05703725901508341 - nodes in this community are weakly interconnected._
- **Why does `Contributing to VaultF` connect `Contributing to VaultF` to `Code of Conduct`?**
  _High betweenness centrality (0.086) - this node is a cross-community bridge._
- **Should `devDependencies` be split into smaller, more focused modules?**
  _Cohesion score 0.125 - nodes in this community are weakly interconnected._
- **Should `client.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.07678075855689177 - nodes in this community are weakly interconnected._