# Graph Report - vaultf  (2026-12-13)

## Corpus Check
- 123 files · ~112,536 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 12 file(s) not represented in the graph (top: .bat 6, (none) 5, .example 1)

## Summary
- 1352 nodes · 4078 edges · 49 communities (43 shown, 6 thin omitted)
- Extraction: 99% EXTRACTED · 1% INFERRED · 0% AMBIGUOUS · INFERRED: 53 edges (avg confidence: 0.85)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `46e4bc5e`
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
- proxy/routes.ts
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
- proxy/types.ts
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
- api-access.ts

## God Nodes (most connected - your core abstractions)
1. `getDb()` - 94 edges
2. `escHtml()` - 57 edges
3. `req()` - 54 edges
4. `icon()` - 53 edges
5. `toast()` - 49 edges
6. `buildMcpServer()` - 39 edges
7. `writeAudit()` - 37 edges
8. `agentAuth()` - 36 edges
9. `redactText()` - 31 edges
10. `createAgentKey()` - 29 edges

## Surprising Connections (you probably didn't know these)
- `Ground rules` --references--> `writeAudit()`  [INFERRED]
  CONTRIBUTING.md → src/server/audit.ts
- `tile()` --calls--> `getProvider()`  [EXTRACTED]
  scripts/readme-art.ts → src/shared/providers.ts
- `readTokenFile()` --calls--> `getSessionsDir()`  [EXTRACTED]
  tests/session-token.test.ts → src/server/paths.ts
- `registerWorkRoutes()` --indirect_call--> `requireUiAuth()`  [INFERRED]
  src/work/routes.ts → src/server/middleware.ts
- `connect()` --calls--> `buildMcpServer()`  [EXTRACTED]
  tests/hub.test.ts → src/mcp/server.ts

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

## Communities (49 total, 6 thin omitted)

### Community 0 - "app.ts"
Cohesion: 0.09
Nodes (34): buildSidebar(), buildTopbar(), ensureToastContainer(), navigateTo(), Page, PAGE_TITLE, PAGES, renderApp() (+26 more)

### Community 1 - "auth.ts"
Cohesion: 0.06
Nodes (95): express, @modelcontextprotocol/sdk, vitest, mountMcpHttp(), buildMcpServer(), BuildOptions, json(), locked() (+87 more)

### Community 2 - "devDependencies"
Cohesion: 0.12
Nodes (16): devDependencies, tsx@^4.19.2, @types/better-sqlite3@^7.6.12, @types/express@^5.0.0, @types/libsodium-wrappers-sumo@^0.7.8, @types/node@^22.10.1, @types/uuid@^10.0.0, typescript@^5.7.2 (+8 more)

### Community 3 - "client.ts"
Cohesion: 0.08
Nodes (42): approveDraft(), BoardAgent, BoardSnapshot, cancelBoardItem(), ClientId, ClientInfo, ConnectResult, createProfile() (+34 more)

### Community 4 - "board/store.ts"
Cohesion: 0.05
Nodes (127): Agent, auth(), box, fail(), json(), kinds, page(), registerBoardTools() (+119 more)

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

### Community 11 - "proxy/routes.ts"
Cohesion: 0.21
Nodes (19): showBindings(), deleteGrant(), findGrant(), getGrant(), listGrants(), requestGrant(), Row, setGrant() (+11 more)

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
Cohesion: 0.10
Nodes (48): claimDraftForSend(), draftHash(), fromRow(), getDraftRecord(), releaseDraftClaim(), Row, saveDraftRecord(), StoredDraft (+40 more)

### Community 17 - "VaultF"
Cohesion: 0.10
Nodes (20): Agents working together: the agent board, Approvals pop up, pages update live, CLI, Codebase map (graphify), Configuration, Contributing, Credits, Data location (+12 more)

### Community 18 - "credentials.ts"
Cohesion: 0.08
Nodes (42): root, tile(), toSummary(), BY_ID, DetectInput, detectProvider(), getProvider(), hostOf() (+34 more)

### Community 19 - "escHtml"
Cohesion: 0.08
Nodes (42): AgentKey, AgentKeyCreated, connectAgent(), connectClients(), createAgent(), decideApiGrant(), listAgents(), listApprovals() (+34 more)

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
Cohesion: 0.12
Nodes (19): WriteAuditInput, isOpaqueCategory(), normalizeUrl(), RawRow, AGENT_OPAQUE_CATEGORIES, ALL_PROFILES, ApiError, ApiOk (+11 more)

### Community 27 - "proxy/types.ts"
Cohesion: 0.17
Nodes (14): FORBIDDEN_AGENT_HEADERS, HostEntry, isUrlAllowed(), normalizeHosts(), parseHostEntry(), refusedHeaders(), validateAuth(), validateConfig() (+6 more)

### Community 28 - "board.ts"
Cohesion: 0.17
Nodes (22): escHtml(), clearBoardFinished(), getBoard(), getBoardItem(), ago(), avatar(), AVATAR_COLORS, card() (+14 more)

### Community 29 - "proxy/service.ts"
Cohesion: 0.12
Nodes (27): markGrantUsed(), scrubError(), scrubSecrets(), SECRET_MASK, secretVariants(), audit(), authValues(), credentialRequest() (+19 more)

### Community 30 - "mailboxes.ts"
Cohesion: 0.05
Nodes (50): assertAllowedUrl(), extractError(), idList(), MailHttpError, mailRequest(), quoteLongIntegers(), setMailFetch(), setMailTimeout() (+42 more)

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
Cohesion: 0.33
Nodes (6): Add a Zoho mailbox, Big projects in parallel: split work, lock files, Mail tools (opt-in, `MAIL_ENABLED=true`), MCP tools, Shared MCP hub: set up each MCP server once, Use a key without seeing it (`credential_request`)

### Community 44 - "server/routes.ts"
Cohesion: 0.05
Nodes (57): isBoardEnabled(), discardDraftRecord(), listDraftRecords(), markDraftApproved(), isMailEnabled(), listMailboxes(), Content, registerProxyTools() (+49 more)

### Community 45 - "hub/store.ts"
Cohesion: 0.07
Nodes (69): callUpstream(), discoverTools(), dropUpstream(), idleMs(), resolveBinding(), restartUpstream(), scrubFor(), startHubHousekeeping() (+61 more)

### Community 46 - "hub.ts"
Cohesion: 0.09
Nodes (27): HubServerConfig, createHubServer(), deleteHubServer(), getHub(), HubBindingView, HubServerView, restartHubServer(), setHubAccess() (+19 more)

### Community 47 - "icon"
Cohesion: 0.21
Nodes (13): connectMailbox(), mailStatus(), renderDocs(), render(), errMsg(), openAddModal(), renderMail(), mailboxCard() (+5 more)

### Community 50 - "api-access.ts"
Cohesion: 0.20
Nodes (13): presetForProvider(), clearApiAccess(), getApiAccess(), grantApiAccess(), setApiAccess(), authText(), renderApiAccess(), form() (+5 more)

## Knowledge Gaps
- **6 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `writeAudit()` connect `auth.ts` to `Contributing to VaultF`, `board/store.ts`, `proxy/routes.ts`, `clients.ts`, `hub/store.ts`, `server/routes.ts`, `mail/service.ts`, `proxy/service.ts`?**
  _High betweenness centrality (0.089) - this node is a cross-community bridge._
- **Should `app.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.09407665505226481 - nodes in this community are weakly interconnected._
- **Why does `Contributing to VaultF` connect `Contributing to VaultF` to `Code of Conduct`?**
  _High betweenness centrality (0.076) - this node is a cross-community bridge._
- **Should `auth.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.05563321218898518 - nodes in this community are weakly interconnected._
- **Why does `Ground rules` connect `Contributing to VaultF` to `auth.ts`?**
  _High betweenness centrality (0.076) - this node is a cross-community bridge._
- **Should `devDependencies` be split into smaller, more focused modules?**
  _Cohesion score 0.125 - nodes in this community are weakly interconnected._
- **Should `client.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.07632850241545894 - nodes in this community are weakly interconnected._