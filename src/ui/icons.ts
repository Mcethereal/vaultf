/**
 * Inline SVG icon library — no external dependencies, no emoji.
 * Each icon returns an SVG string sized at 16×16 by default.
 */

type IconName =
  | 'mail'
  | 'lock' | 'unlock' | 'key' | 'shield'
  | 'vault' | 'eye' | 'eye-off' | 'copy'
  | 'credentials' | 'connectors' | 'agents' | 'audit'
  | 'docs' | 'settings' | 'plus' | 'x' | 'check'
  | 'chevron-down' | 'chevron-right' | 'arrow-right'
  | 'sun' | 'moon' | 'profile' | 'bolt'
  | 'robot' | 'book' | 'gear' | 'list' | 'file'
  | 'env' | 'mcp' | 'note' | 'search' | 'trash'
  | 'warning' | 'info' | 'success' | 'external'
  | 'tag' | 'folder' | 'send' | 'archive' | 'inbox' | 'layers' | 'terminal'
  | 'pencil' | 'move' | 'mail-open' | 'fingerprint' | 'board' | 'bell' | 'plug' | 'refresh';

const PATHS: Record<IconName, string> = {
  bell:         '<path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9" stroke-linejoin="round"/><path d="M13.73 21a2 2 0 0 1-3.46 0" stroke-linecap="round"/>',
  plug:         '<path d="M9 2v6M15 2v6" stroke-linecap="round"/><path d="M6 8h12v4a6 6 0 0 1-12 0z" stroke-linejoin="round"/><path d="M12 18v4" stroke-linecap="round"/>',
  refresh:      '<polyline points="23 4 23 10 17 10" stroke-linecap="round" stroke-linejoin="round"/><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10" stroke-linecap="round" stroke-linejoin="round"/>',
  board:        '<rect x="3" y="4" width="5" height="16" rx="1.5"/><rect x="10" y="4" width="5" height="11" rx="1.5"/><rect x="17" y="4" width="4" height="7" rx="1.5"/>',
  tag:          '<path d="M20.59 13.41l-7.17 7.17a2 2 0 0 1-2.83 0L2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.82z" stroke-linejoin="round"/><circle cx="7" cy="7" r="1.5" fill="currentColor"/>',
  folder:       '<path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z" stroke-linejoin="round"/>',
  send:         '<line x1="22" y1="2" x2="11" y2="13" stroke-linecap="round"/><polygon points="22 2 15 22 11 13 2 9 22 2" stroke-linejoin="round"/>',
  archive:      '<rect x="2" y="3" width="20" height="5" rx="1"/><path d="M4 8v11a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8M10 12h4" stroke-linecap="round"/>',
  inbox:        '<path d="M22 12h-6l-2 3h-4l-2-3H2" stroke-linejoin="round"/><path d="M5.45 5.11L2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z" stroke-linejoin="round"/>',
  layers:       '<polygon points="12 2 2 7 12 12 22 7 12 2" stroke-linejoin="round"/><polyline points="2 17 12 22 22 17" stroke-linejoin="round"/><polyline points="2 12 12 17 22 12" stroke-linejoin="round"/>',
  terminal:     '<rect x="2" y="4" width="20" height="16" rx="2"/><polyline points="6 9 10 12 6 15" stroke-linecap="round" stroke-linejoin="round"/><line x1="12" y1="15" x2="17" y2="15" stroke-linecap="round"/>',
  pencil:       '<path d="M12 20h9" stroke-linecap="round"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4z" stroke-linejoin="round"/>',
  move:         '<path d="M5 12h14M13 6l6 6-6 6" stroke-linecap="round" stroke-linejoin="round"/><path d="M3 5v14" stroke-linecap="round"/>',
  'mail-open':  '<path d="M3 9l9-6 9 6v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" stroke-linejoin="round"/><path d="M3 9l9 6 9-6" stroke-linejoin="round"/>',
  fingerprint:  '<path d="M12 11v3a8 8 0 0 1-1 4M8 13v1a12 12 0 0 1-.6 3.8M16 12.5v1.5a16 16 0 0 1-.5 4M5 9a7 7 0 0 1 13.5-2M19 11v2M9.5 6.5A4 4 0 0 1 16 9.5" stroke-linecap="round"/>',
  lock:         '<rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4" stroke-linecap="round"/>',
  unlock:       '<rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 9.9-1" stroke-linecap="round"/>',
  key:          '<circle cx="7.5" cy="15.5" r="5.5"/><path d="M12.85 10.15L19 4M17 6l2 2M14 9l2 2" stroke-linecap="round" stroke-linejoin="round"/>',
  shield:       '<path d="M12 2L4 6v6c0 5.25 3.5 10.74 8 12 4.5-1.26 8-6.75 8-12V6L12 2z" stroke-linejoin="round"/>',
  vault:        '<rect x="2" y="4" width="20" height="16" rx="2"/><circle cx="12" cy="12" r="3"/><path d="M12 9v-3M12 18v-3M9 12H6M18 12h-3" stroke-linecap="round"/>',
  eye:          '<path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/>',
  'eye-off':    '<path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19M1 1l22 22" stroke-linecap="round" stroke-linejoin="round"/>',
  copy:         '<rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" stroke-linecap="round"/>',
  credentials:  '<rect x="2" y="5" width="20" height="14" rx="2"/><path d="M16 10a2 2 0 1 1-4 0 2 2 0 0 1 4 0zM6 10h2M6 14h8" stroke-linecap="round"/>',
  connectors:   '<circle cx="12" cy="5" r="3"/><circle cx="5" cy="19" r="3"/><circle cx="19" cy="19" r="3"/><path d="M12 8v3M5 16l7-5M19 16l-7-5" stroke-linecap="round"/>',
  agents:       '<path d="M12 2a4 4 0 0 1 4 4c0 1.5-.83 2.81-2.05 3.5A8 8 0 0 1 20 17H4a8 8 0 0 1 6.05-7.5A4 4 0 0 1 8 6a4 4 0 0 1 4-4z" stroke-linejoin="round"/><path d="M9 12h6M10 15h4" stroke-linecap="round"/>',
  audit:        '<path d="M9 11l3 3L22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11" stroke-linecap="round" stroke-linejoin="round"/>',
  docs:         '<path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/><path d="M8 7h8M8 11h8M8 15h4" stroke-linecap="round"/>',
  settings:     '<circle cx="12" cy="12" r="3"/><path d="M12 2v2M12 20v2M4.22 4.22l1.42 1.42M18.36 18.36l1.42 1.42M2 12h2M20 12h2M4.22 19.78l1.42-1.42M18.36 5.64l1.42-1.42" stroke-linecap="round"/>',
  plus:         '<line x1="12" y1="5" x2="12" y2="19" stroke-linecap="round"/><line x1="5" y1="12" x2="19" y2="12" stroke-linecap="round"/>',
  x:            '<line x1="18" y1="6" x2="6" y2="18" stroke-linecap="round"/><line x1="6" y1="6" x2="18" y2="18" stroke-linecap="round"/>',
  check:        '<polyline points="20 6 9 17 4 12" stroke-linecap="round" stroke-linejoin="round"/>',
  'chevron-down':'<polyline points="6 9 12 15 18 9" stroke-linecap="round" stroke-linejoin="round"/>',
  'chevron-right':'<polyline points="9 18 15 12 9 6" stroke-linecap="round" stroke-linejoin="round"/>',
  'arrow-right': '<line x1="5" y1="12" x2="19" y2="12" stroke-linecap="round"/><polyline points="12 5 19 12 12 19" stroke-linecap="round" stroke-linejoin="round"/>',
  sun:          '<circle cx="12" cy="12" r="5"/><path d="M12 1v2M12 21v2M4.22 4.22l1.42 1.42M18.36 18.36l1.42 1.42M1 12h2M21 12h2M4.22 19.78l1.42-1.42M18.36 5.64l1.42-1.42" stroke-linecap="round"/>',
  moon:         '<path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" stroke-linejoin="round"/>',
  profile:      '<path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/>',
  bolt:         '<path d="M13 2L3 14h9l-1 8 10-12h-9l1-8z" stroke-linejoin="round"/>',
  robot:        '<rect x="3" y="8" width="18" height="13" rx="2"/><path d="M9 12h6M9 16h2M15 16h2"/><path d="M12 2v6M8 2h8" stroke-linecap="round"/><circle cx="9" cy="12" r="1" fill="currentColor"/><circle cx="15" cy="12" r="1" fill="currentColor"/>',
  book:         '<path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/>',
  gear:         '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/>',
  list:         '<line x1="8" y1="6" x2="21" y2="6" stroke-linecap="round"/><line x1="8" y1="12" x2="21" y2="12" stroke-linecap="round"/><line x1="8" y1="18" x2="21" y2="18" stroke-linecap="round"/><line x1="3" y1="6" x2="3.01" y2="6" stroke-linecap="round"/><line x1="3" y1="12" x2="3.01" y2="12" stroke-linecap="round"/><line x1="3" y1="18" x2="3.01" y2="18" stroke-linecap="round"/>',
  file:         '<path d="M13 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z"/><polyline points="13 2 13 9 20 9"/>',
  env:          '<path d="M4 7h16M4 12h16M4 17h7" stroke-linecap="round"/><circle cx="17.5" cy="17.5" r="2.5"/><path d="M17.5 15v-2M17.5 20v-0.5" stroke-linecap="round"/>',
  mcp:          '<rect x="2" y="3" width="20" height="14" rx="2"/><path d="M8 21h8M12 17v4" stroke-linecap="round"/><path d="M7 8h2M11 8h2M15 8h2M7 12h3M12 12h5" stroke-linecap="round"/>',
  note:         '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13" stroke-linecap="round"/><line x1="16" y1="17" x2="8" y2="17" stroke-linecap="round"/><polyline points="10 9 9 9 8 9"/>',
  mail:         '<rect x="2" y="4" width="20" height="16" rx="2"/><path d="M22 6l-10 7L2 6" stroke-linecap="round" stroke-linejoin="round"/>',
  search:       '<circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65" stroke-linecap="round"/>',
  trash:        '<polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6M14 11v6"/><path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2" stroke-linecap="round"/>',
  warning:      '<path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13" stroke-linecap="round"/><line x1="12" y1="17" x2="12.01" y2="17" stroke-linecap="round"/>',
  info:         '<circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12" stroke-linecap="round"/><line x1="12" y1="16" x2="12.01" y2="16" stroke-linecap="round"/>',
  success:      '<path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01" stroke-linecap="round" stroke-linejoin="round"/>',
  external:     '<path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9" stroke-linecap="round" stroke-linejoin="round"/><line x1="10" y1="14" x2="21" y2="3" stroke-linecap="round"/>',
};

/**
 * Returns an inline SVG icon.
 * @param name  Icon identifier
 * @param size  Pixel size (default 16)
 * @param cls   Extra CSS class
 */
export function icon(name: IconName, size = 16, cls = ''): string {
  const paths = PATHS[name] ?? '';
  return `<svg class="icon${cls ? ' ' + cls : ''}" width="${size}" height="${size}"
    viewBox="0 0 24 24" fill="none" stroke="currentColor"
    stroke-width="2" stroke-linecap="round" stroke-linejoin="round"
    aria-hidden="true">${paths}</svg>`;
}
