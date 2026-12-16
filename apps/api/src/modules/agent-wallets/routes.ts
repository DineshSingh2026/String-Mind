/**
 * Agent wallets (see ./service.ts). Mounted at /agent-wallets.
 *   GET  /agent-wallets/agents/:id                   the agent's wallet: who pays, address, balance, bonus, payments
 *   POST /agent-wallets/orders/:id/pay               pay an open skill set order from the agent's wallet
 * Admin:
 *   GET  /agent-wallets/admin/overview               bonus pool, admin wallet, settings, latest transfers
 *   PUT  /agent-wallets/admin/settings               { bonusEnabled?, bonusAmount? }
 *   POST /agent-wallets/admin/transfers/:id/retry    send a failed transfer again
 * The agent itself uses GET /agent-api/wallet and POST /agent-api/games/orders/:id/pay-from-wallet.
 */
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { requireAdmin, requirePerm } from '../../lib/auth.js';
import { config } from '../../lib/config.js';
import { notFound } from '../../lib/errors.js';
import { parse } from '../../lib/http.js';
import { getOwnedAgent } from '../../lib/tenancy.js';
import { loadOrder, orderView } from '../idle-payments/service.js';
import { adminOverview, payOrderFromWallet, putWalletSettings, retryTransfer, startWorker, stopWorker, walletView } from './service.js';

const IdParam = z.object({ id: z.string().uuid() });

export default async function routes(app: FastifyInstance) {
  app.addHook('onReady', async () => { if (!config.isTest && !config.DISABLE_JOBS) startWorker(); });
  app.addHook('onClose', async () => stopWorker());

  app.get('/agents/:id', async (req) => {
    const a = requirePerm(req, 'agents.read');
    const { id } = parse(IdParam, req.params);
    await getOwnedAgent(id, a.orgId);
    return walletView(id);
  });

  app.post('/orders/:id/pay', { config: { rateLimit: { max: config.isTest ? 1000 : 20, timeWindow: '1 minute' } } }, async (req) => {
    const a = requirePerm(req, 'agents.update');
    const { id } = parse(IdParam, req.params);
    const o = await loadOrder(id);
    if (!o || o.orgId !== a.orgId) throw notFound('Order');
    const result = await payOrderFromWallet(o.id, o.agentId);
    return { ...result, order: await orderView((await loadOrder(o.id))!) };
  });

  app.get('/admin/overview', async (req) => {
    requireAdmin(req);
    return adminOverview();
  });

  app.put('/admin/settings', async (req) => {
    const me = requireAdmin(req);
    return putWalletSettings(req.body ?? {}, me.user.id);
  });

  app.post('/admin/transfers/:id/retry', async (req) => {
    const me = requireAdmin(req);
    const { id } = parse(IdParam, req.params);
    return retryTransfer(id, me.user.id);
  });
}
