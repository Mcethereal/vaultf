/**
 * Live updates for the owner UI. One server-sent event stream per tab
 * (GET /api/events on the same address as the UI), shared by every page.
 * Pages subscribe with onLive(); approvals pop up as an in-app toast and, when
 * the server cannot show Windows toasts itself, as a browser notification.
 */
import * as api from './client.js';
import { toast } from './components/toast.js';

type Listener = (e: api.LiveEvent) => void;

const listeners = new Set<Listener>();
const stateListeners = new Set<(s: LiveState) => void>();
export type LiveState = { connected: boolean; approvals: number; desktopByServer: boolean };
const state: LiveState = { connected: false, approvals: 0, desktopByServer: false };
let ctrl: AbortController | null = null;

export function liveState(): LiveState { return state; }

function setState(patch: Partial<LiveState>) {
  Object.assign(state, patch);
  for (const l of stateListeners) { try { l(state); } catch { /* ignore */ } }
}

export function onLiveState(l: (s: LiveState) => void): () => void {
  stateListeners.add(l);
  l(state);
  return () => stateListeners.delete(l);
}

export function onLive(l: Listener): () => void {
  listeners.add(l);
  return () => listeners.delete(l);
}

/**
 * Calls `refresh` (debounced) for events that `match`, while `root` is on the
 * page. Waits while a dialog is open or the user is typing, so a live update
 * never throws away what they are doing.
 */
export function liveRefresh(root: HTMLElement, match: (e: api.LiveEvent) => boolean, refresh: () => unknown, delayMs = 250): void {
  let timer: ReturnType<typeof setTimeout> | null = null;
  const run = () => {
    timer = null;
    if (!root.isConnected) { off(); return; }
    if (busy()) { timer = setTimeout(run, 1000); return; }
    void refresh();
  };
  const off = onLive((e) => {
    if (!root.isConnected) { off(); return; }
    if (!match(e)) return;
    if (!timer) timer = setTimeout(run, delayMs);
  });
}

/** A dialog is open or a field has focus. */
export function busy(): boolean {
  if (document.querySelector('.modal-overlay')) return true;
  const a = document.activeElement;
  return !!a && (a.tagName === 'INPUT' || a.tagName === 'TEXTAREA' || a.tagName === 'SELECT');
}

function approvalText(e: Extract<api.LiveEvent, { type: 'approval' }>): { title: string; body: string } {
  if (e.kind === 'api_grant') return { title: 'Allow API access?', body: `${e.agent} wants to call APIs with "${e.title}".` };
  if (e.kind === 'mail_draft') return { title: 'Approve an email?', body: `${e.agent} ${e.detail}: "${e.title}".` };
  return { title: 'A task for you', body: `${e.agent} left you a task: "${e.title}".` };
}

function popApproval(e: Extract<api.LiveEvent, { type: 'approval' }>) {
  const { title, body } = approvalText(e);
  const page = e.kind === 'board_task' ? 'board' : 'agents';
  toast(`${body} Open ${page === 'board' ? 'Board' : 'Agents'} to decide.`, 'info', 8000);
  // The server shows a Windows toast itself; elsewhere use the browser's
  if (!state.desktopByServer && 'Notification' in window && Notification.permission === 'granted' && document.hidden) {
    const n = new Notification(`VaultF: ${title}`, { body, tag: `${e.kind}:${e.id}` });
    n.onclick = () => { window.focus(); location.hash = page; n.close(); };
  }
}

/** Ask once for browser notification permission (only used when the server does not show desktop toasts). */
export async function enableBrowserNotifications(): Promise<NotificationPermission | 'unsupported'> {
  if (!('Notification' in window)) return 'unsupported';
  if (Notification.permission !== 'default') return Notification.permission;
  return Notification.requestPermission();
}

function dispatch(e: api.LiveEvent) {
  if (e.type === 'hello') setState({ approvals: e.approvals, desktopByServer: e.desktop_notifications, connected: true });
  if (e.type === 'approvals') setState({ approvals: e.count });
  if (e.type === 'approval') popApproval(e);
  for (const l of [...listeners]) { try { l(e); } catch { /* one bad page must not stop the rest */ } }
  if (e.type === 'lock') {
    // Someone locked the vault (another tab, auto-lock, a restart): show the unlock screen
    api.setSessionToken(null);
    setTimeout(() => location.reload(), 300);
  }
}

/** Starts the stream once; reconnects with backoff until the vault locks. */
export function startLive(): void {
  if (ctrl) return;
  ctrl = new AbortController();
  const signal = ctrl.signal;
  void (async () => {
    let wait = 1000;
    while (!signal.aborted) {
      try {
        await api.streamEvents(dispatch, signal);
        wait = 1000;
      } catch (err: unknown) {
        if (signal.aborted) return;
        if ((err as { status?: number }).status === 401) {
          // Locked or restarted server: the token is gone
          setState({ connected: false });
          api.setSessionToken(null);
          location.reload();
          return;
        }
      }
      setState({ connected: false });
      await new Promise((r) => setTimeout(r, wait));
      wait = Math.min(wait * 2, 15_000);
    }
  })();
}

export function stopLive(): void {
  ctrl?.abort();
  ctrl = null;
  setState({ connected: false });
}
