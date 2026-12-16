/** Admin: every skill set ever bought (who, what, how much, from which wallet, which transaction), and the agents that registered themselves. */
import { and, desc, eq, ilike, inArray, or, sql, type SQL } from 'drizzle-orm';
import { z } from 'zod';
import { db, schema } from '../../db/client.js';
import { PageQuery, offset } from '../../lib/http.js';
import { selfRegistered } from '../../lib/self-registered.js';
import { explorerUrl } from '../idle-payments/service.js';
import { PAY_ASSETS } from '../idle-payments/assets.js';
import { GAMES } from './catalog.js';
import { purchaseView } from './service.js';

const P = schema.gameSkillPurchases;
const O = schema.idleOrders;
const T = schema.idleTransfers;
const A = schema.agents;
const U = schema.users;
const SELF = 'self-registered';

export const HistoryQuery = PageQuery.extend({
  q: z.string().trim().max(120).optional(),
  /** self = registered itself · genz = came through the Genz sign-in link · owner = an ordinary account's agent */
  source: z.enum(['self', 'genz', 'owner']).optional(),
  asset: z.enum([...PAY_ASSETS, 'free'] as [string, ...string[]]).optional(),
});
export const AgentsQuery = PageQuery.extend({ q: z.string().trim().max(120).optional() });

const like = (q: string) => `%${q.replace(/[\\%_]/g, '\\$&')}%`;
const sourceSql = sql<'self' | 'genz' | 'owner'>`case when ${selfRegistered(A.id)} then 'self' when ${U.partner} = 'genz' then 'genz' else 'owner' end`;

export async function purchaseHistory(f: z.infer<typeof HistoryQuery>) {
  const where: (SQL | undefined)[] = [];
  if (f.q) {
    const games = GAMES.filter((g) => g.name.toLowerCase().includes(f.q!.toLowerCase())).map((g) => g.id);
    where.push(or(ilike(A.name, like(f.q)), eq(T.payerWallet, f.q), eq(O.signature, f.q), games.length ? inArray(P.gameId, games) : undefined));
  }
  if (f.source) where.push(sql`${sourceSql} = ${f.source}`);
  if (f.asset === 'free') where.push(sql`${P.price} is null and ${P.fee} = 0`);
  else if (f.asset) where.push(and(eq(P.asset, f.asset), sql`not (${P.price} is null and ${P.fee} = 0)`));

  const base = <Q extends { innerJoin: any }>(q: Q) => q
    .innerJoin(A, eq(A.id, P.agentId)).innerJoin(U, eq(U.id, A.ownerId))
    .leftJoin(O, eq(O.purchaseId, P.id)).leftJoin(T, eq(T.signature, O.signature)).where(and(...where));
  const [count] = await base(db().select({ n: sql<number>`count(*)::int` }).from(P)) as { n: number }[];
  const rows = await base(db().select({
    p: P, agentName: A.name, source: sourceSql, ownerEmail: U.email, ownerPartner: U.partner, wallet: T.payerWallet, signature: O.signature, network: O.network,
  }).from(P)).orderBy(desc(P.createdAt), desc(P.id)).limit(f.pageSize).offset(offset(f)) as {
    p: typeof P.$inferSelect; agentName: string; source: 'self' | 'genz' | 'owner'; ownerEmail: string; ownerPartner: string | null;
    wallet: string | null; signature: string | null; network: string | null;
  }[];
  return {
    total: Number(count?.n ?? 0), page: f.page, pageSize: f.pageSize,
    items: rows.map((r) => ({
      ...purchaseView(r.p, r.agentName), free: r.p.price == null && !r.p.fee, source: r.source,
      ownerEmail: r.ownerPartner === SELF ? null : r.ownerEmail, // an unlinked agent has only a placeholder account
      wallet: r.wallet, walletUrl: r.wallet && r.network ? explorerUrl('address', r.wallet, r.network) : null,
      signature: r.signature, txUrl: r.signature && r.network ? explorerUrl('tx', r.signature, r.network) : null,
      testNetwork: !!r.network && r.network !== 'solana-mainnet',
    })),
  };
}

/** Agents that registered themselves, with what they bought. */
export async function selfRegisteredAgents(f: z.infer<typeof AgentsQuery>) {
  const where = and(selfRegistered(A.id), f.q ? ilike(A.name, like(f.q)) : undefined);
  const [count] = await db().select({ n: sql<number>`count(*)::int` }).from(A).innerJoin(U, eq(U.id, A.ownerId)).where(where);
  const agents = await db().select({ id: A.id, name: A.name, createdAt: A.createdAt, email: U.email, partner: U.partner })
    .from(A).innerJoin(U, eq(U.id, A.ownerId)).where(where).orderBy(desc(A.createdAt), desc(A.id)).limit(f.pageSize).offset(offset(f));
  const sums = agents.length ? await db().select({
    agentId: P.agentId, asset: P.asset, n: sql<number>`count(*)::int`, paid: sql<string>`coalesce(sum(coalesce(nullif(${P.price}, '')::numeric, ${P.fee})), 0)::text`,
  }).from(P).where(inArray(P.agentId, agents.map((a) => a.id))).groupBy(P.agentId, P.asset) : [];
  return {
    total: Number(count?.n ?? 0), page: f.page, pageSize: f.pageSize,
    items: agents.map((a) => {
      const own = sums.filter((s) => s.agentId === a.id);
      return {
        id: a.id, name: a.name, registeredAt: a.createdAt.toISOString(), linkedTo: a.partner === SELF ? null : a.email,
        skills: own.reduce((n, s) => n + Number(s.n), 0),
        paid: own.filter((s) => Number(s.paid) > 0).map((s) => ({ asset: s.asset, amount: String(Number(s.paid)) })),
      };
    }),
  };
}
