/**
 * Zoho Mail provider (REST API, per-mailbox Self Client).
 * Free Zoho plans have no IMAP, so the REST API is the only route.
 *
 * Docs: https://www.zoho.com/mail/help/api/
 */

import { mailRequest, idList, MailHttpError } from './http.js';
import { getRegion } from './regions.js';
import type {
  MailProvider, MailFolder, MailLabel, MailMessageSummary, MailMessage, DraftInput, ListOptions,
  ReplyContext, ReplyTarget,
} from './types.js';

// ─── OAuth ────────────────────────────────────────────────────────────────────

function form(params: Record<string, string>): string {
  return new URLSearchParams(params).toString();
}

const FORM_HEADERS = { 'Content-Type': 'application/x-www-form-urlencoded' };

/** Exchanges a Self Client grant code (api-console.zoho.com → Generate Code) for a refresh token. */
export async function exchangeGrantCode(
  region: string, clientId: string, clientSecret: string, code: string,
): Promise<string> {
  const r = getRegion(region);
  const body = await mailRequest(`https://${r.accounts}/oauth/v2/token`, {
    method: 'POST',
    headers: FORM_HEADERS,
    body: form({ grant_type: 'authorization_code', client_id: clientId, client_secret: clientSecret, code }),
  }) as { refresh_token?: string };
  if (!body?.refresh_token) {
    throw new Error('Zoho did not return a refresh token. The grant code may have expired (they last a few minutes) or was already used.');
  }
  return body.refresh_token;
}

export async function refreshAccessToken(
  region: string, clientId: string, clientSecret: string, refreshToken: string,
): Promise<{ access_token: string; expires_at: number }> {
  const r = getRegion(region);
  const body = await mailRequest(`https://${r.accounts}/oauth/v2/token`, {
    method: 'POST',
    headers: FORM_HEADERS,
    body: form({ grant_type: 'refresh_token', client_id: clientId, client_secret: clientSecret, refresh_token: refreshToken }),
  }) as { access_token?: string; expires_in?: number };
  if (!body?.access_token) throw new Error('Zoho did not return an access token');
  const ttl = typeof body.expires_in === 'number' ? body.expires_in : 3600;
  // Refresh a minute early
  return { access_token: body.access_token, expires_at: Date.now() + Math.max(60, ttl - 60) * 1000 };
}

export async function listZohoAccounts(
  region: string, accessToken: string,
): Promise<Array<{ account_id: string; emails: string[] }>> {
  const r = getRegion(region);
  const body = await mailRequest(`https://${r.mail}/api/accounts`, {
    headers: { Authorization: `Zoho-oauthtoken ${accessToken}` },
  }) as { data?: Array<Record<string, unknown>> };
  return (body?.data ?? []).map((a) => {
    const emails = new Set<string>();
    if (typeof a['primaryEmailAddress'] === 'string') emails.add(a['primaryEmailAddress'].toLowerCase());
    if (typeof a['mailboxAddress'] === 'string') emails.add(a['mailboxAddress'].toLowerCase());
    const list = a['emailAddress'];
    if (Array.isArray(list)) {
      for (const e of list) {
        const m = (e as Record<string, unknown>)['mailId'];
        if (typeof m === 'string') emails.add(m.toLowerCase());
      }
    }
    return { account_id: String(a['accountId']), emails: [...emails] };
  });
}

// ─── Provider ─────────────────────────────────────────────────────────────────

function str(v: unknown): string {
  return v === undefined || v === null ? '' : String(v);
}

function toSummary(m: Record<string, unknown>): MailMessageSummary {
  const status = str(m['status']).toLowerCase();
  const hasAtt = str(m['hasAttachment']);
  return {
    id: str(m['messageId']),
    folder_id: str(m['folderId']),
    ...(m['threadId'] !== undefined ? { thread_id: str(m['threadId']) } : {}),
    from: str(m['fromAddress']),
    ...(m['sender'] !== undefined ? { sender_name: str(m['sender']) } : {}),
    ...(m['toAddress'] !== undefined ? { to: str(m['toAddress']) } : {}),
    subject: str(m['subject']),
    snippet: str(m['summary']).slice(0, 300),
    received_at: Number(m['receivedTime'] ?? m['receivedtime'] ?? m['sentDateInGMT'] ?? 0),
    unread: status === '0' || status === 'unread',
    has_attachment: hasAtt === '1' || hasAtt === 'true',
  };
}

/**
 * Pulls bare addresses out of a header value. Zoho returns address fields
 * HTML-escaped ("Name&lt;a@b.example&gt;"), comma separated, or as arrays.
 */
export function parseAddresses(v: unknown): string[] {
  const parts = Array.isArray(v) ? v.map(str) : [str(v)];
  const out: string[] = [];
  for (const part of parts) {
    const text = part.replace(/&lt;/gi, '<').replace(/&gt;/gi, '>').replace(/&quot;/gi, '"').replace(/&amp;/gi, '&');
    for (const m of text.matchAll(/[^\s<>(),;:"'\\]+@[^\s<>(),;:"'\\]+\.[^\s<>(),;:"'\\]+/g)) {
      const a = m[0].toLowerCase();
      if (!out.includes(a)) out.push(a);
    }
  }
  return out;
}

/** Message-ID tokens ("<id@host>") from a header value, in order. */
export function parseMessageIds(v: unknown): string[] {
  const text = (Array.isArray(v) ? v.map(str).join(' ') : str(v)).replace(/&lt;/gi, '<').replace(/&gt;/gi, '>');
  return [...text.matchAll(/<[^<>\s]{1,250}>/g)].map((m) => m[0]);
}

/** Case-insensitive lookup in Zoho's JSON header map ({ "Message-Id": ["<...>"] }). */
function header(map: Record<string, unknown>, name: string): unknown {
  const key = Object.keys(map).find((k) => k.toLowerCase() === name.toLowerCase());
  return key === undefined ? undefined : map[key];
}

export class ZohoProvider implements MailProvider {
  private readonly base: string;

  constructor(
    region: string,
    private readonly accountId: string,
    private readonly getToken: (forceRefresh?: boolean) => Promise<string>,
  ) {
    if (!/^\d{1,25}$/.test(accountId)) throw new Error('Invalid Zoho account id');
    this.base = `https://${getRegion(region).mail}/api/accounts/${accountId}`;
  }

  private async call(path: string, init: { method?: string; body?: string } = {}): Promise<unknown> {
    const attempt = async (force: boolean) => {
      const token = await this.getToken(force);
      return mailRequest(`${this.base}${path}`, {
        ...(init.method ? { method: init.method } : {}),
        headers: {
          Authorization: `Zoho-oauthtoken ${token}`,
          ...(init.body ? { 'Content-Type': 'application/json' } : {}),
        },
        ...(init.body ? { body: init.body } : {}),
      });
    };
    try {
      return await attempt(false);
    } catch (e) {
      // Access token revoked or expired early: refresh once and retry
      if (e instanceof MailHttpError && e.status === 401) return attempt(true);
      throw e;
    }
  }

  private data<T>(body: unknown): T {
    return ((body as { data?: unknown })?.data ?? null) as T;
  }

  async listFolders(): Promise<MailFolder[]> {
    const rows = this.data<Array<Record<string, unknown>>>(await this.call('/folders')) ?? [];
    return rows.map((f) => ({
      id: str(f['folderId']),
      name: str(f['folderName']),
      ...(f['path'] !== undefined ? { path: str(f['path']) } : {}),
      ...(f['folderType'] !== undefined ? { type: str(f['folderType']) } : {}),
    }));
  }

  async listLabels(): Promise<MailLabel[]> {
    const rows = this.data<Array<Record<string, unknown>>>(await this.call('/labels')) ?? [];
    return rows.map((l) => ({ id: str(l['labelId']), name: str(l['displayName'] ?? l['labelName']) }));
  }

  async listMessages(opts: ListOptions): Promise<MailMessageSummary[]> {
    const q = new URLSearchParams({ start: String(opts.start), limit: String(opts.limit), includeto: 'true' });
    if (opts.folder_id) q.set('folderId', opts.folder_id);
    if (opts.unread_only) q.set('status', 'unread');
    const rows = this.data<Array<Record<string, unknown>>>(await this.call(`/messages/view?${q}`)) ?? [];
    return rows.map(toSummary);
  }

  async search(query: string, opts: { limit: number; start: number }): Promise<MailMessageSummary[]> {
    const q = new URLSearchParams({ searchKey: query, start: String(opts.start), limit: String(opts.limit), includeto: 'true' });
    const rows = this.data<Array<Record<string, unknown>>>(await this.call(`/messages/search?${q}`)) ?? [];
    return rows.map(toSummary);
  }

  async read(folderId: string, messageId: string): Promise<MailMessage> {
    idList([folderId, messageId]);
    const path = `/folders/${folderId}/messages/${messageId}`;
    const [details, content] = await Promise.all([
      this.call(`${path}/details`),
      this.call(`${path}/content`),
    ]);
    const d = this.data<Record<string, unknown>>(details) ?? {};
    const c = this.data<Record<string, unknown>>(content) ?? {};
    const body = str(c['content']);
    return {
      ...toSummary({ ...d, messageId, folderId: d['folderId'] ?? folderId }),
      body,
      body_format: /<\w+[^>]*>/.test(body) ? 'html' : 'text',
    };
  }

  async replyContext(folderId: string, messageId: string): Promise<ReplyContext> {
    idList([folderId, messageId]);
    const path = `/folders/${folderId}/messages/${messageId}`;
    const [details, headers] = await Promise.all([
      this.call(`${path}/details`),
      // raw=false: headers as { name: [values] }
      this.call(`${path}/header?raw=false`).catch(() => null),
    ]);
    const d = this.data<Record<string, unknown>>(details) ?? {};
    const hc = (this.data<Record<string, unknown>>(headers) ?? {})['headerContent'];
    const h = hc && typeof hc === 'object' ? hc as Record<string, unknown> : {};
    const from = parseAddresses(d['fromAddress'] ?? header(h, 'From'))[0] ?? '';
    return {
      from,
      to: parseAddresses(d['toAddress'] ?? header(h, 'To')),
      cc: parseAddresses(d['ccAddress'] ?? header(h, 'Cc')),
      reply_to: parseAddresses(header(h, 'Reply-To')),
      subject: str(d['subject'] ?? (Array.isArray(header(h, 'Subject')) ? (header(h, 'Subject') as unknown[])[0] : '')),
      message_id_header: parseMessageIds(header(h, 'Message-Id'))[0] ?? null,
      references: parseMessageIds(header(h, 'References')),
    };
  }

  private messageBody(from: string, draft: DraftInput, mode?: 'draft', action?: 'reply'): string {
    // The reply API threads by the message id in the URL and is strict about
    // unknown keys, so threading headers only go on saved drafts and plain sends.
    const threading = action !== 'reply';
    const refs = threading ? draft.reply?.references ?? [] : [];
    return JSON.stringify({
      fromAddress: from,
      toAddress: draft.to.join(','),
      ...(draft.cc.length ? { ccAddress: draft.cc.join(',') } : {}),
      ...(draft.bcc.length ? { bccAddress: draft.bcc.join(',') } : {}),
      subject: draft.subject,
      content: draft.body,
      mailFormat: draft.format === 'html' ? 'html' : 'plaintext',
      ...(threading && draft.in_reply_to ? { inReplyTo: draft.in_reply_to } : {}),
      // Thread history for reply drafts saved in Zoho (Save Draft API: refHeader)
      ...(refs.length ? { refHeader: refs.join(' ') } : {}),
      ...(mode ? { mode } : {}),
      ...(action ? { action } : {}),
    });
  }

  async saveDraft(from: string, draft: DraftInput): Promise<{ remote_id: string | null }> {
    const body = await this.call('/messages', { method: 'POST', body: this.messageBody(from, draft, 'draft') });
    const d = this.data<Record<string, unknown>>(body);
    return { remote_id: d && d['messageId'] !== undefined ? str(d['messageId']) : null };
  }

  async send(from: string, draft: DraftInput): Promise<{ remote_id: string | null }> {
    const body = await this.call('/messages', { method: 'POST', body: this.messageBody(from, draft) });
    const d = this.data<Record<string, unknown>>(body);
    return { remote_id: d && d['messageId'] !== undefined ? str(d['messageId']) : null };
  }

  /** Zoho "Send Reply to an Email": POST /messages/{messageId} with action=reply keeps the thread. */
  async sendReply(from: string, draft: DraftInput & { reply: ReplyTarget }): Promise<{ remote_id: string | null }> {
    idList([draft.reply.message_id]);
    const body = await this.call(`/messages/${draft.reply.message_id}`, {
      method: 'POST',
      body: this.messageBody(from, draft, undefined, 'reply'),
    });
    const d = this.data<Record<string, unknown>>(body);
    return { remote_id: d && d['messageId'] !== undefined ? str(d['messageId']) : null };
  }

  private update(mode: string, ids: string[], extra = ''): Promise<unknown> {
    return this.call('/updatemessage', {
      method: 'PUT',
      body: `{"mode":${JSON.stringify(mode)},"messageId":${idList(ids)}${extra}}`,
    });
  }

  async markRead(messageIds: string[], read: boolean): Promise<void> {
    await this.update(read ? 'markAsRead' : 'markAsUnread', messageIds);
  }

  async move(messageIds: string[], destFolderId: string): Promise<void> {
    idList([destFolderId]);
    await this.update('moveMessage', messageIds, `,"destfolderId":${destFolderId}`);
  }

  async applyLabel(messageIds: string[], labelId: string): Promise<void> {
    await this.update('applyLabel', messageIds, `,"labelId":${idList([labelId])}`);
  }

  async archive(messageIds: string[]): Promise<void> {
    await this.update('archiveMails', messageIds);
  }
}
