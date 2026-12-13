/**
 * Regenerates the README graphics in .github/assets/:
 *   banner.svg, architecture.svg, services.svg, logo.svg (+ the UI favicon)
 *
 *   npx tsx scripts/readme-art.ts
 *
 * Everything is drawn from the same logo and provider registry the app uses,
 * so adding a provider to src/shared/providers.ts updates the services wall.
 */
import { writeFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { logoMark } from '../src/ui/logo.js';
import { BRAND_PATHS } from '../src/ui/brands.js';
import { PROVIDERS, getProvider } from '../src/shared/providers.js';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const out = (f: string) => resolve(root, '.github/assets', f);
const FONT = `font-family="Segoe UI, Inter, -apple-system, Helvetica, Arial, sans-serif"`;
const MONO = `font-family="ui-monospace, Cascadia Code, Menlo, Consolas, monospace"`;

function tile(id: string, x: number, y: number, s = 46): string {
  const p = getProvider(id)!;
  const d = BRAND_PATHS[id];
  const k = (s * 0.52) / 24;
  const inner = d
    ? `<path d="${d}" fill="${p.color}" transform="translate(${((s - 24 * k) / 2).toFixed(2)} ${((s - 24 * k) / 2).toFixed(2)}) scale(${k.toFixed(4)})"/>`
    : `<text x="${s / 2}" y="${s / 2 + 5}" text-anchor="middle" ${FONT} font-size="${Math.round(s * 0.3)}" font-weight="800" fill="${p.color}">${p.mono ?? p.name.slice(0, 2)}</text>`;
  return `<g transform="translate(${x} ${y})"><rect width="${s}" height="${s}" rx="${Math.round(s * 0.26)}" fill="${p.color}" fill-opacity=".14" stroke="${p.color}" stroke-opacity=".45"/>${inner}</g>`;
}

function frame(w: number, h: number, body: string, label: string): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" role="img" aria-label="${label}">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="${w}" y2="${h}" gradientUnits="userSpaceOnUse">
      <stop stop-color="#0B0D17"/><stop offset=".6" stop-color="#121433"/><stop offset="1" stop-color="#0A1F2B"/>
    </linearGradient>
    <pattern id="dots" width="24" height="24" patternUnits="userSpaceOnUse"><circle cx="1" cy="1" r="1" fill="#fff" fill-opacity=".06"/></pattern>
    <linearGradient id="vf" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#6366F1"/><stop offset=".55" stop-color="#8B5CF6"/><stop offset="1" stop-color="#06B6D4"/></linearGradient>
    <marker id="arr" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z" fill="#A5B4FC"/></marker>
    <marker id="arrc" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z" fill="#67E8F9"/></marker>
  </defs>
  <rect width="${w}" height="${h}" rx="20" fill="url(#bg)"/>
  <rect width="${w}" height="${h}" rx="20" fill="url(#dots)"/>
  ${body}
</svg>
`;
}

// ─── Logo + favicon ───────────────────────────────────────────────────────────
const logo = logoMark(64).replace(' aria-hidden="true"', '') + '\n';
writeFileSync(out('logo.svg'), logo);
writeFileSync(resolve(root, 'src/ui/public/favicon.svg'), logo);

// ─── Banner ───────────────────────────────────────────────────────────────────
{
  const W = 1280, H = 420;
  const left = ['cloudflare', 'github', 'zoho', 'google', 'anthropic', 'supabase'];
  const right = ['vercel', 'stripe', 'discord', 'docker', 'huggingface', 'notion'];
  const tiles: string[] = [], lines: string[] = [];
  left.forEach((id, i) => {
    const x = 150 + (i % 2) * 70 + (Math.floor(i / 2) === 1 ? 35 : 0), y = 70 + Math.floor(i / 2) * 64;
    tiles.push(tile(id, x, y));
    lines.push(`<path d="M${x + 46} ${y + 23} C ${x + 200} ${y + 23}, 470 118, 570 118" stroke="url(#ln)" stroke-width="1.5" fill="none" stroke-dasharray="4 6"/>`);
  });
  right.forEach((id, i) => {
    const x = 1000 + (i % 2) * 70 + (Math.floor(i / 2) === 1 ? -35 : 0), y = 70 + Math.floor(i / 2) * 64;
    tiles.push(tile(id, x, y));
    lines.push(`<path d="M${x} ${y + 23} C ${x - 160} ${y + 23}, 810 118, 710 118" stroke="url(#lnr)" stroke-width="1.5" fill="none" stroke-dasharray="4 6"/>`);
  });
  const chips = ['MCP server', 'CLI', 'Web UI', 'Argon2id + XSalsa20', 'audit log', '127.0.0.1 only'];
  const cw = (t: string) => t.length * 8.6 + 28;
  const total = chips.reduce((s, t) => s + cw(t) + 10, -10);
  let cx = 640 - total / 2;
  const chipSvg = chips.map(t => {
    const g = `<g transform="translate(${cx.toFixed(1)} 336)"><rect width="${cw(t).toFixed(1)}" height="30" rx="15" fill="#6366F1" fill-opacity=".14" stroke="#818CF8" stroke-opacity=".35"/><text x="${(cw(t) / 2).toFixed(1)}" y="20" text-anchor="middle">${t}</text></g>`;
    cx += cw(t) + 10;
    return g;
  }).join('\n    ');
  writeFileSync(out('banner.svg'), frame(W, H, `
  <defs>
    <radialGradient id="glow" cx="640" cy="120" r="380" gradientUnits="userSpaceOnUse"><stop stop-color="#8B5CF6" stop-opacity=".45"/><stop offset="1" stop-color="#8B5CF6" stop-opacity="0"/></radialGradient>
    <linearGradient id="ln" x1="0" x2="1"><stop stop-color="#6366F1" stop-opacity=".1"/><stop offset="1" stop-color="#A78BFA" stop-opacity=".9"/></linearGradient>
    <linearGradient id="lnr" x1="1" x2="0"><stop stop-color="#06B6D4" stop-opacity=".1"/><stop offset="1" stop-color="#67E8F9" stop-opacity=".9"/></linearGradient>
    <linearGradient id="title" x1="0" x2="1"><stop stop-color="#FFFFFF"/><stop offset="1" stop-color="#C4B5FD"/></linearGradient>
  </defs>
  <rect width="${W}" height="${H}" rx="20" fill="url(#glow)"/>
  ${lines.join('\n  ')}
  ${tiles.join('\n  ')}
  ${logoMark(120).replace('<svg ', '<svg x="580" y="58" ')}
  <text x="640" y="262" text-anchor="middle" ${FONT} font-size="64" font-weight="800" letter-spacing="-1.5" fill="url(#title)">VaultF</text>
  <text x="640" y="302" text-anchor="middle" ${FONT} font-size="22" fill="#C7CBE6">Every account your agents need. Encrypted, local, unlocked only by you.</text>
  <g ${MONO} font-size="14" fill="#A5B4FC">
    ${chipSvg}
  </g>`, 'VaultF: local-first credential vault for AI agents'));
}

// ─── Architecture ─────────────────────────────────────────────────────────────
{
  const W = 1200, H = 540;
  const box = (x: number, y: number, w: number, h: number, title: string, sub: string, stroke = '#818CF8') =>
    `<g transform="translate(${x} ${y})"><rect width="${w}" height="${h}" rx="14" fill="#161A33" stroke="${stroke}" stroke-opacity=".55"/>
      <text x="18" y="30" ${FONT} font-size="16" font-weight="700" fill="#F1F3FC">${title}</text>
      <text x="18" y="52" ${FONT} font-size="12.5" fill="#9AA3C7">${sub}</text></g>`;
  const chip = (x: number, y: number, w: number, t: string, c = '#A5B4FC') =>
    `<g transform="translate(${x} ${y})"><rect width="${w}" height="34" rx="9" fill="${c}" fill-opacity=".1" stroke="${c}" stroke-opacity=".35"/><text x="${w / 2}" y="22" text-anchor="middle" ${MONO} font-size="12.5" fill="${c}">${t}</text></g>`;
  const label = (x: number, y: number, t: string, c = '#C7CBE6') => `<text x="${x}" y="${y}" text-anchor="middle" ${FONT} font-size="12.5" fill="${c}">${t}</text>`;

  const agents = [['claude', 'Claude Desktop'], ['', 'Cursor'], ['', 'VS Code'], ['', 'Codex / any MCP client']];
  const agentBoxes = agents.map(([, name], i) => {
    const y = 108 + i * 62;
    return `<g transform="translate(940 ${y})"><rect width="220" height="46" rx="11" fill="#161A33" stroke="#67E8F9" stroke-opacity=".45"/>
      <g transform="translate(12 9)"><rect width="28" height="28" rx="8" fill="#06B6D4" fill-opacity=".15"/>
      <g transform="translate(6 6) scale(.67)" fill="none" stroke="#67E8F9" stroke-width="2"><rect x="3" y="8" width="18" height="13" rx="2"/><path d="M12 2v6M9 13h0M15 13h0" stroke-linecap="round"/></g></g>
      <text x="50" y="28" ${FONT} font-size="14" font-weight="600" fill="#E0F7FA">${name}</text></g>`;
  }).join('\n');

  writeFileSync(out('architecture.svg'), frame(W, H, `
  <text x="40" y="52" ${FONT} font-size="22" font-weight="800" fill="#F1F3FC">How VaultF works</text>
  <text x="40" y="76" ${FONT} font-size="14" fill="#9AA3C7">Everything runs on your machine. Locked vault = agents get nothing, whatever key they hold.</text>

  <!-- You -->
  ${box(40, 118, 230, 92, 'You', 'Web UI on 127.0.0.1:4737')}
  ${box(40, 236, 230, 92, 'vaultf CLI', 'status · doctor · mcp-config')}

  <!-- Server -->
  <g transform="translate(360 108)">
    <rect width="480" height="300" rx="18" fill="#12152B" stroke="url(#vf)" stroke-width="2"/>
    ${logoMark(40).replace('<svg ', '<svg x="20" y="18" ')}
    <text x="72" y="38" ${FONT} font-size="17" font-weight="800" fill="#F1F3FC">VaultF server</text>
    <text x="72" y="58" ${MONO} font-size="12.5" fill="#A5B4FC">127.0.0.1:4737 · loopback only</text>
    ${chip(20, 82, 210, 'REST API  /api')}
    ${chip(250, 82, 210, 'MCP  /mcp', '#67E8F9')}
    ${chip(20, 128, 210, 'key in memory only', '#FCD34D')}
    ${chip(250, 128, 210, 'scoped JWT · 6 h', '#67E8F9')}
    ${chip(20, 174, 210, 'audit log (no values)', '#86EFAC')}
    ${chip(250, 174, 210, 'auto-lock on idle', '#FCD34D')}
    <g transform="translate(20 228)">
      <rect width="440" height="52" rx="12" fill="#0B0D17" stroke="#8B5CF6" stroke-opacity=".5"/>
      <g transform="translate(16 12)" fill="none" stroke="#C4B5FD" stroke-width="1.8"><ellipse cx="12" cy="5" rx="10" ry="4"/><path d="M2 5v18c0 2.2 4.5 4 10 4s10-1.8 10-4V5M2 14c0 2.2 4.5 4 10 4s10-1.8 10-4"/></g>
      <text x="52" y="23" ${FONT} font-size="14" font-weight="700" fill="#EDE9FE">vault.db</text>
      <text x="52" y="41" ${FONT} font-size="12" fill="#9AA3C7">every field sealed · Argon2id + XSalsa20-Poly1305</text>
    </g>
  </g>

  <!-- Agents -->
  <text x="1050" y="96" text-anchor="middle" ${FONT} font-size="13" font-weight="700" fill="#67E8F9" letter-spacing="1">AI AGENTS</text>
  ${agentBoxes}

  <!-- Arrows: you -> server -->
  <path d="M270 164 H352" stroke="#A5B4FC" stroke-width="2" marker-end="url(#arr)"/>
  ${label(311, 154, 'passphrase')}
  <path d="M270 282 H352" stroke="#A5B4FC" stroke-width="2" marker-end="url(#arr)" stroke-dasharray="5 5"/>
  ${label(311, 272, 'status')}

  <!-- agents <-> server -->
  <path d="M932 200 H848" stroke="#67E8F9" stroke-width="2" marker-end="url(#arrc)"/>
  ${label(890, 190, 'agent key', '#A5F3FC')}
  <path d="M848 250 H932" stroke="#67E8F9" stroke-width="2" marker-end="url(#arrc)"/>
  ${label(890, 272, 'only what the', '#A5F3FC')}
  ${label(890, 288, 'key may read', '#A5F3FC')}

  <!-- Mail -->
  <g transform="translate(360 446)">
    ${tile('zoho', 0, 6, 40)}
    <text x="54" y="24" ${FONT} font-size="14" font-weight="700" fill="#F1F3FC">Optional mail module</text>
    <text x="54" y="43" ${FONT} font-size="12.5" fill="#9AA3C7">MAIL_ENABLED=true · Zoho hosts only · tokens never reach agents · send only after you approve</text>
  </g>
  <path d="M600 408 V444" stroke="#FCA5A5" stroke-width="1.6" stroke-dasharray="4 5" marker-end="url(#arr)"/>
  `, 'Architecture: you unlock the local server, agents read only while it is unlocked'));
}

// ─── Services wall ────────────────────────────────────────────────────────────
{
  const cols = 8, s = 52, gapX = 138, gapY = 92;
  const rows = Math.ceil(PROVIDERS.length / cols);
  const W = 60 + cols * gapX, H = 110 + rows * gapY;
  const cells = PROVIDERS.map((p, i) => {
    const x = 40 + (i % cols) * gapX + (gapX - s) / 2, y = 84 + Math.floor(i / cols) * gapY;
    return `${tile(p.id, x, y, s)}<text x="${x + s / 2}" y="${y + s + 20}" text-anchor="middle" ${FONT} font-size="12.5" fill="#C7CBE6">${p.name}</text>`;
  }).join('\n  ');
  writeFileSync(out('services.svg'), frame(W, H, `
  <text x="40" y="48" ${FONT} font-size="20" font-weight="800" fill="#F1F3FC">${PROVIDERS.length} services recognised</text>
  <text x="${W - 40}" y="48" text-anchor="end" ${FONT} font-size="13" fill="#9AA3C7">grouped, branded and listable by agents · add yours in src/shared/providers.ts</text>
  ${cells}`, `${PROVIDERS.length} services VaultF recognises`));
}

console.log('README art written to .github/assets/');
