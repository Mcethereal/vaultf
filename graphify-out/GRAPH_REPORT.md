# Graph Report - vaultf  (2026-12-13)

## Corpus Check
- 128 files · ~121,446 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 12 file(s) not represented in the graph (top: .bat 6, (none) 5, .example 1)

## Summary
- 1422 nodes · 4422 edges · 60 communities (52 shown, 8 thin omitted)
- Extraction: 99% EXTRACTED · 1% INFERRED · 0% AMBIGUOUS · INFERRED: 55 edges (avg confidence: 0.85)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `f6e0fa9b`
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
- work/routes.ts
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
- shared/types.ts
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
- renderAudit
- MailProvider
- ref_zod
- work/mcp-tools.ts
- locks.ts
- board/mcp-tools.ts
- lead.ts
- drafts.ts

## God Nodes (most connected - your core abstractions)
1. `getDb()` - 105 edges
2. `req()` - 64 edges
3. `escHtml()` - 62 edges
4. `icon()` - 57 edges
5. `toast()` - 51 edges
6. `buildMcpServer()` - 43 edges
7. `agentAuth()` - 40 edges
8. `registerWorkTools()` - 38 edges
9. `writeAudit()` - 37 edges
10. `createAgentKey()` - 33 edges

## Surprising Connections (you probably didn't know these)
- `Ground rules` --references--> `writeAudit()`  [INFERRED]
  CONTRIBUTING.md → src/server/audit.ts
- `connect()` --calls--> `updateAgentProfile()`  [EXTRACTED]
  tests/lead.test.ts → src/server/auth.ts
- `readTokenFile()` --calls--> `getSessionsDir()`  [EXTRACTED]
  tests/session-token.test.ts → src/server/paths.ts
- `tile()` --calls--> `getProvider()`  [EXTRACTED]
  scripts/readme-art.ts → src/shared/providers.ts
- `registerWorkRoutes()` --indirect_call--> `requireUiAuth()`  [INFERRED]
  src/work/routes.ts → src/server/middleware.ts

## Import Cycles
- 2-file cycle: `src/ui/app.ts -> src/ui/components/agents.ts -> src/ui/app.ts`
- 2-file cycle: `src/ui/app.ts -> src/ui/components/audit.ts -> src/ui/app.ts`
- 2-file cycle: `src/ui/app.ts -> src/ui/components/board.ts -> src/ui/app.ts`
- 2-file cycle: `src/ui/app.ts -> src/ui/components/connectors.ts -> src/ui/app.ts`
- 2-file cycle: `src/ui/app.ts -> src/ui/components/credentials.ts -> src/ui/app.ts`
- 2-file cycle: `src/ui/app.ts -> src/ui/components/dashboard.ts -> src/ui/app.ts`
- 2-file cycle: `src/ui/app.ts -> src/ui/components/hub.ts -> src/ui/app.ts`
- 2-file cycle: `src/ui/app.ts -> src/ui/components/mail.ts -> src/ui/app.ts`
- 3-file cycle: `src/ui/app.ts -> src/ui/components/credentials.ts -> src/ui/components/api-access.ts -> src/ui/app.ts`
- 3-file cycle: `src/ui/app.ts -> src/ui/components/connectors.ts -> src/ui/brand.ts -> src/ui/app.ts`
- 3-file cycle: `src/ui/app.ts -> src/ui/components/credentials.ts -> src/ui/brand.ts -> src/ui/app.ts`

## Communities (60 total, 8 thin omitted)

### Community 0 - "app.ts"
Cohesion: 0.09
Nodes (38): buildSidebar(), buildTopbar(), ensureToastContainer(), navigateTo(), Page, PAGE_TITLE, PAGES, renderApp() (+30 more)

### Community 1 - "auth.ts"
Cohesion: 0.05
Nodes (106): express, @modelcontextprotocol/sdk, vitest, mountMcpHttp(), buildMcpServer(), BuildOptions, json(), locked() (+98 more)

### Community 2 - "devDependencies"
Cohesion: 0.12
Nodes (16): devDependencies, tsx@^4.19.2, @types/better-sqlite3@^7.6.12, @types/express@^5.0.0, @types/libsodium-wrappers-sumo@^0.7.8, @types/node@^22.10.1, @types/uuid@^10.0.0, typescript@^5.7.2 (+8 more)

### Community 3 - "client.ts"
Cohesion: 0.06
Nodes (56): BoardItem, addMemory(), approveDraft(), assignTask(), BoardAgent, BoardSnapshot, breakLock(), cancelBoardItem() (+48 more)

### Community 4 - "board/store.ts"
Cohesion: 0.13
Nodes (47): KINDS, ok(), OWNER, registerBoardRoutes(), STATUSES, wrap(), addressedSql(), addressedTo() (+39 more)

### Community 5 - "ci.yml"
Cohesion: 0.06
Nodes (37): concurrency, cancel-in-progress, group, GITHUB_TOKEN, jobs, secrets-scan, test, windows-scripts (+29 more)

### Community 6 - "stdio.ts"
Cohesion: 0.15
Nodes (22): BOARD_HOW_TO, MEMORY_HOW_TO, resolveSessionToken(), addHubTools(), AUTO_INSTRUCTIONS, callWithToken(), firstText(), forward() (+14 more)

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

### Community 11 - "work/routes.ts"
Cohesion: 0.20
Nodes (19): projectTasks(), leadOverview(), addEntry(), cleanTags(), currentState(), deleteEntry(), insert(), listEntries() (+11 more)

### Community 12 - "clients.ts"
Cohesion: 0.06
Nodes (49): askHidden(), BRIDGE, fail(), LIB, main(), ROOT, say(), body (+41 more)

### Community 13 - "errors.ts"
Cohesion: 0.25
Nodes (4): AppError, ErrorCode, PublicError, STATUS

### Community 14 - "run.sh script"
Cohesion: 0.50
Nodes (3): kill_port(), run.sh script, setup.sh script

### Community 15 - "mail/service.ts"
Cohesion: 0.12
Nodes (45): claimDraftForSend(), releaseDraftClaim(), getProvider(), toMailboxSummary(), errorResult(), guarded(), ids, json() (+37 more)

### Community 17 - "VaultF"
Cohesion: 0.10
Nodes (20): Agents working together: the agent board, Approvals pop up, pages update live, CLI, Codebase map (graphify), Configuration, Contributing, Credits, Data location (+12 more)

### Community 18 - "credentials.ts"
Cohesion: 0.11
Nodes (31): root, tile(), BY_ID, DetectInput, detectProvider(), getProvider(), hostOf(), ProviderInfo (+23 more)

### Community 19 - "escHtml"
Cohesion: 0.11
Nodes (32): connectAgent(), createAgent(), restartClaudeDesktop(), updateAgent(), BOARD_TOOLS, CLIENT_LABEL, editSkills(), MAIL_TOOLS (+24 more)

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

### Community 26 - "shared/types.ts"
Cohesion: 0.09
Nodes (29): AGENT_OPAQUE_CATEGORIES, AgentKey, AgentKeyCreated, ALL_PROFILES, ApiError, ApiOk, ApiResult, AuditEntry (+21 more)

### Community 27 - "getDb"
Cohesion: 0.22
Nodes (26): getDb(), publish(), createProject(), DEFAULT_PROJECT, deleteProject(), ensureDefault(), getProject(), listProjects() (+18 more)

### Community 28 - "board.ts"
Cohesion: 0.17
Nodes (22): escHtml(), clearBoardFinished(), getBoard(), getBoardItem(), ago(), avatar(), AVATAR_COLORS, card() (+14 more)

### Community 29 - "proxy/service.ts"
Cohesion: 0.06
Nodes (65): showBindings(), deleteGrant(), findGrant(), getGrant(), markGrantUsed(), requestGrant(), Row, setGrant() (+57 more)

### Community 30 - "mailboxes.ts"
Cohesion: 0.17
Nodes (18): CATEGORY, ConnectInput, getAccessToken(), getMailbox(), Mailbox, MailboxSettings, removeMailbox(), testMailbox() (+10 more)

### Community 31 - "contact_links"
Cohesion: 0.33
Nodes (5): blank_issues_enabled, contact_links, about, name, url

### Community 34 - "Contributing to VaultF"
Cohesion: 0.20
Nodes (10): Adding a provider (logo, grouping, connector), Contributing to VaultF, Docs and graphics, Ground rules, Project structure, Pull request checklist, Running in dev, Security issues (+2 more)

### Community 35 - "Security policy"
Cohesion: 0.29
Nodes (4): Design notes, Reporting a vulnerability, Scope, Security policy

### Community 36 - "[Unreleased]"
Cohesion: 0.29
Nodes (6): [0.1.0], Added, Changed, Changelog, Security, [Unreleased]

### Community 37 - "Code of Conduct"
Cohesion: 0.40
Nodes (5): Code of Conduct, Enforcement, In short, Reporting, Scope

### Community 38 - "Connecting an AI agent via MCP"
Cohesion: 0.29
Nodes (7): 1. Build the MCP server, 2. Create an agent key, 3. Add to your agent's MCP config, 4. Use from the agent, Connecting an AI agent via MCP, The manual way, The one-click way: Connect an agent

### Community 39 - "repository"
Cohesion: 0.67
Nodes (3): repository, type, url

### Community 40 - "MCP tools"
Cohesion: 0.22
Nodes (9): A lead agent that plans, assigns and reviews, Add a Zoho mailbox, Big projects in parallel: split work, lock files, Mail tools (opt-in, `MAIL_ENABLED=true`), MCP tools, Project dashboard, Shared MCP hub: set up each MCP server once, Shared project memory (+1 more)

### Community 44 - "server/routes.ts"
Cohesion: 0.08
Nodes (33): HubEvent, subscribe(), app, __dirname, INIT_ONLY, PORT, start(), approvalsSafe() (+25 more)

### Community 45 - "hub/store.ts"
Cohesion: 0.07
Nodes (70): callUpstream(), discoverTools(), dropUpstream(), idleMs(), resolveBinding(), restartUpstream(), scrubFor(), startHubHousekeeping() (+62 more)

### Community 46 - "hub.ts"
Cohesion: 0.09
Nodes (27): HubServerConfig, createHubServer(), deleteHubServer(), getHub(), HubBindingView, HubServerView, restartHubServer(), setHubAccess() (+19 more)

### Community 47 - "icon"
Cohesion: 0.12
Nodes (22): connectMailbox(), Dashboard, DashTask, listMailboxes(), mailStatus(), ACTION_LABEL, ago(), render() (+14 more)

### Community 48 - "zoho.ts"
Cohesion: 0.18
Nodes (18): assertAllowedUrl(), extractError(), MailHttpError, mailRequest(), quoteLongIntegers(), setMailFetch(), setMailTimeout(), connectMailbox() (+10 more)

### Community 49 - "server/routes.ts"
Cohesion: 0.16
Nodes (14): isBoardEnabled(), discardDraftRecord(), listDraftRecords(), markDraftApproved(), isMailEnabled(), listMailboxes(), listGrants(), listPendingApprovals() (+6 more)

### Community 50 - "api-access.ts"
Cohesion: 0.20
Nodes (13): presetForProvider(), clearApiAccess(), getApiAccess(), grantApiAccess(), setApiAccess(), authText(), renderApiAccess(), form() (+5 more)

### Community 51 - "ZohoProvider"
Cohesion: 0.21
Nodes (6): idList(), MailMessage, MailMessageSummary, toSummary(), ZohoProvider, attempt()

### Community 52 - "renderAudit"
Cohesion: 0.40
Nodes (5): getAudit(), listAgents(), ACTION_COLORS, renderAudit(), load()

### Community 56 - "work/mcp-tools.ts"
Cohesion: 0.30
Nodes (14): auth(), entryInput, fail(), iso(), json(), lockView(), memView(), registerWorkTools() (+6 more)

### Community 57 - "locks.ts"
Cohesion: 0.14
Nodes (23): hub, onLock(), AcquireInput, acquireLocks(), acquireLocksWaiting(), breakLock(), changed(), Conflict (+15 more)

### Community 59 - "board/mcp-tools.ts"
Cohesion: 0.26
Nodes (15): Agent, auth(), box, fail(), json(), kinds, page(), registerBoardTools() (+7 more)

### Community 60 - "lead.ts"
Cohesion: 0.27
Nodes (8): ANY_AGENT, LIMITS, OWNER, SKILL_PREFIX, TaskStatus, suggestAssignments(), Suggestion, words()

### Community 62 - "drafts.ts"
Cohesion: 0.22
Nodes (11): draftHash(), fromRow(), getDraftRecord(), Row, saveDraftRecord(), StoredDraft, DraftInput, FetchLike (+3 more)

## Knowledge Gaps
- **8 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `writeAudit()` connect `board/mcp-tools.ts` to `auth.ts`, `Contributing to VaultF`, `board/store.ts`, `work/routes.ts`, `clients.ts`, `hub/store.ts`, `mail/service.ts`, `server/routes.ts`, `work/mcp-tools.ts`, `getDb`, `proxy/service.ts`?**
  _High betweenness centrality (0.102) - this node is a cross-community bridge._
- **Should `app.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.08879492600422834 - nodes in this community are weakly interconnected._
- **Why does `Ground rules` connect `Contributing to VaultF` to `board/mcp-tools.ts`?**
  _High betweenness centrality (0.084) - this node is a cross-community bridge._
- **Should `auth.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.05173066727258956 - nodes in this community are weakly interconnected._
- **Why does `Contributing to VaultF` connect `Contributing to VaultF` to `Security policy`?**
  _High betweenness centrality (0.084) - this node is a cross-community bridge._
- **Should `devDependencies` be split into smaller, more focused modules?**
  _Cohesion score 0.125 - nodes in this community are weakly interconnected._
- **Should `client.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.061952074810052604 - nodes in this community are weakly interconnected._