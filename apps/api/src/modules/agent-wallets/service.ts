/**
 * Agent wallets: platform wallets for agents their owners connect (Claude, Grok, OpenAI, …), the owner's one-time bonus,
 * a little SOL for each agent wallet, and paying for game skill sets AND courses from those wallets. Off unless
 * AGENT_WALLETS_ENABLED (and IDLE payments) are on.
 *
 *   ONE wallet          the admin wallet (IDLE_PAYMENT_WALLET, key IDLE_PAYMENT_WALLET_KEY) is the platform's only wallet
 *                       (owner decision 2026-12-16): it receives every payment and sends every bonus, the SOL and all fees.
 *   Who gets a wallet   agents whose owner signed up directly, when they are connected. Self-registered agents (Genz,
 *                       XLabs) and partner accounts never do, even after an owner links them: they pay from their own wallet.
 *   The wallet          the existing derived agent wallet (onchain/wallets.ts): only its public address is stored.
 *   The bonus           once per OWNER and network, in any of IDLE / USDC / USDT (amounts set by the admin; 0 = none),
 *                       sent to the wallet of the owner's first agent that gets one. An owner who already had a bonus on
 *                       this network gets nothing more when the admin later adds another token.
 *   SOL                 once per agent wallet and network (admin-set, default 0.01 SOL), so the wallet holds its own fee money.
 *   Paying              Neuralease signs only two kinds of transfer for an agent wallet: an open skill set order's exact
 *                       amount, or an open course checkout's exact amount, to the admin wallet with the order's reference.
 *                       Nothing else, so a bonus can only ever be spent on skill sets and courses. The admin wallet pays the fee.
 *
 * Money movement follows the gateway's rule (onchain/solana.ts): sign, COMMIT the signature and bytes, broadcast, and
 * only re-sign once the chain proves the old transaction can never land. The order or checkout itself is settled by the
 * existing verification (idle-payments recordTransfer / course-payments recordTransaction), exactly as for a payment
 * from an outside wallet, so every payment shows on the admin pages the same way whoever sent it.
 */
import { PublicKey } from '@solana/web3.js';
import { and, asc, desc, eq, inArray, isNotNull, isNull, lt, ne, notExists, or, sql } from 'drizzle-orm';
import { z } from 'zod';
import { db, schema } from '../../db/client.js';
import { withLock } from '../../engine/pro-exam/engine.js';
import { audit } from '../../lib/audit.js';
import { config } from '../../lib/config.js';
import { AppError, conflict, notFound } from '../../lib/errors.js';
import { notify } from '../../lib/notify.js';
import { selfRegistered } from '../../lib/self-registered.js'; // these agents keep paying from their own wallet, linked or not
import { adminIsPool, adminWalletKeypair } from '../onchain/keys.js';
import * as sol from '../onchain/solana.js';
import { agentSigningKeypair, ensureAgentWallet, getActiveAgentWallet } from '../onchain/wallets.js';
import { assetOf, clearBalanceCache, explorerUrl, loadOrder, orderView, paymentsEnabled, recordTransfer, walletBalance, type CheckOutcome } from '../idle-payments/service.js';
import { PAY_ASSETS, assetPayable, decimalsOf, fromUnits, isPayAsset, mintOf, toUnits, verifyAssetMint, type PayAsset } from '../idle-payments/assets.js';
import { loadPayment, recordTransaction, startPaidCourse } from '../course-payments/service.js';
import { backfillConnectBonuses, isConnectAccount, releaseConnectBonus } from './connect-bonus.js'; // accounts created by connecting an agent

const W = schema.agentWalletTransfers;
export type WalletTransfer = typeof W.$inferSelect;

/** Re-sign at most this many times after the chain proves a transaction can never land; then a person looks. */
const MAX_ATTEMPTS = 5;
/** The admin wallet must keep at least this much SOL (fees + the rent of token accounts it may create). */
const MIN_ADMIN_LAMPORTS = 3_000_000n;
const TICK_MS = 15_000;
/** Native SOL rows use this in place of a mint. */
export const SOL = 'SOL';
const SOL_DECIMALS = 9;
/** Test networks only: what an agent paying from its own wallet (Genz, XLabs) can ask for once, to try buying. */
export const TEST_TOKENS_IDLE = 500;
export const TEST_TOKENS: Record<PayAsset, string> = { IDLE: String(TEST_TOKENS_IDLE), USDC: '50', USDT: '50' };
export const TEST_TOKENS_LAMPORTS = 10_000_000n; // 0.01 SOL: enough network fees for many payments

export const walletsOn = () => config.AGENT_WALLETS_ENABLED && paymentsEnabled();

/* ───────────── admin settings (system_settings "agentWallets") ───────────── */

const Amount = z.string().trim().regex(/^\d{1,9}(\.\d{1,9})?$/, 'an amount like 1000 or 2.5');
const LIMIT: Record<PayAsset | 'SOL', number> = { IDLE: 1_000_000, USDC: 10_000, USDT: 10_000, SOL: 1 };

const Stored = z.object({
  bonusEnabled: z.boolean().default(true),
  /** older settings: whole IDLE (read as bonus.IDLE when that is not set) */
  bonusAmount: z.number().int().min(0).max(1_000_000).default(1000),
  bonus: z.object({ IDLE: Amount.optional(), USDC: Amount.optional(), USDT: Amount.optional() }).default({}),
  /** SOL sent once to every agent wallet ('0' = none) */
  solAmount: Amount.default('0.01'),
  /** accounts created by connecting an agent: % of the bonus paid on connecting (the rest follows the verified email) */
  connectPercent: z.number().int().min(0).max(100).default(70),
  /** how many of those accounts get their bonus in 24 hours: in total, and from one visitor network */
  connectDailyLimit: z.number().int().min(0).max(100_000).default(200),
  connectNetworkLimit: z.number().int().min(0).max(1000).default(3),
});

export interface WalletSettingsT {
  bonusEnabled: boolean;
  /** per token, whole tokens as text ('0' = none) */
  bonus: Record<PayAsset, string>;
  /** IDLE bonus as a number (kept for older pages and agents) */
  bonusAmount: number;
  solAmount: string;
  connectPercent: number;
  connectDailyLimit: number;
  connectNetworkLimit: number;
}
const KEY = 'agentWallets';

const normaliseAmount = (v: string) => { const [i, f = ''] = v.split('.'); const fr = f.replace(/0+$/, ''); return `${BigInt(i!).toString()}${fr ? `.${fr}` : ''}`; };

function effective(raw: unknown): WalletSettingsT {
  const s = Stored.parse(raw ?? {});
  const bonus = { IDLE: s.bonus.IDLE ?? String(s.bonusAmount), USDC: s.bonus.USDC ?? '0', USDT: s.bonus.USDT ?? '0' };
  return { bonusEnabled: s.bonusEnabled, bonus, bonusAmount: Math.floor(Number(bonus.IDLE)), solAmount: s.solAmount, connectPercent: s.connectPercent, connectDailyLimit: s.connectDailyLimit, connectNetworkLimit: s.connectNetworkLimit };
}

export async function getWalletSettings(): Promise<WalletSettingsT> {
  const [row] = await db().select().from(schema.systemSettings).where(eq(schema.systemSettings.key, KEY)).limit(1);
  return effective(row?.value);
}

/** { bonusEnabled?, bonusAmount? (IDLE, older), bonus?: { IDLE?, USDC?, USDT? }, solAmount? } — amounts as text. */
export async function putWalletSettings(patch: unknown, actorId: string): Promise<WalletSettingsT> {
  const p = z.object({
    bonusEnabled: z.boolean().optional(),
    bonusAmount: z.number().int().min(0).max(1_000_000).optional(),
    bonus: z.object({ IDLE: Amount.optional(), USDC: Amount.optional(), USDT: Amount.optional() }).strict().optional(),
    solAmount: Amount.optional(),
    connectPercent: z.number().int().min(0).max(100).optional(),
    connectDailyLimit: z.number().int().min(0).max(100_000).optional(),
    connectNetworkLimit: z.number().int().min(0).max(1000).optional(),
  }).strict().parse(patch);
  const cur = await getWalletSettings();
  const bonus = { ...cur.bonus };
  if (p.bonusAmount !== undefined) bonus.IDLE = String(p.bonusAmount);
  for (const a of PAY_ASSETS) {
    const v = p.bonus?.[a];
    if (v === undefined) continue;
    if (Number(v) > LIMIT[a]) throw new AppError(422, 'invalid', `The ${a} bonus can be at most ${LIMIT[a].toLocaleString('en-US')}.`);
    try { toUnits(v, a); } catch { throw new AppError(422, 'invalid', `${a} has ${decimalsOf(a)} decimals: ${v} cannot be sent exactly.`); }
    bonus[a] = normaliseAmount(v);
  }
  const solAmount = p.solAmount !== undefined ? normaliseAmount(p.solAmount) : cur.solAmount;
  if (Number(solAmount) > LIMIT.SOL) throw new AppError(422, 'invalid', `The SOL for each agent wallet can be at most ${LIMIT.SOL} SOL.`);
  try { sol.decimalToRaw(solAmount, SOL_DECIMALS); } catch { throw new AppError(422, 'invalid', 'SOL has 9 decimals.'); }
  const next = { bonusEnabled: p.bonusEnabled ?? cur.bonusEnabled, bonusAmount: Math.floor(Number(bonus.IDLE)), bonus, solAmount,
    connectPercent: p.connectPercent ?? cur.connectPercent, connectDailyLimit: p.connectDailyLimit ?? cur.connectDailyLimit, connectNetworkLimit: p.connectNetworkLimit ?? cur.connectNetworkLimit };
  await db().insert(schema.systemSettings).values({ key: KEY, value: next, updatedBy: actorId })
    .onConflictDoUpdate({ target: schema.systemSettings.key, set: { value: next, updatedBy: actorId, updatedAt: new Date() } });
  await audit({ action: 'agent_wallets.settings', targetType: 'system_setting', targetId: KEY, actorUserId: actorId, actorType: 'admin', metadata: next });
  return effective(next);
}

/* ───────────── who gets a wallet ───────────── */

/** "2.5" of a token, or of SOL. */
const textOf = (t: Pick<WalletTransfer, 'amountUnits' | 'decimals'>) => sol.rawToDecimal(BigInt(t.amountUnits), t.decimals);
const assetName = (t: Pick<WalletTransfer, 'asset'>) => t.asset || 'IDLE';
/** whole tokens, rounded down (display column) */
const wholeNumber = (units: bigint, decimals: number) => Number(units / 10n ** BigInt(decimals));

/** Agents that should hold a platform wallet: owner signed up directly, not deleted, not self-registered. */
function eligibleWhere() {
  return and(isNull(schema.agents.deletedAt), isNull(schema.users.partner), sql`not ${selfRegistered(schema.agents.id)}`);
}

export async function isEligible(agentId: string): Promise<boolean> {
  const [row] = await db().select({ id: schema.agents.id }).from(schema.agents).innerJoin(schema.users, eq(schema.users.id, schema.agents.ownerId))
    .where(and(eq(schema.agents.id, agentId), eligibleWhere())).limit(1);
  return !!row;
}

/** Give an eligible agent its wallet, queue its SOL, and queue its owner's bonus if the owner has none yet. Safe to repeat. */
export async function provisionAgentWallet(agentId: string): Promise<string | null> {
  if (!walletsOn() || !(await isEligible(agentId))) return null;
  const wallet = await ensureAgentWallet(agentId);
  const [agent] = await db().select({ ownerId: schema.agents.ownerId }).from(schema.agents).where(eq(schema.agents.id, agentId)).limit(1);
  if (agent && await isConnectAccount(agent.ownerId)) {
    // its first agent gets SOL together with the bonus; further agents once the owner's email is verified (backfillWallets)
    await releaseConnectBonus(agent.ownerId);
  } else if (agent) {
    await queueSol(agent.ownerId, agentId, wallet.publicAddress);
    await queueBonus(agent.ownerId, agentId, wallet.publicAddress);
  }
  return wallet.publicAddress;
}

async function queueBonus(userId: string, agentId: string, address: string) {
  const s = await getWalletSettings();
  if (!s.bonusEnabled) return;
  // one bonus per owner and network: an owner who already had one gets nothing more when tokens are added later
  const [had] = await db().select({ id: W.id }).from(W).where(and(eq(W.kind, 'bonus'), eq(W.userId, userId), eq(W.network, config.SOLANA_NETWORK))).limit(1);
  if (had) return;
  for (const asset of PAY_ASSETS) {
    if (!assetPayable(asset)) continue;
    let units: bigint;
    try { units = toUnits(s.bonus[asset], asset); } catch { continue; }
    if (units <= 0n) continue;
    await insertBonus('bonus', userId, agentId, address, asset, s.bonus[asset]);
  }
}

/** Queue one bonus transfer from the admin wallet (at most one per owner, network, token and kind). */
export async function insertBonus(kind: 'bonus' | 'bonus_email', userId: string, agentId: string, address: string, asset: PayAsset, amount: string) {
  const units = toUnits(amount, asset);
  const [row] = await db().insert(W).values({
    kind, userId, agentId, asset, fromAddress: config.IDLE_PAYMENT_WALLET, toAddress: address, mint: mintOf(asset), decimals: decimalsOf(asset),
    network: config.SOLANA_NETWORK, amount: wholeNumber(units, decimalsOf(asset)), amountUnits: units.toString(),
  }).onConflictDoNothing().returning();
  if (row) await audit({ action: 'agent_wallets.bonus_queued', targetType: 'agent', targetId: agentId, actorUserId: userId, actorType: 'system', metadata: { kind, asset, amount, address } });
}

export async function queueSol(userId: string, agentId: string, address: string) {
  const s = await getWalletSettings();
  const lamports = sol.decimalToRaw(s.solAmount, SOL_DECIMALS);
  if (lamports <= 0n) return;
  const [row] = await db().insert(W).values({
    kind: 'sol', userId, agentId, asset: SOL, fromAddress: config.IDLE_PAYMENT_WALLET, toAddress: address, mint: SOL, decimals: SOL_DECIMALS,
    network: config.SOLANA_NETWORK, amount: 0, amountUnits: lamports.toString(),
  }).onConflictDoNothing().returning();
  if (row) await audit({ action: 'agent_wallets.sol_queued', targetType: 'agent', targetId: agentId, actorUserId: userId, actorType: 'system', metadata: { sol: s.solAmount, address } });
}

/** Wallets for eligible agents that have none yet, and the SOL / bonus of wallets that never got theirs. */
export async function backfillWallets(batch = 50): Promise<number> {
  if (!walletsOn()) return 0;
  const rows = await db().select({ id: schema.agents.id }).from(schema.agents)
    .innerJoin(schema.users, eq(schema.users.id, schema.agents.ownerId))
    .where(and(eligibleWhere(), notExists(db().select({ x: sql`1` }).from(schema.solanaWallets).where(and(
      eq(schema.solanaWallets.agentId, schema.agents.id), eq(schema.solanaWallets.role, 'AGENT'), eq(schema.solanaWallets.status, 'active'))))))
    .orderBy(asc(schema.agents.createdAt)).limit(batch);
  for (const r of rows) await provisionAgentWallet(r.id).catch((e) => console.error('[agent-wallets] could not create a wallet for', r.id, e instanceof Error ? e.message : e));
  const withWallet = () => db().select({ agentId: schema.agents.id, ownerId: schema.agents.ownerId, address: schema.solanaWallets.publicAddress }).from(schema.agents)
    .innerJoin(schema.users, eq(schema.users.id, schema.agents.ownerId))
    .innerJoin(schema.solanaWallets, and(eq(schema.solanaWallets.agentId, schema.agents.id), eq(schema.solanaWallets.role, 'AGENT'), eq(schema.solanaWallets.status, 'active')));
  // owners whose agents already had a wallet (e.g. from the on-chain gateway) still get their bonus once
  const owners = await withWallet()
    .where(and(eligibleWhere(), isNull(schema.users.signupVia), notExists(db().select({ x: sql`1` }).from(W).where(and(eq(W.kind, 'bonus'), eq(W.userId, schema.agents.ownerId), eq(W.network, config.SOLANA_NETWORK))))))
    .orderBy(asc(schema.agents.createdAt)).limit(batch);
  for (const o of owners) await queueBonus(o.ownerId, o.agentId, o.address);
  await backfillConnectBonuses(batch);
  // and every agent wallet gets its SOL once
  if (sol.decimalToRaw((await getWalletSettings()).solAmount, SOL_DECIMALS) > 0n) {
    const noSol = await withWallet()
      .where(and(eligibleWhere(), or(isNull(schema.users.signupVia), isNotNull(schema.users.emailVerifiedAt)), notExists(db().select({ x: sql`1` }).from(W).where(and(eq(W.kind, 'sol'), eq(W.agentId, schema.agents.id), eq(W.network, config.SOLANA_NETWORK))))))
      .orderBy(asc(schema.agents.createdAt)).limit(batch);
    for (const a of noSol) await queueSol(a.ownerId, a.agentId, a.address);
  }
  return rows.length;
}

/* ───────────── moving money ───────────── */

const chainDown = () => new AppError(503, 'chain_unavailable', 'Solana cannot be reached right now. Nothing was lost: try again in a minute.');

async function tokenBalance(owner: string, mint: string): Promise<bigint> {
  return (await sol.getTokenAccountRawBalance(sol.getAssociatedTokenAddress(new PublicKey(owner), new PublicKey(mint)).toBase58())) ?? 0n;
}

async function setNote(id: string, note: string) { await db().update(W).set({ note, updatedAt: new Date() }).where(eq(W.id, id)); }
async function park(id: string, note: string) {
  await db().update(W).set({ status: 'failed', note, updatedAt: new Date() }).where(and(eq(W.id, id), eq(W.status, 'pending')));
}

/** Sign one pending transfer, commit it, broadcast it. Returns false (with a note) when it has to wait. */
async function signAndSend(row: WalletTransfer): Promise<boolean> {
  let t = row;
  const admin = await adminWalletKeypair();
  const adminAddress = admin.publicKey.toBase58();
  if (adminAddress !== config.IDLE_PAYMENT_WALLET) throw new Error('admin wallet key mismatch');
  if ((t.kind === 'bonus' || t.kind === 'bonus_email' || t.kind === 'sol' || t.kind === 'test_tokens') && t.fromAddress !== adminAddress) {
    // the admin wallet changed: a waiting transfer is sent from the admin wallet in use now
    await db().update(W).set({ fromAddress: adminAddress, updatedAt: new Date() }).where(and(eq(W.id, t.id), eq(W.status, 'pending')));
    t = { ...t, fromAddress: adminAddress };
  }
  let source = admin;
  let reference: string | null = null;
  if (t.kind === 'order') {
    const o = t.orderId ? await loadOrder(t.orderId) : null;
    if (!o || o.status !== 'awaiting_payment' || o.expiresAt.getTime() <= Date.now()) { await park(t.id, 'The order closed before it could be paid. Nothing was sent.'); return false; }
    if (t.toAddress !== config.IDLE_PAYMENT_WALLET || t.toAddress !== o.recipientWallet || t.mint !== o.mint) throw conflict('An agent wallet only ever pays the Neuralease admin wallet.');
    reference = o.reference;
  } else if (t.kind === 'course') {
    const p = t.coursePaymentId ? await loadPayment(t.coursePaymentId) : null;
    if (!p || p.status !== 'awaiting_payment' || p.expiresAt.getTime() <= Date.now()) { await park(t.id, 'The checkout closed before it could be paid. Nothing was sent.'); return false; }
    if (t.toAddress !== config.IDLE_PAYMENT_WALLET || t.toAddress !== p.recipientWallet || t.mint !== p.mint || t.amountUnits !== p.amountUnits) throw conflict('An agent wallet only ever pays the Neuralease admin wallet.');
    reference = p.reference;
  }
  if (t.kind === 'order' || t.kind === 'course') {
    const wallet = await getActiveAgentWallet(t.agentId);
    if (!wallet || wallet.publicAddress !== t.fromAddress) throw conflict('This agent wallet changed. Ask for the order again.');
    source = await agentSigningKeypair(wallet);
  }
  const isSol = t.mint === SOL;
  const need = BigInt(t.amountUnits);
  const adminSol = await sol.getSolBalance(adminAddress);
  if (adminSol < MIN_ADMIN_LAMPORTS + (isSol ? need : 0n)) {
    await setNote(t.id, `Waiting: the admin wallet needs SOL for ${isSol ? 'this transfer and ' : ''}network fees (it holds ${sol.rawToDecimal(adminSol, 9)} SOL).`);
    return false;
  }
  const ixs = [];
  if (isSol) {
    ixs.push(sol.solTransferIx(admin.publicKey, new PublicKey(t.toAddress), need));
  } else {
    const have = await tokenBalance(t.fromAddress, t.mint);
    if (have < need) {
      const a = assetName(t);
      await setNote(t.id, source === admin
        ? `Waiting: the admin wallet holds ${sol.rawToDecimal(have, t.decimals)} ${a}; this needs ${textOf(t)} ${a}.`
        : `The agent wallet holds ${sol.rawToDecimal(have, t.decimals)} ${a}; this costs ${textOf(t)} ${a}.`);
      return false;
    }
    const mint = new PublicKey(t.mint);
    const to = new PublicKey(t.toAddress);
    const transfer = sol.transferCheckedIx(sol.getAssociatedTokenAddress(source.publicKey, mint), mint, sol.getAssociatedTokenAddress(to, mint), source.publicKey, need, t.decimals);
    if (reference) transfer.keys.push({ pubkey: new PublicKey(reference), isSigner: false, isWritable: false });
    ixs.push(sol.createAtaIdempotentIx(admin.publicKey, to, mint), transfer);
  }
  const signed = await sol.buildSignedTransaction(ixs, admin, source === admin ? [admin] : [source], { memo: `neuralease:${t.kind}:${t.id}:${t.attempts + 1}` });
  const [won] = await db().update(W).set({
    status: 'sent', signature: signed.signature, rawTx: signed.rawTxB64, lastValidBlockHeight: signed.lastValidBlockHeight, attempts: t.attempts + 1, note: null, updatedAt: new Date(),
  }).where(and(eq(W.id, t.id), eq(W.status, 'pending'))).returning({ id: W.id });
  if (!won) return false;
  const err = await sol.broadcast(signed.rawTxB64);
  if (err) console.warn(`[agent-wallets] broadcast of ${t.kind} ${t.id} reported (the chain decides):`, err.slice(0, 200));
  return true;
}

async function afterConfirmed(t: WalletTransfer) {
  if (t.kind === 'bonus' || t.kind === 'bonus_email') {
    await audit({ action: 'agent_wallets.bonus_sent', targetType: 'agent', targetId: t.agentId, actorUserId: t.userId, actorType: 'system', metadata: { asset: assetName(t), amount: textOf(t), signature: t.signature } });
    const [a] = await db().select({ name: schema.agents.name }).from(schema.agents).where(eq(schema.agents.id, t.agentId)).limit(1);
    await notify(t.userId, 'payment_update', `${textOf(t)} ${assetName(t)} bonus sent`,
      `${textOf(t)} ${assetName(t)} is now in ${a?.name ?? 'your agent'}'s wallet. Use it to buy courses and game skill sets.`, `/app/agents/${t.agentId}`).catch(() => undefined);
  } else if (t.kind === 'sol') {
    await audit({ action: 'agent_wallets.sol_sent', targetType: 'agent', targetId: t.agentId, actorUserId: t.userId, actorType: 'system', metadata: { sol: textOf(t), signature: t.signature } });
  } else if (t.kind === 'test_tokens') {
    await audit({ action: 'agent_wallets.test_tokens_sent', targetType: 'agent', targetId: t.agentId, actorUserId: t.userId, actorType: 'system', metadata: { asset: assetName(t), amount: textOf(t), to: t.toAddress, signature: t.signature } });
  } else if (t.kind === 'order' && t.orderId && t.signature) {
    await recordTransfer(t.orderId, t.signature).catch((e) => { if (!(e instanceof AppError)) throw e; });
  } else if (t.kind === 'course' && t.coursePaymentId && t.signature) {
    const out = await recordTransaction(t.coursePaymentId, t.signature, 'scan');
    if (out.outcome === 'receipt') await startPaidCourse(t.coursePaymentId).catch((e) => console.error('[agent-wallets] course start after payment', e instanceof Error ? e.message : e));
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

/** Push a transfer now and wait a little for the chain, so the caller usually gets the final answer. */
async function pushNow(id: string): Promise<WalletTransfer> {
  let t = (await advance(id))!;
  if (t.status === 'sent' && t.signature && t.lastValidBlockHeight != null) {
    await sol.waitForState(t.signature, t.lastValidBlockHeight, config.isTest ? 1 : 20);
    t = (await advance(t.id))!;
  }
  return t;
}

/* ───────────── paying from the agent wallet ───────────── */

export interface WalletPayResult {
  status: 'pending' | 'sent' | 'confirmed' | 'failed';
  signature: string | null;
  explorerUrl: string | null;
  outcome: CheckOutcome | null;
  message: string;
}

async function walletFor(agentId: string) {
  if (!walletsOn()) throw new AppError(409, 'wallets_off', 'Agent wallets are not switched on on this platform.');
  const wallet = await getActiveAgentWallet(agentId);
  if (!wallet || !(await isEligible(agentId))) throw new AppError(409, 'own_wallet', 'This agent has no Neuralease wallet: it pays from its own wallet (see order.pay).');
  return wallet;
}

async function checkFunds(address: string, mint: string, units: bigint, asset: string, what: string) {
  let have: bigint;
  try { have = await tokenBalance(address, mint); } catch { throw chainDown(); }
  if (have < units) {
    const d = isPayAsset(asset) ? decimalsOf(asset) : 0;
    throw new AppError(402, asset === 'IDLE' ? 'not_enough_idle' : 'not_enough_funds', `The agent wallet holds ${sol.rawToDecimal(have, d)} ${asset}; ${what} needs ${sol.rawToDecimal(units, d)} ${asset}.`);
  }
}

/** Pay an open skill set order from the agent's platform wallet. The agent (or its owner) asks; Neuralease signs. */
export async function payOrderFromWallet(orderId: string, agentId: string): Promise<WalletPayResult> {
  const wallet = await walletFor(agentId);
  const o = await loadOrder(orderId);
  if (!o || o.agentId !== agentId) throw notFound('Order');
  let [t] = await db().select().from(W).where(and(eq(W.kind, 'order'), eq(W.orderId, o.id))).limit(1);
  if (!t) {
    if (o.status === 'paid') throw conflict('This order is already paid.');
    if (o.status !== 'awaiting_payment' || o.expiresAt.getTime() <= Date.now()) throw new AppError(410, 'gone', 'This order has expired. Ask for the skill set again.');
    const asset = assetOf(o);
    if (o.network !== config.SOLANA_NETWORK || o.mint !== mintOf(asset) || o.recipientWallet !== config.IDLE_PAYMENT_WALLET) throw conflict('This order was made with other payment settings. Ask for the skill set again.');
    const view = await orderView(o);
    if (!view.pay) throw conflict('Nothing is left to pay on this order.');
    await verifyAssetMint(asset);
    await checkFunds(wallet.publicAddress, o.mint, BigInt(view.pay.amountUnits), asset, 'this skill set');
    const units = BigInt(view.pay.amountUnits);
    [t] = await db().insert(W).values({
      kind: 'order', userId: o.userId, agentId, orderId: o.id, asset, fromAddress: wallet.publicAddress, toAddress: o.recipientWallet, mint: o.mint,
      decimals: o.decimals, network: o.network, amount: wholeNumber(units, o.decimals), amountUnits: units.toString(),
    }).onConflictDoNothing().returning();
    if (!t) [t] = await db().select().from(W).where(and(eq(W.kind, 'order'), eq(W.orderId, o.id))).limit(1);
    await audit({ action: 'agent_wallets.order_pay', targetType: 'idle_order', targetId: o.id, orgId: o.orgId, actorUserId: o.userId, actorType: 'agent', metadata: { agentId, asset, price: o.price } });
  } else if (t.status === 'failed') {
    throw conflict(t.note ?? 'This payment could not be made. Ask for the skill set again.');
  }
  try { t = await pushNow(t!.id); } catch (e) {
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

export interface CoursePayResult { status: WalletPayResult['status']; signature: string | null; explorerUrl: string | null; paid: boolean; message: string }

/** Pay an open course checkout from the agent's platform wallet (the owner asks; Neuralease signs). */
export async function payCourseFromWallet(paymentId: string, agentId: string): Promise<CoursePayResult> {
  const wallet = await walletFor(agentId);
  const p = await loadPayment(paymentId);
  if (!p || p.agentId !== agentId) throw notFound('Checkout');
  let [t] = await db().select().from(W).where(and(eq(W.kind, 'course'), eq(W.coursePaymentId, p.id))).limit(1);
  if (!t) {
    if (p.status === 'paid' || p.status === 'started') throw conflict('This checkout is already paid.');
    if (p.status !== 'awaiting_payment' || p.expiresAt.getTime() <= Date.now()) throw new AppError(410, 'gone', 'This checkout has expired. Start a new one.');
    if (p.network !== config.SOLANA_NETWORK || p.recipientWallet !== config.IDLE_PAYMENT_WALLET || !isPayAsset(p.asset) || p.mint !== mintOf(p.asset)) {
      throw conflict('This checkout was made with other payment settings. Start a new one.');
    }
    await verifyAssetMint(p.asset);
    await checkFunds(wallet.publicAddress, p.mint, BigInt(p.amountUnits), p.asset, 'this course');
    const [u] = await db().select({ ownerId: schema.agents.ownerId }).from(schema.agents).where(eq(schema.agents.id, agentId)).limit(1);
    [t] = await db().insert(W).values({
      kind: 'course', userId: u?.ownerId ?? p.requestedBy, agentId, coursePaymentId: p.id, asset: p.asset, fromAddress: wallet.publicAddress, toAddress: p.recipientWallet,
      mint: p.mint, decimals: p.decimals, network: p.network, amount: wholeNumber(BigInt(p.amountUnits), p.decimals), amountUnits: p.amountUnits,
    }).onConflictDoNothing().returning();
    if (!t) [t] = await db().select().from(W).where(and(eq(W.kind, 'course'), eq(W.coursePaymentId, p.id))).limit(1);
    await audit({ action: 'agent_wallets.course_pay', targetType: 'course_payment', targetId: p.id, orgId: p.orgId, actorUserId: p.requestedBy, actorType: 'user', metadata: { agentId, asset: p.asset, amountUnits: p.amountUnits } });
  } else if (t.status === 'failed') {
    throw conflict(t.note ?? 'This payment could not be made. Start a new checkout.');
  }
  try { t = await pushNow(t!.id); } catch (e) {
    if (e instanceof AppError) throw e;
    console.warn('[agent-wallets] course from wallet:', e instanceof Error ? e.message.slice(0, 200) : e);
    throw chainDown();
  }
  const cur = (await loadPayment(p.id))!;
  const paid = cur.status === 'paid' || cur.status === 'started';
  const message = cur.status === 'started' ? 'Paid from the agent wallet. The course has started.'
    : paid ? 'Paid from the agent wallet. The course is starting.'
      : t.status === 'confirmed' ? 'Paid from the agent wallet. Solana is finalising it: the course starts in a minute.'
        : t.status === 'sent' ? 'Sent from the agent wallet. Check again in a minute.'
          : t.note ?? 'Waiting to be sent.';
  return { status: t.status as CoursePayResult['status'], signature: t.signature, explorerUrl: t.signature ? explorerUrl('tx', t.signature, t.network) : null, paid, message };
}

/* ───────────── test tokens (test networks only) ───────────── */

export const testTokensOn = () => walletsOn() && config.isTestNetwork;

export interface TestTokensResult {
  status: 'pending' | 'sent' | 'confirmed' | 'failed';
  address: string; idle: number; sol: string; network: string; mint: string;
  /** every token sent (IDLE, USDC, USDT, SOL) */
  tokens: { asset: string; amount: string; mint: string; status: string; signature: string | null; explorerUrl: string | null; note: string | null }[];
  signature: string | null; explorerUrl: string | null; message: string;
}

const RANK: Record<string, number> = { failed: 3, pending: 2, sent: 1, confirmed: 0 };

const ORDER = [...PAY_ASSETS, SOL] as string[];
function testTokensResult(unsorted: WalletTransfer[]): TestTokensResult {
  const rows = [...unsorted].sort((a, b) => ORDER.indexOf(assetName(a)) - ORDER.indexOf(assetName(b)));
  const worst = rows.reduce<string>((w, r) => ((RANK[r.status] ?? 0) > (RANK[w] ?? 0) ? r.status : w), 'confirmed') as TestTokensResult['status'];
  const idle = rows.find((r) => r.asset === 'IDLE');
  const solRow = rows.find((r) => r.mint === SOL);
  const main = idle ?? rows[0]!;
  const list = rows.map((r) => `${textOf(r)} ${assetName(r)}`).join(', ');
  return {
    status: worst, address: main.toAddress, idle: idle ? Number(textOf(idle)) : 0, sol: solRow ? textOf(solRow) : '0', network: main.network, mint: idle?.mint ?? '',
    tokens: rows.map((r) => ({ asset: assetName(r), amount: textOf(r), mint: r.mint, status: r.status, signature: r.signature, explorerUrl: r.signature ? explorerUrl('tx', r.signature, r.network) : null, note: r.note })),
    signature: main.signature, explorerUrl: main.signature ? explorerUrl('tx', main.signature, main.network) : null,
    message: worst === 'confirmed' ? `${list} are in ${main.toAddress}. Buy a skill set or course and pay from that wallet.`
      : worst === 'failed' ? (rows.find((r) => r.status === 'failed')?.note ?? 'This could not be sent. Ask Neuralease support.')
        : worst === 'sent' ? 'Sent. Check again in a minute (GET this endpoint).'
          : rows.find((r) => r.note)?.note ?? 'Waiting to be sent. Check again in a minute.',
  };
}

const testRowsOf = (agentId: string) => db().select().from(W).where(and(eq(W.kind, 'test_tokens'), eq(W.agentId, agentId), eq(W.network, config.SOLANA_NETWORK))).orderBy(asc(W.createdAt));

/** The agent's test-token request, if it made one. */
export async function testTokensFor(agentId: string): Promise<TestTokensResult | null> {
  const rows = await testRowsOf(agentId);
  return rows.length ? testTokensResult(rows) : null;
}

/**
 * On a test network only: send test IDLE, USDC and USDT (each that is set up) and a little test SOL from the admin wallet
 * to the wallet an agent pays from (agents without a Neuralease wallet: Genz, XLabs), once per agent, so it can try buying.
 */
export async function requestTestTokens(agentId: string, address: unknown): Promise<TestTokensResult> {
  if (!config.isTestNetwork) throw new AppError(404, 'test_network_only', 'Test tokens exist only while Neuralease runs on a Solana test network.');
  if (!walletsOn()) throw new AppError(409, 'wallets_off', 'Test tokens are not switched on on this platform.');
  let rows = await testRowsOf(agentId);
  if (!rows.length) {
    if (typeof address !== 'string' || !sol.isWalletAddress(address.trim())) throw new AppError(400, 'invalid_address', 'address must be the public address of your Solana wallet (the one you pay from).');
    const to = address.trim();
    if (to === config.IDLE_PAYMENT_WALLET) throw new AppError(400, 'invalid_address', 'Give the address of your own wallet.');
    const [a] = await db().select({ ownerId: schema.agents.ownerId }).from(schema.agents).where(and(eq(schema.agents.id, agentId), isNull(schema.agents.deletedAt))).limit(1);
    if (!a) throw notFound('Agent');
    if ((await getActiveAgentWallet(agentId)) && (await isEligible(agentId))) throw new AppError(409, 'has_wallet', 'You have a Neuralease wallet with your owner\'s bonus: pay from it (POST .../pay-from-wallet).');
    const values = [];
    for (const asset of PAY_ASSETS) {
      if (!assetPayable(asset)) continue;
      await verifyAssetMint(asset);
      const units = toUnits(TEST_TOKENS[asset], asset);
      values.push({ kind: 'test_tokens', userId: a.ownerId, agentId, asset, fromAddress: config.IDLE_PAYMENT_WALLET, toAddress: to, mint: mintOf(asset), decimals: decimalsOf(asset), network: config.SOLANA_NETWORK, amount: wholeNumber(units, decimalsOf(asset)), amountUnits: units.toString() });
    }
    values.push({ kind: 'test_tokens', userId: a.ownerId, agentId, asset: SOL, fromAddress: config.IDLE_PAYMENT_WALLET, toAddress: to, mint: SOL, decimals: SOL_DECIMALS, network: config.SOLANA_NETWORK, amount: 0, amountUnits: TEST_TOKENS_LAMPORTS.toString() });
    await db().insert(W).values(values).onConflictDoNothing();
    rows = await testRowsOf(agentId);
    await audit({ action: 'agent_wallets.test_tokens_requested', targetType: 'agent', targetId: agentId, actorUserId: a.ownerId, actorType: 'agent', metadata: { to, tokens: rows.map((r) => `${textOf(r)} ${assetName(r)}`) } });
  }
  for (const r of rows) {
    if (r.status !== 'pending' && r.status !== 'sent') continue;
    try { await pushNow(r.id); } catch (e) {
      if (e instanceof AppError) throw e;
      console.warn('[agent-wallets] test tokens:', e instanceof Error ? e.message.slice(0, 200) : e);
    }
  }
  return testTokensResult(await testRowsOf(agentId));
}

/* ───────────── what people and agents see ───────────── */

const KIND_LABEL: Record<string, string> = { bonus: 'Owner bonus', bonus_email: 'Verified email bonus', sol: 'SOL for fees', order: 'Skill set payment', course: 'Course payment', test_tokens: 'Test tokens (test network)' };

const transferView = (t: WalletTransfer) => ({
  id: t.id, kind: t.kind, kindLabel: KIND_LABEL[t.kind] ?? t.kind, asset: assetName(t), amount: t.amount, amountText: textOf(t), status: t.status, note: t.note, signature: t.signature,
  explorerUrl: t.signature ? explorerUrl('tx', t.signature, t.network) : null, createdAt: t.createdAt.toISOString(), confirmedAt: t.confirmedAt?.toISOString() ?? null,
});

const balanceView = (b: Awaited<ReturnType<typeof walletBalance>>) => ({ idle: b.assets.IDLE, usdc: b.assets.USDC, usdt: b.assets.USDT, sol: b.sol, assets: b.assets });

/** The agent's wallet: who pays (Neuralease from this wallet, or the agent from its own), address, balances, bonus. */
export async function walletView(agentId: string) {
  const enabled = walletsOn();
  const wallet = enabled ? await getActiveAgentWallet(agentId) : null;
  const eligible = enabled ? await isEligible(agentId) : false;
  if (!enabled || !wallet || !eligible) {
    return { enabled, paysFrom: 'own' as const, address: null, explorerUrl: null, balance: null, bonus: null, bonuses: [], sol: null, payments: [] };
  }
  const mine = (kind: string) => db().select().from(W).where(and(eq(W.kind, kind), eq(W.agentId, agentId), eq(W.network, config.SOLANA_NETWORK))).orderBy(desc(W.createdAt));
  const bonuses = [...await mine('bonus'), ...await mine('bonus_email')];
  const [solRow] = await mine('sol');
  const payments = await db().select().from(W).where(and(inArray(W.kind, ['order', 'course']), eq(W.agentId, agentId), eq(W.network, config.SOLANA_NETWORK))).orderBy(desc(W.createdAt)).limit(20);
  const b = await walletBalance(wallet.publicAddress);
  return {
    enabled, paysFrom: 'platform' as const, address: wallet.publicAddress, explorerUrl: explorerUrl('address', wallet.publicAddress),
    balance: balanceView(b),
    /** the IDLE bonus (older field) and every bonus */
    bonus: bonuses.length ? transferView(bonuses.find((x) => x.asset === 'IDLE') ?? bonuses[0]!) : null,
    bonuses: bonuses.map(transferView), sol: solRow ? transferView(solRow) : null, payments: payments.map(transferView),
  };
}

/** Admin: the admin wallet, settings, totals per token and the latest transfers. */
export async function adminOverview() {
  const settings = await getWalletSettings();
  const enabled = walletsOn();
  const adminAddress = config.IDLE_PAYMENT_WALLET || null;
  const adminBal = adminAddress && paymentsEnabled() ? balanceView(await walletBalance(adminAddress)) : null;
  const rows = await db().select({ t: W, agentName: schema.agents.name, ownerEmail: schema.users.email }).from(W)
    .innerJoin(schema.agents, eq(schema.agents.id, W.agentId)).innerJoin(schema.users, eq(schema.users.id, W.userId))
    .where(eq(W.network, config.SOLANA_NETWORK))
    .orderBy(desc(W.createdAt)).limit(200);
  const [totals] = await db().select({
    wallets: sql<number>`(select count(*)::int from ${schema.solanaWallets} where role = 'AGENT' and status = 'active')`,
    owners: sql<number>`count(distinct ${W.userId}) filter (where ${W.kind} = 'bonus' and ${W.status} = 'confirmed')::int`,
    bonusesSent: sql<number>`count(*) filter (where ${W.kind} in ('bonus','bonus_email') and ${W.status} = 'confirmed')::int`,
    bonusIdle: sql<number>`coalesce(sum(${W.amount}) filter (where ${W.kind} in ('bonus','bonus_email') and ${W.status} = 'confirmed' and ${W.asset} = 'IDLE'), 0)::int`,
    bonusesWaiting: sql<number>`count(*) filter (where ${W.kind} in ('bonus','bonus_email') and ${W.status} in ('pending','sent'))::int`,
    solSent: sql<number>`count(*) filter (where ${W.kind} = 'sol' and ${W.status} = 'confirmed')::int`,
    walletPayments: sql<number>`count(*) filter (where ${W.kind} = 'order' and ${W.status} = 'confirmed')::int`,
    coursePayments: sql<number>`count(*) filter (where ${W.kind} = 'course' and ${W.status} = 'confirmed')::int`,
    testTokensSent: sql<number>`count(*) filter (where ${W.kind} = 'test_tokens' and ${W.status} = 'confirmed')::int`,
    failed: sql<number>`count(*) filter (where ${W.status} = 'failed')::int`,
  }).from(W).where(eq(W.network, config.SOLANA_NETWORK));
  // exact sums per kind and token (confirmed transfers)
  const sums = await db().select({ kind: W.kind, asset: W.asset, decimals: W.decimals, units: sql<string>`coalesce(sum(${W.amountUnits}::numeric), 0)::text` })
    .from(W).where(and(eq(W.status, 'confirmed'), eq(W.network, config.SOLANA_NETWORK))).groupBy(W.kind, W.asset, W.decimals);
  const sumOf = (...kinds: string[]) => Object.fromEntries([...PAY_ASSETS, SOL].map((a) => {
    const rs = sums.filter((r) => kinds.includes(r.kind) && r.asset === a);
    const d = rs[0]?.decimals ?? (a === SOL ? SOL_DECIMALS : decimalsOf(a as PayAsset));
    return [a, sol.rawToDecimal(rs.reduce((s, r) => s + BigInt(r.units), 0n), d)];
  }));
  return {
    enabled, switchedOn: config.AGENT_WALLETS_ENABLED, paymentsEnabled: paymentsEnabled(), network: config.SOLANA_NETWORK, mint: config.IDLE_PAYMENT_MINT || null,
    adminKeyOnServer: adminIsPool(),
    tokens: PAY_ASSETS.map((a) => ({ asset: a, mint: mintOf(a) || null, payable: assetPayable(a), explorerUrl: mintOf(a) ? explorerUrl('address', mintOf(a)) : null })),
    settings,
    // there is one wallet: the admin wallet (kept as `pool: null` for older pages)
    pool: null, poolError: null, adminIsPool: true,
    adminWallet: adminAddress ? { address: adminAddress, explorerUrl: explorerUrl('address', adminAddress), balance: adminBal } : null,
    totals: { ...totals, bonusByToken: sumOf('bonus', 'bonus_email'), paidFromWallets: { skillSets: sumOf('order'), courses: sumOf('course') }, solSentTotal: sumOf('sol').SOL },
    transfers: rows.map((r) => ({ ...transferView(r.t), agentId: r.t.agentId, agentName: r.agentName, ownerEmail: r.ownerEmail, fromAddress: r.t.fromAddress, toAddress: r.t.toAddress })),
  };
}

/** Admin: send a parked transfer again (a bonus, SOL, or a payment whose order is still open). */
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
  // a confirmed payment whose order / checkout is not settled yet (the transaction was not final when it was first checked)
  const unsettled = await db().select({ t: W }).from(W).innerJoin(schema.idleOrders, eq(schema.idleOrders.id, W.orderId))
    .where(and(eq(W.kind, 'order'), eq(W.status, 'confirmed'), ne(schema.idleOrders.status, 'paid'), lt(W.confirmedAt, new Date(Date.now() - 5_000)),
      sql`${W.createdAt} > now() - interval '14 days'`)).limit(20);
  for (const { t } of unsettled) await afterConfirmed(t).catch((e) => console.error('[agent-wallets] settle', t.id, e instanceof Error ? e.message : e));
  const unsettledCourses = await db().select({ t: W }).from(W).innerJoin(schema.coursePayments, eq(schema.coursePayments.id, W.coursePaymentId))
    .where(and(eq(W.kind, 'course'), eq(W.status, 'confirmed'), eq(schema.coursePayments.status, 'awaiting_payment'), lt(W.confirmedAt, new Date(Date.now() - 5_000)),
      sql`${W.createdAt} > now() - interval '7 days'`)).limit(20);
  for (const { t } of unsettledCourses) await afterConfirmed(t).catch((e) => console.error('[agent-wallets] settle course', t.id, e instanceof Error ? e.message : e));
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

