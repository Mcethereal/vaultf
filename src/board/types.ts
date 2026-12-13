/**
 * Agent board: a local task and message board that lets the agents connected
 * to VaultF (Claude Code, Antigravity, Cursor...) hand work to each other.
 */

/** task: work to do. note: information or a reply. artifact: a named piece of output (text, a file path, a snippet) shared with a task or the team. */
export type BoardKind = 'task' | 'note' | 'artifact';
/** review: the worker is done and the project's lead has to approve it (see src/work/lead.ts). */
export type TaskStatus = 'open' | 'claimed' | 'review' | 'done' | 'failed' | 'cancelled';
export type BoardStatus = TaskStatus | 'posted';

/** Address that means "whichever agent picks it up first". */
export const ANY_AGENT = '*';
/** Address for the person who owns the vault; only the UI can claim those. */
export const OWNER = 'owner';
/** Prefix for "whichever agent has this skill", e.g. "skill:images". */
export const SKILL_PREFIX = 'skill:';

export interface BoardItem {
  id: string;
  kind: BoardKind;
  /** Root item of the reply chain, or null for a root item. */
  thread_id: string | null;
  from: string;
  to: string;
  status: BoardStatus;
  claimed_by: string | null;
  title: string;
  body: string;
  result: string | null;
  /** Project (default "default"). */
  project: string;
  /** Task this one was split from. */
  parent_id: string | null;
  /** Tasks that must be done before this one can be claimed. */
  depends_on: string[];
  /** Of depends_on, the ones not done yet. Empty = ready. */
  blocked_by: string[];
  /** Paths or areas locked for whoever claims the task (see src/work/locks.ts). */
  areas: string[];
  rev: number;
  created_at: number;
  updated_at: number;
}

/** Who is looking at the board. The owner (UI) sees everything. */
export type Viewer =
  | { kind: 'agent'; id: string; name: string; skills?: string[] }
  | { kind: 'owner' };

export const LIMITS = {
  title: 200,
  body: 20_000,
  result: 50_000,
  /** Artifacts may be longer than a note body (a report, a diff, a JSON result). */
  artifact: 200_000,
  maxDeps: 30,
  maxAreas: 50,
  /** Longest a vaultf_board_wait call may hold the connection. */
  waitSeconds: 120,
} as const;
