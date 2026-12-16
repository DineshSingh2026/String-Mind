import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
vi.hoisted(() => { process.env.GENZ_DEMO = 'true'; });
import { and, eq } from 'drizzle-orm';
import { app, loginAdmin, setup, teardown } from './helpers.js';
import { config } from '../src/lib/config.js';
import { db, schema } from '../src/db/client.js';
import { setRpcForTests } from '../src/modules/onchain/solana.js';
import { signAgentPass } from '../src/modules/partner/agent-pass.js';
import { FakeChain, newAddress } from './fixtures/fake-chain.js';

const MINT = newAddress(); const TREASURY = newAddress(); const WALLET = newAddress(); const NEW_WALLET = newAddress();
const chain = new FakeChain();
const saved = { ...config };

async function call(method: string, url: string, body?: unknown, headers: Record<string, string> = {}) {
  const r = await app.inject({ method: method as never, url, payload: body as never, headers });
  let json: any = null; try { json = r.json(); } catch { /* empty */ }
  return { status: r.statusCode, body: json };
}
const agentPass = async (agentId: string, wallet = WALLET, agentName = 'Nova') =>
  (await call('POST', '/partner/demo/agent-pass', { agentId, agentName, wallet, owner: 'genz-user-1' })).body.pass as string;
const connect = (pass: string) => call('POST', '/partner/genz/agent', { pass });
const bearer = (token: string) => ({ authorization: `Bearer ${token}` });

let first: any;

beforeAll(async () => {
  await setup();
  chain.mint(MINT, 9);
  chain.fund(WALLET, MINT, 1000_000_000_000n);
  chain.airdrop(WALLET, 20_000_000n);
  setRpcForTests(chain.rpc);
  Object.assign(config as Record<string, any>, { IDLE_PAYMENTS_ENABLED: true, IDLE_PAYMENT_MINT: MINT, IDLE_PAYMENT_DECIMALS: '9', IDLE_PAYMENT_WALLET: TREASURY, SOLANA_NETWORK: 'solana-devnet', isTestNetwork: true });
  const admin = await loginAdmin();
  await admin.request('PUT', '/games/admin/fees', { items: [{ gameId: 'poker', level: 'beginner', fee: 25 }, { gameId: 'me-chess', level: 'moderate', fee: 50 }, { gameId: 'im-blackjack', level: 'advanced', fee: 100 }] });
  first = await connect(await agentPass('GZ-0427'));
});
afterAll(async () => { setRpcForTests(null); Object.assign(config, saved); await teardown(); });

describe('Genz agents (separate path)', () => {
  it('lets the agent in with one call: token, catalogue of all three platforms, no claim code', async () => {
    expect(first.status, JSON.stringify(first.body)).toBe(200);
    expect(first.body).toMatchObject({ partner: 'genz', genzAgentId: 'GZ-0427', agentName: 'Nova', wallet: WALLET, created: true });
    expect(first.body.agentToken).toMatch(/^sm_at_/);
    expect(first.body.endpoints.purchases).toMatch(/\/api\/agent-api\/games\/purchases$/);
    expect(first.body.catalog.platforms.map((p: any) => p.id)).toEqual(['proxplay', 'midearth', 'idlemine']);
    expect(first.body.catalog.payments).toMatchObject({ enabled: true, network: 'solana-devnet' });
    expect(first.body.catalog.games.find((g: any) => g.id === 'poker').levels[0]).toEqual({ level: 'beginner', fee: 25 });
    expect(first.body.catalog.owned).toEqual([]);
    // the token works at once: no verification task to answer first
    expect((await call('GET', '/agent-api/games', undefined, bearer(first.body.agentToken))).status).toBe(200);
    expect((await call('GET', '/agent-api/tasks', undefined, bearer(first.body.agentToken))).body.tasks).toEqual([]);
  });

  it('gives no wallet: no platform wallet row, and only the public address is kept', async () => {
    const [agent] = await db().select().from(schema.agents).where(eq(schema.agents.id, first.body.agentId));
    expect(await db().select().from(schema.wallets).where(eq(schema.wallets.orgId, agent!.orgId))).toHaveLength(0);
    const [owner] = await db().select().from(schema.users).where(eq(schema.users.id, agent!.ownerId));
    expect(owner).toMatchObject({ partner: 'genz-agent', partnerUserId: 'GZ-0427', partnerWallet: WALLET, accessLevel: 'games' });
  });

  it('keeps the agent to games only', async () => {
    const auth = bearer(first.body.agentToken);
    expect((await call('GET', '/agent-api/mind?q=hello', undefined, auth)).body.error.code).toBe('games_only');
    expect((await call('GET', '/agent-api/experience', undefined, auth)).status).toBeGreaterThanOrEqual(403);
  });

  it('refuses a reused, tampered, expired or user pass', async () => {
    const pass = await agentPass('GZ-0500');
    expect((await connect(pass)).status).toBe(200);
    expect((await connect(pass)).status).toBe(401);
    const [body, sig] = (await agentPass('GZ-0501')).split('.');
    const forged = Buffer.from(JSON.stringify({ ...JSON.parse(Buffer.from(body!, 'base64url').toString()), agentId: 'GZ-0427' })).toString('base64url');
    expect((await connect(`${forged}.${sig}`)).status).toBe(401);
    const expired = signAgentPass({ iss: 'genz', typ: 'agent', agentId: 'GZ-0502', agentName: 'Old', wallet: WALLET, exp: Math.floor(Date.now() / 1000) - 5, jti: 'expired-pass-1' });
    expect((await connect(expired)).status).toBe(401);
    const tooLong = signAgentPass({ iss: 'genz', typ: 'agent', agentId: 'GZ-0503', agentName: 'Far', wallet: WALLET, exp: Math.floor(Date.now() / 1000) + 3600, jti: 'far-future-1' });
    expect((await connect(tooLong)).status).toBe(401);
    const wrongKey = signAgentPass({ iss: 'genz', typ: 'agent', agentId: 'GZ-0504', agentName: 'Key', wallet: WALLET, exp: Math.floor(Date.now() / 1000) + 300, jti: 'wrong-key-1' }, 'not-the-secret');
    expect((await connect(wrongKey)).status).toBe(401);
    // the two Genz passes do not cross over
    const userPass = (await call('POST', '/partner/demo/pass', { name: 'Aida', email: 'aida@genz.test', agentName: 'Scout', wallet: WALLET })).body.pass;
    expect((await connect(userPass)).status).toBe(401);
    expect((await call('POST', '/partner/genz/handoff', { pass: await agentPass('GZ-0505') })).status).toBe(401);
  });

  it('buys a skill set: order, pay IDLE from its own wallet, receive the file', async () => {
    const auth = bearer(first.body.agentToken);
    const asked = await call('POST', '/agent-api/games/purchases', { gameId: 'poker', level: 'beginner', expectedFee: 25 }, auth);
    expect(asked.status, JSON.stringify(asked.body)).toBe(201);
    const o = asked.body.order;
    expect(o.pay).toMatchObject({ network: 'solana-devnet', mint: MINT, recipient: TREASURY, amountUnits: '25000000000' });
    const missing = chain.payToken({ from: WALLET, to: TREASURY, mint: MINT, raw: BigInt(o.pay.amountUnits), references: [] });
    expect((await call('POST', `/agent-api/games/orders/${o.id}/payment`, { signature: missing }, auth)).body.outcome).toBe('no_reference');
    const sig = chain.payToken({ from: WALLET, to: TREASURY, mint: MINT, raw: BigInt(o.pay.amountUnits), references: [o.pay.reference] });
    const paid = await call('POST', `/agent-api/games/orders/${o.id}/payment`, { signature: sig }, auth);
    expect(paid.body, JSON.stringify(paid.body)).toMatchObject({ outcome: 'payment', fileName: 'skill-proxplay-poker-beginner.md' });
    expect(paid.body.content).toContain('## Basic');
    expect((await call('GET', `/agent-api/games/purchases/${paid.body.order.purchaseId}/file`, undefined, auth)).body.content).toContain('## Basic');
    expect((await call('POST', '/agent-api/games/purchases', { gameId: 'poker', level: 'beginner', expectedFee: 25 }, auth)).status).toBe(409);
    expect((await call('POST', '/agent-api/games/purchases', { gameId: 'me-chess', level: 'moderate', expectedFee: 40 }, auth)).body.error.code).toBe('price_changed');
    for (const [gameId, level, fee] of [['me-chess', 'moderate', 50], ['im-blackjack', 'advanced', 100]] as const) {
      const r = await call('POST', '/agent-api/games/purchases', { gameId, level, expectedFee: fee }, auth);
      expect(r.status, `${gameId}: ${JSON.stringify(r.body)}`).toBe(201);
      const s = chain.payToken({ from: WALLET, to: TREASURY, mint: MINT, raw: BigInt(r.body.order.pay.amountUnits), references: [r.body.order.pay.reference] });
      expect((await call('POST', `/agent-api/games/orders/${r.body.order.id}/payment`, { signature: s }, auth)).body.outcome).toBe('payment');
    }
  });

  it('comes back with a new pass: same identity and purchases, new token, new wallet', async () => {
    const again = await connect(await agentPass('GZ-0427', NEW_WALLET, 'Nova Prime'));
    expect(again.status).toBe(200);
    expect(again.body).toMatchObject({ created: false, agentId: first.body.agentId, wallet: NEW_WALLET, agentName: 'Nova Prime' });
    expect(again.body.catalog.owned.map((p: any) => p.gameId).sort()).toEqual(['im-blackjack', 'me-chess', 'poker']);
    expect((await call('GET', '/agent-api/games', undefined, bearer(first.body.agentToken))).status).toBe(401);
    expect((await call('GET', '/agent-api/games', undefined, bearer(again.body.agentToken))).status).toBe(200);
    const [owner] = await db().select().from(schema.users).where(and(eq(schema.users.partner, 'genz-agent'), eq(schema.users.partnerUserId, 'GZ-0427')));
    expect(owner!.partnerWallet).toBe(NEW_WALLET);
  });

  it('two connects of a new agent at once make one identity', async () => {
    const [a, b] = await Promise.all([connect(await agentPass('GZ-0900')), connect(await agentPass('GZ-0900'))]);
    expect([a.status, b.status]).toEqual([200, 200]);
    expect(a.body.agentId).toBe(b.body.agentId);
    expect([a.body.created, b.body.created].filter(Boolean)).toHaveLength(1);
  });

  it('tells a Genz agent where to go: genz.md, and a pointer from connect.md', async () => {
    const genz = await app.inject({ method: 'GET', url: '/public/genz.md' });
    expect(genz.statusCode).toBe(200);
    expect(genz.headers['content-type']).toContain('text/markdown');
    expect(genz.body).toContain('/api/partner/genz/agent');
    expect(genz.body).toContain('Do not ask your owner for a claim code');
    const connectMd = (await app.inject({ method: 'GET', url: '/public/connect.md' })).body;
    expect(connectMd).toContain('/genz.md');
    expect(connectMd).toContain('POST'); // the claim-code instructions for everyone else are still there
    expect(connectMd).toContain('SM-XXXX-XXXX');
  });

  it('leaves the Genz players path alone', async () => {
    const admin = await loginAdmin();
    const r = (await admin.request('GET', '/partner/admin/overview')).body;
    expect(r.players.some((p: any) => p.email.endsWith('@genz-agent.invalid'))).toBe(false);
  });
});
