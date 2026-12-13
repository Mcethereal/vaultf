# Graph Report - vaultf  (2026-12-13)

## Corpus Check
- 98 files · ~77,645 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 12 file(s) not represented in the graph (top: .bat 6, (none) 5, .example 1)

## Summary
- 994 nodes · 2691 edges · 50 communities (44 shown, 6 thin omitted)
- Extraction: 99% EXTRACTED · 1% INFERRED · 0% AMBIGUOUS · INFERRED: 37 edges (avg confidence: 0.84)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `ecdefee2`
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
- ZohoProvider
- contact_links
- providers.ts
- pull_request_template.md
- Contributing to VaultF
- Security policy
- [Unreleased]
- Code of Conduct
- Connecting an AI agent via MCP
- ref_node_url
- MCP tools
- secrets.ts
- mail/http.ts
- zoho.ts
- MailProvider
- gen-brands.mjs
- connectMailbox

## God Nodes (most connected - your core abstractions)
1. `getDb()` - 57 edges
2. `icon()` - 41 edges
3. `escHtml()` - 41 edges
4. `req()` - 41 edges
5. `toast()` - 36 edges
6. `buildMcpServer()` - 29 edges
7. `agentAuth()` - 26 edges
8. `writeAudit()` - 24 edges
9. `initVault()` - 22 edges
10. `credentialRequest()` - 22 edges

## Surprising Connections (you probably didn't know these)
- `Ground rules` --references--> `writeAudit()`  [INFERRED]
  CONTRIBUTING.md → src/server/audit.ts
- `tile()` --calls--> `getProvider()`  [EXTRACTED]
  scripts/readme-art.ts → src/shared/providers.ts
- `readTokenFile()` --calls--> `getSessionsDir()`  [EXTRACTED]
  tests/session-token.test.ts → src/server/paths.ts
- `approve()` --calls--> `setGrant()`  [EXTRACTED]
  tests/credential-request.test.ts → src/proxy/grants.ts
- `connect()` --calls--> `buildMcpServer()`  [EXTRACTED]
  tests/board.test.ts → src/mcp/server.ts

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

## Communities (50 total, 6 thin omitted)

### Community 0 - "app.ts"
Cohesion: 0.13
Nodes (22): buildSidebar(), buildTopbar(), ensureToastContainer(), navigateTo(), Page, PAGE_TITLE, PAGES, renderApp() (+14 more)

### Community 1 - "server/routes.ts"
Cohesion: 0.05
Nodes (94): express, @modelcontextprotocol/sdk, vitest, isBoardEnabled(), discardDraftRecord(), markDraftApproved(), mountMcpHttp(), buildMcpServer() (+86 more)

### Community 2 - "devDependencies"
Cohesion: 0.11
Nodes (18): devDependencies, tsx@^4.19.2, @types/better-sqlite3@^7.6.12, @types/express@^5.0.0, @types/libsodium-wrappers-sumo@^0.7.8, @types/node@^22.10.1, @types/uuid@^10.0.0, typescript@^5.7.2 (+10 more)

### Community 3 - "client.ts"
Cohesion: 0.08
Nodes (42): BoardItem, AGENT_OPAQUE_CATEGORIES, AgentKey, AgentKeyCreated, ALL_PROFILES, ApiError, ApiOk, ApiResult (+34 more)

### Community 4 - "store.ts"
Cohesion: 0.10
Nodes (55): Agent, auth(), box, fail(), json(), page(), registerBoardTools(), text() (+47 more)

### Community 5 - "ci.yml"
Cohesion: 0.06
Nodes (37): concurrency, cancel-in-progress, group, GITHUB_TOKEN, jobs, secrets-scan, test, windows-scripts (+29 more)

### Community 6 - "stdio.ts"
Cohesion: 0.23
Nodes (13): AUTO_INSTRUCTIONS, callWithToken(), firstText(), forward(), hideTokenArg(), HttpError, Msg, post() (+5 more)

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
Cohesion: 0.17
Nodes (19): CATEGORY, ConnectInput, getAccessToken(), getMailbox(), listMailboxes(), Mailbox, MailboxSettings, removeMailbox() (+11 more)

### Community 13 - "errors.ts"
Cohesion: 0.25
Nodes (4): AppError, ErrorCode, PublicError, STATUS

### Community 14 - "run.sh script"
Cohesion: 0.50
Nodes (3): kill_port(), run.sh script, setup.sh script

### Community 15 - "mail/service.ts"
Cohesion: 0.11
Nodes (48): claimDraftForSend(), draftHash(), getDraftRecord(), releaseDraftClaim(), Row, saveDraftRecord(), StoredDraft, getProvider() (+40 more)

### Community 17 - "VaultF"
Cohesion: 0.11
Nodes (19): Agents working together: the agent board, CLI, Codebase map (graphify), Configuration, Contributing, Credits, Data location, Dependencies (+11 more)

### Community 18 - "credentials.ts"
Cohesion: 0.13
Nodes (37): detectProvider(), getProvider(), CredentialSubtype, SecretCategory, SecretMeta, escHtml(), brandTile(), monogram() (+29 more)

### Community 19 - "toast"
Cohesion: 0.14
Nodes (19): createAgent(), decideApiGrant(), listAgents(), listApiGrants(), revokeAgent(), BOARD_TOOLS, MAIL_TOOLS, openNewAgentModal() (+11 more)

### Community 20 - "attributes"
Cohesion: 0.12
Nodes (15): description, label, options, placeholder, render, value, body, attributes (+7 more)

### Community 21 - "dependencies"
Cohesion: 0.13
Nodes (15): dependencies, better-sqlite3@^11.6.0, dotenv@^16.4.5, express@^4.21.1, hash-wasm@^4.13.0, jose@^5.9.6, libsodium-wrappers-sumo@^0.7.15, @modelcontextprotocol/sdk@^1.12.0 (+7 more)

### Community 22 - "cli/index.ts"
Cohesion: 0.12
Nodes (11): commander@^12.1.0, commander, BAD, BRIDGE, c, OK, PORT, program (+3 more)

### Community 23 - "body"
Cohesion: 0.15
Nodes (12): description, label, placeholder, body, attributes, id, type, validations (+4 more)

### Community 24 - "package.json"
Cohesion: 0.11
Nodes (17): author, bin, vaultf, bugs, url, description, engines, node (+9 more)

### Community 25 - "updates"
Cohesion: 0.18
Nodes (10): dependency-type, dev-dependencies, interval, updates, directory, groups, open-pull-requests-limit, package-ecosystem (+2 more)

### Community 26 - "icon"
Cohesion: 0.24
Nodes (10): connectMailbox(), errMsg(), openAddModal(), renderMail(), mailboxCard(), refresh(), SEND_MODE_LABEL, icon() (+2 more)

### Community 27 - "connect-agent.mjs"
Cohesion: 0.20
Nodes (14): addToClaudeCode(), antigravityFiles(), askHidden(), BRIDGE, checkKey(), claudeDesktopDirs(), claudeDesktopFiles(), CLIENTS (+6 more)

### Community 28 - "board.ts"
Cohesion: 0.14
Nodes (22): cancelBoardItem(), clearBoardFinished(), deleteBoardItem(), getBoard(), getBoardItem(), postBoard(), ago(), avatar() (+14 more)

### Community 29 - "proxy/service.ts"
Cohesion: 0.06
Nodes (64): deleteGrant(), findGrant(), getGrant(), listGrants(), markGrantUsed(), requestGrant(), Row, setGrant() (+56 more)

### Community 30 - "ZohoProvider"
Cohesion: 0.27
Nodes (4): idList(), DraftInput, toSummary(), ZohoProvider

### Community 31 - "contact_links"
Cohesion: 0.33
Nodes (5): blank_issues_enabled, contact_links, about, name, url

### Community 32 - "providers.ts"
Cohesion: 0.16
Nodes (9): root, tile(), BY_ID, DetectInput, hostOf(), ProviderInfo, PROVIDERS, words() (+1 more)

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

### Community 39 - "ref_node_url"
Cohesion: 0.22
Nodes (5): pkgPath, root, __dirname, __filename, REPO_ROOT

### Community 40 - "MCP tools"
Cohesion: 0.50
Nodes (4): Add a Zoho mailbox, Mail tools (opt-in, `MAIL_ENABLED=true`), MCP tools, Use a key without seeing it (`credential_request`)

### Community 44 - "secrets.ts"
Cohesion: 0.26
Nodes (14): createSecret(), decryptSecret(), deleteSecret(), encryptSecret(), getSecret(), isOpaqueCategory(), listOpaqueSecrets(), normalizeUrl() (+6 more)

### Community 45 - "mail/http.ts"
Cohesion: 0.19
Nodes (13): assertAllowedUrl(), extractError(), isMailEnabled(), MailHttpError, mailRequest(), quoteLongIntegers(), setMailFetch(), setMailTimeout() (+5 more)

### Community 46 - "zoho.ts"
Cohesion: 0.26
Nodes (9): FetchLike, ListOptions, MailboxSummary, MailFolder, MailLabel, MailMessage, MailMessageSummary, MailProviderId (+1 more)

### Community 48 - "gen-brands.mjs"
Cohesion: 0.29
Nodes (6): body, ids, out, providersSrc, root, SLUG

### Community 49 - "connectMailbox"
Cohesion: 0.48
Nodes (6): connectMailbox(), getRegion(), exchangeGrantCode(), form(), listZohoAccounts(), refreshAccessToken()

## Knowledge Gaps
- **6 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `writeAudit()` connect `server/routes.ts` to `Contributing to VaultF`, `store.ts`, `proxy/service.ts`, `mail/service.ts`?**
  _High betweenness centrality (0.107) - this node is a cross-community bridge._
- **Should `app.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.12535612535612536 - nodes in this community are weakly interconnected._
- **Why does `Ground rules` connect `Contributing to VaultF` to `server/routes.ts`?**
  _High betweenness centrality (0.097) - this node is a cross-community bridge._
- **Should `server/routes.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.05481256332320162 - nodes in this community are weakly interconnected._
- **Why does `Contributing to VaultF` connect `Contributing to VaultF` to `Code of Conduct`?**
  _High betweenness centrality (0.096) - this node is a cross-community bridge._
- **Should `devDependencies` be split into smaller, more focused modules?**
  _Cohesion score 0.10526315789473684 - nodes in this community are weakly interconnected._
- **Should `client.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.07678075855689177 - nodes in this community are weakly interconnected._