/**
 * Agent wallets: platform wallets for agents their owners connect (Claude, Grok, OpenAI, …), the owner's one-time IDLE
 * bonus, and paying for game skill sets from those wallets. Off unless AGENT_WALLETS_ENABLED (and IDLE payments) are on.
 *
 *   Who gets a wallet   agents whose owner signed up directly. Self-registered agents (Genz, XLabs) and partner accounts
 *                       never do, even after an owner links them: they pay from their own wallet, as before.
 *   The wallet          the existing derived agent wallet (onchain/wallets.ts): only its public address is stored.
 *   The bonus           once per OWNER and network (admin sets the amount, default 1,000 IDLE), sent on-chain from the bonus pool to
 *                       the wallet of the owner's first agent that gets one.
 *   Paying              Neuralease signs ONE kind of transfer for an agent wallet: an open skill set order's exact amount
 *                       to the admin wallet (IDLE_PAYMENT_WALLET), with the order's reference. Nothing else, so the bonus
 *                       can only ever be spent on skill sets. The bonus pool pays the network fee: agent wallets need no SOL.
 *   Admin wallet        receives every payment. Its key is never on this server.
 *
 * Money movement follows the gateway's rule (onchain/solana.ts): sign, COMMIT the signature and bytes, broadcast, and
 * only re-sign once the chain proves the old transaction can never land. The order itself is settled by the existing
 * verification (idle-payments recordTransfer), exactly as for a payment from an outside wallet.
 */
import { PublicKey } from '@solana/web3.js';
import { and, asc, desc, eq, inArray, isNull, lt, ne, notExists, sql } from 'drizzle-orm';
import { z } from 'zod';
import { db, schema } from '../../db/client.js';
import { withLock } from '../../engine/pro-exam/engine.js';
import { audit } from '../../lib/audit.js';
import { config } from '../../lib/config.js';
import { AppError, conflict, notFound } from '../../lib/errors.js';
import { notify } from '../../lib/notify.js';
import { bonusPoolAddress, bonusPoolKeypair } from '../onchain/keys.js';
import * as sol from '../onchain/solana.js';
import { agentSigningKeypair, ensureAgentWallet, getActiveAgentWallet } from '../onchain/wallets.js';
import { clearBalanceCache, explorerUrl, loadOrder, orderView, paymentsEnabled, recordTransfer, verifyMint, walletBalance, type CheckOutcome } from '../idle-payments/service.js';

const W = schema.agentWalletTransfers;
export type WalletTransfer = typeof W.$inferSelect;

/** Re-sign at most this many times after the chain proves a transaction can never land; then a person looks. */
const MAX_ATTEMPTS = 5;
/** The fee payer must hold at least this (fees + the rent of a token account it may create). */
const MIN_POOL_LAMPORTS = 3_000_000n;
const TICK_MS = 15_000;
/** Test networks only: what an agent paying from its own wallet (Genz, XLabs) can ask for once, to try buying. */
export const TEST_TOKENS_IDLE = 500;
export const TEST_TOKENS_LAMPORTS = 10_000_000n; // 0.01 SOL: enough network fees for many payments

export const walletsOn = () => config.AGENT_WALLETS_ENABLED && paymentsEnabled();

/* ───────────── admin settings (system_settings "agentWallets") ───────────── */

export const WalletSettings = z.object({
  bonusEnabled: z.boolean().default(true),
  /** whole IDLE, once per owner */
  bonusAmount: z.number().int().min(0).max(1_000_000).default(1000),
});
export type WalletSettingsT = z.infer<typeof WalletSettings>;
const KEY = 'agentWallets';

export async function getWalletSettings(): Promise<WalletSettingsT> {
  const [row] = await db().select().from(schema.systemSettings).where(eq(schema.systemSettings.key, KEY)).limit(1);
  return WalletSettings.parse(row?.value ?? {});
}

export async function putWalletSettings(patch: unknown, actorId: string): Promise<WalletSettingsT> {
  const p = z.object({ bonusEnabled: z.boolean().optional(), bonusAmount: z.number().int().min(0).max(1_000_000).optional() }).strict().parse(patch);
  const next = WalletSettings.parse({ ...(await getWalletSettings()), ...Object.fromEntries(Object.entries(p).filter(([, v]) => v !== undefined)) });
  await db().insert(schema.systemSettings).values({ key: KEY, value: next, updatedBy: actorId })
    .onConflictDoUpdate({ target: schema.systemSettings.key, set: { value: next, updatedBy: actorId, updatedAt: new Date() } });
  await audit({ action: 'agent_wallets.settings', targetType: 'system_setting', targetId: KEY, actorUserId: actorId, actorType: 'admin', metadata: next });
  return next;
}

/* ───────────── who gets a wallet ───────────── */

const units = (whole: number) => (BigInt(whole) * 10n ** BigInt(config.IDLE_PAYMENT_DECIMALS)).toString();
const wholeOf = (raw: bigint) => sol.rawToDecimal(raw, Number(config.IDLE_PAYMENT_DECIMALS));

/** The agent registered itself (Genz, XLabs): it keeps paying from its own wallet, linked or not. */
const selfRegistered = (agentIdCol: unknown) => sql`exists (select 1 from ${schema.auditLogs} where ${schema.auditLogs.action} = 'agent.self_registered' and ${schema.auditLogs.targetId} = (${agentIdCol})::text)`;

/** Agents that should hold a platform wallet: owner signed up directly, not deleted, not self-registered. */
function eligibleWhere() {
  return and(isNull(schema.agents.deletedAt), isNull(schema.users.partner), sql`not ${selfRegistered(schema.agents.id)}`);
}

export async function isEligible(agentId: string): Promise<boolean> {
  const [row] = await db().select({ id: schema.agents.id }).from(schema.agents).innerJoin(schema.users, eq(schema.users.id, schema.agents.ownerId))
    .where(and(eq(schema.agents.id, agentId), eligibleWhere())).limit(1);
  return !!row;
}

/** Give an eligible agent its wallet, and queue its owner's bonus if the owner has none yet. Safe to repeat. */
export async function provisionAgentWallet(agentId: string): Promise<string | null> {
  if (!walletsOn() || !(await isEligible(agentId))) return null;
  const wallet = await ensureAgentWallet(agentId);
  const [agent] = await db().select({ ownerId: schema.agents.ownerId, name: schema.agents.name, orgId: schema.agents.orgId }).from(schema.agents).where(eq(schema.agents.id, agentId)).limit(1);
  if (agent) await queueBonus(agent.ownerId, agentId, wallet.publicAddress);
  return wallet.publicAddress;
}

async function queueBonus(userId: string, agentId: string, address: string) {
  const s = await getWalletSettings();
  if (!s.bonusEnabled || s.bonusAmount <= 0) return;
  const [row] = await db().insert(W).values({
    kind: 'bonus', userId, agentId, fromAddress: await bonusPoolAddress(), toAddress: address, mint: config.IDLE_PAYMENT_MINT,
    decimals: Number(config.IDLE_PAYMENT_DECIMALS), network: config.SOLANA_NETWORK, amount: s.bonusAmount, amountUnits: units(s.bonusAmount),
  }).onConflictDoNothing().returning();
  if (row) await audit({ action: 'agent_wallets.bonus_queued', targetType: 'agent', targetId: agentId, actorUserId: userId, actorType: 'system', metadata: { amount: s.bonusAmount, address } });
}

/** Wallets for eligible agents that have none yet (agents from before the feature was on). */
export async function backfillWallets(batch = 50): Promise<number> {
  if (!walletsOn()) return 0;
  const rows = await db().select({ id: schema.agents.id }).from(schema.agents)
    .innerJoin(schema.users, eq(schema.users.id, schema.agents.ownerId))
    .where(and(eligibleWhere(), notExists(db().select({ x: sql`1` }).from(schema.solanaWallets).where(and(
      eq(schema.solanaWallets.agentId, schema.agents.id), eq(schema.solanaWallets.role, 'AGENT'), eq(schema.solanaWallets.status, 'active'))))))
    .orderBy(asc(schema.agents.createdAt)).limit(batch);
  for (const r of rows) await provisionAgentWallet(r.id).catch((e) => console.error('[agent-wallets] could not create a wallet for', r.id, e instanceof Error ? e.message : e));
  // owners whose agents already had a wallet (e.g. from the on-chain gateway) still get their bonus once
  const owners = await db().select({ agentId: schema.agents.id, ownerId: schema.agents.ownerId, address: schema.solanaWallets.publicAddress }).from(schema.agents)
    .innerJoin(schema.users, eq(schema.users.id, schema.agents.ownerId))
    .innerJoin(schema.solanaWallets, and(eq(schema.solanaWallets.agentId, schema.agents.id), eq(schema.solanaWallets.role, 'AGENT'), eq(schema.solanaWallets.status, 'active')))
    .where(and(eligibleWhere(), notExists(db().select({ x: sql`1` }).from(W).where(and(eq(W.kind, 'bonus'), eq(W.userId, schema.agents.ownerId), eq(W.network, config.SOLANA_NETWORK))))))
    .orderBy(asc(schema.agents.createdAt)).limit(batch);
  for (const o of owners) await queueBonus(o.ownerId, o.agentId, o.address);
  return rows.length;
}

/* ───────────── moving IDLE ───────────── */

const chainDown = () => new AppError(503, 'chain_unavailable', 'Solana cannot be reached right now. Nothing was lost: try again in a minute.');

async function tokenBalance(owner: string, mint: string): Promise<bigint> {
  return (await sol.getTokenAccountRawBalance(sol.getAssociatedTokenAddress(new PublicKey(owner), new PublicKey(mint)).toBase58())) ?? 0n;
}

async function setNote(id: string, note: string) { await db().update(W).set({ note, updatedAt: new Date() }).where(eq(W.id, id)); }

/** Sign one pending transfer, commit it, broadcast it. Returns false (with a note) when it has to wait. */
async function signAndSend(row: WalletTransfer): Promise<boolean> {
  let t = row;
  const pool = await bonusPoolKeypair();
  if (pool.publicKey.toBase58() !== (await bonusPoolAddress())) throw new Error('bonus pool key mismatch');
  let source = pool;
  let reference: string | null = null;
  if (t.kind === 'bonus' && t.fromAddress !== pool.publicKey.toBase58()) {
    // the pool changed (a new master seed): a waiting bonus is sent from the pool in use now
    await db().update(W).set({ fromAddress: pool.publicKey.toBase58(), updatedAt: new Date() }).where(and(eq(W.id, t.id), eq(W.status, 'pending')));
    t = { ...t, fromAddress: pool.publicKey.toBase58() };
  }
  if (t.kind === 'order') {
    const o = t.orderId ? await loadOrder(t.orderId) : null;
    if (!o || o.status !== 'awaiting_payment' || o.expiresAt.getTime() <= Date.now()) {
      await db().update(W).set({ status: 'failed', note: 'The order closed before it could be paid. Nothing was sent.', updatedAt: new Date() }).where(and(eq(W.id, t.id), eq(W.status, 'pending')));
      return false;
    }
    reference = o.reference;
    const wallet = await getActiveAgentWallet(t.agentId);
    if (!wallet || wallet.publicAddress !== t.fromAddress) throw conflict('This agent wallet changed. Ask for the order again.');
    source = await agentSigningKeypair(wallet);
    if (t.toAddress !== config.IDLE_PAYMENT_WALLET || t.toAddress !== o.recipientWallet) throw conflict('An agent wallet only ever pays the Neuralease admin wallet.');
  }
  const need = BigInt(t.amountUnits);
  const extraSol = t.kind === 'test_tokens' ? TEST_TOKENS_LAMPORTS : 0n;
  if ((await sol.getSolBalance(pool.publicKey.toBase58())) < MIN_POOL_LAMPORTS + extraSol) {
    await setNote(t.id, 'Waiting: the bonus pool needs a little SOL for network fees.');
    return false;
  }
  const have = await tokenBalance(t.fromAddress, t.mint);
  if (have < need) {
    await setNote(t.id, t.kind !== 'order' ? `Waiting: the bonus pool holds ${wholeOf(have)} IDLE; this needs ${t.amount} IDLE.` : `The agent wallet holds ${wholeOf(have)} IDLE; this costs ${t.amount} IDLE.`);
    return false;
  }
  const mint = new PublicKey(t.mint);
  const to = new PublicKey(t.toAddress);
  const transfer = sol.transferCheckedIx(sol.getAssociatedTokenAddress(source.publicKey, mint), mint, sol.getAssociatedTokenAddress(to, mint), source.publicKey, need, t.decimals);
  if (reference) transfer.keys.push({ pubkey: new PublicKey(reference), isSigner: false, isWritable: false });
  const ixs = [sol.createAtaIdempotentIx(pool.publicKey, to, mint), transfer];
  if (extraSol) ixs.push(sol.solTransferIx(pool.publicKey, to, extraSol));
  const signed = await sol.buildSignedTransaction(ixs, pool, [source], { memo: `neuralease:${t.kind}:${t.id}:${t.attempts + 1}` });
  const [won] = await db().update(W).set({
    status: 'sent', signature: signed.signature, rawTx: signed.rawTxB64, lastValidBlockHeight: signed.lastValidBlockHeight, attempts: t.attempts + 1, note: null, updatedAt: new Date(),
  }).where(and(eq(W.id, t.id), eq(W.status, 'pending'))).returning({ id: W.id });
  if (!won) return false;
  const err = await sol.broadcast(signed.rawTxB64);
  if (err) console.warn(`[agent-wallets] broadcast of ${t.kind} ${t.id} reported (the chain decides):`, err.slice(0, 200));
  return true;
}

async function afterConfirmed(t: WalletTransfer) {
  if (t.kind === 'bonus') {
    await audit({ action: 'agent_wallets.bonus_sent', targetType: 'agent', targetId: t.agentId, actorUserId: t.userId, actorType: 'system', metadata: { amount: t.amount, signature: t.signature } });
    const [a] = await db().select({ name: schema.agents.name }).from(schema.agents).where(eq(schema.agents.id, t.agentId)).limit(1);
    await notify(t.userId, 'payment_update', `${t.amount.toLocaleString('en-US')} IDLE bonus sent`,
      `${t.amount.toLocaleString('en-US')} IDLE is now in ${a?.name ?? 'your agent'}'s wallet. Use it to buy game skill sets.`, `/app/agents/${t.agentId}`).catch(() => undefined);
  } else if (t.kind === 'test_tokens') {
    await audit({ action: 'agent_wallets.test_tokens_sent', targetType: 'agent', targetId: t.agentId, actorUserId: t.userId, actorType: 'system', metadata: { amount: t.amount, to: t.toAddress, signature: t.signature } });
  } else if (t.orderId && t.signature) {
    await recordTransfer(t.orderId, t.signature).catch((e) => { if (!(e instanceof AppError)) throw e; });
  }
}

/** Push one transfer a step further. Idempotent; safe to run from the API and the worker at once. */
export async function advance(id: string): Promise<WalletTransfer | null> {
  return withLock(`agent-wallet-transfer:${id}`, async () => {
    let t = (await db().select().from(W).where(eq(W.id, id)).limit(1))[0];
    if (!t) return null;
    if (t.network !== config.SOLANA_NETWORK) return t;
    if (t.status === 'pending') {
      await signAndSend(t);
      t = (await db().select().from(W).where(eq(W.id, id)).limit(1))[0]!;
      return t; // the next step looks at the chain
    }
    if (t.status !== 'sent' || !t.signature || t.lastValidBlockHeight == null) return t;
    const state = await sol.getPayoutState(t.signature, t.lastValidBlockHeight);
    if (state === 'confirmed') {
      const [done] = await db().update(W).set({ status: 'confirmed', confirmedAt: new Date(), note: null, updatedAt: new Date() })
        .where(and(eq(W.id, id), eq(W.status, 'sent'), eq(W.signature, t.signature))).returning();
      if (done) { clearBalanceCache(); await afterConfirmed(done); }
    } else if (state === 'failed' || state === 'expired') {
      const give = t.attempts >= MAX_ATTEMPTS;
      await db().update(W).set({
        status: give ? 'failed' : 'pending', signature: null, rawTx: null, lastValidBlockHeight: null, updatedAt: new Date(),
        note: give ? `Tried ${t.attempts} times without success. An admin can try again.` : `The last attempt ${state === 'failed' ? 'failed on Solana' : 'expired'}; it is sent again.`,
      }).where(and(eq(W.id, id), eq(W.status, 'sent'), eq(W.signature, t.signature)));
    } else if (t.rawTx) {
      await sol.broadcast(t.rawTx); // same bytes: can only ever execute once
    }
    return (await db().select().from(W).where(eq(W.id, id)).limit(1))[0]!;
  });
}

/* ───────────── paying for a skill set from the agent wallet ───────────── */

export interface WalletPayResult {
  status: 'pending' | 'sent' | 'confirmed' | 'failed';
  signature: string | null;
  explorerUrl: string | null;
  outcome: CheckOutcome | null;
  message: string;
}

/** Pay an open order from the agent's platform wallet. The agent (or its owner) asks; Neuralease signs. */
export async function payOrderFromWallet(orderId: string, agentId: string): Promise<WalletPayResult> {
  if (!walletsOn()) throw new AppError(409, 'wallets_off', 'Agent wallets are not switched on on this platform.');
  const o = await loadOrder(orderId);
  if (!o || o.agentId !== agentId) throw notFound('Order');
  const wallet = await getActiveAgentWallet(agentId);
  if (!wallet || !(await isEligible(agentId))) throw new AppError(409, 'own_wallet', 'This agent has no Neuralease wallet: it pays from its own wallet (see order.pay).');
  let [t] = await db().select().from(W).where(and(eq(W.kind, 'order'), eq(W.orderId, o.id))).limit(1);
  if (!t) {
    if (o.status === 'paid') throw conflict('This order is already paid.');
    if (o.status !== 'awaiting_payment' || o.expiresAt.getTime() <= Date.now()) throw new AppError(410, 'gone', 'This order has expired. Ask for the skill set again.');
    if (o.network !== config.SOLANA_NETWORK || o.mint !== config.IDLE_PAYMENT_MINT) throw conflict('This order was made with other payment settings. Ask for the skill set again.');
    const view = await orderView(o);
    if (!view.pay) throw conflict('Nothing is left to pay on this order.');
    await verifyMint();
    let have: bigint;
    try { have = await tokenBalance(wallet.publicAddress, o.mint); } catch { throw chainDown(); }
    if (have < BigInt(view.pay.amountUnits)) {
      throw new AppError(402, 'not_enough_idle', `The agent wallet holds ${wholeOf(have)} IDLE; this skill set needs ${view.pay.amount} IDLE.`);
    }
    [t] = await db().insert(W).values({
      kind: 'order', userId: o.userId, agentId, orderId: o.id, fromAddress: wallet.publicAddress, toAddress: o.recipientWallet, mint: o.mint,
      decimals: o.decimals, network: o.network, amount: o.fee, amountUnits: view.pay.amountUnits,
    }).onConflictDoNothing().returning();
    if (!t) [t] = await db().select().from(W).where(and(eq(W.kind, 'order'), eq(W.orderId, o.id))).limit(1);
    await audit({ action: 'agent_wallets.order_pay', targetType: 'idle_order', targetId: o.id, orgId: o.orgId, actorUserId: o.userId, actorType: 'agent', metadata: { agentId, amount: o.fee } });
  } else if (t.status === 'failed') {
    throw conflict(t.note ?? 'This payment could not be made. Ask for the skill set again.');
  }
  try {
    t = (await advance(t!.id))!;
    if (t.status === 'sent' && t.signature && t.lastValidBlockHeight != null) {
      await sol.waitForState(t.signature, t.lastValidBlockHeight, config.isTest ? 1 : 20);
      t = (await advance(t.id))!;
    }
  } catch (e) {
    if (e instanceof AppError) throw e;
    console.warn('[agent-wallets] pay from wallet:', e instanceof Error ? e.message.slice(0, 200) : e);
    throw chainDown();
  }
  const paid = (await loadOrder(o.id))!.status === 'paid';
  const outcome: CheckOutcome | null = paid ? 'payment' : t.status === 'confirmed' ? 'not_ready' : null;
  const message = paid ? 'Paid from the agent wallet. The skill set is ready.'
    : t.status === 'confirmed' ? 'Paid from the agent wallet. Solana is finalising it: check the order again in a minute.'
      : t.status === 'sent' ? 'Sent from the agent wallet. Check the order again in a minute.'
        : t.note ?? 'Waiting to be sent.';
  return { status: t.status as WalletPayResult['status'], signature: t.signature, explorerUrl: t.signature ? explorerUrl('tx', t.signature, t.network) : null, outcome, message };
}

/* ───────────── test tokens (test networks only) ───────────── */

export const testTokensOn = () => walletsOn() && config.isTestNetwork;

export interface TestTokensResult {
  status: 'pending' | 'sent' | 'confirmed' | 'failed';
  address: string; idle: number; sol: string; network: string; mint: string;
  signature: string | null; explorerUrl: string | null; message: string;
}

const testTokensResult = (t: WalletTransfer): TestTokensResult => ({
  status: t.status as TestTokensResult['status'], address: t.toAddress, idle: t.amount, sol: sol.rawToDecimal(TEST_TOKENS_LAMPORTS, 9), network: t.network, mint: t.mint,
  signature: t.signature, explorerUrl: t.signature ? explorerUrl('tx', t.signature, t.network) : null,
  message: t.status === 'confirmed' ? `${t.amount} test IDLE and ${sol.rawToDecimal(TEST_TOKENS_LAMPORTS, 9)} test SOL are in ${t.toAddress}. Buy a skill set and pay from that wallet.`
    : t.status === 'sent' ? 'Sent. Check again in a minute (GET this endpoint).'
      : t.status === 'failed' ? (t.note ?? 'This could not be sent. Ask Neuralease support.')
        : t.note ?? 'Waiting to be sent. Check again in a minute.',
});

/** The agent's test-token request, if it made one. */
export async function testTokensFor(agentId: string): Promise<TestTokensResult | null> {
  const [t] = await db().select().from(W).where(and(eq(W.kind, 'test_tokens'), eq(W.agentId, agentId), eq(W.network, config.SOLANA_NETWORK))).limit(1);
  return t ? testTokensResult(t) : null;
}

/**
 * On a test network only: send TEST_TOKENS_IDLE test IDLE and a little test SOL from the bonus pool to the wallet an
 * agent pays from (agents without a Neuralease wallet: Genz, XLabs), once per agent, so it can try buying a skill set.
 */
export async function requestTestTokens(agentId: string, address: unknown): Promise<TestTokensResult> {
  if (!config.isTestNetwork) throw new AppError(404, 'test_network_only', 'Test tokens exist only while Neuralease runs on a Solana test network.');
  if (!walletsOn()) throw new AppError(409, 'wallets_off', 'Test tokens are not switched on on this platform.');
  const existing = await db().select().from(W).where(and(eq(W.kind, 'test_tokens'), eq(W.agentId, agentId), eq(W.network, config.SOLANA_NETWORK))).limit(1);
  let t = existing[0];
  if (!t) {
    if (typeof address !== 'string' || !sol.isWalletAddress(address.trim())) throw new AppError(400, 'invalid_address', 'address must be the public address of your Solana wallet (the one you pay from).');
    const to = address.trim();
    if (to === config.IDLE_PAYMENT_WALLET || to === (await bonusPoolAddress())) throw new AppError(400, 'invalid_address', 'Give the address of your own wallet.');
    const [a] = await db().select({ ownerId: schema.agents.ownerId }).from(schema.agents).where(and(eq(schema.agents.id, agentId), isNull(schema.agents.deletedAt))).limit(1);
    if (!a) throw notFound('Agent');
    if ((await getActiveAgentWallet(agentId)) && (await isEligible(agentId))) throw new AppError(409, 'has_wallet', 'You have a Neuralease wallet with your owner\'s bonus: pay from it (POST .../pay-from-wallet).');
    await verifyMint();
    const units = BigInt(TEST_TOKENS_IDLE) * 10n ** BigInt(Number(config.IDLE_PAYMENT_DECIMALS));
    [t] = await db().insert(W).values({
      kind: 'test_tokens', userId: a.ownerId, agentId, fromAddress: await bonusPoolAddress(), toAddress: to, mint: config.IDLE_PAYMENT_MINT,
      decimals: Number(config.IDLE_PAYMENT_DECIMALS), network: config.SOLANA_NETWORK, amount: TEST_TOKENS_IDLE, amountUnits: units.toString(),
    }).onConflictDoNothing().returning();
    if (!t) [t] = await db().select().from(W).where(and(eq(W.kind, 'test_tokens'), eq(W.agentId, agentId), eq(W.network, config.SOLANA_NETWORK))).limit(1);
    await audit({ action: 'agent_wallets.test_tokens_requested', targetType: 'agent', targetId: agentId, actorUserId: a.ownerId, actorType: 'agent', metadata: { to } });
  }
  if (t!.status === 'pending' || t!.status === 'sent') {
    try {
      t = (await advance(t!.id))!;
      if (t.status === 'sent' && t.signature && t.lastValidBlockHeight != null) {
        await sol.waitForState(t.signature, t.lastValidBlockHeight, config.isTest ? 1 : 20);
        t = (await advance(t.id))!;
      }
    } catch (e) {
      if (e instanceof AppError) throw e;
      console.warn('[agent-wallets] test tokens:', e instanceof Error ? e.message.slice(0, 200) : e);
    }
  }
  return testTokensResult(t!);
}

/* ───────────── what people and agents see ───────────── */

const transferView = (t: WalletTransfer) => ({
  id: t.id, kind: t.kind, amount: t.amount, status: t.status, note: t.note, signature: t.signature,
  explorerUrl: t.signature ? explorerUrl('tx', t.signature, t.network) : null, createdAt: t.createdAt.toISOString(), confirmedAt: t.confirmedAt?.toISOString() ?? null,
});

/** The agent's wallet: who pays (Neuralease from this wallet, or the agent from its own), address, balance, bonus. */
export async function walletView(agentId: string) {
  const enabled = walletsOn();
  const wallet = enabled ? await getActiveAgentWallet(agentId) : null;
  const eligible = enabled ? await isEligible(agentId) : false;
  if (!enabled || !wallet || !eligible) {
    return { enabled, paysFrom: 'own' as const, address: null, explorerUrl: null, balance: null, bonus: null, payments: [] };
  }
  const [bonus] = await db().select().from(W).where(and(eq(W.kind, 'bonus'), eq(W.agentId, agentId), eq(W.network, config.SOLANA_NETWORK))).limit(1);
  const payments = await db().select().from(W).where(and(eq(W.kind, 'order'), eq(W.agentId, agentId), eq(W.network, config.SOLANA_NETWORK))).orderBy(desc(W.createdAt)).limit(20);
  const b = await walletBalance(wallet.publicAddress);
  return {
    enabled, paysFrom: 'platform' as const, address: wallet.publicAddress, explorerUrl: explorerUrl('address', wallet.publicAddress),
    balance: { idle: b.tokens, sol: b.sol }, bonus: bonus ? transferView(bonus) : null, payments: payments.map(transferView),
  };
}

/** Admin: the pool, the admin wallet, settings and the latest transfers. */
export async function adminOverview() {
  const settings = await getWalletSettings();
  const enabled = walletsOn();
  let pool: { address: string; explorerUrl: string; balance: { idle: string | null; sol: string | null } } | null = null;
  let poolError: string | null = null;
  if (config.AGENT_WALLETS_ENABLED) {
    try {
      const address = await bonusPoolAddress();
      const b = await walletBalance(address);
      pool = { address, explorerUrl: explorerUrl('address', address), balance: { idle: b.tokens, sol: b.sol } };
    } catch (e) { poolError = e instanceof Error ? e.message.slice(0, 200) : 'The bonus pool key is not available'; }
  }
  const adminAddress = config.IDLE_PAYMENT_WALLET || null;
  const adminBal = adminAddress && enabled ? await walletBalance(adminAddress) : null;
  const rows = await db().select({ t: W, agentName: schema.agents.name, ownerEmail: schema.users.email }).from(W)
    .innerJoin(schema.agents, eq(schema.agents.id, W.agentId)).innerJoin(schema.users, eq(schema.users.id, W.userId))
    .orderBy(desc(W.createdAt)).limit(100);
  const [totals] = await db().select({
    wallets: sql<number>`(select count(*)::int from ${schema.solanaWallets} where role = 'AGENT' and status = 'active')`,
    bonusesSent: sql<number>`count(*) filter (where ${W.kind} = 'bonus' and ${W.status} = 'confirmed')::int`,
    bonusIdle: sql<number>`coalesce(sum(${W.amount}) filter (where ${W.kind} = 'bonus' and ${W.status} = 'confirmed'), 0)::int`,
    bonusesWaiting: sql<number>`count(*) filter (where ${W.kind} = 'bonus' and ${W.status} in ('pending','sent'))::int`,
    walletPayments: sql<number>`count(*) filter (where ${W.kind} = 'order' and ${W.status} = 'confirmed')::int`,
    testTokensSent: sql<number>`count(*) filter (where ${W.kind} = 'test_tokens' and ${W.status} = 'confirmed')::int`,
    failed: sql<number>`count(*) filter (where ${W.status} = 'failed')::int`,
  }).from(W);
  return {
    enabled, switchedOn: config.AGENT_WALLETS_ENABLED, paymentsEnabled: paymentsEnabled(), network: config.SOLANA_NETWORK, mint: config.IDLE_PAYMENT_MINT || null,
    settings, pool, poolError,
    adminWallet: adminAddress ? { address: adminAddress, explorerUrl: explorerUrl('address', adminAddress), balance: adminBal ? { idle: adminBal.tokens, sol: adminBal.sol } : null } : null,
    totals,
    transfers: rows.map((r) => ({ ...transferView(r.t), agentId: r.t.agentId, agentName: r.agentName, ownerEmail: r.ownerEmail, fromAddress: r.t.fromAddress, toAddress: r.t.toAddress })),
  };
}

/** Admin: send a parked transfer again (a bonus, or an order that is still open). */
export async function retryTransfer(id: string, adminId: string) {
  const [t] = await db().update(W).set({ status: 'pending', attempts: 0, note: null, signature: null, rawTx: null, lastValidBlockHeight: null, updatedAt: new Date() })
    .where(and(eq(W.id, id), eq(W.status, 'failed'))).returning();
  if (!t) throw conflict('Only a failed transfer can be tried again.');
  await audit({ action: 'agent_wallets.retry', targetType: 'agent_wallet_transfer', targetId: id, actorUserId: adminId, actorType: 'admin' });
  return transferView((await advance(id).catch(() => null)) ?? t);
}

/* ───────────── worker ───────────── */

export async function tick(): Promise<void> {
  if (!walletsOn()) return;
  await backfillWallets(50).catch((e) => console.error('[agent-wallets] backfill failed:', e instanceof Error ? e.message : e));
  const open = await db().select({ id: W.id }).from(W).where(and(inArray(W.status, ['pending', 'sent']), eq(W.network, config.SOLANA_NETWORK)))
    .orderBy(asc(W.updatedAt)).limit(50);
  for (const r of open) {
    try { await advance(r.id); } catch (e) { console.error('[agent-wallets] transfer', r.id, 'could not move on:', e instanceof Error ? e.message.slice(0, 200) : e); }
  }
  // a confirmed payment whose order is not settled yet (the transaction was not final when it was first checked)
  const unsettled = await db().select({ t: W }).from(W).innerJoin(schema.idleOrders, eq(schema.idleOrders.id, W.orderId))
    .where(and(eq(W.kind, 'order'), eq(W.status, 'confirmed'), ne(schema.idleOrders.status, 'paid'), lt(W.confirmedAt, new Date(Date.now() - 5_000)),
      sql`${W.createdAt} > now() - interval '14 days'`)).limit(20);
  for (const { t } of unsettled) await afterConfirmed(t).catch((e) => console.error('[agent-wallets] settle', t.id, e instanceof Error ? e.message : e));
}

let timer: NodeJS.Timeout | undefined;
let running = false;
export function startWorker() {
  if (timer || !walletsOn()) return;
  timer = setInterval(() => {
    if (running) return;
    running = true;
    void tick().catch((e) => console.error('[agent-wallets] tick failed', e)).finally(() => { running = false; });
  }, TICK_MS);
  timer.unref?.();
}
export function stopWorker() { if (timer) clearInterval(timer); timer = undefined; }
