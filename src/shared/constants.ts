import { randomBytes } from 'node:crypto';

export const APP_NAME = 'Vault_F';
export const APP_VERSION = '0.1.0';
export const DEFAULT_PORT = 47123;
export const DEFAULT_IDLE_MINUTES = 15;

/** Hard input bounds. Every value that crosses a trust boundary is checked against these. */
export const LIMITS = {
  profileName: 64,
  description: 512,
  secretName: 128,
  username: 320,
  url: 2048,
  secretValue: 8 * 1024,
  notes: 256 * 1024,
  envName: 64,
  mcpName: 64,
  command: 512,
  arg: 1024,
  argCount: 64,
  envCount: 32,
  bodyBytes: 1024 * 1024,
  filter: 64,
  passphraseMin: 12,
  passphraseMax: 512,
  auditPage: 500,
  auditExport: 50_000,
} as const;

export const RATE = {
  readsPerMinute: 30,
  burst: 10,
} as const;

export const LOCKOUT = {
  threshold: 5,
  firstMs: 60_000,
  factor: 2,
  maxMs: 15 * 60_000,
} as const;

export const PROFILE_NAME_RE = /^[a-z0-9][a-z0-9_-]{1,63}$/;

export function nowIso(): string {
  return new Date().toISOString();
}

export function newId(prefix: string): string {
  return `${prefix}_${randomBytes(12).toString('base64url')}`;
}
