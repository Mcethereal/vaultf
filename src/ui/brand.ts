/**
 * Provider brand tiles: the service's mark on a tint of its colour, or a
 * monogram when no mark is bundled. Used by credentials, connectors and the
 * dashboard so every account of a service looks the same everywhere.
 */
import { BRAND_PATHS } from './brands.js';
import { getProvider } from '../shared/providers.js';
import { escHtml } from './app.js';

function monogram(text: string): string {
  const parts = text.replace(/[^A-Za-z0-9 ]+/g, ' ').trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return '?';
  if (parts.length === 1) return parts[0]!.slice(0, 2).toUpperCase();
  return (parts[0]![0]! + parts[1]![0]!).toUpperCase();
}

/**
 * @param providerId detected provider id, or null
 * @param fallback   text for the monogram when the provider is unknown
 */
export function brandTile(providerId: string | null | undefined, size = 36, fallback = '?'): string {
  const p = getProvider(providerId);
  const color = p?.color ?? '#6366F1';
  const path = p ? BRAND_PATHS[p.id] : undefined;
  const inner = Math.round(size * 0.56);
  const style = `width:${size}px;height:${size}px;--brand:${color}`;
  const body = path
    ? `<svg width="${inner}" height="${inner}" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="${path}"/></svg>`
    : `<span style="font-size:${Math.max(9, Math.round(size * 0.32))}px">${escHtml((p?.mono ?? monogram(p?.name ?? fallback)))}</span>`;
  return `<span class="brand-tile" style="${style}" title="${escHtml(p?.name ?? fallback)}">${body}</span>`;
}
