/**
 * Desktop notifications for things that wait for the owner: an agent asking
 * to use a credential, a mail draft that needs approval, a board task for the
 * owner. On Windows this shows a native toast (through PowerShell, no extra
 * dependencies); clicking it opens the VaultF UI on the Agents page.
 *
 * Off with DESKTOP_NOTIFICATIONS=false. Toasts carry names and labels only,
 * never secret values or mail bodies.
 */
import { spawn } from 'node:child_process';
import { subscribe, type HubEvent } from './events.js';

type Approval = Extract<HubEvent, { type: 'approval' }>;

export function desktopNotificationsEnabled(): boolean {
  const v = (process.env['DESKTOP_NOTIFICATIONS'] ?? '').toLowerCase();
  if (v === 'false' || v === '0' || v === 'off') return false;
  return process.platform === 'win32';
}

export function uiUrl(page = 'agents'): string {
  const port = parseInt(process.env['PORT'] ?? '4737', 10);
  return `http://127.0.0.1:${port}/#${page}`;
}

function xmlEscape(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' }[c]!));
}

function clip(s: string, n: number): string {
  const one = s.replace(/[\r\n\t]+/g, ' ').trim();
  return one.length > n ? `${one.slice(0, n - 1)}…` : one;
}

/** Heading and line for one approval. */
export function approvalText(e: Approval): { title: string; body: string } {
  if (e.kind === 'api_grant') return { title: 'VaultF: allow API access?', body: `${clip(e.agent, 60)} wants to call APIs with "${clip(e.title, 80)}".` };
  if (e.kind === 'mail_draft') return { title: 'VaultF: approve an email?', body: `${clip(e.agent, 60)} ${clip(e.detail, 120)}: "${clip(e.title, 80)}".` };
  return { title: 'VaultF: a task for you', body: `${clip(e.agent, 60)} left you a task: "${clip(e.title, 100)}".` };
}

/** Windows toast XML. The whole toast and its button open the UI. */
export function toastXml(e: Approval, url = uiUrl(e.kind === 'board_task' ? 'board' : 'agents')): string {
  const { title, body } = approvalText(e);
  const u = xmlEscape(url);
  return `<toast activationType="protocol" launch="${u}" scenario="reminder"><visual><binding template="ToastGeneric">`
    + `<text>${xmlEscape(title)}</text><text>${xmlEscape(body)}</text><text placement="attribution">Open VaultF to decide</text>`
    + `</binding></visual><actions><action content="Open VaultF" activationType="protocol" arguments="${u}"/>`
    + `<action content="Later" activationType="system" arguments="dismiss"/></actions></toast>`;
}

/** PowerShell that shows the toast as "Windows PowerShell" (needs no app registration). */
export function toastScript(xml: string): string {
  const literal = xml.replace(/'/g, "''");
  return [
    '$ErrorActionPreference = "Stop"',
    '[Windows.UI.Notifications.ToastNotificationManager, Windows.UI.Notifications, ContentType = WindowsRuntime] | Out-Null',
    '[Windows.Data.Xml.Dom.XmlDocument, Windows.Data.Xml.Dom.XmlDocument, ContentType = WindowsRuntime] | Out-Null',
    '$doc = New-Object Windows.Data.Xml.Dom.XmlDocument',
    `$doc.LoadXml('${literal}')`,
    '$toast = [Windows.UI.Notifications.ToastNotification]::new($doc)',
    '$app = "{1AC14E77-02E7-4E5D-B744-2EB1AE5198B7}\\WindowsPowerShell\\v1.0\\powershell.exe"',
    '[Windows.UI.Notifications.ToastNotificationManager]::CreateToastNotifier($app).Show($toast)',
  ].join('\n');
}

export type ToastRunner = (script: string) => void;

const defaultRunner: ToastRunner = (script) => {
  // -EncodedCommand (UTF-16LE base64) avoids every quoting problem
  const encoded = Buffer.from(script, 'utf16le').toString('base64');
  const child = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-WindowStyle', 'Hidden', '-EncodedCommand', encoded], {
    windowsHide: true, stdio: 'ignore', detached: false,
  });
  child.on('error', () => undefined);
  child.unref();
};

let runner: ToastRunner = defaultRunner;
/** Tests replace the PowerShell runner. */
export function setToastRunner(r: ToastRunner | null): void { runner = r ?? defaultRunner; }

const shown = new Map<string, number>();

export function notifyApproval(e: Approval): boolean {
  const key = `${e.kind}:${e.id}`;
  if (shown.has(key)) return false;
  shown.set(key, Date.now());
  // Forget old ids so the map stays small
  if (shown.size > 500) for (const k of [...shown.keys()].slice(0, 250)) shown.delete(k);
  try { runner(toastScript(toastXml(e))); } catch { return false; }
  return true;
}

let started = false;
/** Called once at server start. */
export function startDesktopNotifier(force = false): () => void {
  if (started || (!force && !desktopNotificationsEnabled())) return () => undefined;
  started = true;
  const off = subscribe((e) => { if (e.type === 'approval') notifyApproval(e); });
  return () => { off(); started = false; };
}
