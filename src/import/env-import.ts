/**
 * Import secrets from .env files: parse -> preview -> commit.
 *
 * Plaintext handling:
 *   - The UI reads the file in the browser and sends its text once, to parse().
 *     Nothing here writes it to disk, a log, a temp file or the clipboard.
 *   - Parsed values are held only in this process, as Buffers, under a random
 *     import id. They are zero-filled and dropped after commit, on cancel, after
 *     PENDING_TTL_MS, and the moment the vault locks.
 *   - The preview carries masked values only. Statuses (new / duplicate /
 *     conflict) are worked out here, so the UI never needs a real value.
 *   - Each value is stored through createSecret()/updateSecret(), i.e. the
 *     vault's own field encryption.
 */
import { randomBytes, timingSafeEqual } from 'node:crypto';
import { parseDotenv, maskValue, profileNameFromFile, type DotenvProblem } from './dotenv.js';
import { getKey, onLock } from '../server/session.js';
import { getProfile, createProfile, randomColor } from '../server/profiles.js';
import { listSecrets, getSecret, createSecret, updateSecret } from '../server/secrets.js';
import type { SecretMeta } from '../shared/types.js';

export class ImportError extends Error {}

export const MAX_FILES = 20;
export const MAX_FILE_BYTES = 256 * 1024;
export const PENDING_TTL_MS = 15 * 60 * 1000;

export type RowStatus = 'new' | 'duplicate' | 'conflict';
export type ConflictAction = 'skip' | 'overwrite' | 'keep_both';

/** Where a file's keys go: an existing profile, or a new profile created at commit. */
export type ImportTarget = { profile_id: string } | { new_profile: string };

interface PendingEntry { key: string; line: number; value: Buffer }
interface PendingFile { name: string; entries: PendingEntry[]; problems: DotenvProblem[] }
interface PendingImport { id: string; created_at: number; files: PendingFile[]; timer: NodeJS.Timeout }

export interface PreviewRow {
  key: string;
  line: number;
  masked: string;
  length: number;
  status: RowStatus;
}

export interface FilePreview {
  index: number;
  name: string;
  target: { profile_id: string | null; display: string; is_new: boolean };
  suggested_profile: string;
  rows: PreviewRow[];
  problems: DotenvProblem[];
  counts: Record<RowStatus, number>;
}

export interface ImportPreview {
  import_id: string;
  expires_at: number;
  files: FilePreview[];
}

export interface CommitFile {
  index: number;
  target: ImportTarget;
  /** Tag or group added to every secret from this file, e.g. platform-prod. */
  tag?: string;
  /** Keys to leave out (unticked in the preview). */
  exclude?: string[];
  /** What to do with each conflicting key. Missing means skip. */
  conflicts?: Record<string, ConflictAction>;
}

export interface CommitFileResult {
  name: string;
  profile_id: string;
  profile_display: string;
  created: number;
  overwritten: number;
  kept_both: number;
  skipped: number;
  /** Keys written (created, overwritten or kept as a second copy). */
  imported: number;
}

const pending = new Map<string, PendingImport>();

function wipe(p: PendingImport): void {
  clearTimeout(p.timer);
  for (const f of p.files) for (const e of f.entries) e.value.fill(0);
  p.files.length = 0;
  pending.delete(p.id);
}

onLock(() => { for (const p of [...pending.values()]) wipe(p); });

function take(id: string): PendingImport {
  const p = pending.get(id);
  if (!p) throw new ImportError('This import has expired or was already used. Pick the file again.');
  return p;
}

export function cancelImport(id: string): void {
  const p = pending.get(id);
  if (p) wipe(p);
}

/** For tests and diagnostics: how many imports are holding parsed values right now. */
export function pendingImportCount(): number { return pending.size; }

// ─── Parse ────────────────────────────────────────────────────────────────────

export function parseImport(files: Array<{ name: string; text: string }>, targets?: Array<ImportTarget | null>): ImportPreview {
  getKey(); // throws when locked
  if (!Array.isArray(files) || files.length === 0) throw new ImportError('No files given');
  if (files.length > MAX_FILES) throw new ImportError(`At most ${MAX_FILES} files at once`);

  const parsed: PendingFile[] = files.map((f, i) => {
    const name = String(f?.name ?? `file-${i + 1}.env`).split(/[\\/]/).pop()!.slice(0, 200);
    if (typeof f?.text !== 'string') throw new ImportError(`${name}: no file contents`);
    if (Buffer.byteLength(f.text, 'utf8') > MAX_FILE_BYTES) throw new ImportError(`${name}: larger than ${MAX_FILE_BYTES / 1024} KB, not a .env file?`);
    const { entries, problems } = parseDotenv(f.text);
    return {
      name,
      problems,
      entries: entries.map((e) => ({ key: e.key, line: e.line, value: Buffer.from(e.value, 'utf8') })),
    };
  });

  const id = randomBytes(16).toString('hex');
  const created_at = Date.now();
  const p: PendingImport = { id, created_at, files: parsed, timer: setTimeout(() => cancelImport(id), PENDING_TTL_MS) };
  p.timer.unref?.();
  pending.set(id, p);
  return buildPreview(p, targets);
}

/** Recompute statuses for new targets, from the values already held (nothing is re-sent). */
export function previewImport(id: string, targets?: Array<ImportTarget | null>): ImportPreview {
  getKey();
  return buildPreview(take(id), targets);
}

// ─── Status ───────────────────────────────────────────────────────────────────

interface Existing { id: string; label: string; var_name?: string }

function existingInProfile(profileId: string): Map<string, Existing[]> {
  const byKey = new Map<string, Existing[]>();
  for (const s of listSecrets(profileId)) {
    const names = new Set([s.label, s.metadata.var_name].filter((x): x is string => !!x));
    for (const n of names) {
      const list = byKey.get(n) ?? [];
      list.push({ id: s.id, label: s.label });
      byKey.set(n, list);
    }
  }
  return byKey;
}

function sameValue(stored: string, incoming: Buffer): boolean {
  const a = Buffer.from(stored, 'utf8');
  const ok = a.length === incoming.length && timingSafeEqual(a, incoming);
  a.fill(0);
  return ok;
}

/** new: no secret with this name; duplicate: one has this exact value; conflict: same name, other value. */
function statusOf(matches: Existing[] | undefined, value: Buffer): { status: RowStatus; conflictId?: string } {
  if (!matches?.length) return { status: 'new' };
  for (const m of matches) {
    if (sameValue(getSecret(m.id).value, value)) return { status: 'duplicate' };
  }
  return { status: 'conflict', conflictId: matches[0]!.id };
}

function resolveTarget(file: PendingFile, t: ImportTarget | null | undefined): { profile_id: string | null; display: string; is_new: boolean } {
  if (t && 'profile_id' in t) {
    const prof = getProfile(t.profile_id);
    if (!prof) throw new ImportError(`Profile "${t.profile_id}" not found`);
    return { profile_id: prof.id, display: prof.display, is_new: false };
  }
  const display = (t && 'new_profile' in t && t.new_profile.trim()) || profileNameFromFile(file.name);
  return { profile_id: null, display: display.slice(0, 48), is_new: true };
}

function buildPreview(p: PendingImport, targets?: Array<ImportTarget | null>): ImportPreview {
  const cache = new Map<string, Map<string, Existing[]>>();
  const files = p.files.map((f, index): FilePreview => {
    const target = resolveTarget(f, targets?.[index]);
    let existing: Map<string, Existing[]> | undefined;
    if (target.profile_id) {
      existing = cache.get(target.profile_id) ?? existingInProfile(target.profile_id);
      cache.set(target.profile_id, existing);
    }
    const counts: Record<RowStatus, number> = { new: 0, duplicate: 0, conflict: 0 };
    const rows = f.entries.map((e): PreviewRow => {
      const { status } = statusOf(existing?.get(e.key), e.value);
      counts[status]++;
      const v = e.value.toString('utf8');
      return { key: e.key, line: e.line, masked: maskValue(v), length: [...v].length, status };
    });
    return { index, name: f.name, target, suggested_profile: profileNameFromFile(f.name), rows, problems: f.problems, counts };
  });
  return { import_id: p.id, expires_at: p.created_at + PENDING_TTL_MS, files };
}

// ─── Commit ───────────────────────────────────────────────────────────────────

function cleanTag(tag: string | undefined): string | undefined {
  const t = (tag ?? '').trim().toLowerCase().replace(/[^a-z0-9._-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 48);
  return t || undefined;
}

function withTag(meta: SecretMeta, tag: string | undefined): SecretMeta {
  if (!tag) return meta;
  const tags = new Set(meta.tags ?? []);
  tags.add(tag);
  return { ...meta, tags: [...tags] };
}

/**
 * Write the chosen keys. Statuses are checked again here, against the vault as
 * it is now. The parsed values are wiped whatever the outcome.
 */
export function commitImport(id: string, choices: CommitFile[]): CommitFileResult[] {
  getKey();
  const p = take(id);
  try {
    if (!Array.isArray(choices) || choices.length === 0) throw new ImportError('Nothing to import');
    const seen = new Set<number>();
    for (const c of choices) {
      if (!p.files[c.index]) throw new ImportError(`Unknown file #${c.index}`);
      if (seen.has(c.index)) throw new ImportError(`File #${c.index} given twice`);
      seen.add(c.index);
    }
    // Validate every target before writing anything
    const resolved = choices.map((c) => ({ c, file: p.files[c.index]!, target: resolveTarget(p.files[c.index]!, c.target) }));

    const results: CommitFileResult[] = [];
    const newProfiles = new Map<string, { id: string; display: string }>();
    for (const { c, file, target } of resolved) {
      let profileId = target.profile_id;
      let display = target.display;
      if (!profileId) {
        // Two files may ask for the same new profile name: create it once
        const key = display.toLowerCase();
        let prof = newProfiles.get(key);
        if (!prof) {
          const made = createProfile({ display, color: randomColor() });
          prof = { id: made.id, display: made.display };
          newProfiles.set(key, prof);
        }
        profileId = prof.id;
        display = prof.display;
      }

      const tag = cleanTag(c.tag);
      const exclude = new Set(c.exclude ?? []);
      const res: CommitFileResult = { name: file.name, profile_id: profileId, profile_display: display, created: 0, overwritten: 0, kept_both: 0, skipped: 0, imported: 0 };
      const note = `Imported from ${file.name}`;

      // Read once per file; rows written below are added to it, so a key that
      // repeats across files into the same profile is still seen.
      const existing = existingInProfile(profileId);
      const remember = (id: string, key: string) => {
        const list = existing.get(key) ?? [];
        list.push({ id, label: key });
        existing.set(key, list);
      };
      for (const e of file.entries) {
        if (exclude.has(e.key)) { res.skipped++; continue; }
        const { status, conflictId } = statusOf(existing.get(e.key), e.value);
        if (status === 'duplicate') { res.skipped++; continue; }

        const meta = withTag({ var_name: e.key, notes: note }, tag);
        if (status === 'new') {
          remember(createSecret({ profile_id: profileId, category: 'env', label: e.key, value: e.value.toString('utf8'), metadata: meta }).id, e.key);
          res.created++;
          continue;
        }
        const action: ConflictAction = c.conflicts?.[e.key] ?? 'skip';
        if (action === 'overwrite') {
          const old = getSecret(conflictId!);
          updateSecret(conflictId!, { value: e.value.toString('utf8'), metadata: withTag(old.metadata, tag) });
          res.overwritten++;
        } else if (action === 'keep_both') {
          remember(createSecret({ profile_id: profileId, category: 'env', label: e.key, value: e.value.toString('utf8'), metadata: meta }).id, e.key);
          res.kept_both++;
        } else {
          res.skipped++;
        }
      }
      res.imported = res.created + res.overwritten + res.kept_both;
      results.push(res);
    }
    return results;
  } finally {
    wipe(p);
  }
}
