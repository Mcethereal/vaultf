/**
 * Removes a credential from anything that leaves the server: response bodies,
 * response headers, error text and audit labels. Runs on top of the generic
 * pattern redaction in src/shared/redact.ts.
 */
import { redactText } from '../shared/redact.js';

export const SECRET_MASK = '[vaultf:redacted]';

/** Every form a secret may take on the wire: raw, URL-encoded, base64, base64url. */
export function secretVariants(values: Array<string | undefined | null>): string[] {
  const out = new Set<string>();
  for (const v of values) {
    if (!v || v.length < 4) continue;
    out.add(v);
    out.add(encodeURIComponent(v));
    out.add(encodeURIComponent(v).replace(/%20/g, '+'));
    const b64 = Buffer.from(v, 'utf8').toString('base64');
    out.add(b64);
    out.add(b64.replace(/=+$/, ''));
    out.add(b64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''));
    out.add(JSON.stringify(v).slice(1, -1));
  }
  // Longest first, so a variant that contains another is masked whole
  return [...out].filter((s) => s.length >= 4).sort((a, b) => b.length - a.length);
}

/** Replaces every occurrence of any variant. Case-sensitive, exact. */
export function scrubSecrets(text: string, variants: string[]): string {
  let out = text;
  for (const v of variants) {
    if (out.includes(v)) out = out.split(v).join(SECRET_MASK);
  }
  return out;
}

/** For error text and audit labels: exact scrub plus the generic patterns. */
export function scrubError(text: string, variants: string[]): string {
  return redactText(scrubSecrets(text, variants));
}
