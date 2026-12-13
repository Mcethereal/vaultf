/**
 * Owner UI routes for "Import .env". UI auth only: agents cannot import.
 */
import type { Router, Request, Response } from 'express';
import { requireUiAuth } from '../server/middleware.js';
import { writeAudit } from '../server/audit.js';
import { redactText } from '../shared/redact.js';
import { ImportError, parseImport, previewImport, commitImport, cancelImport, type CommitFile, type ImportTarget } from './env-import.js';

function ok<T>(res: Response, data: T, status = 200) { res.status(status).json({ ok: true, data }); }
function wrap(fn: (req: Request, res: Response) => Promise<void>) {
  return (req: Request, res: Response) => {
    fn(req, res).catch((e: unknown) => {
      // Error messages here never contain values (they name files, keys and lines only),
      // and redactText is a second guard.
      res.status(400).json({ ok: false, error: e instanceof ImportError ? e.message : redactText(e instanceof Error ? e.message : 'Import failed') });
    });
  };
}

export function registerImportRoutes(r: Router): void {
  r.post('/api/import/env', requireUiAuth, wrap(async (req, res) => {
    const b = req.body as { files?: Array<{ name: string; text: string }>; targets?: Array<ImportTarget | null> };
    const preview = parseImport(b.files ?? [], b.targets);
    // Drop our reference to the request's copy of the text as soon as it is parsed
    if (b.files) for (const f of b.files) f.text = '';
    ok(res, preview);
  }));

  r.post('/api/import/env/:id/preview', requireUiAuth, wrap(async (req, res) => {
    const b = req.body as { targets?: Array<ImportTarget | null> };
    ok(res, previewImport(String(req.params['id']), b.targets));
  }));

  r.post('/api/import/env/:id/commit', requireUiAuth, wrap(async (req, res) => {
    const b = req.body as { files?: CommitFile[] };
    const results = commitImport(String(req.params['id']), b.files ?? []);
    for (const f of results) {
      await writeAudit({
        profile_id: f.profile_id,
        item_id: null,
        item_label: `${f.name} (${f.imported} ${f.imported === 1 ? 'key' : 'keys'})`,
        action: 'import',
        caller: 'ui',
        ip: req.callerIp,
      });
    }
    ok(res, { files: results });
  }));

  r.delete('/api/import/env/:id', requireUiAuth, wrap(async (req, res) => {
    cancelImport(String(req.params['id']));
    ok(res, { cancelled: true });
  }));
}
