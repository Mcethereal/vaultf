/**
 * Host allowlist for vault-proxied calls. Pure functions, no I/O.
 */
import type { ApiAccessConfig, ApiAuthPlacement } from './types.js';

const HOST_RE = /^(\*\.)?([a-z0-9-]+\.)*[a-z0-9-]+(:\d{1,5})?$/;
const HEADER_NAME_RE = /^[A-Za-z0-9!#$%&'*+.^_`|~-]+$/;

/** Headers an agent may never set on a proxied call, whatever the config. */
const FORBIDDEN_AGENT_HEADERS = new Set([
  'authorization', 'proxy-authorization', 'cookie', 'host', 'connection',
  'content-length', 'transfer-encoding', 'te', 'upgrade', 'keep-alive', 'trailer',
  'x-api-key', 'x-goog-api-key', 'api-key',
]);

interface HostEntry { scheme: 'https' | 'http'; host: string; wildcard: boolean; port: string | null }

/** Parses and checks one allowlist entry. Throws with a readable message when it is not valid. */
export function parseHostEntry(raw: string): HostEntry {
  let s = raw.trim().toLowerCase();
  let scheme: 'https' | 'http' = 'https';
  if (s.startsWith('https://')) s = s.slice(8);
  else if (s.startsWith('http://')) { scheme = 'http'; s = s.slice(7); }
  s = s.replace(/\/+$/, '');
  if (!s) throw new Error('Empty host');
  if (s.includes('/') || s.includes('@') || s.includes('?') || s.includes('#')) {
    throw new Error(`"${raw}" must be a host name only (no path), e.g. api.example.com`);
  }
  if (!HOST_RE.test(s)) throw new Error(`"${raw}" is not a valid host name`);
  const wildcard = s.startsWith('*.');
  let host = wildcard ? s.slice(2) : s;
  let port: string | null = null;
  const m = /^(.*):(\d+)$/.exec(host);
  if (m) { host = m[1]!; port = m[2]!; }
  // "*.com" would allow a whole TLD
  if (wildcard && !host.includes('.')) throw new Error(`"${raw}" is too broad: name at least a domain, e.g. *.example.com`);
  return { scheme, host, wildcard, port };
}

export function normalizeHosts(list: string[]): string[] {
  const out: string[] = [];
  for (const raw of list) {
    if (!raw.trim()) continue;
    const e = parseHostEntry(raw);
    const text = `${e.scheme === 'http' ? 'http://' : ''}${e.wildcard ? '*.' : ''}${e.host}${e.port ? `:${e.port}` : ''}`;
    if (!out.includes(text)) out.push(text);
  }
  return out;
}

/** True when `url` may receive the secret under this allowlist. */
export function isUrlAllowed(url: URL, hosts: string[]): boolean {
  if (url.username || url.password) return false;
  const scheme = url.protocol === 'https:' ? 'https' : url.protocol === 'http:' ? 'http' : null;
  if (!scheme) return false;
  const host = url.hostname.toLowerCase().replace(/\.$/, '');
  const port = url.port || null;
  for (const raw of hosts) {
    let e: HostEntry;
    try { e = parseHostEntry(raw); } catch { continue; }
    if (e.scheme !== scheme) continue;
    if ((e.port ?? null) !== port) continue;
    if (e.wildcard ? host.endsWith(`.${e.host}`) : host === e.host) return true;
  }
  return false;
}

export function validateAuth(auth: ApiAuthPlacement): ApiAuthPlacement {
  if (auth.in === 'header') {
    const name = String(auth.name ?? '').trim();
    if (!HEADER_NAME_RE.test(name)) throw new Error('Header name is not valid');
    const format = String(auth.format ?? '').trim() || '{secret}';
    if (!/\{secret\}|\{secret2\}|\{basic\}/.test(format)) throw new Error('Header value must contain {secret} (typed literally, not the key itself). VaultF puts the key in for you.');
    if (/[\r\n]/.test(format)) throw new Error('Header format must be one line');
    return { in: 'header', name, format };
  }
  if (auth.in === 'query') {
    const name = String(auth.name ?? '').trim();
    if (!/^[A-Za-z0-9_.-]+$/.test(name)) throw new Error('Query parameter name is not valid');
    return { in: 'query', name };
  }
  throw new Error('auth.in must be "header" or "query"');
}

/** Checks and normalises an owner-supplied config. */
export function validateConfig(input: unknown): ApiAccessConfig {
  const c = (input ?? {}) as Partial<ApiAccessConfig>;
  if (!Array.isArray(c.hosts)) throw new Error('hosts must be a list');
  const hosts = normalizeHosts(c.hosts.map(String));
  if (!hosts.length) throw new Error('Add at least one allowed host');
  if (!c.auth || typeof c.auth !== 'object') throw new Error('auth is required');
  return { hosts, auth: validateAuth(c.auth) };
}

/** Returns the agent-supplied header names that are refused, lower-cased. */
export function refusedHeaders(headers: Record<string, string>, auth: ApiAuthPlacement): string[] {
  const bad: string[] = [];
  for (const k of Object.keys(headers)) {
    const n = k.toLowerCase();
    if (!HEADER_NAME_RE.test(k)) { bad.push(k); continue; }
    if (FORBIDDEN_AGENT_HEADERS.has(n) || n.startsWith('proxy-') || (auth.in === 'header' && n === auth.name.toLowerCase())) bad.push(k);
  }
  return bad;
}
