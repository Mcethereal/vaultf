/**
 * VaultF crypto layer
 *
 * Key derivation  : Argon2id via hash-wasm (WebAssembly — no native compilation)
 * Field encryption: XSalsa20-Poly1305 via libsodium-wrappers-sumo (WebAssembly)
 *
 * The derived key lives ONLY in the in-memory VaultSession.
 * It is zeroed (Uint8Array filled with 0) when the vault locks.
 */

import { argon2id } from 'hash-wasm';
import sodium from 'libsodium-wrappers-sumo';
import { randomBytes } from 'node:crypto';

export const SALT_BYTES = 32;

// ─── Argon2id parameters ─────────────────────────────────────────────────────
// OWASP recommended minimum: m=65536 (64 MiB), t=3, p=1
const ARGON2_MEMORY      = 65536; // KiB
const ARGON2_ITERATIONS  = 3;
const ARGON2_PARALLELISM = 1;
const KEY_BYTES          = 32;

// ─── Salt ────────────────────────────────────────────────────────────────────

/** Generate a fresh 32-byte random salt (called once at vault init). */
export function generateSalt(): Buffer {
  return randomBytes(SALT_BYTES);
}

// ─── Key derivation ──────────────────────────────────────────────────────────

/**
 * Derive a 32-byte encryption key from the master passphrase + salt.
 * Uses hash-wasm's Argon2id — pure WebAssembly, no node-gyp required.
 */
export async function deriveKey(passphrase: string, salt: Buffer): Promise<Uint8Array> {
  const hex = await argon2id({
    password:    passphrase,
    salt:        salt,
    parallelism: ARGON2_PARALLELISM,
    iterations:  ARGON2_ITERATIONS,
    memorySize:  ARGON2_MEMORY,
    hashLength:  KEY_BYTES,
    outputType:  'hex',
  });
  return Uint8Array.from(Buffer.from(hex, 'hex'));
}

/** Zero out a key buffer so it cannot be read from memory after lock. */
export function zeroKey(key: Uint8Array): void {
  key.fill(0);
}

// ─── Field encryption ────────────────────────────────────────────────────────

await sodium.ready;

/**
 * Encrypt a plaintext string.
 * Returns base64(nonce || ciphertext) — safe to store in SQLite TEXT column.
 */
export function encryptField(plaintext: string, key: Uint8Array): string {
  const nonce    = sodium.randombytes_buf(sodium.crypto_secretbox_NONCEBYTES);
  const msgBytes = sodium.from_string(plaintext);
  const cipher   = sodium.crypto_secretbox_easy(msgBytes, nonce, key);
  const combined = new Uint8Array(nonce.length + cipher.length);
  combined.set(nonce, 0);
  combined.set(cipher, nonce.length);
  return Buffer.from(combined).toString('base64');
}

/**
 * Decrypt a base64(nonce || ciphertext) string.
 * Throws if the key is wrong or the data is tampered.
 */
export function decryptField(stored: string, key: Uint8Array): string {
  const combined = Buffer.from(stored, 'base64');
  const nonceLen = sodium.crypto_secretbox_NONCEBYTES;
  if (combined.length < nonceLen + sodium.crypto_secretbox_MACBYTES) {
    throw new Error('Ciphertext too short');
  }
  const nonce     = combined.subarray(0, nonceLen);
  const cipher    = combined.subarray(nonceLen);
  const decrypted = sodium.crypto_secretbox_open_easy(cipher, nonce, key);
  if (!decrypted) throw new Error('Decryption failed — wrong key or tampered data');
  return sodium.to_string(decrypted);
}

// ─── Verification blob ───────────────────────────────────────────────────────

const VERIFY_PLAINTEXT = 'vaultf-v1-verify';

export function createVerifyBlob(key: Uint8Array): string {
  return encryptField(VERIFY_PLAINTEXT, key);
}

export function verifyKey(blob: string, key: Uint8Array): boolean {
  try { return decryptField(blob, key) === VERIFY_PLAINTEXT; }
  catch { return false; }
}

// ─── Backup encryption ───────────────────────────────────────────────────────

export function encryptBackup(data: Buffer, key: Uint8Array): Buffer {
  const nonce    = sodium.randombytes_buf(sodium.crypto_secretbox_NONCEBYTES);
  const cipher   = sodium.crypto_secretbox_easy(new Uint8Array(data), nonce, key);
  const combined = new Uint8Array(nonce.length + cipher.length);
  combined.set(nonce, 0);
  combined.set(cipher, nonce.length);
  return Buffer.from(combined);
}

export function decryptBackup(data: Buffer, key: Uint8Array): Buffer {
  const nonceLen = sodium.crypto_secretbox_NONCEBYTES;
  const nonce    = data.subarray(0, nonceLen);
  const cipher   = data.subarray(nonceLen);
  const plain    = sodium.crypto_secretbox_open_easy(new Uint8Array(cipher), nonce, key);
  if (!plain) throw new Error('Backup decryption failed — wrong key or corrupted file');
  return Buffer.from(plain);
}
