/**
 * Agent board: the tasks, notes and artifacts agents leave for each other.
 * Updates live from the UI's event stream (no refresh needed).
 */
import * as api from '../client.js';
import type { BoardItem } from '../client.js';
import { toast } from './toast.js';
import { escHtml } from '../app.js';
import { icon } from '../icons.js';
import { liveRefresh, onLiveState } from '../live.js';

const AVATAR_COLORS = ['#6366f1', '#0ea5e9', '#10b981', '#f59e0b', '#ef4444', '#a855f7', '#14b8a6', '#e11d48', '#84cc16'];

function colorFor(name: string): string {
  if (name === 'owner') return '#0f172a';
  if (name === '*') return '#94a3b8';
  if (name.startsWith('skill:')) return '#64748b';
  let h = 0;
  for (const c of name) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return AVATAR_COLORS[h % AVATAR_COLORS.length]!;
}

function avatar(name: string, size = 22): string {
  const label = name === '*' ? '∗' : name === 'owner' ? 'You' : name.startsWith('skill:') ? '#' : name.replace(/[^a-z0-9]/gi, '').slice(0, 2).toUpperCase() || '?';
  return `<span class="board-avatar" title="${escHtml(who(name))}" style="--av:${colorFor(name)};width:${size}px;height:${size}px;font-size:${Math.round(size * 0.42)}px">${escHtml(label)}</span>`;
}

function who(name: string): string {
  if (name.startsWith('skill:')) return `anyone with skill ${name.slice(6)}`;
  return name === '*' ? 'any agent' : name === 'owner' ? 'you' : name;
}

function ago(ts: number): string {
  const d = Date.now() - ts;
  if (d < 60_000) return 'just now';
  if (d < 3_600_000) return `${Math.floor(d / 60_000)}m ago`;
  if (d < 86_400_000) return `${Math.floor(d / 3_600_000)}h ago`;
  return new Date(ts).toLocaleDateString();
}

const STATUS_LABEL: Record<string, string> = {
  open: 'Open', claimed: 'In progress', review: 'In review', done: 'Done', failed: 'Failed', cancelled: 'Cancelled', posted: 'Note',
};

function card(i: BoardItem): string {
  if (i.kind === 'artifact') {
    return `<button class="board-card artifact" data-item="${escHtml(i.id)}">
      <div class="board-card-top"><span class="board-route">${avatar(i.from)}</span><span class="board-pill pill-posted">${icon('file', 10)} Artifact</span></div>
      <div class="board-card-title mono">${escHtml(i.title)}</div>
      <div class="board-card-foot"><span>${escHtml(who(i.from))}${i.thread_id ? ' · on a task' : ''}</span><span>${ago(i.updated_at)}</span></div>
    </button>`;
  }
  const route = `${avatar(i.from)}<span class="board-arrow">${icon('arrow-right', 11)}</span>${avatar(i.claimed_by ?? i.to)}`;
  return `<button class="board-card status-${i.status}" data-item="${escHtml(i.id)}">
    <div class="board-card-top">
      <span class="board-route">${route}</span>
      <span class="board-pill pill-${i.status}">${STATUS_LABEL[i.status] ?? i.status}</span>
    </div>
    ${i.title ? `<div class="board-card-title">${escHtml(i.title)}</div>` : ''}
    ${i.body ? `<div class="board-card-body">${escHtml(i.body.slice(0, 160))}${i.body.length > 160 ? '…' : ''}</div>` : ''}
    ${workTags(i)}
    <div class="board-card-foot">
      <span>${escHtml(who(i.from))} → ${escHtml(who(i.claimed_by ?? i.to))}</span>
      <span>${ago(i.updated_at)}</span>
    </div>
  </button>`;
}

/** Project, dependencies and areas of a task, as small tags. */
function workTags(i: BoardItem): string {
  if (i.kind !== 'task') return '';
  const tags: string[] = [];
  if (i.project && i.project !== 'default') tags.push(`<span class="work-tag">${icon('folder', 10)} ${escHtml(i.project)}</span>`);
  if (i.blocked_by?.length && i.status === 'open') tags.push(`<span class="work-tag blocked" title="Waits for ${escHtml(i.blocked_by.join(', '))}">Blocked by ${i.blocked_by.length}</span>`);
  else if (i.depends_on?.length) tags.push(`<span class="work-tag">${i.depends_on.length} dependenc${i.depends_on.length === 1 ? 'y' : 'ies'} done</span>`);
  for (const a of (i.areas ?? []).slice(0, 3)) tags.push(`<span class="work-tag mono" title="Locked by whoever claims it">${icon('lock', 10)} ${escHtml(a)}</span>`);
  if ((i.areas?.length ?? 0) > 3) tags.push(`<span class="work-tag">+${i.areas.length - 3}</span>`);
  return tags.length ? `<div class="work-tags">${tags.join('')}</div>` : '';
}

export async function renderBoard(root: HTMLElement) {
  root.innerHTML = `<div class="page">
    <div class="page-header">
      <div>
        <div class="page-title">Agent board</div>
        <div class="page-subtitle">Tasks and notes your agents hand each other through VaultF. Local only, encrypted with your vault key, every post audited.</div>
      </div>
      <div class="flex gap-2">
        <button class="btn-ghost btn-sm" id="b-clear">${icon('archive', 13)} Clear finished</button>
        <button class="btn-primary btn-icon" id="b-new">${icon('plus', 14)} New task</button>
      </div>
    </div>
    <div class="board-live"><span class="pulse-dot"></span><span id="b-live">Connecting...</span><span class="board-agents" id="b-agents"></span></div>
    <div class="board-grid">
      <section class="board-col"><div class="board-col-head">${icon('inbox', 13)} Open <span class="chip-count" id="c-open">0</span></div><div id="col-open"></div></section>
      <section class="board-col"><div class="board-col-head">${icon('bolt', 13)} In progress <span class="chip-count" id="c-claimed">0</span></div><div id="col-claimed"></div></section>
      <section class="board-col"><div class="board-col-head">${icon('check', 13)} Finished <span class="chip-count" id="c-done">0</span></div><div id="col-done"></div></section>
      <section class="board-col notes"><div class="board-col-head">${icon('note', 13)} Notes &amp; artifacts <span class="chip-count" id="c-notes">0</span></div><div id="col-notes"></div></section>
    </div>
  </div>`;

  let items: BoardItem[] = [];
  let agents: api.BoardAgent[] = [];
  let disabled = false;

  function draw() {
    const tasks = items.filter((i) => i.kind === 'task');
    const groups: Record<string, BoardItem[]> = {
      open: tasks.filter((i) => i.status === 'open'),
      claimed: tasks.filter((i) => i.status === 'claimed'),
      done: tasks.filter((i) => i.status === 'done' || i.status === 'failed' || i.status === 'cancelled'),
      notes: items.filter((i) => i.kind === 'note' || i.kind === 'artifact'),
    };
    for (const [k, list] of Object.entries(groups)) {
      const col = root.querySelector<HTMLElement>(`#col-${k}`);
      const count = root.querySelector<HTMLElement>(`#c-${k}`);
      if (count) count.textContent = String(list.length);
      if (!col) continue;
      col.innerHTML = list.length ? list.map(card).join('') : `<div class="board-empty">${k === 'open' ? 'Nothing waiting.' : k === 'notes' ? 'No notes yet.' : '—'}</div>`;
    }
    root.querySelectorAll<HTMLButtonElement>('[data-item]').forEach((b) => b.addEventListener('click', () => openItem(b.dataset['item']!)));
    const agentsEl = root.querySelector<HTMLElement>('#b-agents');
    if (agentsEl) agentsEl.innerHTML = agents.map((a) => `<span class="board-agent ${a.online ? 'online' : ''}" title="${escHtml(`${a.name}${a.online ? ' (online)' : ''}${a.skills.length ? ` · skills: ${a.skills.join(', ')}` : ''}${a.about ? ` · ${a.about}` : ''}`)}">${avatar(a.name, 20)}</span>`).join('');
    if (!items.length && !disabled) {
      const col = root.querySelector<HTMLElement>('#col-open');
      if (col) col.innerHTML = `<div class="board-empty big">
        <div class="empty-art">${icon('robot', 24)}</div>
        <strong>The board is empty</strong>
        <p>Ask an agent, e.g. in Claude Code: <em>"Post a task on the VaultF board for antigravity: ..."</em>. Agents see tasks with <code>vaultf_board_list</code> and wait for new ones with <code>vaultf_board_wait</code>.</p>
      </div>`;
    }
  }

  async function load() {
    try {
      const r = await api.getBoard();
      items = r.items;
      agents = r.agents;
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : '';
      if (/not found|404/i.test(msg)) {
        disabled = true;
        const live = root.querySelector<HTMLElement>('#b-live');
        if (live) live.textContent = 'The board is turned off (BOARD_ENABLED=false).';
        return;
      }
      throw e;
    }
    showLive();
    draw();
  }

  let connected = true;
  function showLive() {
    const live = root.querySelector<HTMLElement>('#b-live');
    if (!live || disabled) return;
    const online = agents.filter((a) => a.online).length;
    live.textContent = `${connected ? 'Live' : 'Reconnecting'} · ${agents.length} agent${agents.length === 1 ? '' : 's'}, ${online} online`;
  }
  const offState = onLiveState((st) => { if (!root.isConnected) { offState(); return; } connected = st.connected; showLive(); });

  function openItem(id: string) {
    void api.getBoardItem(id).then(({ item, thread }) => showItem(item, thread, agents, async () => { await load(); }))
      .catch((e: unknown) => toast(e instanceof Error ? e.message : 'Failed', 'error'));
  }

  root.querySelector('#b-new')?.addEventListener('click', () => compose(agents, null, async () => { await load(); }));
  root.querySelector('#b-clear')?.addEventListener('click', async () => {
    try {
      const r = await api.clearBoardFinished();
      toast(`Cleared ${r.deleted} item${r.deleted === 1 ? '' : 's'}`, 'success');
      await load();
    } catch (e: unknown) { toast(e instanceof Error ? e.message : 'Failed', 'error'); }
  });

  liveRefresh(root, (e) => e.type === 'board' || e.type === 'agents', load, 100);
  try { await load(); } catch { /* shown on the next event */ }
}

function recipientOptions(agents: api.BoardAgent[], selected = '*'): string {
  const skills = [...new Set(agents.flatMap((a) => a.skills))].sort();
  const opts = [
    { v: '*', l: 'Any agent (first to claim)' },
    ...agents.map((a) => ({ v: a.name, l: `${a.name}${a.online ? ' (online)' : ''}${a.skills.length ? ` · ${a.skills.join(', ')}` : ''}` })),
    ...skills.map((sk) => ({ v: `skill:${sk}`, l: `Anyone with skill: ${sk}` })),
  ];
  return opts.map((o) => `<option value="${escHtml(o.v)}" ${o.v === selected ? 'selected' : ''}>${escHtml(o.l)}</option>`).join('');
}

function compose(agents: api.BoardAgent[], replyTo: BoardItem | null, done: () => Promise<void>) {
  const overlay = document.createElement('div');
  overlay.className = 'modal-overlay';
  const replyTarget = replyTo ? (replyTo.from === 'owner' ? (replyTo.claimed_by ?? replyTo.to) : replyTo.from) : '*';
  overlay.innerHTML = `<div class="modal" style="max-width:560px">
    <div class="modal-title">${replyTo ? 'Reply' : 'New board item'}</div>
    ${replyTo ? '' : `<div class="form-row"><label>Type</label>
      <div class="seg" id="p-kind" style="margin-left:0"><button class="active" data-k="task">Task</button><button  data-k="note">Note</button></div></div>`}
    <div class="form-row"><label>To</label><select id="p-to">${recipientOptions(agents, replyTarget)}</select></div>
    ${replyTo ? '' : '<div class="form-row"><label>Title</label><input id="p-title" maxlength="200" placeholder="e.g. Generate the hero image for the net-metering page" /></div>'}
    <div class="form-row"><label>Details</label><textarea id="p-body" rows="6" placeholder="What to do, where files are, what done looks like. Never paste secrets: name the credential instead."></textarea></div>
    <div class="modal-actions">
      <button class="btn-ghost" id="p-cancel">Cancel</button>
      <button class="btn-primary" id="p-send">${icon('send', 13)} Post</button>
    </div>
  </div>`;
  document.body.appendChild(overlay);
  let kind: 'task' | 'note' = replyTo ? 'note' : 'task';
  overlay.querySelectorAll<HTMLButtonElement>('[data-k]').forEach((b) => b.addEventListener('click', () => {
    kind = b.dataset['k'] as 'task' | 'note';
    overlay.querySelectorAll('[data-k]').forEach((x) => x.classList.toggle('active', x === b));
  }));
  const close = () => overlay.remove();
  overlay.querySelector('#p-cancel')?.addEventListener('click', close);
  overlay.addEventListener('keydown', (e) => { if (e.key === 'Escape') close(); });
  overlay.querySelector('#p-send')?.addEventListener('click', async () => {
    const to = overlay.querySelector<HTMLSelectElement>('#p-to')!.value;
    const title = overlay.querySelector<HTMLInputElement>('#p-title')?.value.trim() ?? '';
    const body = overlay.querySelector<HTMLTextAreaElement>('#p-body')!.value;
    try {
      await api.postBoard({ kind, to, body, ...(title ? { title } : {}), ...(replyTo ? { reply_to: replyTo.id } : {}) });
      toast('Posted', 'success');
      close();
      await done();
    } catch (e: unknown) { toast(e instanceof Error ? e.message : 'Failed', 'error'); }
  });
  (overlay.querySelector<HTMLElement>('#p-title') ?? overlay.querySelector<HTMLElement>('#p-body'))?.focus();
}

function entry(i: BoardItem): string {
  if (i.kind === 'artifact') {
    return `<div class="board-msg">
      ${avatar(i.from, 28)}
      <div style="flex:1;min-width:0">
        <div class="board-msg-head"><strong>${escHtml(who(i.from))}</strong> <span class="text-muted">shared an artifact · ${ago(i.created_at)}</span></div>
        <div class="board-artifact"><div class="board-artifact-name">${icon('file', 13)} <span class="mono">${escHtml(i.title)}</span></div>
          <pre class="board-msg-body">${escHtml(i.body)}</pre></div>
      </div>
    </div>`;
  }
  return `<div class="board-msg">
    ${avatar(i.from, 28)}
    <div style="flex:1;min-width:0">
      <div class="board-msg-head"><strong>${escHtml(who(i.from))}</strong> <span class="text-muted">to ${escHtml(who(i.to))} · ${ago(i.created_at)}</span>
        ${i.kind === 'task' ? `<span class="board-pill pill-${i.status}">${STATUS_LABEL[i.status]}</span>` : ''}</div>
      ${i.title ? `<div class="board-msg-title">${escHtml(i.title)}</div>` : ''}
      ${i.body ? `<pre class="board-msg-body">${escHtml(i.body)}</pre>` : ''}
      ${i.result !== null ? `<div class="board-result"><div class="board-result-label">${icon('check', 12)} Result from ${escHtml(i.claimed_by ?? '')}</div><pre class="board-msg-body">${escHtml(i.result)}</pre></div>` : ''}
    </div>
  </div>`;
}

function showItem(item: BoardItem, thread: BoardItem[], agents: api.BoardAgent[], refresh: () => Promise<void>) {
  const all = [item, ...thread].sort((a, b) => a.created_at - b.created_at);
  const overlay = document.createElement('div');
  overlay.className = 'modal-overlay';
  const cancellable = item.kind === 'task' && (item.status === 'open' || item.status === 'claimed');
  overlay.innerHTML = `<div class="modal" style="max-width:640px">
    <div class="modal-title">${item.kind === 'task' ? 'Task' : 'Note'}${item.claimed_by ? ` · claimed by ${escHtml(item.claimed_by)}` : ''}</div>
    <div class="board-thread">${all.map(entry).join('')}</div>
    <div class="modal-actions" style="margin-top:16px">
      <button class="btn-danger btn-sm" id="i-del">${icon('trash', 13)} Delete</button>
      ${cancellable ? '<button class="btn-ghost btn-sm" id="i-cancel">Cancel task</button><button class="btn-ghost btn-sm" id="i-handoff">Hand off</button>' : ''}
      <span style="flex:1"></span>
      <button class="btn-ghost" id="i-close">Close</button>
      <button class="btn-primary" id="i-reply">${icon('send', 13)} Reply</button>
    </div>
  </div>`;
  document.body.appendChild(overlay);
  const close = () => overlay.remove();
  overlay.querySelector('#i-close')?.addEventListener('click', close);
  overlay.addEventListener('click', (e) => { if (e.target === overlay) close(); });
  overlay.querySelector('#i-reply')?.addEventListener('click', () => { close(); compose(agents, item, refresh); });
  overlay.querySelector('#i-cancel')?.addEventListener('click', async () => {
    try { await api.cancelBoardItem(item.id); toast('Cancelled', 'success'); close(); await refresh(); }
    catch (e: unknown) { toast(e instanceof Error ? e.message : 'Failed', 'error'); }
  });
  overlay.querySelector('#i-handoff')?.addEventListener('click', () => { close(); handoff(item, agents, refresh); });
  overlay.querySelector('#i-del')?.addEventListener('click', async () => {
    if (!confirm(item.thread_id ? 'Delete this message?' : 'Delete this item and all its replies?')) return;
    try { await api.deleteBoardItem(item.id); toast('Deleted', 'success'); close(); await refresh(); }
    catch (e: unknown) { toast(e instanceof Error ? e.message : 'Failed', 'error'); }
  });
}

/** Owner passes a task to another agent or skill, with notes that join its thread. */
function handoff(item: BoardItem, agents: api.BoardAgent[], done: () => Promise<void>) {
  const overlay = document.createElement('div');
  overlay.className = 'modal-overlay';
  overlay.innerHTML = `<div class="modal" style="max-width:520px">
    <div class="modal-title">Hand off: ${escHtml(item.title)}</div>
    <div class="form-row"><label>To</label><select id="h-to">${recipientOptions(agents, '*')}</select></div>
    <div class="form-row"><label>Notes for the next agent</label><textarea id="h-notes" rows="5" placeholder="What is done, what is left, where the files are."></textarea></div>
    <div class="modal-actions"><button class="btn-ghost" id="h-cancel">Cancel</button><button class="btn-primary" id="h-go">${icon('send', 13)} Hand off</button></div>
  </div>`;
  document.body.appendChild(overlay);
  const close = () => overlay.remove();
  overlay.querySelector('#h-cancel')?.addEventListener('click', close);
  overlay.addEventListener('keydown', (e) => { if (e.key === 'Escape') close(); });
  overlay.querySelector('#h-go')?.addEventListener('click', async () => {
    try {
      await api.handoffBoardItem(item.id, overlay.querySelector<HTMLSelectElement>('#h-to')!.value, overlay.querySelector<HTMLTextAreaElement>('#h-notes')!.value);
      toast('Handed off', 'success'); close(); await done();
    } catch (e: unknown) { toast(e instanceof Error ? e.message : 'Failed', 'error'); }
  });
  overlay.querySelector<HTMLElement>('#h-notes')?.focus();
}
