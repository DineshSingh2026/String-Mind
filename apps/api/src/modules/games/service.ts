/**
 * Selling game skill sets: price list, ordering (paid on-chain, see ../idle-payments) and delivery to owners of a purchase.
 * A level can be priced in IDLE (`fee`, whole IDLE) and/or in USD (`usdUnits`, paid as USDC or USDT 1:1): the buyer picks.
 * A price set in one currency is also sold in the other at the admin's IDLE rate, and 0 means free only on its own: ./pricing.ts.
 */
import { randomUUID } from 'node:crypto';
import { and, desc, eq, sql } from 'drizzle-orm';
import { db, schema, type DbOrTx } from '../../db/client.js';
import { AppError, conflict, notFound } from '../../lib/errors.js';
import { audit } from '../../lib/audit.js';
import { assertMoneyAllowed } from '../../lib/money-gate.js';
import { isSelfRegistered } from '../../lib/self-registered.js';
import { openOrder, orderView, paymentInfo, paymentsEnabled } from '../idle-payments/service.js';
import { PAY_ASSETS, STABLE_ASSETS, assetPayable, decimalsOf, parseUsd, usdLabel, usdToUnits, type PayAsset } from '../idle-payments/assets.js';
import { checkPriceInput, effectivePrice, getIdlePerUsd, getRate, parseRate, usdText, type Effective, type LevelPrice } from './pricing.js';
import { GAMES, LEVELS, LEVEL_INFO, PLATFORMS, gameById, platformById, type Game, type Level } from './catalog.js';
import { buildSkillFile, fileName, hasFile, outline } from './files.js';

export const MAX_GAME_FEE = 1_000_000;
const P = schema.gameSkillPurchases;
const F = schema.gameSkillFees;

export type Agent = typeof schema.agents.$inferSelect;

export type { LevelPrice } from './pricing.js';
export async function feeMap(q: DbOrTx = db()): Promise<Map<string, LevelPrice>> {
  const rows = await q.select().from(F);
  return new Map(rows.map((r) => [`${r.gameId}:${r.level}`, { fee: r.fee, usdUnits: r.usdUnits }]));
}

/** Every way a level can be paid for right now: [{ asset, amount }], e.g. 25 IDLE, 4.99 USDC, 4.99 USDT. */
export function pricesOf(e: Effective | null): { asset: PayAsset; amount: string }[] {
  if (!e || e.free) return [];
  const out: { asset: PayAsset; amount: string }[] = [];
  if (e.idle != null && assetPayable('IDLE')) out.push({ asset: 'IDLE', amount: e.idle.toString() });
  if (e.usd != null) for (const a of STABLE_ASSETS) if (assetPayable(a)) out.push({ asset: a, amount: usdText(e.usd) });
  return out;
}

/**
 * The public price list. A level with no price set (or no file yet) is listed as not on sale. `fee` and `usd` are what the
 * level costs (typed by the admin or worked out from the IDLE rate); `admin` adds what the admin typed (`set`).
 */
/** What the admin typed, with a stray 0 next to a real price shown as empty (that is how it is read: see ./pricing.ts). */
function typedPrice(p: LevelPrice | null, e: Effective | null) {
  if (!p) return { fee: null, usd: null };
  const paid = !!e && !e.free;
  return {
    fee: p.fee === 0 && paid ? null : p.fee,
    usd: p.usdUnits == null || (paid && BigInt(p.usdUnits) === 0n) ? null : usdLabel(p.usdUnits),
  };
}

export async function listGames({ admin = false }: { admin?: boolean } = {}) {
  const [fees, idlePerUsd] = await Promise.all([feeMap(), getIdlePerUsd()]);
  const rate = parseRate(idlePerUsd);
  return {
    platforms: PLATFORMS,
    payments: paymentInfo(),
    /** IDLE for 1 USD: a price set in one currency is also sold in the other at this rate (null = no conversion) */
    pricing: { idlePerUsd },
    levels: LEVELS.map((id) => ({ id, ...LEVEL_INFO[id] })),
    games: GAMES.map((g) => ({
      ...g,
      levels: LEVELS.map((level) => {
        const p = hasFile(g, level) ? fees.get(`${g.id}:${level}`) ?? null : null;
        const e = p ? effectivePrice(p, rate) : null;
        return {
          level,
          /** whole IDLE, or null when not sold for IDLE (null when free) */
          fee: e && !e.free && e.idle != null ? Number(e.idle) : e?.free ? 0 : null,
          /** USD price paid as USDC or USDT ("4.99"), or null when not sold for them ("0" when free) */
          usd: e && !e.free && e.usd != null ? usdText(e.usd) : e?.free ? '0' : null,
          onSale: !!e && (e.free || e.idle != null || e.usd != null),
          free: !!e && e.free,
          /** the tokens it can be bought with right now (empty when free, or while payments are off) */
          prices: pricesOf(e),
          ...(admin ? { set: typedPrice(p, e) } : {}),
        };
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
 * Ask to buy. A free file is released at once; a priced one returns an order to pay on-chain in the chosen token, and
 * the file is released when the payment is verified. `expectedFee` (IDLE) / `expectedPrice` make sure the buyer pays the
 * price they were shown. Without `asset`: IDLE when the level is sold for IDLE, else the first stablecoin on offer.
 */
export async function buySkill({ agent, userId, gameId, level, expectedFee, asset: wanted, expectedPrice, byAgent = false, requirePrice = false }: {
  agent: Agent; userId: string; gameId: string; level: Level; expectedFee?: number; asset?: PayAsset; expectedPrice?: string;
  /** the agent itself asks, with its own token */
  byAgent?: boolean;
  /** a paid level must come with the price the buyer read (agent API); a free one never needs it */
  requirePrice?: boolean;
}) {
  const game = gameOrThrow(gameId);
  const [row] = await db().select().from(F).where(and(eq(F.gameId, game.id), eq(F.level, level))).limit(1);
  const p = row && hasFile(game, level) ? effectivePrice({ fee: row.fee, usdUnits: row.usdUnits }, await getRate()) : null;
  if (!p || (!p.free && p.idle == null && p.usd == null)) throw new AppError(409, 'not_on_sale', `${game.name} ${LEVEL_INFO[level].name} is not on sale yet`);
  const owned = () => conflict(`${agent.name} already owns ${game.name} ${LEVEL_INFO[level].name}`);
  const [has] = await db().select().from(P).where(and(eq(P.agentId, agent.id), eq(P.gameId, game.id), eq(P.level, level))).limit(1);
  if (has) throw owned();
  if (p.free) {
    const [r] = await db().insert(P).values({ id: randomUUID(), orgId: agent.orgId, agentId: agent.id, gameId: game.id, level, fee: 0, asset: 'IDLE', price: null }).onConflictDoNothing().returning();
    if (!r) throw owned();
    await audit({ action: 'game_skill.free', targetType: 'game_skill_purchase', targetId: r.id, orgId: agent.orgId, actorUserId: userId, metadata: { agentId: agent.id, gameId: game.id, level } });
    return { status: 'paid' as const, purchase: purchaseView(r, agent.name), order: null };
  }
  if (!paymentsEnabled()) throw new AppError(409, 'payments_off', 'On-chain payments are not open yet.');
  if (requirePrice && expectedPrice === undefined && !((wanted ?? 'IDLE') === 'IDLE' && expectedFee !== undefined)) {
    throw new AppError(400, 'bad_request', 'State the price you read: expectedPrice (e.g. "4.99" or "25") for the token you pay with, or expectedFee (whole IDLE) for IDLE.');
  }
  const offered = pricesOf(p);
  const asset: PayAsset | undefined = wanted ?? (p.idle != null && assetPayable('IDLE') ? 'IDLE' : offered[0]?.asset);
  const choice = offered.find((o) => o.asset === asset);
  if (!asset || !choice) {
    const list = offered.map((o) => `${o.amount} ${o.asset}`).join(', ');
    throw new AppError(409, 'asset_not_accepted', list ? `${game.name} ${LEVEL_INFO[level].name} can be paid with: ${list}.` : 'Payments for this skill set are not open yet.');
  }
  // real money needs a verified email (accounts created by connecting an agent), except when an agent that registered
  // itself buys: it pays from its own wallet, so the linked owner's account must never stop it
  if (asset !== 'IDLE' && !(byAgent && await isSelfRegistered(agent.id))) await assertMoneyAllowed(userId);
  if (asset === 'IDLE' && expectedFee !== undefined && BigInt(expectedFee) !== p.idle) throw new AppError(409, 'price_changed', `The price is now ${p.idle} IDLE. Check it and buy again.`);
  if (expectedPrice !== undefined) {
    let same = false;
    try { same = parseUsdLike(expectedPrice, asset) === parseUsdLike(choice.amount, asset); } catch { same = false; }
    if (!same) throw new AppError(409, 'price_changed', `The price is now ${choice.amount} ${asset}. Check it and buy again.`);
  }
  const amountUnits = asset === 'IDLE' ? p.idle! * 10n ** BigInt(decimalsOf('IDLE')) : usdToUnits(p.usd!, asset);
  const order = await openOrder({ orgId: agent.orgId, agentId: agent.id, userId, gameId: game.id, level, fee: asset === 'IDLE' ? Number(p.idle!) : 0, asset, price: choice.amount, amountUnits });
  return { status: 'awaiting_payment' as const, purchase: null, order: await orderView(order) };
}

/** Compare prices exactly: "4.9" and "4.90" are the same price. */
function parseUsdLike(v: string, asset: PayAsset): bigint {
  return asset === 'IDLE' ? BigInt(v.trim()) : parseUsd(v);
}

type Purchase = typeof P.$inferSelect;
export function purchaseView(p: Purchase, agentName: string) {
  const g = gameById(p.gameId);
  return {
    id: p.id, agentId: p.agentId, agentName, gameId: p.gameId, gameName: g?.name ?? p.gameId, platformName: g ? platformById(g.platform).name : '', image: g?.image ?? '',
    level: p.level as Level, fee: p.fee, asset: (p.asset ?? 'IDLE') as PayAsset, price: p.price, createdAt: p.createdAt.toISOString(),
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

/** Set a level's prices. fee = whole IDLE or null; usd = "4.99" or null (undefined keeps it). Both null = off sale. */
export async function setFee(gameId: string, level: Level, fee: number | null, userId: string, usd?: string | null) {
  const game = gameOrThrow(gameId);
  const [cur] = await db().select().from(F).where(and(eq(F.gameId, game.id), eq(F.level, level))).limit(1);
  const usdUnits = usd === undefined ? (cur?.usdUnits ?? null) : usd === null || usd.trim() === '' ? null : parseUsd(usd).toString();
  checkPriceInput(`${game.name} ${LEVEL_INFO[level].name}`, fee, usdUnits == null ? null : usdLabel(usdUnits));
  if (fee === null && usdUnits === null) { await db().delete(F).where(and(eq(F.gameId, game.id), eq(F.level, level))); return; }
  await db().insert(F).values({ gameId: game.id, level, fee, usdUnits, updatedBy: userId })
    .onConflictDoUpdate({ target: [F.gameId, F.level], set: { fee, usdUnits, updatedBy: userId, updatedAt: new Date() } });
}

/** Sales count, IDLE revenue (kept for older callers) and revenue per token. */
export async function salesTotals() {
  const rows = await db().select({ asset: P.asset, n: sql<number>`count(*)::int`, idle: sql<number>`coalesce(sum(${P.fee}), 0)::int`, sum: sql<string>`coalesce(sum(nullif(${P.price}, '')::numeric), 0)::text` })
    .from(P).groupBy(P.asset);
  const byAsset = Object.fromEntries(PAY_ASSETS.map((a) => {
    const r = rows.find((x) => x.asset === a);
    return [a, { sales: Number(r?.n ?? 0), revenue: r ? String(Number(r.sum)) : '0' }];
  })) as Record<PayAsset, { sales: number; revenue: string }>;
  return { sales: rows.reduce((s, r) => s + Number(r.n), 0), revenue: rows.reduce((s, r) => s + Number(r.idle), 0), byAsset };
}
