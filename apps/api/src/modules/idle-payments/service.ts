/**
 * Paying for a game skill set on-chain, in IDLE, USDC or USDT (the buyer picks; see ./assets.ts). Paid into the admin
 * wallet (IDLE_PAYMENT_WALLET). Courses have their own checkout (modules/course-payments) into the same wallet.
 *
 *   order    → the price, token and receiving wallet are fixed, with a unique `reference` key, until it expires
 *   transfer → the payer sends the token from THEIR wallet, with the reference attached (we never hold their key)
 *   verify   → only a FINALIZED transaction counts: our wallet, the right token, the reference, enough in total,
 *              sent before expiry. A signature counts once, ever. Only then is the file released, once.
 *
 * Money that arrives but cannot release a file (late, duplicate, short, wrong token) is recorded and shown to the admin,
 * who releases the file or returns the money from their own wallet: nothing is lost silently.
 * An RPC failure proves nothing: it records nothing and the check is simply repeated.
 */
import { randomUUID } from 'node:crypto';
import { Keypair, PublicKey } from '@solana/web3.js';
import { getAssociatedTokenAddressSync } from '@solana/spl-token';
import { and, asc, desc, eq, gt, inArray, isNull, lt, or, sql } from 'drizzle-orm';
import { db, schema } from '../../db/client.js';
import { withLock } from '../../engine/pro-exam/engine.js';
import { audit } from '../../lib/audit.js';
import { config } from '../../lib/config.js';
import { AppError, conflict, notFound } from '../../lib/errors.js';
import { notify } from '../../lib/notify.js';
import { parseTreasuryLegs, processCoursePayments, reconcileCoursePayments } from '../course-payments/service.js';
import { accountKeys } from '../onchain/deposits.js';
import * as sol from '../onchain/solana.js';
import { LEVEL_INFO, gameById, platformById, type Level } from '../games/catalog.js';
import { PAY_ASSETS, assetConfigured, assetPayable, decimalsOf, fromUnits, isPayAsset, mintOf, payableAssets, verifyAssetMint, type PayAsset } from './assets.js';

const O = schema.idleOrders;
const T = schema.idleTransfers;
const P = schema.gameSkillPurchases;

export type Order = typeof O.$inferSelect;
type Tx = Parameters<Parameters<ReturnType<typeof db>['transaction']>[0]>[0];

/** A payment sent just before the deadline can be stamped a little after it. */
export const GRACE_MS = 2 * 60_000;
const CHECK_THROTTLE_MS = 4_000;
const SWEEP_MS = 20_000;
/** Paid or expired orders are still looked at (hourly) this long, so money that arrives late is seen and flagged. */
const WATCH_DAYS = 14;

export const paymentsEnabled = () => config.IDLE_PAYMENTS_ENABLED;
/** Public payment details: where IDLE goes (the admin wallet), in which token, on which network. */
export const paymentInfo = () => {
  const on = paymentsEnabled();
  return {
    enabled: on, network: on ? config.SOLANA_NETWORK : null,
    ...(on ? {
      testNetwork: config.isTestNetwork, token: 'IDLE', mint: config.IDLE_PAYMENT_MINT, decimals: Number(config.IDLE_PAYMENT_DECIMALS),
      recipient: config.IDLE_PAYMENT_WALLET, recipientExplorerUrl: explorerUrl('address', config.IDLE_PAYMENT_WALLET),
      /** every token that can be paid with now: pick one when buying */
      assets: payableAssets().map((a) => ({ asset: a, mint: mintOf(a), decimals: decimalsOf(a), mintExplorerUrl: explorerUrl('address', mintOf(a)) })),
    } : {}),
  };
};
export const paymentSettings = () => ({
  enabled: paymentsEnabled(), network: config.SOLANA_NETWORK, mint: config.IDLE_PAYMENT_MINT, wallet: config.IDLE_PAYMENT_WALLET,
  decimals: Number(config.IDLE_PAYMENT_DECIMALS || 0), expiryMinutes: config.IDLE_PAYMENT_EXPIRY_MINUTES,
  assets: PAY_ASSETS.map((a) => ({ asset: a, mint: mintOf(a) || null, decimals: decimalsOf(a), payable: assetPayable(a), mintUrl: mintOf(a) ? explorerUrl('address', mintOf(a)) : null })),
});

export function explorerUrl(kind: 'tx' | 'address', id: string, network: string = config.SOLANA_NETWORK): string {
  const cluster = network === 'solana-devnet' ? '?cluster=devnet' : network === 'solana-testnet' ? '?cluster=testnet' : '';
  return `https://explorer.solana.com/${kind}/${id}${cluster}`;
}

const unreachable = () => new AppError(503, 'chain_unavailable', 'Solana cannot be reached right now. Nothing was lost: try again in a minute.');
async function chain<R>(fn: () => Promise<R>): Promise<R> {
  try { return await fn(); } catch (e) {
    if (e instanceof AppError) throw e;
    console.warn('[idle-payments] RPC call failed:', e instanceof Error ? e.message.slice(0, 200) : e);
    throw unreachable();
  }
}

/* ───────────── the token ───────────── */

/** The IDLE mint must exist on this network, be a token and have the configured decimals (see assets.ts). */
export const verifyMint = (asset: PayAsset = 'IDLE') => verifyAssetMint(asset);

export const tokenAccountOf = (wallet: string, mint: string, program: PublicKey = sol.TOKEN_PROGRAM_ID) =>
  getAssociatedTokenAddressSync(new PublicKey(mint), new PublicKey(wallet), true, program).toBase58();

/* ───────────── orders ───────────── */

export const loadOrder = async (id: string) => (await db().select().from(O).where(eq(O.id, id)).limit(1))[0] ?? null;

/** fee = whole IDLE (0 for USDC/USDT orders); price = the amount in `asset` as shown ("4.99"); amountUnits = exact base units. */
export interface OrderInput { orgId: string; agentId: string; userId: string; gameId: string; level: Level; fee: number; asset: PayAsset; price: string; amountUnits: bigint }

/** The open order for this agent and file, or a new one. Asking twice never creates two prices to pay. */
export async function openOrder(input: OrderInput): Promise<Order> {
  if (!paymentsEnabled()) throw new AppError(409, 'payments_off', 'On-chain payments are not open yet.');
  if (!assetPayable(input.asset)) throw new AppError(409, 'asset_unavailable', `${input.asset} payments are not set up on this platform.`);
  await verifyAssetMint(input.asset);
  const { amountUnits: units, ...rest } = input;
  if (units <= 0n) throw new AppError(409, 'checkout_not_needed', 'This skill set is free.');
  const amountUnits = units.toString();
  const mint = mintOf(input.asset);
  return withLock(`order:${input.agentId}:${input.gameId}:${input.level}`, async () => {
    const [open] = await db().select().from(O).where(and(
      eq(O.agentId, input.agentId), eq(O.gameId, input.gameId), eq(O.level, input.level), eq(O.status, 'awaiting_payment'), eq(O.asset, input.asset),
      eq(O.amountUnits, amountUnits), eq(O.mint, mint), eq(O.recipientWallet, config.IDLE_PAYMENT_WALLET), eq(O.network, config.SOLANA_NETWORK),
      gt(O.expiresAt, new Date(Date.now() + 60_000)),
    )).orderBy(desc(O.createdAt)).limit(1);
    if (open) return open;
    const [row] = await db().insert(O).values({
      ...rest, amountUnits, mint, decimals: decimalsOf(input.asset), network: config.SOLANA_NETWORK,
      recipientWallet: config.IDLE_PAYMENT_WALLET, reference: Keypair.generate().publicKey.toBase58(),
      expiresAt: new Date(Date.now() + config.IDLE_PAYMENT_EXPIRY_MINUTES * 60_000),
    }).returning();
    return row!;
  });
}

const whole = (units: bigint, decimals: number) => sol.rawToDecimal(units, decimals);

/** The token an order is in (orders from before multi-token payments are IDLE). */
export const assetOf = (o: Pick<Order, 'asset'>): PayAsset => (isPayAsset(o.asset) ? o.asset : 'IDLE');
/** "25 IDLE" / "4.99 USDC" */
export const priceText = (o: Pick<Order, 'asset' | 'price' | 'fee' | 'amountUnits' | 'decimals'>) => `${o.price ?? sol.rawToDecimal(BigInt(o.amountUnits), o.decimals)} ${assetOf(o)}`;

/** What an order buys, in words. */
export function itemOf(o: Pick<Order, 'gameId' | 'level'>) {
  const g = gameById(o.gameId);
  const levelName = LEVEL_INFO[o.level as Level]?.name ?? o.level;
  return { title: `${g?.name ?? o.gameId} ${levelName}`, name: g?.name ?? o.gameId, levelName, platformName: g ? platformById(g.platform).name : '' };
}

/** What the buyer sees: the order and, while it can still be paid, exactly what to send. */
export async function orderView(o: Order) {
  const item = itemOf(o);
  const [agent] = await db().select({ name: schema.agents.name }).from(schema.agents).where(eq(schema.agents.id, o.agentId)).limit(1);
  const transfers = await db().select().from(T).where(eq(T.orderId, o.id)).orderBy(asc(T.createdAt));
  const received = transfers.filter((t) => t.kind === 'partial' || t.kind === 'payment').reduce((s, t) => s + BigInt(t.amountUnits), 0n);
  const remaining = BigInt(o.amountUnits) - received;
  const open = o.status === 'awaiting_payment' && o.expiresAt.getTime() > Date.now() && remaining > 0n;
  let pay = null;
  if (open) {
    const q = new URLSearchParams({ amount: whole(remaining, o.decimals), 'spl-token': o.mint, reference: o.reference, label: 'Neuralease', message: item.title });
    pay = {
      network: o.network, asset: assetOf(o), mint: o.mint, decimals: o.decimals, amount: whole(remaining, o.decimals), amountUnits: remaining.toString(),
      recipient: o.recipientWallet, reference: o.reference, solanaPayUrl: `solana:${o.recipientWallet}?${q.toString().replace(/\+/g, '%20')}`,
      instructions: 'Send an SPL token transfer (TransferChecked) of `amountUnits` of `mint` to the associated token account of `recipient`, '
        + 'creating that account first if it does not exist. Add `reference` to the transfer instruction as an extra read-only, non-signer account. '
        + 'Then submit the transaction signature. Only a finalized transaction counts; your wallet also needs a little SOL for the network fee.',
    };
  }
  return {
    id: o.id, agentId: o.agentId, agentName: agent?.name ?? '', gameId: o.gameId, level: o.level as Level,
    title: item.title, name: item.name, levelName: item.levelName, platformName: item.platformName, fee: o.fee,
    asset: assetOf(o), price: o.price ?? whole(BigInt(o.amountUnits), o.decimals), priceLabel: priceText(o),
    status: o.status === 'awaiting_payment' && o.expiresAt.getTime() <= Date.now() ? 'expired' : o.status,
    createdAt: o.createdAt.toISOString(), expiresAt: o.expiresAt.toISOString(), paidAt: o.paidAt?.toISOString() ?? null,
    purchaseId: o.purchaseId, note: o.note, received: whole(received, o.decimals), signature: o.signature,
    explorerUrl: o.signature ? explorerUrl('tx', o.signature, o.network) : null, pay,
  };
}

/* ───────────── verification ───────────── */

export type CheckOutcome = 'payment' | 'partial' | 'late' | 'duplicate' | 'wrong_token' | 'not_ready' | 'failed_tx' | 'no_reference' | 'not_a_payment' | 'used_elsewhere';

const MESSAGES: Record<CheckOutcome, string> = {
  payment: 'Payment confirmed.',
  partial: 'Part of the price arrived. Send the rest with the same reference before the order expires.',
  late: 'This payment was sent after the order had closed. The team has been told and will release the file or return the money.',
  duplicate: 'This order was already paid. The team has been told and will return the extra money.',
  wrong_token: 'A different token was sent. The team has been told and will return it.',
  not_ready: 'The transaction is not final on Solana yet. Wait a minute and check again.',
  failed_tx: 'This transaction failed on Solana, so nothing was paid.',
  no_reference: 'This transaction does not carry this order’s payment reference, so it cannot be matched to it. If you did send money for this order, contact support with the signature.',
  not_a_payment: 'This transaction does not pay the Neuralease wallet.',
  used_elsewhere: 'This transaction already paid a different order.',
};
const out = (outcome: CheckOutcome) => ({ outcome, message: MESSAGES[outcome] });

/** Creates the purchase for a paid order, inside the caller's transaction. False when the agent already owns the file. */
async function release(tx: Tx, o: Order, signature: string): Promise<boolean> {
  const [row] = await tx.insert(P).values({ id: randomUUID(), orgId: o.orgId, agentId: o.agentId, gameId: o.gameId, level: o.level, fee: o.fee, asset: assetOf(o), price: o.price ?? whole(BigInt(o.amountUnits), o.decimals) }).onConflictDoNothing().returning();
  if (!row) return false;
  await tx.update(O).set({ status: 'paid', purchaseId: row.id, signature, paidAt: new Date(), note: null }).where(eq(O.id, o.id));
  return true;
}

async function announce(orderId: string) {
  const o = (await loadOrder(orderId))!;
  await audit({ action: 'idle_order.paid', targetType: 'idle_order', targetId: o.id, orgId: o.orgId, actorUserId: o.userId, actorType: 'system', metadata: { signature: o.signature, fee: o.fee, asset: assetOf(o), price: o.price, gameId: o.gameId, level: o.level, agentId: o.agentId } });
  await notify(o.userId, 'payment_update', `Payment received: ${itemOf(o).title}`, `${priceText(o)} confirmed on Solana. The skill set is ready.`, '/app/training/masters/games').catch(() => undefined);
}

/** Examine one transaction for an order. Safe to repeat and to run concurrently. */
export async function recordTransfer(orderId: string, signature: string): Promise<{ outcome: CheckOutcome; message: string }> {
  return withLock(`payment:${orderId}`, async () => {
    const o = await loadOrder(orderId);
    if (!o) throw notFound('Order');
    const [seen] = await db().select().from(T).where(eq(T.signature, signature)).limit(1);
    if (seen) return out(seen.orderId === o.id ? (seen.kind as CheckOutcome) : 'used_elsewhere');
    if (o.network !== config.SOLANA_NETWORK) throw conflict(`This order was made on ${o.network}; the platform now runs on ${config.SOLANA_NETWORK}.`);
    const tx = await chain(() => sol.getFinalizedTransaction(signature));
    if (!tx) return out('not_ready');
    if (tx.meta?.err != null) return out('failed_tx');
    if (!accountKeys(tx).includes(o.reference)) return out('no_reference');
    const legs = parseTreasuryLegs(tx, o.recipientWallet);
    if (!legs.length) return out('not_a_payment');
    const ours = legs.filter((l) => l.mint === o.mint && l.decimals === o.decimals);
    const right = ours.reduce((s, l) => s + l.amount, 0n);
    const amount = right > 0n ? right : legs[0]!.amount;
    const payers = (ours.length ? ours : legs)[0]!.payers;
    const blockTime = tx.blockTime ? new Date(Number(tx.blockTime) * 1000) : new Date();

    const result = await db().transaction(async (t) => {
      const [cur] = await t.select().from(O).where(eq(O.id, o.id)).limit(1).for('update');
      const before = (await t.select().from(T).where(and(eq(T.orderId, o.id), eq(T.kind, 'partial')))).reduce((s, r) => s + BigInt(r.amountUnits), 0n);
      const required = BigInt(cur!.amountUnits);
      let kind: CheckOutcome; let attention = false; let note: string | null = cur!.note;
      if (right <= 0n) { kind = 'wrong_token'; attention = true; note = MESSAGES.wrong_token; }
      else if (cur!.status === 'paid') { kind = 'duplicate'; attention = true; }
      else if (blockTime.getTime() > cur!.expiresAt.getTime() + GRACE_MS) { kind = 'late'; attention = true; note = MESSAGES.late; }
      else if (before + right < required) { kind = 'partial'; note = `Received ${whole(before + right, cur!.decimals)} of ${whole(required, cur!.decimals)}. Send the rest with the same reference.`; }
      else { kind = 'payment'; attention = before + right > required; } // overpaid: release, and the admin returns the difference
      // the signature is the primary key: if another process recorded it first, nothing else happens here
      const [ins] = await t.insert(T).values({ signature, orderId: o.id, amountUnits: amount.toString(), payerWallet: payers.length === 1 ? payers[0]! : null, blockTime, kind, needsAttention: attention }).onConflictDoNothing().returning();
      if (!ins) return { kind: 'used_elsewhere' as CheckOutcome, paid: false };
      let paid = false;
      if (kind === 'payment') {
        paid = await release(t, cur!, signature);
        if (!paid) { // the agent got this file another way meanwhile: the money has to go back
          kind = 'duplicate';
          note = 'The agent already owns this file. The team will return the money.';
          await t.update(T).set({ kind, needsAttention: true }).where(eq(T.signature, signature));
        }
      }
      if (kind !== 'payment') await t.update(O).set({ note }).where(eq(O.id, o.id));
      return { kind, paid };
    });
    balanceCache.clear(); // money moved: wallet balances are read again
    if (result.paid) await announce(o.id);
    return out(result.kind);
  });
}

/** Look the order's reference up on-chain and record every new transfer. Throws `chain_unavailable` when Solana cannot be asked. */
export async function checkOrder(orderId: string): Promise<void> {
  const o = await loadOrder(orderId);
  if (!o || !paymentsEnabled() || o.network !== config.SOLANA_NETWORK) return;
  const rows = await chain(() => sol.rpc<{ signature: string; err?: unknown }[] | null>('getSignaturesForAddress', [o.reference, { limit: 100, commitment: 'finalized' }]));
  const known = new Set((await db().select({ s: T.signature }).from(T).where(eq(T.orderId, o.id))).map((r) => r.s));
  let failed: unknown = null;
  for (const r of (rows ?? []).filter((x) => x.err == null && !known.has(x.signature)).reverse()) { // oldest first
    // one transaction that cannot be read must not hide the others
    try { await recordTransfer(o.id, r.signature); } catch (e) { failed = e; }
  }
  const now = new Date();
  await db().update(O).set({ lastCheckedAt: now }).where(eq(O.id, o.id));
  if (failed) throw failed; // something is unread: do not call the order expired yet
  // only after a successful look is an order called expired
  await db().update(O).set({ status: 'expired' }).where(and(eq(O.id, o.id), eq(O.status, 'awaiting_payment'), lt(O.expiresAt, new Date(now.getTime() - GRACE_MS))));
}

/** The order after a fresh (throttled) look at the chain. A failed look is not an error here: the stored state is returned. */
export async function refreshedOrder(orderId: string): Promise<Order | null> {
  const o = await loadOrder(orderId);
  if (!o) return null;
  if (o.status !== 'awaiting_payment' || Date.now() - (o.lastCheckedAt?.getTime() ?? 0) <= CHECK_THROTTLE_MS) return o;
  await checkOrder(o.id).catch((e) => { if (!(e instanceof AppError)) throw e; });
  return loadOrder(orderId);
}

/** Background: watch open orders closely, and closed ones hourly, so a payment is found even if nobody submits it. */
export async function sweepOrders(): Promise<void> {
  if (!paymentsEnabled()) return;
  const now = Date.now();
  const rows = await db().select({ id: O.id }).from(O).where(and(
    eq(O.network, config.SOLANA_NETWORK), gt(O.createdAt, new Date(now - WATCH_DAYS * 86_400_000)),
    or(
      eq(O.status, 'awaiting_payment'),
      and(inArray(O.status, ['paid', 'expired']), or(isNull(O.lastCheckedAt), lt(O.lastCheckedAt, new Date(now - 3_600_000)))),
    ),
  )).orderBy(sql`${O.lastCheckedAt} asc nulls first`).limit(25);
  let down = 0;
  for (const r of rows) {
    try { await checkOrder(r.id); down = 0; } catch (e) {
      if (!(e instanceof AppError && e.code === 'chain_unavailable')) console.error('[idle-payments] check failed for order', r.id, e);
      else if (++down >= 3) return; // Solana itself is unreachable; one bad order alone does not stop the others
    }
  }
}

let timer: NodeJS.Timeout | undefined;
let sweeping = false;
let lastRecon = 0;
/** Course checkouts are paid into the same admin wallet: watched here (the old gateway's tick does it only when it is on). */
async function sweepCourses() {
  if (config.ONCHAIN_ENABLED) return;
  await processCoursePayments();
  if (Date.now() - lastRecon > 3_600_000) { lastRecon = Date.now(); await reconcileCoursePayments(); }
}
export function startSweep() {
  if (timer || !paymentsEnabled()) return;
  timer = setInterval(() => {
    if (sweeping) return;
    sweeping = true;
    void sweepOrders().catch((e) => console.error('[idle-payments] sweep failed', e))
      .then(() => sweepCourses()).catch((e) => console.error('[idle-payments] course sweep failed', e))
      .finally(() => { sweeping = false; });
  }, SWEEP_MS);
  timer.unref?.();
}
export function stopSweep() { if (timer) clearInterval(timer); timer = undefined; }

/* ───────────── admin ───────────── */

/** Money arrived but did not release the file (late or short): the admin releases it anyway. */
export async function releaseByAdmin(orderId: string, adminId: string): Promise<Order> {
  await withLock(`payment:${orderId}`, async () => {
    const o = await loadOrder(orderId);
    if (!o) throw notFound('Order');
    if (o.status === 'paid') throw conflict('This order is already paid.');
    const money = await db().select().from(T).where(and(eq(T.orderId, o.id), inArray(T.kind, ['partial', 'late']))).orderBy(desc(T.createdAt));
    if (!money.length) throw conflict('No payment has been seen for this order, so there is nothing to release it against.');
    await db().transaction(async (t) => {
      if (!(await release(t, o, money[0]!.signature))) throw conflict('The agent already owns this file. Return the money instead.');
      await t.update(T).set({ needsAttention: false, handledAt: new Date() }).where(and(eq(T.orderId, o.id), inArray(T.kind, ['partial', 'late'])));
    });
    await audit({ action: 'idle_order.release', targetType: 'idle_order', targetId: o.id, orgId: o.orgId, actorUserId: adminId, actorType: 'admin', metadata: { signature: money[0]!.signature } });
  });
  await announce(orderId);
  return (await loadOrder(orderId))!;
}

/** The admin has dealt with a flagged transfer (usually: sent the money back from their own wallet). */
export async function markHandled(signature: string, adminId: string): Promise<void> {
  const [row] = await db().update(T).set({ needsAttention: false, handledAt: new Date() }).where(and(eq(T.signature, signature), isNull(T.handledAt))).returning();
  if (!row) throw notFound('Flagged payment');
  await audit({ action: 'idle_order.transfer_handled', targetType: 'idle_order', targetId: row.orderId, actorUserId: adminId, actorType: 'admin', metadata: { signature } });
}

/** For the admin page: money needing a person (including short payments on expired orders) and the latest orders. */
export async function adminPayments() {
  const rows = await db().select({ t: T, o: O }).from(T).innerJoin(O, eq(O.id, T.orderId))
    .where(and(isNull(T.handledAt), or(eq(T.needsAttention, true), and(eq(T.kind, 'partial'), inArray(O.status, ['awaiting_payment', 'expired']), lt(O.expiresAt, new Date())))))
    .orderBy(desc(T.createdAt)).limit(100);
  const attention = await Promise.all(rows.map(async ({ t, o }) => {
    const v = await orderView(o);
    return {
      signature: t.signature, kind: t.kind, amount: whole(BigInt(t.amountUnits), o.decimals),
      payerWallet: t.payerWallet, at: t.createdAt.toISOString(), orderId: o.id, agentName: v.agentName, title: v.title, fee: o.fee, asset: assetOf(o), priceLabel: priceText(o),
      canRelease: o.status !== 'paid' && (t.kind === 'late' || t.kind === 'partial'), explorerUrl: explorerUrl('tx', t.signature, o.network),
    };
  }));
  const latest = await db().select().from(O).orderBy(desc(O.createdAt)).limit(50);
  return { attention, orders: await Promise.all(latest.map(async (o) => ({ ...(await orderView(o)), pay: null }))) };
}

/** Orders still worth showing the buyer: unfinished ones from the last two days. */
export async function listOrders(orgId: string) {
  const rows = await db().select().from(O).where(and(eq(O.orgId, orgId), gt(O.createdAt, new Date(Date.now() - 2 * 86_400_000)))).orderBy(desc(O.createdAt)).limit(30);
  const views = await Promise.all(rows.filter((o) => o.status !== 'paid').map(orderView));
  // an expired order with no money seen is of no interest to anyone
  return views.filter((v) => v.status !== 'expired' || v.note);
}

/* ───────────── a wallet's balance (read-only) ───────────── */

/** tokens = IDLE (kept for older callers); assets = every token we use; null = could not be read just now. */
export interface WalletBalance { tokens: string | null; sol: string | null; assets: Record<PayAsset, string | null> }
const balanceCache = new Map<string, { at: number; value: WalletBalance }>();
/** Money moved (e.g. an agent-wallet transfer confirmed): read balances from the chain again. */
export const clearBalanceCache = () => balanceCache.clear();
const EMPTY: WalletBalance = { tokens: null, sol: null, assets: { IDLE: null, USDC: null, USDT: null } };

/** IDLE, USDC, USDT and SOL balance of any wallet, from the chain (one call for all tokens). */
export async function walletBalance(address: string): Promise<WalletBalance> {
  if (!paymentsEnabled()) return EMPTY;
  const key = `${config.SOLANA_NETWORK}:${PAY_ASSETS.map(mintOf).join(',')}:${address}`;
  const hit = balanceCache.get(key);
  if (hit && Date.now() - hit.at < 30_000) return hit.value;
  try {
    // one query per mint (works for either token program)
    const entries = await Promise.all(PAY_ASSETS.map(async (a): Promise<[PayAsset, string | null]> => {
      if (!assetConfigured(a)) return [a, null];
      const res = await sol.rpc<{ value: { account: { data: { parsed: { info: { tokenAmount: { amount: string } } } } } }[] }>(
        'getTokenAccountsByOwner', [address, { mint: mintOf(a) }, { encoding: 'jsonParsed', commitment: 'confirmed' }]);
      return [a, fromUnits(res.value.reduce((s, x) => s + BigInt(x.account.data.parsed.info.tokenAmount.amount), 0n), a)];
    }));
    const assets = Object.fromEntries(entries) as Record<PayAsset, string | null>;
    const value = { tokens: assets.IDLE, sol: whole(await sol.getSolBalance(address), 9), assets };
    balanceCache.set(key, { at: Date.now(), value });
    return value;
  } catch { return EMPTY; }
}
