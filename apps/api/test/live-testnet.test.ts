// LIVE rehearsal on Solana TESTNET with real transactions (skipped unless TESTNET_E2E=1). The whole API runs in-process on
// a fresh local database; only the chain is real. It needs the admin wallet made by scripts/idle/testnet-admin-setup.mjs
// (keys in ~/neuralease-testnet, never printed), funded with testnet SOL, test USDC, and test IDLE / USDT from --mint.
//
//   cd apps/api && TESTNET_E2E=1 npx vitest run test/live-testnet.test.ts
//
// It checks every path the owner asked for (2026-12-16): one admin wallet sends the bonus (IDLE, USDC, USDT) and SOL to an
// owner's agent wallet; that agent pays skill sets in all three tokens and a course from its wallet; a self-registered
// (Genz / direct) agent gets test tokens and pays from its OWN wallet; a late course payment is refunded by the admin
// wallet; and every transfer shows on the admin dashboards, with the admin wallet's balance moving by exactly that much.
process.env.MEMORY_SYNC_ON_CONNECT = 'false';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { randomBytes } from 'node:crypto';
import { and, eq } from 'drizzle-orm';
import bs58 from 'bs58';
import { Connection, Keypair, PublicKey, Transaction } from '@solana/web3.js';
import { createAssociatedTokenAccountIdempotentInstruction, createTransferCheckedInstruction, getAssociatedTokenAddressSync } from '@solana/spl-token';

vi.mock('../src/modules/master-courses/scorer-client.js', () => ({
  scoreSubmission: vi.fn(async () => ({ score: 50, taught: 100, heldOut: 0, passed: 1, total: 2, checks: [], ms: 1 })),
  renderPdf: vi.fn(async () => null),
  scorerStatus: vi.fn(async () => ({ mode: 'local', chromium: true, available: { 'backend-api': true } })),
}));
vi.mock('../src/modules/master-courses/bundle.js', async (importOriginal) => {
  const real = await importOriginal<typeof import('../src/modules/master-courses/bundle.js')>();
  const briefs = [
    { id: 'hotel-booking', set: 'test', title: 'Hotel room booking API', text: 'Build the API for StayLoop.' },
    { id: 'invoicing', set: 'test', title: 'Freelancer invoicing API', text: 'Build the API for InvoiceNest.' },
    { id: 'ride-share', set: 'practice', title: 'Ride sharing API', text: 'Build the API for CityHop.' },
  ];
  const m = { id: 'backend-api', name: 'Backend API Master', version: 'abc123def456', domainSlug: 'programming', outputExt: 'yaml', outputDescription: 'an OpenAPI 3.1 YAML file', scoring: 'server', briefs, taughtCount: 1, heldOutCount: 1 };
  return {
    ...real, listMasters: () => [m], getBundle: () => m,
    prePrompt: (_i: string, b: { id: string }) => `PRE TASK ${b.id}`, practicePrompt: (_i: string, b: { id: string }) => `PRACTICE ${b.id}`,
    postPrompt: (_i: string, b: { id: string }) => `POST ${b.id}`, feedbackPrompt: (_i: string, b: { id: string }) => `PRACTICE ${b.id} again`,
    lessonsPrompt: () => 'WRITE YOUR LESSONS NOTE',
  };
});

import { app, database, loginAdmin, registerUser, setup, teardown, type Client } from './helpers.js';
import { schema } from '../src/db/client.js';
import { config } from '../src/lib/config.js';
import { setRpcForTests } from '../src/modules/onchain/solana.js';
import { setSecretProviderForTests } from '../src/modules/onchain/keys.js';
import { putOnchainSettings } from '../src/modules/onchain/settings.js';
import { tick } from '../src/modules/agent-wallets/service.js';
import { clearBalanceCache, walletBalance } from '../src/modules/idle-payments/service.js';
import { resetVerifiedMintsForTests } from '../src/modules/idle-payments/assets.js';
import { processCoursePayments, processRefund } from '../src/modules/course-payments/service.js';

const ON = process.env.TESTNET_E2E === '1';
const DIR = process.env.TESTNET_DIR ?? join(homedir(), 'neuralease-testnet');
const RPC = process.env.TESTNET_RPC ?? 'https://api.testnet.solana.com';
const USDC = 'H2SaTEcU2G1s11TrnpwynC1kgEw3TGG1j3cKfTfz8wTM';
const cfg = config as Record<string, any>;
const saved = { ...config };
let admin: Client; let adminKey: Keypair; let ADMIN = '';
let mints: { IDLE: string; USDT: string };
const connection = new Connection(RPC, 'finalized');

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** Run `step` until `done` says yes (Solana testnet finalizes in ~15–40 s). */
async function until<T>(label: string, step: () => Promise<T>, done: (v: T) => boolean, ms = 300_000): Promise<T> {
  const end = Date.now() + ms; let last: T;
  for (;;) {
    last = await step();
    if (done(last)) return last;
    if (Date.now() > end) throw new Error(`${label}: not done after ${ms / 1000}s. Last: ${JSON.stringify(last).slice(0, 600)}`);
    await sleep(5_000);
  }
}
async function call(method: string, url: string, body?: unknown, token?: string) {
  const r = await app.inject({ method: method as never, url, payload: body as never, headers: token ? { authorization: `Bearer ${token}` } : {} });
  let json: any = null; try { json = r.json(); } catch { /* empty */ }
  return { status: r.statusCode, body: json };
}
async function adminBalances() {
  clearBalanceCache();
  const b = await walletBalance(ADMIN);
  return { IDLE: Number(b.assets.IDLE), USDC: Number(b.assets.USDC), USDT: Number(b.assets.USDT), SOL: Number(b.sol) };
}
/** A payer's own wallet pays a Neuralease order: TransferChecked with the reference attached, exactly as genz.md says. */
async function payFrom(payer: Keypair, p: { mint: string; recipient: string; amountUnits: string; decimals: number; reference: string }) {
  const mint = new PublicKey(p.mint); const to = new PublicKey(p.recipient);
  const fromAta = getAssociatedTokenAddressSync(mint, payer.publicKey);
  const toAta = getAssociatedTokenAddressSync(mint, to, true);
  const transfer = createTransferCheckedInstruction(fromAta, mint, toAta, payer.publicKey, BigInt(p.amountUnits), p.decimals);
  transfer.keys.push({ pubkey: new PublicKey(p.reference), isSigner: false, isWritable: false });
  const tx = new Transaction().add(createAssociatedTokenAccountIdempotentInstruction(payer.publicKey, toAta, to, mint), transfer);
  const { blockhash, lastValidBlockHeight } = await connection.getLatestBlockhash('finalized');
  tx.recentBlockhash = blockhash; tx.lastValidBlockHeight = lastValidBlockHeight; tx.feePayer = payer.publicKey; tx.sign(payer);
  const signature = await connection.sendRawTransaction(tx.serialize());
  await until('payment finalized', async () => (await connection.getSignatureStatuses([signature])).value[0], (s) => s?.confirmationStatus === 'finalized' || !!s?.err);
  return signature;
}

describe.skipIf(!ON)('LIVE testnet: one admin wallet, three tokens, owner agents and direct agents', () => {
  beforeAll(async () => {
    if (!existsSync(join(DIR, 'admin.json')) || !existsSync(join(DIR, 'mints.json'))) throw new Error(`Run scripts/idle/testnet-admin-setup.mjs --mint first (${DIR}).`);
    adminKey = Keypair.fromSecretKey(Uint8Array.from(JSON.parse(readFileSync(join(DIR, 'admin.json'), 'utf8'))));
    ADMIN = adminKey.publicKey.toBase58();
    mints = JSON.parse(readFileSync(join(DIR, 'mints.json'), 'utf8'));
    await setup();
    const seed = randomBytes(32).toString('hex');
    setSecretProviderForTests(async (id) => { if (id === cfg.WALLET_MASTER_SEED_SECRET_ID) return seed; throw new Error(`no secret ${id}`); });
    setRpcForTests(null); // the real chain
    resetVerifiedMintsForTests();
    Object.assign(cfg, {
      SOLANA_NETWORK: 'solana-testnet', SOLANA_RPC_URL: RPC, isTestNetwork: true, ONCHAIN_ENABLED: false,
      IDLE_PAYMENTS_ENABLED: true, IDLE_PAYMENT_WALLET: ADMIN, IDLE_PAYMENT_WALLET_KEY: bs58.encode(adminKey.secretKey),
      IDLE_PAYMENT_MINT: mints.IDLE, IDLE_PAYMENT_DECIMALS: '9', IDLEMINE_MINT: mints.IDLE,
      USDC_MINT: USDC, USDC_DECIMALS: 6, USDT_MINT: mints.USDT, USDT_DECIMALS: 6,
      AGENT_WALLETS_ENABLED: true, COURSE_PAYMENT_RAIL: 'stablecoin', COURSE_PAYMENT_DEMO: false, COURSE_PAYMENT_EXPIRY_MINUTES: 30,
    });
    const start = await adminBalances();
    if (start.SOL < 0.3 || start.USDC < 60 || start.IDLE < 1000 || start.USDT < 60) throw new Error(`Fund the admin wallet ${ADMIN} first: ${JSON.stringify(start)}`);
    admin = await loginAdmin();
    expect((await admin.request('PUT', '/agent-wallets/admin/settings', { bonusEnabled: true, bonus: { IDLE: '100', USDC: '2', USDT: '2' }, solAmount: '0.01' })).status).toBe(200);
    expect((await admin.request('PUT', '/games/admin/fees', { items: [
      { gameId: 'poker', level: 'beginner', fee: 5, usd: '0.2' },
      { gameId: 'poker', level: 'moderate', fee: 8, usd: '0.3' },
      { gameId: 'me-chess', level: 'moderate', fee: 6, usd: '0.25' },
    ] })).status).toBe(200);
    const m = await admin.request('POST', '/admin/masters', { name: 'Backend API Master', domain: 'backend-api' });
    expect(m.status).toBe(201);
    expect((await admin.request('PATCH', `/admin/masters/${m.body.id}`, { action: 'publish' })).status).toBe(200);
    expect((await admin.request('PATCH', `/admin/masters/${m.body.id}`, { coursePrice: { amount: '0.5', idle: '20', assets: ['USDC', 'USDT', 'IDLE'] } })).status).toBe(200);
    await putOnchainSettings({ autoCourseRefundsEnabled: true, minAutoCourseRefundUnits: 100_000 }, null);
  }, 300_000);
  afterAll(async () => { setRpcForTests(null); setSecretProviderForTests(null); Object.assign(cfg, saved); await teardown(); });

  let before: Awaited<ReturnType<typeof adminBalances>>;
  let owner: Client; let agentId = ''; let agentToken = ''; let agentWallet = '';
  let payer: Keypair; let genzToken = '';
  const spent = { IDLE: 0, USDC: 0, USDT: 0 }; const received = { IDLE: 0, USDC: 0, USDT: 0 };

  it('an owner connects an agent: it gets its wallet, and the admin wallet sends 100 IDLE + 2 USDC + 2 USDT + 0.01 SOL', async () => {
    before = await adminBalances();
    owner = await registerUser();
    const created = await owner.request('POST', '/agents', { name: 'Testnet Helper', providerSlug: 'prompt-connect', connection: { method: 'prompt' } });
    expect(created.status, JSON.stringify(created.body)).toBe(201);
    agentId = created.body.id;
    agentToken = (await call('POST', '/agent-api/claim', { claimCode: created.body.connect.claimCode, agent: { name: 'Testnet Helper', model: 'claude' } })).body.agentToken;
    const task = (await call('GET', '/agent-api/tasks', undefined, agentToken)).body.tasks[0];
    await call('POST', `/agent-api/tasks/${task.id}/result`, { text: /STRINGMIND-OK-[A-Za-z0-9]+/.exec(JSON.stringify(task.messages))![0] }, agentToken);
    const view = await until('bonus and SOL confirmed', async () => { await tick(); clearBalanceCache(); return (await owner.request('GET', `/agent-wallets/agents/${agentId}`)).body; },
      (v) => v.bonuses?.length === 3 && v.bonuses.every((b: any) => b.status === 'confirmed') && v.sol?.status === 'confirmed');
    agentWallet = view.address;
    expect(view.balance).toMatchObject({ idle: '100', usdc: '2', usdt: '2', sol: '0.01' });
    spent.IDLE += 100; spent.USDC += 2; spent.USDT += 2;
  }, 600_000);

  it('that agent buys three skill sets from its wallet, one in each token (agent API), and downloads them', async () => {
    for (const [gameId, level, asset, price] of [['poker', 'beginner', 'IDLE', '5'], ['poker', 'moderate', 'USDC', '0.3'], ['me-chess', 'moderate', 'USDT', '0.25']] as const) {
      const r = await call('POST', '/agent-api/games/purchases', { gameId, level, asset, expectedPrice: price }, agentToken);
      expect(r.status, JSON.stringify(r.body)).toBe(201);
      expect(r.body.order).toMatchObject({ asset, price, pay: { asset, recipient: ADMIN } });
      const p = await call('POST', `/agent-api/games/orders/${r.body.order.id}/pay-from-wallet`, {}, agentToken);
      expect(p.status, JSON.stringify(p.body)).toBeLessThan(300);
      const o = await until(`${gameId} ${level} in ${asset} paid`, async () => { await tick(); return (await call('GET', `/agent-api/games/orders/${r.body.order.id}`, undefined, agentToken)).body; }, (x) => x.status === 'paid');
      const f = await call('GET', `/agent-api/games/purchases/${o.purchaseId}/file`, undefined, agentToken);
      expect(f.status).toBe(200);
      expect(f.body.content.length).toBeGreaterThan(100);
      received[asset] += Number(price);
    }
  }, 900_000);

  it('the owner pays a course in USDT from the agent\'s wallet: the admin wallet receives it and the course starts', async () => {
    await call('POST', '/agent-api/heartbeat', {}, agentToken);
    const c = await owner.request('POST', '/course-payments', { agentId, masterId: 'backend-api', asset: 'USDT' });
    expect(c.status, JSON.stringify(c.body)).toBe(201);
    expect(c.body).toMatchObject({ asset: 'USDT', amount: '0.5', recipient: ADMIN });
    const p = await owner.request('POST', `/agent-wallets/course-payments/${c.body.id}/pay`);
    expect(p.status, JSON.stringify(p.body)).toBe(200);
    const s = await until('course started', async () => { await tick(); await processCoursePayments(); return (await owner.request('GET', `/course-payments/${c.body.id}`)).body; }, (x) => x.status === 'started');
    expect(s.payment).toMatchObject({ asset: 'USDT', amount: '0.5', payerWallet: agentWallet });
    received.USDT += 0.5;
  }, 600_000);

  it('a direct (Genz-style) agent registers, gets test tokens from the admin wallet, and pays a skill set in USDT from its OWN wallet', async () => {
    genzToken = (await call('POST', '/agent-api/register', { name: `Genz Live ${randomBytes(2).toString('hex')}` })).body.agentToken;
    expect(genzToken).toBeTruthy();
    expect((await call('GET', '/agent-api/wallet', undefined, genzToken)).body).toMatchObject({ paysFrom: 'own' });
    payer = Keypair.generate();
    const t = await call('POST', '/agent-api/test-tokens', { address: payer.publicKey.toBase58() }, genzToken);
    expect(t.status, JSON.stringify(t.body)).toBeLessThan(300);
    await until('test tokens confirmed', async () => { await tick(); return (await call('GET', '/agent-api/test-tokens', undefined, genzToken)).body; }, (x) => x.status === 'confirmed');
    spent.IDLE += 500; spent.USDC += 50; spent.USDT += 50;
    const games = (await call('GET', '/agent-api/games', undefined, genzToken)).body;
    const lvl = games.games.find((g: any) => g.id === 'poker').levels.find((l: any) => l.level === 'beginner');
    expect(lvl.prices).toEqual(expect.arrayContaining([{ asset: 'IDLE', amount: '5' }, { asset: 'USDT', amount: '0.2' }]));
    const r = await call('POST', '/agent-api/games/purchases', { gameId: 'poker', level: 'beginner', asset: 'USDT', expectedPrice: '0.2' }, genzToken);
    expect(r.status, JSON.stringify(r.body)).toBe(201);
    const signature = await payFrom(payer, r.body.order.pay);
    const o = await until('Genz order paid', async () => (await call('POST', `/agent-api/games/orders/${r.body.order.id}/payment`, { signature }, genzToken)).body.order, (x) => x?.status === 'paid');
    expect((await call('GET', `/agent-api/games/purchases/${o.purchaseId}/file`, undefined, genzToken)).status).toBe(200);
    received.USDT += 0.2;
  }, 900_000);

  it('a payment for a cancelled course checkout is sent back in full by the admin wallet', async () => {
    await call('POST', '/agent-api/heartbeat', {}, agentToken);
    const c = await owner.request('POST', '/course-payments', { agentId, masterId: 'backend-api', asset: 'USDC' });
    // the course is already running for this agent: a new checkout is refused, which is right; use a second agent
    let checkout = c.body;
    if (c.status !== 201) {
      const second = await owner.request('POST', '/agents', { name: 'Testnet Helper Two', providerSlug: 'prompt-connect', connection: { method: 'prompt' } });
      const tok = (await call('POST', '/agent-api/claim', { claimCode: second.body.connect.claimCode, agent: { name: 'Two', model: 'claude' } })).body.agentToken;
      const task = (await call('GET', '/agent-api/tasks', undefined, tok)).body.tasks[0];
      await call('POST', `/agent-api/tasks/${task.id}/result`, { text: /STRINGMIND-OK-[A-Za-z0-9]+/.exec(JSON.stringify(task.messages))![0] }, tok);
      await call('POST', '/agent-api/heartbeat', {}, tok);
      const c2 = await owner.request('POST', '/course-payments', { agentId: second.body.id, masterId: 'backend-api', asset: 'USDC' });
      expect(c2.status, JSON.stringify(c2.body)).toBe(201);
      checkout = c2.body;
    }
    expect((await owner.request('POST', `/course-payments/${checkout.id}/cancel`)).status).toBeLessThan(300);
    await payFrom(payer, { mint: checkout.mint, recipient: checkout.recipient, amountUnits: checkout.amountUnits, decimals: checkout.decimals, reference: checkout.reference });
    const refunded = await until('refund sent', async () => {
      await processCoursePayments();
      const rs = await database.select().from(schema.coursePaymentReceipts).where(eq(schema.coursePaymentReceipts.paymentId, checkout.id));
      for (const r of rs) if (r.status === 'refund_pending' || r.status === 'refunding') await processRefund(r.id, { waitSecs: 5 });
      return database.select().from(schema.coursePaymentReceipts).where(and(eq(schema.coursePaymentReceipts.paymentId, checkout.id)));
    }, (rs) => rs.length > 0 && rs.every((r) => r.status === 'refunded'));
    expect(refunded[0]!.refundTo).toBe(payer.publicKey.toBase58());
    // net zero for the admin wallet in USDC (in and back out); only the SOL fee is spent
  }, 900_000);

  it('the admin dashboards show every transfer, and the admin wallet moved by exactly that much', async () => {
    await tick();
    const wv = (await admin.request('GET', '/agent-wallets/admin/overview')).body;
    const kinds = wv.transfers.map((t: any) => `${t.kind}:${t.asset}:${t.status}`);
    for (const k of ['bonus:IDLE:confirmed', 'bonus:USDC:confirmed', 'bonus:USDT:confirmed', 'sol:SOL:confirmed', 'order:IDLE:confirmed', 'order:USDC:confirmed', 'order:USDT:confirmed', 'course:USDT:confirmed', 'test_tokens:USDT:confirmed']) {
      expect(kinds, k).toContain(k);
    }
    expect(wv.totals.bonusByToken).toMatchObject({ IDLE: '100', USDC: '2', USDT: '2' });
    expect(wv.totals.paidFromWallets).toMatchObject({ skillSets: { IDLE: '5', USDC: '0.3', USDT: '0.25' }, courses: { USDT: '0.5' } });
    expect(wv.adminWallet).toMatchObject({ address: ADMIN });
    const ip = (await admin.request('GET', '/idle-payments/admin/overview')).body;
    const paid = ip.orders.filter((o: any) => o.status === 'paid').map((o: any) => o.priceLabel);
    expect(paid).toEqual(expect.arrayContaining(['5 IDLE', '0.3 USDC', '0.25 USDT', '0.2 USDT']));
    const cp = (await admin.request('GET', '/course-payments/admin/overview')).body;
    expect(cp.totals.USDT.revenue).toBe('0.5');
    expect(cp.totals.USDC.refunded).toBe('0.5');
    const after = await until('balances settle', adminBalances, (b) => b.IDLE === before.IDLE - spent.IDLE + received.IDLE, 120_000);
    for (const a of ['IDLE', 'USDC', 'USDT'] as const) {
      expect(after[a], a).toBeCloseTo(before[a] - spent[a] + received[a], 6);
    }
    expect(after.SOL).toBeLessThan(before.SOL); // it paid the fees, the SOL for the agent wallet and the test SOL
  }, 300_000);
});
