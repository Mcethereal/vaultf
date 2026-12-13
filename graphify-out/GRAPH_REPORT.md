# Graph Report - vaultf  (2026-12-13)

## Corpus Check
- 61 files · ~36,829 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 10 file(s) not represented in the graph (top: (none) 4, .bat 4, .example 1)

## Summary
- 618 nodes · 1564 edges · 26 communities (20 shown, 6 thin omitted)
- Extraction: 98% EXTRACTED · 2% INFERRED · 0% AMBIGUOUS · INFERRED: 30 edges (avg confidence: 0.88)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `1197cbe5`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- app.ts
- routes.ts
- package.json
- client.ts
- mail.test.ts
- steps
- mailboxes.ts
- compilerOptions
- docs.ts
- scripts
- constants.ts
- connect-claude.mjs
- compilerOptions
- errors.ts
- run.sh script
- service.ts
- VaultF
- dependencies
- devDependencies
- stdio.ts
- engines
- vite

## God Nodes (most connected - your core abstractions)
1. `getDb()` - 39 edges
2. `req()` - 29 edges
3. `toast()` - 27 edges
4. `escHtml()` - 24 edges
5. `ZohoProvider` - 20 edges
6. `buildMcpServer()` - 20 edges
7. `initVault()` - 18 edges
8. `writeAudit()` - 17 edges
9. `agentAuth()` - 17 edges
10. `compilerOptions` - 17 edges

## Surprising Connections (you probably didn't know these)
- `Ground rules` --references--> `writeAudit()`  [INFERRED]
  CONTRIBUTING.md → src/server/audit.ts
- `Codebase map (graphify)` --references--> `escHtml()`  [INFERRED]
  README.md → src/ui/app.ts
- `Codebase map (graphify)` --references--> `req()`  [INFERRED]
  README.md → src/ui/client.ts
- `Codebase map (graphify)` --references--> `toast()`  [INFERRED]
  README.md → src/ui/components/toast.ts
- `Codebase map (graphify)` --references--> `buildMcpServer()`  [INFERRED]
  README.md → src/mcp/server.ts

## Import Cycles
- None detected.

## Communities (26 total, 6 thin omitted)

### Community 0 - "app.ts"
Cohesion: 0.07
Nodes (56): CredentialSubtype, buildSidebar(), buildTopbar(), ensureToastContainer(), escHtml(), navigateTo(), Page, PAGES (+48 more)

### Community 1 - "routes.ts"
Cohesion: 0.07
Nodes (76): Codebase map (graphify), express, @modelcontextprotocol/sdk, vitest, isMailEnabled(), mountMcpHttp(), buildMcpServer(), BuildOptions (+68 more)

### Community 2 - "package.json"
Cohesion: 0.11
Nodes (18): description, license, name, type, version, better-sqlite3, commander, hash-wasm (+10 more)

### Community 3 - "client.ts"
Cohesion: 0.10
Nodes (33): AgentKey, AgentKeyCreated, approveDraft(), changePassphrase(), connectMailbox(), createAgent(), createProfile(), createSecret() (+25 more)

### Community 4 - "mail.test.ts"
Cohesion: 0.06
Nodes (36): assertAllowedUrl(), extractError(), idList(), MailHttpError, mailRequest(), quoteLongIntegers(), setMailFetch(), setMailTimeout() (+28 more)

### Community 5 - "steps"
Cohesion: 0.09
Nodes (24): GITHUB_TOKEN, jobs, secrets-scan, test, name, branches, branches, name (+16 more)

### Community 6 - "mailboxes.ts"
Cohesion: 0.08
Nodes (44): CATEGORY, ConnectInput, Mailbox, MailboxSettings, removeMailbox(), tokenCache, updateMailboxSettings(), MailboxConfig (+36 more)

### Community 7 - "compilerOptions"
Cohesion: 0.10
Nodes (19): compilerOptions, declaration, declarationMap, esModuleInterop, exactOptionalPropertyTypes, lib, module, moduleResolution (+11 more)

### Community 8 - "docs.ts"
Cohesion: 0.36
Nodes (19): callout(), code(), DocSection, h2(), h3(), p(), pre(), renderSection() (+11 more)

### Community 9 - "scripts"
Cohesion: 0.15
Nodes (13): scripts, build, build:server, build:ui, dev, init, lint, mcp:stdio (+5 more)

### Community 10 - "constants.ts"
Cohesion: 0.18
Nodes (8): APP_NAME, APP_VERSION, DEFAULT_IDLE_MINUTES, DEFAULT_PORT, LIMITS, LOCKOUT, PROFILE_NAME_RE, RATE

### Community 11 - "connect-claude.mjs"
Cohesion: 0.14
Nodes (13): askHidden(), BRIDGE, checkKey(), configDirs(), fail(), main(), ROOT, say() (+5 more)

### Community 12 - "compilerOptions"
Cohesion: 0.18
Nodes (10): ./tsconfig.json, compilerOptions, incremental, module, moduleResolution, outDir, target, tsBuildInfoFile (+2 more)

### Community 13 - "errors.ts"
Cohesion: 0.25
Nodes (4): AppError, ErrorCode, PublicError, STATUS

### Community 14 - "run.sh script"
Cohesion: 0.50
Nodes (3): kill_port(), run.sh script, setup.sh script

### Community 15 - "service.ts"
Cohesion: 0.08
Nodes (58): claimDraftForSend(), discardDraftRecord(), draftHash(), fromRow(), getDraftRecord(), listDraftRecords(), markDraftApproved(), releaseDraftClaim() (+50 more)

### Community 17 - "VaultF"
Cohesion: 0.07
Nodes (28): Contributing to VaultF, Ground rules, Project structure, Pull request checklist, Running in dev, Security issues, Setup, What to work on (+20 more)

### Community 18 - "dependencies"
Cohesion: 0.20
Nodes (10): dependencies, better-sqlite3, commander, dotenv, express, hash-wasm, jose, libsodium-wrappers-sumo (+2 more)

### Community 19 - "devDependencies"
Cohesion: 0.20
Nodes (10): devDependencies, tsx, @types/better-sqlite3, @types/express, @types/libsodium-wrappers-sumo, @types/node, @types/uuid, typescript (+2 more)

### Community 20 - "stdio.ts"
Cohesion: 0.27
Nodes (8): dotenv, resolveSessionToken(), forward(), Msg, queue, rl, withCredentials(), write()

## Knowledge Gaps
- **10 isolated node(s):** `commander`, `uuid`, `@types/better-sqlite3`, `@types/express`, `@types/libsodium-wrappers-sumo` (+5 more)
  These have ≤1 connection - possible missing edges or undocumented components. (Counts symbols only; 224 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **6 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `Codebase map (graphify)` connect `routes.ts` to `app.ts`, `VaultF`, `client.ts`?**
  _High betweenness centrality (0.087) - this node is a cross-community bridge._
- **What connects `commander`, `uuid`, `@types/better-sqlite3` to the rest of the system?**
  _10 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `app.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.07203219315895372 - nodes in this community are weakly interconnected._
- **Why does `VaultF` connect `VaultF` to `routes.ts`?**
  _High betweenness centrality (0.057) - this node is a cross-community bridge._
- **Should `routes.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.06593977154724819 - nodes in this community are weakly interconnected._
- **Why does `writeAudit()` connect `routes.ts` to `VaultF`, `service.ts`?**
  _High betweenness centrality (0.040) - this node is a cross-community bridge._
- **Should `package.json` be split into smaller, more focused modules?**
  _Cohesion score 0.10526315789473684 - nodes in this community are weakly interconnected._