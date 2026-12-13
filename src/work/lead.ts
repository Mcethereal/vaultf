/**
 * The lead/planner role. The owner makes one agent the lead of a project;
 * the lead sees everything in it, breaks work down (vaultf_board_split),
 * assigns tasks by skill and load, and reviews finished work before it
 * counts as done.
 */
import { boardAgents, projectTasks } from '../board/store.js';
import type { BoardItem } from '../board/types.js';
import { SKILL_PREFIX, ANY_AGENT } from '../board/types.js';
import { getProject, projectLead } from './projects.js';
import { listLocks } from './locks.js';
import { listWorktreeRecords } from './worktrees.js';
import { currentState } from './memory.js';

export interface Suggestion { task_id: string; title: string; suggest: string; why: string }

const words = (s: string) => new Set(s.toLowerCase().split(/[^a-z0-9+#.-]+/).filter((w) => w.length > 1));

/**
 * For each open task not addressed to a named agent: the agent that fits
 * best. Skills named by the task ("skill:x", or words in its title and body)
 * count most, then being online, then having less work in hand.
 */
export function suggestAssignments(tasks: BoardItem[], leadName: string | null): Suggestion[] {
  const agents = boardAgents();
  const load = new Map<string, number>();
  for (const t of tasks) if (t.status === 'claimed' && t.claimed_by) load.set(t.claimed_by, (load.get(t.claimed_by) ?? 0) + 1);
  const out: Suggestion[] = [];
  for (const t of tasks) {
    if (t.status !== 'open' || t.blocked_by.length) continue;
    const open = t.to === ANY_AGENT || t.to.startsWith(SKILL_PREFIX);
    if (!open) continue;
    const want = t.to.startsWith(SKILL_PREFIX) ? t.to.slice(SKILL_PREFIX.length) : null;
    const text = words(`${t.title} ${t.body}`);
    let best: { name: string; score: number; why: string[] } | null = null;
    for (const a of agents) {
      if (a.name === leadName && agents.length > 1) continue; // the lead plans and reviews
      const why: string[] = [];
      let score = 0;
      if (want) { if (!a.skills.includes(want)) continue; score += 5; why.push(`has skill ${want}`); }
      const matched = a.skills.filter((s) => text.has(s) || s.split('-').every((p) => text.has(p)));
      if (matched.length) { score += 3 * matched.length; why.push(`skills match: ${matched.join(', ')}`); }
      if (a.online) { score += 1; why.push('online'); }
      const l = load.get(a.name) ?? 0;
      score -= l;
      why.push(l ? `${l} task${l === 1 ? '' : 's'} in progress` : 'free');
      if (!best || score > best.score) best = { name: a.name, score, why };
    }
    if (best) out.push({ task_id: t.id, title: t.title, suggest: best.name, why: best.why.join(', ') });
  }
  return out;
}

export function leadOverview(project: string) {
  const p = getProject(project);
  const lead = projectLead(p.id);
  const tasks = projectTasks(p.id);
  const by = (s: string) => tasks.filter((t) => t.status === s);
  const brief = (t: BoardItem) => ({
    id: t.id, title: t.title, to: t.to, ...(t.claimed_by ? { by: t.claimed_by } : {}),
    ...(t.blocked_by.length ? { blocked_by: t.blocked_by } : {}), ...(t.areas.length ? { areas: t.areas } : {}),
    ...(t.parent_id ? { parent_id: t.parent_id } : {}),
  });
  const state = currentState(p.id);
  return {
    project: { id: p.id, name: p.name, repo_path: p.repo_path, lead: lead?.name ?? null },
    agents: boardAgents().map((a) => ({ name: a.name, skills: a.skills, about: a.about, online: a.online, in_progress: by('claimed').filter((t) => t.claimed_by === a.name).length })),
    tasks: {
      to_review: by('review').map((t) => ({ ...brief(t), result: t.result })),
      open: by('open').filter((t) => !t.blocked_by.length).map(brief),
      blocked: by('open').filter((t) => t.blocked_by.length).map(brief),
      in_progress: by('claimed').map(brief),
      failed: by('failed').slice(0, 20).map((t) => ({ ...brief(t), result: t.result })),
      done: by('done').length,
    },
    suggestions: suggestAssignments(tasks, lead?.name ?? null),
    locks: listLocks({ project: p.id }).map((l) => ({ id: l.id, path: l.path, holder: l.holder, task_id: l.task_id, until: new Date(l.expires_at).toISOString() })),
    worktrees: listWorktreeRecords({ project: p.id }).map((w) => ({ agent: w.agent, branch: w.branch, path: w.path, task_id: w.task_id })),
    state: state ? { version: state.version, body: state.body } : null,
  };
}
