/**
 * Admin → Demo data (registered under /admin, so requireAdmin already ran). Super admins only:
 *   GET  /admin/demo-data/preview  exact counts of what would be removed / kept, and the IDLE to reverse (read-only)
 *   POST /admin/demo-data/remove   { confirm: "REMOVE DEMO DATA" } → removes everything in one transaction (idempotent)
 *
 * On a large production database both can take longer than the web proxy waits (~30 s), so the admin panel uses the
 * background variants, which return at once and are polled:
 *   GET  /admin/demo-data/preview?background=1   → { status: 'running' | 'done' | 'error', preview?, error?, startedAt }
 *   POST /admin/demo-data/remove  { confirm, background: true } → { status: 'running', startedAt }
 *   GET  /admin/demo-data/remove/status          → { status: 'idle' | 'running' | 'done' | 'error', result?, error? }
 */
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { requireAdmin } from '../../lib/auth.js';
import { config } from '../../lib/config.js';
import { badRequest, forbidden } from '../../lib/errors.js';
import { parse } from '../../lib/http.js';
import { swrForget } from '../../lib/swr-cache.js';
import { CONFIRM_PHRASE, previewDemoData, removeDemoData } from './service.js';

function requireSuperAdmin(req: FastifyRequest) {
  const a = requireAdmin(req);
  if (a.user.platformRole !== 'super_admin') throw forbidden('Only a super admin can remove demo data.');
  return a;
}

type Task<T> = { status: 'idle' | 'running' | 'done' | 'error'; startedAt: string | null; finishedAt: string | null; data: T | null; error: string | null };
const idleTask = <T>(): Task<T> => ({ status: 'idle', startedAt: null, finishedAt: null, data: null, error: null });
const errText = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** A finished preview is reused for this long; the panel's "Refresh" asks for a new one. */
const PREVIEW_FRESH_MS = 2 * 60_000;
let previewTask: Task<Awaited<ReturnType<typeof previewDemoData>>> = idleTask();
let removeTask: Task<Awaited<ReturnType<typeof removeDemoData>>> = idleTask();

function startPreview() {
  previewTask = { status: 'running', startedAt: new Date().toISOString(), finishedAt: null, data: null, error: null };
  const mine = previewTask;
  previewDemoData()
    .then((d) => { if (previewTask === mine) previewTask = { ...mine, status: 'done', data: d, finishedAt: new Date().toISOString() }; })
    .catch((e) => { if (previewTask === mine) previewTask = { ...mine, status: 'error', error: errText(e), finishedAt: new Date().toISOString() }; });
}

const previewView = () => ({ status: previewTask.status, startedAt: previewTask.startedAt, finishedAt: previewTask.finishedAt, preview: previewTask.data, error: previewTask.error });
const removeView = () => ({ status: removeTask.status, startedAt: removeTask.startedAt, finishedAt: removeTask.finishedAt, result: removeTask.data, error: removeTask.error });

export default async function demoDataRoutes(app: FastifyInstance) {
  app.get('/demo-data/preview', async (req) => {
    requireSuperAdmin(req);
    const q = parse(z.object({ background: z.string().optional(), refresh: z.string().optional() }), req.query ?? {});
    if (!q.background) return previewDemoData();
    const stale = previewTask.status === 'done' && previewTask.finishedAt != null && Date.now() - Date.parse(previewTask.finishedAt) > PREVIEW_FRESH_MS;
    if (previewTask.status !== 'running' && (previewTask.status === 'idle' || previewTask.status === 'error' || stale || q.refresh)) startPreview();
    return previewView();
  });

  app.post('/demo-data/remove', { config: { rateLimit: { max: config.isTest ? 1000 : 5, timeWindow: '1 minute' } } }, async (req) => {
    const a = requireSuperAdmin(req);
    const body = parse(z.object({ confirm: z.string().max(100), background: z.boolean().optional() }), req.body ?? {});
    if (body.confirm.trim() !== CONFIRM_PHRASE) throw badRequest(`Type ${CONFIRM_PHRASE} exactly to confirm.`);
    if (!body.background) {
      const result = await removeDemoData(req, { id: a.user.id, email: a.user.email });
      swrForget('public.'); // public counters reflect the removal immediately, not after the 60 s cache window
      return result;
    }
    if (removeTask.status === 'running') return removeView();
    removeTask = { status: 'running', startedAt: new Date().toISOString(), finishedAt: null, data: null, error: null };
    const mine = removeTask;
    removeDemoData(req, { id: a.user.id, email: a.user.email })
      .then((r) => {
        swrForget('public.');
        previewTask = idleTask(); // the old preview is out of date now
        if (removeTask === mine) removeTask = { ...mine, status: 'done', data: r, finishedAt: new Date().toISOString() };
      })
      .catch((e) => { if (removeTask === mine) removeTask = { ...mine, status: 'error', error: errText(e), finishedAt: new Date().toISOString() }; });
    return removeView();
  });

  app.get('/demo-data/remove/status', async (req) => {
    requireSuperAdmin(req);
    return removeView();
  });
}
