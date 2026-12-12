import { describe, it, expect } from 'vitest';
import { generateSalt, deriveKey, encryptField, decryptField, verifyKey, createVerifyBlob, zeroKey } from '../src/server/crypto.js';

describe('crypto round-trip', () => {
  it('encrypts and decrypts a field correctly', async () => {
    const salt = generateSalt();
    const key  = await deriveKey('correct-horse-battery-staple', salt);
    const plain = 'my-cloudflare-token-abc123';
    const stored = encryptField(plain, key);
    expect(stored).not.toContain(plain);
    expect(decryptField(stored, key)).toBe(plain);
  });

  it('two encryptions of the same value produce different ciphertexts', async () => {
    const salt = generateSalt();
    const key  = await deriveKey('passphrase', salt);
    const a = encryptField('same-value', key);
    const b = encryptField('same-value', key);
    expect(a).not.toBe(b);
  });

  it('decryption fails with the wrong key', async () => {
    const salt  = generateSalt();
    const key1  = await deriveKey('correct', salt);
    const key2  = await deriveKey('wrong',   salt);
    const stored = encryptField('secret', key1);
    expect(() => decryptField(stored, key2)).toThrow();
  });

  it('decryption fails with tampered ciphertext', async () => {
    const salt   = generateSalt();
    const key    = await deriveKey('passphrase', salt);
    const stored = encryptField('secret', key);
    const bytes  = Buffer.from(stored, 'base64');
    bytes[bytes.length - 1] ^= 0xff; // flip last byte
    expect(() => decryptField(bytes.toString('base64'), key)).toThrow();
  });

  it('verify blob confirms correct passphrase', async () => {
    const salt = generateSalt();
    const key  = await deriveKey('my-passphrase', salt);
    const blob = createVerifyBlob(key);
    expect(verifyKey(blob, key)).toBe(true);
  });

  it('verify blob rejects wrong passphrase', async () => {
    const salt     = generateSalt();
    const rightKey = await deriveKey('right', salt);
    const wrongKey = await deriveKey('wrong', salt);
    const blob     = createVerifyBlob(rightKey);
    expect(verifyKey(blob, wrongKey)).toBe(false);
  });

  it('zeroed key cannot decrypt', async () => {
    const salt   = generateSalt();
    const key    = await deriveKey('passphrase', salt);
    const stored = encryptField('secret', key);
    zeroKey(key);
    expect(() => decryptField(stored, key)).toThrow();
  });
});
