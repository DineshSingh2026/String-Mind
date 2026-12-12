/** Selling game skill files: price list, ordering (paid on-chain, see ../idle-payments) and delivery to owners of a purchase. */
import { randomUUID } from 'node:crypto';
import { and, desc, eq, sql } from 'drizzle-orm';
import { db, schema, type DbOrTx } from '../../db/client.js';
import { AppError, conflict, notFound } from '../../lib/errors.js';
import { audit } from '../../lib/audit.js';
import { openOrder, orderView, paymentInfo } from '../idle-payments/service.js';
import { GAMES, LEVELS, LEVEL_INFO, PLATFORMS, gameById, platformById, type Game, type Level } from './catalog.js';
import { buildSkillFile, fileName, hasFile, outline } from './files.js';

export const MAX_GAME_FEE = 1_000_000;
const P = schema.gameSkillPurchases;
const F = schema.gameSkillFees;

export type Agent = typeof schema.agents.$inferSelect;

export async function feeMap(q: DbOrTx = db()): Promise<Map<string, number>> {
  const rows = await q.select().from(F);
  return new Map(rows.map((r) => [`${r.gameId}:${r.level}`, r.fee]));
}

/** The public price list. A level with no fee set (or no file yet) is listed as not on sale. */
export async function listGames() {
  const fees = await feeMap();
  return {
    platforms: PLATFORMS,
    payments: paymentInfo(),
    levels: LEVELS.map((id) => ({ id, ...LEVEL_INFO[id] })),
    games: GAMES.map((g) => ({
      ...g,
      levels: LEVELS.map((level) => {
        const fee = fees.get(`${g.id}:${level}`) ?? null;
        return { level, fee: fee != null && hasFile(g, level) ? fee : null };
      }),
    })),
  };
}

export function gameOrThrow(id: string): Game {
  const g = gameById(id);
  if (!g) throw notFound('Game');
  return g;
}

export const gameOutline = (g: Game) => LEVELS.map((level) => ({ level, topics: outline(g, level) }));

/**
 * Ask to buy. A free file is released at once; a priced one returns an order to pay on-chain, and the file is released
 * when the payment is verified. `expectedFee` makes sure the buyer pays the price they were shown.
 */
export async function buySkill({ agent, userId, gameId, level, expectedFee }: { agent: Agent; userId: string; gameId: string; level: Level; expectedFee?: number }) {
  const game = gameOrThrow(gameId);
  const [fee] = await db().select().from(F).where(and(eq(F.gameId, game.id), eq(F.level, level))).limit(1);
  if (!fee || !hasFile(game, level)) throw new AppError(409, 'not_on_sale', `${game.name} ${LEVEL_INFO[level].name} is not on sale yet`);
  if (expectedFee !== undefined && expectedFee !== fee.fee) throw new AppError(409, 'price_changed', `The price is now ${fee.fee} IDLE. Check it and buy again.`);
  const owned = () => conflict(`${agent.name} already owns ${game.name} ${LEVEL_INFO[level].name}`);
  const [has] = await db().select().from(P).where(and(eq(P.agentId, agent.id), eq(P.gameId, game.id), eq(P.level, level))).limit(1);
  if (has) throw owned();
  if (fee.fee === 0) {
    const [row] = await db().insert(P).values({ id: randomUUID(), orgId: agent.orgId, agentId: agent.id, gameId: game.id, level, fee: 0 }).onConflictDoNothing().returning();
    if (!row) throw owned();
    await audit({ action: 'game_skill.free', targetType: 'game_skill_purchase', targetId: row.id, orgId: agent.orgId, actorUserId: userId, metadata: { agentId: agent.id, gameId: game.id, level } });
    return { status: 'paid' as const, purchase: purchaseView(row, agent.name), order: null };
  }
  const order = await openOrder({ orgId: agent.orgId, agentId: agent.id, userId, gameId: game.id, level, fee: fee.fee });
  return { status: 'awaiting_payment' as const, purchase: null, order: await orderView(order) };
}

type Purchase = typeof P.$inferSelect;
export function purchaseView(p: Purchase, agentName: string) {
  const g = gameById(p.gameId);
  return {
    id: p.id, agentId: p.agentId, agentName, gameId: p.gameId, gameName: g?.name ?? p.gameId, platformName: g ? platformById(g.platform).name : '', image: g?.image ?? '',
    level: p.level as Level, fee: p.fee, createdAt: p.createdAt.toISOString(),
  };
}

export async function listPurchases({ orgId, agentId, limit = 200 }: { orgId?: string; agentId?: string; limit?: number }) {
  const rows = await db().select({ p: P, agentName: schema.agents.name }).from(P)
    .innerJoin(schema.agents, eq(schema.agents.id, P.agentId))
    .where(and(orgId ? eq(P.orgId, orgId) : undefined, agentId ? eq(P.agentId, agentId) : undefined))
    .orderBy(desc(P.createdAt)).limit(limit);
  return rows.map((r) => purchaseView(r.p, r.agentName));
}

/** The file, only for the purchase's owner: scope by org (people) or agent (agent token). */
export async function purchasedFile(purchaseId: string, scope: { orgId: string } | { agentId: string }) {
  const [p] = await db().select().from(P).where(eq(P.id, purchaseId)).limit(1);
  if (!p || ('orgId' in scope ? p.orgId !== scope.orgId : p.agentId !== scope.agentId)) throw notFound('Purchase');
  const game = gameOrThrow(p.gameId);
  const level = p.level as Level;
  return { fileName: fileName(game, level), content: buildSkillFile(game, level) };
}

export async function setFee(gameId: string, level: Level, fee: number | null, userId: string) {
  const game = gameOrThrow(gameId);
  if (fee === null) { await db().delete(F).where(and(eq(F.gameId, game.id), eq(F.level, level))); return; }
  await db().insert(F).values({ gameId: game.id, level, fee, updatedBy: userId })
    .onConflictDoUpdate({ target: [F.gameId, F.level], set: { fee, updatedBy: userId, updatedAt: new Date() } });
}

export async function salesTotals() {
  const [t] = await db().select({ n: sql<number>`count(*)::int`, revenue: sql<number>`coalesce(sum(${P.fee}), 0)::int` }).from(P);
  return { sales: Number(t?.n ?? 0), revenue: Number(t?.revenue ?? 0) };
}
