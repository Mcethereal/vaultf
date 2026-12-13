/**
 * "Import .env" modal: pick or drop files -> preview -> confirm -> optional
 * secure delete of the source files.
 *
 * Plaintext rules on this side:
 *   - Files are read with File.text() into a local variable, sent once to the
 *     server to parse, and the variable is dropped right away. Nothing goes to
 *     localStorage, the clipboard or the console.
 *   - The preview the server returns holds masked values only, so the DOM never
 *     contains a full value.
 */
import * as api from '../client.js';
import type { FilePreview, ImportPreview, ImportTarget, ConflictAction, Profile } from '../client.js';
import { toast } from './toast.js';
import { escHtml, refreshSidebar } from '../app.js';
import { icon } from '../icons.js';

const MAX_TOTAL_BYTES = 900 * 1024; // the API accepts 1 MB bodies

/** A picked file, with its handle when the browser gives one (needed to delete it later). */
interface Picked { file: File; handle?: FileSystemFileHandleLike }

/** The parts of FileSystemFileHandle used here (remove() is Chromium-only). */
interface FileSystemFileHandleLike {
  kind: 'file';
  name: string;
  getFile(): Promise<File>;
  createWritable?(): Promise<{ write(d: BufferSource): Promise<void>; close(): Promise<void> }>;
  remove?(): Promise<void>;
  requestPermission?(d: { mode: 'readwrite' }): Promise<PermissionState>;
}

interface FileChoice {
  targetMode: string;      // a profile id, or '__new__'
  newName: string;
  tag: string;
  excluded: Set<string>;
  conflicts: Record<string, ConflictAction>;
}

export function openEnvImport(currentProfileId: string, onDone: () => void) {
  const overlay = document.createElement('div');
  overlay.className = 'modal-overlay';
  overlay.innerHTML = `<div class="modal envimp" style="max-width:880px">
    <style>
      .envimp .drop { border:2px dashed var(--border); border-radius:14px; padding:34px 20px; text-align:center; color:var(--muted); transition:border-color .15s, background .15s; }
      .envimp .drop.over { border-color:var(--accent); background:rgba(99,102,241,.08); color:var(--text); }
      .envimp .drop b { color:var(--text); }
      .envimp .file { border:1.5px solid var(--border); border-radius:12px; margin-bottom:14px; overflow:hidden; }
      .envimp .file-head { display:flex; flex-wrap:wrap; gap:10px; align-items:end; padding:12px 14px; background:var(--surface-2); }
      .envimp .file-head .fname { font-family:var(--mono); font-weight:600; font-size:13px; flex:1 1 180px; align-self:center; }
      .envimp .file-head label { font-size:11px; margin-bottom:3px; }
      .envimp .file-head select, .envimp .file-head input { font-size:12.5px; padding:6px 8px; }
      .envimp .counts { display:flex; gap:6px; padding:8px 14px 0; font-size:12px; }
      .envimp .chip { padding:2px 8px; border-radius:99px; font-weight:600; font-size:11.5px; }
      .envimp .st-new { background:rgba(16,185,129,.15); color:var(--success); }
      .envimp .st-duplicate { background:var(--surface-2); color:var(--muted); }
      .envimp .st-conflict { background:rgba(245,158,11,.16); color:var(--warn); }
      .envimp .problems { margin:8px 14px 0; padding:8px 10px; border-radius:8px; background:rgba(239,68,68,.07); font-size:12px; }
      .envimp .problems div { margin:2px 0; }
      .envimp table { width:100%; border-collapse:collapse; font-size:12.5px; margin-top:6px; }
      .envimp th { text-align:left; font-size:11px; color:var(--muted); font-weight:600; padding:6px 14px; border-bottom:1px solid var(--border); }
      .envimp td { padding:5px 14px; border-bottom:1px solid var(--border); vertical-align:middle; }
      .envimp tr:last-child td { border-bottom:none; }
      .envimp td.k { font-family:var(--mono); font-weight:500; }
      .envimp td.v { font-family:var(--mono); color:var(--muted); letter-spacing:.5px; }
      .envimp tr.off td.k, .envimp tr.off td.v { opacity:.45; }
      .envimp td select { font-size:12px; padding:3px 6px; }
      .envimp .rows { max-height:320px; overflow-y:auto; }
      .envimp .note { font-size:12px; color:var(--muted); margin-top:10px; line-height:1.5; }
      .envimp .result { display:flex; gap:10px; align-items:center; justify-content:space-between; padding:10px 14px; border:1.5px solid var(--border); border-radius:12px; margin-bottom:10px; }
    </style>
    <div class="modal-title" style="display:flex;align-items:center;gap:8px">${icon('env', 18)} Import .env</div>
    <div id="ei-body"></div>
    <div class="modal-actions" id="ei-actions"></div>
  </div>`;
  document.body.appendChild(overlay);

  const body = overlay.querySelector<HTMLElement>('#ei-body')!;
  const actions = overlay.querySelector<HTMLElement>('#ei-actions')!;

  let profiles: Profile[] = [];
  let picked: Picked[] = [];
  let preview: ImportPreview | null = null;
  let choices: FileChoice[] = [];
  let committed = false;

  function close() {
    if (preview && !committed) api.importEnvCancel(preview.import_id).catch(() => {});
    preview = null;
    picked = [];
    overlay.remove();
  }
  overlay.addEventListener('click', (e) => { if (e.target === overlay) close(); });
  overlay.addEventListener('keydown', (e) => { if (e.key === 'Escape') close(); });
  // A file dropped beside the drop zone must not make the browser open it
  overlay.addEventListener('dragover', (e) => e.preventDefault());
  overlay.addEventListener('drop', (e) => e.preventDefault());

  // ── Step 1: pick ──────────────────────────────────────────────────────────

  function renderPick() {
    body.innerHTML = `
      <div class="drop" id="ei-drop">
        <div style="margin-bottom:10px">${icon('file', 26)}</div>
        <div><b>Drop .env files here</b> or</div>
        <button class="btn-primary btn-sm" id="ei-choose" style="margin-top:10px">Choose files</button>
        <input type="file" id="ei-input" multiple accept=".env,.txt,text/plain,*" style="display:none" />
      </div>
      <div class="note">
        Files are read in your browser's memory and parsed by VaultF on this computer. Nothing is written to disk until you confirm,
        and then only encrypted. You'll see each key with a masked value first.
      </div>`;
    actions.innerHTML = `<button class="btn-ghost" id="ei-cancel">Cancel</button>`;
    actions.querySelector('#ei-cancel')!.addEventListener('click', close);

    const drop = body.querySelector<HTMLElement>('#ei-drop')!;
    const input = body.querySelector<HTMLInputElement>('#ei-input')!;
    body.querySelector('#ei-choose')!.addEventListener('click', async () => {
      const picker = (window as unknown as { showOpenFilePicker?: (o: unknown) => Promise<FileSystemFileHandleLike[]> }).showOpenFilePicker;
      if (picker) {
        try {
          const handles = await picker({ multiple: true, excludeAcceptAllOption: false });
          const files = await Promise.all(handles.map(async (h) => ({ file: await h.getFile(), handle: h })));
          await start(files);
        } catch (e) {
          if ((e as Error)?.name !== 'AbortError') input.click();
        }
      } else {
        input.click();
      }
    });
    input.addEventListener('change', () => {
      void start([...(input.files ?? [])].map((file) => ({ file })));
      input.value = '';
    });
    drop.addEventListener('dragover', (e) => { e.preventDefault(); drop.classList.add('over'); });
    drop.addEventListener('dragleave', () => drop.classList.remove('over'));
    drop.addEventListener('drop', async (e) => {
      e.preventDefault();
      drop.classList.remove('over');
      const items = [...(e.dataTransfer?.items ?? [])].filter((i) => i.kind === 'file');
      // Ask for handles synchronously (the list empties after the first await)
      const pending = items.map((it) => {
        const getHandle = (it as unknown as { getAsFileSystemHandle?: () => Promise<FileSystemFileHandleLike | null> }).getAsFileSystemHandle;
        return { file: it.getAsFile(), handle: getHandle ? getHandle.call(it).catch(() => null) : Promise.resolve(null) };
      });
      const files: Picked[] = [];
      for (const p of pending) {
        const h = await p.handle;
        if (p.file) files.push(h && h.kind === 'file' ? { file: p.file, handle: h } : { file: p.file });
      }
      await start(files);
    });
  }

  async function start(files: Picked[]) {
    if (!files.length) return;
    const total = files.reduce((n, f) => n + f.file.size, 0);
    if (total > MAX_TOTAL_BYTES) { toast('Those files are too large for one import (max ~900 KB). Import fewer at once.', 'error', 5000); return; }
    picked = files;
    body.innerHTML = `<div class="note" style="text-align:center;padding:30px">Reading ${files.length} file${files.length > 1 ? 's' : ''}...</div>`;
    try {
      profiles = await api.listProfiles();
      const targets: Array<ImportTarget | null> = files.map(() => currentProfileId ? { profile_id: currentProfileId } : null);
      // The text lives only in this array, which is passed straight on and not kept
      let payload: Array<{ name: string; text: string }> | null = await Promise.all(files.map(async (f) => ({ name: f.file.name, text: await f.file.text() })));
      try {
        preview = await api.importEnvParse(payload, targets);
      } finally {
        for (const p of payload) p.text = '';
        payload = null;
      }
      choices = preview.files.map((f) => ({
        targetMode: f.target.profile_id ?? '__new__',
        newName: f.suggested_profile,
        tag: '',
        excluded: new Set<string>(),
        conflicts: {},
      }));
      renderPreview();
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Could not read the file', 'error', 5000);
      renderPick();
    }
  }

  // ── Step 2: preview ───────────────────────────────────────────────────────

  function targetsFromChoices(): Array<ImportTarget | null> {
    return choices.map((c) => c.targetMode === '__new__' ? { new_profile: c.newName.trim() || 'Imported' } : { profile_id: c.targetMode });
  }

  async function retarget() {
    if (!preview) return;
    try {
      preview = await api.importEnvPreview(preview.import_id, targetsFromChoices());
      renderPreview();
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Preview failed', 'error', 5000);
      if (/expired|already used/.test(String((e as Error)?.message))) { preview = null; renderPick(); }
    }
  }

  function selectedCount(f: FilePreview, c: FileChoice): number {
    return f.rows.filter((r) => isWritten(r.status, r.key, c)).length;
  }
  function isWritten(status: string, key: string, c: FileChoice): boolean {
    if (c.excluded.has(key) || status === 'duplicate') return false;
    if (status === 'conflict') return (c.conflicts[key] ?? 'skip') !== 'skip';
    return true;
  }

  function renderPreview() {
    if (!preview) return;
    const p = preview;
    body.innerHTML = p.files.map((f, i) => {
      const c = choices[i]!;
      const opts = profiles.map((pr) => `<option value="${escHtml(pr.id)}" ${c.targetMode === pr.id ? 'selected' : ''}>${escHtml(pr.display)}</option>`).join('');
      const rows = f.rows.map((r) => {
        const off = !isWritten(r.status, r.key, c);
        const checked = !c.excluded.has(r.key) && r.status !== 'duplicate';
        const action = c.conflicts[r.key] ?? 'skip';
        return `<tr class="${off ? 'off' : ''}">
          <td style="width:30px"><input type="checkbox" data-f="${i}" data-key="${escHtml(r.key)}" ${checked ? 'checked' : ''} ${r.status === 'duplicate' ? 'disabled title="Already in the vault with this value"' : ''} /></td>
          <td class="k">${escHtml(r.key)}</td>
          <td class="v" title="${r.length} characters">${escHtml(r.masked)}</td>
          <td><span class="chip st-${r.status}">${r.status}</span></td>
          <td>${r.status === 'conflict' ? `<select data-conf="${i}" data-key="${escHtml(r.key)}" ${c.excluded.has(r.key) ? 'disabled' : ''}>
                <option value="skip" ${action === 'skip' ? 'selected' : ''}>Skip</option>
                <option value="overwrite" ${action === 'overwrite' ? 'selected' : ''}>Overwrite</option>
                <option value="keep_both" ${action === 'keep_both' ? 'selected' : ''}>Keep both</option>
              </select>` : r.status === 'duplicate' ? '<span class="text-muted" style="font-size:11.5px">already stored</span>' : ''}</td>
        </tr>`;
      }).join('');
      return `<div class="file">
        <div class="file-head">
          <div class="fname">${icon('file', 13)} ${escHtml(f.name)}</div>
          <div><label>Into profile</label>
            <select data-target="${i}">${opts}<option value="__new__" ${c.targetMode === '__new__' ? 'selected' : ''}>+ New profile...</option></select></div>
          ${c.targetMode === '__new__' ? `<div><label>New profile name</label><input data-newname="${i}" value="${escHtml(c.newName)}" style="width:160px" /></div>` : ''}
          <div><label>Tag / group</label><input data-tag="${i}" value="${escHtml(c.tag)}" placeholder="e.g. ${escHtml(f.suggested_profile)}" style="width:150px" /></div>
        </div>
        <div class="counts">
          <span class="chip st-new">${f.counts.new} new</span>
          <span class="chip st-duplicate">${f.counts.duplicate} duplicate</span>
          <span class="chip st-conflict">${f.counts.conflict} conflicting</span>
          <span style="flex:1"></span>
          ${f.rows.length ? `<button class="btn-ghost btn-xs" data-all="${i}">All</button><button class="btn-ghost btn-xs" data-none="${i}">None</button>` : ''}
        </div>
        ${f.problems.length ? `<div class="problems">${f.problems.map((pr) => `<div>${icon(pr.severity === 'error' ? 'warning' : 'info', 12)} Line ${pr.line}${pr.key ? ` (${escHtml(pr.key)})` : ''}: ${escHtml(pr.message)}${pr.severity === 'error' ? ', skipped' : ''}</div>`).join('')}</div>` : ''}
        ${f.rows.length ? `<div class="rows"><table><thead><tr><th></th><th>Key</th><th>Value</th><th>Status</th><th>If it conflicts</th></tr></thead><tbody>${rows}</tbody></table></div>`
          : '<div class="note" style="padding:0 14px 12px">No keys found in this file.</div>'}
      </div>`;
    }).join('') + `<div class="note">Values stay masked here. After the import you can reveal any of them from its card.</div>`;

    const total = p.files.reduce((n, f, i) => n + selectedCount(f, choices[i]!), 0);
    actions.innerHTML = `
      <span class="text-muted" style="margin-right:auto;align-self:center;font-size:12.5px">${total} key${total === 1 ? '' : 's'} will be written</span>
      <button class="btn-ghost" id="ei-back">Back</button>
      <button class="btn-primary" id="ei-go" ${total === 0 ? 'disabled' : ''}>Import ${total} key${total === 1 ? '' : 's'}</button>`;
    actions.querySelector('#ei-back')!.addEventListener('click', () => {
      if (preview) api.importEnvCancel(preview.import_id).catch(() => {});
      preview = null; picked = []; renderPick();
    });
    actions.querySelector('#ei-go')!.addEventListener('click', commit);

    body.querySelectorAll<HTMLInputElement>('input[type=checkbox][data-key]').forEach((cb) => cb.addEventListener('change', () => {
      const c = choices[Number(cb.dataset['f'])]!;
      if (cb.checked) c.excluded.delete(cb.dataset['key']!); else c.excluded.add(cb.dataset['key']!);
      renderPreview();
    }));
    body.querySelectorAll<HTMLSelectElement>('select[data-conf]').forEach((s) => s.addEventListener('change', () => {
      choices[Number(s.dataset['conf'])]!.conflicts[s.dataset['key']!] = s.value as ConflictAction;
      renderPreview();
    }));
    body.querySelectorAll<HTMLButtonElement>('[data-all]').forEach((b) => b.addEventListener('click', () => {
      choices[Number(b.dataset['all'])]!.excluded.clear(); renderPreview();
    }));
    body.querySelectorAll<HTMLButtonElement>('[data-none]').forEach((b) => b.addEventListener('click', () => {
      const i = Number(b.dataset['none']);
      for (const r of p.files[i]!.rows) choices[i]!.excluded.add(r.key);
      renderPreview();
    }));
    body.querySelectorAll<HTMLSelectElement>('select[data-target]').forEach((s) => s.addEventListener('change', () => {
      choices[Number(s.dataset['target'])]!.targetMode = s.value;
      void retarget();
    }));
    body.querySelectorAll<HTMLInputElement>('input[data-newname]').forEach((inp) => inp.addEventListener('change', () => {
      choices[Number(inp.dataset['newname'])]!.newName = inp.value;
      void retarget();
    }));
    body.querySelectorAll<HTMLInputElement>('input[data-tag]').forEach((inp) => inp.addEventListener('input', () => {
      choices[Number(inp.dataset['tag'])]!.tag = inp.value;
    }));
  }

  // ── Step 3: commit and offer to delete the source ────────────────────────

  async function commit() {
    if (!preview) return;
    const btn = actions.querySelector<HTMLButtonElement>('#ei-go');
    if (btn) { btn.disabled = true; btn.textContent = 'Importing...'; }
    const targets = targetsFromChoices();
    try {
      const res = await api.importEnvCommit(preview.import_id, preview.files.map((f, i) => ({
        index: f.index,
        target: targets[i]!,
        ...(choices[i]!.tag.trim() ? { tag: choices[i]!.tag.trim() } : {}),
        exclude: [...choices[i]!.excluded],
        conflicts: choices[i]!.conflicts,
      })));
      committed = true;
      preview = null;
      const n = res.files.reduce((a, f) => a + f.imported, 0);
      toast(`Imported ${n} key${n === 1 ? '' : 's'}`, 'success');
      if (targets.some((t) => t && 'new_profile' in t)) await refreshSidebar();
      onDone();
      renderDone(res.files);
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Import failed', 'error', 6000);
      // The server wipes the parsed values on any commit attempt
      preview = null;
      renderPick();
    }
  }

  function renderDone(files: api.CommitFileResult[]) {
    const canRemove = (h?: FileSystemFileHandleLike) => !!h && typeof h.remove === 'function' && typeof h.createWritable === 'function';
    body.innerHTML = files.map((f, i) => {
      const src = picked.find((p) => p.file.name === f.name);
      const parts = [
        f.created ? `${f.created} new` : '', f.overwritten ? `${f.overwritten} overwritten` : '',
        f.kept_both ? `${f.kept_both} kept as a second copy` : '', f.skipped ? `${f.skipped} skipped` : '',
      ].filter(Boolean).join(', ');
      return `<div class="result">
        <div>
          <div style="font-weight:600">${icon('check', 13)} <span style="font-family:var(--mono)">${escHtml(f.name)}</span> → ${escHtml(f.profile_display)}</div>
          <div class="text-muted" style="font-size:12px;margin-top:2px">${escHtml(parts || 'nothing to write')}</div>
        </div>
        ${f.imported > 0 ? (canRemove(src?.handle)
          ? `<button class="btn-danger btn-sm" data-shred="${i}">${icon('trash', 13)} Securely delete file</button>`
          : `<span class="text-muted" style="font-size:11.5px;max-width:250px;text-align:right">This browser can't delete files. Delete ${escHtml(f.name)} yourself now that it's in the vault.</span>`) : ''}
      </div>`;
    }).join('') + `<div class="note">Secure delete overwrites the file with random bytes, then removes it. On SSDs the drive may still keep old blocks, so rotate any key that must never be recovered.</div>`;
    actions.innerHTML = `<button class="btn-primary" id="ei-close">Done</button>`;
    actions.querySelector('#ei-close')!.addEventListener('click', close);

    body.querySelectorAll<HTMLButtonElement>('[data-shred]').forEach((b) => b.addEventListener('click', async () => {
      const f = files[Number(b.dataset['shred'])]!;
      const src = picked.find((p) => p.file.name === f.name);
      if (!src?.handle || !confirm(`Overwrite and delete ${f.name} from your disk? This can't be undone.`)) return;
      b.disabled = true;
      try {
        await shred(src.handle, src.file.size);
        b.outerHTML = `<span style="color:var(--success);font-size:12.5px;font-weight:600">${icon('check', 13)} Deleted</span>`;
      } catch (e) {
        b.disabled = false;
        toast(`Could not delete ${f.name}: ${e instanceof Error ? e.message : 'permission denied'}`, 'error', 6000);
      }
    }));
  }

  renderPick();
}

/** Overwrite a picked file with random bytes, then remove it. */
async function shred(h: FileSystemFileHandleLike, size: number): Promise<void> {
  if (h.requestPermission && (await h.requestPermission({ mode: 'readwrite' })) !== 'granted') throw new Error('permission denied');
  const w = await h.createWritable!();
  const chunk = new Uint8Array(Math.min(Math.max(size, 1), 64 * 1024));
  let left = Math.max(size, 1);
  while (left > 0) {
    const n = Math.min(left, chunk.length);
    crypto.getRandomValues(chunk);
    await w.write(chunk.subarray(0, n));
    left -= n;
  }
  await w.close();
  await h.remove!();
}
