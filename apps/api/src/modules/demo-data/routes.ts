/**
 * Admin → Demo data (registered under /admin, so requireAdmin already ran). Super admins only:
 *   GET  /admin/demo-data/preview  exact counts of what would be removed / kept, and the IDLE to reverse (read-only)
 *   POST /admin/demo-data/remove   { confirm: "REMOVE DEMO DATA" } → removes everything in one transaction (idempotent)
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

export default async function demoDataRoutes(app: FastifyInstance) {
  app.get('/demo-data/preview', async (req) => {
    requireSuperAdmin(req);
    return previewDemoData();
  });

  app.post('/demo-data/remove', { config: { rateLimit: { max: config.isTest ? 1000 : 5, timeWindow: '1 minute' } } }, async (req) => {
    const a = requireSuperAdmin(req);
    const body = parse(z.object({ confirm: z.string().max(100) }), req.body ?? {});
    if (body.confirm.trim() !== CONFIRM_PHRASE) throw badRequest(`Type ${CONFIRM_PHRASE} exactly to confirm.`);
    const result = await removeDemoData(req, { id: a.user.id, email: a.user.email });
    swrForget('public.'); // public counters reflect the removal immediately, not after the 60 s cache window
    return result;
  });
}
