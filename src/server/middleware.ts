/**
 * Express middleware: auth guards, rate limiting, CSP, loopback enforcement.
 */

import type { Request, Response, NextFunction } from 'express';
import { verifyUiToken, verifyAgentToken, type AgentClaims } from './auth.js';
import { isLocked } from './session.js';

// ─── Extend Express Request ───────────────────────────────────────────────────

declare global {
  namespace Express {
    interface Request {
      agentClaims?: AgentClaims;
      callerIp: string;
    }
  }
}

// ─── Loopback enforcement ─────────────────────────────────────────────────────

export function loopbackOnly(req: Request, res: Response, next: NextFunction): void {
  const ip = req.socket.remoteAddress ?? '';
  if (ip !== '127.0.0.1' && ip !== '::1' && ip !== '::ffff:127.0.0.1') {
    res.status(403).json({ ok: false, error: 'Remote access not allowed' });
    return;
  }
  req.callerIp = '127.0.0.1';
  next();
}

// ─── Host header check (DNS rebinding) ────────────────────────────────────────
// A web page on evil.example can point its DNS at 127.0.0.1 and then talk to
// this server from the browser as a "same-origin" request. Such requests carry
// the attacker's hostname in Host, so only loopback names are accepted.

const ALLOWED_HOSTNAMES = new Set(['127.0.0.1', 'localhost', '[::1]']);

export function loopbackHostOnly(req: Request, res: Response, next: NextFunction): void {
  const host = (req.headers.host ?? '').toLowerCase();
  const hostname = host.startsWith('[') ? host.slice(0, host.indexOf(']') + 1) : host.split(':')[0];
  if (!hostname || !ALLOWED_HOSTNAMES.has(hostname)) {
    res.status(421).json({ ok: false, error: 'Unexpected Host header' });
    return;
  }
  next();
}

// ─── CSP / security headers ───────────────────────────────────────────────────

export function securityHeaders(_req: Request, res: Response, next: NextFunction): void {
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; connect-src 'self'; img-src 'self' data:; font-src 'self';",
  );
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'no-referrer');
  next();
}

// ─── Rate limiter for /api/unlock ─────────────────────────────────────────────
// Since all traffic is loopback, we rate-limit by a process-level counter
// rather than by IP (every IP is 127.0.0.1).

interface UnlockRecord { count: number; firstAttempt: number; lockedUntil: number; }
const unlockRecord: UnlockRecord = { count: 0, firstAttempt: 0, lockedUntil: 0 };
const MAX_ATTEMPTS = 5;
const LOCKOUT_MS   = 15 * 60 * 1000; // 15 minutes
const WINDOW_MS    =       60 * 1000; // 1 minute sliding window

export function unlockRateLimit(req: Request, res: Response, next: NextFunction): void {
  const now = Date.now();

  // Currently locked out?
  if (unlockRecord.lockedUntil > now) {
    const wait = Math.ceil((unlockRecord.lockedUntil - now) / 1000);
    res.status(429).json({ ok: false, error: `Too many failed attempts. Try again in ${wait}s.`, code: 'RATE_LIMITED' });
    return;
  }

  // Reset window if the sliding window has passed
  if (now - unlockRecord.firstAttempt > WINDOW_MS) {
    unlockRecord.count = 0;
    unlockRecord.firstAttempt = now;
  }

  next();
}

export function recordUnlockFailure(_ip: string): void {
  const now = Date.now();
  if (unlockRecord.count === 0) unlockRecord.firstAttempt = now;
  unlockRecord.count++;
  if (unlockRecord.count >= MAX_ATTEMPTS) {
    unlockRecord.lockedUntil = now + LOCKOUT_MS;
    unlockRecord.count = 0;
  }
}

export function clearUnlockFailures(_ip: string): void {
  unlockRecord.count = 0;
  unlockRecord.firstAttempt = 0;
  unlockRecord.lockedUntil = 0;
}

// ─── UI auth guard ────────────────────────────────────────────────────────────

export function requireUiAuth(req: Request, res: Response, next: NextFunction): void {
  if (isLocked()) {
    res.status(401).json({ ok: false, error: 'Vault is locked', code: 'LOCKED' });
    return;
  }
  const header = req.headers.authorization;
  const token = header?.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token || !verifyUiToken(token)) {
    res.status(401).json({ ok: false, error: 'Unauthorized' });
    return;
  }
  next();
}

// ─── Agent auth guard ─────────────────────────────────────────────────────────

export function requireAgentAuth(req: Request, res: Response, next: NextFunction): void {
  if (isLocked()) {
    res.status(401).json({ ok: false, error: 'Vault is locked', code: 'LOCKED' });
    return;
  }
  const header = req.headers.authorization;
  const token = header?.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) {
    res.status(401).json({ ok: false, error: 'Missing agent token' });
    return;
  }
  verifyAgentToken(token)
    .then((claims) => {
      req.agentClaims = claims;
      next();
    })
    .catch(() => {
      res.status(401).json({ ok: false, error: 'Invalid or expired agent token' });
    });
}

/** Checks agent can access a specific profile. */
export function requireProfileAccess(profileId: string) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const claims = req.agentClaims;
    if (!claims) { res.status(401).json({ ok: false, error: 'Unauthorized' }); return; }
    if (!claims.profiles.includes(profileId)) {
      res.status(403).json({ ok: false, error: `Agent not authorized for profile "${profileId}"` });
      return;
    }
    next();
  };
}
