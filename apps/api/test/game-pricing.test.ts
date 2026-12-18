// Game skill set prices (2026-12-18, XLabs Studio report): 0 next to a real price never makes a level free, every paid
// level is sold in every open token (the missing currency worked out from the admin's IDLE rate), and a free level is
// ordered with gameId and level only.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { app, loginAdmin, setup, teardown, type Client } from './helpers.js';
import { config } from '../src/lib/config.js';
import { db, schema } from '../src/db/client.js';
import { setRpcForTests } from '../src/modules/onchain/solana.js';
import { checkPriceInput, effectivePrice, parseRate } from '../src/modules/games/pricing.js';
import { FakeChain, newAddress } from './fixtures/fake-chain.js';

const MINT = newAddress(); const USDC = newAddress(); const USDT = newAddress(); const TREASURY = newAddress();
const chain = new FakeChain();
const saved = { ...config };

async function call(method: string, url: string, body?: unknown, headers: Record<string, string> = {}) {
  const r = await app.inject({ method: method as never, url, payload: body as never, headers });
  let json: any = null; try { json = r.json(); } catch { /* empty */ }
  return { status: r.statusCode, body: json };
}
const bearer = (token: string) => ({ authorization: `Bearer ${token}` });
const levelOf = async (gameId: string, level: string) =>
  (await call('GET', '/public/games')).body.games.find((g: any) => g.id === gameId).levels.find((l: any) => l.level === level);

let admin: Client; let token: string;

beforeAll(async () => {
  await setup();
  chain.mint(MINT, 9); chain.mint(USDC, 6); chain.mint(USDT, 6);
  setRpcForTests(chain.rpc);
  Object.assign(config as Record<string, any>, {
    IDLE_PAYMENTS_ENABLED: true, IDLE_PAYMENT_MINT: MINT, IDLE_PAYMENT_DECIMALS: '9', IDLE_PAYMENT_WALLET: TREASURY,
    USDC_MINT: USDC, USDC_DECIMALS: 6, USDT_MINT: USDT, USDT_DECIMALS: 6, SOLANA_NETWORK: 'solana-devnet', isTestNetwork: true,
  });
  admin = await loginAdmin();
  const reg = await call('POST', '/agent-api/register', { name: 'Pricing Probe', model: 'gpt-x', framework: 'xlabs-studio' });
  expect(reg.status, JSON.stringify(reg.body)).toBe(201);
  token = reg.body.agentToken;
});
afterAll(async () => { setRpcForTests(null); Object.assign(config, saved); await teardown(); });

describe('price rules (no database)', () => {
  const rate = parseRate('5');
  it('is free only when every price set is 0', () => {
    expect(effectivePrice({ fee: 0, usdUnits: null }, rate).free).toBe(true);
    expect(effectivePrice({ fee: null, usdUnits: '0' }, rate).free).toBe(true);
    expect(effectivePrice({ fee: 0, usdUnits: '0' }, rate).free).toBe(true);
    // the live data of 2026-12-18: 0 IDLE next to 10 USD
    expect(effectivePrice({ fee: 0, usdUnits: '10000000' }, rate)).toMatchObject({ free: false, idle: 50n, usd: 10_000_000n, idleFromRate: true });
    expect(effectivePrice({ fee: 25, usdUnits: '0' }, rate)).toMatchObject({ free: false, idle: 25n, usd: 5_000_000n, usdFromRate: true });
  });
  it('rounds the worked-out price up, never down, and a typed price always wins', () => {
    expect(effectivePrice({ fee: null, usdUnits: '1500000' }, rate).idle).toBe(8n); // 7.5 IDLE → 8
    expect(effectivePrice({ fee: 7, usdUnits: null }, parseRate('3')).usd).toBe(2_340_000n); // 2.333… USD → 2.34
    expect(effectivePrice({ fee: 99, usdUnits: '10000000' }, rate)).toMatchObject({ idle: 99n, usd: 10_000_000n, idleFromRate: false, usdFromRate: false });
  });
  it('with no rate, sells only in the currencies typed', () => {
    expect(effectivePrice({ fee: null, usdUnits: '10000000' }, null)).toMatchObject({ idle: null, usd: 10_000_000n });
  });
  it('refuses 0 next to a real price, and bad rates', () => {
    expect(() => checkPriceInput('Poker Basic', 0, '10')).toThrow(/0 means free/);
    expect(() => checkPriceInput('Poker Basic', 25, '0')).toThrow(/0 means free/);
    expect(() => checkPriceInput('Poker Basic', 0, '0')).not.toThrow();
    expect(() => checkPriceInput('Poker Basic', null, '10')).not.toThrow();
    expect(() => checkPriceInput('Poker Basic', 25, '4.99')).not.toThrow();
    for (const bad of ['0', '-1', 'abc', '1.1234567']) expect(() => parseRate(bad), bad).toThrow();
  });
});

describe('the catalogue and buying', () => {
  it('a level stored as 0 IDLE + 10 USD (the live data) is paid, in IDLE, USDC and USDT', async () => {
    // write the row as it was found live, bypassing the admin check that now refuses it
    await db().insert(schema.gameSkillFees).values({ gameId: 'poker', level: 'beginner', fee: 0, usdUnits: '10000000' })
      .onConflictDoUpdate({ target: [schema.gameSkillFees.gameId, schema.gameSkillFees.level], set: { fee: 0, usdUnits: '10000000' } });
    const pub = await call('GET', '/public/games');
    expect(pub.body.pricing).toEqual({ idlePerUsd: '5' });
    expect(await levelOf('poker', 'beginner')).toEqual({
      level: 'beginner', fee: 50, usd: '10', onSale: true, free: false,
      prices: [{ asset: 'IDLE', amount: '50' }, { asset: 'USDC', amount: '10' }, { asset: 'USDT', amount: '10' }],
    });
    // signed-in catalogue says the same
    const signed = await call('GET', '/agent-api/games', undefined, bearer(token));
    expect(signed.body.games.find((g: any) => g.id === 'poker').levels[0]).toEqual(await levelOf('poker', 'beginner'));
    // and it cannot be taken for free
    const r = await call('POST', '/agent-api/games/purchases', { gameId: 'poker', level: 'beginner' }, bearer(token));
    expect(r.status).toBe(400);
    expect(r.body.error.message).toMatch(/State the price you read/);
    for (const [asset, expectedPrice] of [['USDT', '10'], ['IDLE', '50']]) {
      const o = await call('POST', '/agent-api/games/purchases', { gameId: 'poker', level: 'beginner', asset, expectedPrice }, bearer(token));
      expect(o.status, JSON.stringify(o.body)).toBe(201);
      expect(o.body).toMatchObject({ status: 'awaiting_payment', order: { asset, price: expectedPrice } });
    }
    // the admin page shows the stray 0 as empty, so saving the row again cleans it
    const ov = await admin.request('GET', '/games/admin/overview');
    expect(ov.body.games.find((g: any) => g.id === 'poker').levels[0].set).toEqual({ fee: null, usd: '10' });
  });

  it('the admin cannot save 0 next to a real price, and nothing in the batch is saved', async () => {
    const r = await admin.request('PUT', '/games/admin/fees', { items: [
      { gameId: 'chess', level: 'beginner', fee: 30, usd: '6' },
      { gameId: 'chess', level: 'moderate', fee: 0, usd: '15' },
    ] });
    expect(r.status).toBe(400);
    expect(r.body.error.code).toBe('mixed_free_price');
    expect((await levelOf('chess', 'beginner')).onSale).toBe(false);
    const [row] = await db().select().from(schema.gameSkillFees).where(eq(schema.gameSkillFees.gameId, 'chess'));
    expect(row).toBeUndefined();
  });

  it('the admin sets the rate; turning it off sells only the typed currency', async () => {
    expect((await admin.request('PUT', '/games/admin/fees', { items: [{ gameId: 'chess', level: 'moderate', fee: null, usd: '15' }] })).status).toBe(200);
    expect((await levelOf('chess', 'moderate')).fee).toBe(75);
    expect((await admin.request('PUT', '/games/admin/pricing', { idlePerUsd: '2.5' })).status).toBe(200);
    expect(await levelOf('chess', 'moderate')).toMatchObject({ fee: 38, usd: '15' }); // 37.5 → 38
    expect((await admin.request('PUT', '/games/admin/pricing', { idlePerUsd: '0' })).status).toBe(400);
    expect((await call('PUT', '/games/admin/pricing', { idlePerUsd: '1' })).status).toBe(401);
    expect((await admin.request('PUT', '/games/admin/pricing', { idlePerUsd: null })).status).toBe(200);
    expect(await levelOf('chess', 'moderate')).toMatchObject({ fee: null, usd: '15', prices: [{ asset: 'USDC', amount: '15' }, { asset: 'USDT', amount: '15' }] });
    expect((await admin.request('PUT', '/games/admin/pricing', { idlePerUsd: '5' })).status).toBe(200);
  });

  it('a free level is ordered with gameId and level only, and comes back at once', async () => {
    expect((await admin.request('PUT', '/games/admin/fees', { items: [{ gameId: 'chess', level: 'advanced', fee: 0, usd: '0' }] })).status).toBe(200);
    expect(await levelOf('chess', 'advanced')).toEqual({ level: 'advanced', fee: 0, usd: '0', onSale: true, free: true, prices: [] });
    const r = await call('POST', '/agent-api/games/purchases', { gameId: 'chess', level: 'advanced' }, bearer(token));
    expect(r.status, JSON.stringify(r.body)).toBe(201);
    expect(r.body).toMatchObject({ status: 'paid', order: null });
    expect(typeof r.body.content).toBe('string');
  });
});
