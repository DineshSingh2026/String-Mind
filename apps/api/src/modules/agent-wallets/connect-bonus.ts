/**
 * The bonus of an account created by connecting an agent (modules/onboarding). Same admin amounts as every owner, in two
 * parts: `connectPercent` (70 by default) once the agent is connected, the rest once the owner's email is verified.
 *
 * Such an account costs nothing to create, so releases are limited (admin-set): per visitor network in 24 hours, and in
 * total in 24 hours. Over a limit the wallet is still created and the bonus waits; the worker releases it when there is room.
 * The promise is stored (connect_requests.bonus_plan), so changing the settings later never changes it.
 */
import { and, asc, desc, eq, gte, inArray, isNotNull, isNull, sql } from 'drizzle-orm';
import { db, schema } from '../../db/client.js';
import { withLock } from '../../engine/pro-exam/engine.js';
import { audit } from '../../lib/audit.js';
import { config } from '../../lib/config.js';
import { sha256 } from '../../lib/crypto.js';
import { ensureAgentWallet } from '../onchain/wallets.js';
import { PAY_ASSETS, assetPayable, fromUnits, toUnits, type PayAsset } from '../idle-payments/assets.js';
import { getWalletSettings, insertBonus, queueSol, walletsOn, type WalletSettingsT } from './service.js';

const C = schema.connectRequests;
const W = schema.agentWalletTransfers;
const DAY_MS = 86_400_000;
type Plan = Record<string, { connect: string; email: string }>;
export interface Amount { asset: PayAsset; amount: string }

export async function isConnectAccount(userId: string): Promise<boolean> {
  const [u] = await db().select({ via: schema.users.signupVia }).from(schema.users).where(eq(schema.users.id, userId)).limit(1);
  return u?.via === 'connect';
}

/** Split every token exactly: the two parts always add up to the admin's amount. */
export function splitBonus(s: Pick<WalletSettingsT, 'bonus' | 'connectPercent'>): Plan {
  const plan: Plan = {};
  for (const a of PAY_ASSETS) {
    if (!assetPayable(a)) continue;
    let total: bigint;
    try { total = toUnits(s.bonus[a], a); } catch { continue; }
    if (total <= 0n) continue;
    const first = (total * BigInt(s.connectPercent)) / 100n;
    plan[a] = { connect: fromUnits(first, a), email: fromUnits(total - first, a) };
  }
  return plan;
}

const part = (plan: Plan, which: 'connect' | 'email'): Amount[] =>
  PAY_ASSETS.flatMap((a) => (plan[a] && Number(plan[a]![which]) > 0 ? [{ asset: a, amount: plan[a]![which] }] : []));

/** What a new visitor is offered right now (null = no bonus). */
export async function bonusOffer(): Promise<{ connect: Amount[]; email: Amount[] } | null> {
  if (!walletsOn()) return null;
  const s = await getWalletSettings();
  if (!s.bonusEnabled) return null;
  const plan = splitBonus(s);
  return Object.keys(plan).length ? { connect: part(plan, 'connect'), email: part(plan, 'email') } : null;
}

const verifiedAgent = sql`exists (select 1 from ${schema.agentConnections} where ${schema.agentConnections.agentId} = ${schema.agents.id} and ${schema.agentConnections.config}->>'verifiedAt' is not null)`;

/** The owner's first connected agent: it receives both parts. */
async function bonusAgent(userId: string): Promise<string | null> {
  const [a] = await db().select({ id: schema.agents.id }).from(schema.agents)
    .where(and(eq(schema.agents.ownerId, userId), isNull(schema.agents.deletedAt), verifiedAgent)).orderBy(asc(schema.agents.createdAt)).limit(1);
  return a?.id ?? null;
}

const releasedSince = async (since: Date, networkHash?: string) => {
  const [r] = await db().select({ n: sql<number>`count(*)::int` }).from(C)
    .where(and(gte(C.bonusReleasedAt, since), networkHash ? eq(C.networkHash, networkHash) : undefined));
  return r?.n ?? 0;
};

/** One mailbox, one email bonus: "+tags" (and dots at Gmail) do not make a new address. */
export function mailboxKey(email: string): string {
  const [local = '', domain = ''] = email.trim().toLowerCase().split('@');
  const gmail = domain === 'gmail.com' || domain === 'googlemail.com';
  const base = local.split('+')[0]!;
  return sha256(`mailbox:${gmail ? base.replace(/\./g, '') : base}@${gmail ? 'gmail.com' : domain}`);
}

/** Release whatever part of the bonus is due. Safe to call any number of times. */
export function releaseConnectBonus(userId: string): Promise<void> {
  return withLock('connect-bonus', async () => {
    if (!walletsOn()) return;
    const [req] = await db().select().from(C).where(eq(C.userId, userId)).limit(1);
    const [user] = await db().select().from(schema.users).where(eq(schema.users.id, userId)).limit(1);
    if (!req || !user || user.status !== 'active') return;
    const agentId = await bonusAgent(userId);
    if (!agentId) return; // not connected yet
    const address = (await ensureAgentWallet(agentId)).publicAddress;
    let plan = req.bonusPlan;

    const [had] = await db().select({ id: W.id }).from(W).where(and(eq(W.kind, 'bonus'), eq(W.userId, userId), eq(W.network, config.SOLANA_NETWORK))).limit(1);
    // also once more after a move from the test network to mainnet, like every owner's bonus
    if (!req.bonusReleasedAt || (!had && plan && part(plan, 'connect').length)) {
      const s = await getWalletSettings();
      if (!s.bonusEnabled) return;
      const since = new Date(Date.now() - DAY_MS);
      if (await releasedSince(since) >= s.connectDailyLimit || await releasedSince(since, req.networkHash) >= s.connectNetworkLimit) return;
      plan = splitBonus(s);
      await db().update(C).set({ bonusPlan: plan, bonusReleasedAt: new Date() }).where(eq(C.id, req.id));
      for (const b of part(plan, 'connect')) await insertBonus('bonus', userId, agentId, address, b.asset, b.amount);
      await queueSol(userId, agentId, address);
    }

    if (!user.emailVerifiedAt || !plan) return;
    if (!req.bonusEmailKey) {
      const key = mailboxKey(user.email);
      const [taken] = await db().select({ id: C.id }).from(C).where(eq(C.bonusEmailKey, key)).limit(1);
      await db().update(C).set({ bonusEmailKey: taken ? `used:${userId}` : key }).where(eq(C.id, req.id));
      if (taken) { await audit({ action: 'agent_wallets.email_bonus_refused', targetType: 'user', targetId: userId, actorUserId: userId, actorType: 'system', metadata: { reason: 'mailbox_used' } }); return; }
    } else if (req.bonusEmailKey.startsWith('used:')) return;
    for (const b of part(plan, 'email')) await insertBonus('bonus_email', userId, agentId, address, b.asset, b.amount);
  });
}

/** Worker: bonuses that had to wait for room under the limits, and email parts that could not be queued at once. */
export async function backfillConnectBonuses(batch = 50): Promise<void> {
  const s = await getWalletSettings();
  const since = new Date(Date.now() - DAY_MS);
  const room = s.bonusEnabled ? Math.min(batch, s.connectDailyLimit - await releasedSince(since)) : 0;
  const ids: string[] = [];
  if (room > 0 && s.connectNetworkLimit > 0) {
    const rows = await db().select({ id: C.userId }).from(C).innerJoin(schema.agents, eq(schema.agents.id, C.agentId))
      .where(and(isNotNull(C.userId), isNull(C.bonusReleasedAt), isNull(schema.agents.deletedAt), verifiedAgent,
        sql`(select count(*) from ${C} r where r.network_hash = ${C.networkHash} and r.bonus_released_at >= ${since.toISOString()}::timestamptz) < ${s.connectNetworkLimit}`))
      .orderBy(asc(C.createdAt)).limit(room);
    ids.push(...rows.map((r) => r.id!));
  }
  const due = await db().select({ id: C.userId }).from(C).innerJoin(schema.users, eq(schema.users.id, C.userId))
    .where(and(isNotNull(C.bonusReleasedAt), isNull(C.bonusEmailKey), isNotNull(schema.users.emailVerifiedAt), eq(schema.users.status, 'active'))).limit(batch);
  ids.push(...due.map((r) => r.id!));
  for (const id of new Set(ids)) await releaseConnectBonus(id).catch((e) => console.error('[agent-wallets] connect bonus', id, e instanceof Error ? e.message : e));
}

export interface ConnectBonusView {
  /** 'off' no bonus now · 'waiting' a limit was reached, it comes later · 'sending' · 'received' */
  state: 'off' | 'waiting' | 'sending' | 'received';
  connect: Amount[];
  email: Amount[];
  emailState: 'none' | 'available' | 'sending' | 'received' | 'used';
  walletAddress: string | null;
}

export async function connectBonusView(userId: string): Promise<ConnectBonusView> {
  const none: ConnectBonusView = { state: 'off', connect: [], email: [], emailState: 'none', walletAddress: null };
  if (!walletsOn()) return none;
  const [req] = await db().select().from(C).where(eq(C.userId, userId)).limit(1);
  if (!req) return none;
  const agentId = await bonusAgent(userId);
  const [w] = agentId ? await db().select({ a: schema.solanaWallets.publicAddress }).from(schema.solanaWallets)
    .where(and(eq(schema.solanaWallets.agentId, agentId), eq(schema.solanaWallets.role, 'AGENT'), eq(schema.solanaWallets.status, 'active'))).limit(1) : [];
  const walletAddress = w?.a ?? null;
  if (!req.bonusReleasedAt || !req.bonusPlan) {
    const offer = await bonusOffer();
    return offer ? { state: 'waiting', ...offer, emailState: offer.email.length ? 'available' : 'none', walletAddress } : { ...none, walletAddress };
  }
  const rows = await db().select({ kind: W.kind, status: W.status }).from(W)
    .where(and(inArray(W.kind, ['bonus', 'bonus_email']), eq(W.userId, userId), eq(W.network, config.SOLANA_NETWORK))).orderBy(desc(W.createdAt));
  const stateOf = (kind: string) => { const r = rows.filter((x) => x.kind === kind); return r.length && r.every((x) => x.status === 'confirmed') ? 'received' as const : 'sending' as const; };
  const connect = part(req.bonusPlan, 'connect'), email = part(req.bonusPlan, 'email');
  return {
    state: connect.length ? stateOf('bonus') : 'off', connect, email, walletAddress,
    emailState: !email.length ? 'none' : !req.bonusEmailKey ? 'available' : req.bonusEmailKey.startsWith('used:') ? 'used' : stateOf('bonus_email'),
  };
}

