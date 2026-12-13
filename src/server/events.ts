/**
 * In-process event hub. The owner UI listens through GET /api/events (a
 * server-sent event stream, loopback only) so pages update by themselves, and
 * the desktop notifier listens for new approvals.
 *
 * Events never carry secret values: only ids, names and labels that the audit
 * log would show anyway.
 */
import { EventEmitter } from 'node:events';
import { onLock } from './session.js';

export type ApprovalKind = 'api_grant' | 'mail_draft' | 'board_task';

export type HubEvent =
  | { type: 'audit'; action: string; caller: string; label: string | null; profile_id: string | null }
  | { type: 'board'; rev: number }
  | { type: 'agents' }
  | { type: 'hub'; rev: string }
  | { type: 'work' }
  | { type: 'approval'; kind: ApprovalKind; id: string; agent: string; title: string; detail: string }
  | { type: 'lock' };

const hub = new EventEmitter();
hub.setMaxListeners(0);

export function publish(e: HubEvent): void {
  // Listeners must never break the code path that published
  for (const l of hub.listeners('event') as Array<(e: HubEvent) => void>) {
    try { l(e); } catch { /* best-effort */ }
  }
}

export function subscribe(listener: (e: HubEvent) => void): () => void {
  hub.on('event', listener);
  return () => { hub.off('event', listener); };
}

onLock(() => publish({ type: 'lock' }));
