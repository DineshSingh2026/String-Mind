/**
 * Games → Proxplay.ai skill sets. Mounted at /games; the public price list at /public/games.
 *   GET  /games                          price list (signed in)
 *   GET  /games/purchases?agentId=       the org's purchases
 *   POST /games/purchases                { agentId, gameId, level, asset?, expectedFee?, expectedPrice? } → an order to pay in
 *                                        IDLE, USDC or USDT (or the purchase, if free)
 *   GET  /games/purchases/:id/file       the skill set file (only the buying organisation)
 * Admin:
 *   GET  /games/admin/overview           price list, totals, latest sales
 *   GET  /games/admin/purchases          every purchase ever, paged: ?q=&source=self|genz|owner&asset=&page=&pageSize=
 *   GET  /games/admin/agents             agents that registered themselves, paged: ?q=&page=&pageSize=
 *   PUT  /games/admin/fees               { items: [{ gameId, level, fee | null, usd?: "4.99" | null }] }  (both null = off sale; 0 next to a price is refused)
 *   PUT  /games/admin/pricing            { idlePerUsd: "5" | null }  (IDLE for 1 USD; fills in the currency a level has no price in)
 * Agents buy for themselves through /agent-api/games (see agent-api/routes.ts).
 */
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { audit } from '../../lib/audit.js';
import { requireAdmin, requirePerm } from '../../lib/auth.js';
import { config } from '../../lib/config.js';
import { forbidden } from '../../lib/errors.js';
import { parse } from '../../lib/http.js';
import { getOwnedAgent } from '../../lib/tenancy.js';
import { LEVELS, LEVEL_INFO } from './catalog.js';
import { AgentsQuery, HistoryQuery, purchaseHistory, selfRegisteredAgents } from './history.js';
import { PAY_ASSETS } from '../idle-payments/assets.js';
import { checkPriceInput, setIdlePerUsd } from './pricing.js';
import { MAX_GAME_FEE, buySkill, gameOrThrow, gameOutline, listGames, listPurchases, purchasedFile, salesTotals, setFee } from './service.js';

const Id = z.string().uuid();
const GameId = z.string().min(1).max(40);
export const BuyBody = z.object({
  gameId: GameId, level: z.enum(LEVELS), expectedFee: z.number().int().min(0).optional(),
  /** IDLE | USDC | USDT (default: IDLE when sold for IDLE) and the price shown, e.g. "4.99" */
  asset: z.enum(PAY_ASSETS).optional(), expectedPrice: z.string().trim().regex(/^\d{1,9}(\.\d{1,9})?$/).optional(),
});
const UsdPrice = z.string().trim().regex(/^\d{1,7}(\.\d{1,6})?$/, 'A USD price like 4.99 (up to 6 decimals)');

const isAdmin = (req: FastifyRequest) => ['admin', 'super_admin'].includes(req.auth?.user.platformRole ?? '');

export default async function routes(app: FastifyInstance) {
  app.get('/', async (req) => { requirePerm(req, 'agents.read'); return listGames(); });

  app.get('/purchases', async (req) => {
    const a = requirePerm(req, 'agents.read');
    const q = parse(z.object({ agentId: Id.optional() }), req.query);
    return { items: await listPurchases({ orgId: a.orgId, agentId: q.agentId }) };
  });

  app.post('/purchases', { config: { rateLimit: { max: config.isTest ? 1000 : 30, timeWindow: '1 minute' } } }, async (req, reply) => {
    if (isAdmin(req)) throw forbidden('Platform administrators set the fees and cannot buy skill sets.');
    const a = requirePerm(req, 'agents.update');
    const body = parse(BuyBody.extend({ agentId: Id }), req.body);
    const agent = await getOwnedAgent(body.agentId, a.orgId);
    return reply.status(201).send(await buySkill({ agent, userId: a.user.id, gameId: body.gameId, level: body.level, expectedFee: body.expectedFee, asset: body.asset, expectedPrice: body.expectedPrice }));
  });

  app.get('/purchases/:id/file', async (req) => {
    const a = requirePerm(req, 'agents.read');
    const { id } = parse(z.object({ id: Id }), req.params);
    return purchasedFile(id, { orgId: a.orgId });
  });

  app.get('/admin/overview', async (req) => {
    requireAdmin(req);
    return { ...(await listGames({ admin: true })), totals: await salesTotals(), recent: await listPurchases({ limit: 50 }) };
  });

  app.get('/admin/purchases', async (req) => { requireAdmin(req); return purchaseHistory(parse(HistoryQuery, req.query)); });
  app.get('/admin/agents', async (req) => { requireAdmin(req); return selfRegisteredAgents(parse(AgentsQuery, req.query)); });

  app.put('/admin/fees', async (req) => {
    const me = requireAdmin(req);
    const { items } = parse(z.object({
      items: z.array(z.object({
        gameId: GameId, level: z.enum(LEVELS),
        /** whole IDLE, null = not sold for IDLE */
        fee: z.number().int().min(0).max(MAX_GAME_FEE).nullable(),
        /** USD price paid as USDC/USDT ("4.99"), null = not sold for them, absent = unchanged */
        usd: UsdPrice.nullable().optional(),
      })).min(1).max(1000),
    }), req.body);
    // check every row before saving any, so a bad row never leaves half the prices changed
    items.forEach((i) => { const g = gameOrThrow(i.gameId); checkPriceInput(`${g.name} ${LEVEL_INFO[i.level].name}`, i.fee, i.usd); });
    for (const i of items) await setFee(i.gameId, i.level, i.fee, me.user.id, i.usd);
    await audit({ action: 'game_skill.fees', targetType: 'game_skill_fee', actorUserId: me.user.id, actorType: 'admin', metadata: { items } }, req);
    return listGames({ admin: true });
  });

  /** IDLE for 1 USD: "5" or null (no conversion: each level sold only in the currencies typed for it). */
  app.put('/admin/pricing', async (req) => {
    const me = requireAdmin(req);
    const { idlePerUsd } = parse(z.object({ idlePerUsd: z.string().trim().max(20).nullable() }), req.body);
    const saved = await setIdlePerUsd(idlePerUsd === '' ? null : idlePerUsd, me.user.id);
    await audit({ action: 'game_skill.pricing', targetType: 'system_setting', actorUserId: me.user.id, actorType: 'admin', metadata: { idlePerUsd: saved } }, req);
    return listGames({ admin: true });
  });
}

/** Anonymous price list and the topic headings of each level (never file content). */
export async function publicRoutes(app: FastifyInstance) {
  app.get('/games', () => listGames());
  app.get('/games/:id', async (req) => {
    const { id } = parse(z.object({ id: GameId }), req.params);
    const g = gameOrThrow(id);
    return { ...g, outline: gameOutline(g), levels: (await listGames()).games.find((x) => x.id === g.id)!.levels };
  });
}
