// Game skill sets, paid on-chain in IDLE. The chain is the FakeChain (real transaction shapes, no network).
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { app, loginAdmin, registerUser, setup, teardown, type Client } from './helpers.js';
import { schema } from '../src/db/client.js';
import { assertIdlePaymentConfig, config } from '../src/lib/config.js';
import { setRpcForTests } from '../src/modules/onchain/solana.js';
import { checkOrder, sweepOrders } from '../src/modules/idle-payments/service.js';
import { FakeChain, newAddress } from './fixtures/fake-chain.js';

const cfg = config as Record<string, any>;
const MINT = newAddress(); const OTHER_MINT = newAddress(); const WALLET = newAddress(); const PAYER = newAddress();
const IDLE = (n: number) => BigInt(n) * 1_000_000_000n;
const ON = { IDLE_PAYMENTS_ENABLED: true, IDLE_PAYMENT_MINT: MINT, IDLE_PAYMENT_DECIMALS: '9', IDLE_PAYMENT_WALLET: WALLET, SOLANA_NETWORK: 'solana-devnet', isTestNetwork: true };

let admin: Client; let owner: Client; let other: Client; let agentId: string; let secondAgent: string;
let chain: FakeChain;
const saved = { ...config };

const newAgent = async (name: string) => {
  const a = await owner.request('POST', '/agents', { name, providerSlug: 'sandbox', modelName: 'aix-sandbox-1', connection: { method: 'sandbox' } });
  expect(a.status, JSON.stringify(a.body)).toBeLessThan(300);
  return (a.body.id ?? a.body.agent.id) as string;
};

beforeAll(async () => {
  await setup();
  chain = new FakeChain();
  chain.mint(MINT, 9); chain.mint(OTHER_MINT, 9);
  setRpcForTests(chain.rpc);
  Object.assign(cfg, ON);
  admin = await loginAdmin();
  owner = await registerUser();
  other = await registerUser();
  agentId = await newAgent('Gamer One');
  secondAgent = await newAgent('Gamer Two');
});
afterAll(async () => { setRpcForTests(null); Object.assign(cfg, saved); await teardown(); });

const buy = (gameId: string, level: string, agent = agentId, extra: object = {}) => owner.request('POST', '/games/purchases', { agentId: agent, gameId, level, ...extra });
const order = async (gameId: string, level = 'beginner', agent = agentId) => {
  const r = await buy(gameId, level, agent);
  expect(r.status, JSON.stringify(r.body)).toBe(201);
  expect(r.body.status).toBe('awaiting_payment');
  return r.body.order;
};
const pay = (o: any, amount: number | bigint, over: Partial<Parameters<FakeChain['payToken']>[0]> = {}) =>
  chain.payToken({ from: PAYER, to: WALLET, mint: MINT, raw: typeof amount === 'bigint' ? amount : IDLE(amount), references: [o.pay.reference], ...over });
const submit = (o: any, signature: string) => owner.request('POST', `/idle-payments/orders/${o.id}/payment`, { signature });
const owned = async () => (await owner.request('GET', '/games/purchases')).body.items as { gameId: string; level: string; agentId: string }[];
const has = async (gameId: string, level = 'beginner', agent = agentId) => (await owned()).some((p) => p.gameId === gameId && p.level === level && p.agentId === agent);
const attention = async () => (await admin.request('GET', '/idle-payments/admin/overview')).body.attention as any[];
const expire = (id: string) => (async () => {
  const { db } = await import('../src/db/client.js');
  await db().update(schema.idleOrders).set({ expiresAt: new Date(Date.now() - 10 * 60_000), lastCheckedAt: null }).where(eq(schema.idleOrders.id, id));
})();

describe('game skill sets', () => {
  it('lists 84 games with nothing on sale until the admin sets fees', async () => {
    const r = await owner.request('GET', '/games');
    expect(r.body.games).toHaveLength(84);
    expect(r.body.games.every((g: any) => g.levels.every((l: any) => l.fee === null))).toBe(true);
    expect((await buy('poker', 'beginner')).status).toBe(409);
  });

  it('has a complete skill set for every game and level on both platforms', async () => {
    const { GAMES, LEVELS } = await import('../src/modules/games/catalog.js');
    const { buildSkillFile } = await import('../src/modules/games/files.js');
    for (const g of GAMES) for (const l of LEVELS) {
      const md = buildSkillFile(g, l);
      expect(md, `${g.id} ${l}`).not.toMatch(/\{\{|\bIDLE\b/);
      expect(md.length).toBeGreaterThan(2500);
    }
  });

  it('only an admin sets fees', async () => {
    const items = ['poker', 'chess', 'cricket', 'smash', 'tankriot'].flatMap((gameId) => [{ gameId, level: 'beginner', fee: 5 }, { gameId, level: 'moderate', fee: 7 }]);
    expect((await owner.request('PUT', '/games/admin/fees', { items })).status).toBe(403);
    const r = await admin.request('PUT', '/games/admin/fees', { items });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
  });

  it('never exposes content before payment', async () => {
    const r = await app.inject({ method: 'GET', url: '/public/games/poker' });
    expect(r.statusCode).toBe(200);
    expect(r.body).not.toContain('api/v1/matches');
    expect(r.json().outline).toHaveLength(3);
  });
});

describe('paying in IDLE', () => {
  it('gives an exact order, and asking again gives the same one', async () => {
    const o = await order('poker', 'moderate');
    expect(o.pay).toMatchObject({ amount: '7', amountUnits: IDLE(7).toString(), mint: MINT, recipient: WALLET, network: 'solana-devnet', decimals: 9 });
    expect(o.pay.solanaPayUrl).toContain(`reference=${o.pay.reference}`);
    expect((await order('poker', 'moderate')).id).toBe(o.id);
    expect((await buy('poker', 'moderate', agentId, { expectedFee: 1 })).status).toBe(409);
    expect(await owned()).toHaveLength(0);
  });

  it('releases the file once the transfer is verified, to the buyer only', async () => {
    const o = await order('poker', 'moderate');
    const sig = pay(o, 7);
    const r = await submit(o, sig);
    expect(r.body, JSON.stringify(r.body)).toMatchObject({ outcome: 'payment', order: { status: 'paid', received: '7', signature: sig } });
    expect((await submit(o, sig)).body.outcome).toBe('payment');
    expect((await owned()).filter((p) => p.gameId === 'poker')).toHaveLength(1);
    const file = await owner.request('GET', `/games/purchases/${r.body.order.purchaseId}/file`);
    expect(file.body.fileName).toBe('skill-proxplay-poker-moderate.md');
    expect(file.body.content).toContain('## Moderate');
    expect(file.body.content).not.toContain('## Advanced');
    expect((await other.request('GET', `/games/purchases/${r.body.order.purchaseId}/file`)).status).toBe(404);
    expect((await other.request('GET', `/idle-payments/orders/${o.id}`)).status).toBe(404);
    expect((await buy('poker', 'moderate')).status).toBe(409);
    expect((await admin.request('GET', '/games/admin/overview')).body.totals).toMatchObject({ sales: 1, revenue: 7, byAsset: { IDLE: { sales: 1, revenue: '7' } } });
  });

  it('finds a payment by its reference when nobody submits it', async () => {
    const o = await order('chess');
    pay(o, 5);
    await sweepOrders();
    expect(await has('chess')).toBe(true);
  });

  it('refuses what does not pay this order', async () => {
    const o = await order('cricket');
    const elsewhere = chain.payToken({ from: PAYER, to: newAddress(), mint: MINT, raw: IDLE(5), references: [o.pay.reference] });
    expect((await submit(o, elsewhere)).body.outcome).toBe('not_a_payment');
    expect((await submit(o, pay(o, 5, { references: [] }))).body.outcome).toBe('no_reference');
    expect((await submit(o, pay(o, 5, { failed: true }))).body.outcome).toBe('failed_tx');
    expect((await submit(o, '5'.repeat(88))).body.outcome).toBe('not_ready');
    expect((await submit(o, 'not a signature')).status).toBe(400);
    const used = (await owner.request('GET', '/idle-payments/orders')).body.items;
    expect(used.some((x: any) => x.id === o.id)).toBe(true);
    expect(await has('cricket')).toBe(false);
  });

  it('a signature that paid one order cannot pay another, even carrying both references', async () => {
    const a = await order('chess', 'moderate'); const b = await order('chess', 'moderate', secondAgent);
    const sig = pay(a, 7, { references: [a.pay.reference, b.pay.reference] });
    expect((await submit(a, sig)).body.outcome).toBe('payment');
    expect((await submit(b, sig)).body.outcome).toBe('used_elsewhere');
    expect(await has('chess', 'moderate', secondAgent)).toBe(false);
  });

  it('never releases a short payment, and releases when the rest arrives', async () => {
    const o = await order('cricket', 'moderate');
    const first = await submit(o, pay(o, IDLE(7) - 1n));
    expect(first.body).toMatchObject({ outcome: 'partial', order: { status: 'awaiting_payment', pay: { amountUnits: '1' } } });
    expect(await has('cricket', 'moderate')).toBe(false);
    expect((await submit(o, pay(o, 1n))).body.outcome).toBe('payment');
    expect(await has('cricket', 'moderate')).toBe(true);
  });

  it('flags another token and a second payment for the admin', async () => {
    const o = await order('cricket');
    const wrong = chain.payToken({ from: PAYER, to: WALLET, mint: OTHER_MINT, raw: IDLE(5), references: [o.pay.reference] });
    expect((await submit(o, wrong)).body.outcome).toBe('wrong_token');
    expect(await has('cricket')).toBe(false);
    expect((await submit(o, pay(o, 5))).body.outcome).toBe('payment');
    const twice = pay(o, 5);
    await checkOrder(o.id); // the watcher sees it without anyone submitting
    const flagged = await attention();
    expect(flagged.map((f) => f.kind).sort()).toEqual(expect.arrayContaining(['duplicate', 'wrong_token']));
    expect((await owner.request('POST', `/idle-payments/admin/transfers/${twice}/handled`)).status).toBe(403);
    expect((await admin.request('POST', `/idle-payments/admin/transfers/${twice}/handled`)).status).toBe(200);
    expect((await attention()).some((f) => f.signature === twice)).toBe(false);
  });

  it('does not release a late payment by itself; the admin can', async () => {
    const o = await order('smash');
    await expire(o.id);
    const r = await submit(o, pay(o, 5));
    expect(r.body).toMatchObject({ outcome: 'late', order: { status: 'expired', pay: null } });
    expect(await has('smash')).toBe(false);
    const row = (await attention()).find((f) => f.orderId === o.id);
    expect(row).toMatchObject({ kind: 'late', canRelease: true, amount: '5' });
    expect((await owner.request('POST', `/idle-payments/admin/orders/${o.id}/release`)).status).toBe(403);
    expect((await admin.request('POST', `/idle-payments/admin/orders/${o.id}/release`)).body.status).toBe('paid');
    expect(await has('smash')).toBe(true);
    expect((await admin.request('POST', `/idle-payments/admin/orders/${o.id}/release`)).status).toBe(409);
  });

  it('records nothing and releases nothing while Solana cannot be reached', async () => {
    const o = await order('tankriot');
    const sig = pay(o, 5);
    setRpcForTests(async () => { throw new Error('boom'); });
    const r = await submit(o, sig);
    expect(r.status).toBe(503);
    expect(r.body.error.code).toBe('chain_unavailable');
    expect((await owner.request('GET', `/idle-payments/orders/${o.id}`)).body.status).toBe('awaiting_payment');
    setRpcForTests(chain.rpc);
    expect((await submit(o, sig)).body.outcome).toBe('payment');
  });

  it('releases once when the same payment is submitted many times at once', async () => {
    const o = await order('tankriot', 'moderate');
    const sig = pay(o, 7);
    const all = await Promise.all([submit(o, sig), submit(o, sig), submit(o, sig), checkOrder(o.id)]);
    expect(all.slice(0, 3).every((r: any) => r.body.outcome === 'payment')).toBe(true);
    expect((await owned()).filter((p) => p.gameId === 'tankriot' && p.level === 'moderate')).toHaveLength(1);
  });

  it('one unreadable transaction does not hide the payment behind it, and nothing expires meanwhile', async () => {
    const o = await order('smash', 'moderate', secondAgent);
    const poison = pay(o, 1n);
    pay(o, 7);
    setRpcForTests(async (m, p) => { if (m === 'getTransaction' && (p as unknown[])[0] === poison) throw new Error('unsupported'); return chain.rpc(m, p); });
    await expect(checkOrder(o.id)).rejects.toMatchObject({ code: 'chain_unavailable' });
    expect(await has('smash', 'moderate', secondAgent)).toBe(true);
    setRpcForTests(chain.rpc);
  });

  it('sells nothing priced while payments are off, and a free file needs no payment', async () => {
    cfg.IDLE_PAYMENTS_ENABLED = false;
    const r = await buy('poker', 'beginner');
    expect(r.status).toBe(409);
    expect(r.body.error.code).toBe('payments_off');
    await admin.request('PUT', '/games/admin/fees', { items: [{ gameId: 'poker', level: 'beginner', fee: 0 }] });
    expect((await buy('poker', 'beginner')).body).toMatchObject({ status: 'paid', purchase: { fee: 0 } });
    cfg.IDLE_PAYMENTS_ENABLED = true;
  });

  it('refuses to quote when the configured token does not match the chain', async () => {
    cfg.IDLE_PAYMENT_DECIMALS = '6';
    const r = await buy('chess', 'beginner', secondAgent);
    expect(r.status, JSON.stringify(r.body)).toBe(503);
    expect(r.body.error.code).toBe('payments_misconfigured');
    cfg.IDLE_PAYMENT_DECIMALS = '9';
  });

  it('refuses to start with an incomplete or inconsistent configuration', () => {
    const ok = { GAME: '', IDLE_PAYMENTS_ENABLED: true, IDLE_PAYMENT_MINT: MINT, IDLE_PAYMENT_DECIMALS: '9', IDLE_PAYMENT_WALLET: WALLET, SOLANA_NETWORK: 'solana-devnet', SOLANA_RPC_URL: 'https://api.devnet.solana.com' };
    expect(() => assertIdlePaymentConfig(ok)).not.toThrow();
    expect(() => assertIdlePaymentConfig({ ...ok, IDLE_PAYMENTS_ENABLED: false, IDLE_PAYMENT_MINT: '' })).not.toThrow();
    for (const bad of [{ IDLE_PAYMENT_MINT: '' }, { IDLE_PAYMENT_WALLET: 'nope' }, { IDLE_PAYMENT_DECIMALS: '' }, { SOLANA_RPC_URL: '' }, { SOLANA_NETWORK: 'solana-mainnet' }, { IDLE_PAYMENT_MINT: 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v' }]) {
      expect(() => assertIdlePaymentConfig({ ...ok, ...bad }), JSON.stringify(bad)).toThrow(/refused to start/);
    }
    expect(() => assertIdlePaymentConfig({ ...ok, SOLANA_NETWORK: 'solana-mainnet', IDLE_PAYMENT_MAINNET: true })).not.toThrow();
  });
});
