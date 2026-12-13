/**
 * .env parser for the "Import .env" action.
 *
 * Supports:
 *   KEY=value            plain values, trimmed
 *   export KEY=value     the shell "export" prefix
 *   KEY="..."            double quotes, may span lines; \n \r \t \" \\ are expanded
 *   KEY='...'            single quotes, may span lines; taken literally
 *   KEY=`...`            backticks, may span lines; taken literally
 *   KEY=value # note     an inline comment outside quotes (the # must follow whitespace,
 *                        so values like pass#word or https://x/#frag stay intact)
 *   blank lines and # comment lines
 *
 * A malformed line is reported with its line number and parsing carries on with
 * the next line, so one bad line never fails the whole file.
 *
 * Problems never carry the line's text, only its number and (when it could be
 * read) the key name: a broken line can still hold a secret.
 */

export interface DotenvEntry {
  key: string;
  value: string;
  /** 1-based line where the entry starts. */
  line: number;
}

export interface DotenvProblem {
  line: number;
  key?: string;
  severity: 'error' | 'warning';
  message: string;
}

export interface DotenvResult {
  /** One entry per key; when a key repeats, the last one wins (as in dotenv). */
  entries: DotenvEntry[];
  problems: DotenvProblem[];
}

const KEY_RE = /^[A-Za-z_][A-Za-z0-9_.-]*$/;

export function parseDotenv(text: string): DotenvResult {
  const src = text.replace(/^﻿/, '').replace(/\r\n?/g, '\n');
  const lines = src.split('\n');
  const problems: DotenvProblem[] = [];
  const byKey = new Map<string, DotenvEntry>();

  let i = 0;
  while (i < lines.length) {
    const lineNo = i + 1;
    const raw = lines[i]!;
    i++;
    const trimmed = raw.trim();
    if (trimmed === '' || trimmed.startsWith('#')) continue;

    let rest = trimmed;
    if (/^export\s+/.test(rest)) rest = rest.replace(/^export\s+/, '');

    const eq = rest.indexOf('=');
    if (eq === -1) {
      problems.push({ line: lineNo, severity: 'error', message: 'No "=" on this line' });
      continue;
    }
    const key = rest.slice(0, eq).trim();
    if (!KEY_RE.test(key)) {
      problems.push({ line: lineNo, severity: 'error', message: key ? 'Invalid key name' : 'Missing key name' });
      continue;
    }

    let valuePart = rest.slice(eq + 1).replace(/^[ \t]+/, '');
    let value: string;
    const q = valuePart[0];

    if (q === '"' || q === "'" || q === '`') {
      // Quoted: find the closing quote, possibly on a later line
      let body = valuePart.slice(1);
      let close = findClose(body, q);
      let consumed = 0;
      while (close === -1 && i + consumed < lines.length) {
        body += '\n' + lines[i + consumed]!;
        consumed++;
        close = findClose(body, q);
      }
      if (close === -1) {
        problems.push({ line: lineNo, key, severity: 'error', message: `Unclosed ${q === '"' ? 'double' : q === "'" ? 'single' : 'back'} quote` });
        continue; // resume at the next line, so the rest of the file still parses
      }
      const after = body.slice(close + 1).trim();
      if (after !== '' && !after.startsWith('#')) {
        problems.push({ line: lineNo, key, severity: 'error', message: 'Unexpected text after the closing quote' });
        continue; // resume at the next line
      }
      i += consumed;
      const inner = body.slice(0, close);
      value = q === '"' ? unescapeDouble(inner) : inner;
    } else {
      // Unquoted: an inline comment starts at a # that follows whitespace
      const hash = valuePart.search(/(^|[ \t])#/);
      if (hash !== -1) valuePart = valuePart.slice(0, hash);
      value = valuePart.trim();
    }

    const prev = byKey.get(key);
    if (prev) {
      problems.push({ line: prev.line, key, severity: 'warning', message: `Repeated on line ${lineNo}; the later value is used` });
      byKey.delete(key); // re-insert so the order follows the winning line
    }
    byKey.set(key, { key, value, line: lineNo });
  }

  problems.sort((a, b) => a.line - b.line);
  return { entries: [...byKey.values()], problems };
}

/** Index of the first unescaped closing quote, or -1. */
function findClose(s: string, q: string): number {
  for (let j = 0; j < s.length; j++) {
    const c = s[j];
    if (c === '\\' && q === '"') { j++; continue; }
    if (c === q) return j;
  }
  return -1;
}

function unescapeDouble(s: string): string {
  return s.replace(/\\(.)/gs, (_m, c: string) => {
    switch (c) {
      case 'n': return '\n';
      case 'r': return '\r';
      case 't': return '\t';
      case '"': return '"';
      case '\\': return '\\';
      default: return '\\' + c;
    }
  });
}

/** A masked preview of a value: never the whole value, only a hint of its shape. */
export function maskValue(value: string): string {
  const n = [...value].length;
  if (n === 0) return '(empty)';
  // Show the last 2 characters only when the value is long enough that they reveal little
  const tail = n >= 16 ? [...value].slice(-2).join('') : '';
  return `${'•'.repeat(8)}${tail}`;
}

/** Profile name suggested by a file name: "platform-prod.env" -> "platform-prod", ".env.local" -> "env.local". */
export function profileNameFromFile(fileName: string): string {
  const base = fileName.split(/[\\/]/).pop() ?? fileName;
  let name = base.replace(/\.env$/i, '').replace(/^\./, '');
  if (!name) name = 'env';
  return name.slice(0, 48);
}
