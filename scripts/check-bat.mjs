#!/usr/bin/env node
/**
 * cmd.exe closes a .bat instantly if it has non-ASCII bytes or LF-only line
 * endings. Fail CI before that ships.
 */
import { readFileSync, readdirSync } from 'node:fs';

let bad = 0;
for (const f of readdirSync('.').filter(n => n.toLowerCase().endsWith('.bat'))) {
  const buf = readFileSync(f);
  const nonAscii = buf.findIndex(b => b > 0x7f);
  if (nonAscii !== -1) { console.error(`${f}: non-ASCII byte at offset ${nonAscii}`); bad++; }
  for (let i = 0; i < buf.length; i++) {
    if (buf[i] === 0x0a && buf[i - 1] !== 0x0d) { console.error(`${f}: LF without CR near byte ${i}`); bad++; break; }
  }
}
if (bad) process.exit(1);
console.log('.bat files: ASCII + CRLF');
