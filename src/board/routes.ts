/**
 * Owner UI routes for the agent board. The owner sees every item, can post
 * as "owner", cancel tasks and delete items.
 */
import type { Router, Request, Response } from 'express';
import { requireUiAuth } from '../server/middleware.js';
import { writeAudit } from '../server/audit.js';
import { redactText } from '../shared/redact.js';
import {
  BoardError, boardAgents, clearFinished, currentRev, deleteItem, getItem, handoffItem, listItems, postItem, updateItem, waitForItems,
} from './store.js';
import type { BoardKind, BoardStatus, Viewer } from './types.js';

const OWNER: Viewer = { kind: 'owner' };

function ok<T>(res: Response, data: T, status = 200) { res.status(status).json({ ok: true, data }); }

function wrap(fn: (req: Request, res: Response) => Promise<void>) {
  return (req: Request, res: Response) => {
    fn(req, res).catch((e: unknown) => {
      const msg = e instanceof BoardError ? e.message : redactText(e instanceof Error ? e.message : 'Request failed');
      res.status(400).json({ ok: false, error: msg });
    });
  };
}

const KINDS = new Set(['task', 'note', 'artifact']);
const STATUSES = new Set(['active', 'open', 'claimed', 'review', 'done', 'failed', 'cancelled', 'posted']);

export function registerBoardRoutes(r: Router): void {
  r.get('/api/board', requireUiAuth, wrap(async (req, res) => {
    const kind = String(req.query['kind'] ?? '');
    const status = String(req.query['status'] ?? '');
    const since = req.query['since_rev'] !== undefined ? Number(req.query['since_rev']) : undefined;
    const wait = Math.min(Math.max(Number(req.query['wait'] ?? 0) || 0, 0), 25);
    const filter = {
      ...(KINDS.has(kind) ? { kind: kind as BoardKind } : {}),
      ...(STATUSES.has(status) ? { status: status as BoardStatus | 'active' } : {}),
      limit: 200,
    };
    if (since !== undefined && Number.isFinite(since) && wait > 0) {
      // Long poll for the UI: returns as soon as anything changes
      await waitForItems(OWNER, since, wait * 1000);
    }
    ok(res, { rev: currentRev(), items: listItems(OWNER, filter), agents: boardAgents() });
  }));

  r.get('/api/board/:id', requireUiAuth, wrap(async (req, res) => {
    ok(res, getItem(OWNER, String(req.params['id'])));
  }));

  r.post('/api/board', requireUiAuth, wrap(async (req, res) => {
    const b = req.body as { kind?: string; to?: string; title?: string; body?: string; reply_to?: string };
    if (b.kind !== 'task' && b.kind !== 'note' && b.kind !== 'artifact') throw new BoardError('kind must be "task", "note" or "artifact"');
    const item = postItem(OWNER, {
      kind: b.kind, body: String(b.body ?? ''),
      ...(b.to ? { to: String(b.to) } : {}),
      ...(b.title ? { title: String(b.title) } : {}),
      ...(b.reply_to ? { reply_to: String(b.reply_to) } : {}),
    });
    await writeAudit({ profile_id: null, item_id: item.id, item_label: `board: ${item.kind} -> ${item.to}`, action: 'board_post', caller: 'ui', ip: req.callerIp });
    ok(res, item, 201);
  }));

  r.post('/api/board/:id/cancel', requireUiAuth, wrap(async (req, res) => {
    const item = updateItem(OWNER, String(req.params['id']), 'cancel');
    await writeAudit({ profile_id: null, item_id: item.id, item_label: 'board: cancel', action: 'board_update', caller: 'ui', ip: req.callerIp });
    ok(res, item);
  }));

  r.post('/api/board/:id/handoff', requireUiAuth, wrap(async (req, res) => {
    const b = req.body as { to?: string; notes?: string };
    const { task } = handoffItem(OWNER, String(req.params['id']), String(b.to ?? ''), String(b.notes ?? ''));
    await writeAudit({ profile_id: null, item_id: task.id, item_label: `board: handoff -> ${task.to}`, action: 'board_update', caller: 'ui', ip: req.callerIp });
    ok(res, task);
  }));

  r.delete('/api/board/:id', requireUiAuth, wrap(async (req, res) => {
    const id = String(req.params['id']);
    const n = deleteItem(id);
    await writeAudit({ profile_id: null, item_id: id, item_label: `board: deleted (${n})`, action: 'board_update', caller: 'ui', ip: req.callerIp });
    ok(res, { deleted: n });
  }));

  r.post('/api/board/clear-finished', requireUiAuth, wrap(async (req, res) => {
    const n = clearFinished();
    await writeAudit({ profile_id: null, item_id: null, item_label: `board: cleared ${n} finished`, action: 'board_update', caller: 'ui', ip: req.callerIp });
    ok(res, { deleted: n });
  }));
}
