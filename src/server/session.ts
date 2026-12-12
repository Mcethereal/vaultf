/**
 * In-memory vault session.
 * Holds the derived key and session token.
 * Zeroes the key on lock.
 */

import { randomBytes } from 'node:crypto';
import { mkdirSync, writeFileSync, rmSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { zeroKey } from './crypto.js';
import { getSessionsDir } from './paths.js';

interface Session {
  key: Uint8Array;
  token: string;          // 256-bit hex token written to sessions/
  unlockedAt: number;
  autoLockAt: number;
  autoLockTimer: ReturnType<typeof setTimeout> | null;
}

let _session: Session | null = null;

// Modules that keep derived in-memory state (e.g. mail access tokens) register
// here so that state is dropped the moment the vault locks.
const _lockListeners = new Set<() => void>();

export function onLock(listener: () => void): () => void {
  _lockListeners.add(listener);
  return () => _lockListeners.delete(listener);
}

export function isLocked(): boolean {
  return _session === null;
}

export function getKey(): Uint8Array {
  if (!_session) throw new Error('Vault is locked');
  return _session.key;
}

export function getSessionToken(): string {
  if (!_session) throw new Error('Vault is locked');
  return _session.token;
}

export function getSessionStatus() {
  if (!_session) return { locked: true, unlockedAt: null, autoLockAt: null };
  return {
    locked: false,
    unlockedAt: _session.unlockedAt,
    autoLockAt: _session.autoLockAt,
  };
}

/** Called by auth.ts after passphrase verification succeeds. */
export function createSession(key: Uint8Array, autoLockMinutes: number): string {
  if (_session) lockVault(); // clear any prior session

  const token = randomBytes(32).toString('hex');
  const now = Date.now();
  const autoLockMs = autoLockMinutes * 60 * 1000;

  const timer = setTimeout(() => {
    lockVault();
  }, autoLockMs);

  // Don't block process exit on this timer
  if (timer.unref) timer.unref();

  _session = {
    key,
    token,
    unlockedAt: now,
    autoLockAt: now + autoLockMs,
    autoLockTimer: timer,
  };

  // Write session token file for agents to pick up
  const dir = getSessionsDir();
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'current.token'), token, { mode: 0o600 });

  return token;
}

/** Resets the auto-lock timer on activity. */
export function touchSession(autoLockMinutes: number): void {
  if (!_session) return;
  if (_session.autoLockTimer) clearTimeout(_session.autoLockTimer);
  const autoLockMs = autoLockMinutes * 60 * 1000;
  const now = Date.now();
  _session.autoLockAt = now + autoLockMs;
  _session.autoLockTimer = setTimeout(() => lockVault(), autoLockMs);
  if (_session.autoLockTimer.unref) _session.autoLockTimer.unref();
}

export function lockVault(): void {
  if (!_session) return;
  if (_session.autoLockTimer) clearTimeout(_session.autoLockTimer);
  zeroKey(_session.key);
  _session = null;

  for (const listener of _lockListeners) {
    try { listener(); } catch { /* best-effort */ }
  }

  // Remove all session token files
  const dir = getSessionsDir();
  try {
    const files = readdirSync(dir);
    for (const f of files) rmSync(join(dir, f), { force: true });
  } catch {
    // best-effort
  }
}
