import * as api from '../client.js';
import { toast } from './toast.js';
import { icon } from '../icons.js';

export function renderSettings(root: HTMLElement, onLock: () => void) {
  const snippet = {
    mcpServers: {
      vaultf: {
        command: 'node',
        args: ['C:\\path\\to\\vaultf\\dist\\mcp\\stdio.js'],
        env: {
          VAULTF_AGENT_KEY: '<your-agent-key-from-agents-page>',
        },
      },
    },
  };

  root.innerHTML = `<div class="page" style="max-width:580px">
    <div class="page-header">
      <div>
        <div class="page-title">Settings</div>
        <div class="page-subtitle">Vault configuration and security options.</div>
      </div>
    </div>

    <!-- Change passphrase -->
    <div class="card" style="margin-bottom:16px">
      <div style="font-weight:600;font-size:14px;margin-bottom:14px;display:flex;align-items:center;gap:8px">
        ${icon('lock', 15)} Change Passphrase
      </div>
      <div class="form-row">
        <label>Current Passphrase</label>
        <input type="password" id="s-current" autocomplete="current-password" placeholder="Current passphrase" />
      </div>
      <div class="form-row">
        <label>New Passphrase</label>
        <input type="password" id="s-new" autocomplete="new-password" placeholder="New passphrase (min 8 chars)" />
      </div>
      <div class="form-row" style="margin-bottom:0">
        <label>Confirm New Passphrase</label>
        <input type="password" id="s-confirm" autocomplete="new-password" placeholder="Confirm new passphrase" />
      </div>
      <div style="margin-top:14px">
        <button class="btn-primary" id="btn-change-pass">Update passphrase</button>
      </div>
      <div style="font-size:11.5px;color:var(--muted);margin-top:10px">
        Changing the passphrase re-encrypts all secrets with the new key. The vault stays unlocked.
      </div>
    </div>

    <!-- Session -->
    <div class="card" style="margin-bottom:16px">
      <div style="font-weight:600;font-size:14px;margin-bottom:10px;display:flex;align-items:center;gap:8px">
        ${icon('unlock', 15)} Session
      </div>
      <p style="font-size:13px;color:var(--muted);margin-bottom:12px">
        Auto-lock is controlled by <code>AUTO_LOCK_MINUTES</code> in <code>.env</code> (default: 60 min).
      </p>
      <button class="btn-ghost" id="btn-lock-now" style="display:inline-flex;align-items:center;gap:7px">
        ${icon('lock', 14)} Lock vault now
      </button>
    </div>

    <!-- MCP snippet -->
    <div class="card" style="margin-bottom:16px">
      <div style="font-weight:600;font-size:14px;margin-bottom:6px;display:flex;align-items:center;gap:8px">
        ${icon('mcp', 15)} Agent MCP Snippet
      </div>
      <p style="font-size:13px;color:var(--muted);margin-bottom:10px">
        Add to your agent's <code>mcp.json</code>. Replace the agent key with one from the Agents page.
      </p>
      <pre id="mcp-snippet" style="background:var(--surface-2);border:1.5px solid var(--border);
        border-radius:var(--radius-lg);padding:14px;font-size:12px;font-family:var(--mono);
        overflow-x:auto;line-height:1.6;color:var(--text);white-space:pre"></pre>
      <button class="btn-ghost btn-sm" id="btn-copy-snippet" style="margin-top:10px;display:inline-flex;align-items:center;gap:6px">
        ${icon('copy', 13)} Copy snippet
      </button>
    </div>

    <!-- Danger zone -->
    <div class="card" style="border-color:var(--danger)">
      <div style="font-weight:600;font-size:14px;margin-bottom:8px;color:var(--danger);display:flex;align-items:center;gap:8px">
        ${icon('warning', 15)} Danger Zone
      </div>
      <p style="font-size:13px;color:var(--muted);margin-bottom:12px">
        Wipe removes all profiles, credentials, and agent keys permanently.
        This cannot be undone.
      </p>
      <button class="btn-danger" id="btn-wipe">Wipe vault</button>
    </div>
  </div>`;

  root.querySelector<HTMLElement>('#mcp-snippet')!.textContent = JSON.stringify(snippet, null, 2);

  root.querySelector('#btn-copy-snippet')?.addEventListener('click', async () => {
    await navigator.clipboard.writeText(JSON.stringify(snippet, null, 2));
    toast('Copied', 'success');
  });

  root.querySelector('#btn-lock-now')?.addEventListener('click', async () => {
    await api.lock();
    onLock();
  });

  root.querySelector('#btn-change-pass')?.addEventListener('click', async () => {
    const current = root.querySelector<HTMLInputElement>('#s-current')?.value ?? '';
    const next    = root.querySelector<HTMLInputElement>('#s-new')?.value ?? '';
    const confirm = root.querySelector<HTMLInputElement>('#s-confirm')?.value ?? '';
    if (!current || !next) { toast('All fields required', 'error'); return; }
    if (next.length < 8)   { toast('New passphrase must be at least 8 characters', 'error'); return; }
    if (next !== confirm)  { toast('Passphrases do not match', 'error'); return; }
    const btn = root.querySelector<HTMLButtonElement>('#btn-change-pass')!;
    btn.disabled = true;
    btn.textContent = 'Re-encrypting...';
    try {
      await api.changePassphrase(current, next);
      toast('Passphrase changed — vault re-encrypted', 'success');
      (root.querySelector<HTMLInputElement>('#s-current'))!.value = '';
      (root.querySelector<HTMLInputElement>('#s-new'))!.value = '';
      (root.querySelector<HTMLInputElement>('#s-confirm'))!.value = '';
    } catch (e: unknown) {
      toast(e instanceof Error ? e.message : 'Failed', 'error');
    } finally {
      btn.disabled = false;
      btn.textContent = 'Update passphrase';
    }
  });

  root.querySelector('#btn-wipe')?.addEventListener('click', async () => {
    const confirmed = prompt('This permanently deletes every profile, secret, mailbox and agent key.\nType WIPE to continue:');
    if (confirmed !== 'WIPE') return;
    const pass = prompt('Enter your master passphrase to confirm:');
    if (!pass) return;
    try {
      await api.wipe(pass);
      toast('Vault wiped', 'success');
      setTimeout(onLock, 600);
    } catch (e: unknown) {
      toast(e instanceof Error ? e.message : 'Wipe failed', 'error');
    }
  });
}
