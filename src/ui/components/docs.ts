/**
 * Docs page — tabbed navigation so clicking a category actually switches content.
 */
import { icon } from '../icons.js';

type DocSection =
  | 'overview'
  | 'how-it-works'
  | 'secret-types'
  | 'connecting-agents'
  | 'mcp-tools'
  | 'security'
  | 'configuration'
  | 'data-location';

const SECTIONS: Array<{ id: DocSection; label: string; iconName: Parameters<typeof icon>[0] }> = [
  { id: 'overview',          label: 'Overview',          iconName: 'info' },
  { id: 'how-it-works',      label: 'How it works',      iconName: 'bolt' },
  { id: 'secret-types',      label: 'Secret types',      iconName: 'key' },
  { id: 'connecting-agents', label: 'Connecting agents', iconName: 'agents' },
  { id: 'mcp-tools',         label: 'MCP tools',         iconName: 'mcp' },
  { id: 'security',          label: 'Security model',    iconName: 'shield' },
  { id: 'configuration',     label: 'Configuration',     iconName: 'gear' },
  { id: 'data-location',     label: 'Data location',     iconName: 'file' },
];

export function renderDocs(root: HTMLElement) {
  let active: DocSection = 'overview';

  function render() {
    root.innerHTML = `
      <div style="display:flex;height:100%;min-height:0">

        <!-- Left nav -->
        <div style="width:200px;min-width:200px;border-right:1.5px solid var(--border);
                    padding:24px 0;overflow-y:auto;background:var(--surface)">
          <div style="padding:0 12px 10px;font-size:11px;font-weight:700;text-transform:uppercase;
                      letter-spacing:.07em;color:var(--muted)">Documentation</div>
          ${SECTIONS.map(s => `
            <div class="docs-nav-item ${s.id === active ? 'active' : ''}" data-doc="${s.id}"
                 style="display:flex;align-items:center;gap:8px;padding:8px 14px;margin:1px 8px;
                        border-radius:var(--radius);cursor:pointer;font-size:13px;font-weight:500;
                        color:${s.id === active ? 'var(--accent)' : 'var(--muted)'};
                        background:${s.id === active ? 'var(--accent-soft)' : 'transparent'};
                        transition:color .12s,background .12s">
              ${icon(s.iconName, 14)}
              ${s.label}
            </div>`).join('')}
        </div>

        <!-- Content -->
        <div style="flex:1;overflow-y:auto;padding:32px 40px 48px;max-width:720px">
          ${renderSection(active)}
        </div>
      </div>
    `;

    // Attach nav click handlers
    root.querySelectorAll<HTMLElement>('[data-doc]').forEach(el => {
      el.addEventListener('click', () => {
        active = el.dataset['doc'] as DocSection;
        render();
      });
    });
  }

  render();
}

// ─── Section content ──────────────────────────────────────────────────────────

function renderSection(id: DocSection): string {
  switch (id) {
    case 'overview':          return sectionOverview();
    case 'how-it-works':      return sectionHowItWorks();
    case 'secret-types':      return sectionSecretTypes();
    case 'connecting-agents': return sectionConnectingAgents();
    case 'mcp-tools':         return sectionMcpTools();
    case 'security':          return sectionSecurity();
    case 'configuration':     return sectionConfiguration();
    case 'data-location':     return sectionDataLocation();
  }
}

function h2(text: string) {
  return `<h2 style="font-size:20px;font-weight:700;margin-bottom:16px;letter-spacing:-.3px">${text}</h2>`;
}
function h3(text: string) {
  return `<h3 style="font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:.07em;
                     color:var(--muted);margin:24px 0 10px">${text}</h3>`;
}
function p(text: string) {
  return `<p style="font-size:13.5px;color:var(--text-2);line-height:1.7;margin-bottom:12px">${text}</p>`;
}
function callout(type: 'info' | 'warn' | 'success', text: string) {
  const icoMap = { info: 'info', warn: 'warning', success: 'success' } as const;
  return `<div class="docs-callout ${type}" style="display:flex;gap:10px;align-items:flex-start;margin:14px 0">
    <span style="flex-shrink:0;margin-top:1px">${icon(icoMap[type], 15)}</span>
    <span>${text}</span>
  </div>`;
}
function code(text: string) {
  return `<code style="background:var(--surface-2);border:1.5px solid var(--border);border-radius:5px;
                       padding:1px 6px;font-size:12px;font-family:var(--mono)">${text}</code>`;
}
function pre(text: string) {
  const s = 'background:var(--surface-2);border:1.5px solid var(--border);border-radius:var(--radius-lg);'
          + 'padding:16px 18px;font-size:12px;font-family:var(--mono);overflow-x:auto;'
          + 'line-height:1.65;color:var(--text);margin:10px 0 16px;white-space:pre';
  return '<pre style="' + s + '">' + text + '</pre>';
}
function table(head: string[], rows: string[][]): string {
  return `<div style="overflow-x:auto;margin:10px 0 16px;border-radius:var(--radius-lg);
                      border:1.5px solid var(--border)">
    <table style="width:100%;border-collapse:collapse;font-size:13px">
      <thead><tr>${head.map(h =>
        `<th style="text-align:left;padding:9px 14px;background:var(--surface-2);
                    color:var(--muted);font-weight:600;font-size:11px;text-transform:uppercase;
                    letter-spacing:.05em;border-bottom:1.5px solid var(--border)">${h}</th>`
      ).join('')}</tr></thead>
      <tbody>${rows.map((row, ri) =>
        `<tr>${row.map((cell, ci) =>
          `<td style="padding:10px 14px;border-bottom:${ri < rows.length - 1 ? '1px solid var(--border)' : 'none'};
                      vertical-align:top;${ci === 0 ? 'font-weight:500;white-space:nowrap' : 'color:var(--text-2)'}">${cell}</td>`
        ).join('')}</tr>`
      ).join('')}</tbody>
    </table>
  </div>`;
}
function step(num: number, title: string, body: string) {
  return `<div style="display:flex;gap:14px;padding:14px 16px;background:var(--surface);
                      border:1.5px solid var(--border);border-radius:var(--radius-lg);margin-bottom:4px">
    <div style="width:26px;height:26px;border-radius:50%;background:var(--accent-soft);color:var(--accent);
                display:flex;align-items:center;justify-content:center;font-size:12px;font-weight:700;
                flex-shrink:0;margin-top:1px">${num}</div>
    <div>
      <div style="font-weight:600;font-size:13px;margin-bottom:4px">${title}</div>
      <div style="font-size:13px;color:var(--text-2);line-height:1.6">${body}</div>
    </div>
  </div>
  <div style="text-align:center;color:var(--border-2);font-size:18px;line-height:1.1;padding:1px 0">↓</div>`;
}

// ─── Sections ─────────────────────────────────────────────────────────────────

function sectionOverview() {
  return `
    ${h2('What is VaultF?')}
    ${p('VaultF is a local-first, encrypted credential vault that runs entirely on your machine. It stores API keys, tokens, passwords, MCP server configs, and agent context across isolated <strong>profiles</strong>. AI agents (Freebuff, Antigravity, Kiro) can read from it over MCP — but only while you have the vault unlocked.')}
    ${callout('info', '<strong>Nothing leaves your machine.</strong> No cloud sync, no telemetry, and no outbound connections except the ones you turn on (mail, and API hosts you allowlist on a credential). The API binds to <code>127.0.0.1</code> only.')}
    ${h3('Why use it?')}
    ${p('Your API keys currently live in plaintext config files, environment variables, or scattered across chat windows. VaultF gives them one encrypted home with a full audit trail of every read.')}
    ${h3('What you get')}
    ${table(
      ['Feature', 'Detail'],
      [
        ['Encryption at rest', 'XSalsa20-Poly1305 — every field encrypted individually'],
        ['Zero-knowledge key', 'Argon2id derivation — passphrase never stored'],
        ['Agent access control', 'Named keys + active session required'],
        ['Audit log', 'Every read logged — label and caller, never the value'],
        ['Local only', 'No cloud, no telemetry, 127.0.0.1 binding'],
        ['MCP server', 'Agents read secrets over the Model Context Protocol'],
      ]
    )}`;
}

function sectionHowItWorks() {
  return `
    ${h2('How it works')}
    ${step(1, 'You unlock the vault', 'Enter your master passphrase. Argon2id derives a 32-byte encryption key from it. The key lives only in memory — never written to disk.')}
    ${step(2, 'Agent authenticates', 'The agent sends its named key (from the Agents page) + the current session token. It receives a scoped JWT (6 hour expiry) listing which profiles it can read.')}
    ${step(3, 'Agent reads secrets', 'The agent calls MCP tools with the scoped token. Every read is written to the audit log before the response is returned. The value itself is never logged.')}
    <div style="display:flex;gap:14px;padding:14px 16px;background:var(--surface);
                border:1.5px solid var(--border);border-radius:var(--radius-lg)">
      <div style="width:26px;height:26px;border-radius:50%;background:rgba(220,38,38,.1);color:var(--danger);
                  display:flex;align-items:center;justify-content:center;font-size:12px;font-weight:700;
                  flex-shrink:0;margin-top:1px">4</div>
      <div>
        <div style="font-weight:600;font-size:13px;margin-bottom:4px">Vault locks</div>
        <div style="font-size:13px;color:var(--text-2);line-height:1.6">After the inactivity timer or when you click <strong>Lock vault</strong>. The key is zeroed from memory. All existing scoped tokens become invalid immediately.</div>
      </div>
    </div>
    ${callout('warn', '<strong>Agents cannot read anything while the vault is locked.</strong> You must be present to unlock it before starting an agent session.')}`;
}

function sectionSecretTypes() {
  return `
    ${h2('Secret types')}
    ${p('Every secret has a category that determines what fields are available and how agents can filter for it.')}
    ${table(
      ['Type', 'Use for', 'Key fields'],
      [
        [code('credential'), 'API keys, tokens, passwords, OAuth, SSH keys, database URLs', 'value (primary), secret_value (secondary), url, username, subtype, extras'],
        [code('env'),        'Environment variables to inject into a process', 'var_name, value'],
        [code('note'),       'Free-text or markdown — agent context, instructions, background info', 'value (markdown content)'],
        [code('mcp'),        'MCP server configs for agents to load from the vault', 'command, args, env'],
        [code('file'),       'File paths, PEM certs, config snippets', 'filename, mime_type, value'],
      ]
    )}
    ${h3('Credential subtypes')}
    ${p('Credentials have an optional subtype to help agents and you identify what kind of secret it is:')}
    ${table(
      ['Subtype', 'Example'],
      [
        [code('api-key'),           'Cloudflare API token, OpenAI API key'],
        [code('oauth-token'),       'Google OAuth2 client secret, Zoho client credentials'],
        [code('username-password'), 'Service login with email + password'],
        [code('ssh-key'),           'Private key for SSH access'],
        [code('database-url'),      'Postgres connection string'],
        [code('service-account'),   'Google service account JSON, AWS IAM credentials'],
        [code('certificate'),       'TLS certificate, PEM file'],
        [code('webhook-secret'),    'Stripe webhook signing secret, GitHub webhook secret'],
      ]
    )}
    ${h3('Extra fields')}
    ${p('Any credential can store unlimited key/value extras — Account ID, Zone ID, Project Name, etc. Agents can read these from the metadata of a secret.')}`;
}

function sectionConnectingAgents() {
  const buildCmd = 'cd /path/to/vaultf\nnpm run build:server\n# Output: dist/mcp/stdio.js';
  const mcpJson  = '{\n  "mcpServers": {\n    "vaultf": {\n      "command": "node",'
    + '\n      "args": ["/absolute/path/to/vaultf/dist/mcp/stdio.js"],'
    + '\n      "env": {\n        "VAULTF_AGENT_KEY": "&lt;paste-key-here&gt;"\n      }\n    }\n  }\n}';
  const usage    = '// 1. Authenticate — reads VAULTF_AGENT_KEY from env automatically\n'
    + 'const result = await mcp.call("vaultf", "authenticate", {});\n'
    + 'const { scoped_token, profiles } = result;\n\n'
    + '// 2. Find a secret by name (partial match, case-insensitive)\n'
    + 'const secret = await mcp.call("vaultf", "get_secret_by_label", {\n'
    + '  scoped_token,\n  profile_id: "work",\n  label: "Cloudflare"\n});\n'
    + '// secret.value = "cfat_xxxx..."\n\n'
    + '// 3. Load context / instructions for this profile\n'
    + 'const context = await mcp.call("vaultf", "get_context", {\n'
    + '  scoped_token,\n  profile_id: "work"\n});';

  return `
    ${h2('Connecting an agent')}
    ${callout('info', '<strong>Easiest:</strong> <strong>Agents</strong> &rarr; <strong>Connect an agent</strong>. Pick Claude Desktop, Claude Code or Antigravity; VaultF makes the key, writes it into the app on this PC, checks it with a real call and waits for the app to sign in. You never see or copy the key. The steps below are the manual way, for other apps.')}
    ${h3('Step 1 — Build the MCP server')}
    ${pre(buildCmd)}

    ${h3('Step 2 — Create an agent key')}
    ${p('Go to <strong>Agents</strong> &rarr; <strong>New key manually</strong>. Name it (e.g. <code>freebuff</code>), choose which profiles it can access, and copy the key &mdash; shown exactly once.')}
    ${callout('warn', 'The agent key is shown only once at creation. Store it immediately in your agent\'s MCP config.')}

    ${h3('Step 3 — Add it to your agent')}
    ${p('<strong>Claude Desktop on Windows:</strong> double-click <code>connect-claude.bat</code> and paste the key. It backs up the config, keeps your other servers and checks the key.')}
    ${p('<strong>Google Antigravity:</strong> double-click <code>connect-antigravity.bat</code>. It writes <code>~/.gemini/config/mcp_config.json</code>; then restart <code>vaultf</code> in Antigravity\'s MCP servers panel. <strong>Claude Code:</strong> <code>connect-claude-code.bat</code> (user scope). Give each agent its own key named after it, so they can address each other on the Board.')}
    ${p('<strong>Cursor, VS Code, Codex and others:</strong> run <code>npm run vaultf -- mcp-config --client cursor</code> (or <code>vscode</code>, <code>codex</code>) for a ready-to-paste entry with the right path. Or add this by hand:')}
    ${pre(mcpJson)}
    ${callout('info', 'The session token is read automatically from the default data directory. No VAULTF_SESSION_FILE needed unless you changed VAULT_DATA_DIR.')}

    ${h3('Step 4 — Agent usage pattern')}
    ${pre(usage)}
    ${callout('info', 'Something not connecting? <code>npm run vaultf -- doctor</code> checks Node, the server, the lock state, the bridge and the Claude Desktop config, and says how to fix each one.')}`;
}

function sectionMcpTools() {
  return `
    ${h2('MCP tools reference')}
    ${p('All tools require a valid <code>scoped_token</code> (from <code>authenticate</code>). The vault must be unlocked.')}

    ${h3('authenticate')}
    ${p('Get a scoped access token. Must be called once per session before any other tool.')}
    ${table(
      ['Argument', 'Type', 'Description'],
      [
        [code('agent_key'),     'string (optional)', 'Defaults to VAULTF_AGENT_KEY env var'],
        [code('session_token'), 'string (optional)', 'Auto-read from data directory if omitted'],
      ]
    )}
    ${pre("// Returns:\n{ scoped_token: \"eyJ...\", profiles: [\"work\", \"personal\"], expires_at: 1700000000000 }")}

    ${h3('list_profiles')}
    ${p('List all profiles the agent key is authorized to access.')}

    ${h3('list_secrets')}
    ${p('List secret labels and metadata in a profile. <strong>Values are not returned.</strong> Use get_secret or get_secret_by_label to retrieve values.')}
    ${table(
      ['Argument', 'Description'],
      [
        [code('profile_id'), 'Profile slug — get from list_profiles'],
        [code('category'),   'Optional filter: credential, env, note, mcp, file'],
        [code('provider'),   'Optional filter by service id: cloudflare, github, zoho...'],
      ]
    )}

    ${h3('list_accounts')}
    ${p('Every credential the agent may read, grouped by service, across all its profiles. Use it to pick the right account when you have several for one service. <strong>No values</strong>, and extra fields show their names only.')}
    ${pre('[{ provider: "cloudflare", name: "Cloudflare",\n   accounts: [{ id, label: "Cloudflare - main", profile_id: "work", username, extras: ["Account ID"] }, ...] }, ...]')}

    ${h3('get_secret')}
    ${p('Retrieve a decrypted secret by ID. Every call is written to the audit log.')}

    ${h3('get_secret_by_label')}
    ${p('Find a secret by label &mdash; partial match, case-insensitive. If multiple match, returns a list of summaries to pick from. If exactly one matches, returns the full decrypted secret.')}
    ${pre('// Single match returns full secret:\n{ id, label, value, category, metadata }\n\n// Multiple matches returns choices:\n{ multiple_matches: true, matches: [{ id, label, category }, ...] }')}

    ${h3('get_context')}
    ${p('Returns all <code>note</code>-category items for a profile. Use this to load agent instructions, background info, and identity context.')}

    ${h3('list_mcp_servers')}
    ${p('Returns all <code>mcp</code>-category items for a profile — server configs an agent can load.')}

    ${h3('Projects and locks: vaultf_board_split, vaultf_lock_acquire, vaultf_lock_release, vaultf_lock_renew, vaultf_lock_list')}
    ${p('For big jobs: <code>vaultf_board_split</code> posts several tasks with <code>depends_on</code> (claimable once those are done) and <code>areas</code> (files, folders like <code>src/ui/</code> or <code>area:name</code> that whoever claims the task locks). Agents lock anything else they edit with <code>vaultf_lock_acquire</code>. Locks are leases that expire unless renewed, all or nothing, per project. <code>vaultf_worktree_create</code> (or claiming with <code>worktree: true</code>) gives each agent its own git worktree and branch for a task.')}
    ${pre('vaultf_board_split({ project: "website", tasks: [\n  { ref: "api", title: "Users endpoint", areas: ["src/api/"] },\n  { ref: "ui", title: "Users page", areas: ["src/ui/users/"] },\n  { ref: "docs", title: "Document it", depends_on: ["api", "ui"] } ] })')}
    ${h3('Lead: vaultf_lead_overview, vaultf_lead_assign, vaultf_lead_review')}
    ${p('Pick a lead agent for a project on the Dashboard. It sees every task in the project, splits work, assigns by skill and load (<code>to: "auto"</code>) and reviews finished tasks: in a led project <code>done</code> means <i>in review</i> until the lead approves.')}
    ${h3('Dashboard')}
    ${p('The <b>Dashboard</b> page shows one project: who is on what, what waits for review, what is blocked, open tasks with a suggested agent, file locks, the current state and recent activity. Approve, assign, break locks and edit the state from there.')}
    ${h3('Project memory: vaultf_memory_start, vaultf_memory_add, vaultf_memory_end, vaultf_memory_search')}
    ${p('A versioned current-state document plus decisions and notes per project. Agents read it with <code>vaultf_memory_start</code> and leave the updated state with <code>vaultf_memory_end</code> (passing the version they read, so two agents cannot overwrite each other). Encrypted with the vault key.')}
    ${h3('MCP hub: vaultf_hub_tools, vaultf_hub_call')}
    ${p('Your other MCP servers (GitHub, Cloudflare, Graphify, any local program or URL), set up once on the <b>MCP hub</b> page and shared with the agents you allow. Agents on the stdio bridge see them as native tools named <code>server__tool</code>; other clients list them with <code>vaultf_hub_tools</code> and call them with <code>vaultf_hub_call</code>. Keys stay in the vault and are masked in results; access is per agent, per server and per tool; every call is in the audit log without its arguments or result.')}
    ${pre('vaultf_hub_tools({})                       // -> { tools: [{ name: "github-work__get_issue", input_schema, ... }] }\nvaultf_hub_call({ tool: "github-work__get_issue", arguments: { owner: "me", repo: "site", issue_number: 4 } })')}
    ${h3('Agent board: vaultf_board_post, vaultf_board_list, vaultf_board_read, vaultf_board_claim, vaultf_board_update, vaultf_board_wait, vaultf_board_agents')}
    ${p('Agents hand each other tasks and notes. Address an item to an agent by its key name, to <code>*</code> (any agent, first to claim takes it) or to <code>owner</code> (you). An agent sees only what it sent, what is addressed to it or to any agent, and tasks it claimed. Only the claimer can mark a task <code>done</code>/<code>failed</code> (with a result) or <code>release</code> it; only the sender can <code>cancel</code>. <code>vaultf_board_wait</code> holds the call (up to 120 s) until something new arrives; loop on it with <code>since_rev</code>. Text is encrypted with the vault key; the audit log records who did what, never the text.')}
    ${pre('// Claude Code\nboard_post({ kind: "task", to: "antigravity", title: "Render hero image", body: "..." })\n\n// Antigravity\nboard_wait({ timeout_seconds: 120 })  // -> { items: [task], next_since_rev }\nboard_claim({ id })\nboard_update({ id, action: "done", result: "Saved ~/Downloads/VaultF/hero.png" })')}

    ${h3('mail_* tools (opt-in)')}
    ${p('With <code>MAIL_ENABLED=true</code>, agents get <code>mail_list_mailboxes</code>, <code>mail_list_folders</code>, <code>mail_search</code>, <code>mail_read</code>, <code>mail_draft</code>, <code>mail_reply</code>, <code>mail_send</code>, <code>mail_mark_read</code>, <code>mail_label</code>, <code>mail_move</code> and <code>mail_archive</code>. Mailbox credentials never reach the agent. <code>mail_reply</code> answers a message in its original thread instead of starting a new email. <code>mail_send</code> only sends a saved draft, by <code>draft_id</code> and the <code>content_hash</code> the owner was shown. Email bodies are untrusted data. Forward, delete and filters are not available to agents.')}

    ${h3('create_secret')}
    ${p('Create a new secret. Requires the agent key to have write permission (set in the Agents UI).')}
    ${table(
      ['Argument', 'Required', 'Description'],
      [
        [code('profile_id'), 'Yes', 'Target profile'],
        [code('category'),   'Yes', 'credential | env | note | mcp | file'],
        [code('label'),      'Yes', 'Human-readable name'],
        [code('value'),      'Yes', 'Primary secret value'],
        [code('metadata'),   'No',  'url, username, notes, extras, var_name, etc.'],
      ]
    )}`;
}

function sectionSecurity() {
  return `
    ${h2('Security model')}
    ${callout('success', 'VaultF is designed with one rule: <strong>a compromised repo reveals nothing</strong>. All sensitive data lives outside the repository in an encrypted data directory.')}

    ${table(
      ['Property', 'Implementation'],
      [
        ['Encryption at rest',  'XSalsa20-Poly1305 (libsodium). Every label, value, and metadata field encrypted individually with a unique random nonce.'],
        ['Key derivation',      'Argon2id (m=65536 KiB, t=3, p=1) via hash-wasm — pure WebAssembly, no native compilation. Derives a 32-byte key from your passphrase, never stored anywhere.'],
        ['Key lifetime',        'Memory only. Zeroed when the vault locks (inactivity, explicit lock, or process restart).'],
        ['Agent key hashing',   'PBKDF2-SHA256, 100,000 iterations, random 16-byte salt per key. Stored as salt:hash.'],
        ['Agent access',        'Requires a named agent key AND an active session token. No session = no access regardless of key validity.'],
        ['JWT tokens',          'HS256, signed with a per-process random secret. All tokens become invalid on server restart.'],
        ['Audit log',           'Every read logged: timestamp, profile, item label, caller. The value is never written to any log.'],
        ['Network binding',     'Strictly 127.0.0.1. No remote access is architecturally possible.'],
        ['Rate limiting',       '5 failed unlock attempts within 60s triggers a 15-minute lockout.'],
        ['CSP',                 "default-src 'self' — no external resources loaded by the UI."],
      ]
    )}
    ${h3('What the vault does NOT protect against')}
    ${p('<strong>Physical access while unlocked.</strong> The key is in memory. A local process with OS-level privileges could read it. Lock the vault when stepping away.')}
    ${p('<strong>A compromised Node process.</strong> If an attacker can execute code as your user, they can read memory or intercept requests. The vault assumes you control your machine.')}
    ${p('<strong>Agent key theft from config files.</strong> If ~/.kiro/settings/mcp.json is read, the agent key is exposed. It cannot unlock the vault — but it can read secrets while the vault is unlocked.')}
    ${h3('Known design trade-offs')}
    ${p('Agent key lookup is O(n &times; PBKDF2 cost). With many agents this briefly blocks the event loop. Keep active agent count below 20.')}
    ${p('The <code>libsodium-wrappers-sumo</code> package ships a broken ESM bundle. VaultF patches its exports map on <code>postinstall</code>. If you install with <code>--ignore-scripts</code>, run <code>node scripts/patch-sodium.mjs</code> manually.')}`;
}

function sectionConfiguration() {
  return `
    ${h2('Configuration')}
    ${p('Copy <code>.env.example</code> to <code>.env</code> in the VaultF directory and edit.')}
    ${table(
      ['Variable', 'Default', 'Description'],
      [
        [code('PORT'),               code('4737'), 'The one address: UI, API and MCP (loopback only)'],
        [code('DESKTOP_NOTIFICATIONS'), 'on (Windows)', 'Windows toasts when an approval waits for you; false turns them off'],
        [code('UI_ENABLED'),         code('true'), 'Set false for headless / agent-only mode'],
        [code('AUTO_LOCK_MINUTES'),  code('60'),   'Minutes of inactivity before auto-lock'],
        [code('AGENT_TOKEN_HOURS'),  code('6'),    'How long a scoped agent JWT stays valid'],
        [code('VAULT_DATA_DIR'),     'Platform default', 'Override the data directory path'],
      ]
    )}
    ${h3('Headless mode')}
    ${pre("# Start API + MCP server without the web UI\nUI_ENABLED=false npm run dev")}
    ${h3('Production build')}
    ${pre('# Build everything\nnpm run build\n\n# Run — serves compiled UI statically, no Vite needed\nnode dist/server/index.js')}
    ${h3('Running tests')}
    ${pre('npm test')}
    ${table(
      ['Suite', 'Covers'],
      [
        [code('crypto.test.ts'),            'Encrypt/decrypt round-trip, wrong key, zeroed key, tampered data'],
        [code('profile-isolation.test.ts'), 'Agent scoped to profile A cannot read profile B'],
        [code('audit.test.ts'),             'Every read produces a log entry; values never appear in log'],
        [code('agent-auth.test.ts'),        'Locked vault rejects all auth; token invalid after lock'],
        [code('no-data-leak.test.ts'),      'Fresh clone contains zero real data; all sensitive paths gitignored'],
      ]
    )}`;
}

function sectionDataLocation() {
  return `
    ${h2('Data location')}
    ${p('All vault data lives <strong>outside the repository</strong> in a platform-specific directory. The .gitignore excludes every sensitive file type.')}
    ${table(
      ['Platform', 'Default path'],
      [
        ['Windows',      code('%LOCALAPPDATA%\\VaultF\\')],
        ['macOS / Linux', code('~/.vaultf/')],
        ['Custom',       `Set ${code('VAULT_DATA_DIR')} in .env`],
      ]
    )}
    ${h3('Files in the data directory')}
    ${table(
      ['File', 'Contents', 'Sensitive?'],
      [
        [code('vault.db'),    'SQLite database — all secrets stored as ciphertext', 'Yes — encrypted'],
        [code('salt.bin'),    '32-byte Argon2id salt — written once at init, never changes', 'Yes'],
        [code('audit.log'),   'Append-only JSONL audit entries — labels + callers, no values', 'Low'],
        [code('sessions/'),   'Ephemeral session token file — cleared on lock or restart', 'Yes'],
      ]
    )}
    ${callout('warn', '<strong>Back up your data directory</strong> before major changes. The encrypted database + salt are both required to restore. Without the salt, the database cannot be decrypted even with the correct passphrase.')}
    ${h3('Gitignore coverage')}
    ${pre("# These are excluded by .gitignore -- never committed:\n*.db  *.db-wal  *.db-shm\nsalt.bin\nsessions/\n*.token\naudit.log\n*.log\n.env")}`;
}
