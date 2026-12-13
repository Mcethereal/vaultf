# Graph Report - vaultf  (2026-12-12)

## Corpus Check
- 76 files · ~55,458 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 9 file(s) not represented in the graph (top: (none) 5, .bat 3, .example 1)

## Summary
- 762 nodes · 1892 edges · 34 communities (32 shown, 2 thin omitted)
- Extraction: 99% EXTRACTED · 1% INFERRED · 0% AMBIGUOUS · INFERRED: 26 edges (avg confidence: 0.84)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `ed3a0b0d`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- app.ts
- routes.ts
- devDependencies
- client.ts
- shared/types.ts
- ci.yml
- stdio.ts
- compilerOptions
- docs.ts
- scripts
- constants.ts
- ref_node_url
- zoho.ts
- errors.ts
- run.sh script
- service.ts
- VaultF
- escHtml
- toast
- attributes
- dependencies
- cli/index.ts
- body
- package.json
- updates
- renderMail
- connect-claude.mjs
- gen-brands.mjs
- renderAudit
- providers.ts
- contact_links
- readme-art.ts
- pull_request_template.md

## God Nodes (most connected - your core abstractions)
1. `getDb()` - 38 edges
2. `icon()` - 29 edges
3. `escHtml()` - 29 edges
4. `req()` - 28 edges
5. `toast()` - 26 edges
6. `buildMcpServer()` - 22 edges
7. `ZohoProvider` - 20 edges
8. `VaultF` - 19 edges
9. `agentAuth()` - 18 edges
10. `initVault()` - 18 edges

## Surprising Connections (you probably didn't know these)
- `Ground rules` --references--> `writeAudit()`  [INFERRED]
  CONTRIBUTING.md → src/server/audit.ts
- `tile()` --calls--> `getProvider()`  [EXTRACTED]
  scripts/readme-art.ts → src/shared/providers.ts
- `mcpAs()` --calls--> `buildMcpServer()`  [EXTRACTED]
  tests/mail.test.ts → src/mcp/server.ts
- `call()` --calls--> `buildMcpServer()`  [EXTRACTED]
  tests/providers.test.ts → src/mcp/server.ts
- `mcpAs()` --calls--> `agentAuth()`  [EXTRACTED]
  tests/mail.test.ts → src/server/auth.ts

## Import Cycles
- 2-file cycle: `src/ui/app.ts -> src/ui/components/agents.ts -> src/ui/app.ts`
- 2-file cycle: `src/ui/app.ts -> src/ui/components/audit.ts -> src/ui/app.ts`
- 2-file cycle: `src/ui/app.ts -> src/ui/components/connectors.ts -> src/ui/app.ts`
- 2-file cycle: `src/ui/app.ts -> src/ui/components/credentials.ts -> src/ui/app.ts`
- 2-file cycle: `src/ui/app.ts -> src/ui/components/mail.ts -> src/ui/app.ts`
- 3-file cycle: `src/ui/app.ts -> src/ui/components/credentials.ts -> src/ui/brand.ts -> src/ui/app.ts`
- 3-file cycle: `src/ui/app.ts -> src/ui/components/connectors.ts -> src/ui/brand.ts -> src/ui/app.ts`

## Communities (34 total, 2 thin omitted)

### Community 0 - "app.ts"
Cohesion: 0.14
Nodes (22): buildSidebar(), buildTopbar(), ensureToastContainer(), navigateTo(), Page, PAGE_TITLE, PAGES, renderApp() (+14 more)

### Community 1 - "routes.ts"
Cohesion: 0.06
Nodes (99): express, @modelcontextprotocol/sdk, vitest, discardDraftRecord(), markDraftApproved(), isMailEnabled(), mountMcpHttp(), buildMcpServer() (+91 more)

### Community 2 - "devDependencies"
Cohesion: 0.12
Nodes (16): devDependencies, @types/better-sqlite3@^7.6.12, @types/express@^5.0.0, @types/libsodium-wrappers-sumo@^0.7.8, @types/node@^22.10.1, @types/uuid@^10.0.0, typescript@^5.7.2, vite@^6.0.3 (+8 more)

### Community 3 - "client.ts"
Cohesion: 0.13
Nodes (28): approveDraft(), connectMailbox(), createAgent(), createProfile(), createSecret(), deleteProfile(), deleteSecret(), discardDraft() (+20 more)

### Community 4 - "shared/types.ts"
Cohesion: 0.11
Nodes (22): AGENT_OPAQUE_CATEGORIES, ALL_PROFILES, ApiError, ApiOk, ApiResult, AuditEntry, CredentialSubtype, McpServerConfig (+14 more)

### Community 5 - "ci.yml"
Cohesion: 0.06
Nodes (37): concurrency, cancel-in-progress, group, GITHUB_TOKEN, jobs, secrets-scan, test, windows-scripts (+29 more)

### Community 6 - "stdio.ts"
Cohesion: 0.24
Nodes (9): dotenv@^16.4.5, dotenv, resolveSessionToken(), forward(), Msg, queue, rl, withCredentials() (+1 more)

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

### Community 11 - "ref_node_url"
Cohesion: 0.22
Nodes (5): pkgPath, root, __dirname, __filename, REPO_ROOT

### Community 12 - "zoho.ts"
Cohesion: 0.07
Nodes (32): assertAllowedUrl(), extractError(), idList(), MailHttpError, mailRequest(), quoteLongIntegers(), setMailFetch(), setMailTimeout() (+24 more)

### Community 13 - "errors.ts"
Cohesion: 0.25
Nodes (4): AppError, ErrorCode, PublicError, STATUS

### Community 14 - "run.sh script"
Cohesion: 0.50
Nodes (3): kill_port(), run.sh script, setup.sh script

### Community 15 - "service.ts"
Cohesion: 0.06
Nodes (73): claimDraftForSend(), draftHash(), fromRow(), getDraftRecord(), listDraftRecords(), releaseDraftClaim(), Row, saveDraftRecord() (+65 more)

### Community 17 - "VaultF"
Cohesion: 0.04
Nodes (44): [0.1.0], Added, Changed, Changelog, [Unreleased], Adding a provider (logo, grouping, connector), Contributing to VaultF, Docs and graphics (+36 more)

### Community 18 - "escHtml"
Cohesion: 0.22
Nodes (20): getProvider(), escHtml(), brandTile(), monogram(), BRAND_PATHS, connectorCard(), openConnectorModal(), save() (+12 more)

### Community 19 - "toast"
Cohesion: 0.20
Nodes (16): AgentKey, AgentKeyCreated, MAIL_TOOLS, openNewAgentModal(), close(), create(), renderAgents(), refresh() (+8 more)

### Community 20 - "attributes"
Cohesion: 0.12
Nodes (15): description, label, options, placeholder, render, value, body, attributes (+7 more)

### Community 21 - "dependencies"
Cohesion: 0.13
Nodes (15): dependencies, better-sqlite3@^11.6.0, commander@^12.1.0, express@^4.21.1, hash-wasm@^4.13.0, jose@^5.9.6, libsodium-wrappers-sumo@^0.7.15, @modelcontextprotocol/sdk@^1.12.0 (+7 more)

### Community 22 - "cli/index.ts"
Cohesion: 0.14
Nodes (9): BAD, BRIDGE, c, OK, PORT, program, ROOT, Status (+1 more)

### Community 23 - "body"
Cohesion: 0.15
Nodes (12): description, label, placeholder, body, attributes, id, type, validations (+4 more)

### Community 24 - "package.json"
Cohesion: 0.17
Nodes (11): bin, vaultf, description, tsx@^4.19.2, engines, node, license, name (+3 more)

### Community 25 - "updates"
Cohesion: 0.18
Nodes (10): dependency-type, dev-dependencies, interval, updates, directory, groups, open-pull-requests-limit, package-ecosystem (+2 more)

### Community 26 - "renderMail"
Cohesion: 0.33
Nodes (8): errMsg(), openAddModal(), renderMail(), mailboxCard(), refresh(), renderDrafts(), wireMailbox(), SEND_MODE_LABEL

### Community 27 - "connect-claude.mjs"
Cohesion: 0.33
Nodes (8): askHidden(), BRIDGE, checkKey(), configDirs(), fail(), main(), ROOT, say()

### Community 28 - "gen-brands.mjs"
Cohesion: 0.29
Nodes (6): body, ids, out, providersSrc, root, SLUG

### Community 29 - "renderAudit"
Cohesion: 0.33
Nodes (6): WriteAuditInput, AuditAction, getAudit(), ACTION_COLORS, renderAudit(), load()

### Community 30 - "providers.ts"
Cohesion: 0.38
Nodes (6): BY_ID, DetectInput, detectProvider(), hostOf(), ProviderInfo, words()

### Community 31 - "contact_links"
Cohesion: 0.33
Nodes (5): blank_issues_enabled, contact_links, about, name, url

### Community 32 - "readme-art.ts"
Cohesion: 0.33
Nodes (3): root, tile(), PROVIDERS

## Knowledge Gaps
- **2 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `writeAudit()` connect `routes.ts` to `VaultF`, `service.ts`?**
  _High betweenness centrality (0.106) - this node is a cross-community bridge._
- **Should `app.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.14039408866995073 - nodes in this community are weakly interconnected._
- **Why does `Ground rules` connect `VaultF` to `routes.ts`?**
  _High betweenness centrality (0.101) - this node is a cross-community bridge._
- **Should `routes.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.055066552168312584 - nodes in this community are weakly interconnected._
- **Should `devDependencies` be split into smaller, more focused modules?**
  _Cohesion score 0.11764705882352941 - nodes in this community are weakly interconnected._
- **Should `client.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.12643678160919541 - nodes in this community are weakly interconnected._
- **Should `shared/types.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.11 - nodes in this community are weakly interconnected._