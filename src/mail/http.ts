/**
 * The only door from the mail module to the network.
 *
 * - Mail is opt-in: nothing goes out unless MAIL_ENABLED=true.
 * - Every URL must be https and its host must be on the Zoho allowlist.
 * - Error text is redacted before it can reach a log or an agent.
 */

import { ALLOWED_HOSTS } from './regions.js';
import { redactText } from '../shared/redact.js';
import type { FetchLike } from './types.js';

let _fetch: FetchLike | null = null;

/** Tests inject a fake transport here. */
export function setMailFetch(f: FetchLike | null): void {
  _fetch = f;
}

export function isMailEnabled(): boolean {
  return process.env['MAIL_ENABLED'] === 'true';
}

export class MailHttpError extends Error {
  constructor(message: string, readonly status: number) {
    super(redactText(message));
    this.name = 'MailHttpError';
  }
}

export function assertAllowedUrl(raw: string): URL {
  const u = new URL(raw);
  if (u.protocol !== 'https:') throw new Error('Mail: only https is allowed');
  if (!ALLOWED_HOSTS.has(u.hostname)) throw new Error(`Mail: host "${u.hostname}" is not on the allowlist`);
  return u;
}

/** Every Zoho call gives up after this long, so the UI and agents never hang. */
let MAIL_TIMEOUT_MS = 20_000;
/** Test hook: shorten the timeout. */
export function setMailTimeout(ms: number): void { MAIL_TIMEOUT_MS = ms; }

export async function mailRequest(
  url: string,
  init: { method?: string; headers?: Record<string, string>; body?: string } = {},
): Promise<unknown> {
  if (!isMailEnabled()) throw new Error('Mail is disabled. Set MAIL_ENABLED=true in .env to turn on the mail module.');
  const host = assertAllowedUrl(url).hostname;
  const f: FetchLike = _fetch ?? (globalThis.fetch as unknown as FetchLike);
  let res: Awaited<ReturnType<FetchLike>>;
  let text: string;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), MAIL_TIMEOUT_MS);
  try {
    res = await f(url, { ...init, signal: ctrl.signal });
    text = await res.text();
  } catch (e: unknown) {
    if (ctrl.signal.aborted) {
      throw new MailHttpError(`${host} did not answer within ${Math.round(MAIL_TIMEOUT_MS / 1000)} seconds. Check your internet connection or firewall and try again.`, 0);
    }
    throw new MailHttpError(`Could not reach ${host}. Check your internet connection and that the region is right.`, 0);
  } finally {
    clearTimeout(timer);
  }
  let body: unknown = null;
  try { body = text ? JSON.parse(quoteLongIntegers(text)) : null; } catch { body = null; }
  if (!res.ok) {
    const desc = extractError(body) ?? `HTTP ${res.status}`;
    throw new MailHttpError(`Zoho request failed (${res.status}): ${desc}`, res.status);
  }
  // Zoho's token endpoint reports some errors with HTTP 200 and an "error" field
  if (body && typeof body === 'object' && 'error' in body && typeof (body as { error: unknown }).error === 'string') {
    throw new MailHttpError(`Zoho error: ${(body as { error: string }).error}`, res.status);
  }
  return body;
}

function extractError(body: unknown): string | null {
  if (!body || typeof body !== 'object') return null;
  const b = body as Record<string, unknown>;
  if (typeof b['error'] === 'string') return b['error'];
  const status = b['status'] as Record<string, unknown> | undefined;
  if (status && typeof status['description'] === 'string') return status['description'];
  const data = b['data'] as Record<string, unknown> | undefined;
  if (data && typeof data['errorCode'] === 'string') return data['errorCode'];
  return null;
}

/**
 * Zoho ids are 64-bit integers, past Number.MAX_SAFE_INTEGER. Quote any long
 * integer literal before JSON.parse so ids survive as exact strings.
 */
export function quoteLongIntegers(json: string): string {
  return json.replace(/([:\[,]\s*)(-?\d{16,})(?=\s*[,\]}])/g, '$1"$2"');
}

/** Ids for a request body, emitted as raw JSON numbers without precision loss. */
export function idList(ids: string[]): string {
  for (const id of ids) {
    if (!/^\d{1,25}$/.test(id)) throw new Error(`Invalid id "${id.slice(0, 40)}"`);
  }
  return `[${ids.join(',')}]`;
}
