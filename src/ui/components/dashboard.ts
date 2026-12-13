/**
 * Project dashboard: who is on what, what is blocked, what waits for review,
 * who holds which files, each agent's worktree, the shared state document and
 * recent changes. Updates live.
 */
import * as api from '../client.js';
import type { Dashboard, DashTask } from '../client.js';
import { toast } from './toast.js';
import { escHtml } from '../app.js';
import { icon } from '../icons.js';
import { liveRefresh } from '../live.js';

let currentProject = localStorage.getItem('vaultf.project') ?? 'default';

function ago(ts: number): string {
  const d = Date.now() - ts;
  if (d < 60_000) return 'just now';
  if (d < 3_600_000) return `${Math.floor(d / 60_000)}m ago`;
  if (d < 86_400_000) return `${Math.floor(d / 3_600_000)}h ago`;
  return new Date(ts).toLocaleDateString();
}

function until(iso: string): string {
  const m = Math.round((Date.parse(iso) - Date.now()) / 60_000);
  return m <= 0 ? 'expiring' : m < 60 ? `${m} min left` : `${Math.floor(m / 60)}h ${m % 60}m left`;
}

const ACTION_LABEL: Record<string, string> = {
  board_post: 'posted', board_claim: 'claimed', board_update: 'updated', lock_acquire: 'locked', lock_release: 'released locks',
  memory_read: 'read memory', memory_write: 'wrote memory', worktree_create: 'made a worktree', worktree_remove: 'removed a worktree',
  project_update: 'changed a project', hub_call: 'used a hub tool', hub_denied: 'was refused a hub tool', hub_update: 'changed the hub',
};

function stat(label: string, n: number, tone = ''): string {
  return `<div class="dash-stat ${tone}"><div class="dash-stat-n">${n}</div><div class="dash-stat-l">${label}</div></div>`;
}

function taskLine(t: DashTask, extra = ''): string {
  return `<div class="dash-task"><div class="dash-task-title">${escHtml(t.title)}</div>
    <div class="dash-task-meta">${t.by ? `${escHtml(t.by)}` : `for ${escHtml(t.to === '*' ? 'any agent' : t.to)}`}${(t.areas ?? []).length ? ` · ${icon('lock', 10)} ${escHtml((t.areas ?? []).slice(0, 3).join(', '))}` : ''}</div>${extra}</div>`;
}

function render(d: Dashboard): string {
  const ov = d.overview;
  const t = ov.tasks;
  const wtBy = new Map<string, typeof d.worktrees>();
  for (const w of d.worktrees) wtBy.set(w.agent, [...(wtBy.get(w.agent) ?? []), w]);
  const lockBy = new Map<string, typeof ov.locks>();
  for (const l of ov.locks) lockBy.set(l.holder, [...(lockBy.get(l.holder) ?? []), l]);
  const state = d.memory.state;

  const agentsHtml = ov.agents.map((a) => {
    const doing = t.in_progress.filter((x) => x.by === a.name);
    const wts = wtBy.get(a.name) ?? [];
    const locks = lockBy.get(a.name) ?? [];
    return `<div class="dash-agent ${a.online ? 'online' : ''}">
      <div class="dash-agent-head"><span class="dash-dot"></span><strong>${escHtml(a.name)}</strong>${ov.project.lead === a.name ? '<span class="board-pill pill-review">Lead</span>' : ''}
        <span class="text-muted" style="font-size:11.5px;margin-left:auto">${a.skills.map(escHtml).join(' · ')}</span></div>
      ${doing.length ? doing.map((x) => `<div class="dash-doing">${icon('arrow-right', 11)} ${escHtml(x.title)}</div>`).join('') : '<div class="text-muted" style="font-size:12.5px">Free</div>'}
      ${locks.length ? `<div class="work-tags">${locks.map((l) => `<span class="work-tag mono" title="${escHtml(until(l.until))}">${icon('lock', 10)} ${escHtml(l.path)}</span>`).join('')}</div>` : ''}
      ${wts.map((w) => `<div class="dash-wt mono" title="${escHtml(w.path)}">${icon('folder', 11)} ${escHtml(w.branch)} <span class="text-muted">${w.exists ? `${w.changed_files} changed · ${w.ahead} ahead` : 'folder gone'}</span></div>`).join('')}
    </div>`;
  }).join('') || '<div class="text-muted">No agents yet.</div>';

  return `
    <div class="dash-stats">
      ${stat('In progress', t.in_progress.length, 'warn')}${stat('Blocked', t.blocked.length, t.blocked.length ? 'bad' : '')}
      ${stat('In review', t.to_review.length, t.to_review.length ? 'review' : '')}${stat('Open', t.open.length)}${stat('Done', t.done, 'good')}
      ${stat('Agents online', ov.agents.filter((a) => a.online).length)}
    </div>
    <div class="dash-grid">
      <section class="card dash-card dash-wide"><div class="dash-h">Who's on what</div><div class="dash-agents">${agentsHtml}</div></section>

      <section class="card dash-card"><div class="dash-h">Waiting for review ${ov.project.lead ? `<span class="text-muted">(lead: ${escHtml(ov.project.lead)})</span>` : ''}</div>
        ${t.to_review.map((x) => taskLine(x, `${x.result ? `<pre class="dash-result">${escHtml(x.result.slice(0, 400))}</pre>` : ''}
          <div class="flex gap-2" style="margin-top:6px"><button class="btn-ghost btn-sm" data-approve="${escHtml(x.id)}">${icon('check', 12)} Approve</button><button class="btn-ghost btn-sm" data-changes="${escHtml(x.id)}">Ask for changes</button></div>`)).join('')
          || `<div class="text-muted dash-empty">${ov.project.lead ? 'Nothing to review.' : 'Pick a lead above: finished tasks then wait here for approval.'}</div>`}</section>

      <section class="card dash-card"><div class="dash-h">Blocked</div>
        ${t.blocked.map((x) => taskLine(x, `<div class="dash-blockers">waits for ${(x.blocked_by ?? []).map((id) => { const b = d.blockers[id]; return `<span class="work-tag ${b?.status === 'failed' ? 'blocked' : ''}">${escHtml(b?.title ?? id)} · ${escHtml(b?.status ?? '?')}</span>`; }).join(' ')}</div>`)).join('')
          || '<div class="text-muted dash-empty">Nothing is blocked.</div>'}</section>

      <section class="card dash-card"><div class="dash-h">Open tasks</div>
        ${t.open.map((x) => { const s = ov.suggestions.find((g) => g.task_id === x.id); return taskLine(x, s ? `<div class="dash-suggest">Best fit: <strong>${escHtml(s.suggest)}</strong> <span class="text-muted">(${escHtml(s.why)})</span> <button class="btn-ghost btn-sm" data-assign="${escHtml(x.id)}" data-to="${escHtml(s.suggest)}">Assign</button></div>` : ''); }).join('')
          || '<div class="text-muted dash-empty">No open tasks.</div>'}
        ${t.failed.length ? `<div class="dash-h" style="margin-top:12px">Failed</div>${t.failed.map((x) => taskLine(x)).join('')}` : ''}</section>

      <section class="card dash-card"><div class="dash-h">File locks</div>
        ${ov.locks.length ? `<table class="dash-table">${ov.locks.map((l) => `<tr><td class="dash-path">${escHtml(l.path)}</td><td>${escHtml(l.holder)}</td><td class="text-muted">${escHtml(until(l.until))}</td><td><button class="btn-ghost btn-sm" data-break="${escHtml(l.id)}" title="Break this lock">${icon('x', 11)}</button></td></tr>`).join('')}</table>`
          : '<div class="text-muted dash-empty">No one holds a lock.</div>'}</section>

      <section class="card dash-card dash-wide"><div class="dash-h">Current state ${state ? `<span class="text-muted">v${state.version} by ${escHtml(state.author)}, ${ago(state.created_at)}</span>` : ''}
          <button class="btn-ghost btn-sm" id="d-edit-state" style="margin-left:auto">${icon('pencil', 12)} Edit</button></div>
        ${state ? `<pre class="dash-state">${escHtml(state.body)}</pre>` : '<div class="text-muted dash-empty">No state document yet. Agents write it with vaultf_memory_end, or write the first one yourself.</div>'}
        ${d.memory.entries.length ? `<div class="dash-h" style="margin-top:12px">Decisions and notes</div>${d.memory.entries.map((e) => `<div class="dash-mem"><span class="work-tag ${e.kind === 'decision' ? 'blocked' : ''}">${e.kind}</span> <strong>${escHtml(e.title)}</strong> <span class="text-muted">${escHtml(e.author)} · ${ago(e.created_at)}</span>${e.body ? `<div class="text-muted dash-mem-body">${escHtml(e.body.slice(0, 240))}</div>` : ''}</div>`).join('')}` : ''}
      </section>

      <section class="card dash-card"><div class="dash-h">Recent changes</div>
        ${d.activity.map((a) => `<div class="dash-act"><span class="text-muted">${ago(a.ts)}</span> <strong>${escHtml(a.caller === 'ui' ? 'You' : a.caller)}</strong> ${escHtml(ACTION_LABEL[a.action] ?? a.action)}${a.label ? ` <span class="text-muted">${escHtml(a.label.replace(/^(board|lock|memory|worktree|project|hub): /, ''))}</span>` : ''}</div>`).join('') || '<div class="text-muted dash-empty">Nothing yet.</div>'}</section>
    </div>`;
}

export async function renderDashboard(root: HTMLElement) {
  root.innerHTML = `<div class="page">
    <div class="page-header">
      <div><div class="page-title">Dashboard</div>
        <div class="page-subtitle">Your agents working together: who is on what, what is blocked, what waits for review, and what changed.</div></div>
      <div class="flex gap-2" style="align-items:center">
        <select id="d-project"></select>
        <select id="d-lead" title="Lead agent: plans, assigns and reviews"></select>
        <button class="btn-ghost btn-sm" id="d-new">${icon('plus', 12)} Project</button>
      </div>
    </div>
    <div id="d-body"><div class="text-muted">Loading...</div></div>
  </div>`;
  const body = root.querySelector<HTMLElement>('#d-body')!;
  const projSel = root.querySelector<HTMLSelectElement>('#d-project')!;
  const leadSel = root.querySelector<HTMLSelectElement>('#d-lead')!;
  let data: Dashboard | null = null;

  const load = async () => {
    try { data = await api.getDashboard(currentProject); }
    catch (e) {
      if (currentProject !== 'default') { currentProject = 'default'; return load(); }
      body.innerHTML = `<div class="hub-error">${escHtml(e instanceof Error ? e.message : 'Failed')}</div>`; return;
    }
    projSel.innerHTML = data.projects.map((p) => `<option value="${escHtml(p.id)}" ${p.id === currentProject ? 'selected' : ''}>${escHtml(p.name)}${p.repo_path ? '' : ''}</option>`).join('');
    const leadId = data.projects.find((p) => p.id === currentProject)?.lead_agent_id ?? '';
    leadSel.innerHTML = `<option value="">No lead</option>${data.agents_all.map((a) => `<option value="${escHtml(a.id)}" ${a.id === leadId ? 'selected' : ''}>Lead: ${escHtml(a.name)}</option>`).join('')}`;
    body.innerHTML = render(data);
  };

  const run = async (fn: () => Promise<unknown>, msg?: string) => {
    try { await fn(); if (msg) toast(msg, 'success'); } catch (e) { toast(e instanceof Error ? e.message : 'Failed', 'error'); }
    await load();
  };

  projSel.addEventListener('change', () => { currentProject = projSel.value; localStorage.setItem('vaultf.project', currentProject); void load(); });
  leadSel.addEventListener('change', () => void run(() => api.setProjectLead(currentProject, leadSel.value || null), leadSel.value ? 'Lead set' : 'Lead removed'));
  root.querySelector('#d-new')?.addEventListener('click', () => {
    const name = prompt('Project name (usually the repository name):');
    if (!name) return;
    const repo = prompt('Folder of its main git checkout on this PC (optional, needed for agent worktrees):', '') ?? '';
    void run(async () => { const p = await api.createProject(name, repo.trim() || null); currentProject = p.id; localStorage.setItem('vaultf.project', p.id); }, 'Project created');
  });

  body.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('button');
    if (!b) return;
    const d = b.dataset;
    if (d['approve']) void run(() => api.reviewTask(d['approve']!, 'approve', ''), 'Approved');
    if (d['changes']) { const notes = prompt('What should change?'); if (notes) void run(() => api.reviewTask(d['changes']!, 'changes', notes), 'Sent back with your notes'); }
    if (d['assign']) void run(() => api.assignTask(d['assign']!, d['to']!), `Assigned to ${d['to']}`);
    if (d['break'] && confirm('Break this lock? The agent holding it may still be editing.')) void run(() => api.breakLock(d['break']!), 'Lock broken');
    if (b.id === 'd-edit-state') editState();
  });

  const editState = () => {
    const st = data?.memory.state ?? null;
    const overlay = document.createElement('div');
    overlay.className = 'modal-overlay';
    overlay.innerHTML = `<div class="modal" style="max-width:760px">
      <div class="modal-title">Current state of ${escHtml(data?.overview.project.name ?? currentProject)}</div>
      <div class="text-muted" style="font-size:12.5px;margin-bottom:8px">What every agent reads first: where things stand, what is in progress, what is next.</div>
      <textarea id="s-body" rows="16" class="hub-code">${escHtml(st?.body ?? '')}</textarea>
      <div class="form-row" style="margin-top:10px"><label>What changed (one line)</label><input id="s-sum" placeholder="e.g. Owner: focus on checkout first" /></div>
      <div class="modal-actions"><button class="btn-ghost" id="s-cancel">Cancel</button><button class="btn-primary" id="s-save">Save as v${(st?.version ?? 0) + 1}</button></div>
    </div>`;
    document.body.appendChild(overlay);
    overlay.querySelector('#s-cancel')?.addEventListener('click', () => overlay.remove());
    overlay.querySelector('#s-save')?.addEventListener('click', () => {
      const text = overlay.querySelector<HTMLTextAreaElement>('#s-body')!.value;
      const sum = overlay.querySelector<HTMLInputElement>('#s-sum')!.value;
      overlay.remove();
      void run(() => api.saveState(currentProject, text, st?.version ?? 0, sum || 'Edited by the owner'), 'Saved');
    });
  };

  liveRefresh(root, (e) => e.type === 'work' || e.type === 'board' || e.type === 'agents', load, 500);
  await load();
}
