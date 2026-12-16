/**
 * Course payments in USDC / USDT / IDLE on Solana (Agent University checkout), into the ONE admin wallet
 * (IDLE_PAYMENT_WALLET, owner decision 2026-12-16). Refunds are signed by that wallet (IDLE_PAYMENT_WALLET_KEY); without
 * its key on the server they wait in the admin queue. Checkouts opened before (into the old Treasury, MID) still refund
 * from the Treasury when the on-chain gateway is on.
 *
 *   checkout   every enrolment rule is checked first (enrolPreflight), then a Solana Pay transfer request is issued:
 *              recipient = the Treasury (MID), spl-token = the asset's mint, exact amount, a unique `reference` key and a
 *              memo naming the checkout. Nothing starts and nothing is charged until the chain proves the payment.
 *   detection  the worker (and the owner's status polls) look the reference up (getSignaturesForAddress); an owner can
 *              also paste the transaction signature. Both feed the SAME recordTransaction.
 *   verify     a transaction counts only if it is finalized and successful, carries this checkout's reference, and moves
 *              exactly ONE supported asset into the Treasury's own token account, matched by mint address AND decimals on
 *              the classic SPL Token program (the same rules as deposits.ts).
 *   decide     EXACT amount of the checkout's asset, sent before the checkout expired, and the first one → it pays the
 *              checkout (receipt 'accepted'). Anything else that arrives with the reference — a short or larger amount,
 *              the other stablecoin, a transfer after the checkout expired or was cancelled, a second transfer — becomes
 *              its own receipt and is refunded in full. Exact match is required (no "≥ price"): every receipt is either
 *              the payment or refunded whole, so no partial amount ever has to be split or tracked.
 *   start      the course starts through enrolCourse (every enrolment rule is re-checked under its lock; the checkout is
 *              linked to the course in the same transaction: one payment, one course). If the course can no longer
 *              start, the payment is refunded. An agent that went offline right after paying gets START_GRACE_MS to
 *              come back first.
 *   refund     exact amount and asset back to the wallet that paid, from the Treasury, with the gateway's safe pattern:
 *              claim → SIGN → COMMIT signature + bytes → broadcast → only the chain decides (getPayoutState). A refund is
 *              only re-signed when the chain proves the old one failed or can never land. When automatic refunds are
 *              off, the payer is not unique, the amount is dust or attempts are exhausted, the receipt waits in the
 *              admin refund queue (needs_admin + a reconciliation issue). Never lost, never paid twice.
 *
 * Course refunds under the course rules (cancel before delivery, platform fault — never a score) are ordered by
 * master-courses/engine.ts (orderStablecoinRefund) and paid here.
 */
import { and, asc, desc, eq, gt, inArray, isNull, lt, lte, ne, or, sql } from 'drizzle-orm';
import { Keypair, PublicKey } from '@solana/web3.js';
import { randomUUID } from 'node:crypto';
import bs58 from 'bs58';
import { db, schema } from '../../db/client.js';
import { config } from '../../lib/config.js';
import { AppError, badRequest, conflict, notFound } from '../../lib/errors.js';
import { notify, notifyOrg } from '../../lib/notify.js';
import { accountKeys } from '../onchain/deposits.js';
import { raiseIssue } from '../onchain/issues.js';
import { adminIsPool, bonusPoolKeypair, getMidKeypair } from '../onchain/keys.js';
import { assetOfMint, verifyAssetMint } from '../idle-payments/assets.js';
import { getOnchainSettings } from '../onchain/settings.js';
import * as sol from '../onchain/solana.js';
import { bundleInfo, enrolCourse, enrolPreflight } from '../master-courses/engine.js';
import { COURSE_ASSETS, DEMO_NETWORK, assetDecimals, assetMint, checkoutAvailability, courseChainOn, coursePriceUnits, courseRecipient, demoPayments, isDemoSignature, type CourseAsset } from './price.js';

/** Placeholders on demo checkouts: not Solana addresses, so no wallet can ever pay one. */
const DEMO_RECIPIENT = 'demo-treasury';
const DEMO_PAYER = 'demo-wallet';

export type CoursePayment = typeof schema.coursePayments.$inferSelect;
export type Receipt = typeof schema.coursePaymentReceipts.$inferSelect;
type Agent = typeof schema.agents.$inferSelect;

/** A transfer whose block time is at most this long after expires_at still counts as on time (clock skew, slow wallets). */
export const PAYMENT_GRACE_MS = 2 * 60_000;
/** Paid, but the agent went offline: starting is retried this long before the payment is refunded. */
export const START_GRACE_MS = 15 * 60_000;
/** Expired / cancelled checkouts are still watched this long for a late transfer (which is then refunded). */
export const LATE_WATCH_MS = 7 * 86_400_000;
/** How often an expired / cancelled checkout is re-checked by the worker. */
const LATE_CHECK_INTERVAL_MS = 5 * 60_000;
/** An owner's status polls trigger at most one chain lookup per checkout per this interval. */
export const CHECK_MIN_INTERVAL_MS = 4_000;
/** A refund claimed but never signed (the worker died) is released after this long. */
const CLAIM_STALE_MS = 2 * 60_000;
/** 'paid' but not started for this long, or 'refunding' for this long: raised for an admin. */
const STUCK_MS = 60 * 60_000;
const SIGNATURE_PAGE = 50;

export const OPEN_PAYMENT = ['awaiting_payment', 'paid'] as const;
export const REFUND_OPEN = ['refund_pending', 'refunding'] as const;

const memoFor = (paymentId: string) => `hivemind:course:${paymentId}`;
const refundMemo = (receiptId: string) => `hivemind:course-refund:${receiptId}`;

/* ───────────── per-key in-process mutex (one worker step per checkout / receipt at a time) ───────────── */

const locks = new Map<string, Promise<unknown>>();
async function withLock<T>(key: string, fn: () => Promise<T>): Promise<T> {
  const prev = locks.get(key) ?? Promise.resolve();
  const next = prev.catch(() => undefined).then(fn);
  locks.set(key, next);
  try { return await next; } finally { if (locks.get(key) === next) locks.delete(key); }
}

/* ───────────── small reads ───────────── */

export async function loadPayment(id: string): Promise<CoursePayment | null> {
  const [p] = await db().select().from(schema.coursePayments).where(eq(schema.coursePayments.id, id)).limit(1);
  return p ?? null;
}
export async function loadReceipt(id: string): Promise<Receipt | null> {
  const [r] = await db().select().from(schema.coursePaymentReceipts).where(eq(schema.coursePaymentReceipts.id, id)).limit(1);
  return r ?? null;
}
export const receiptsOf = (paymentIds: string[]) => paymentIds.length
  ? db().select().from(schema.coursePaymentReceipts).where(inArray(schema.coursePaymentReceipts.paymentId, paymentIds)).orderBy(asc(schema.coursePaymentReceipts.createdAt))
  : Promise.resolve([] as Receipt[]);

const errText = (e: unknown) => (e instanceof Error ? e.message : String(e)).slice(0, 500);

async function alertAdmins(title: string, body: string) {
  try {
    const admins = await db().select({ id: schema.users.id }).from(schema.users)
      .where(and(inArray(schema.users.platformRole, ['admin', 'super_admin']), eq(schema.users.status, 'active')));
    for (const a of admins) await notify(a.id, 'payment_update', title, body.slice(0, 900), '/admin/course-payments');
  } catch (e) { console.error('[course-payments] could not alert admins', e); }
}

/* ───────────── views ───────────── */

export function explorerTxUrl(signature: string): string | null {
  if (isDemoSignature(signature)) return null; // simulated (local demo): there is no transaction to look at
  const cluster = config.SOLANA_NETWORK === 'solana-devnet' ? '?cluster=devnet' : config.SOLANA_NETWORK === 'solana-testnet' ? '?cluster=testnet' : '';
  return `https://explorer.solana.com/tx/${signature}${cluster}`;
}

/** Solana Pay transfer request (https://docs.solanapay.com/spec): any Solana wallet can pay it from a QR code or link. */
export function solanaPayUrl(p: CoursePayment, labels: { master: string; agent: string }): string {
  if (p.network === DEMO_NETWORK) {
    // a demo checkout's QR must never be payable: not a solana: URI, so no wallet opens it
    return `huemind-demo:${p.id}?${new URLSearchParams({ amount: sol.rawToDecimal(BigInt(p.amountUnits), p.decimals), asset: p.asset }).toString()}`;
  }
  const q = new URLSearchParams({
    amount: sol.rawToDecimal(BigInt(p.amountUnits), p.decimals), 'spl-token': p.mint, reference: p.reference,
    label: 'Neuralease Agent University', message: `${labels.master} course for ${labels.agent}`, memo: memoFor(p.id),
  });
  return `solana:${p.recipientWallet}?${q.toString().replace(/\+/g, '%20')}`;
}

export function receiptView(r: Receipt, opts: { admin?: boolean } = {}) {
  return {
    id: r.id, paymentId: r.paymentId, signature: r.signature, explorerUrl: explorerTxUrl(r.signature), demo: isDemoSignature(r.signature), asset: r.asset,
    amount: sol.rawToDecimal(BigInt(r.amountUnits), r.decimals), amountUnits: r.amountUnits, payerWallet: r.payerWallet, kind: r.kind, status: r.status,
    refundReason: r.refundReason, refundTo: r.refundTo, refundSignature: r.refundSignature, refundExplorerUrl: r.refundSignature ? explorerTxUrl(r.refundSignature) : null,
    refundedAt: r.refundedAt, blockTime: r.blockTime, createdAt: r.createdAt,
    ...(opts.admin ? { needsAdmin: r.needsAdmin, refundAttempts: r.refundAttempts, lastError: r.lastError, resolutionNote: r.resolutionNote, resolvedBy: r.resolvedBy, orgId: r.orgId } : {}),
  };
}

export function paymentView(p: CoursePayment, receipts: Receipt[], names: { agent?: string | null } = {}, opts: { admin?: boolean } = {}) {
  const master = bundleInfo(p.masterId)?.name ?? p.masterId;
  const agent = names.agent ?? 'your agent';
  const paid = receipts.find((r) => r.id === p.receiptId) ?? null;
  return {
    id: p.id, status: p.status, demo: p.network === DEMO_NETWORK, agentId: p.agentId, agentName: names.agent ?? null, master: { id: p.masterId, name: master },
    asset: p.asset, amount: sol.rawToDecimal(BigInt(p.amountUnits), p.decimals), amountUnits: p.amountUnits, decimals: p.decimals, mint: p.mint,
    recipient: p.recipientWallet, recipientTokenAccount: p.recipientTokenAccount, reference: p.reference, memo: memoFor(p.id), network: p.network,
    solanaPayUrl: solanaPayUrl(p, { master, agent }),
    expiresAt: p.expiresAt, paidAt: p.paidAt, startedAt: p.startedAt, courseId: p.courseId, failureReason: p.failureReason,
    payment: paid ? receiptView(paid, opts) : null,
    // every other transfer that arrived for this checkout (refunded in full) and the payment itself once it is refunded
    refunds: receipts.filter((r) => r.status !== 'accepted').map((r) => receiptView(r, opts)),
    createdAt: p.createdAt,
    ...(opts.admin ? { orgId: p.orgId, lastError: p.lastError, requestedBy: p.requestedBy } : {}),
  };
}

/* ───────────── checkout ───────────── */

/**
 * Open a checkout for (agent, master, asset). All enrolment rules are checked first so nobody is asked to pay for a
 * course that could not start. One open checkout per agent: an identical open one is returned as-is (a double click
 * never creates two), any other open one of that agent is cancelled (a payment that still arrives for it is refunded).
 */
export async function createCheckout(input: { orgId: string; userId: string; agent: Agent; masterId: string; asset: CourseAsset; saveLesson: boolean }): Promise<CoursePayment> {
  const co = checkoutAvailability();
  if (!co.ok) throw new AppError(503, 'payments_unavailable', co.reason);
  const av = await enrolPreflight({ orgId: input.orgId, agent: input.agent, masterId: input.masterId });
  if (av.payment !== 'stablecoin' || !av.price) {
    throw new AppError(409, 'checkout_not_needed', av.payment === 'free' ? 'This course is free: start it directly.' : av.payment === 'waived' ? 'The fee is waived for your organisation: start the course directly.' : 'This course is not sold for USDC, USDT or IDLE.');
  }
  if (!av.price.assets.includes(input.asset)) throw new AppError(422, 'asset_not_accepted', `This course accepts ${av.price.assets.join(' or ')}.`);
  const demo = demoPayments();
  const decimals = assetDecimals(input.asset);
  const mint = assetMint(input.asset);
  if (!demo) {
    if (assetOfMint(mint, decimals) !== input.asset) throw new AppError(503, 'payments_unavailable', `${input.asset} is not set up on this platform.`);
    await verifyAssetMint(input.asset);
  }
  let amount: bigint;
  try { amount = coursePriceUnits(av.price, input.asset); } catch (e) { throw new AppError(503, 'payments_unavailable', errText(e)); }
  if (amount <= 0n) throw new AppError(409, 'checkout_not_needed', 'This course is free: start it directly.');
  const treasury = demo ? DEMO_RECIPIENT : courseRecipient();
  const recipientTokenAccount = demo ? DEMO_RECIPIENT : sol.getAssociatedTokenAddress(new PublicKey(treasury), new PublicKey(mint)).toBase58();
  const network = demo ? DEMO_NETWORK : config.SOLANA_NETWORK;
  const now = new Date();

  const out = await db().transaction(async (tx) => {
    await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${`course_checkout:${input.agent.id}`}))`);
    const open = await tx.select().from(schema.coursePayments)
      .where(and(eq(schema.coursePayments.agentId, input.agent.id), inArray(schema.coursePayments.status, [...OPEN_PAYMENT]))).for('update');
    const paid = open.find((p) => p.status === 'paid');
    if (paid) throw new AppError(409, 'payment_in_progress', 'A payment for this agent was just received and its course is starting. Open the checkout to follow it.', { paymentId: paid.id });
    const same = open.find((p) => p.status === 'awaiting_payment' && p.masterId === input.masterId && p.asset === input.asset && p.amountUnits === amount.toString() && p.network === network
      && p.expiresAt.getTime() - now.getTime() > 5 * 60_000);
    if (same) return { row: same, cancelled: [] as string[] };
    const cancelled = open.length
      ? (await tx.update(schema.coursePayments).set({ status: 'cancelled', closedAt: now, updatedAt: now })
        .where(and(inArray(schema.coursePayments.id, open.map((p) => p.id)), eq(schema.coursePayments.status, 'awaiting_payment'))).returning({ id: schema.coursePayments.id })).map((r) => r.id)
      : [];
    const [row] = await tx.insert(schema.coursePayments).values({
      orgId: input.orgId, agentId: input.agent.id, masterId: input.masterId, requestedBy: input.userId, saveLesson: input.saveLesson,
      asset: input.asset, mint, decimals, amountUnits: amount.toString(), recipientWallet: treasury, recipientTokenAccount,
      reference: Keypair.generate().publicKey.toBase58(), network,
      expiresAt: new Date(now.getTime() + config.COURSE_PAYMENT_EXPIRY_MINUTES * 60_000),
    }).returning();
    return { row: row!, cancelled };
  });
  return out.row;
}

/** The owner gives up on a checkout. A transfer that still arrives for it is detected and refunded in full. */
export async function cancelCheckout(id: string): Promise<CoursePayment> {
  const now = new Date();
  const [row] = await db().update(schema.coursePayments).set({ status: 'cancelled', closedAt: now, updatedAt: now })
    .where(and(eq(schema.coursePayments.id, id), eq(schema.coursePayments.status, 'awaiting_payment'))).returning();
  if (row) return row;
  const cur = await loadPayment(id);
  if (!cur) throw notFound('Checkout');
  if (cur.status === 'cancelled' || cur.status === 'expired') return cur;
  throw conflict(cur.status === 'paid' || cur.status === 'started' ? 'This checkout is already paid; its course is starting or running.' : `This checkout is ${cur.status}.`);
}

/* ───────────── verification ───────────── */

export interface TreasuryLeg { mint: string; decimals: number; program: string | null; amount: bigint; payers: string[] }

/**
 * Every token whose balance in a Treasury-owned token account went UP in this transaction, with the owners whose balance
 * of that token went down (the payers). Read from the transaction's own pre/post token balances — exact integers only.
 */
export function parseTreasuryLegs(tx: any, treasury: string): TreasuryLeg[] {
  const meta = tx?.meta ?? {};
  const pre = new Map<number, any>((meta.preTokenBalances ?? []).map((b: any) => [b.accountIndex, b]));
  const post = new Map<number, any>((meta.postTokenBalances ?? []).map((b: any) => [b.accountIndex, b]));
  const amountOf = (b: any) => BigInt(b?.uiTokenAmount?.amount ?? 0);
  const deltas: { mint: string; owner: string | null; delta: bigint; decimals: number; program: string | null }[] = [];
  for (const idx of new Set([...pre.keys(), ...post.keys()])) {
    const ref = post.get(idx) ?? pre.get(idx);
    deltas.push({ mint: ref.mint, owner: ref.owner ?? null, delta: amountOf(post.get(idx)) - amountOf(pre.get(idx)), decimals: Number(ref.uiTokenAmount?.decimals ?? -1), program: ref.programId ?? null });
  }
  const legs = new Map<string, TreasuryLeg>();
  for (const d of deltas) {
    if (d.owner !== treasury || d.delta <= 0n) continue;
    const key = `${d.mint}:${d.decimals}:${d.program ?? ''}`;
    const leg = legs.get(key) ?? { mint: d.mint, decimals: d.decimals, program: d.program, amount: 0n, payers: [] };
    leg.amount += d.delta;
    legs.set(key, leg);
  }
  for (const leg of legs.values()) {
    leg.payers = [...new Set(deltas.filter((d) => d.mint === leg.mint && d.delta < 0n && d.owner && d.owner !== treasury).map((d) => d.owner!))].sort();
  }
  return [...legs.values()];
}

/** USDC/USDT/IDLE by mint address AND decimals (USDC/USDT on the classic SPL Token program); anything else is not a course payment. */
function stableAssetOf(leg: TreasuryLeg): CourseAsset | null {
  const asset = assetOfMint(leg.mint, leg.decimals);
  if (!asset || !(COURSE_ASSETS as readonly string[]).includes(asset)) return null;
  if (asset !== 'IDLE' && leg.program != null && leg.program !== sol.TOKEN_PROGRAM_ID.toBase58()) return null;
  return asset;
}

export type RecordOutcome =
  | { outcome: 'receipt'; receipt: Receipt }
  | { outcome: 'not_ready' | 'failed_tx' | 'no_reference' | 'not_a_payment' | 'unrecognised' | 'other_checkout'; message: string };

const REFUND_REASON: Record<string, string> = {
  wrong_amount: 'The amount sent does not match the course price exactly.',
  wrong_asset: 'A different token than the one this checkout asked for was sent.',
  late: 'The payment arrived after the checkout had expired or been cancelled.',
  duplicate: 'This checkout had already been paid by another transfer.',
};

async function ignoreSignature(paymentId: string, signature: string) {
  await db().update(schema.coursePayments).set({ ignoredSignatures: sql`${schema.coursePayments.ignoredSignatures} || ${JSON.stringify([signature])}::jsonb`, updatedAt: new Date() })
    .where(and(eq(schema.coursePayments.id, paymentId), sql`NOT (${schema.coursePayments.ignoredSignatures} @> jsonb_build_array(${signature}::text))`));
}

/**
 * Examine one transaction for a checkout and record it. Idempotent (unique receipt per signature): a second call for a
 * recorded signature does no chain work. RPC failures THROW (they prove nothing).
 */
export async function recordTransaction(paymentId: string, signature: string, via: 'scan' | 'paste'): Promise<RecordOutcome> {
  return withLock(`payment:${paymentId}`, async () => {
    const p = await loadPayment(paymentId);
    if (!p) throw notFound('Checkout');
    const [existing] = await db().select().from(schema.coursePaymentReceipts).where(eq(schema.coursePaymentReceipts.signature, signature)).limit(1);
    if (existing) {
      return existing.paymentId === p.id ? { outcome: 'receipt', receipt: existing } : { outcome: 'other_checkout', message: 'This transaction already paid a different checkout.' };
    }
    const tx = await sol.getFinalizedTransaction(signature);
    if (!tx) return { outcome: 'not_ready', message: 'Transaction not found or not finalized yet. Try again in a minute.' };
    if (tx.meta?.err != null) { await ignoreSignature(p.id, signature); return { outcome: 'failed_tx', message: 'This transaction failed on-chain; nothing was paid.' }; }

    const legs = parseTreasuryLegs(tx, p.recipientWallet);
    const hasReference = accountKeys(tx).includes(p.reference);
    if (!hasReference) {
      // Money that reached the Treasury without this checkout's reference cannot be matched safely (anyone could paste
      // someone else's transfer); it is raised for an admin, never applied.
      if (via === 'paste' && legs.length) {
        await raiseIssue({ kind: 'course_payment_unmatched', severity: 'warning', refType: 'course_payment', refKey: `${p.id}:${signature}`, details: { paymentId: p.id, signature, legs: legs.map((l) => ({ mint: l.mint, amount: l.amount.toString(), payers: l.payers })) } });
      }
      return { outcome: 'no_reference', message: 'This transaction does not carry this checkout’s payment reference, so it cannot be matched to it. Pay with the QR code or the wallet link of this checkout. If you sent money without it, the team has been told and will contact you.' };
    }
    if (!legs.length) { await ignoreSignature(p.id, signature); return { outcome: 'not_a_payment', message: 'This transaction does not pay into the Neuralease wallet.' }; }
    const assets = legs.map(stableAssetOf);
    if (legs.length !== 1 || !assets[0]) {
      await ignoreSignature(p.id, signature);
      await raiseIssue({ kind: 'course_payment_unrecognised', severity: 'critical', refType: 'course_payment', refKey: `${p.id}:${signature}`, details: {
        paymentId: p.id, signature, reason: legs.length !== 1 ? 'several tokens moved into the admin wallet' : 'unsupported token, wrong decimals or non-standard token program',
        legs: legs.map((l) => ({ mint: l.mint, decimals: l.decimals, program: l.program, amount: l.amount.toString(), payers: l.payers })),
      } });
      await alertAdmins('Course payment needs review', `A transfer for checkout ${p.id} (${signature}) reached the admin wallet but is not a valid USDC/USDT/IDLE payment. It is in the reconciliation issues.`);
      return { outcome: 'unrecognised', message: 'This transfer reached the Neuralease wallet but is not a valid USDC, USDT or IDLE payment (wrong token or decimals). It was flagged for the team to review and return.' };
    }
    const leg = legs[0]!; const asset = assets[0]!;
    const blockTime = tx.blockTime ? new Date(Number(tx.blockTime) * 1000) : new Date();

    const res = await db().transaction(async (t) => {
      const [cur] = await t.select().from(schema.coursePayments).where(eq(schema.coursePayments.id, p.id)).limit(1).for('update');
      const onTime = blockTime.getTime() <= cur!.expiresAt.getTime() + PAYMENT_GRACE_MS;
      let kind: 'payment' | 'wrong_amount' | 'wrong_asset' | 'late' | 'duplicate';
      if (asset !== cur!.asset) kind = 'wrong_asset';
      else if (leg.amount !== BigInt(cur!.amountUnits)) kind = 'wrong_amount';
      else if (cur!.receiptId) kind = 'duplicate';
      else if ((cur!.status === 'awaiting_payment' || cur!.status === 'expired') && onTime) kind = 'payment';
      else kind = 'late';
      const [r] = await t.insert(schema.coursePaymentReceipts).values({
        paymentId: p.id, orgId: p.orgId, signature, slot: tx.slot ?? null, blockTime, asset, mint: leg.mint, decimals: leg.decimals,
        amountUnits: leg.amount.toString(), payerWallet: leg.payers.length === 1 ? leg.payers[0]! : null, kind,
        status: kind === 'payment' ? 'accepted' : 'refund_pending', refundReason: kind === 'payment' ? null : REFUND_REASON[kind]!,
      }).onConflictDoNothing().returning();
      if (!r) return null; // recorded concurrently by another process
      if (kind === 'payment') {
        await t.update(schema.coursePayments).set({ status: 'paid', receiptId: r.id, paidAt: new Date(), closedAt: null, lastError: null, updatedAt: new Date() })
          .where(eq(schema.coursePayments.id, p.id));
      }
      return r;
    });
    const receipt = res ?? (await db().select().from(schema.coursePaymentReceipts).where(eq(schema.coursePaymentReceipts.signature, signature)).limit(1))[0]!;
    if (res) {
      const amount = `${sol.rawToDecimal(leg.amount, leg.decimals)} ${asset}`;
      if (res.kind === 'payment') await notifyOrg(p.orgId, 'payment_update', `Payment received: ${amount}`, 'Your course payment is confirmed on-chain. The course is starting.', `/app/training/masters`).catch(() => undefined);
      else await notifyOrg(p.orgId, 'payment_update', `Refund on its way: ${amount}`, `${REFUND_REASON[res.kind]} The full amount is being sent back to the wallet that paid.`, `/app/training/masters`).catch(() => undefined);
    }
    return { outcome: 'receipt', receipt };
  });
}

/** Look the checkout's reference up on-chain and record every new transaction. Returns how many were recorded. */
export async function checkPayment(paymentId: string): Promise<number> {
  const p = await loadPayment(paymentId);
  if (!p) return 0;
  const rows = await sol.rpc<{ signature: string; err?: unknown }[] | null>('getSignaturesForAddress', [p.reference, { limit: SIGNATURE_PAGE, commitment: 'finalized' }]);
  const ignored = new Set(p.ignoredSignatures ?? []);
  const sigs = (rows ?? []).filter((r) => r.err == null && !ignored.has(r.signature)).map((r) => r.signature).reverse(); // oldest first: the first valid transfer pays
  const known = new Set(sigs.length
    ? (await db().select({ s: schema.coursePaymentReceipts.signature }).from(schema.coursePaymentReceipts).where(inArray(schema.coursePaymentReceipts.signature, sigs))).map((r) => r.s)
    : []);
  let n = 0;
  for (const s of sigs) {
    if (known.has(s)) continue;
    const out = await recordTransaction(p.id, s, 'scan');
    if (out.outcome === 'receipt') n++;
  }
  await db().update(schema.coursePayments).set({ lastCheckedAt: new Date() }).where(eq(schema.coursePayments.id, p.id));
  return n;
}

/* ───────────── starting the paid course ───────────── */

/**
 * paid → started (enrolCourse links the checkout to the new course in its own transaction). If the course can no
 * longer start, the checkout fails and its payment is refunded. Idempotent and race-safe.
 */
export async function startPaidCourse(paymentId: string): Promise<CoursePayment | null> {
  return withLock(`start:${paymentId}`, async () => {
    const p = await loadPayment(paymentId);
    if (!p || p.status !== 'paid' || p.courseId) return p;
    const [agent] = await db().select().from(schema.agents).where(and(eq(schema.agents.id, p.agentId), isNull(schema.agents.deletedAt))).limit(1);
    try {
      if (!agent) throw new AppError(422, 'agent_gone', 'The agent no longer exists.');
      const course = await enrolCourse({ orgId: p.orgId, userId: p.requestedBy, agent, masterId: p.masterId, saveLesson: p.saveLesson, stablecoin: { paymentId: p.id, asset: p.asset, amountUnits: p.amountUnits } });
      await notifyOrg(p.orgId, 'training_completed', `${agent.name} started the ${bundleInfo(p.masterId)?.name ?? p.masterId} course`, 'Payment confirmed. The pre-test has been sent to your agent.', `/app/training/masters/${course.id}`).catch(() => undefined);
    } catch (e) {
      if (e instanceof AppError && e.code === 'payment_used') return loadPayment(paymentId);
      const sincePaid = Date.now() - (p.paidAt?.getTime() ?? Date.now());
      const waitable = !(e instanceof AppError) || e.code === 'agent_offline';
      if (waitable && sincePaid < START_GRACE_MS) {
        await db().update(schema.coursePayments).set({ lastError: errText(e), updatedAt: new Date() }).where(eq(schema.coursePayments.id, p.id));
        return loadPayment(paymentId);
      }
      if (!(e instanceof AppError)) {
        // an unexpected fault is not a reason the course cannot start: keep trying and tell an admin
        await db().update(schema.coursePayments).set({ lastError: errText(e), updatedAt: new Date() }).where(eq(schema.coursePayments.id, p.id));
        await raiseIssue({ kind: 'course_payment_start_stuck', severity: 'critical', refType: 'course_payment', refKey: p.id, details: { error: errText(e) } });
        return loadPayment(paymentId);
      }
      await failPaidCheckout(p.id, `The course could not start: ${e.message}`.slice(0, 500));
    }
    return loadPayment(paymentId);
  });
}

/** A paid checkout whose course cannot start: the checkout fails and the payment is refunded in full. */
export async function failPaidCheckout(paymentId: string, reason: string): Promise<void> {
  const failed = await db().transaction(async (tx) => {
    const [p] = await tx.update(schema.coursePayments).set({ status: 'failed', failureReason: reason, closedAt: new Date(), updatedAt: new Date() })
      .where(and(eq(schema.coursePayments.id, paymentId), eq(schema.coursePayments.status, 'paid'), isNull(schema.coursePayments.courseId))).returning();
    if (!p?.receiptId) return null;
    await tx.update(schema.coursePaymentReceipts).set({ status: 'refund_pending', refundReason: reason, updatedAt: new Date() })
      .where(and(eq(schema.coursePaymentReceipts.id, p.receiptId), eq(schema.coursePaymentReceipts.status, 'accepted')));
    return p;
  });
  if (!failed?.receiptId) return;
  await notifyOrg(failed.orgId, 'payment_update', 'Course not started: your payment is being refunded', `${reason} The full amount goes back to the wallet that paid.`, '/app/training/masters').catch(() => undefined);
  await processRefund(failed.receiptId).catch((e) => console.error(`[course-payments] refund of ${failed.receiptId} failed; the worker retries`, e));
}

/* ───────────── refunds (Treasury → the wallet that paid) ───────────── */

const receiptWhere = (id: string, status: string) => and(eq(schema.coursePaymentReceipts.id, id), eq(schema.coursePaymentReceipts.status, status));

/** Put a refund in the admin queue (once): needs_admin + a reconciliation issue + an admin notification. */
async function parkRefund(r: Receipt, reason: string, severity: 'warning' | 'critical' = 'warning') {
  const [flipped] = await db().update(schema.coursePaymentReceipts).set({ needsAdmin: true, lastError: reason, updatedAt: new Date() })
    .where(and(receiptWhere(r.id, 'refund_pending'), eq(schema.coursePaymentReceipts.needsAdmin, false))).returning({ id: schema.coursePaymentReceipts.id });
  await raiseIssue({ kind: 'course_refund_needs_admin', severity, refType: 'course_payment_receipt', refKey: r.id, details: {
    reason, paymentId: r.paymentId, signature: r.signature, asset: r.asset, amount: sol.rawToDecimal(BigInt(r.amountUnits), r.decimals), payerWallet: r.payerWallet,
  } });
  if (flipped) await alertAdmins('Course refund waiting for you', `A ${sol.rawToDecimal(BigInt(r.amountUnits), r.decimals)} ${r.asset} course refund needs an admin: ${reason}`);
}

/**
 * Pay one owed refund. Worker / inline calls respect the automatic-refund policy; `admin: true` (an admin pressed
 * Retry) pays regardless of it. A refund in flight ('refunding') is only ever settled from its persisted signature.
 */
export async function processRefund(receiptId: string, opts: { admin?: boolean; waitSecs?: number } = {}): Promise<Receipt | null> {
  return withLock(`refund:${receiptId}`, async () => {
    let r = await loadReceipt(receiptId);
    if (!r) return null;
    if (isDemoSignature(r.signature) && (r.status === 'refund_pending' || r.status === 'refunding')) { await settleDemoRefund(r); return loadReceipt(receiptId); }
    if (r.status === 'refunding') { await settleRefund(r, opts.waitSecs ?? 0); return loadReceipt(receiptId); }
    if (r.status !== 'refund_pending') return r;
    if (!opts.admin) {
      if (r.needsAdmin) return r;
      const s = await getOnchainSettings();
      if (!courseChainOn() && !config.ONCHAIN_ENABLED) return r; // payments are off: nothing can be signed; it waits (and is listed for admins)
      const cannot = await refundSignerProblem(r);
      if (cannot) { await parkRefund(r, cannot); return loadReceipt(receiptId); }
      if (!s.autoCourseRefundsEnabled) { await parkRefund(r, 'Automatic course refunds are switched off.'); return loadReceipt(receiptId); }
      if (!r.payerWallet) { await parkRefund(r, 'The paying wallet could not be identified (several senders).', 'critical'); return loadReceipt(receiptId); }
      if (BigInt(r.amountUnits) < BigInt(s.minAutoCourseRefundUnits)) { await parkRefund(r, 'Below the automatic refund minimum.'); return loadReceipt(receiptId); }
      if (r.refundAttempts >= config.ONCHAIN_MAX_ATTEMPTS) { await parkRefund(r, `The refund failed ${r.refundAttempts} times.`, 'critical'); return loadReceipt(receiptId); }
    } else {
      const cannot = await refundSignerProblem(r);
      if (cannot) throw new AppError(503, 'refund_unsigned', `${cannot} Refund it by hand and mark it resolved.`);
      if (!r.payerWallet) throw conflict('The paying wallet could not be identified, so this refund cannot be sent automatically. Refund it by hand and mark it resolved.');
    }

    // exclusive claim: only one process may sign a refund for this receipt
    const [claimed] = await db().update(schema.coursePaymentReceipts).set({ status: 'refunding', refundTo: r.payerWallet, lastError: null, updatedAt: new Date() })
      .where(and(receiptWhere(r.id, 'refund_pending'), isNull(schema.coursePaymentReceipts.refundSignature))).returning();
    if (!claimed) return loadReceipt(receiptId);
    r = claimed;
    const release = (set: Partial<typeof schema.coursePaymentReceipts.$inferInsert>) => db().update(schema.coursePaymentReceipts).set({ ...set, status: 'refund_pending', updatedAt: new Date() })
      .where(and(receiptWhere(r!.id, 'refunding'), isNull(schema.coursePaymentReceipts.refundSignature))).returning({ id: schema.coursePaymentReceipts.id });

    let signed: sol.SignedTx;
    try {
      const mid = await refundSigner(r);
      const mint = new PublicKey(r.mint);
      const to = new PublicKey(r.payerWallet!);
      const amount = BigInt(r.amountUnits);
      const sourceAta = sol.getAssociatedTokenAddress(mid.publicKey, mint);
      const balance = await sol.getTokenAccountRawBalance(sourceAta.toBase58());
      if (balance == null || balance < amount) {
        await release({ lastError: 'The admin wallet does not hold enough of this token to refund it.' });
        await raiseIssue({ kind: 'treasury_underfunded', severity: 'critical', refType: 'course_payment_receipt', refKey: r.id, details: { asset: r.asset, neededRaw: amount.toString(), treasuryHolds: String(balance ?? 0n) } });
        await parkRefund((await loadReceipt(r.id))!, 'The admin wallet does not hold enough of this token.', 'critical');
        return loadReceipt(receiptId);
      }
      signed = await sol.buildSignedTransaction([
        sol.createAtaIdempotentIx(mid.publicKey, to, mint),
        sol.transferCheckedIx(sourceAta, mint, sol.getAssociatedTokenAddress(to, mint), mid.publicKey, amount, r.decimals),
      ], mid, [mid], { memo: refundMemo(r.id) });
    } catch (e) {
      await release({ refundAttempts: r.refundAttempts + 1, lastError: `refund could not be built: ${errText(e)}`.slice(0, 500) });
      return loadReceipt(receiptId);
    }
    // durable commit of the signature BEFORE any money moves
    const committed = await db().update(schema.coursePaymentReceipts).set({
      refundSignature: signed.signature, refundTxB64: signed.rawTxB64, refundLastValidBlockHeight: signed.lastValidBlockHeight, refundAttempts: r.refundAttempts + 1, updatedAt: new Date(),
    }).where(and(receiptWhere(r.id, 'refunding'), isNull(schema.coursePaymentReceipts.refundSignature))).returning({ id: schema.coursePaymentReceipts.id });
    if (!committed.length) return loadReceipt(receiptId); // our claim was released meanwhile: never broadcast what was not recorded
    const err = await sol.broadcast(signed.rawTxB64);
    if (err) console.warn(`[course-payments] refund ${r.id} broadcast error (not proof of failure): ${err.slice(0, 120)}`);
    await settleRefund((await loadReceipt(r.id))!, opts.waitSecs ?? 0);
    return loadReceipt(receiptId);
  });
}

/** The wallet a refund comes from: the one that was paid (the admin wallet; older checkouts: the Treasury). */
async function paidWalletOf(r: Receipt): Promise<string | null> {
  const [p] = await db().select({ w: schema.coursePayments.recipientWallet }).from(schema.coursePayments).where(eq(schema.coursePayments.id, r.paymentId)).limit(1);
  return p?.w ?? null;
}
/** Why this refund cannot be signed on this server, or null when it can. */
async function refundSignerProblem(r: Receipt): Promise<string | null> {
  const w = await paidWalletOf(r);
  if (w && w === config.IDLE_PAYMENT_WALLET) return adminIsPool() ? null : 'The admin wallet key is not on the server (IDLE_PAYMENT_WALLET_KEY), so refunds cannot be sent automatically.';
  if (w && w === config.MID_WALLET_ADDRESS && config.ONCHAIN_ENABLED) return null;
  return 'The wallet this was paid into is not one the server can sign for.';
}
async function refundSigner(r: Receipt) {
  const w = await paidWalletOf(r);
  if (w && w === config.IDLE_PAYMENT_WALLET) {
    const kp = await bonusPoolKeypair();
    if (kp.publicKey.toBase58() !== w) throw new Error('the admin wallet key does not match the paid wallet');
    return kp;
  }
  return getMidKeypair();
}

/** Ask the chain about a signed refund; only the chain decides. 'unknown' → the same bytes are rebroadcast (they can land once). */
async function settleRefund(r: Receipt, waitSecs: number): Promise<void> {
  if (r.status !== 'refunding' || !r.refundSignature) return;
  const sig = r.refundSignature;
  let state: sol.TxState;
  if (waitSecs > 0) state = await sol.waitForState(sig, Number(r.refundLastValidBlockHeight), waitSecs);
  else { try { state = await sol.getPayoutState(sig, Number(r.refundLastValidBlockHeight)); } catch { state = 'unknown'; } }
  if (state === 'unknown') { if (r.refundTxB64) await sol.broadcast(r.refundTxB64); return; }
  const guard = and(receiptWhere(r.id, 'refunding'), eq(schema.coursePaymentReceipts.refundSignature, sig));
  if (state === 'confirmed') {
    const done = await db().transaction(async (tx) => {
      const [row] = await tx.update(schema.coursePaymentReceipts).set({ status: 'refunded', refundedAt: new Date(), refundTxB64: null, needsAdmin: false, lastError: null, updatedAt: new Date() }).where(guard).returning();
      if (!row) return null;
      await markCourseRefunded(tx, row.paymentId);
      return row;
    });
    if (done) {
      await notifyOrg(done.orgId, 'payment_update', `Refunded: ${sol.rawToDecimal(BigInt(done.amountUnits), done.decimals)} ${done.asset}`, `Sent back on-chain to ${done.refundTo}.`, '/app/training/masters').catch(() => undefined);
      await closeIssues(done.id, 'Refunded on-chain.');
    }
    return;
  }
  // 'failed' (landed, errored: nothing moved) or 'expired' (can never land): provably safe to sign a fresh refund later
  await db().update(schema.coursePaymentReceipts).set({ status: 'refund_pending', refundSignature: null, refundTxB64: null, refundLastValidBlockHeight: null, lastError: `refund ${sig} ${state}`, updatedAt: new Date() }).where(guard);
}

/** A simulated (local demo) payment is "refunded" by recording it: no money ever moved, so no chain call is made. */
async function settleDemoRefund(r: Receipt): Promise<void> {
  const done = await db().transaction(async (tx) => {
    const [row] = await tx.update(schema.coursePaymentReceipts).set({
      status: 'refunded', refundTo: r.payerWallet ?? DEMO_PAYER, refundSignature: `demo-refund-${randomUUID()}`, refundTxB64: null, refundLastValidBlockHeight: null,
      refundedAt: new Date(), needsAdmin: false, lastError: null, updatedAt: new Date(),
    }).where(and(eq(schema.coursePaymentReceipts.id, r.id), inArray(schema.coursePaymentReceipts.status, [...REFUND_OPEN]))).returning();
    if (!row) return null;
    await markCourseRefunded(tx, row.paymentId);
    return row;
  });
  if (done) {
    await notifyOrg(done.orgId, 'payment_update', `Refunded (demo): ${sol.rawToDecimal(BigInt(done.amountUnits), done.decimals)} ${done.asset}`, 'This was a simulated payment, so nothing was sent on-chain.', '/app/training/masters').catch(() => undefined);
    await closeIssues(done.id, 'Demo payment: recorded as refunded.');
  }
}

/** The course this payment started (if any) is now refunded. */
async function markCourseRefunded(tx: Parameters<Parameters<ReturnType<typeof db>['transaction']>[0]>[0], paymentId: string) {
  const [p] = await tx.select({ courseId: schema.coursePayments.courseId }).from(schema.coursePayments).where(eq(schema.coursePayments.id, paymentId)).limit(1);
  if (!p?.courseId) return;
  await tx.update(schema.masterCourses).set({ paymentStatus: 'refunded', refundedAt: new Date(), updatedAt: new Date() })
    .where(and(eq(schema.masterCourses.id, p.courseId), eq(schema.masterCourses.paymentStatus, 'refunding')));
}

async function closeIssues(receiptId: string, note: string) {
  await db().update(schema.walletReconciliationIssues).set({ status: 'resolved', resolutionNote: note, resolvedAt: new Date() })
    .where(and(eq(schema.walletReconciliationIssues.refType, 'course_payment_receipt'), eq(schema.walletReconciliationIssues.refKey, receiptId), eq(schema.walletReconciliationIssues.status, 'open')));
}

/** The refund owed for a course (ordered by the course engine): pay it now. */
export async function refundForCourse(courseId: string): Promise<void> {
  const [c] = await db().select({ ref: schema.masterCourses.paymentRef }).from(schema.masterCourses).where(eq(schema.masterCourses.id, courseId)).limit(1);
  if (!c?.ref) return;
  const p = await loadPayment(c.ref);
  if (p?.receiptId) await processRefund(p.receiptId);
}

/* ───────────── admin actions ───────────── */

/** Admin: send a queued refund now (clears the queue flag and the attempt counter first). */
export async function adminRetryRefund(receiptId: string): Promise<Receipt> {
  const r = await loadReceipt(receiptId);
  if (!r) throw notFound('Refund');
  if (r.status === 'refund_pending') {
    await db().update(schema.coursePaymentReceipts).set({ needsAdmin: false, refundAttempts: 0, lastError: null, updatedAt: new Date() }).where(receiptWhere(r.id, 'refund_pending'));
  } else if (r.status !== 'refunding') throw conflict(`There is nothing to refund: this transfer is ${r.status}.`);
  const out = await processRefund(receiptId, { admin: true, waitSecs: config.isTest ? 0 : 20 });
  return out!;
}

/**
 * Admin: settled outside the automatic flow (e.g. refunded by hand, or returned another way). Only for a refund that is
 * NOT in flight: a signed refund must first be decided by the chain, or the money could move twice.
 */
export async function adminResolveRefund(receiptId: string, adminId: string, note: string): Promise<Receipt> {
  const done = await db().transaction(async (tx) => {
    const [row] = await tx.update(schema.coursePaymentReceipts).set({ status: 'resolved', needsAdmin: false, resolvedBy: adminId, resolutionNote: note.slice(0, 1000), refundTxB64: null, updatedAt: new Date() })
      .where(and(receiptWhere(receiptId, 'refund_pending'), isNull(schema.coursePaymentReceipts.refundSignature))).returning();
    if (!row) return null;
    await markCourseRefunded(tx, row.paymentId);
    return row;
  });
  if (!done) {
    const cur = await loadReceipt(receiptId);
    if (!cur) throw notFound('Refund');
    throw conflict(cur.status === 'refunding' ? 'A refund transaction for this transfer is in flight: wait until the chain decides it.' : `This transfer is already ${cur.status}.`);
  }
  await closeIssues(done.id, `Resolved by an admin: ${note}`.slice(0, 1000));
  return done;
}

/* ───────────── worker (runs inside the on-chain tick) ───────────── */

/**
 * One pass: expire overdue checkouts, look every open (and recently closed) checkout up on-chain, start paid courses,
 * resume and pay refunds. Every step is idempotent and crash-safe, so a pass that dies half-way is continued by the next.
 */
export async function processCoursePayments(now = Date.now()): Promise<{ checked: number; started: number; refunds: number }> {
  const stats = { checked: 0, started: 0, refunds: 0 };
  if (!courseChainOn() && !config.ONCHAIN_ENABLED) return stats;
  await db().update(schema.coursePayments).set({ status: 'expired', closedAt: new Date(now), updatedAt: new Date(now) })
    .where(and(eq(schema.coursePayments.status, 'awaiting_payment'), lt(schema.coursePayments.expiresAt, new Date(now - PAYMENT_GRACE_MS))));

  const watch = await db().select({ id: schema.coursePayments.id }).from(schema.coursePayments).where(and(ne(schema.coursePayments.network, DEMO_NETWORK), or(
    eq(schema.coursePayments.status, 'awaiting_payment'),
    and(inArray(schema.coursePayments.status, ['expired', 'cancelled']), gt(schema.coursePayments.createdAt, new Date(now - LATE_WATCH_MS)),
      or(isNull(schema.coursePayments.lastCheckedAt), lt(schema.coursePayments.lastCheckedAt, new Date(now - LATE_CHECK_INTERVAL_MS)))),
  ))).orderBy(asc(schema.coursePayments.lastCheckedAt)).limit(200);
  for (const { id } of watch) {
    try { await checkPayment(id); stats.checked++; } catch (e) { console.warn(`[course-payments] check of ${id} failed:`, errText(e).slice(0, 160)); }
  }

  const paid = await db().select({ id: schema.coursePayments.id }).from(schema.coursePayments)
    .where(and(eq(schema.coursePayments.status, 'paid'), isNull(schema.coursePayments.courseId))).limit(100);
  for (const { id } of paid) {
    try { if ((await startPaidCourse(id))?.status === 'started') stats.started++; } catch (e) { console.error(`[course-payments] start of ${id} failed`, errText(e)); }
  }

  // a refund claimed but never signed (the worker died before signing): nothing was signed or broadcast — release it
  await db().update(schema.coursePaymentReceipts).set({ status: 'refund_pending', updatedAt: new Date() }).where(and(
    eq(schema.coursePaymentReceipts.status, 'refunding'), isNull(schema.coursePaymentReceipts.refundSignature), lt(schema.coursePaymentReceipts.updatedAt, new Date(now - CLAIM_STALE_MS))));
  const owed = await db().select({ id: schema.coursePaymentReceipts.id }).from(schema.coursePaymentReceipts).where(or(
    eq(schema.coursePaymentReceipts.status, 'refunding'),
    and(eq(schema.coursePaymentReceipts.status, 'refund_pending'), eq(schema.coursePaymentReceipts.needsAdmin, false)),
  )).orderBy(asc(schema.coursePaymentReceipts.updatedAt)).limit(100);
  for (const { id } of owed) {
    try { await processRefund(id); stats.refunds++; } catch (e) { console.error(`[course-payments] refund ${id} failed`, errText(e)); }
  }
  return stats;
}

/** Reconciliation step: raises (never fixes) course payments stuck in a non-final state. */
export async function reconcileCoursePayments(now = Date.now()): Promise<void> {
  const stuckPaid = await db().select().from(schema.coursePayments)
    .where(and(eq(schema.coursePayments.status, 'paid'), isNull(schema.coursePayments.courseId), lte(schema.coursePayments.paidAt, new Date(now - STUCK_MS))));
  for (const p of stuckPaid) await raiseIssue({ kind: 'course_payment_start_stuck', severity: 'critical', refType: 'course_payment', refKey: p.id, details: { lastError: p.lastError } });
  const stuckRefunds = await db().select().from(schema.coursePaymentReceipts)
    .where(and(inArray(schema.coursePaymentReceipts.status, [...REFUND_OPEN]), lt(schema.coursePaymentReceipts.updatedAt, new Date(now - STUCK_MS))));
  for (const r of stuckRefunds) await raiseIssue({ kind: 'course_refund_stuck', severity: 'warning', refType: 'course_payment_receipt', refKey: r.id, details: { status: r.status, refundSignature: r.refundSignature, lastError: r.lastError } });
}

/* ───────────── owner helpers ───────────── */

/** Owner status poll: also looks the payment up on-chain (rate-limited per checkout) and nudges a paid course to start. */
export async function refreshForOwner(p: CoursePayment): Promise<CoursePayment> {
  if (p.network === DEMO_NETWORK || (!courseChainOn() && !config.ONCHAIN_ENABLED)) {
    // no chain to watch (demo checkout, or the gateway is off): expire an overdue checkout and nudge a paid course here
    if (p.status === 'awaiting_payment' && p.expiresAt.getTime() < Date.now() - PAYMENT_GRACE_MS) {
      await db().update(schema.coursePayments).set({ status: 'expired', closedAt: new Date(), updatedAt: new Date() })
        .where(and(eq(schema.coursePayments.id, p.id), eq(schema.coursePayments.status, 'awaiting_payment')));
    }
    const cur = (await loadPayment(p.id))!;
    if (cur.status === 'paid' && !cur.courseId) await startPaidCourse(cur.id).catch((e) => console.error(`[course-payments] start of ${cur.id} failed`, errText(e)));
    return (await loadPayment(p.id))!;
  }
  const watchable = p.status === 'awaiting_payment' || ((p.status === 'expired' || p.status === 'cancelled') && Date.now() - p.createdAt.getTime() < LATE_WATCH_MS);
  if (watchable && (!p.lastCheckedAt || Date.now() - p.lastCheckedAt.getTime() >= CHECK_MIN_INTERVAL_MS)) {
    await checkPayment(p.id).catch((e) => console.warn(`[course-payments] owner check of ${p.id} failed:`, errText(e).slice(0, 160)));
  }
  const cur = (await loadPayment(p.id))!;
  if (cur.status === 'paid' && !cur.courseId) await startPaidCourse(cur.id).catch((e) => console.error(`[course-payments] start of ${cur.id} failed`, errText(e)));
  return (await loadPayment(p.id))!;
}

/** Owner pasted a transaction signature ("I already paid"). */
export async function submitSignature(p: CoursePayment, signature: string): Promise<CoursePayment> {
  signature = signature.trim();
  try { if (bs58.decode(signature).length !== 64) throw new Error('len'); } catch { throw badRequest('This is not a valid Solana transaction signature.'); }
  if (!courseChainOn() && !config.ONCHAIN_ENABLED) throw new AppError(503, 'payments_unavailable', 'Course payments are not available on this platform right now.');
  let out: RecordOutcome;
  try { out = await recordTransaction(p.id, signature, 'paste'); } catch (e) {
    if (e instanceof AppError) throw e;
    throw new AppError(503, 'upstream_unavailable', 'Could not read the transaction from Solana. Try again shortly.');
  }
  if (out.outcome !== 'receipt') {
    const status = out.outcome === 'not_ready' || out.outcome === 'other_checkout' ? 409 : out.outcome === 'unrecognised' ? 422 : 400;
    throw new AppError(status, `payment_${out.outcome}`, out.message);
  }
  const cur = (await loadPayment(p.id))!;
  if (cur.status === 'paid' && !cur.courseId) await startPaidCourse(cur.id);
  if (out.receipt.status === 'refund_pending') await processRefund(out.receipt.id).catch(() => undefined);
  return (await loadPayment(p.id))!;
}

/**
 * LOCAL DEMO: "Simulate payment" on a demo checkout. Records a synthetic receipt (signature 'demo-…') for exactly the
 * checkout's amount, marks the checkout paid and starts the course through the same path as a real payment
 * (startPaidCourse → enrolCourse). Only when demo payments are on; never for a real (on-chain) checkout.
 */
export async function demoPay(paymentId: string): Promise<CoursePayment> {
  if (!demoPayments()) throw notFound('Route');
  const paid = await withLock(`payment:${paymentId}`, async () => db().transaction(async (t) => {
    const [cur] = await t.select().from(schema.coursePayments).where(eq(schema.coursePayments.id, paymentId)).limit(1).for('update');
    if (!cur) throw notFound('Checkout');
    if (cur.network !== DEMO_NETWORK) throw conflict('This is a real checkout: pay it from a wallet.');
    if (cur.status === 'paid' || cur.status === 'started') return cur; // a double click pays once
    if (cur.status !== 'awaiting_payment' || cur.expiresAt.getTime() < Date.now() - PAYMENT_GRACE_MS) throw conflict(`This checkout is ${cur.status === 'awaiting_payment' ? 'expired' : cur.status}. Start a new one.`);
    const [r] = await t.insert(schema.coursePaymentReceipts).values({
      paymentId: cur.id, orgId: cur.orgId, signature: `demo-${randomUUID()}`, slot: null, blockTime: new Date(), asset: cur.asset, mint: cur.mint, decimals: cur.decimals,
      amountUnits: cur.amountUnits, payerWallet: DEMO_PAYER, kind: 'payment', status: 'accepted', refundReason: null,
    }).returning();
    const [row] = await t.update(schema.coursePayments).set({ status: 'paid', receiptId: r!.id, paidAt: new Date(), closedAt: null, lastError: null, updatedAt: new Date() })
      .where(eq(schema.coursePayments.id, cur.id)).returning();
    return row!;
  }));
  if (paid.status === 'paid' && !paid.courseId) await startPaidCourse(paid.id);
  return (await loadPayment(paymentId))!;
}

/* ───────────── admin reporting ───────────── */

/** Totals per asset (exact base units as strings): received, kept (course revenue), refunded and still owed. */
export async function revenueTotals() {
  const rows = await db().select({
    asset: schema.coursePaymentReceipts.asset, status: schema.coursePaymentReceipts.status, needsAdmin: schema.coursePaymentReceipts.needsAdmin,
    n: sql<number>`count(*)::int`, sum: sql<string>`coalesce(sum(${schema.coursePaymentReceipts.amountUnits}),0)::text`,
  }).from(schema.coursePaymentReceipts).groupBy(schema.coursePaymentReceipts.asset, schema.coursePaymentReceipts.status, schema.coursePaymentReceipts.needsAdmin);
  const out: Record<string, { received: string; revenue: string; refunded: string; refundOwed: string; resolved: string; payments: number; refundQueue: number }> = {};
  for (const asset of COURSE_ASSETS) {
    const of = (f: (r: typeof rows[number]) => boolean) => rows.filter((r) => r.asset === asset && f(r));
    const sum = (rs: typeof rows) => rs.reduce((a, r) => a + BigInt(r.sum), 0n);
    const d = assetDecimals(asset);
    out[asset] = {
      received: sol.rawToDecimal(sum(of(() => true)), d),
      revenue: sol.rawToDecimal(sum(of((r) => r.status === 'accepted')), d),
      refunded: sol.rawToDecimal(sum(of((r) => r.status === 'refunded')), d),
      refundOwed: sol.rawToDecimal(sum(of((r) => r.status === 'refund_pending' || r.status === 'refunding')), d),
      resolved: sol.rawToDecimal(sum(of((r) => r.status === 'resolved')), d),
      payments: of((r) => r.status === 'accepted').reduce((a, r) => a + Number(r.n), 0),
      refundQueue: of((r) => r.status === 'refund_pending' && r.needsAdmin).reduce((a, r) => a + Number(r.n), 0),
    };
  }
  return out;
}

export async function listPayments(filter: { orgId?: string; agentId?: string; status?: string; limit?: number }) {
  const conds = [filter.orgId ? eq(schema.coursePayments.orgId, filter.orgId) : undefined, filter.agentId ? eq(schema.coursePayments.agentId, filter.agentId) : undefined,
    filter.status ? eq(schema.coursePayments.status, filter.status) : undefined].filter((c): c is NonNullable<typeof c> => !!c);
  return db().select({ p: schema.coursePayments, agentName: schema.agents.name }).from(schema.coursePayments)
    .innerJoin(schema.agents, eq(schema.agents.id, schema.coursePayments.agentId))
    .where(conds.length ? and(...conds) : undefined).orderBy(desc(schema.coursePayments.createdAt)).limit(filter.limit ?? 50);
}
