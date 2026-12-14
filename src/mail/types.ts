/**
 * Mail module types.
 *
 * A "mailbox" is one connected email account. It is stored as an agent-opaque
 * `mail_oauth` secret inside a profile: the secret value is the OAuth refresh
 * token, `metadata.secret_value` is the OAuth client secret and
 * `metadata.mail` is the MailboxConfig below. Neither token ever leaves the
 * server process; agents only see mail results.
 */

export type MailProviderId = 'zoho';

/** How mail_send is approved. */
export type SendMode =
  /** Agent shows the saved draft to the owner, owner says "send", agent calls mail_send with the draft's content hash. */
  | 'confirm'
  /** Stricter: the owner must also approve the draft in the VaultF UI before mail_send will send it. */
  | 'ui_approval'
  /** Agents cannot send from this mailbox at all (drafts only). */
  | 'disabled';

export interface MailboxConfig {
  provider: MailProviderId;
  /** Zoho data centre: com, eu, in, com.au, jp, ca, sa, uk */
  region: string;
  email: string;
  client_id: string;
  /** Provider account id, discovered on connect. */
  account_id: string;
  send_mode: SendMode;
  /** Max sends per rolling hour. */
  sends_per_hour: number;
  /** Optional recipient allowlist. Entries are full addresses or "@domain". Empty = any recipient. */
  recipient_allowlist: string[];
}

/** What agents and the UI see about a mailbox. No tokens, no client credentials. */
export interface MailboxSummary {
  id: string;
  profile_id: string;
  label: string;
  provider: MailProviderId;
  region: string;
  email: string;
  send_mode: SendMode;
  sends_per_hour: number;
  recipient_allowlist: string[];
}

export interface MailFolder {
  id: string;
  name: string;
  path?: string;
  type?: string;
}

export interface MailLabel {
  id: string;
  name: string;
}

export interface MailMessageSummary {
  id: string;
  folder_id: string;
  thread_id?: string;
  from: string;
  sender_name?: string;
  to?: string;
  subject: string;
  snippet: string;
  received_at: number;
  unread: boolean;
  has_attachment: boolean;
}

export interface MailMessage extends MailMessageSummary {
  body: string;
  body_format: 'html' | 'text';
}

export interface DraftInput {
  to: string[];
  cc: string[];
  bcc: string[];
  subject: string;
  body: string;
  format: 'text' | 'html';
  /** Message-ID header of the email being replied to (draft threading). */
  in_reply_to?: string;
  /** Set when this draft is a reply in an existing thread (saved by mail_reply). */
  reply?: ReplyTarget;
}

/** The message a reply draft answers. Sent through the provider's reply API so it stays in the thread. */
export interface ReplyTarget {
  /** Provider message id of the original (numeric for Zoho). */
  message_id: string;
  folder_id: string;
  /** Message-ID headers of the earlier messages in the thread, oldest first, ending with the original's. */
  references: string[];
  /** Shown to the owner so they can see what is being answered. */
  original_from: string;
  original_subject: string;
}

/** Headers of an existing message that a reply needs. */
export interface ReplyContext {
  from: string;
  to: string[];
  cc: string[];
  reply_to: string[];
  subject: string;
  /** Message-ID header, e.g. "<abc@mail.example>", or null if the provider did not return one. */
  message_id_header: string | null;
  /** References header, oldest first. */
  references: string[];
}

export interface ListOptions {
  folder_id?: string;
  limit: number;
  start: number;
  unread_only?: boolean;
}

/**
 * Provider interface. Zoho is first; generic IMAP/SMTP and Gmail can follow.
 * Deliberately has no forward, delete or filter/rule operations: those are not
 * available to agents (see the write policy in docs).
 */
export interface MailProvider {
  listFolders(): Promise<MailFolder[]>;
  listLabels(): Promise<MailLabel[]>;
  listMessages(opts: ListOptions): Promise<MailMessageSummary[]>;
  search(query: string, opts: { limit: number; start: number }): Promise<MailMessageSummary[]>;
  read(folderId: string, messageId: string): Promise<MailMessage>;
  /** Sender, recipients and threading headers of a message, for building a reply. */
  replyContext(folderId: string, messageId: string): Promise<ReplyContext>;
  saveDraft(from: string, draft: DraftInput): Promise<{ remote_id: string | null }>;
  send(from: string, draft: DraftInput): Promise<{ remote_id: string | null }>;
  /** Sends draft as a reply to draft.reply.message_id, in the same thread. */
  sendReply(from: string, draft: DraftInput & { reply: ReplyTarget }): Promise<{ remote_id: string | null }>;
  markRead(messageIds: string[], read: boolean): Promise<void>;
  move(messageIds: string[], destFolderId: string): Promise<void>;
  applyLabel(messageIds: string[], labelId: string): Promise<void>;
  archive(messageIds: string[]): Promise<void>;
}

export type FetchLike = (url: string, init?: {
  method?: string;
  headers?: Record<string, string>;
  body?: string;
  signal?: AbortSignal;
}) => Promise<{ ok: boolean; status: number; json(): Promise<unknown>; text(): Promise<string> }>;
