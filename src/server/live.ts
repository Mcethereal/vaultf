/**
 * Owner UI live updates: GET /api/events is a server-sent event stream
 * (loopback only, owner token required) so pages refresh by themselves and
 * approvals pop up. GET /api/approvals lists everything waiting for the owner.
 */
import type { Router, Request, Response } from 'express';
import { requireUiAuth } from './middleware.js';
import { subscribe, type HubEvent } from './events.js';
import { listPendingApprovals } from './approvals.js';
import { desktopNotificationsEnabled } from './notify.js';
import { redactText } from '../shared/redact.js';

function approvalsSafe() {
  try { return listPendingApprovals(); } catch { return []; }
}

export function registerLiveRoutes(r: Router): void {
  r.get('/api/approvals', requireUiAuth, (_req: Request, res: Response) => {
    try {
      res.json({ ok: true, data: { items: listPendingApprovals(), desktop_notifications: desktopNotificationsEnabled() } });
    } catch (e) {
      res.status(400).json({ ok: false, error: redactText(e instanceof Error ? e.message : 'Failed') });
    }
  });

  r.get('/api/events', requireUiAuth, (req: Request, res: Response) => {
    res.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    });
    const send = (event: string, data: unknown) => {
      res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
    };
    send('hello', { approvals: approvalsSafe().length, desktop_notifications: desktopNotificationsEnabled() });

    let closed = false;
    const close = () => {
      if (closed) return;
      closed = true;
      clearInterval(ping);
      off();
      res.end();
    };
    const off = subscribe((e: HubEvent) => {
      if (closed) return;
      if (e.type === 'lock') { send('lock', {}); close(); return; }
      send(e.type, e);
      // Keep the badge count right after anything that can add or settle an approval
      if (e.type === 'approval' || (e.type === 'audit' && /api_|mail_draft|update|delete|board_/.test(e.action)) || e.type === 'board') {
        send('approvals', { count: approvalsSafe().length });
      }
    });
    // A comment every 20 s keeps the connection open through anything idle-timing it
    const ping = setInterval(() => res.write(': ping\n\n'), 20_000);
    req.on('close', close);
  });
}
