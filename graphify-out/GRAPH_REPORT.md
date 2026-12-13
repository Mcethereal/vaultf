# Graph Report - vaultf  (2026-12-13)

## Corpus Check
- 127 files · ~118,795 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 12 file(s) not represented in the graph (top: .bat 6, (none) 5, .example 1)

## Summary
- 1394 nodes · 4336 edges · 63 communities (56 shown, 7 thin omitted)
- Extraction: 99% EXTRACTED · 1% INFERRED · 0% AMBIGUOUS · INFERRED: 55 edges (avg confidence: 0.85)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `f32c90b6`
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
- session.ts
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
- getDb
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
- server/routes.ts
- hub/store.ts
- hub.ts
- icon
- zoho.ts
- server/routes.ts
- api-access.ts
- ZohoProvider
- getKey
- MailProvider
- buildMcpServer
- server.ts
- work/mcp-tools.ts
- locks.ts
- hub.test.ts
- board/mcp-tools.ts
- lead.ts
- mail.test.ts
- mail/types.ts

## God Nodes (most connected - your core abstractions)
1. `getDb()` - 105 edges
2. `escHtml()` - 57 edges
3. `req()` - 54 edges
4. `icon()` - 53 edges
5. `toast()` - 49 edges
6. `buildMcpServer()` - 43 edges
7. `agentAuth()` - 40 edges
8. `registerWorkTools()` - 38 edges
9. `writeAudit()` - 37 edges
10. `createAgentKey()` - 33 edges

## Surprising Connections (you probably didn't know these)
- `Ground rules` --references--> `writeAudit()`  [INFERRED]
  CONTRIBUTING.md → src/server/audit.ts
- `readTokenFile()` --calls--> `getSessionsDir()`  [EXTRACTED]
  tests/session-token.test.ts → src/server/paths.ts
- `connect()` --calls--> `updateAgentProfile()`  [EXTRACTED]
  tests/lead.test.ts → src/server/auth.ts
- `tile()` --calls--> `getProvider()`  [EXTRACTED]
  scripts/readme-art.ts → src/shared/providers.ts
- `registerBoardRoutes()` --indirect_call--> `requireUiAuth()`  [INFERRED]
  src/board/routes.ts → src/server/middleware.ts

## Import Cycles
- 2-file cycle: `src/ui/app.ts -> src/ui/components/board.ts -> src/ui/app.ts`
- 2-file cycle: `src/ui/app.ts -> src/ui/components/agents.ts -> src/ui/app.ts`
- 2-file cycle: `src/ui/app.ts -> src/ui/components/audit.ts -> src/ui/app.ts`
- 2-file cycle: `src/ui/app.ts -> src/ui/components/connectors.ts -> src/ui/app.ts`
- 2-file cycle: `src/ui/app.ts -> src/ui/components/credentials.ts -> src/ui/app.ts`
- 2-file cycle: `src/ui/app.ts -> src/ui/components/hub.ts -> src/ui/app.ts`
- 2-file cycle: `src/ui/app.ts -> src/ui/components/mail.ts -> src/ui/app.ts`
- 3-file cycle: `src/ui/app.ts -> src/ui/components/credentials.ts -> src/ui/components/api-access.ts -> src/ui/app.ts`
- 3-file cycle: `src/ui/app.ts -> src/ui/components/credentials.ts -> src/ui/brand.ts -> src/ui/app.ts`
- 3-file cycle: `src/ui/app.ts -> src/ui/components/connectors.ts -> src/ui/brand.ts -> src/ui/app.ts`

## Communities (63 total, 7 thin omitted)

### Community 0 - "app.ts"
Cohesion: 0.09
Nodes (37): buildSidebar(), buildTopbar(), ensureToastContainer(), navigateTo(), Page, PAGE_TITLE, PAGES, renderApp() (+29 more)

### Community 1 - "auth.ts"
Cohesion: 0.13
Nodes (29): writeAudit(), AgentRow, changePassphrase(), cleanSkills(), getAgentTokenHours(), getAutoLockMinutes(), initVault(), JWT_SECRET (+21 more)

### Community 2 - "devDependencies"
Cohesion: 0.12
Nodes (16): devDependencies, tsx@^4.19.2, @types/better-sqlite3@^7.6.12, @types/express@^5.0.0, @types/libsodium-wrappers-sumo@^0.7.8, @types/node@^22.10.1, @types/uuid@^10.0.0, typescript@^5.7.2 (+8 more)

### Community 3 - "client.ts"
Cohesion: 0.07
Nodes (44): approveDraft(), BoardAgent, BoardSnapshot, ClientId, ClientInfo, ConnectResult, createProfile(), createSecret() (+36 more)

### Community 4 - "board/store.ts"
Cohesion: 0.13
Nodes (48): KINDS, ok(), OWNER, registerBoardRoutes(), STATUSES, wrap(), addressedSql(), addressedTo() (+40 more)

### Community 5 - "ci.yml"
Cohesion: 0.06
Nodes (37): concurrency, cancel-in-progress, group, GITHUB_TOKEN, jobs, secrets-scan, test, windows-scripts (+29 more)

### Community 6 - "stdio.ts"
Cohesion: 0.16
Nodes (21): BOARD_HOW_TO, MEMORY_HOW_TO, addHubTools(), AUTO_INSTRUCTIONS, callWithToken(), firstText(), forward(), hideTokenArg() (+13 more)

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

### Community 11 - "session.ts"
Cohesion: 0.17
Nodes (20): vitest, getAuditLog(), revokeAgentKey(), addColumn(), closeDb(), runMigrations(), createProfile(), DEFAULT_COLORS (+12 more)

### Community 12 - "clients.ts"
Cohesion: 0.06
Nodes (50): askHidden(), BRIDGE, fail(), LIB, main(), ROOT, say(), body (+42 more)

### Community 13 - "errors.ts"
Cohesion: 0.25
Nodes (4): AppError, ErrorCode, PublicError, STATUS

### Community 14 - "run.sh script"
Cohesion: 0.50
Nodes (3): kill_port(), run.sh script, setup.sh script

### Community 15 - "mail/service.ts"
Cohesion: 0.10
Nodes (50): claimDraftForSend(), discardDraftRecord(), draftHash(), fromRow(), getDraftRecord(), releaseDraftClaim(), Row, saveDraftRecord() (+42 more)

### Community 17 - "VaultF"
Cohesion: 0.10
Nodes (20): Agents working together: the agent board, Approvals pop up, pages update live, CLI, Codebase map (graphify), Configuration, Contributing, Credits, Data location (+12 more)

### Community 18 - "credentials.ts"
Cohesion: 0.09
Nodes (43): root, tile(), BY_ID, DetectInput, detectProvider(), getProvider(), hostOf(), ProviderInfo (+35 more)

### Community 19 - "escHtml"
Cohesion: 0.10
Nodes (33): AgentKey, AgentKeyCreated, connectAgent(), connectClients(), createAgent(), restartClaudeDesktop(), revokeAgent(), updateAgent() (+25 more)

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
Cohesion: 0.13
Nodes (18): isOpaqueCategory(), normalizeUrl(), RawRow, toSummary(), AGENT_OPAQUE_CATEGORIES, ALL_PROFILES, ApiError, ApiOk (+10 more)

### Community 27 - "getDb"
Cohesion: 0.15
Nodes (44): getDb(), publish(), breakLock(), addEntry(), cleanTags(), currentState(), deleteEntry(), insert() (+36 more)

### Community 28 - "board.ts"
Cohesion: 0.12
Nodes (25): cancelBoardItem(), clearBoardFinished(), deleteBoardItem(), getBoard(), getBoardItem(), handoffBoardItem(), postBoard(), ago() (+17 more)

### Community 29 - "proxy/service.ts"
Cohesion: 0.06
Nodes (59): deleteGrant(), findGrant(), getGrant(), listGrants(), markGrantUsed(), requestGrant(), Row, setGrant() (+51 more)

### Community 30 - "mailboxes.ts"
Cohesion: 0.18
Nodes (18): CATEGORY, ConnectInput, getAccessToken(), getMailbox(), Mailbox, MailboxSettings, removeMailbox(), testMailbox() (+10 more)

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
Cohesion: 0.25
Nodes (8): A lead agent that plans, assigns and reviews, Add a Zoho mailbox, Big projects in parallel: split work, lock files, Mail tools (opt-in, `MAIL_ENABLED=true`), MCP tools, Shared MCP hub: set up each MCP server once, Shared project memory, Use a key without seeing it (`credential_request`)

### Community 44 - "server/routes.ts"
Cohesion: 0.11
Nodes (26): isBoardEnabled(), listDraftRecords(), listMailboxes(), listPendingApprovals(), PendingApproval, ApprovalKind, hub, HubEvent (+18 more)

### Community 45 - "hub/store.ts"
Cohesion: 0.06
Nodes (74): callUpstream(), discoverTools(), dropUpstream(), idleMs(), resolveBinding(), restartUpstream(), scrubFor(), startHubHousekeeping() (+66 more)

### Community 46 - "hub.ts"
Cohesion: 0.09
Nodes (27): HubServerConfig, createHubServer(), deleteHubServer(), getHub(), HubBindingView, HubServerView, restartHubServer(), setHubAccess() (+19 more)

### Community 47 - "icon"
Cohesion: 0.23
Nodes (12): connectMailbox(), renderDocs(), render(), errMsg(), openAddModal(), renderMail(), mailboxCard(), refresh() (+4 more)

### Community 48 - "zoho.ts"
Cohesion: 0.15
Nodes (20): assertAllowedUrl(), extractError(), isMailEnabled(), MailHttpError, mailRequest(), quoteLongIntegers(), setMailFetch(), setMailTimeout() (+12 more)

### Community 49 - "server/routes.ts"
Cohesion: 0.09
Nodes (26): express, registerProxyTools(), isVaultInitialized(), safeEqual(), verifyAgentToken(), verifyUiToken(), app, __dirname (+18 more)

### Community 50 - "api-access.ts"
Cohesion: 0.20
Nodes (13): presetForProvider(), clearApiAccess(), getApiAccess(), grantApiAccess(), setApiAccess(), authText(), renderApiAccess(), form() (+5 more)

### Community 51 - "ZohoProvider"
Cohesion: 0.24
Nodes (6): idList(), DraftInput, MailMessage, MailMessageSummary, toSummary(), ZohoProvider

### Community 52 - "getKey"
Cohesion: 0.47
Nodes (6): toServer(), decryptSecret(), listOpaqueSecrets(), readSecretRow(), writeUpdate(), getKey()

### Community 54 - "buildMcpServer"
Cohesion: 0.17
Nodes (19): buildMcpServer(), agentAuth(), createAgentKey(), listProfiles(), getSessionToken(), connect(), reauth(), mcpAs() (+11 more)

### Community 55 - "server.ts"
Cohesion: 0.12
Nodes (13): @modelcontextprotocol/sdk, BuildOptions, json(), locked(), resolveSessionToken(), unauthorized(), Content, AgentClaims (+5 more)

### Community 56 - "work/mcp-tools.ts"
Cohesion: 0.21
Nodes (18): projectTasks(), leadOverview(), suggestAssignments(), acquireLocksWaiting(), auth(), entryInput, fail(), iso() (+10 more)

### Community 57 - "locks.ts"
Cohesion: 0.19
Nodes (19): AcquireInput, acquireLocks(), changed(), Conflict, events, findConflicts(), Holder, listLocks() (+11 more)

### Community 58 - "hub.test.ts"
Cohesion: 0.15
Nodes (9): mountMcpHttp(), r, FIXTURE, Result, TSX, api(), claudeDir, bridgeArgs (+1 more)

### Community 59 - "board/mcp-tools.ts"
Cohesion: 0.29
Nodes (13): Agent, auth(), box, fail(), json(), kinds, page(), registerBoardTools() (+5 more)

### Community 60 - "lead.ts"
Cohesion: 0.27
Nodes (8): ANY_AGENT, BoardItem, LIMITS, OWNER, SKILL_PREFIX, TaskStatus, Suggestion, words()

### Community 61 - "mail.test.ts"
Cohesion: 0.29
Nodes (5): markDraftApproved(), Call, calls, fakeZoho(), reply()

### Community 62 - "mail/types.ts"
Cohesion: 0.29
Nodes (6): FetchLike, ListOptions, MailboxSummary, MailFolder, MailLabel, MailProviderId

## Knowledge Gaps
- **7 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `writeAudit()` connect `auth.ts` to `Contributing to VaultF`, `board/store.ts`, `getDb`, `session.ts`, `clients.ts`, `hub/store.ts`, `mail/service.ts`, `server/routes.ts`, `buildMcpServer`, `server.ts`, `work/mcp-tools.ts`, `board/mcp-tools.ts`, `proxy/service.ts`?**
  _High betweenness centrality (0.112) - this node is a cross-community bridge._
- **Should `app.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.08888888888888889 - nodes in this community are weakly interconnected._
- **Why does `Ground rules` connect `Contributing to VaultF` to `auth.ts`?**
  _High betweenness centrality (0.101) - this node is a cross-community bridge._
- **Should `auth.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.13086770981507823 - nodes in this community are weakly interconnected._
- **Why does `Contributing to VaultF` connect `Contributing to VaultF` to `Code of Conduct`?**
  _High betweenness centrality (0.100) - this node is a cross-community bridge._
- **Should `devDependencies` be split into smaller, more focused modules?**
  _Cohesion score 0.125 - nodes in this community are weakly interconnected._
- **Should `client.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.07446808510638298 - nodes in this community are weakly interconnected._