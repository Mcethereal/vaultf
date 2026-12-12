/**
 * Resolves the vault data directory.
 * Windows : %LOCALAPPDATA%\VaultF
 * Others  : ~/.vaultf
 * Override: VAULT_DATA_DIR env var
 */

import { join } from 'node:path';
import { homedir } from 'node:os';

export function getDataDir(): string {
  if (process.env['VAULT_DATA_DIR']) {
    return process.env['VAULT_DATA_DIR'];
  }
  if (process.platform === 'win32' && process.env['LOCALAPPDATA']) {
    return join(process.env['LOCALAPPDATA'], 'VaultF');
  }
  return join(homedir(), '.vaultf');
}

export function getSaltPath(): string {
  return join(getDataDir(), 'salt.bin');
}

export function getAuditLogPath(): string {
  return join(getDataDir(), 'audit.log');
}

export function getSessionsDir(): string {
  return join(getDataDir(), 'sessions');
}
