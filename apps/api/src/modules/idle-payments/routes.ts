/**
 * Paying for game skill files on-chain in IDLE. Mounted at /idle-payments.
 *   GET  /idle-payments/orders                the org's unfinished orders
 *   GET  /idle-payments/orders/:id            one order, after a fresh look at the chain
 *   POST /idle-payments/orders/:id/payment    { signature } check a transaction the buyer sent
 * Admin:
 *   GET  /idle-payments/admin/overview                     settings, money needing a person, latest orders
 *   POST /idle-payments/admin/orders/:id/release           release a file against a late or short payment
 *   POST /idle-payments/admin/transfers/:signature/handled the flagged money has been dealt with
 */
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { requireAdmin, requirePerm } from '../../lib/auth.js';
import { config } from '../../lib/config.js';
import { notFound } from '../../lib/errors.js';
import { parse } from '../../lib/http.js';
import {
  adminPayments, explorerUrl, listOrders, loadOrder, markHandled, orderView, paymentSettings, recordTransfer, refreshedOrder,
  releaseByAdmin, startSweep, stopSweep,
} from './service.js';

const Id = z.string().uuid();
export const Signature = z.string().trim().regex(/^[1-9A-HJ-NP-Za-km-z]{64,90}$/, 'Paste the transaction signature (not a wallet address)');

export default async function routes(app: FastifyInstance) {
  app.addHook('onReady', async () => { if (!config.isTest && !config.DISABLE_JOBS) startSweep(); });
  app.addHook('onClose', async () => stopSweep());

  /** The order, if it belongs to the signed-in organisation. */
  const ownOrder = async (req: FastifyRequest, perm: 'agents.read' | 'agents.update') => {
    const a = requirePerm(req, perm);
    const { id } = parse(z.object({ id: Id }), req.params);
    const o = await loadOrder(id);
    if (!o || o.orgId !== a.orgId) throw notFound('Order');
    return o;
  };

  app.get('/orders', async (req) => ({ items: await listOrders(requirePerm(req, 'agents.read').orgId) }));

  app.get('/orders/:id', { config: { rateLimit: { max: config.isTest ? 10_000 : 120, timeWindow: '1 minute' } } }, async (req) => {
    const o = await ownOrder(req, 'agents.read');
    return orderView((await refreshedOrder(o.id))!);
  });

  app.post('/orders/:id/payment', { config: { rateLimit: { max: config.isTest ? 1000 : 30, timeWindow: '1 minute' } } }, async (req) => {
    const o = await ownOrder(req, 'agents.update');
    const { signature } = parse(z.object({ signature: Signature }), req.body);
    const result = await recordTransfer(o.id, signature);
    return { ...result, order: await orderView((await loadOrder(o.id))!) };
  });

  app.get('/admin/overview', async (req) => {
    requireAdmin(req);
    const s = paymentSettings();
    return {
      settings: { ...s, walletUrl: s.enabled ? explorerUrl('address', s.wallet) : null, mintUrl: s.enabled ? explorerUrl('address', s.mint) : null },
      ...(await adminPayments()),
    };
  });

  app.post('/admin/orders/:id/release', async (req) => {
    const me = requireAdmin(req);
    const { id } = parse(z.object({ id: Id }), req.params);
    return orderView(await releaseByAdmin(id, me.user.id));
  });

  app.post('/admin/transfers/:signature/handled', async (req) => {
    const me = requireAdmin(req);
    const { signature } = parse(z.object({ signature: Signature }), req.params);
    await markHandled(signature, me.user.id);
    return { ok: true };
  });
}
