/**
 * VaultF logo mark: a vault dial with a keyhole on an indigo-to-cyan tile.
 * The same drawing ships as .github/assets/logo.svg and src/ui/public/favicon.svg.
 */
let n = 0;

export function logoMark(size = 32): string {
  const id = `vf-g${++n}`;
  const ticks = Array.from({ length: 12 }, (_, i) => {
    const a = (i * Math.PI) / 6;
    const r1 = i % 3 === 0 ? 17 : 19, r2 = 22;
    const f = (v: number) => v.toFixed(2);
    return `<line x1="${f(32 + r1 * Math.sin(a))}" y1="${f(32 - r1 * Math.cos(a))}" x2="${f(32 + r2 * Math.sin(a))}" y2="${f(32 - r2 * Math.cos(a))}"/>`;
  }).join('');
  return `<svg width="${size}" height="${size}" viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
  <defs>
    <linearGradient id="${id}" x1="0" y1="0" x2="64" y2="64" gradientUnits="userSpaceOnUse">
      <stop stop-color="#6366F1"/><stop offset=".55" stop-color="#8B5CF6"/><stop offset="1" stop-color="#06B6D4"/>
    </linearGradient>
  </defs>
  <rect width="64" height="64" rx="15" fill="url(#${id})"/>
  <rect x="1" y="1" width="62" height="62" rx="14" stroke="#fff" stroke-opacity=".18" stroke-width="2"/>
  <g stroke="#fff" stroke-linecap="round" stroke-width="2.4" stroke-opacity=".85">${ticks}</g>
  <circle cx="32" cy="32" r="13" fill="#fff" fill-opacity=".14" stroke="#fff" stroke-width="2.6"/>
  <circle cx="32" cy="29.5" r="3.6" fill="#fff"/>
  <path d="M30.3 31.5h3.4l1.1 7h-5.6z" fill="#fff"/>
</svg>`;
}
