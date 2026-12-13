# Graph Report - vaultf  (2026-12-13)

## Corpus Check
- 90 files · ~66,605 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 10 file(s) not represented in the graph (top: (none) 5, .bat 4, .example 1)

## Summary
- 886 nodes · 2291 edges · 42 communities (37 shown, 5 thin omitted)
- Extraction: 99% EXTRACTED · 1% INFERRED · 0% AMBIGUOUS · INFERRED: 32 edges (avg confidence: 0.84)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `73abd409`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- app.ts
- auth.ts
- devDependencies
- client.ts
- server/routes.ts
- ci.yml
- stdio.ts
- compilerOptions
- docs.ts
- scripts
- constants.ts
- api-access.ts
- zoho.ts
- errors.ts
- run.sh script
- mail/service.ts
- VaultF
- escHtml
- toast
- attributes
- dependencies
- cli/index.ts
- body
- package.json
- updates
- icon
- connect-claude.mjs
- proxy/service.ts
- contact_links
- connectors.ts
- pull_request_template.md
- Contributing to VaultF
- Security policy
- [Unreleased]
- Code of Conduct
- Connecting an AI agent via MCP
- repository
- MCP tools

## God Nodes (most connected - your core abstractions)
1. `getDb()` - 47 edges
2. `escHtml()` - 35 edges
3. `req()` - 35 edges
4. `icon()` - 34 edges
5. `toast()` - 31 edges
6. `buildMcpServer()` - 25 edges
7. `agentAuth()` - 23 edges
8. `credentialRequest()` - 22 edges
9. `ZohoProvider` - 20 edges
10. `writeAudit()` - 20 edges

## Surprising Connections (you probably didn't know these)
- `Ground rules` --references--> `writeAudit()`  [INFERRED]
  CONTRIBUTING.md → src/server/audit.ts
- `tile()` --calls--> `getProvider()`  [EXTRACTED]
  scripts/readme-art.ts → src/shared/providers.ts
- `readTokenFile()` --calls--> `getSessionsDir()`  [EXTRACTED]
  tests/session-token.test.ts → src/server/paths.ts
- `mcpAs()` --calls--> `buildMcpServer()`  [EXTRACTED]
  tests/credential-request.test.ts → src/mcp/server.ts
- `mcpAs()` --calls--> `buildMcpServer()`  [EXTRACTED]
  tests/mail.test.ts → src/mcp/server.ts

## Import Cycles
- 2-file cycle: `src/ui/app.ts -> src/ui/components/agents.ts -> src/ui/app.ts`
- 2-file cycle: `src/ui/app.ts -> src/ui/components/audit.ts -> src/ui/app.ts`
- 2-file cycle: `src/ui/app.ts -> src/ui/components/connectors.ts -> src/ui/app.ts`
- 2-file cycle: `src/ui/app.ts -> src/ui/components/credentials.ts -> src/ui/app.ts`
- 2-file cycle: `src/ui/app.ts -> src/ui/components/mail.ts -> src/ui/app.ts`
- 3-file cycle: `src/ui/app.ts -> src/ui/components/credentials.ts -> src/ui/components/api-access.ts -> src/ui/app.ts`
- 3-file cycle: `src/ui/app.ts -> src/ui/components/credentials.ts -> src/ui/brand.ts -> src/ui/app.ts`
- 3-file cycle: `src/ui/app.ts -> src/ui/components/connectors.ts -> src/ui/brand.ts -> src/ui/app.ts`

## Communities (42 total, 5 thin omitted)

### Community 0 - "app.ts"
Cohesion: 0.16
Nodes (18): buildSidebar(), buildTopbar(), ensureToastContainer(), navigateTo(), Page, PAGE_TITLE, PAGES, renderApp() (+10 more)

### Community 1 - "auth.ts"
Cohesion: 0.08
Nodes (66): @modelcontextprotocol/sdk, vitest, mountMcpHttp(), buildMcpServer(), BuildOptions, json(), locked(), resolveSessionToken() (+58 more)

### Community 2 - "devDependencies"
Cohesion: 0.11
Nodes (18): devDependencies, tsx@^4.19.2, @types/better-sqlite3@^7.6.12, @types/express@^5.0.0, @types/libsodium-wrappers-sumo@^0.7.8, @types/node@^22.10.1, @types/uuid@^10.0.0, typescript@^5.7.2 (+10 more)

### Community 3 - "client.ts"
Cohesion: 0.09
Nodes (40): ApiGrant, ApiGrantView, approveDraft(), clearApiAccess(), connectMailbox(), createAgent(), createProfile(), createSecret() (+32 more)

### Community 4 - "server/routes.ts"
Cohesion: 0.05
Nodes (75): express, discardDraftRecord(), fromRow(), getDraftRecord(), listDraftRecords(), markDraftApproved(), Row, deleteGrant() (+67 more)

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
Cohesion: 0.27
Nodes (10): presetForProvider(), getApiAccess(), authText(), renderApiAccess(), form(), fill(), sync(), view() (+2 more)

### Community 12 - "zoho.ts"
Cohesion: 0.07
Nodes (33): StoredDraft, assertAllowedUrl(), extractError(), idList(), isMailEnabled(), MailHttpError, mailRequest(), quoteLongIntegers() (+25 more)

### Community 13 - "errors.ts"
Cohesion: 0.25
Nodes (4): AppError, ErrorCode, PublicError, STATUS

### Community 14 - "run.sh script"
Cohesion: 0.50
Nodes (3): kill_port(), run.sh script, setup.sh script

### Community 15 - "mail/service.ts"
Cohesion: 0.07
Nodes (68): claimDraftForSend(), draftHash(), releaseDraftClaim(), saveDraftRecord(), CATEGORY, ConnectInput, getAccessToken(), getMailbox() (+60 more)

### Community 17 - "VaultF"
Cohesion: 0.11
Nodes (18): CLI, Codebase map (graphify), Configuration, Contributing, Credits, Data location, Dependencies, How it works (+10 more)

### Community 18 - "escHtml"
Cohesion: 0.12
Nodes (31): root, tile(), BY_ID, DetectInput, detectProvider(), getProvider(), hostOf(), ProviderInfo (+23 more)

### Community 19 - "toast"
Cohesion: 0.22
Nodes (16): AgentKey, AgentKeyCreated, MAIL_TOOLS, openNewAgentModal(), close(), create(), renderAgents(), refresh() (+8 more)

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
Cohesion: 0.25
Nodes (11): renderDocs(), render(), errMsg(), openAddModal(), renderMail(), mailboxCard(), refresh(), SEND_MODE_LABEL (+3 more)

### Community 27 - "connect-claude.mjs"
Cohesion: 0.10
Nodes (19): askHidden(), BRIDGE, checkKey(), configDirs(), fail(), main(), ROOT, say() (+11 more)

### Community 29 - "proxy/service.ts"
Cohesion: 0.07
Nodes (43): markGrantUsed(), FORBIDDEN_AGENT_HEADERS, HostEntry, isUrlAllowed(), normalizeHosts(), parseHostEntry(), refusedHeaders(), validateAuth() (+35 more)

### Community 31 - "contact_links"
Cohesion: 0.33
Nodes (5): blank_issues_enabled, contact_links, about, name, url

### Community 32 - "connectors.ts"
Cohesion: 0.29
Nodes (11): CredentialSubtype, SecretCategory, Connector, connectorCard(), CONNECTORS, Field, GROUPS, openConnectorModal() (+3 more)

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

- **Why does `writeAudit()` connect `auth.ts` to `Contributing to VaultF`, `server/routes.ts`, `proxy/service.ts`, `mail/service.ts`?**
  _High betweenness centrality (0.112) - this node is a cross-community bridge._
- **Should `auth.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.07538549400342662 - nodes in this community are weakly interconnected._
- **Why does `Ground rules` connect `Contributing to VaultF` to `auth.ts`?**
  _High betweenness centrality (0.105) - this node is a cross-community bridge._
- **Should `devDependencies` be split into smaller, more focused modules?**
  _Cohesion score 0.10526315789473684 - nodes in this community are weakly interconnected._
- **Why does `Contributing to VaultF` connect `Contributing to VaultF` to `Code of Conduct`?**
  _High betweenness centrality (0.104) - this node is a cross-community bridge._
- **Should `client.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.08879492600422834 - nodes in this community are weakly interconnected._
- **Should `server/routes.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.053194333066025126 - nodes in this community are weakly interconnected._