/**
 * Redaction helpers. No secret value is ever passed to a log line. These
 * patterns are a second wall: if a value leaks into a message by mistake, it is
 * masked before it reaches a log file, an error body or a stack trace.
 */

const PATTERNS: Array<[RegExp, string]> = [
  [/-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----/g, '[redacted:private-key]'],
  [/\beyJ[A-Za-z0-9_-]{6,}\.[A-Za-z0-9_-]{6,}\.[A-Za-z0-9_-]{6,}\b/g, '[redacted:jwt]'],
  [/\b(?:sk|pk|rk|ghp|gho|ghu|ghs|ghr|github_pat|xox[abprs]|AKIA|ASIA|AIza|shpat|dckr_pat)[-_A-Za-z0-9]{8,}\b/g, '[redacted:token]'],
  [/\b[Bb]earer\s+[A-Za-z0-9._~+/=-]{8,}/g, 'Bearer [redacted]'],
  [/("(?:password|passphrase|token|secret|apiKey|api_key|value|totp|notes)"\s*:\s*)"(?:[^"\\]|\\.)*"/gi, '$1"[redacted]"'],
  [/('(?:password|passphrase|token|secret|apiKey|api_key|value|totp|notes)'\s*:\s*)'(?:[^'\\]|\\.)*'/gi, "$1'[redacted]'"],
  [/((?:password|passphrase|token|secret|api_key|apikey|totp)\s*[=:]\s*)[^\s,;&"'}]+/gi, '$1[redacted]'],
  [/\b[A-Fa-f0-9]{32,}\b/g, '[redacted:hex]'],
  [/\b[A-Za-z0-9+/_-]{48,}={0,2}\b/g, '[redacted:blob]'],
];

export function redactText(input: string): string {
  let out = input;
  for (const [pattern, replacement] of PATTERNS) {
    out = out.replace(pattern, replacement);
  }
  return out;
}

/** JSON-safe, size-limited string for a log line. */
export function safeJson(value: unknown, maxChars = 4000): string {
  let text: string;
  try {
    text = typeof value === 'string' ? value : JSON.stringify(value);
  } catch {
    text = '[unserializable]';
  }
  if (typeof text !== 'string') text = '[unserializable]';
  if (text.length > maxChars) text = `${text.slice(0, maxChars)}...`;
  return redactText(text);
}

/** Redacted copy of an error for logs. Message and stack are both scrubbed. */
export function redactError(err: unknown): { name: string; message: string; stack: string } {
  if (err instanceof Error) {
    return {
      name: err.name,
      message: redactText(err.message),
      stack: redactText(err.stack ?? ''),
    };
  }
  return { name: 'Error', message: redactText(String(err)), stack: '' };
}
