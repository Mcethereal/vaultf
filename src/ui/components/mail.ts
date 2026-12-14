/**
 * Mail page: connect mailboxes (credentials are pasted here, locally, and
 * never shown again), set the send policy, and approve pending drafts.
 */

import * as api from '../client.js';
import { toast } from './toast.js';
import { escHtml } from '../app.js';
import { icon } from '../icons.js';

const SEND_MODE_LABEL: Record<api.SendMode, string> = {
  confirm: 'Agent asks you, then sends',
  ui_approval: 'You approve here first',
  disabled: 'Drafts only, no sending',
};

export async function renderMail(root: HTMLElement, profileId: string) {
  root.innerHTML = `<div class="page">
    <div class="page-header">
      <div>
        <div class="page-title">Mail</div>
        <div class="page-subtitle">Mailboxes agents can triage and draft in. Agents never see the credentials.</div>
      </div>
      <button class="btn-primary" id="btn-add-mailbox" style="display:inline-flex;align-items:center;gap:6px">
        ${icon('plus', 14)} Add mailbox
      </button>
    </div>
    <div id="mail-banner"></div>
    <div id="mailbox-list"></div>
  </div>`;

  if (!profileId) {
    root.querySelector('#mailbox-list')!.innerHTML = `<p class="text-muted">Create a profile first.</p>`;
    return;
  }

  let status: Awaited<ReturnType<typeof api.mailStatus>> = { enabled: false, regions: ['com'], scopes: '' };
  try { status = await api.mailStatus(); } catch { /* keep default */ }

  if (!status.enabled) {
    root.querySelector('#mail-banner')!.innerHTML = `
      <div class="card" style="border-color:var(--warn);margin-bottom:16px;font-size:13px">
        ${icon('warning', 14)} The mail module is off. Add <code>MAIL_ENABLED=true</code> to <code>.env</code> and restart VaultF.
        It is opt-in because it is the only part of VaultF that talks to the internet (Zoho hosts only).
      </div>`;
  }

  const listEl = root.querySelector<HTMLElement>('#mailbox-list')!;

  async function refresh() {
    let boxes: api.MailboxSummary[] = [];
    try { boxes = await api.listMailboxes(profileId); } catch (e) { toast(errMsg(e), 'error'); }
    if (!boxes.length) {
      listEl.innerHTML = `
        <div class="empty-state">
          <div class="empty-icon">${icon('mail', 36)}</div>
          <div class="empty-title">No mailboxes in this profile</div>
          <div class="empty-desc">Add a Zoho Mail mailbox with its own Self Client. One mailbox, one client.</div>
        </div>`;
      return;
    }
    listEl.innerHTML = boxes.map(mailboxCard).join('');
    for (const b of boxes) wireMailbox(b);
  }

  function mailboxCard(b: api.MailboxSummary): string {
    return `
      <div class="card" style="margin-bottom:14px" data-box="${escHtml(b.id)}">
        <div style="display:flex;align-items:center;gap:10px;margin-bottom:12px">
          ${icon('mail', 18)}
          <div style="flex:1">
            <div style="font-weight:600">${escHtml(b.label)}</div>
            <div style="font-size:12px;color:var(--muted)">${escHtml(b.email)} · Zoho (${escHtml(b.region)})</div>
          </div>
          <span data-test-result style="font-size:12px;max-width:320px"></span>
          <button class="btn-ghost btn-sm" data-act="test">Test</button>
          <button class="btn-danger btn-sm" data-act="remove">Remove</button>
        </div>
        <div class="form-row-2">
          <div>
            <label>Sending</label>
            <select data-field="send_mode">
              ${(Object.keys(SEND_MODE_LABEL) as api.SendMode[]).map(m =>
                `<option value="${m}" ${m === b.send_mode ? 'selected' : ''}>${SEND_MODE_LABEL[m]}</option>`).join('')}
            </select>
          </div>
          <div>
            <label>Max sends per hour</label>
            <input type="number" min="0" max="500" data-field="sends_per_hour" value="${b.sends_per_hour}" />
          </div>
        </div>
        <div class="form-row">
          <label>Recipient allowlist (optional)</label>
          <input data-field="recipient_allowlist" placeholder="Empty = anyone. e.g. @yourcompany.example, partner@example.org"
                 value="${escHtml(b.recipient_allowlist.join(', '))}" />
        </div>
        <button class="btn-ghost btn-sm" data-act="save">Save settings</button>
        <div data-drafts style="margin-top:14px"></div>
      </div>`;
  }

  function wireMailbox(b: api.MailboxSummary) {
    const card = listEl.querySelector<HTMLElement>(`[data-box="${CSS.escape(b.id)}"]`)!;
    const field = (n: string) => card.querySelector<HTMLInputElement | HTMLSelectElement>(`[data-field="${n}"]`)!;

    const testBtn = card.querySelector<HTMLButtonElement>('[data-act="test"]')!;
    const testOut = card.querySelector<HTMLElement>('[data-test-result]')!;
    testBtn.addEventListener('click', async () => {
      testBtn.disabled = true;
      testBtn.textContent = 'Testing…';
      testOut.style.color = 'var(--muted)';
      testOut.textContent = 'Contacting Zoho…';
      try {
        const r = await api.testMailbox(b.id);
        const msg = `Connected. ${r.folders} folders found.`;
        testOut.style.color = 'var(--success, #16a34a)';
        testOut.textContent = `✓ ${msg}`;
        toast(msg, 'success');
      } catch (e) {
        const msg = errMsg(e);
        testOut.style.color = 'var(--danger)';
        testOut.textContent = `✗ ${msg}`;
        toast(msg, 'error', 6000);
      } finally {
        testBtn.disabled = false;
        testBtn.textContent = 'Test';
      }
    });

    card.querySelector('[data-act="remove"]')?.addEventListener('click', async () => {
      if (!confirm(`Remove ${b.email} from VaultF? Its stored token is deleted. Revoke the Self Client in Zoho too.`)) return;
      try { await api.removeMailbox(b.id); toast('Mailbox removed', 'success'); await refresh(); }
      catch (e) { toast(errMsg(e), 'error'); }
    });

    card.querySelector('[data-act="save"]')?.addEventListener('click', async () => {
      try {
        await api.updateMailbox(b.id, {
          send_mode: field('send_mode').value as api.SendMode,
          sends_per_hour: Number(field('sends_per_hour').value),
          recipient_allowlist: field('recipient_allowlist').value.split(',').map(s => s.trim()).filter(Boolean),
        });
        toast('Saved', 'success');
      } catch (e) { toast(errMsg(e), 'error'); }
    });

    void renderDrafts(b, card.querySelector<HTMLElement>('[data-drafts]')!);
  }

  async function renderDrafts(b: api.MailboxSummary, el: HTMLElement) {
    let drafts: api.PendingDraft[] = [];
    try { drafts = await api.listPendingDrafts(b.id); } catch { return; }
    if (!drafts.length) return;
    el.innerHTML = `
      <div class="nav-label" style="margin-bottom:8px">Pending drafts (${drafts.length})</div>
      ${drafts.map(d => `
        <div style="border:1.5px solid var(--border);border-radius:var(--radius-lg);padding:12px;margin-bottom:8px" data-draft="${escHtml(d.id)}">
          <div style="font-size:12px;color:var(--muted);margin-bottom:6px">
            by ${escHtml(d.created_by)} · ${new Date(d.created_at).toLocaleString()} ${d.approved_at ? '· <b>approved</b>' : ''}
          </div>
          ${d.reply ? `<div style="font-size:12.5px;margin-bottom:6px;padding:6px 8px;border-left:3px solid var(--accent, var(--border));background:var(--surface-2);border-radius:6px"><b>Reply in thread</b> to ${escHtml(d.reply.original_from)}: “${escHtml(d.reply.original_subject)}”</div>` : ''}
          <div style="font-size:13px"><b>To:</b> ${escHtml(d.to.join(', '))}</div>
          ${d.cc.length ? `<div style="font-size:13px"><b>Cc:</b> ${escHtml(d.cc.join(', '))}</div>` : ''}
          ${d.bcc.length ? `<div style="font-size:13px"><b>Bcc:</b> ${escHtml(d.bcc.join(', '))}</div>` : ''}
          <div style="font-size:13px;margin-bottom:6px"><b>Subject:</b> ${escHtml(d.subject)}</div>
          <pre style="white-space:pre-wrap;font-size:12.5px;background:var(--surface-2);padding:10px;border-radius:8px;max-height:240px;overflow:auto"></pre>
          <div style="display:flex;gap:8px;margin-top:8px">
            ${d.approved_at ? '' : `<button class="btn-primary btn-sm" data-approve>Approve for sending</button>`}
            <button class="btn-ghost btn-sm" data-discard>Discard</button>
          </div>
        </div>`).join('')}`;
    for (const d of drafts) {
      const row = el.querySelector<HTMLElement>(`[data-draft="${CSS.escape(d.id)}"]`)!;
      // Body is set as text, never as HTML: drafts may quote untrusted email
      row.querySelector('pre')!.textContent = d.body;
      row.querySelector('[data-approve]')?.addEventListener('click', async () => {
        try { await api.approveDraft(d.id); toast('Approved. The agent can now send it.', 'success'); await renderDrafts(b, el); }
        catch (e) { toast(errMsg(e), 'error'); }
      });
      row.querySelector('[data-discard]')?.addEventListener('click', async () => {
        try { await api.discardDraft(d.id); el.innerHTML = ''; await renderDrafts(b, el); }
        catch (e) { toast(errMsg(e), 'error'); }
      });
    }
  }

  root.querySelector('#btn-add-mailbox')?.addEventListener('click', () => openAddModal(profileId, status, refresh));
  await refresh();
}

function openAddModal(profileId: string, status: { regions: string[]; scopes: string }, onDone: () => Promise<void>) {
  const overlay = document.createElement('div');
  overlay.className = 'modal-overlay';
  overlay.innerHTML = `
    <div class="modal" style="max-width:540px">
      <div class="modal-title" style="display:flex;align-items:center;gap:8px">${icon('mail', 18)} Add Zoho mailbox</div>
      <ol style="font-size:12.5px;color:var(--muted);padding-left:18px;margin-bottom:16px;line-height:1.6">
        <li>Sign in as this mailbox and open
          <a href="https://api-console.zoho.com/" target="_blank" rel="noopener noreferrer" style="color:var(--accent)">api-console.zoho.com</a>
          (use your region's console if not .com).</li>
        <li>Add a <b>Self Client</b>, then copy its Client ID and Client Secret.</li>
        <li>In <b>Generate Code</b>, paste the scopes below, pick 10 minutes, and copy the code.</li>
      </ol>
      <div class="form-row">
        <label>Scopes</label>
        <input readonly id="mb-scopes" style="font-family:var(--mono);font-size:11.5px" />
      </div>
      <div class="form-row-2">
        <div><label>Mailbox email</label><input id="mb-email" placeholder="intake@yourdomain.org" autocomplete="off" /></div>
        <div><label>Region</label><select id="mb-region">${status.regions.map(r => `<option value="${escHtml(r)}">zoho.${escHtml(r)}</option>`).join('')}</select></div>
      </div>
      <div class="form-row"><label>Label (optional)</label><input id="mb-label" placeholder="Support inbox" /></div>
      <div class="form-row"><label>Client ID</label><input id="mb-client-id" autocomplete="off" /></div>
      <div class="form-row"><label>Client Secret</label><input id="mb-client-secret" type="password" autocomplete="off" /></div>
      <div class="form-row">
        <label>Grant code</label>
        <input id="mb-code" type="password" autocomplete="off" placeholder="1000.xxxx… (expires in minutes)" />
        <div style="font-size:11px;color:var(--muted);margin-top:3px">
          Or paste an existing refresh token instead:
          <a href="#" id="mb-toggle-refresh" style="color:var(--accent)">use refresh token</a>
        </div>
      </div>
      <div class="form-row" id="mb-refresh-row" style="display:none">
        <label>Refresh token</label><input id="mb-refresh" type="password" autocomplete="off" />
      </div>
      <div style="font-size:11.5px;color:var(--muted)">
        VaultF exchanges the code, checks the connection, and stores the token encrypted.
        You won't see it again, and agents never can.
      </div>
      <div class="modal-actions">
        <button class="btn-ghost" id="mb-cancel">Cancel</button>
        <button class="btn-primary" id="mb-save">Connect and test</button>
      </div>
    </div>`;
  document.body.appendChild(overlay);
  const $ = <T extends HTMLElement>(id: string) => overlay.querySelector<T>(`#${id}`)!;
  $<HTMLInputElement>('mb-scopes').value = status.scopes;

  const close = () => overlay.remove();
  $('mb-cancel').addEventListener('click', close);
  overlay.addEventListener('click', (e) => { if (e.target === overlay) close(); });
  $('mb-toggle-refresh').addEventListener('click', (e) => {
    e.preventDefault();
    $('mb-refresh-row').style.display = '';
  });

  $('mb-save').addEventListener('click', async () => {
    const btn = $<HTMLButtonElement>('mb-save');
    const val = (id: string) => $<HTMLInputElement>(id).value.trim();
    if (!val('mb-email') || !val('mb-client-id') || !val('mb-client-secret') || (!val('mb-code') && !val('mb-refresh'))) {
      toast('Email, client ID, client secret and a grant code (or refresh token) are required', 'error');
      return;
    }
    btn.disabled = true;
    btn.textContent = 'Connecting…';
    try {
      const box = await api.connectMailbox(profileId, {
        email: val('mb-email'),
        region: $<HTMLSelectElement>('mb-region').value,
        client_id: val('mb-client-id'),
        client_secret: val('mb-client-secret'),
        ...(val('mb-label') ? { label: val('mb-label') } : {}),
        ...(val('mb-refresh') ? { refresh_token: val('mb-refresh') } : { grant_code: val('mb-code') }),
      });
      toast(`Connected ${box.email}`, 'success');
      close();
      await onDone();
    } catch (e) {
      toast(errMsg(e), 'error', 8000);
      btn.disabled = false;
      btn.textContent = 'Connect and test';
    }
  });
}

function errMsg(e: unknown): string {
  return e instanceof Error ? e.message : 'Request failed';
}
