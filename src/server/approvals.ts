/**
 * Everything waiting for the owner, in one list: agents asking to use a
 * credential (credential_request), mail drafts that need approval before
 * mail_send, and board tasks agents addressed to the owner.
 */
import { listGrants } from '../proxy/grants.js';
import { getSecret } from './secrets.js';
import { listMailboxes } from '../mail/mailboxes.js';
import { listDraftRecords } from '../mail/drafts.js';
import { isMailEnabled } from '../mail/http.js';
import { listItems } from '../board/store.js';
import { isBoardEnabled } from '../board/mcp-tools.js';
import type { ApprovalKind } from './events.js';

export interface PendingApproval {
  kind: ApprovalKind;
  id: string;
  agent: string;
  title: string;
  detail: string;
  created_at: number;
  /** Mail drafts: what will be sent, so the owner can approve without opening the Mail page. */
  draft?: { from: string; to: string[]; cc: string[]; bcc: string[]; subject: string; body: string; format: string };
}

export function listPendingApprovals(): PendingApproval[] {
  const out: PendingApproval[] = [];

  for (const g of listGrants({ status: 'pending' })) {
    let label = '(deleted credential)';
    try { label = getSecret(g.secret_id).label; } catch { /* gone */ }
    out.push({ kind: 'api_grant', id: g.id, agent: g.agent_name, title: label, detail: 'wants to call APIs with', created_at: g.requested_at });
  }

  if (isMailEnabled()) {
    const strict = listMailboxes(null).filter((m) => m.config.send_mode === 'ui_approval').map((m) => m.id);
    for (const d of listDraftRecords(strict)) {
      if (d.approved_at) continue;
      out.push({
        kind: 'mail_draft', id: d.id, agent: d.created_by, title: d.draft.subject || '(no subject)',
        detail: `wants to send from ${d.from} to ${d.draft.to.join(', ')}`, created_at: d.created_at,
        draft: { from: d.from, to: d.draft.to, cc: d.draft.cc, bcc: d.draft.bcc, subject: d.draft.subject, body: d.draft.body, format: d.draft.format },
      });
    }
  }

  if (isBoardEnabled()) {
    for (const i of listItems({ kind: 'owner' }, { kind: 'task', status: 'open', limit: 200 })) {
      if (i.to !== 'owner') continue;
      out.push({ kind: 'board_task', id: i.id, agent: i.from, title: i.title, detail: 'left you a task on the agent board', created_at: i.created_at });
    }
  }

  return out.sort((a, b) => b.created_at - a.created_at);
}
