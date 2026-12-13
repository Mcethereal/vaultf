/**
 * credential_request: an HTTP call made by VaultF on an agent's behalf, with a
 * stored credential injected server-side.
 *
 * Rules, in order:
 *   1. The agent's token must cover the credential's profile.
 *   2. The owner must have set API access (host allowlist + auth placement)
 *      on the credential. Without it the credential cannot be used this way.
 *   3. The owner must have approved this agent for this credential. The first
 *      request saves a pending approval and is refused.
 *   4. The URL (and every redirect hop) must be on the allowlist. A redirect
 *      to any other host is refused and the secret is not sent there.
 *   5. The secret, in every encoding, is scrubbed from what comes back: body,
 *      headers, error text and the audit label.
 */
import { mkdirSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { homedir } from 'node:os';
import { listProfiles } from '../server/profiles.js';
import { listSecrets, getSecret } from '../server/secrets.js';
import { writeAudit } from '../server/audit.js';
import { publish } from '../server/events.js';
import type { AgentClaims } from '../server/auth.js';
import type { Secret, AuditAction } from '../shared/types.js';
import type { ApiAccessConfig } from './types.js';
import { isUrlAllowed, refusedHeaders } from './hosts.js';
import { secretVariants, scrubSecrets, scrubError } from './redact.js';
import { findGrant, requestGrant, markGrantUsed } from './grants.js';

export const METHODS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD'] as const;
export type Method = typeof METHODS[number];
export type ImageMode = 'both' | 'inline' | 'file' | 'none';

export interface CredentialRequestInput {
  credential: string;
  profile_id?: string | undefined;
  method: Method;
  url: string;
  headers?: Record<string, string> | undefined;
  json?: unknown;
  body?: string | undefined;
  images?: ImageMode | undefined;
  save_as?: string | undefined;
  max_chars?: number | undefined;
  timeout_ms?: number | undefined;
}

export interface OutputImage { index: number; mime: string; bytes: number; path?: string; inline: boolean; data?: string }
export interface OutputFile { mime: string; bytes: number; path: string }

export interface CredentialRequestResult {
  ok: boolean;
  status: number;
  url: string;
  headers: Record<string, string>;
  body?: string;
  truncated?: boolean;
  images: OutputImage[];
  files: OutputFile[];
  notes: string[];
}

/** A refusal or failure. `message` is already scrubbed and safe to show. */
export class CredentialRequestError extends Error {
  constructor(message: string, readonly code: 'not_found' | 'forbidden' | 'not_configured' | 'pending' | 'denied' | 'host' | 'bad_request' | 'network') {
    super(message);
  }
}

const MAX_RESPONSE_BYTES = 40 * 1024 * 1024;
/** Decoded bytes; base64 of this stays under the 5 MB image limit most clients use. */
const INLINE_IMAGE_MAX = 3_700_000;
const DEFAULT_MAX_CHARS = 100_000;
const MAX_REDIRECTS = 3;
const SAFE_RESPONSE_HEADERS = /^(content-type|content-length|retry-after|x-request-id|request-id|x-ratelimit-[a-z-]+|ratelimit-[a-z-]+|location|etag|last-modified|date)$/i;

let fetchImpl: typeof fetch = (...args) => fetch(...args);
/** Tests only. */
export function setFetchForTests(f: typeof fetch | null): void { fetchImpl = f ?? ((...args) => fetch(...args)); }

export function getOutputDir(): string {
  if (process.env['VAULTF_OUTPUT_DIR']) return process.env['VAULTF_OUTPUT_DIR'];
  return join(homedir(), 'Downloads', 'VaultF');
}

// ─── Credential lookup ───────────────────────────────────────────────────────

/** Finds a credential by id or label within the agent's profiles. */
export function resolveCredential(claims: AgentClaims, ref: string, profileId?: string): Secret {
  const needle = ref.trim();
  if (!needle) throw new CredentialRequestError('credential is required (an id or label from list_accounts).', 'bad_request');
  if (profileId && !claims.profiles.includes(profileId)) {
    throw new CredentialRequestError(`Not authorized for profile "${profileId}".`, 'forbidden');
  }
  const profiles = profileId ? [profileId] : listProfiles().map((p) => p.id).filter((id) => claims.profiles.includes(id));
  const candidates = profiles.flatMap((pid) => listSecrets(pid)).filter((s) => s.category === 'credential' || s.category === 'env');

  const byId = candidates.find((s) => s.id === needle);
  const lower = needle.toLowerCase();
  const exact = candidates.filter((s) => s.label.toLowerCase() === lower);
  const partial = candidates.filter((s) => s.label.toLowerCase().includes(lower));
  const pick = byId ? [byId] : exact.length ? exact : partial;

  if (!pick.length) throw new CredentialRequestError(`No credential matching "${needle}" in your profiles. Use list_accounts to see them.`, 'not_found');
  if (pick.length > 1) {
    const list = pick.slice(0, 10).map((s) => `${s.id} (${s.label}, profile ${s.profile_id})`).join('; ');
    throw new CredentialRequestError(`"${needle}" matches several credentials. Pass one id: ${list}`, 'bad_request');
  }
  const s = getSecret(pick[0]!.id);
  if (!claims.profiles.includes(s.profile_id)) throw new CredentialRequestError(`Not authorized for profile "${s.profile_id}".`, 'forbidden');
  return s;
}

// ─── Request ─────────────────────────────────────────────────────────────────

function authValues(s: Secret, cfg: ApiAccessConfig): { header?: [string, string]; query?: [string, string]; variants: string[] } {
  const secret2 = s.metadata.secret_value ?? '';
  const basic = Buffer.from(`${s.metadata.username ?? ''}:${s.value}`, 'utf8').toString('base64');
  const variants = secretVariants([s.value, secret2, basic]);
  if (cfg.auth.in === 'query') return { query: [cfg.auth.name, s.value], variants };
  const value = cfg.auth.format
    .split('{secret}').join(s.value)
    .split('{secret2}').join(secret2)
    .split('{basic}').join(basic);
  return { header: [cfg.auth.name, value], variants: secretVariants([s.value, secret2, basic, value]) };
}

async function audit(claims: AgentClaims, s: Secret, action: AuditAction, label: string, variants: string[]) {
  await writeAudit({
    profile_id: s.profile_id, item_id: s.id,
    item_label: scrubError(label, variants).slice(0, 240),
    action, caller: claims.agent_name, ip: '127.0.0.1',
  });
}

function describeUrl(u: URL): string {
  return `${u.host}${u.pathname}`;
}

async function readCapped(res: Response): Promise<Buffer> {
  const declared = Number(res.headers.get('content-length') ?? '0');
  if (declared > MAX_RESPONSE_BYTES) throw new CredentialRequestError(`Response is too large (${declared} bytes, limit ${MAX_RESPONSE_BYTES}).`, 'network');
  if (!res.body) return Buffer.alloc(0);
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > MAX_RESPONSE_BYTES) {
      await reader.cancel().catch(() => {});
      throw new CredentialRequestError(`Response is too large (over ${MAX_RESPONSE_BYTES} bytes).`, 'network');
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks);
}

const EXT: Record<string, string> = {
  'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/gif': 'gif', 'image/svg+xml': 'svg',
  'audio/mpeg': 'mp3', 'audio/wav': 'wav', 'audio/ogg': 'ogg', 'application/pdf': 'pdf', 'video/mp4': 'mp4',
};

function saveOutput(buf: Buffer, mime: string, base: string, n: number): string {
  const dir = getOutputDir();
  mkdirSync(dir, { recursive: true });
  const ext = EXT[mime] ?? 'bin';
  const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\..*$/, '').replace('T', '-');
  let name = `${base}-${stamp}${n > 0 ? `-${n + 1}` : ''}.${ext}`;
  let i = 2;
  while (existsSync(join(dir, name))) name = `${base}-${stamp}-${n + 1}-${i++}.${ext}`;
  const path = join(dir, name);
  writeFileSync(path, buf, { flag: 'wx' });
  return path;
}

function safeBaseName(raw?: string): string {
  const s = (raw ?? '').replace(/\.[A-Za-z0-9]{1,5}$/, '').replace(/[^A-Za-z0-9._-]+/g, '-').replace(/^[-.]+|[-.]+$/g, '').slice(0, 60);
  return s || 'vaultf';
}

function isTextual(mime: string): boolean {
  return !mime || mime.startsWith('text/') || /json|xml|javascript|x-www-form-urlencoded|event-stream|yaml|csv/.test(mime);
}

interface FoundImage { mime: string; data: string }

/**
 * Pulls base64 images out of a JSON response (Gemini inlineData / inline_data,
 * OpenAI b64_json) and leaves a short marker in their place.
 */
function extractJsonImages(node: unknown, found: FoundImage[]): unknown {
  if (Array.isArray(node)) return node.map((x) => extractJsonImages(x, found));
  if (!node || typeof node !== 'object') return node;
  const obj = node as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    if ((k === 'inlineData' || k === 'inline_data') && v && typeof v === 'object') {
      const d = v as Record<string, unknown>;
      const mime = String(d['mimeType'] ?? d['mime_type'] ?? '');
      if (typeof d['data'] === 'string' && mime.startsWith('image/')) {
        found.push({ mime, data: d['data'] });
        out[k] = { mimeType: mime, data: `<image #${found.length} returned separately>` };
        continue;
      }
    }
    if (k === 'b64_json' && typeof v === 'string') {
      found.push({ mime: 'image/png', data: v });
      out[k] = `<image #${found.length} returned separately>`;
      continue;
    }
    out[k] = extractJsonImages(v, found);
  }
  return out;
}

export async function credentialRequest(claims: AgentClaims, input: CredentialRequestInput): Promise<CredentialRequestResult> {
  const s = resolveCredential(claims, input.credential, input.profile_id);
  const cfg = s.metadata.api_access;
  const variants = secretVariants([s.value, s.metadata.secret_value]);

  if (!cfg || !cfg.hosts?.length) {
    await audit(claims, s, 'api_denied', 'api: not configured', variants);
    throw new CredentialRequestError(
      `"${s.label}" is not set up for agent API calls. Ask the owner to open VaultF → Credentials → "${s.label}" → Agent API access, add the allowed hosts and how the key is sent, then try again.`,
      'not_configured',
    );
  }

  // Validate the request before asking for approval, so a bad URL does not
  // put a request in front of the owner.
  let url: URL;
  try { url = new URL(input.url); } catch { throw new CredentialRequestError('url is not a valid absolute URL.', 'bad_request'); }
  if (!isUrlAllowed(url, cfg.hosts)) {
    await audit(claims, s, 'api_denied', `api: host ${url.host} not allowed`, variants);
    throw new CredentialRequestError(`Host "${url.host}" is not allowed for "${s.label}". Allowed: ${cfg.hosts.join(', ')}.`, 'host');
  }
  const headersIn = input.headers ?? {};
  const bad = refusedHeaders(headersIn, cfg.auth);
  if (bad.length) throw new CredentialRequestError(`These headers cannot be set by an agent: ${bad.join(', ')}. VaultF adds the credential itself.`, 'bad_request');
  if (cfg.auth.in === 'query' && url.searchParams.has(cfg.auth.name)) {
    throw new CredentialRequestError(`Leave the "${cfg.auth.name}" query parameter out. VaultF adds it.`, 'bad_request');
  }
  if (input.json !== undefined && input.body !== undefined) throw new CredentialRequestError('Pass json or body, not both.', 'bad_request');
  if ((input.method === 'GET' || input.method === 'HEAD') && (input.json !== undefined || input.body !== undefined)) {
    throw new CredentialRequestError(`${input.method} requests cannot have a body.`, 'bad_request');
  }

  // Owner approval, once per agent + credential
  const existing = findGrant(s.id, claims.agent_id);
  const grant = existing ?? requestGrant(s.id, s.profile_id, claims.agent_id, claims.agent_name);
  if (!existing) {
    publish({ type: 'approval', kind: 'api_grant', id: grant.id, agent: claims.agent_name, title: s.label, detail: 'wants to call APIs with' });
  }
  if (grant.status !== 'approved') {
    await audit(claims, s, existing ? 'api_denied' : 'api_grant', existing ? `api: ${grant.status}` : `api: access requested by ${claims.agent_name}`, variants);
    if (grant.status === 'pending') {
      throw new CredentialRequestError(
        `Waiting for the owner. This is the first time "${claims.agent_name}" uses "${s.label}". Ask the owner to approve it in VaultF (Agents → API access requests, or Credentials → "${s.label}"), then call credential_request again. Approval is needed only once.`,
        'pending',
      );
    }
    throw new CredentialRequestError(`The owner has not allowed "${claims.agent_name}" to use "${s.label}".`, 'denied');
  }

  const auth = authValues(s, cfg);
  const allVariants = auth.variants;

  const headers = new Headers();
  for (const [k, v] of Object.entries(headersIn)) headers.set(k, String(v));
  let body: string | undefined;
  if (input.json !== undefined) {
    body = JSON.stringify(input.json);
    if (!headers.has('content-type')) headers.set('content-type', 'application/json');
  } else if (input.body !== undefined) {
    body = input.body;
  }

  const timeout = Math.min(Math.max(input.timeout_ms ?? 90_000, 1_000), 180_000);
  let method: string = input.method;
  let current = url;
  let res: Response | null = null;
  const notes: string[] = [];

  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const target = new URL(current.toString());
    const h = new Headers(headers);
    if (auth.query) target.searchParams.set(auth.query[0], auth.query[1]);
    if (auth.header) h.set(auth.header[0], auth.header[1]);
    try {
      res = await fetchImpl(target, {
        method,
        headers: h,
        ...(body !== undefined ? { body } : {}),
        redirect: 'manual',
        signal: AbortSignal.timeout(timeout),
      });
    } catch (e: unknown) {
      const cause = e instanceof Error && e.cause instanceof Error ? `: ${e.cause.message}` : '';
      const msg = e instanceof Error ? (e.name === 'TimeoutError' ? `timed out after ${timeout} ms` : `${e.message}${cause}`) : 'request failed';
      await audit(claims, s, 'api_denied', `api: ${method} ${describeUrl(current)} failed`, allVariants);
      throw new CredentialRequestError(`Request to ${current.host} failed: ${scrubError(msg, allVariants)}`, 'network');
    }
    if (res.status < 300 || res.status >= 400 || !res.headers.get('location')) break;
    if (hop === MAX_REDIRECTS) throw new CredentialRequestError('Too many redirects.', 'network');

    const loc = res.headers.get('location')!;
    let next: URL;
    try { next = new URL(loc, current); } catch { throw new CredentialRequestError('The server sent a broken redirect.', 'network'); }
    await res.body?.cancel().catch(() => {});
    if (!isUrlAllowed(next, cfg.hosts)) {
      await audit(claims, s, 'api_denied', `api: redirect to ${next.host} refused`, allVariants);
      throw new CredentialRequestError(`The server redirected to "${next.host}", which is not on the allowlist for "${s.label}". VaultF did not follow it.`, 'host');
    }
    if (res.status === 303 || ((res.status === 301 || res.status === 302) && method === 'POST')) {
      method = 'GET';
      body = undefined;
      headers.delete('content-type');
    }
    notes.push(`Redirected to ${describeUrl(next)}`);
    current = next;
  }

  const response = res!;
  markGrantUsed(grant.id);
  await audit(claims, s, 'api_request', `api: ${method} ${describeUrl(current)} -> ${response.status}`, allVariants);

  const outHeaders: Record<string, string> = {};
  response.headers.forEach((v, k) => {
    if (SAFE_RESPONSE_HEADERS.test(k)) outHeaders[k] = scrubSecrets(v, allVariants);
  });

  const result: CredentialRequestResult = {
    ok: response.ok, status: response.status,
    url: scrubSecrets(describeUrl(current), allVariants),
    headers: outHeaders, images: [], files: [], notes,
  };
  if (method === 'HEAD') return result;

  const buf = await readCapped(response);
  const mime = (response.headers.get('content-type') ?? '').split(';')[0]!.trim().toLowerCase();
  const mode: ImageMode = input.images ?? 'both';
  const base = safeBaseName(input.save_as);
  const found: FoundImage[] = [];

  if (mime.startsWith('image/') && mime !== 'image/svg+xml') {
    found.push({ mime, data: buf.toString('base64') });
  } else if (isTextual(mime) || mime === 'image/svg+xml') {
    let text = buf.toString('utf8');
    if (mime.includes('json') || /^\s*[[{]/.test(text)) {
      try {
        const parsed: unknown = JSON.parse(text);
        text = JSON.stringify(extractJsonImages(parsed, found), null, 2);
      } catch { /* not JSON after all */ }
    }
    text = scrubSecrets(text, allVariants);
    const max = Math.min(Math.max(input.max_chars ?? DEFAULT_MAX_CHARS, 1_000), 1_000_000);
    if (text.length > max) {
      result.truncated = true;
      notes.push(`Body cut to ${max} of ${text.length} characters. Pass max_chars for more.`);
      text = text.slice(0, max);
    }
    result.body = text;
  } else {
    const path = saveOutput(buf, mime || 'application/octet-stream', base, 0);
    result.files.push({ mime: mime || 'application/octet-stream', bytes: buf.length, path });
  }

  found.forEach((img, i) => {
    const bytes = Buffer.from(img.data, 'base64');
    const out: OutputImage = { index: i + 1, mime: img.mime, bytes: bytes.length, inline: false };
    if (mode === 'none') { result.images.push(out); return; }
    let wantFile = mode === 'both' || mode === 'file';
    if (mode === 'both' || mode === 'inline') {
      if (bytes.length <= INLINE_IMAGE_MAX) { out.inline = true; out.data = bytes.toString('base64'); }
      else { notes.push(`Image #${i + 1} is ${bytes.length} bytes, too large to return inline; saved to a file instead.`); wantFile = true; }
    }
    if (wantFile) out.path = saveOutput(bytes, img.mime, base, i);
    result.images.push(out);
  });
  if (mode === 'none' && found.length) notes.push(`${found.length} image(s) left out (images: "none").`);

  return result;
}
