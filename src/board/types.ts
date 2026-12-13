/**
 * Agent board: a local task and message board that lets the agents connected
 * to VaultF (Claude Code, Antigravity, Cursor...) hand work to each other.
 */

export type BoardKind = 'task' | 'note';
export type TaskStatus = 'open' | 'claimed' | 'done' | 'failed' | 'cancelled';
export type BoardStatus = TaskStatus | 'posted';

/** Address that means "whichever agent picks it up first". */
export const ANY_AGENT = '*';
/** Address for the person who owns the vault; only the UI can claim those. */
export const OWNER = 'owner';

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
  rev: number;
  created_at: number;
  updated_at: number;
}

/** Who is looking at the board. The owner (UI) sees everything. */
export type Viewer =
  | { kind: 'agent'; id: string; name: string }
  | { kind: 'owner' };

export const LIMITS = {
  title: 200,
  body: 20_000,
  result: 50_000,
  /** Longest a vaultf_board_wait call may hold the connection. */
  waitSeconds: 120,
} as const;
