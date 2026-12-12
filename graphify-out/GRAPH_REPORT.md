# Graph Report - Vault_F  (2026-12-12)

## Corpus Check
- Corpus is ~24,063 words - fits in a single context window. You may not need a graph.

## Summary
- 382 nodes · 873 edges · 17 communities (16 shown, 1 thin omitted)
- Extraction: 99% EXTRACTED · 1% INFERRED · 0% AMBIGUOUS · INFERRED: 12 edges (avg confidence: 0.85)
- Token cost: 0 input · 0 output

## Community Hubs (Navigation)
- UI Core & Shared Types
- Auth, Audit & Agent Keys
- Package Config & Dependencies
- API Response Types & Shared Interfaces
- Express Server & Middleware
- CI Pipeline & GitHub Actions
- Crypto & Key Derivation
- Session Management
- MCP Server & Tools
- Database Schema & Migrations
- Profile & Secret CRUD
- UI Credentials & Connectors
- UI Agents & Settings
- UI Audit Log & Docs
- API Routes
- Test Suites

## God Nodes (most connected - your core abstractions)
1. `getDb()` - 29 edges
2. `toast()` - 20 edges
3. `req()` - 18 edges
4. `escHtml()` - 17 edges
5. `compilerOptions` - 17 edges
6. `initVault()` - 15 edges
7. `buildMcpServer()` - 14 edges
8. `scripts` - 13 edges
9. `writeAudit()` - 13 edges
10. `agentAuth()` - 13 edges

## Surprising Connections (you probably didn't know these)
- `buildMcpServer()` --calls--> `writeAudit()`  [EXTRACTED]
  src/mcp/server.ts → src/server/audit.ts
- `buildMcpServer()` --calls--> `agentAuth()`  [EXTRACTED]
  src/mcp/server.ts → src/server/auth.ts
- `buildMcpServer()` --calls--> `verifyAgentToken()`  [EXTRACTED]
  src/mcp/server.ts → src/server/auth.ts
- `buildMcpServer()` --calls--> `isLocked()`  [EXTRACTED]
  src/mcp/server.ts → src/server/session.ts
- `agentAuth()` --calls--> `isLocked()`  [EXTRACTED]
  src/server/auth.ts → src/server/session.ts

## Import Cycles
- None detected.

## Communities (17 total, 1 thin omitted)

### Community 0 - "UI Core & Shared Types"
Cohesion: 0.07
Nodes (50): CredentialSubtype, SecretCategory, SecretMeta, SecretSummary, buildSidebar(), buildTopbar(), ensureToastContainer(), escHtml() (+42 more)

### Community 1 - "Auth, Audit & Agent Keys"
Cohesion: 0.13
Nodes (38): vitest, getAuditLog(), writeAudit(), agentAuth(), changePassphrase(), createAgentKey(), getAgentTokenHours(), getAutoLockMinutes() (+30 more)

### Community 2 - "Package Config & Dependencies"
Cohesion: 0.06
Nodes (45): dependencies, better-sqlite3@^11.6.0, commander@^12.1.0, dotenv@^16.4.5, express@^4.21.1, hash-wasm@^4.13.0, jose@^5.9.6, libsodium-wrappers-sumo@^0.7.15 (+37 more)

### Community 3 - "API Response Types & Shared Interfaces"
Cohesion: 0.10
Nodes (31): WriteAuditInput, AgentKey, AgentKeyCreated, ApiError, ApiOk, ApiResult, AuditAction, AuditEntry (+23 more)

### Community 4 - "Express Server & Middleware"
Cohesion: 0.10
Nodes (25): express, AgentClaims, verifyUiToken(), app, __dirname, INIT_ONLY, PORT, clearUnlockFailures() (+17 more)

### Community 5 - "CI Pipeline & GitHub Actions"
Cohesion: 0.09
Nodes (24): GITHUB_TOKEN, jobs, secrets-scan, test, name, branches, branches, name (+16 more)

### Community 6 - "Crypto & Key Derivation"
Cohesion: 0.20
Nodes (17): buildMcpServer(), json(), locked(), resolveSessionToken(), unauthorized(), listProfiles(), createSecret(), decryptSecret() (+9 more)

### Community 7 - "Session Management"
Cohesion: 0.10
Nodes (19): compilerOptions, declaration, declarationMap, esModuleInterop, exactOptionalPropertyTypes, lib, module, moduleResolution (+11 more)

### Community 8 - "MCP Server & Tools"
Cohesion: 0.35
Nodes (17): callout(), code(), DocSection, h2(), h3(), p(), pre(), renderSection() (+9 more)

### Community 9 - "Database Schema & Migrations"
Cohesion: 0.15
Nodes (13): scripts, build, build:server, build:ui, dev, init, lint, mcp:stdio (+5 more)

### Community 10 - "Profile & Secret CRUD"
Cohesion: 0.18
Nodes (8): APP_NAME, APP_VERSION, DEFAULT_IDLE_MINUTES, DEFAULT_PORT, LIMITS, LOCKOUT, PROFILE_NAME_RE, RATE

### Community 11 - "UI Credentials & Connectors"
Cohesion: 0.22
Nodes (5): pkgPath, root, __dirname, __filename, REPO_ROOT

### Community 12 - "UI Agents & Settings"
Cohesion: 0.22
Nodes (8): ./tsconfig.json, compilerOptions, module, moduleResolution, outDir, target, exclude, extends

### Community 13 - "UI Audit Log & Docs"
Cohesion: 0.25
Nodes (4): AppError, ErrorCode, PublicError, STATUS

### Community 14 - "API Routes"
Cohesion: 0.50
Nodes (3): kill_port(), run.sh script, setup.sh script

### Community 15 - "Test Suites"
Cohesion: 0.60
Nodes (4): PATTERNS, redactError(), redactText(), safeJson()

## Knowledge Gaps
- **1 isolated node(s):** `./tsconfig.json`
  These have ≤1 connection - possible missing edges. (Counts symbols only; 127 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **1 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `express` connect `Express Server & Middleware` to `Package Config & Dependencies`?**
  _High betweenness centrality (0.061) - this node is a cross-community bridge._
- **What connects `./tsconfig.json` to the rest of the system?**
  _1 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `UI Core & Shared Types` be split into smaller, more focused modules?**
  _Cohesion score 0.07242063492063493 - nodes in this community are weakly interconnected._
- **Why does `scripts` connect `Database Schema & Migrations` to `Package Config & Dependencies`?**
  _High betweenness centrality (0.050) - this node is a cross-community bridge._
- **Should `Auth, Audit & Agent Keys` be split into smaller, more focused modules?**
  _Cohesion score 0.13137665967854648 - nodes in this community are weakly interconnected._
- **Why does `jose` connect `Package Config & Dependencies` to `Auth, Audit & Agent Keys`?**
  _High betweenness centrality (0.047) - this node is a cross-community bridge._
- **Should `Package Config & Dependencies` be split into smaller, more focused modules?**
  _Cohesion score 0.05673758865248227 - nodes in this community are weakly interconnected._