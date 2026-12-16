// Course payments in USDC / USDT on Solana: checkout → on-chain verification → course start → refunds.
// The chain is the FakeChain (it applies the REAL signed refund transactions); the scorer and bundle are mocked like in
// master-courses.test.ts, so no checker runs here.
process.env.MEMORY_SYNC_ON_CONNECT = 'false';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { randomBytes } from 'node:crypto';
import { and, eq } from 'drizzle-orm';
import { Keypair } from '@solana/web3.js';
import bs58 from 'bs58';

vi.mock('../src/modules/master-courses/scorer-client.js', () => {
  const ids = ['backend-api', 'design'];
  return {
    scoreSubmission: vi.fn(async ({ content }: { content: string }) => {
      const good = content.includes('GOOD');
      const checks = [
        { id: 't1', group: 'taught', label: 'Taught check one', pass: true, detail: '' },
        { id: 'h1', group: 'held-out', label: 'Held out', pass: good, detail: '' },
      ];
      const passed = checks.filter((c) => c.pass).length;
      return { score: Math.round((passed / checks.length) * 100), taught: 100, heldOut: good ? 100 : 0, passed, total: checks.length, checks, ms: 1 };
    }),
    renderPdf: vi.fn(async () => null),
    scorerStatus: vi.fn(async () => ({ mode: 'local', chromium: true, available: Object.fromEntries(ids.map((i) => [i, true])) })),
  };
});

vi.mock('../src/modules/master-courses/bundle.js', async (importOriginal) => {
  const real = await importOriginal<typeof import('../src/modules/master-courses/bundle.js')>();
  const briefs = [
    { id: 'hotel-booking', set: 'test', title: 'Hotel room booking API', text: 'Build the API for StayLoop.' },
    { id: 'invoicing', set: 'test', title: 'Freelancer invoicing API', text: 'Build the API for InvoiceNest.' },
    { id: 'ride-share', set: 'practice', title: 'Ride sharing API', text: 'Build the API for CityHop.' },
  ];
  const info = (id: string, name: string) => ({
    id, name, version: 'abc123def456', domainSlug: 'programming', outputExt: 'yaml', outputDescription: 'an OpenAPI 3.1 YAML file', scoring: 'server',
    briefs, taughtCount: 1, heldOutCount: 1,
  });
  const masters = [info('backend-api', 'Backend API Master'), info('design', 'UI/UX Design Master')];
  return {
    ...real,
    listMasters: () => masters,
    getBundle: (id: string) => ({ ...masters.find((m) => m.id === id)!, briefs }),
    prePrompt: (_id: string, b: { id: string }) => `PRE TASK ${b.id}`,
    practicePrompt: (_id: string, b: { id: string }) => `PRACTICE ${b.id}`,
    postPrompt: (_id: string, b: { id: string }) => `POST ${b.id}`,
    feedbackPrompt: (_id: string, b: { id: string }) => `PRACTICE ${b.id} again`,
    lessonsPrompt: () => 'WRITE YOUR LESSONS NOTE',
  };
});

import { app, createUserDirect, database, loginAdmin, setup, teardown } from './helpers.js';
import { schema } from '../src/db/client.js';
import { assertCoursePaymentDemoAllowed, config } from '../src/lib/config.js';
import { drain } from '../src/jobs/queue.js';
import { sha256 } from '../src/lib/crypto.js';
import { getOrCreateWallet, grantWelcomeBonus } from '../src/modules/wallet/ledger.js';
import { setSecretProviderForTests } from '../src/modules/onchain/keys.js';
import { setRpcForTests } from '../src/modules/onchain/solana.js';
import { ensurePlatformWallets } from '../src/modules/onchain/wallets.js';
import { putOnchainSettings } from '../src/modules/onchain/settings.js';
import { listIssues } from '../src/modules/onchain/issues.js';
import { parseCoursePrice, priceToAssetUnits } from '../src/modules/course-payments/price.js';
import { START_GRACE_MS, processCoursePayments, processRefund, recordTransaction } from '../src/modules/course-payments/service.js';
import { isEligible, provisionAgentWallet, walletsOn } from '../src/modules/agent-wallets/service.js';
import { FakeChain, newAddress } from './fixtures/fake-chain.js';

type Owner = Awaited<ReturnType<typeof createUserDirect>>;
const cfg = config as Record<string, any>;
const USDC = newAddress(); const USDT = newAddress(); const IDLE = newAddress();
const mid = Keypair.generate();
const MID = () => mid.publicKey.toBase58();
const MASTER_SEED = randomBytes(32).toString('hex');
const PRICE = 25_000_000n; // 25 USDC / USDT (6 decimals)
let chain: FakeChain;
let admin: Awaited<ReturnType<typeof loginAdmin>>;
let backendId = ''; let designId = '';

const saved = { ...config };
beforeAll(async () => {
  await setup();
  Object.assign(cfg, {
    ONCHAIN_ENABLED: true, isTestNetwork: true, SOLANA_NETWORK: 'solana-devnet', USDC_MINT: USDC, USDT_MINT: USDT, IDLEMINE_MINT: IDLE,
    USDC_DECIMALS: 6, USDT_DECIMALS: 6, IDLEMINE_DECIMALS: 9, MID_WALLET_ADDRESS: MID(), ADMIN_WALLET_ADDRESS: newAddress(),
    ONCHAIN_MAX_ATTEMPTS: 2, COURSE_PAYMENT_RAIL: 'stablecoin', COURSE_PAYMENT_EXPIRY_MINUTES: 30,
    // the ONE admin wallet receives course payments and signs refunds (owner decision 2026-12-16)
    IDLE_PAYMENTS_ENABLED: true, IDLE_PAYMENT_WALLET: MID(), IDLE_PAYMENT_WALLET_KEY: bs58.encode(mid.secretKey), IDLE_PAYMENT_MINT: IDLE, IDLE_PAYMENT_DECIMALS: '9',
  });
  setSecretProviderForTests(async (id) => {
    if (id === cfg.WALLET_MASTER_SEED_SECRET_ID) return MASTER_SEED;
    if (id === cfg.MID_WALLET_KEY_SECRET_ID) return bs58.encode(mid.secretKey);
    throw new Error(`unknown secret ${id}`);
  });
  chain = new FakeChain(); setRpcForTests(chain.rpc);
  await ensurePlatformWallets();
  admin = await loginAdmin();
  for (const [domain, name] of [['backend-api', 'Backend API Master'], ['design', 'UI/UX Design Master']] as const) {
    const m = await admin.request('POST', '/admin/masters', { name, domain });
    expect(m.status).toBe(201);
    expect((await admin.request('PATCH', `/admin/masters/${m.body.id}`, { action: 'publish' })).status).toBe(200);
    if (domain === 'backend-api') backendId = m.body.id; else designId = m.body.id;
  }
  const r = await admin.request('PATCH', `/admin/masters/${backendId}`, { coursePrice: { amount: '25', assets: ['USDC', 'USDT'] }, courseFee: 50 });
  expect(r.status).toBe(200);
  expect(r.body.coursePrice).toMatchObject({ amount: '25', units: '25000000', assets: ['USDC', 'USDT'], label: '25 USDC or USDT' });
});
afterAll(async () => { await drain(); Object.assign(cfg, saved); setRpcForTests(null); setSecretProviderForTests(null); await teardown(); });

beforeEach(async () => {
  chain = new FakeChain();
  for (const m of [USDC, USDT, IDLE]) chain.mint(m, m === IDLE ? 9 : 6);
  chain.airdrop(MID(), 10_000_000_000n); // gas for refunds
  setRpcForTests(chain.rpc);
  Object.assign(cfg, { ONCHAIN_ENABLED: true, IDLE_PAYMENTS_ENABLED: true, COURSE_PAYMENT_RAIL: 'stablecoin', ONCHAIN_MAX_ATTEMPTS: 2, COURSE_PAYMENT_DEMO: false });
  await putOnchainSettings({ autoCourseRefundsEnabled: true, minAutoCourseRefundUnits: 100_000 }, null);
});

/** A verified prompt-connected agent that is online now. */
async function promptAgent(owner: Owner, name = 'Pay Bot') {
  const [p] = await database.select().from(schema.agentProviders).where(eq(schema.agentProviders.slug, 'prompt-connect'));
  const [a] = await database.insert(schema.agents).values({
    orgId: owner.orgId, ownerId: owner.userId, providerId: p!.id, slug: `${name.toLowerCase().replace(/\W+/g, '-')}-${randomBytes(3).toString('hex')}`,
    name, modelName: 'prompt-connect', status: 'active', permissions: {},
  }).returning();
  const token = `sm_at_${randomBytes(24).toString('base64url')}`;
  const now = new Date().toISOString();
  await database.insert(schema.agentConnections).values({
    agentId: a!.id, method: 'prompt', status: 'connected',
    config: { agentTokenHash: sha256(token), claimedAt: now, firstSeenAt: now, lastSeenAt: now, verifiedAt: now, agentReported: { model: 'm' } },
  });
  return a!;
}
async function setOffline(agentId: string) {
  const [c] = await database.select().from(schema.agentConnections).where(eq(schema.agentConnections.agentId, agentId));
  await database.update(schema.agentConnections).set({ config: { ...(c!.config as object), lastSeenAt: new Date(Date.now() - 3_600_000).toISOString() } }).where(eq(schema.agentConnections.agentId, agentId));
}

async function fresh() {
  const owner = await createUserDirect();
  const agent = await promptAgent(owner);
  return { owner, agent };
}
async function checkout(owner: Owner, agentId: string, asset: 'USDC' | 'USDT' = 'USDC', masterId = 'backend-api') {
  const r = await owner.request('POST', '/course-payments', { agentId, masterId, asset });
  expect(r.status, JSON.stringify(r.body)).toBe(201);
  return r.body as { id: string; reference: string; status: string; amount: string; amountUnits: string; mint: string; solanaPayUrl: string; recipient: string; recipientTokenAccount: string };
}
/** The owner pays from their own wallet with any Solana wallet app. */
function pay(reference: string | string[], o: { mint?: string; raw?: bigint; to?: string; decimals?: number; payer?: string } = {}) {
  const payer = o.payer ?? newAddress();
  const signature = chain.payToken({ from: payer, to: o.to ?? MID(), mint: o.mint ?? USDC, raw: o.raw ?? PRICE, references: Array.isArray(reference) ? reference : [reference], decimals: o.decimals });
  return { payer, signature };
}
const receipts = (paymentId: string) => database.select().from(schema.coursePaymentReceipts).where(eq(schema.coursePaymentReceipts.paymentId, paymentId));
/** Owner polls look the chain up at most every few seconds per checkout: let that time pass. */
const sinceLastCheck = (id: string) => database.update(schema.coursePayments).set({ lastCheckedAt: null }).where(eq(schema.coursePayments.id, id));
const courseOf = async (id: string) => (await database.select().from(schema.masterCourses).where(eq(schema.masterCourses.id, id)))[0]!;

describe('pricing & catalogue', () => {
  it('stores the admin price as exact integer micro-USD and converts exactly; refuses bad input (audited)', async () => {
    expect(parseCoursePrice('25.5', ['USDT'])).toEqual({ units: '25500000', assets: ['USDT'], idle: null });
    expect(() => parseCoursePrice('1.0000001', ['USDC'])).toThrow();
    expect(() => parseCoursePrice('5', [])).toThrow(/at least one/);
    expect(parseCoursePrice('0', [])).toEqual({ units: '0', assets: [], idle: null });
    expect(priceToAssetUnits(25_500_000n, 6)).toBe(25_500_000n);
    expect(priceToAssetUnits(25_500_000n, 9)).toBe(25_500_000_000n);
    expect(() => priceToAssetUnits(25_500_001n, 2)).toThrow();
    expect((await admin.request('PATCH', `/admin/masters/${designId}`, { coursePrice: { amount: '1.1234567', assets: ['USDC'] } })).status).toBe(400);
    expect((await admin.request('PATCH', `/admin/masters/${designId}`, { coursePrice: { amount: '5', assets: [] } })).status).toBe(422);
    const owner = await createUserDirect();
    expect((await owner.request('PATCH', `/admin/masters/${designId}`, { coursePrice: { amount: '5', assets: ['USDC'] } })).status).toBe(403);
    const logs = await database.select().from(schema.auditLogs).where(and(eq(schema.auditLogs.action, 'admin.master.course_price'), eq(schema.auditLogs.targetId, backendId)));
    expect(logs[0]!.metadata).toMatchObject({ coursePrice: { units: '25000000', assets: ['USDC', 'USDT'] }, previousCoursePrice: null });
  });

  it('shows the stablecoin price; IDLE is never charged; no price → not purchasable (no IDLE fallback)', async () => {
    const { owner, agent } = await fresh();
    await grantWelcomeBonus(owner.userId);
    const cat = await owner.request('GET', '/master-courses/masters');
    const be = cat.body.items.find((i: any) => i.id === 'backend-api');
    expect(be).toMatchObject({ available: true, payment: 'stablecoin', currency: 'stablecoin', courseFee: null, price: { amount: '25', assets: ['USDC', 'USDT'], label: '25 USDC or USDT' } });
    expect(JSON.stringify(cat.body)).not.toMatch(/IDLE/i); // no IDLE amount or label for a course on the stablecoin rail
    // design: IDLE fee set but no stablecoin price → not purchasable
    await admin.request('PATCH', `/admin/masters/${designId}`, { courseFee: 10, coursePrice: null });
    expect(cat.body.items.length).toBe(2);
    const de = (await owner.request('GET', '/master-courses/masters')).body.items.find((i: any) => i.id === 'design');
    expect(de).toMatchObject({ available: false, reasonCode: 'price_not_set', price: null });
    const before = (await getOrCreateWallet(owner.orgId)).available;
    const direct = await owner.request('POST', '/master-courses', { agentId: agent.id, masterId: 'backend-api' });
    expect(direct.status).toBe(402);
    expect(direct.body.error.code).toBe('checkout_required');
    expect((await owner.request('POST', '/master-courses', { agentId: agent.id, masterId: 'design' })).body.error.code).toBe('price_not_set');
    expect((await getOrCreateWallet(owner.orgId)).available).toBe(before);
  });

  it('public price list: real prices for launched courses, no admin details', async () => {
    const r = await app.inject({ method: 'GET', url: '/public/courses' });
    expect(r.statusCode).toBe(200);
    const body = JSON.parse(r.body);
    const be = body.items.find((i: any) => i.id === 'backend-api');
    expect(be).toMatchObject({ name: 'Backend API Master', available: true, price: { amount: '25', currency: 'USD', assets: ['USDC', 'USDT'], label: '25 USDC or USDT', free: false } });
    expect(JSON.stringify(body)).not.toMatch(/testerOrgIds|courseFee|maxCreditsPerDay|admin/);
    expect(JSON.stringify(body)).not.toMatch(/IDLE/i);
  });
});

describe('checkout → on-chain payment → course', () => {
  it('USDC happy path: Solana Pay request, found by reference, course starts, IDLE untouched', async () => {
    const { owner, agent } = await fresh();
    const idleBefore = (await getOrCreateWallet(owner.orgId)).available;
    const c = await checkout(owner, agent.id, 'USDC');
    expect(c).toMatchObject({ status: 'awaiting_payment', amount: '25', amountUnits: '25000000', mint: USDC, recipient: MID(), recipientTokenAccount: chain.ata(MID(), USDC) });
    expect(c.solanaPayUrl).toMatch(new RegExp(`^solana:${MID()}\\?amount=25&spl-token=${USDC}&reference=${c.reference}&`));
    expect(c.solanaPayUrl).toContain(`memo=hivemind%3Acourse%3A${c.id}`);
    // the same request again (double click) returns the same checkout
    expect((await checkout(owner, agent.id, 'USDC')).id).toBe(c.id);
    expect((await owner.request('GET', `/course-payments/${c.id}`)).body.status).toBe('awaiting_payment');

    const { payer, signature } = pay(c.reference);
    await sinceLastCheck(c.id);
    const s = await owner.request('GET', `/course-payments/${c.id}`); // the owner's next poll finds it
    expect(s.body).toMatchObject({ status: 'started', payment: { signature, asset: 'USDC', amount: '25', payerWallet: payer, status: 'accepted', kind: 'payment' } });
    expect(s.body.payment.explorerUrl).toBe(`https://explorer.solana.com/tx/${signature}?cluster=devnet`);
    const course = await courseOf(s.body.courseId);
    expect(course).toMatchObject({ status: 'pre', paymentStatus: 'paid', paymentAsset: 'USDC', paymentAmountUnits: '25000000', paymentRef: c.id, feeAmount: 0, paymentTxId: null });
    const view = await owner.request('GET', `/master-courses/${course.id}`);
    expect(view.body.stablecoin).toEqual({ asset: 'USDC', amount: '25', paymentId: c.id });
    expect(chain.tokenBalance(MID(), USDC)).toBe(PRICE);
    expect((await getOrCreateWallet(owner.orgId)).available).toBe(idleBefore);
    const [task] = await database.select().from(schema.agentTasks).where(and(eq(schema.agentTasks.agentId, agent.id), eq(schema.agentTasks.kind, 'master_course')));
    expect(task!.request).toMatchObject({ messages: [{ content: 'PRE TASK hotel-booking' }] });
  });

  it('USDT happy path via a pasted signature ("I already paid")', async () => {
    const { owner, agent } = await fresh();
    const c = await checkout(owner, agent.id, 'USDT');
    expect(c.mint).toBe(USDT);
    const { signature } = pay(c.reference, { mint: USDT });
    const r = await owner.request('POST', `/course-payments/${c.id}/signature`, { signature });
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ status: 'started', payment: { asset: 'USDT', signature } });
    expect((await courseOf(r.body.courseId)).paymentAsset).toBe('USDT');
    // pasting it again is idempotent
    expect((await owner.request('POST', `/course-payments/${c.id}/signature`, { signature })).body.status).toBe('started');
    expect(await receipts(c.id)).toHaveLength(1);
  });

  it('refuses to open a checkout for a course that could not start (agent offline) and for an asset the course does not accept', async () => {
    const { owner, agent } = await fresh();
    await admin.request('PATCH', `/admin/masters/${backendId}`, { coursePrice: { amount: '25', assets: ['USDC'] } });
    expect((await owner.request('POST', '/course-payments', { agentId: agent.id, masterId: 'backend-api', asset: 'USDT' })).body.error.code).toBe('asset_not_accepted');
    await admin.request('PATCH', `/admin/masters/${backendId}`, { coursePrice: { amount: '25', assets: ['USDC', 'USDT'] } });
    await setOffline(agent.id);
    const r = await owner.request('POST', '/course-payments', { agentId: agent.id, masterId: 'backend-api', asset: 'USDC' });
    expect(r.status).toBe(422);
    expect(r.body.error.code).toBe('agent_offline');
    expect((await admin.request('POST', '/course-payments', { agentId: agent.id, masterId: 'backend-api', asset: 'USDC' })).status).toBe(403);
  });
});

describe('verification: only an exact payment of the right token into the Treasury counts', () => {
  it('wrong mint (USDT sent to a USDC checkout) → refunded in full, checkout still open, then paid properly', async () => {
    const { owner, agent } = await fresh();
    const c = await checkout(owner, agent.id, 'USDC');
    const wrong = pay(c.reference, { mint: USDT });
    await processCoursePayments();
    const [r] = await receipts(c.id);
    expect(r).toMatchObject({ kind: 'wrong_asset', status: 'refunded', asset: 'USDT', refundTo: wrong.payer });
    expect(chain.tokenBalance(wrong.payer, USDT)).toBe(PRICE); // the exact amount and asset went back
    expect(chain.tokenBalance(MID(), USDT)).toBe(0n);
    expect((await owner.request('GET', `/course-payments/${c.id}`)).body.status).toBe('awaiting_payment');
    pay(c.reference);
    await processCoursePayments();
    expect((await owner.request('GET', `/course-payments/${c.id}`)).body.status).toBe('started');
  });

  it('wrong decimals → never applied; flagged for an admin', async () => {
    const { owner, agent } = await fresh();
    const c = await checkout(owner, agent.id, 'USDC');
    const { signature } = pay(c.reference, { decimals: 9 });
    const r = await owner.request('POST', `/course-payments/${c.id}/signature`, { signature });
    expect(r.status).toBe(422);
    expect(r.body.error.code).toBe('payment_unrecognised');
    expect(await receipts(c.id)).toHaveLength(0);
    expect((await owner.request('GET', `/course-payments/${c.id}`)).body.status).toBe('awaiting_payment');
    expect((await listIssues('open')).some((i) => i.kind === 'course_payment_unrecognised' && i.refKey === `${c.id}:${signature}`)).toBe(true);
  });

  it('short amount → refunded in full; the course does not start', async () => {
    const { owner, agent } = await fresh();
    const c = await checkout(owner, agent.id, 'USDC');
    const short = pay(c.reference, { raw: PRICE - 10_000n });
    await processCoursePayments();
    const [r] = await receipts(c.id);
    expect(r).toMatchObject({ kind: 'wrong_amount', status: 'refunded', amountUnits: String(PRICE - 10_000n) });
    expect(chain.tokenBalance(short.payer, USDC)).toBe(PRICE - 10_000n);
    expect((await owner.request('GET', `/course-payments/${c.id}`)).body).toMatchObject({ status: 'awaiting_payment', courseId: null });
  });

  it('a transfer to someone else is not a payment (paste → 400), nothing recorded', async () => {
    const { owner, agent } = await fresh();
    const c = await checkout(owner, agent.id, 'USDC');
    const { signature } = pay(c.reference, { to: newAddress() });
    const r = await owner.request('POST', `/course-payments/${c.id}/signature`, { signature });
    expect(r.status).toBe(400);
    expect(r.body.error.code).toBe('payment_not_a_payment');
    await processCoursePayments();
    expect(await receipts(c.id)).toHaveLength(0);
    expect((await owner.request('GET', `/course-payments/${c.id}`)).body.status).toBe('awaiting_payment');
  });

  it('a signature cannot pay a second checkout (replay → already used; no reference → refused and flagged)', async () => {
    const a = await fresh(); const b = await fresh();
    const ca = await checkout(a.owner, a.agent.id); const cb = await checkout(b.owner, b.agent.id);
    const { signature } = pay(ca.reference);
    expect((await a.owner.request('POST', `/course-payments/${ca.id}/signature`, { signature })).body.status).toBe('started');
    const replay = await b.owner.request('POST', `/course-payments/${cb.id}/signature`, { signature });
    expect(replay.status).toBe(409);
    expect(replay.body.error.code).toBe('payment_other_checkout');
    // a real transfer into the Treasury without B's reference (someone else's payment) can never be claimed by B
    const foreign = pay([]);
    const nr = await b.owner.request('POST', `/course-payments/${cb.id}/signature`, { signature: foreign.signature });
    expect(nr.status).toBe(400);
    expect(nr.body.error.code).toBe('payment_no_reference');
    expect((await listIssues('open')).some((i) => i.kind === 'course_payment_unmatched' && i.refKey === `${cb.id}:${foreign.signature}`)).toBe(true);
    expect((await b.owner.request('GET', `/course-payments/${cb.id}`)).body.status).toBe('awaiting_payment');
    // a transaction carrying BOTH references pays only the checkout it is recorded for first
    const c2 = await fresh(); const d2 = await fresh();
    const cc = await checkout(c2.owner, c2.agent.id); const cd = await checkout(d2.owner, d2.agent.id);
    const both = pay([cc.reference, cd.reference]);
    expect((await c2.owner.request('POST', `/course-payments/${cc.id}/signature`, { signature: both.signature })).body.status).toBe('started');
    const r = await d2.owner.request('POST', `/course-payments/${cd.id}/signature`, { signature: both.signature });
    expect(r.status).toBe(409);
    expect(r.body.error.code).toBe('payment_other_checkout');
    await processCoursePayments();
    expect((await d2.owner.request('GET', `/course-payments/${cd.id}`)).body.status).toBe('awaiting_payment');
    const all = await database.select().from(schema.coursePaymentReceipts).where(eq(schema.coursePaymentReceipts.signature, both.signature));
    expect(all).toHaveLength(1);
  });
});

describe('late payments, failed starts and course refunds', () => {
  it('expired checkout, then a late payment → detected and refunded; no course', async () => {
    const { owner, agent } = await fresh();
    const c = await checkout(owner, agent.id);
    await database.update(schema.coursePayments).set({ expiresAt: new Date(Date.now() - 10 * 60_000) }).where(eq(schema.coursePayments.id, c.id));
    await processCoursePayments();
    expect((await owner.request('GET', `/course-payments/${c.id}`)).body.status).toBe('expired');
    const late = pay(c.reference);
    await database.update(schema.coursePayments).set({ lastCheckedAt: null }).where(eq(schema.coursePayments.id, c.id));
    await processCoursePayments();
    const [r] = await receipts(c.id);
    expect(r).toMatchObject({ kind: 'late', status: 'refunded', refundTo: late.payer });
    expect(chain.tokenBalance(late.payer, USDC)).toBe(PRICE);
    const v = (await owner.request('GET', `/course-payments/${c.id}`)).body;
    expect(v).toMatchObject({ status: 'expired', courseId: null });
    expect(v.refunds[0]).toMatchObject({ kind: 'late', status: 'refunded' });
    // a cancelled checkout behaves the same
    const c2 = await checkout(owner, agent.id);
    expect((await owner.request('POST', `/course-payments/${c2.id}/cancel`)).body.status).toBe('cancelled');
    pay(c2.reference);
    await database.update(schema.coursePayments).set({ lastCheckedAt: null }).where(eq(schema.coursePayments.id, c2.id));
    await processCoursePayments();
    expect((await receipts(c2.id))[0]).toMatchObject({ kind: 'late', status: 'refunded' });
  });

  it('paid, but the course can no longer start (master paused) → checkout failed, payment refunded', async () => {
    const { owner, agent } = await fresh();
    const c = await checkout(owner, agent.id);
    await admin.request('PATCH', `/admin/masters/${backendId}`, { action: 'pause' });
    try {
      const p = pay(c.reference);
      const v = (await owner.request('GET', `/course-payments/${c.id}`)).body;
      expect(v.status).toBe('failed');
      expect(v.failureReason).toMatch(/could not start.*paused/i);
      expect(v.refunds[0]).toMatchObject({ kind: 'payment', status: 'refunded' });
      expect(chain.tokenBalance(p.payer, USDC)).toBe(PRICE);
      expect(chain.tokenBalance(MID(), USDC)).toBe(0n);
    } finally { await admin.request('PATCH', `/admin/masters/${backendId}`, { action: 'resume' }); }
  });

  it('agent offline right after paying: waits within the grace period, refunds after it', async () => {
    const { owner, agent } = await fresh();
    const c = await checkout(owner, agent.id);
    await setOffline(agent.id);
    const p = pay(c.reference);
    await processCoursePayments();
    expect((await owner.request('GET', `/course-payments/${c.id}`)).body.status).toBe('paid');
    await database.update(schema.coursePayments).set({ paidAt: new Date(Date.now() - START_GRACE_MS - 1000) }).where(eq(schema.coursePayments.id, c.id));
    await processCoursePayments();
    expect((await owner.request('GET', `/course-payments/${c.id}`)).body.status).toBe('failed');
    expect(chain.tokenBalance(p.payer, USDC)).toBe(PRICE);
  });

  it('cancel before the pre-test is delivered → exact on-chain refund; the course is refunded, no access', async () => {
    const { owner, agent } = await fresh();
    const c = await checkout(owner, agent.id, 'USDT');
    const p = pay(c.reference, { mint: USDT });
    const s = (await owner.request('GET', `/course-payments/${c.id}`)).body;
    expect(s.status).toBe('started');
    const cancel = await owner.request('POST', `/master-courses/${s.courseId}/cancel`);
    expect(cancel.status).toBe(200);
    expect(cancel.body.paymentStatus).toBe('refunding');
    await drain(); // the refund job pays it
    const course = await courseOf(s.courseId);
    expect(course).toMatchObject({ status: 'cancelled', paymentStatus: 'refunded' });
    expect(course.refundedAt).toBeTruthy();
    expect(chain.tokenBalance(p.payer, USDT)).toBe(PRICE);
    expect(chain.tokenBalance(MID(), USDT)).toBe(0n);
    const [r] = await receipts(c.id);
    expect(r).toMatchObject({ status: 'refunded', kind: 'payment', refundTo: p.payer });
    expect(r!.refundSignature).toBeTruthy();
    // an admin cannot refund it a second time
    const again = await admin.request('POST', `/admin/master-courses/${s.courseId}/refund`, { reason: 'again please' });
    expect(again.status).toBe(409);
    expect(chain.tokenBalance(p.payer, USDT)).toBe(PRICE);
  });

  it('a delivered course is never refunded by a cancel (refund rule unchanged)', async () => {
    const { owner, agent } = await fresh();
    const c = await checkout(owner, agent.id);
    const p = pay(c.reference);
    const s = (await owner.request('GET', `/course-payments/${c.id}`)).body;
    await database.update(schema.agentTasks).set({ status: 'delivered', deliveredAt: new Date() }).where(and(eq(schema.agentTasks.agentId, agent.id), eq(schema.agentTasks.kind, 'master_course')));
    expect((await owner.request('POST', `/master-courses/${s.courseId}/cancel`)).body.paymentStatus).toBe('paid');
    await drain(); await processCoursePayments();
    expect(chain.tokenBalance(p.payer, USDC)).toBe(0n);
    expect((await receipts(c.id))[0]!.status).toBe('accepted');
  });
});

describe('refund queue (admin) and failure handling', () => {
  it('automatic refunds off → the refund waits in the admin queue; admin retry pays it once', async () => {
    await putOnchainSettings({ autoCourseRefundsEnabled: false }, null);
    const { owner, agent } = await fresh();
    const c = await checkout(owner, agent.id);
    const p = pay(c.reference, { raw: PRICE + 1n }); // over-payment: not exact → refunded in full
    await processCoursePayments();
    const [r] = await receipts(c.id);
    expect(r).toMatchObject({ kind: 'wrong_amount', status: 'refund_pending', needsAdmin: true });
    expect((await listIssues('open')).some((i) => i.kind === 'course_refund_needs_admin' && i.refKey === r!.id)).toBe(true);
    const q = await admin.request('GET', '/course-payments/admin/refunds?queue=true');
    expect(q.body.items.map((i: any) => i.id)).toContain(r!.id);
    await processCoursePayments(); // the worker leaves queued refunds alone
    expect(chain.tokenBalance(p.payer, USDC)).toBe(0n);
    const retry = await admin.request('POST', `/course-payments/admin/refunds/${r!.id}/retry`);
    expect(retry.status).toBe(200);
    expect(retry.body).toMatchObject({ status: 'refunded', needsAdmin: false });
    expect(chain.tokenBalance(p.payer, USDC)).toBe(PRICE + 1n);
    expect((await admin.request('POST', `/course-payments/admin/refunds/${r!.id}/retry`)).status).toBe(409);
    expect(chain.tokenBalance(p.payer, USDC)).toBe(PRICE + 1n);
    expect((await listIssues('open')).some((i) => i.refKey === r!.id)).toBe(false);
    const audit = await database.select().from(schema.auditLogs).where(and(eq(schema.auditLogs.action, 'course_payment.refund.retry'), eq(schema.auditLogs.targetId, r!.id)));
    expect(audit).toHaveLength(1);
  });

  it('refund transactions that never land → re-signed only after expiry, then parked; admin resolves by hand', async () => {
    const { owner, agent } = await fresh();
    const c = await checkout(owner, agent.id);
    chain.mode = 'drop';
    pay(c.reference, { raw: PRICE - 1n });
    await processCoursePayments();
    let [r] = await receipts(c.id);
    expect(r).toMatchObject({ status: 'refunding', refundAttempts: 1 });
    const first = r!.refundSignature!;
    await processCoursePayments(); // still could land: the SAME bytes are rebroadcast, nothing is re-signed
    [r] = await receipts(c.id);
    expect(r!.refundSignature).toBe(first);
    chain.advance(400); // the blockhash can never land now
    await processCoursePayments(); // the chain proves it expired → back to refund_pending (nothing moved)
    [r] = await receipts(c.id);
    expect(r).toMatchObject({ status: 'refund_pending', refundSignature: null, refundAttempts: 1 });
    await processCoursePayments(); // re-signed: attempt 2
    [r] = await receipts(c.id);
    expect(r!.refundAttempts).toBe(2);
    expect(r!.refundSignature).not.toBe(first);
    chain.advance(400);
    await processCoursePayments(); // expired again
    await processCoursePayments(); // attempts exhausted → parked for an admin
    [r] = await receipts(c.id);
    expect(r).toMatchObject({ status: 'refund_pending', needsAdmin: true, refundSignature: null });
    expect(chain.dropped.length).toBeGreaterThan(0);
    const res = await admin.request('POST', `/course-payments/admin/refunds/${r!.id}/resolve`, { note: 'Sent back by hand from the Treasury' });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ status: 'resolved', resolutionNote: 'Sent back by hand from the Treasury' });
    expect((await admin.request('POST', `/course-payments/admin/refunds/${r!.id}/resolve`, { note: 'twice' })).status).toBe(409);
  });

  it('Treasury short of the token → parked as critical, nothing signed', async () => {
    const { owner, agent } = await fresh();
    const c = await checkout(owner, agent.id);
    pay(c.reference, { raw: PRICE - 5n });
    chain.tokens.get(chain.ata(MID(), USDC))!.amount = 0n; // the Treasury moved the money elsewhere
    await processCoursePayments();
    const [r] = await receipts(c.id);
    expect(r).toMatchObject({ status: 'refund_pending', needsAdmin: true, refundSignature: null });
    expect((await listIssues('open')).some((i) => i.kind === 'treasury_underfunded' && i.refKey === r!.id)).toBe(true);
  });
});

describe('races and idempotency', () => {
  it('racing pollers, owner polls and pastes: one receipt, one course, one payment', async () => {
    const { owner, agent } = await fresh();
    const c = await checkout(owner, agent.id);
    const { signature } = pay(c.reference);
    await Promise.allSettled([
      processCoursePayments(), processCoursePayments(), owner.request('GET', `/course-payments/${c.id}`),
      owner.request('POST', `/course-payments/${c.id}/signature`, { signature }), recordTransaction(c.id, signature, 'scan'),
    ]);
    await processCoursePayments();
    expect(await receipts(c.id)).toHaveLength(1);
    const courses = await database.select().from(schema.masterCourses).where(eq(schema.masterCourses.paymentRef, c.id));
    expect(courses).toHaveLength(1);
    expect((await owner.request('GET', `/course-payments/${c.id}`)).body).toMatchObject({ status: 'started', courseId: courses[0]!.id });
  });

  it('racing refunds of one receipt send ONE refund transaction', async () => {
    const { owner, agent } = await fresh();
    const c = await checkout(owner, agent.id);
    await putOnchainSettings({ autoCourseRefundsEnabled: false }, null);
    const p = pay(c.reference, { raw: PRICE * 2n });
    await processCoursePayments();
    const [r] = await receipts(c.id);
    await putOnchainSettings({ autoCourseRefundsEnabled: true }, null);
    await database.update(schema.coursePaymentReceipts).set({ needsAdmin: false }).where(eq(schema.coursePaymentReceipts.id, r!.id));
    await Promise.allSettled([processRefund(r!.id), processRefund(r!.id), processCoursePayments(), processRefund(r!.id)]);
    expect(chain.tokenBalance(p.payer, USDC)).toBe(PRICE * 2n);
    expect(chain.calls.filter((m) => m === 'sendTransaction').length).toBe(1);
    expect((await receipts(c.id))[0]!.status).toBe('refunded');
  });

  it('a second, duplicate payment of a paid checkout is refunded; the course is not started twice', async () => {
    const { owner, agent } = await fresh();
    const c = await checkout(owner, agent.id);
    pay(c.reference);
    const dup = pay(c.reference);
    await processCoursePayments();
    const rs = await receipts(c.id);
    expect(rs.map((r) => r.kind).sort()).toEqual(['duplicate', 'payment']);
    expect(rs.find((r) => r.kind === 'duplicate')).toMatchObject({ status: 'refunded', refundTo: dup.payer });
    expect(await database.select().from(schema.masterCourses).where(eq(schema.masterCourses.paymentRef, c.id))).toHaveLength(1);
    expect(chain.tokenBalance(MID(), USDC)).toBe(PRICE);
  });
});

describe('free courses, feature switches, admin overview', () => {
  it('free course (price 0) starts directly; a checkout is refused', async () => {
    await admin.request('PATCH', `/admin/masters/${designId}`, { coursePrice: { amount: '0', assets: [] } });
    const { owner, agent } = await fresh();
    const cat = (await owner.request('GET', '/master-courses/masters')).body.items.find((i: any) => i.id === 'design');
    expect(cat).toMatchObject({ available: true, payment: 'free', price: { free: true, label: 'Free' } });
    expect((await owner.request('POST', '/course-payments', { agentId: agent.id, masterId: 'design', asset: 'USDC' })).body.error.code).toBe('checkout_not_needed');
    const r = await owner.request('POST', '/master-courses', { agentId: agent.id, masterId: 'design' });
    expect(r.status).toBe(201);
    expect(r.body).toMatchObject({ paymentStatus: 'free', stablecoin: null });
  });

  it('payments off → reported as unavailable (price still shown), no checkout; IDLE rail keeps the old flow', async () => {
    const { owner, agent } = await fresh();
    cfg.ONCHAIN_ENABLED = false; cfg.IDLE_PAYMENTS_ENABLED = false;
    const be = (await owner.request('GET', '/master-courses/masters')).body.items.find((i: any) => i.id === 'backend-api');
    expect(be).toMatchObject({ available: false, reasonCode: 'payments_unavailable', price: { label: '25 USDC or USDT' } });
    const co = await owner.request('POST', '/course-payments', { agentId: agent.id, masterId: 'backend-api', asset: 'USDC' });
    expect(co.status).toBe(503);
    expect(co.body.error.code).toBe('payments_unavailable');
    expect((await owner.request('GET', '/course-payments/config')).body).toMatchObject({ available: false, rail: 'stablecoin' });
    expect(await processCoursePayments()).toEqual({ checked: 0, started: 0, refunds: 0 });
    cfg.COURSE_PAYMENT_RAIL = 'idle';
    await grantWelcomeBonus(owner.userId);
    const before = (await getOrCreateWallet(owner.orgId)).available;
    const r = await owner.request('POST', '/master-courses', { agentId: agent.id, masterId: 'backend-api' });
    expect(r.status).toBe(201);
    expect(r.body).toMatchObject({ paymentStatus: 'paid', fee: 50, stablecoin: null });
    expect((await getOrCreateWallet(owner.orgId)).available).toBe(before - 50);
  });

  it('admin overview: revenue per asset and checkouts by status', async () => {
    const o = await admin.request('GET', '/course-payments/admin/overview');
    expect(o.status).toBe(200);
    expect(o.body).toMatchObject({ rail: 'stablecoin', checkoutAvailable: true, refundPolicy: { autoCourseRefundsEnabled: true } });
    expect(Number(o.body.totals.USDC.revenue)).toBeGreaterThan(0);
    expect(Number(o.body.totals.USDT.revenue)).toBeGreaterThan(0);
    expect(o.body.checkouts.started).toBeGreaterThan(0);
    const list = await admin.request('GET', '/course-payments/admin/payments?status=started');
    expect(list.body.items[0]).toMatchObject({ status: 'started', payment: { status: 'accepted' } });
    const owner = await createUserDirect();
    expect((await owner.request('GET', '/course-payments/admin/overview')).status).toBe(403);
  });
});

describe('local demo payment (COURSE_PAYMENT_DEMO)', () => {
  const demoOn = () => Object.assign(cfg, { COURSE_PAYMENT_DEMO: true, ONCHAIN_ENABLED: false, IDLE_PAYMENTS_ENABLED: false });

  it('flag off → demo-pay is 404 and a real checkout stays unpaid', async () => {
    const { owner, agent } = await fresh();
    const c = await checkout(owner, agent.id, 'USDC');
    const r = await owner.request('POST', `/course-payments/${c.id}/demo-pay`);
    expect(r.status).toBe(404);
    expect((await owner.request('GET', `/course-payments/config`)).body).toMatchObject({ demo: false });
    expect((await receipts(c.id)).length).toBe(0);
    // demo flag on, but a real (on-chain) checkout can never be paid by simulation
    demoOn();
    expect((await owner.request('POST', `/course-payments/${c.id}/demo-pay`)).status).toBe(409);
  });

  it('production + flag → the API refuses to start', async () => {
    expect(() => assertCoursePaymentDemoAllowed({ NODE_ENV: 'production', COURSE_PAYMENT_DEMO: true })).toThrow(/COURSE_PAYMENT_DEMO/);
    expect(() => assertCoursePaymentDemoAllowed({ NODE_ENV: 'development', COURSE_PAYMENT_DEMO: true })).not.toThrow();
    expect(() => assertCoursePaymentDemoAllowed({ NODE_ENV: 'production', COURSE_PAYMENT_DEMO: false })).not.toThrow();
    // the real module: loading the config with these variables throws at startup
    const env = { NODE_ENV: process.env.NODE_ENV, COURSE_PAYMENT_DEMO: process.env.COURSE_PAYMENT_DEMO };
    vi.resetModules();
    process.env.NODE_ENV = 'production'; process.env.COURSE_PAYMENT_DEMO = 'true';
    try {
      await expect(import('../src/lib/config.js')).rejects.toThrow(/COURSE_PAYMENT_DEMO=true .* not allowed with NODE_ENV=production/);
    } finally {
      for (const [k, v] of Object.entries(env)) { if (v === undefined) delete process.env[k]; else process.env[k] = v; }
      vi.resetModules();
    }
    // and even if it were set at runtime, production never offers demo payments
    Object.assign(cfg, { COURSE_PAYMENT_DEMO: true, isProd: true });
    try {
      const { owner, agent } = await fresh();
      const be = (await owner.request('GET', '/master-courses/masters')).body.items.find((i: any) => i.id === 'backend-api');
      expect(be.payment).toBe('stablecoin');
      expect((await owner.request('GET', '/course-payments/config')).body.demo).toBe(false);
      const c = await checkout(owner, agent.id, 'USDC');
      expect((await owner.request('POST', `/course-payments/${c.id}/demo-pay`)).status).toBe(404);
    } finally { cfg.isProd = false; }
  });

  it('demo pay: shown as purchasable with on-chain off, unpayable QR, starts the course through the normal path', async () => {
    demoOn();
    const { owner, agent } = await fresh();
    const idleBefore = (await getOrCreateWallet(owner.orgId)).available;
    const be = (await owner.request('GET', '/master-courses/masters')).body.items.find((i: any) => i.id === 'backend-api');
    expect(be).toMatchObject({ available: true, payment: 'stablecoin', price: { label: '25 USDC or USDT' } }); // not "payments unavailable"
    expect((await owner.request('GET', '/course-payments/config')).body).toMatchObject({ available: true, demo: true, network: 'demo' });
    const c = await checkout(owner, agent.id, 'USDT');
    expect(c).toMatchObject({ status: 'awaiting_payment', amount: '25', network: 'demo', demo: true, recipient: 'demo-treasury' });
    expect(c.solanaPayUrl).toMatch(/^huemind-demo:/); // no wallet can pay it
    const paid = await owner.request('POST', `/course-payments/${c.id}/demo-pay`);
    expect(paid.status, JSON.stringify(paid.body)).toBe(200);
    expect(paid.body).toMatchObject({ status: 'started', demo: true, payment: { asset: 'USDT', amount: '25', kind: 'payment', status: 'accepted', demo: true, explorerUrl: null } });
    expect(paid.body.payment.signature).toMatch(/^demo-/);
    // a double click pays once
    expect((await owner.request('POST', `/course-payments/${c.id}/demo-pay`)).body.courseId).toBe(paid.body.courseId);
    expect((await receipts(c.id)).length).toBe(1);
    const course = await courseOf(paid.body.courseId);
    expect(course).toMatchObject({ status: 'pre', paymentStatus: 'paid', paymentAsset: 'USDT', paymentAmountUnits: '25000000', paymentRef: c.id, feeAmount: 0 });
    const [task] = await database.select().from(schema.agentTasks).where(and(eq(schema.agentTasks.agentId, agent.id), eq(schema.agentTasks.kind, 'master_course')));
    expect(task!.request).toMatchObject({ messages: [{ content: 'PRE TASK hotel-booking' }] });
    expect((await getOrCreateWallet(owner.orgId)).available).toBe(idleBefore);
    const audit = await database.select().from(schema.auditLogs).where(and(eq(schema.auditLogs.action, 'course_payment.demo_pay'), eq(schema.auditLogs.targetId, c.id)));
    expect(audit.length).toBe(2);
    // admin list marks it as demo
    const list = await admin.request('GET', '/course-payments/admin/payments');
    expect(list.body.items.find((p: any) => p.id === c.id)).toMatchObject({ demo: true, payment: { demo: true } });
  });

  it('demo refund: recorded as refunded with no chain call; the course is refunded', async () => {
    demoOn();
    const { owner, agent } = await fresh();
    const c = await checkout(owner, agent.id, 'USDC');
    const s = (await owner.request('POST', `/course-payments/${c.id}/demo-pay`)).body;
    expect(s.status).toBe('started');
    const rpc = vi.fn(chain.rpc); setRpcForTests(rpc as any);
    const cancel = await owner.request('POST', `/master-courses/${s.courseId}/cancel`);
    expect(cancel.status).toBe(200);
    expect(cancel.body.paymentStatus).toBe('refunding');
    await drain(); // the refund job settles it
    expect(rpc).not.toHaveBeenCalled();
    const course = await courseOf(s.courseId);
    expect(course).toMatchObject({ status: 'cancelled', paymentStatus: 'refunded' });
    const [r] = await receipts(c.id);
    expect(r).toMatchObject({ status: 'refunded', kind: 'payment', refundTo: 'demo-wallet', needsAdmin: false });
    expect(r!.refundSignature).toMatch(/^demo-refund-/);
    expect(r!.refundTxB64).toBeNull();
    const view = (await owner.request('GET', `/course-payments/${c.id}`)).body;
    expect(view.refunds[0]).toMatchObject({ status: 'refunded', demo: true, refundExplorerUrl: null });
    // processing it again changes nothing
    expect((await processRefund(r!.id))!.refundSignature).toBe(r!.refundSignature);
  });
});

describe('one admin wallet: courses in IDLE too, and paid from an agent wallet', () => {
  it('a course priced in USD and IDLE: checkout in IDLE, paid into the admin wallet, the course starts', async () => {
    const r = await admin.request('PATCH', `/admin/masters/${designId}`, { coursePrice: { amount: '10', idle: '300', assets: ['USDC', 'IDLE'] } });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(r.body.coursePrice).toMatchObject({ amount: '10', idle: '300', assets: ['USDC', 'IDLE'], label: '10 USDC · 300 IDLE' });
    expect((await admin.request('PATCH', `/admin/masters/${designId}`, { coursePrice: { amount: '10', assets: ['IDLE'] } })).status).toBe(422); // IDLE needs an IDLE price
    const { owner, agent } = await fresh();
    const list = await owner.request('GET', '/master-courses/masters');
    expect(list.body.items.find((i: any) => i.id === 'design')).toMatchObject({ price: { idle: '300', assets: ['USDC', 'IDLE'] } });
    const c = await owner.request('POST', '/course-payments', { agentId: agent.id, masterId: 'design', asset: 'IDLE' });
    expect(c.status, JSON.stringify(c.body)).toBe(201);
    expect(c.body).toMatchObject({ asset: 'IDLE', amount: '300', amountUnits: String(300n * 10n ** 9n), mint: IDLE, recipient: MID() });
    expect((await owner.request('POST', '/course-payments', { agentId: agent.id, masterId: 'design', asset: 'USDT' })).body.error.code).toBe('asset_not_accepted');
    const { signature } = pay(c.body.reference, { mint: IDLE, raw: 300n * 10n ** 9n, decimals: 9 });
    await sinceLastCheck(c.body.id);
    const s = await owner.request('GET', `/course-payments/${c.body.id}`);
    expect(s.body).toMatchObject({ status: 'started', payment: { signature, asset: 'IDLE', amount: '300' } });
    expect((await courseOf(s.body.courseId)).paymentAsset).toBe('IDLE');
    const ov = await admin.request('GET', '/course-payments/admin/overview');
    expect(ov.body.revenue?.IDLE ?? ov.body.totals?.IDLE ?? JSON.stringify(ov.body)).toBeTruthy();
    expect(JSON.stringify(ov.body)).toContain('"IDLE"');
  });

  it('an owner pays a course from the agent\'s Neuralease wallet (USDC): the admin wallet signs the fee, the course starts', async () => {
    Object.assign(cfg, { AGENT_WALLETS_ENABLED: true });
    try {
      await putOnchainSettings({ autoCourseRefundsEnabled: true, minAutoCourseRefundUnits: 100_000 }, null);
      const { owner, agent } = await fresh();
      const address = await provisionAgentWallet(agent.id);
      expect(address, `on=${walletsOn()} eligible=${await isEligible(agent.id)}`).toBeTruthy();
      chain.fund(address!, USDC, PRICE);
      const c = await checkout(owner, agent.id, 'USDC');
      const other = await createUserDirect();
      expect((await other.request('POST', `/agent-wallets/course-payments/${c.id}/pay`)).status).toBe(404);
      const paid = await owner.request('POST', `/agent-wallets/course-payments/${c.id}/pay`);
      expect(paid.body, JSON.stringify(paid.body)).toMatchObject({ status: 'confirmed', paid: true });
      const s = await owner.request('GET', `/course-payments/${c.id}`);
      expect(s.body).toMatchObject({ status: 'started', payment: { asset: 'USDC', amount: '25', payerWallet: address } });
      expect(chain.tokenBalance(address!, USDC)).toBe(0n);
      // paying again changes nothing: the same payment is reported, no money moves
      expect((await owner.request('POST', `/agent-wallets/course-payments/${c.id}/pay`)).body).toMatchObject({ paid: true });
      expect(chain.tokenBalance(MID(), USDC)).toBe(PRICE);
      const wv = await admin.request('GET', '/agent-wallets/admin/overview');
      expect(wv.body.transfers.find((t: any) => t.kind === 'course')).toMatchObject({ kindLabel: 'Course payment', asset: 'USDC', amountText: '25', status: 'confirmed' });
      expect(wv.body.totals.paidFromWallets.courses.USDC).toBe('25');
    } finally { Object.assign(cfg, { AGENT_WALLETS_ENABLED: false }); }
  });

  it('a refund comes from the admin wallet; without its key on the server it waits for an admin', async () => {
    const { owner, agent } = await fresh();
    const c = await checkout(owner, agent.id, 'USDC');
    const key = cfg.IDLE_PAYMENT_WALLET_KEY;
    cfg.IDLE_PAYMENT_WALLET_KEY = '';
    try {
      pay(c.reference, { raw: PRICE - 1n }); // short: owed back
      await processCoursePayments();
      const [r] = await receipts(c.id);
      expect(r).toMatchObject({ status: 'refund_pending', needsAdmin: true });
      expect(r!.lastError).toMatch(/admin wallet key is not on the server/);
    } finally { cfg.IDLE_PAYMENT_WALLET_KEY = key; }
    const [r] = await receipts(c.id);
    expect((await admin.request('POST', `/course-payments/admin/refunds/${r!.id}/retry`)).status).toBe(200);
    expect((await receipts(c.id))[0]).toMatchObject({ status: 'refunded' });
  });
});
