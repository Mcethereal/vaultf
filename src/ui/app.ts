import * as api from './client.js';
import { renderUnlock } from './components/unlock.js';
import { renderCredentials } from './components/credentials.js';
import { renderAgents } from './components/agents.js';
import { renderAudit } from './components/audit.js';
import { renderSettings } from './components/settings.js';
import { renderConnectors } from './components/connectors.js';
import { renderDocs } from './components/docs.js';
import { renderMail } from './components/mail.js';
import { renderBoard } from './components/board.js';
import { renderHub } from './components/hub.js';
import { renderDashboard } from './components/dashboard.js';
import { toast } from './components/toast.js';
import { icon } from './icons.js';
import { logoMark } from './logo.js';
import { startLive, onLive, onLiveState, busy, enableBrowserNotifications, liveState } from './live.js';

type Page = 'credentials' | 'dashboard' | 'agents' | 'hub' | 'board' | 'audit' | 'settings' | 'connectors' | 'docs' | 'mail';

const PAGES: Page[] = ['credentials', 'dashboard', 'agents', 'hub', 'board', 'audit', 'settings', 'connectors', 'docs', 'mail'];

const PAGE_TITLE: Record<Page, string> = {
  credentials: 'Credentials', connectors: 'Connectors', mail: 'Mail', dashboard: 'Dashboard', agents: 'Agents', hub: 'MCP hub', board: 'Agent board',
  audit: 'Audit Log', docs: 'Docs', settings: 'Settings',
};

let currentProfile: string | null = null;
let currentPage: Page = 'credentials';
let hashListenerAdded = false;

// Toast container — created once
let _toastContainer: HTMLElement | null = null;
function ensureToastContainer() {
  if (_toastContainer && document.body.contains(_toastContainer)) return;
  _toastContainer = document.createElement('div');
  _toastContainer.className = 'toast-container';
  document.body.appendChild(_toastContainer);
}

export async function renderApp(root: HTMLElement) {
  ensureToastContainer();

  // Apply saved theme before anything renders
  const savedTheme = localStorage.getItem('vaultf-theme') ?? 'light';
  document.documentElement.dataset['theme'] = savedTheme;

  let statusData: (Awaited<ReturnType<typeof api.status>> & { initialized: boolean }) | null = null;
  try {
    statusData = await api.status();
  } catch {
    root.innerHTML = `
      <div class="unlock-screen">
        <div class="unlock-card">
          <div class="unlock-icon" style="color:var(--danger)">${icon('warning', 32)}</div>
          <div class="unlock-title" style="color:var(--danger)">Server unreachable</div>
          <div class="unlock-sub">Could not reach VaultF at <code>http://127.0.0.1:4737</code>. Start <code>run.bat</code> (or run <code>autostart.bat</code> once so it starts with Windows), then refresh this page.</div>
        </div>
      </div>`;
    return;
  }

  if (!statusData.initialized) {
    renderUnlock(root, { mode: 'init', onSuccess: () => renderApp(root) });
    return;
  }

  if (statusData.locked || !api.isAuthenticated()) {
    renderUnlock(root, { mode: 'unlock', onSuccess: () => renderApp(root) });
    return;
  }

  await renderLayout(root);
}

async function renderLayout(root: HTMLElement) {
  root.innerHTML = `
    <div class="layout">
      <aside class="sidebar" id="sidebar"></aside>
      <div class="main-area">
        <div class="topbar" id="topbar"></div>
        <div id="page-content"></div>
      </div>
    </div>
  `;

  // Build topbar synchronously first
  buildTopbar();

  // Build sidebar (async — fetches profiles)
  // Read the page named in the URL first, so the sidebar highlights it
  const fromHash = window.location.hash.replace('#', '') as Page;
  if (PAGES.includes(fromHash)) currentPage = fromHash;
  await buildSidebar();

  // Live updates: one event stream for every page (same address as the UI)
  startLive();
  watchForPageRefresh();

  // Render the page named in the URL (so reload keeps you where you were)
  navigateTo(currentPage);

  if (!hashListenerAdded) {
    hashListenerAdded = true;
    window.addEventListener('hashchange', async () => {
      const hash = window.location.hash.replace('#', '') as Page;
      if (PAGES.includes(hash) && hash !== currentPage) {
        currentPage = hash;
        await buildSidebar();
        navigateTo(hash);
      }
    });
  }
}

/** Re-read profiles into the sidebar (after an import created one). */
export async function refreshSidebar(): Promise<void> { await buildSidebar(); }

async function buildSidebar() {
  const sidebar = document.getElementById('sidebar');
  if (!sidebar) return;

  let profiles: api.Profile[] = [];
  try {
    profiles = await api.listProfiles();
  } catch (e) {
    console.error('Failed to load profiles:', e);
  }

  if (!currentProfile && profiles.length > 0) {
    currentProfile = profiles[0]!.id;
  }

  sidebar.innerHTML = `
    <div class="sidebar-header">
      <div class="sidebar-logo">
        <div class="sidebar-logo-mark">${logoMark(30)}</div>
        <span>VaultF</span>
      </div>
    </div>

    <div class="profile-section">
      <div class="nav-label">Profiles</div>
      ${profiles.map(p => `
        <div class="profile-pill ${p.id === currentProfile ? 'active' : ''}" data-profile="${escHtml(p.id)}">
          <span class="profile-dot" style="background:${escHtml(p.color)}"></span>
          <span>${escHtml(p.display)}</span>
        </div>
      `).join('')}
      <div class="profile-pill" id="btn-add-profile">
        ${icon('plus', 13, 'icon-muted')}
        <span style="color:var(--muted);font-size:12px">New profile</span>
      </div>
    </div>

    <div class="sidebar-footer">
      <div class="nav-label" style="padding:0 8px 6px">Manage</div>
      <div class="nav-item ${currentPage==='credentials' ? 'active' : ''}" data-nav="credentials">
        ${icon('credentials', 16)} Credentials
      </div>
      <div class="nav-item ${currentPage==='connectors'  ? 'active' : ''}" data-nav="connectors">
        ${icon('connectors', 16)} Connectors
      </div>
      <div class="nav-item ${currentPage==='mail'        ? 'active' : ''}" data-nav="mail">
        ${icon('mail', 16)} Mail
      </div>
      <div class="nav-item ${currentPage==='dashboard'   ? 'active' : ''}" data-nav="dashboard">
        ${icon('layers', 16)} Dashboard
      </div>
      <div class="nav-item ${currentPage==='agents'      ? 'active' : ''}" data-nav="agents">
        ${icon('agents', 16)} Agents
      </div>
      <div class="nav-item ${currentPage==='hub'         ? 'active' : ''}" data-nav="hub">
        ${icon('plug', 16)} MCP hub
      </div>
      <div class="nav-item ${currentPage==='board'       ? 'active' : ''}" data-nav="board">
        ${icon('board', 16)} Board
      </div>
      <div class="nav-item ${currentPage==='audit'       ? 'active' : ''}" data-nav="audit">
        ${icon('audit', 16)} Audit Log
      </div>
      <div class="nav-item ${currentPage==='docs'        ? 'active' : ''}" data-nav="docs">
        ${icon('docs', 16)} Docs
      </div>
      <div class="nav-item ${currentPage==='settings'    ? 'active' : ''}" data-nav="settings">
        ${icon('settings', 16)} Settings
      </div>
    </div>
  `;

  sidebar.querySelectorAll<HTMLElement>('[data-profile]').forEach(el => {
    el.addEventListener('click', async () => {
      currentProfile = el.dataset['profile']!;
      await buildSidebar();
      navigateTo(currentPage);
    });
  });

  sidebar.querySelectorAll<HTMLElement>('[data-nav]').forEach(el => {
    el.addEventListener('click', async () => {
      const page = el.dataset['nav'] as Page;
      currentPage = page;
      // Update the URL without triggering a second render via hashchange
      history.replaceState(null, '', `#${page}`);
      await buildSidebar();
      navigateTo(page);
    });
  });

  document.getElementById('btn-add-profile')?.addEventListener('click', async () => {
    const display = prompt('Profile name:');
    if (!display?.trim()) return;
    try {
      await api.createProfile({ display: display.trim() });
      toast('Profile created', 'success');
      await buildSidebar();
    } catch (e: unknown) {
      toast(e instanceof Error ? e.message : 'Failed', 'error');
    }
  });
}

function buildTopbar() {
  const topbar = document.getElementById('topbar');
  if (!topbar) return;
  topbar.innerHTML = `
    <div class="topbar-left">
      <div class="topbar-title" id="topbar-crumb"></div>
    </div>
    <div class="topbar-right">
      <span class="status-pill" id="live-pill" title="Agents can authenticate while the vault is unlocked. Pages update live."><span class="pulse-dot"></span><span id="live-text">Unlocked</span></span>
      <button class="approvals-bell" id="btn-approvals" title="Waiting for you: API access requests, emails to approve, tasks for you">
        ${icon('bell', 16)}<span class="bell-count" id="bell-count" hidden>0</span>
      </button>
      <button class="theme-toggle" id="btn-theme" title="Toggle light/dark">
        ${document.documentElement.dataset['theme'] === 'dark' ? icon('sun', 16) : icon('moon', 16)}
      </button>
      <button class="btn-ghost btn-sm" id="btn-lock" style="display:flex;align-items:center;gap:6px">
        ${icon('lock', 14)} Lock vault
      </button>
    </div>
  `;
  onLiveState((st) => {
    const text = document.getElementById('live-text');
    const pill = document.getElementById('live-pill');
    if (text) text.textContent = st.connected ? 'Unlocked · live' : 'Unlocked · reconnecting';
    pill?.classList.toggle('offline', !st.connected);
    const count = document.getElementById('bell-count');
    if (count) { count.textContent = String(st.approvals); count.hidden = st.approvals === 0; }
    document.getElementById('btn-approvals')?.classList.toggle('has-items', st.approvals > 0);
  });
  document.getElementById('btn-approvals')?.addEventListener('click', async () => {
    // Without Windows toasts from the server, offer browser notifications once
    if (!liveState().desktopByServer) await enableBrowserNotifications();
    location.hash = 'agents';
  });
  document.getElementById('btn-lock')?.addEventListener('click', async () => {
    try { await api.lock(); } catch { /* ignore */ }
    api.setSessionToken(null);
    location.reload();
  });
  document.getElementById('btn-theme')?.addEventListener('click', () => {
    const html = document.documentElement;
    const isDark = html.dataset['theme'] === 'dark';
    html.dataset['theme'] = isDark ? 'light' : 'dark';
    localStorage.setItem('vaultf-theme', html.dataset['theme']);
    // Update icon
    const btn = document.getElementById('btn-theme');
    if (btn) btn.innerHTML = isDark ? icon('moon', 16) : icon('sun', 16);
  });
}

/**
 * Pages without their own live handling re-render when something they show
 * changes (an agent saved a secret, a new audit entry...). Agents and Board
 * update themselves. Waits while a dialog is open or a field has focus.
 */
let refreshTimer: ReturnType<typeof setTimeout> | null = null;
let pageWatcher = false;
function watchForPageRefresh() {
  if (pageWatcher) return;
  pageWatcher = true;
  onLive((e) => {
    if (e.type !== 'audit' && e.type !== 'approval') return;
    const p = currentPage;
    const fromAgent = e.type === 'audit' && e.caller !== 'ui';
    const relevant =
      (p === 'audit' && e.type === 'audit') ||
      ((p === 'credentials' || p === 'connectors') && fromAgent && /^(create|update|delete)$/.test(e.action)) ||
      (p === 'mail' && (e.type === 'approval' ? e.kind === 'mail_draft' : fromAgent && /^mail_(draft|send|update)$/.test(e.action)));
    if (!relevant || refreshTimer) return;
    const run = () => {
      refreshTimer = null;
      if (currentPage !== p) return;
      if (busy()) { refreshTimer = setTimeout(run, 1000); return; }
      const scroller = document.querySelector<HTMLElement>('.main-area');
      const top = scroller?.scrollTop ?? 0;
      navigateTo(p);
      if (scroller) setTimeout(() => { scroller.scrollTop = top; }, 150);
    };
    refreshTimer = setTimeout(run, 400);
  });
}

function navigateTo(page: Page) {
  const host = document.getElementById('page-content');
  if (!host) return;
  // Each render gets a fresh container. A slower, older render that finishes
  // late writes into a detached node instead of doubling up buttons/listeners.
  const content = document.createElement('div');
  host.replaceChildren(content);
  const crumb = document.getElementById('topbar-crumb');
  if (crumb) {
    const prof = document.querySelector<HTMLElement>(`.profile-pill[data-profile="${CSS.escape(currentProfile ?? '')}"]`);
    const scoped = page === 'credentials' || page === 'connectors' || page === 'mail';
    crumb.innerHTML = `${scoped && prof ? `<span class="crumb-profile">${prof.innerHTML}</span><span class="crumb-sep">/</span>` : ''}<span>${PAGE_TITLE[page]}</span>`;
  }
  if (page === 'credentials') renderCredentials(content, currentProfile ?? '');
  if (page === 'connectors')  renderConnectors(content, currentProfile ?? '');
  if (page === 'mail')        renderMail(content, currentProfile ?? '');
  if (page === 'agents')      renderAgents(content);
  if (page === 'dashboard')   renderDashboard(content);
  if (page === 'hub')         renderHub(content);
  if (page === 'board')       renderBoard(content);
  if (page === 'audit')       renderAudit(content, currentProfile);
  if (page === 'docs')        renderDocs(content);
  if (page === 'settings')    renderSettings(content, () => { api.setSessionToken(null); location.reload(); });
}

export function escHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

// Re-export types used by components
export type { Profile } from '../shared/types.js';
