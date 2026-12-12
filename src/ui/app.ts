import * as api from './client.js';
import { renderUnlock } from './components/unlock.js';
import { renderCredentials } from './components/credentials.js';
import { renderAgents } from './components/agents.js';
import { renderAudit } from './components/audit.js';
import { renderSettings } from './components/settings.js';
import { renderConnectors } from './components/connectors.js';
import { renderDocs } from './components/docs.js';
import { renderMail } from './components/mail.js';
import { toast } from './components/toast.js';
import { icon } from './icons.js';

type Page = 'credentials' | 'agents' | 'audit' | 'settings' | 'connectors' | 'docs' | 'mail';

let currentProfile: string | null = null;
let currentPage: Page = 'credentials';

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
          <div class="unlock-icon">&#x274C;</div>
          <div class="unlock-title" style="color:var(--danger)">Server unreachable</div>
          <div class="unlock-sub">Could not reach VaultF on port 4737. Run <code>npm run dev</code> in D:\\Vault_F.</div>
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
  await buildSidebar();

  // Render initial page
  navigateTo(currentPage);

  window.addEventListener('hashchange', () => {
    const hash = window.location.hash.replace('#', '') as Page;
    if (['credentials', 'agents', 'audit', 'settings', 'connectors', 'docs', 'mail'].includes(hash)) {
      currentPage = hash;
      navigateTo(hash);
    }
  });
}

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
        <div class="sidebar-logo-icon">${icon('vault', 16)}</div>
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
      <div class="nav-item ${currentPage==='agents'      ? 'active' : ''}" data-nav="agents">
        ${icon('agents', 16)} Agents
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
      window.location.hash = page;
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
      <div class="topbar-title">VaultF</div>
    </div>
    <div class="topbar-right">
      <button class="theme-toggle" id="btn-theme" title="Toggle light/dark">
        ${document.documentElement.dataset['theme'] === 'dark' ? icon('sun', 16) : icon('moon', 16)}
      </button>
      <button class="btn-ghost btn-sm" id="btn-lock" style="display:flex;align-items:center;gap:6px">
        ${icon('lock', 14)} Lock vault
      </button>
    </div>
  `;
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

function navigateTo(page: Page) {
  const content = document.getElementById('page-content');
  if (!content) return;
  if (page === 'credentials') renderCredentials(content, currentProfile ?? '');
  if (page === 'connectors')  renderConnectors(content, currentProfile ?? '');
  if (page === 'mail')        renderMail(content, currentProfile ?? '');
  if (page === 'agents')      renderAgents(content);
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
