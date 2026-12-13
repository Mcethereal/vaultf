# Graph Report - vaultf  (2026-12-13)

## Corpus Check
- 97 files · ~76,090 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 12 file(s) not represented in the graph (top: .bat 6, (none) 5, .example 1)

## Summary
- 982 nodes · 2651 edges · 44 communities (39 shown, 5 thin omitted)
- Extraction: 99% EXTRACTED · 1% INFERRED · 0% AMBIGUOUS · INFERRED: 37 edges (avg confidence: 0.84)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `46fb3c4d`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- app.ts
- server/routes.ts
- devDependencies
- client.ts
- store.ts
- ci.yml
- stdio.ts
- compilerOptions
- docs.ts
- scripts
- constants.ts
- api-access.ts
- mailboxes.ts
- errors.ts
- run.sh script
- mail/service.ts
- VaultF
- credentials.ts
- toast
- attributes
- dependencies
- cli/index.ts
- body
- package.json
- updates
- icon
- connect-agent.mjs
- board.ts
- proxy/service.ts
- renderAudit
- contact_links
- escHtml
- pull_request_template.md
- Contributing to VaultF
- Security policy
- [Unreleased]
- Code of Conduct
- Connecting an AI agent via MCP
- repository
- MCP tools

## God Nodes (most connected - your core abstractions)
1. `getDb()` - 57 edges
2. `escHtml()` - 41 edges
3. `req()` - 41 edges
4. `icon()` - 41 edges
5. `toast()` - 36 edges
6. `buildMcpServer()` - 29 edges
7. `agentAuth()` - 26 edges
8. `writeAudit()` - 24 edges
9. `credentialRequest()` - 22 edges
10. `initVault()` - 21 edges

## Surprising Connections (you probably didn't know these)
- `Ground rules` --references--> `writeAudit()`  [INFERRED]
  CONTRIBUTING.md → src/server/audit.ts
- `tile()` --calls--> `getProvider()`  [EXTRACTED]
  scripts/readme-art.ts → src/shared/providers.ts
- `readTokenFile()` --calls--> `getSessionsDir()`  [EXTRACTED]
  tests/session-token.test.ts → src/server/paths.ts
- `registerBoardRoutes()` --indirect_call--> `requireUiAuth()`  [INFERRED]
  src/board/routes.ts → src/server/middleware.ts
- `BoardSnapshot` --references--> `BoardItem`  [EXTRACTED]
  src/ui/client.ts → src/board/types.ts

## Import Cycles
- 2-file cycle: `src/ui/app.ts -> src/ui/components/agents.ts -> src/ui/app.ts`
- 2-file cycle: `src/ui/app.ts -> src/ui/components/audit.ts -> src/ui/app.ts`
- 2-file cycle: `src/ui/app.ts -> src/ui/components/board.ts -> src/ui/app.ts`
- 2-file cycle: `src/ui/app.ts -> src/ui/components/connectors.ts -> src/ui/app.ts`
- 2-file cycle: `src/ui/app.ts -> src/ui/components/credentials.ts -> src/ui/app.ts`
- 2-file cycle: `src/ui/app.ts -> src/ui/components/mail.ts -> src/ui/app.ts`
- 3-file cycle: `src/ui/app.ts -> src/ui/components/credentials.ts -> src/ui/components/api-access.ts -> src/ui/app.ts`
- 3-file cycle: `src/ui/app.ts -> src/ui/components/credentials.ts -> src/ui/brand.ts -> src/ui/app.ts`
- 3-file cycle: `src/ui/app.ts -> src/ui/components/connectors.ts -> src/ui/brand.ts -> src/ui/app.ts`

## Communities (44 total, 5 thin omitted)

### Community 0 - "app.ts"
Cohesion: 0.15
Nodes (19): buildSidebar(), buildTopbar(), ensureToastContainer(), navigateTo(), Page, PAGE_TITLE, PAGES, renderApp() (+11 more)

### Community 1 - "server/routes.ts"
Cohesion: 0.05
Nodes (112): express, @modelcontextprotocol/sdk, vitest, isBoardEnabled(), discardDraftRecord(), draftHash(), fromRow(), getDraftRecord() (+104 more)

### Community 2 - "devDependencies"
Cohesion: 0.11
Nodes (18): devDependencies, tsx@^4.19.2, @types/better-sqlite3@^7.6.12, @types/express@^5.0.0, @types/libsodium-wrappers-sumo@^0.7.8, @types/node@^22.10.1, @types/uuid@^10.0.0, typescript@^5.7.2 (+10 more)

### Community 3 - "client.ts"
Cohesion: 0.08
Nodes (37): AGENT_OPAQUE_CATEGORIES, AgentKey, AgentKeyCreated, ALL_PROFILES, ApiError, ApiOk, ApiResult, AuditEntry (+29 more)

### Community 4 - "store.ts"
Cohesion: 0.11
Nodes (49): Agent, auth(), box, fail(), json(), page(), registerBoardTools(), text() (+41 more)

### Community 5 - "ci.yml"
Cohesion: 0.06
Nodes (37): concurrency, cancel-in-progress, group, GITHUB_TOKEN, jobs, secrets-scan, test, windows-scripts (+29 more)

### Community 6 - "stdio.ts"
Cohesion: 0.24
Nodes (8): dotenv@^16.4.5, dotenv, forward(), Msg, queue, rl, withCredentials(), write()

### Community 7 - "compilerOptions"
Cohesion: 0.07
Nodes (28): compilerOptions, incremental, module, moduleResolution, outDir, target, tsBuildInfoFile, exclude (+20 more)

### Community 8 - "docs.ts"
Cohesion: 0.36
Nodes (19): callout(), code(), DocSection, h2(), h3(), p(), pre(), renderSection() (+11 more)

### Community 9 - "scripts"
Cohesion: 0.13
Nodes (15): scripts, brands, build, build:server, build:ui, dev, init, lint (+7 more)

### Community 10 - "constants.ts"
Cohesion: 0.18
Nodes (8): APP_NAME, APP_VERSION, DEFAULT_IDLE_MINUTES, DEFAULT_PORT, LIMITS, LOCKOUT, PROFILE_NAME_RE, RATE

### Community 11 - "api-access.ts"
Cohesion: 0.20
Nodes (13): presetForProvider(), clearApiAccess(), getApiAccess(), grantApiAccess(), setApiAccess(), authText(), renderApiAccess(), form() (+5 more)

### Community 12 - "mailboxes.ts"
Cohesion: 0.05
Nodes (53): StoredDraft, assertAllowedUrl(), extractError(), idList(), isMailEnabled(), MailHttpError, mailRequest(), quoteLongIntegers() (+45 more)

### Community 13 - "errors.ts"
Cohesion: 0.25
Nodes (4): AppError, ErrorCode, PublicError, STATUS

### Community 14 - "run.sh script"
Cohesion: 0.50
Nodes (3): kill_port(), run.sh script, setup.sh script

### Community 15 - "mail/service.ts"
Cohesion: 0.11
Nodes (46): claimDraftForSend(), releaseDraftClaim(), getProvider(), errorResult(), guarded(), ids, json(), mailboxId (+38 more)

### Community 17 - "VaultF"
Cohesion: 0.11
Nodes (19): Agents working together: the agent board, CLI, Codebase map (graphify), Configuration, Contributing, Credits, Data location, Dependencies (+11 more)

### Community 18 - "credentials.ts"
Cohesion: 0.08
Nodes (26): root, tile(), toSummary(), BY_ID, DetectInput, detectProvider(), hostOf(), ProviderInfo (+18 more)

### Community 19 - "toast"
Cohesion: 0.14
Nodes (21): createAgent(), decideApiGrant(), listAgents(), listApiGrants(), listProfiles(), revokeAgent(), BOARD_TOOLS, MAIL_TOOLS (+13 more)

### Community 20 - "attributes"
Cohesion: 0.12
Nodes (15): description, label, options, placeholder, render, value, body, attributes (+7 more)

### Community 21 - "dependencies"
Cohesion: 0.15
Nodes (13): dependencies, better-sqlite3@^11.6.0, express@^4.21.1, hash-wasm@^4.13.0, jose@^5.9.6, libsodium-wrappers-sumo@^0.7.15, @modelcontextprotocol/sdk@^1.12.0, uuid@^11.0.3 (+5 more)

### Community 22 - "cli/index.ts"
Cohesion: 0.12
Nodes (11): commander@^12.1.0, commander, BAD, BRIDGE, c, OK, PORT, program (+3 more)

### Community 23 - "body"
Cohesion: 0.15
Nodes (12): description, label, placeholder, body, attributes, id, type, validations (+4 more)

### Community 24 - "package.json"
Cohesion: 0.13
Nodes (14): author, bin, vaultf, bugs, url, description, engines, node (+6 more)

### Community 25 - "updates"
Cohesion: 0.18
Nodes (10): dependency-type, dev-dependencies, interval, updates, directory, groups, open-pull-requests-limit, package-ecosystem (+2 more)

### Community 26 - "icon"
Cohesion: 0.30
Nodes (10): connectMailbox(), renderDocs(), render(), errMsg(), openAddModal(), renderMail(), mailboxCard(), refresh() (+2 more)

### Community 27 - "connect-agent.mjs"
Cohesion: 0.09
Nodes (25): addToClaudeCode(), antigravityFiles(), askHidden(), BRIDGE, checkKey(), claudeDesktopDirs(), claudeDesktopFiles(), CLIENTS (+17 more)

### Community 28 - "board.ts"
Cohesion: 0.14
Nodes (22): cancelBoardItem(), clearBoardFinished(), deleteBoardItem(), getBoard(), getBoardItem(), postBoard(), ago(), avatar() (+14 more)

### Community 29 - "proxy/service.ts"
Cohesion: 0.05
Nodes (65): deleteGrant(), findGrant(), getGrant(), listGrants(), markGrantUsed(), requestGrant(), Row, setGrant() (+57 more)

### Community 30 - "renderAudit"
Cohesion: 1.00
Nodes (3): getAudit(), renderAudit(), load()

### Community 31 - "contact_links"
Cohesion: 0.33
Nodes (5): blank_issues_enabled, contact_links, about, name, url

### Community 32 - "escHtml"
Cohesion: 0.20
Nodes (23): getProvider(), escHtml(), brandTile(), createSecret(), deleteSecret(), getSecret(), listSecrets(), connectorCard() (+15 more)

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
Cohesion: 0.40
Nodes (5): 1. Build the MCP server, 2. Create an agent key, 3. Add to your agent's MCP config, 4. Use from the agent, Connecting an AI agent via MCP

### Community 39 - "repository"
Cohesion: 0.67
Nodes (3): repository, type, url

### Community 40 - "MCP tools"
Cohesion: 0.50
Nodes (4): Add a Zoho mailbox, Mail tools (opt-in, `MAIL_ENABLED=true`), MCP tools, Use a key without seeing it (`credential_request`)

## Knowledge Gaps
- **5 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `writeAudit()` connect `server/routes.ts` to `Contributing to VaultF`, `store.ts`, `proxy/service.ts`, `mail/service.ts`?**
  _High betweenness centrality (0.108) - this node is a cross-community bridge._
- **Should `app.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.14855072463768115 - nodes in this community are weakly interconnected._
- **Why does `Ground rules` connect `Contributing to VaultF` to `server/routes.ts`?**
  _High betweenness centrality (0.098) - this node is a cross-community bridge._
- **Should `server/routes.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.05111058036780511 - nodes in this community are weakly interconnected._
- **Why does `Contributing to VaultF` connect `Contributing to VaultF` to `Code of Conduct`?**
  _High betweenness centrality (0.097) - this node is a cross-community bridge._
- **Should `devDependencies` be split into smaller, more focused modules?**
  _Cohesion score 0.10526315789473684 - nodes in this community are weakly interconnected._
- **Should `client.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.08478513356562137 - nodes in this community are weakly interconnected._