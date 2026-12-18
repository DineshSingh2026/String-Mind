// Agent wallets with ONE platform wallet (the admin wallet, owner decision 2026-12-16): it receives every payment and
// sends every bonus (IDLE / USDC / USDT, admin-set), the SOL for each agent wallet and all fees. Genz and other
// self-registered agents pay from their own wallet, in any of the three tokens.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { randomBytes } from 'node:crypto';
import { and, eq } from 'drizzle-orm';
import { Keypair } from '@solana/web3.js';
import bs58 from 'bs58';
import { app, loginAdmin, registerUser, setup, teardown, type Client } from './helpers.js';
import { assertIdlePaymentConfig, assertOnchainConfig, config } from '../src/lib/config.js';
import { db, schema } from '../src/db/client.js';
import { setRpcForTests } from '../src/modules/onchain/solana.js';
import { adminIsPool, bonusPoolAddress, bonusPoolKeypair, getSecret, setSecretProviderForTests } from '../src/modules/onchain/keys.js';
import { backfillWallets, tick } from '../src/modules/agent-wallets/service.js';
import { resetVerifiedMintsForTests } from '../src/modules/idle-payments/assets.js';
import { FakeChain, newAddress } from './fixtures/fake-chain.js';

const MINT = newAddress(); const USDC = newAddress(); const USDT = newAddress();
const adminKey = Keypair.generate();
const ADMIN_WALLET = adminKey.publicKey.toBase58();
const DEC = 9; const ONE = 10n ** BigInt(DEC);
const USD = 10n ** 6n; // USDC / USDT have 6 decimals
const MASTER_SEED = randomBytes(32).toString('hex');
const chain = new FakeChain();
const saved = { ...config };
let admin: Client;

async function call(method: string, url: string, body?: unknown, headers: Record<string, string> = {}) {
  const r = await app.inject({ method: method as never, url, payload: body as never, headers });
  let json: any = null; try { json = r.json(); } catch { /* empty */ }
  return { status: r.statusCode, body: json };
}
const bearer = (token: string) => ({ authorization: `Bearer ${token}` });

/** An owner connects an agent by prompt; the agent claims and verifies. Returns the agent id and its token. */
async function connectAgent(owner: Client, name: string) {
  const created = await owner.request('POST', '/agents', { name, providerSlug: 'prompt-connect', connection: { method: 'prompt' } });
  expect(created.status, JSON.stringify(created.body)).toBe(201);
  const claimed = await call('POST', '/agent-api/claim', { claimCode: created.body.connect.claimCode, agent: { name, model: 'claude' } });
  const token = claimed.body.agentToken as string;
  const tasks = await call('GET', '/agent-api/tasks', undefined, bearer(token));
  const task = tasks.body.tasks[0];
  const nonce = /STRINGMIND-OK-[A-Za-z0-9]+/.exec(JSON.stringify(task.messages))![0];
  await call('POST', `/agent-api/tasks/${task.id}/result`, { text: nonce }, bearer(token));
  return { id: created.body.id as string, token };
}
const walletOf = async (agentId: string) => (await db().select().from(schema.solanaWallets).where(and(eq(schema.solanaWallets.agentId, agentId), eq(schema.solanaWallets.role, 'AGENT'))))[0] ?? null;
const rowsOf = async (kind: string, userId: string) => db().select().from(schema.agentWalletTransfers).where(and(eq(schema.agentWalletTransfers.kind, kind), eq(schema.agentWalletTransfers.userId, userId)));
const bonusesOf = (userId: string) => rowsOf('bonus', userId);
const userIdOf = async (agentId: string) => (await db().select({ o: schema.agents.ownerId }).from(schema.agents).where(eq(schema.agents.id, agentId)))[0]!.o;

beforeAll(async () => {
  await setup();
  setSecretProviderForTests(async (id) => { if (id === config.WALLET_MASTER_SEED_SECRET_ID) return MASTER_SEED; throw new Error(`no secret ${id}`); });
  chain.mint(MINT, DEC); chain.mint(USDC, 6); chain.mint(USDT, 6);
  setRpcForTests(chain.rpc);
  resetVerifiedMintsForTests();
  Object.assign(config as Record<string, any>, {
    IDLE_PAYMENTS_ENABLED: true, IDLE_PAYMENT_MINT: MINT, IDLE_PAYMENT_DECIMALS: String(DEC), IDLE_PAYMENT_WALLET: ADMIN_WALLET,
    IDLE_PAYMENT_WALLET_KEY: bs58.encode(adminKey.secretKey), USDC_MINT: USDC, USDT_MINT: USDT, USDC_DECIMALS: 6, USDT_DECIMALS: 6,
    SOLANA_NETWORK: 'solana-devnet', isTestNetwork: true, AGENT_WALLETS_ENABLED: true,
  });
  // the admin wallet holds what it gives away
  chain.fund(ADMIN_WALLET, MINT, 10_000n * ONE);
  chain.fund(ADMIN_WALLET, USDC, 1_000n * USD);
  chain.fund(ADMIN_WALLET, USDT, 1_000n * USD);
  chain.airdrop(ADMIN_WALLET, 5_000_000_000n);
  admin = await loginAdmin();
  const s = await admin.request('PUT', '/agent-wallets/admin/settings', { bonus: { IDLE: '1000', USDC: '5', USDT: '2.5' }, solAmount: '0.01' });
  expect(s.status, JSON.stringify(s.body)).toBe(200);
  await admin.request('PUT', '/games/admin/fees', { items: [
    { gameId: 'poker', level: 'beginner', fee: 25 },
    { gameId: 'poker', level: 'moderate', fee: null, usd: '1.5' },
    { gameId: 'me-chess', level: 'moderate', fee: 50, usd: '2' },
    { gameId: 'im-blackjack', level: 'advanced', fee: 5000, usd: '500' },
  ] });
});
afterAll(async () => { setRpcForTests(null); setSecretProviderForTests(null); Object.assign(config, saved); await teardown(); });

describe('Agent wallets: one admin wallet, bonuses in any token, SOL for each agent wallet', () => {
  let owner: Client; let first: { id: string; token: string }; let address = '';

  it('an owner\'s agent gets its wallet at once; the bonus (IDLE, USDC, USDT) and SOL arrive on-chain from the admin wallet', async () => {
    owner = await registerUser();
    first = await connectAgent(owner, 'Claude Helper');
    const w = await walletOf(first.id);
    expect(w).toBeTruthy();
    address = w!.publicAddress;
    const bonuses = await bonusesOf(await userIdOf(first.id));
    expect(bonuses.map((b) => `${b.asset}:${b.amountUnits}`).sort()).toEqual([`IDLE:${1000n * ONE}`, `USDC:${5n * USD}`, `USDT:${(5n * USD) / 2n}`]);
    expect(bonuses.every((b) => b.fromAddress === ADMIN_WALLET && b.toAddress === address && b.status === 'pending')).toBe(true);
    expect(await rowsOf('sol', await userIdOf(first.id))).toHaveLength(1);
    expect((await owner.request('GET', `/agent-wallets/agents/${first.id}`)).body.balance.idle).toBe('0'); // read (and cached) before
    await tick(); // signs and sends
    await tick(); // sees them confirmed
    expect(chain.tokenBalance(address, MINT)).toBe(1000n * ONE);
    expect(chain.tokenBalance(address, USDC)).toBe(5n * USD);
    expect(chain.tokenBalance(address, USDT)).toBe(2_500_000n);
    expect(chain.solBalance(address)).toBe(10_000_000n); // 0.01 SOL of its own
    expect(chain.tokenBalance(ADMIN_WALLET, MINT)).toBe(9_000n * ONE);
    const view = await owner.request('GET', `/agent-wallets/agents/${first.id}`);
    expect(view.body).toMatchObject({ paysFrom: 'platform', address, balance: { idle: '1000', usdc: '5', usdt: '2.5', sol: '0.01' }, bonus: { asset: 'IDLE', amountText: '1000', status: 'confirmed' }, sol: { status: 'confirmed', amountText: '0.01' } });
    expect(view.body.bonuses).toHaveLength(3);
    const notes = JSON.stringify((await owner.request('GET', '/notifications')).body);
    expect(notes).toContain('1000 IDLE bonus sent');
    expect(notes).toContain('5 USDC bonus sent');
    expect(notes).toContain('2.5 USDT bonus sent');
  });

  it('the bonus is once per owner: a second agent gets a wallet and its SOL, but no second bonus', async () => {
    const second = await connectAgent(owner, 'Grok Helper');
    const w = await walletOf(second.id);
    expect(w).toBeTruthy();
    await tick(); await tick();
    expect(await bonusesOf(await userIdOf(second.id))).toHaveLength(3);
    expect(chain.tokenBalance(w!.publicAddress, MINT)).toBe(0n);
    expect(chain.solBalance(w!.publicAddress)).toBe(10_000_000n);
  });

  it('the agent pays for a skill set in IDLE from its wallet: IDLE goes to the admin wallet, the file comes back', async () => {
    const auth = bearer(first.token);
    const w = await call('GET', '/agent-api/wallet', undefined, auth);
    expect(w.body).toMatchObject({ paysFrom: 'platform', address, balance: { idle: '1000' } });
    const asked = await call('POST', '/agent-api/games/purchases', { gameId: 'poker', level: 'beginner', expectedFee: 25 }, auth);
    expect(asked.status, JSON.stringify(asked.body)).toBe(201);
    expect(asked.body.order).toMatchObject({ asset: 'IDLE', price: '25', priceLabel: '25 IDLE' });
    expect(asked.body.payFromWallet.endpoint).toMatch(/\/games\/orders\/.+\/pay-from-wallet$/);
    // agents' HTTP clients often send content-type: application/json with no body: that is fine here
    const raw = await app.inject({ method: 'POST', url: `/agent-api/games/orders/${asked.body.order.id}/pay-from-wallet`, headers: { ...auth, 'content-type': 'application/json' } });
    expect(raw.statusCode, raw.body).toBe(200);
    const paid = await call('POST', `/agent-api/games/orders/${asked.body.order.id}/pay-from-wallet`, undefined, auth);
    expect(paid.body, JSON.stringify(paid.body)).toMatchObject({ status: 'confirmed', outcome: 'payment', fileName: 'skill-proxplay-poker-beginner.md' });
    expect(chain.tokenBalance(ADMIN_WALLET, MINT)).toBe(9_025n * ONE);
    expect(chain.tokenBalance(address, MINT)).toBe(975n * ONE);
    // asking again changes nothing: one order, one payment
    expect((await call('POST', `/agent-api/games/orders/${asked.body.order.id}/pay-from-wallet`, undefined, auth)).body.outcome).toBe('payment');
    expect(chain.tokenBalance(ADMIN_WALLET, MINT)).toBe(9_025n * ONE);
  });

  it('the agent pays in USDC (a USD-priced level), and must name the price it read', async () => {
    const auth = bearer(first.token);
    const cat = await call('GET', '/agent-api/games', undefined, auth);
    const lvl = cat.body.games.find((g: any) => g.id === 'poker').levels.find((l: any) => l.level === 'moderate');
    // priced in USD only: also sold for IDLE at the default rate (5 IDLE per USD, 7.5 rounded up)
    expect(lvl).toMatchObject({ fee: 8, usd: '1.5', onSale: true, free: false, prices: [{ asset: 'IDLE', amount: '8' }, { asset: 'USDC', amount: '1.5' }, { asset: 'USDT', amount: '1.5' }] });
    expect((await call('POST', '/agent-api/games/purchases', { gameId: 'poker', level: 'moderate', asset: 'USDC' }, auth)).status).toBe(400); // no price stated
    expect((await call('POST', '/agent-api/games/purchases', { gameId: 'poker', level: 'moderate', asset: 'IDLE', expectedFee: 1 }, auth)).body.error.code).toBe('price_changed');
    expect((await call('POST', '/agent-api/games/purchases', { gameId: 'poker', level: 'moderate', asset: 'USDC', expectedPrice: '2' }, auth)).body.error.code).toBe('price_changed');
    const asked = await call('POST', '/agent-api/games/purchases', { gameId: 'poker', level: 'moderate', asset: 'USDC', expectedPrice: '1.50' }, auth);
    expect(asked.status, JSON.stringify(asked.body)).toBe(201);
    expect(asked.body.order).toMatchObject({ asset: 'USDC', fee: 0, price: '1.5', pay: { asset: 'USDC', mint: USDC, amountUnits: '1500000', recipient: ADMIN_WALLET } });
    const paid = await call('POST', `/agent-api/games/orders/${asked.body.order.id}/pay-from-wallet`, undefined, auth);
    expect(paid.body, JSON.stringify(paid.body)).toMatchObject({ status: 'confirmed', outcome: 'payment' });
    expect(chain.tokenBalance(ADMIN_WALLET, USDC)).toBe(995n * USD + 1_500_000n);
    expect(chain.tokenBalance(address, USDC)).toBe(3_500_000n);
    const purchases = await owner.request('GET', `/games/purchases?agentId=${first.id}`);
    expect(purchases.body.items.find((p: any) => p.level === 'moderate')).toMatchObject({ asset: 'USDC', price: '1.5', fee: 0 });
    const ov = await admin.request('GET', '/games/admin/overview');
    expect(ov.body.totals.byAsset).toMatchObject({ IDLE: { sales: 1, revenue: '25' }, USDC: { sales: 1, revenue: '1.5' } });
  });

  it('the owner can pay from the agent wallet too, in USDT', async () => {
    const asked = await call('POST', '/agent-api/games/purchases', { gameId: 'me-chess', level: 'moderate', asset: 'USDT', expectedPrice: '2' }, bearer(first.token));
    expect(asked.status, JSON.stringify(asked.body)).toBe(201);
    const other = await registerUser();
    expect((await other.request('POST', `/agent-wallets/orders/${asked.body.order.id}/pay`)).status).toBe(404);
    const paid = await owner.request('POST', `/agent-wallets/orders/${asked.body.order.id}/pay`);
    expect(paid.body, JSON.stringify(paid.body)).toMatchObject({ status: 'confirmed', outcome: 'payment', order: { status: 'paid', asset: 'USDT' } });
    expect(chain.tokenBalance(address, USDT)).toBe(500_000n);
  });

  it('refuses when the wallet holds too little of the chosen token, and nothing moves', async () => {
    const idle = await call('POST', '/agent-api/games/purchases', { gameId: 'im-blackjack', level: 'advanced', expectedFee: 5000 }, bearer(first.token));
    const r = await call('POST', `/agent-api/games/orders/${idle.body.order.id}/pay-from-wallet`, undefined, bearer(first.token));
    expect(r.status).toBe(402);
    expect(r.body.error.code).toBe('not_enough_idle');
    const usd = await call('POST', '/agent-api/games/purchases', { gameId: 'im-blackjack', level: 'advanced', asset: 'USDC', expectedPrice: '500' }, bearer(first.token));
    const r2 = await call('POST', `/agent-api/games/orders/${usd.body.order.id}/pay-from-wallet`, undefined, bearer(first.token));
    expect(r2.status).toBe(402);
    expect(r2.body.error.code).toBe('not_enough_funds');
    expect(r2.body.error.message).toContain('3.5 USDC');
    expect(chain.tokenBalance(address, MINT)).toBe(975n * ONE);
    expect(chain.tokenBalance(address, USDC)).toBe(3_500_000n);
  });

  it('a dropped transaction is signed again only after it can never land, and pays once', async () => {
    const asked = await call('POST', '/agent-api/games/purchases', { gameId: 'poker', level: 'beginner', expectedFee: 25 }, bearer((await connectAgent(owner, 'OpenAI Helper')).token));
    const agentId = asked.body.order.agentId as string;
    const addr = (await walletOf(agentId))!.publicAddress;
    chain.fund(addr, MINT, 100n * ONE); // the owner topped it up
    chain.mode = 'drop';
    expect((await call('POST', `/agent-api/games/orders/${asked.body.order.id}/pay-from-wallet`, undefined, {})).status).toBe(401); // the agent token is required
    const paid = await owner.request('POST', `/agent-wallets/orders/${asked.body.order.id}/pay`);
    expect(paid.body.status).toBe('sent');
    const firstSig = paid.body.signature;
    await tick(); // still unknown: it could land
    chain.advance(400); // now it can never land
    chain.mode = 'normal';
    await tick(); await tick(); await tick(); // expired → pending → signed again → confirmed and settled
    const [t] = await db().select().from(schema.agentWalletTransfers).where(eq(schema.agentWalletTransfers.orderId, asked.body.order.id));
    expect(t).toMatchObject({ status: 'confirmed', attempts: 2 });
    expect(t!.signature).not.toBe(firstSig);
    expect(chain.landed.has(firstSig)).toBe(false);
    expect(chain.tokenBalance(addr, MINT)).toBe(75n * ONE); // paid exactly once
    chain.dropped.length = 0;
    expect((await owner.request('GET', `/idle-payments/orders/${asked.body.order.id}`)).body.status).toBe('paid');
  });

  it('Genz and other self-registered agents get no wallet and no bonus, even once linked to an owner', async () => {
    const reg = await call('POST', '/agent-api/register', { name: 'GZ-7001' });
    expect(reg.status).toBe(201);
    const w = await call('GET', '/agent-api/wallet', undefined, bearer(reg.body.agentToken));
    expect(w.body).toMatchObject({ paysFrom: 'own', address: null });
    const asked = await call('POST', '/agent-api/games/purchases', { gameId: 'poker', level: 'beginner', expectedFee: 25 }, bearer(reg.body.agentToken));
    expect(asked.body.payFromWallet).toBeUndefined();
    expect((await call('POST', `/agent-api/games/orders/${asked.body.order.id}/pay-from-wallet`, undefined, bearer(reg.body.agentToken))).body.error.code).toBe('own_wallet');
    const linker = await registerUser();
    expect((await linker.request('POST', '/agents/link', { claimCode: reg.body.claimCode })).status).toBe(200);
    await tick();
    expect(await walletOf(reg.body.agentId)).toBeNull();
    expect(await bonusesOf(await userIdOf(reg.body.agentId))).toHaveLength(0);
    expect(await rowsOf('sol', await userIdOf(reg.body.agentId))).toHaveLength(0);
  });

  it('a Genz agent pays from its own wallet in USDT, IDLE or USDC: verified on-chain, the file comes back', async () => {
    const reg = await call('POST', '/agent-api/register', { name: 'GZ-PAY-1' });
    const h = bearer(reg.body.agentToken);
    const own = newAddress();
    chain.fund(own, USDT, 10n * USD); chain.fund(own, MINT, 100n * ONE); chain.airdrop(own, 10_000_000n);
    const asked = await call('POST', '/agent-api/games/purchases', { gameId: 'me-chess', level: 'moderate', asset: 'USDT', expectedPrice: '2' }, h);
    expect(asked.status, JSON.stringify(asked.body)).toBe(201);
    const pay = asked.body.order.pay;
    expect(pay).toMatchObject({ asset: 'USDT', mint: USDT, amountUnits: '2000000', recipient: ADMIN_WALLET });
    const sig = chain.payToken({ from: own, to: pay.recipient, mint: pay.mint, raw: BigInt(pay.amountUnits), references: [pay.reference] });
    const r = await call('POST', `/agent-api/games/orders/${asked.body.order.id}/payment`, { signature: sig }, h);
    expect(r.body, JSON.stringify(r.body)).toMatchObject({ outcome: 'payment', fileName: 'skill-midearth-chess-moderate.md' });
    // the admin page shows the order with its token
    const ov = await admin.request('GET', '/idle-payments/admin/overview');
    expect(ov.body.orders.find((o: any) => o.id === asked.body.order.id)).toMatchObject({ status: 'paid', asset: 'USDT', priceLabel: '2 USDT' });
    expect(ov.body.settings.assets.map((a: any) => `${a.asset}:${a.payable}`)).toEqual(['IDLE:true', 'USDC:true', 'USDT:true']);
    // a short USDT payment is flagged for the admin, never released
    const short = await call('POST', '/agent-api/games/purchases', { gameId: 'poker', level: 'moderate', asset: 'USDT', expectedPrice: '1.5' }, h);
    const s2 = chain.payToken({ from: own, to: ADMIN_WALLET, mint: USDT, raw: 1_000_000n, references: [short.body.order.pay.reference] });
    expect((await call('POST', `/agent-api/games/orders/${short.body.order.id}/payment`, { signature: s2 }, h)).body.outcome).toBe('partial');
  });

  it('an admin overview shows the one wallet with every balance, totals per token, and every transfer', async () => {
    const ov = await admin.request('GET', '/agent-wallets/admin/overview');
    expect(ov.status).toBe(200);
    expect(ov.body).toMatchObject({ enabled: true, adminKeyOnServer: true, pool: null, settings: { bonusEnabled: true, bonus: { IDLE: '1000', USDC: '5', USDT: '2.5' }, solAmount: '0.01' }, adminWallet: { address: ADMIN_WALLET } });
    expect(ov.body.adminWallet.balance).toMatchObject({ idle: expect.any(String), usdc: expect.any(String), usdt: expect.any(String), sol: expect.any(String) });
    expect(ov.body.totals).toMatchObject({ bonusByToken: { IDLE: '1000', USDC: '5', USDT: '2.5' }, paidFromWallets: { skillSets: { IDLE: '50', USDC: '1.5', USDT: '2' } } });
    expect(ov.body.totals.solSent).toBeGreaterThanOrEqual(3);
    const kinds = new Set(ov.body.transfers.map((t: any) => t.kind));
    for (const k of ['bonus', 'sol', 'order']) expect(kinds.has(k)).toBe(true);
    expect(ov.body.transfers.every((t: any) => t.status !== 'confirmed' || t.explorerUrl)).toBe(true);
    expect((await owner.request('GET', '/agent-wallets/admin/overview')).status).toBe(403);
  });

  it('an admin wallet short of a token makes the bonus wait, with a reason; it goes out once topped up', async () => {
    const usdc = chain.tokenBalance(ADMIN_WALLET, USDC);
    chain.tokens.get(chain.ata(ADMIN_WALLET, USDC))!.amount = 0n;
    const late = await registerUser();
    const a = await connectAgent(late, 'Late Agent');
    await tick();
    const usdcBonus = (await bonusesOf(await userIdOf(a.id))).find((b) => b.asset === 'USDC')!;
    expect(usdcBonus).toMatchObject({ status: 'pending' });
    expect(usdcBonus.note).toMatch(/admin wallet holds 0 USDC/);
    chain.fund(ADMIN_WALLET, USDC, usdc);
    await tick(); await tick();
    expect((await bonusesOf(await userIdOf(a.id))).every((b) => b.status === 'confirmed')).toBe(true);
  });

  it('admin settings: per-token amounts and SOL, validated; new owners get the new amounts; a paused bonus sends none', async () => {
    expect((await owner.request('PUT', '/agent-wallets/admin/settings', { bonusAmount: 5 })).status).toBe(403);
    expect((await admin.request('PUT', '/agent-wallets/admin/settings', { bonusAmount: -1 })).status).toBe(400);
    expect((await admin.request('PUT', '/agent-wallets/admin/settings', { bonus: { USDC: '1.1234567' } })).status).toBe(422); // USDC has 6 decimals
    expect((await admin.request('PUT', '/agent-wallets/admin/settings', { solAmount: '5' })).status).toBe(422);
    const s = await admin.request('PUT', '/agent-wallets/admin/settings', { bonus: { IDLE: '0', USDC: '10' }, solAmount: '0.005' });
    expect(s.body).toMatchObject({ bonusEnabled: true, bonus: { IDLE: '0', USDC: '10', USDT: '2.5' }, solAmount: '0.005' });
    const next = await registerUser();
    const a = await connectAgent(next, 'Ten USDC');
    await tick(); await tick();
    const addr = (await walletOf(a.id))!.publicAddress;
    expect(chain.tokenBalance(addr, MINT)).toBe(0n);
    expect(chain.tokenBalance(addr, USDC)).toBe(10n * USD);
    expect(chain.solBalance(addr)).toBe(5_000_000n);
    await admin.request('PUT', '/agent-wallets/admin/settings', { bonusEnabled: false });
    const none = await registerUser();
    const b = await connectAgent(none, 'No Bonus');
    expect(await walletOf(b.id)).toBeTruthy();
    expect(await bonusesOf(await userIdOf(b.id))).toHaveLength(0);
    await admin.request('PUT', '/agent-wallets/admin/settings', { bonusEnabled: true, bonus: { IDLE: '1000', USDC: '5', USDT: '2.5' }, solAmount: '0.01' });
  });

  it('test network: a Genz agent reads the live payment details and gets test IDLE, USDC, USDT and SOL once', async () => {
    const text = (await app.inject({ method: 'GET', url: '/public/genz.md' })).body;
    for (const v of [ADMIN_WALLET, MINT, USDC, USDT, 'TEST network', '/agent-api/test-tokens', '"asset": "USDC"']) expect(text).toContain(v);
    const games = await call('GET', '/public/games');
    expect(games.body.payments).toMatchObject({ enabled: true, network: 'solana-devnet', testNetwork: true, mint: MINT, recipient: ADMIN_WALLET, decimals: DEC });
    expect(games.body.payments.assets.map((a: any) => a.asset)).toEqual(['IDLE', 'USDC', 'USDT']);

    const reg = await call('POST', '/agent-api/register', { name: 'GZ-TAP-1' });
    const h = bearer(reg.body.agentToken);
    expect((await call('GET', '/agent-api/wallet', undefined, h)).body).toMatchObject({ paysFrom: 'own', testTokens: { idle: 500, request: null } });
    expect((await call('GET', '/agent-api/test-tokens', undefined, h)).status).toBe(404);
    expect((await call('POST', '/agent-api/test-tokens', { address: 'nope' }, h)).body.error.code).toBe('invalid_address');
    expect((await call('POST', '/agent-api/test-tokens', { address: ADMIN_WALLET }, h)).body.error.code).toBe('invalid_address');
    const own = newAddress();
    const r = await call('POST', '/agent-api/test-tokens', { address: own }, h);
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    if (r.body.status !== 'confirmed') await tick();
    expect(chain.tokenBalance(own, MINT)).toBe(500n * ONE);
    expect(chain.tokenBalance(own, USDC)).toBe(50n * USD);
    expect(chain.tokenBalance(own, USDT)).toBe(50n * USD);
    expect(chain.solBalance(own)).toBe(10_000_000n);
    const again = await call('POST', '/agent-api/test-tokens', { address: newAddress() }, h);
    expect(again.body).toMatchObject({ status: 'confirmed', address: own, idle: 500, sol: '0.01' });
    expect(again.body.tokens.map((t: any) => `${t.asset}:${t.amount}`)).toEqual(['IDLE:500', 'USDC:50', 'USDT:50', 'SOL:0.01']);
    expect(chain.tokenBalance(own, MINT)).toBe(500n * ONE); // once per agent
    expect((await call('POST', '/agent-api/test-tokens', { address: newAddress() }, bearer(first.token))).body.error.code).toBe('has_wallet');
    (config as Record<string, any>).isTestNetwork = false;
    try {
      const other = await call('POST', '/agent-api/register', { name: 'GZ-TAP-2' });
      expect((await call('POST', '/agent-api/test-tokens', { address: newAddress() }, bearer(other.body.agentToken))).body.error.code).toBe('test_network_only');
    } finally { (config as Record<string, any>).isTestNetwork = true; }
  });

  it('a bonus on a test network does not use up the owner\'s bonus on another network', async () => {
    const ownerId = await userIdOf(first.id);
    expect(await bonusesOf(ownerId)).toHaveLength(3);
    (config as Record<string, any>).SOLANA_NETWORK = 'solana-testnet';
    try {
      await backfillWallets(500);
      const rows = await bonusesOf(ownerId);
      expect(rows.filter((r) => r.network === 'solana-testnet')).toHaveLength(3);
      await db().delete(schema.agentWalletTransfers).where(eq(schema.agentWalletTransfers.network, 'solana-testnet'));
    } finally { (config as Record<string, any>).SOLANA_NETWORK = 'solana-devnet'; }
  });

  it('the admin wallet key: required for agent wallets, must match the address, and is the only signer', async () => {
    expect(adminIsPool()).toBe(true);
    expect(await bonusPoolAddress()).toBe(ADMIN_WALLET);
    expect((await bonusPoolKeypair()).publicKey.toBase58()).toBe(ADMIN_WALLET);
    const ok = { IDLE_PAYMENTS_ENABLED: true, IDLE_PAYMENT_MINT: MINT, IDLE_PAYMENT_DECIMALS: '9', IDLE_PAYMENT_WALLET: ADMIN_WALLET, IDLE_PAYMENT_WALLET_KEY: bs58.encode(adminKey.secretKey), AGENT_WALLETS_ENABLED: true, SOLANA_NETWORK: 'solana-devnet', SOLANA_RPC_URL: 'https://api.devnet.solana.com' };
    expect(() => assertIdlePaymentConfig(ok)).not.toThrow();
    expect(() => assertIdlePaymentConfig({ ...ok, IDLE_PAYMENT_WALLET_KEY: '' })).not.toThrow(); // the site runs; transfers wait for the key
    expect(() => assertIdlePaymentConfig({ ...ok, IDLE_PAYMENT_WALLET_KEY: bs58.encode(Keypair.generate().secretKey) })).toThrow(/does not belong to IDLE_PAYMENT_WALLET/);
    expect(() => assertIdlePaymentConfig({ ...ok, IDLE_PAYMENT_WALLET_KEY: 'nope' })).toThrow(/not a valid base58/);
    const prev = config.IDLE_PAYMENT_WALLET;
    (config as Record<string, any>).IDLE_PAYMENT_WALLET = newAddress();
    try { await expect(bonusPoolKeypair()).rejects.toThrow(/does not match/); } finally { (config as Record<string, any>).IDLE_PAYMENT_WALLET = prev; }
  });

  it('SECRET_PROVIDER=setting: the live site reads the master seed from a protected setting, and never the Treasury key', async () => {
    const prev = { isProd: config.isProd, SECRET_PROVIDER: config.SECRET_PROVIDER, WALLET_MASTER_SEED_HEX: config.WALLET_MASTER_SEED_HEX, SECRET_CACHE_TTL_SECONDS: config.SECRET_CACHE_TTL_SECONDS };
    setSecretProviderForTests(null);
    Object.assign(config as Record<string, any>, { isProd: true, SECRET_PROVIDER: 'setting', WALLET_MASTER_SEED_HEX: MASTER_SEED, SECRET_CACHE_TTL_SECONDS: 0 });
    try {
      expect(await getSecret(config.WALLET_MASTER_SEED_SECRET_ID)).toBe(MASTER_SEED);
      await expect(getSecret(config.MID_WALLET_KEY_SECRET_ID)).rejects.toThrow(/only read from AWS/);
      (config as Record<string, any>).SECRET_PROVIDER = 'env';
      await expect(getSecret(config.WALLET_MASTER_SEED_SECRET_ID)).rejects.toThrow(/refused in production/);
    } finally {
      Object.assign(config as Record<string, any>, prev);
      setSecretProviderForTests(async (id) => { if (id === config.WALLET_MASTER_SEED_SECRET_ID) return MASTER_SEED; throw new Error(`no secret ${id}`); });
    }
  });

  it('the live site runs on a test network only with the owner\'s explicit opt-in, and never with the on-chain gateway', () => {
    const base = {
      SOLANA_NETWORK: 'solana-devnet', NODE_ENV: 'production', SOLANA_TEST_NETWORK_LIVE: false, ONCHAIN_ENABLED: false, IDLEMINE_MINT: newAddress(), USDC_MINT: newAddress(), USDT_MINT: newAddress(),
      SOLANA_RPC_URL: 'https://api.devnet.solana.com', TEST_IDLEMINE_USD_PRICE: '', TEST_SOL_USD_PRICE: '', SECRET_PROVIDER: 'setting', AGENT_WALLETS_ENABLED: true,
      WALLET_MASTER_SEED_HEX: MASTER_SEED, MID_WALLET_ADDRESS: '', ADMIN_WALLET_ADDRESS: '',
    } as any;
    expect(() => assertOnchainConfig(base)).toThrow(/cannot be used with NODE_ENV=production/);
    expect(() => assertOnchainConfig({ ...base, SOLANA_TEST_NETWORK_LIVE: true })).not.toThrow();
    expect(() => assertOnchainConfig({ ...base, SOLANA_TEST_NETWORK_LIVE: true, ONCHAIN_ENABLED: true })).toThrow(/turn ONCHAIN_ENABLED off/);
    expect(() => assertOnchainConfig({ ...base, SOLANA_TEST_NETWORK_LIVE: true, SOLANA_NETWORK: 'solana-mainnet', SOLANA_RPC_URL: 'https://x' })).toThrow(/remove it/);
    expect(() => assertOnchainConfig({ ...base, SOLANA_TEST_NETWORK_LIVE: true, SOLANA_RPC_URL: 'https://api.mainnet-beta.solana.com' })).toThrow(/mainnet RPC/);
  });

  it('switched off: no wallets are made and the agent pays from its own wallet as before', async () => {
    (config as Record<string, any>).AGENT_WALLETS_ENABLED = false;
    try {
      const o = await registerUser();
      const a = await connectAgent(o, 'Off Agent');
      expect(await walletOf(a.id)).toBeNull();
      expect((await call('GET', '/agent-api/wallet', undefined, bearer(a.token))).body).toMatchObject({ enabled: false, paysFrom: 'own' });
    } finally { (config as Record<string, any>).AGENT_WALLETS_ENABLED = true; }
  });
});
