/**
 * Course payments API (USDC / USDT on Solana) — mounted at /course-payments; the public price list at /public/courses.
 *
 * Owner (agents.read to view, agents.update to pay / cancel):
 *   GET  /course-payments/config                       checkout availability, network, accepted assets, Treasury address
 *   POST /course-payments                              { agentId, masterId, asset, saveLessonToMemory? } → 201 checkout
 *                                                      (all enrolment rules are checked first; one open checkout per agent)
 *   GET  /course-payments?agentId=                     the org's checkouts
 *   GET  /course-payments/:id                          checkout status (also looks the payment up on-chain, rate-limited)
 *   POST /course-payments/:id/signature                { signature }  "I already paid": verify a pasted transaction
 *   POST /course-payments/:id/cancel                   give up on an unpaid checkout (a later payment is refunded)
 *   POST /course-payments/:id/demo-pay                 LOCAL DEMO ONLY (COURSE_PAYMENT_DEMO=true): simulate the payment;
 *                                                      404 when demo payments are off
 * Admin:
 *   GET  /course-payments/admin/overview               revenue per asset, checkouts by status, refund queue size, refund policy
 *   GET  /course-payments/admin/payments?status=       checkouts with their transfers and refunds
 *   GET  /course-payments/admin/refunds?status=&queue= refunds (default: open ones; queue=true → waiting for an admin, queue=false → the rest)
 *   POST /course-payments/admin/refunds/:id/retry      send a queued refund now
 *   POST /course-payments/admin/refunds/:id/resolve    { note }  settled outside the automatic flow
 *   POST /course-payments/admin/payments/:id/check     look a checkout up on-chain now
 * Public:
 *   GET  /public/courses                               every launched course with its real price (no admin details)
 */
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { and, eq, inArray, sql } from 'drizzle-orm';
import { z } from 'zod';
import { db, schema } from '../../db/client.js';
import { enqueue, registerJob } from '../../jobs/queue.js';
import { audit } from '../../lib/audit.js';
import { requireAdmin, requirePerm } from '../../lib/auth.js';
import { config } from '../../lib/config.js';
import { forbidden, notFound } from '../../lib/errors.js';
import { parse } from '../../lib/http.js';
import { assertMoneyAllowed } from '../../lib/money-gate.js';
import { swr } from '../../lib/swr-cache.js';
import { getOwnedAgent } from '../../lib/tenancy.js';
import { listMasters } from '../master-courses/bundle.js';
import { isLaunchedFor, masterAvailability, onStablecoinRefundOrdered } from '../master-courses/engine.js';
import { scorerStatus } from '../master-courses/scorer-client.js';
import { getOnchainSettings } from '../onchain/settings.js';
import { assetConfigured } from '../idle-payments/assets.js';
import * as sol from '../onchain/solana.js';
import { COURSE_ASSETS, DEMO_NETWORK, assetDecimals, assetMint, checkoutAvailability, courseChainOn, courseRecipient, demoPayments, priceView, stablecoinRail } from './price.js';
import {
  adminResolveRefund, adminRetryRefund, cancelCheckout, checkPayment, createCheckout, demoPay, listPayments, loadPayment, paymentView, receiptView,
  receiptsOf, refreshForOwner, refundForCourse, revenueTotals, submitSignature, type CoursePayment,
} from './service.js';

const Id = z.string().uuid();
export const JOB_COURSE_REFUND = 'master_course.payment_refund';

export function registerJobs() {
  registerJob(JOB_COURSE_REFUND, async (p) => { if (Id.safeParse(p.courseId).success) await refundForCourse(String(p.courseId)); });
  // a course refund ordered by the course engine (cancel before delivery, platform fault, admin) is paid right away
  onStablecoinRefundOrdered(async (courseId) => { await enqueue(JOB_COURSE_REFUND, { courseId }, { maxAttempts: 3 }); });
}

/** Platform admins control courses and never pay for one (same rule as enrolment). */
async function isAdmin(req: FastifyRequest): Promise<boolean> {
  if (!req.auth) return false;
  const ADMIN = ['admin', 'super_admin'];
  if (!req.auth.apiKeyId) return ADMIN.includes(req.auth.user.platformRole);
  const [u] = await db().select({ role: schema.users.platformRole }).from(schema.users).where(eq(schema.users.id, req.auth.user.id)).limit(1);
  return !!u && ADMIN.includes(u.role);
}

async function views(rows: { p: CoursePayment; agentName: string }[], opts: { admin?: boolean } = {}) {
  const receipts = await receiptsOf(rows.map((r) => r.p.id));
  return rows.map((r) => paymentView(r.p, receipts.filter((x) => x.paymentId === r.p.id), { agent: r.agentName }, opts));
}
async function oneView(p: CoursePayment, opts: { admin?: boolean } = {}) {
  const [a] = await db().select({ name: schema.agents.name }).from(schema.agents).where(eq(schema.agents.id, p.agentId)).limit(1);
  return (await views([{ p, agentName: a?.name ?? '' }], opts))[0]!;
}

async function ownedPayment(req: FastifyRequest, perm: 'agents.read' | 'agents.update') {
  const a = requirePerm(req, perm);
  const { id } = parse(z.object({ id: Id }), req.params);
  const p = await loadPayment(id);
  if (!p || p.orgId !== a.orgId) throw notFound('Checkout');
  return { a, p };
}

const assetsInfo = () => COURSE_ASSETS.filter((a) => demoPayments() || assetConfigured(a)).map((asset) => ({ asset, mint: assetMint(asset), decimals: assetDecimals(asset) }));

export default async function routes(app: FastifyInstance) {
  app.get('/config', async (req) => {
    requirePerm(req, 'agents.read');
    const co = checkoutAvailability();
    return {
      rail: config.COURSE_PAYMENT_RAIL, available: co.ok, ...(co.ok ? {} : { reason: co.reason }),
      demo: demoPayments(), network: demoPayments() ? DEMO_NETWORK : config.SOLANA_NETWORK, testNetwork: config.isTestNetwork, assets: assetsInfo(), expiryMinutes: config.COURSE_PAYMENT_EXPIRY_MINUTES,
    };
  });

  app.post('/', { config: { rateLimit: { max: config.isTest ? 1000 : 20, timeWindow: '1 minute' } } }, async (req, reply) => {
    if (await isAdmin(req)) throw forbidden('Platform administrators control the masters and cannot pay for courses.');
    const a = requirePerm(req, 'agents.update');
    const body = parse(z.object({ agentId: Id, masterId: z.string().min(1).max(60), asset: z.enum(COURSE_ASSETS), saveLessonToMemory: z.boolean().default(true) }), req.body);
    const agent = await getOwnedAgent(body.agentId, a.orgId);
    if (String(body.asset) !== 'IDLE') await assertMoneyAllowed(a.user.id);
    const p = await createCheckout({ orgId: a.orgId, userId: a.user.id, agent, masterId: body.masterId, asset: body.asset, saveLesson: body.saveLessonToMemory });
    await audit({ action: 'course_payment.checkout', targetType: 'course_payment', targetId: p.id, metadata: { agentId: agent.id, masterId: body.masterId, asset: p.asset, amountUnits: p.amountUnits } }, req);
    return reply.status(201).send(await oneView(p));
  });

  app.get('/', async (req) => {
    const a = requirePerm(req, 'agents.read');
    const q = parse(z.object({ agentId: Id.optional(), limit: z.coerce.number().int().min(1).max(100).default(20) }), req.query);
    return { items: await views(await listPayments({ orgId: a.orgId, agentId: q.agentId, limit: q.limit })) };
  });

  app.get('/:id', { config: { rateLimit: { max: config.isTest ? 10_000 : 120, timeWindow: '1 minute' } } }, async (req) => {
    const { p } = await ownedPayment(req, 'agents.read');
    return oneView(await refreshForOwner(p));
  });

  app.post('/:id/signature', { config: { rateLimit: { max: config.isTest ? 1000 : 20, timeWindow: '1 minute' } } }, async (req) => {
    const { p } = await ownedPayment(req, 'agents.update');
    const { signature } = parse(z.object({ signature: z.string().trim().min(80).max(100) }), req.body);
    const out = await submitSignature(p, signature);
    await audit({ action: 'course_payment.signature', targetType: 'course_payment', targetId: p.id, metadata: { signature, status: out.status } }, req);
    return oneView(out);
  });

  app.post('/:id/demo-pay', { config: { rateLimit: { max: config.isTest ? 1000 : 20, timeWindow: '1 minute' } } }, async (req) => {
    if (!demoPayments()) throw notFound('Route');
    const { p } = await ownedPayment(req, 'agents.update');
    const out = await demoPay(p.id);
    await audit({ action: 'course_payment.demo_pay', targetType: 'course_payment', targetId: p.id, metadata: { status: out.status, courseId: out.courseId } }, req);
    return oneView(out);
  });

  app.post('/:id/cancel', async (req) => {
    const { p } = await ownedPayment(req, 'agents.update');
    const out = await cancelCheckout(p.id);
    await audit({ action: 'course_payment.cancel', targetType: 'course_payment', targetId: p.id, metadata: { status: out.status } }, req);
    return oneView(out);
  });

  /* ───────────── admin ───────────── */

  app.get('/admin/overview', async (req) => {
    requireAdmin(req);
    const byStatus = await db().select({ s: schema.coursePayments.status, n: sql<number>`count(*)::int` }).from(schema.coursePayments).groupBy(schema.coursePayments.status);
    const s = await getOnchainSettings();
    const co = checkoutAvailability();
    return {
      rail: config.COURSE_PAYMENT_RAIL, checkoutAvailable: co.ok, ...(co.ok ? {} : { reason: co.reason }), demo: demoPayments(), onchainEnabled: courseChainOn() || config.ONCHAIN_ENABLED, recipient: courseRecipient() || null,
      network: config.SOLANA_NETWORK, treasuryAddress: courseRecipient() || config.MID_WALLET_ADDRESS || null, expiryMinutes: config.COURSE_PAYMENT_EXPIRY_MINUTES,
      totals: await revenueTotals(), checkouts: Object.fromEntries(byStatus.map((r) => [r.s, Number(r.n)])),
      refundPolicy: { autoCourseRefundsEnabled: s.autoCourseRefundsEnabled, minAutoCourseRefundUnits: s.minAutoCourseRefundUnits, minAutoCourseRefund: sol.rawToDecimal(BigInt(s.minAutoCourseRefundUnits), 6) },
    };
  });

  app.get('/admin/payments', async (req) => {
    requireAdmin(req);
    const q = parse(z.object({ status: z.string().max(24).optional(), limit: z.coerce.number().int().min(1).max(200).default(50) }), req.query);
    return { items: await views(await listPayments({ status: q.status, limit: q.limit }), { admin: true }) };
  });

  app.get('/admin/refunds', async (req) => {
    requireAdmin(req);
    const q = parse(z.object({ status: z.enum(['open', 'refund_pending', 'refunding', 'refunded', 'resolved', 'all']).default('open'), queue: z.enum(['true', 'false']).optional(),
      limit: z.coerce.number().int().min(1).max(200).default(100) }), req.query);
    const R = schema.coursePaymentReceipts;
    const conds = [
      q.status === 'open' ? inArray(R.status, ['refund_pending', 'refunding']) : q.status === 'all' ? inArray(R.status, ['refund_pending', 'refunding', 'refunded', 'resolved']) : eq(R.status, q.status),
      q.queue === 'true' ? eq(R.needsAdmin, true) : q.queue === 'false' ? eq(R.needsAdmin, false) : undefined,
    ].filter((c): c is NonNullable<typeof c> => !!c);
    const rows = await db().select({ r: R, masterId: schema.coursePayments.masterId, agentName: schema.agents.name, courseId: schema.coursePayments.courseId })
      .from(R).innerJoin(schema.coursePayments, eq(schema.coursePayments.id, R.paymentId)).innerJoin(schema.agents, eq(schema.agents.id, schema.coursePayments.agentId))
      .where(and(...conds)).orderBy(sql`${R.updatedAt} desc`).limit(q.limit);
    return { items: rows.map((x) => ({ ...receiptView(x.r, { admin: true }), masterId: x.masterId, agentName: x.agentName, courseId: x.courseId })) };
  });

  app.post('/admin/refunds/:id/retry', async (req) => {
    const me = requireAdmin(req);
    const { id } = parse(z.object({ id: Id }), req.params);
    const r = await adminRetryRefund(id);
    await audit({ action: 'course_payment.refund.retry', targetType: 'course_payment_receipt', targetId: id, actorUserId: me.user.id, actorType: 'admin', metadata: { status: r.status, refundSignature: r.refundSignature } }, req);
    return receiptView(r, { admin: true });
  });

  app.post('/admin/refunds/:id/resolve', async (req) => {
    const me = requireAdmin(req);
    const { id } = parse(z.object({ id: Id }), req.params);
    const { note } = parse(z.object({ note: z.string().trim().min(3).max(1000) }), req.body);
    const r = await adminResolveRefund(id, me.user.id, note);
    await audit({ action: 'course_payment.refund.resolve', targetType: 'course_payment_receipt', targetId: id, actorUserId: me.user.id, actorType: 'admin', metadata: { note } }, req);
    return receiptView(r, { admin: true });
  });

  app.post('/admin/payments/:id/check', async (req) => {
    const me = requireAdmin(req);
    const { id } = parse(z.object({ id: Id }), req.params);
    const p = await loadPayment(id);
    if (!p) throw notFound('Checkout');
    const found = (courseChainOn() || config.ONCHAIN_ENABLED) && p.network !== DEMO_NETWORK ? await checkPayment(id) : 0;
    await audit({ action: 'course_payment.check', targetType: 'course_payment', targetId: id, actorUserId: me.user.id, actorType: 'admin', metadata: { found } }, req);
    return { found, payment: await oneView((await refreshForOwner((await loadPayment(id))!)), { admin: true }) };
  });
}

/* ───────────── public price list ───────────── */

/**
 * Every course the platform has launched, with its real price. Anonymous: tester-only drafts are never listed, and
 * nothing about how prices are set is exposed. `price.currency` is 'USD' (paid in USDC/USDT) or 'IDLE'.
 */
async function publicCourses() {
  const scorer = await scorerStatus().catch(() => null);
  const items = [];
  for (const m of listMasters()) {
    if (!(await isLaunchedFor(m.id, null))) continue;
    const av = scorer ? await masterAvailability(m.id, null, scorer) : await masterAvailability(m.id, null);
    const fee = av.ok ? av.fee : av.fee ?? null;
    const price = stablecoinRail()
      ? (av.price ? priceView(av.price) : av.ok && av.payment === 'free' ? { amount: '0', currency: 'USD' as const, assets: [], free: true, label: 'Free' } : null)
      : fee == null ? null : { amount: String(fee), currency: 'USDC' as const, assets: [], free: fee === 0, label: fee === 0 ? 'Free' : `${fee} USDC` };
    items.push({
      id: m.id, name: m.name, outputDescription: m.outputDescription, domainSlug: m.domainSlug,
      available: av.ok, ...(av.ok ? {} : { reasonCode: av.code }),
      price: price ? { amount: price.amount, currency: price.currency, ...('idle' in price && price.idle ? { idle: price.idle } : {}), assets: price.assets, free: price.free, label: price.label } : null,
    });
  }
  return { items, generatedAt: new Date().toISOString() };
}

export async function publicRoutes(app: FastifyInstance) {
  app.get('/courses', () => swr('public.courses', 60_000, publicCourses));
}
