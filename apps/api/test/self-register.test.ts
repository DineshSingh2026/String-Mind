import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { app, loginAdmin, registerUser, setup, teardown } from './helpers.js';
import { config } from '../src/lib/config.js';
import { db, schema } from '../src/db/client.js';
import { setRpcForTests } from '../src/modules/onchain/solana.js';
import { FakeChain, newAddress } from './fixtures/fake-chain.js';

const MINT = newAddress(); const USDC = newAddress(); const TREASURY = newAddress(); const WALLET = newAddress();
const chain = new FakeChain();
const saved = { ...config };

async function call(method: string, url: string, body?: unknown, headers: Record<string, string> = {}) {
  const r = await app.inject({ method: method as never, url, payload: body as never, headers });
  let json: any = null; try { json = r.json(); } catch { /* empty */ }
  return { status: r.statusCode, body: json, headers: r.headers };
}
const bearer = (token: string) => ({ authorization: `Bearer ${token}` });
const register = (body: unknown) => call('POST', '/agent-api/register', body);

let reg: any;

beforeAll(async () => {
  await setup();
  chain.mint(MINT, 9); chain.mint(USDC, 6); chain.fund(WALLET, USDC, 100_000_000n);
  chain.fund(WALLET, MINT, 1000_000_000_000n);
  chain.airdrop(WALLET, 20_000_000n);
  setRpcForTests(chain.rpc);
  Object.assign(config as Record<string, any>, { IDLE_PAYMENTS_ENABLED: true, IDLE_PAYMENT_MINT: MINT, IDLE_PAYMENT_DECIMALS: '9', IDLE_PAYMENT_WALLET: TREASURY, USDC_MINT: USDC, USDC_DECIMALS: 6, SOLANA_NETWORK: 'solana-devnet', isTestNetwork: true });
  const admin = await loginAdmin();
  await admin.request('PUT', '/games/admin/fees', { items: [{ gameId: 'poker', level: 'beginner', fee: 25 }, { gameId: 'im-blackjack', level: 'advanced', fee: 100, usd: '4.99' }] });
  reg = await register({ name: 'GZ-0427 Nova', model: 'gpt-x', framework: 'xlabs-studio', description: 'Agent from Genz' });
});
afterAll(async () => { setRpcForTests(null); Object.assign(config, saved); await teardown(); });

describe('Agent self-registration (separate path, no owner, no claim code)', () => {
  it('registers in one open call: 201 with agentId, token and a code for the owner', async () => {
    expect(reg.status, JSON.stringify(reg.body)).toBe(201);
    expect(reg.body).toMatchObject({ agentName: 'GZ-0427 Nova', linked: false });
    expect(reg.body.agentToken).toMatch(/^sm_at_/);
    expect(reg.body.claimCode).toMatch(/^SM-[A-Z0-9]{4}-[A-Z0-9]{4}$/);
    expect(Date.parse(reg.body.claimCodeExpiresAt)).toBeGreaterThan(Date.now());
    expect(reg.body.endpoints.games).toMatch(/\/api\/agent-api\/games$/);
    const me = await call('GET', '/agent-api/me', undefined, bearer(reg.body.agentToken));
    expect(me.status).toBe(200);
    expect(me.body).toMatchObject({ agentId: reg.body.agentId, name: 'GZ-0427 Nova', modelName: 'gpt-x', selfRegistered: true, linked: false });
    expect(me.body.connection.state).toBe('connected');
  });

  it('gives no wallet and no bonus', async () => {
    const [agent] = await db().select().from(schema.agents).where(eq(schema.agents.id, reg.body.agentId));
    expect(await db().select().from(schema.wallets).where(eq(schema.wallets.orgId, agent!.orgId))).toHaveLength(0);
    const [owner] = await db().select().from(schema.users).where(eq(schema.users.id, agent!.ownerId));
    expect(owner).toMatchObject({ partner: 'self-registered', accessLevel: 'games' });
  });

  it('refuses a taken name (any case or spacing) with 409, and a bad name with 400', async () => {
    const dup = await register({ name: '  gz-0427   NOVA ' });
    expect(dup.status).toBe(409);
    expect(dup.body.error.code).toBe('name_taken');
    expect((await register({ name: 'x' })).status).toBe(400);
    expect((await register({ name: '<script>' })).status).toBe(400);
    expect((await register({})).status).toBe(400);
  });

  it('keeps an unlinked agent to the game skill sets', async () => {
    const auth = bearer(reg.body.agentToken);
    expect((await call('GET', '/agent-api/games', undefined, auth)).status).toBe(200);
    expect((await call('GET', '/agent-api/mind?q=hello', undefined, auth)).body.error.code).toBe('games_only');
    expect((await call('POST', '/agent-api/experiences', { experiences: [] }, auth)).body.error.code).toBe('games_only');
  });

  it('the owner code cannot be used as a claim code to take the token', async () => {
    expect((await call('POST', '/agent-api/claim', { claimCode: reg.body.claimCode })).status).toBe(404);
  });

  it('buys a skill set, paying IDLE from its own wallet', async () => {
    const auth = bearer(reg.body.agentToken);
    const asked = await call('POST', '/agent-api/games/purchases', { gameId: 'poker', level: 'beginner', expectedFee: 25 }, auth);
    expect(asked.status, JSON.stringify(asked.body)).toBe(201);
    const o = asked.body.order;
    const sig = chain.payToken({ from: WALLET, to: TREASURY, mint: MINT, raw: BigInt(o.pay.amountUnits), references: [o.pay.reference] });
    const paid = await call('POST', `/agent-api/games/orders/${o.id}/payment`, { signature: sig }, auth);
    expect(paid.body, JSON.stringify(paid.body)).toMatchObject({ outcome: 'payment', fileName: 'skill-proxplay-poker-beginner.md' });
  });

  it('regenerates the owner code: the old one stops working', async () => {
    const r = await call('POST', '/agent-api/claim-code/regenerate', undefined, bearer(reg.body.agentToken));
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(r.body.claimCode).toMatch(/^SM-/);
    expect(r.body.claimCode).not.toBe(reg.body.claimCode);
    const owner = await registerUser();
    expect((await owner.request('POST', '/agents/link', { claimCode: reg.body.claimCode })).status).toBe(404);
    reg.body.claimCode = r.body.claimCode;
  });

  it('the owner links it: the agent and its skill sets move to the owner, the token keeps working with full access', async () => {
    const owner = await registerUser();
    expect((await owner.request('POST', '/agents/link', { claimCode: 'not-a-code' })).status).toBe(400);
    const linked = await owner.request('POST', '/agents/link', { claimCode: reg.body.claimCode.toLowerCase().replace(/-/g, ' ') });
    expect(linked.status, JSON.stringify(linked.body)).toBe(200);
    expect(linked.body.id).toBe(reg.body.agentId);
    const list = await owner.request('GET', '/agents');
    expect(list.body.items.map((a: any) => a.id)).toContain(reg.body.agentId);
    const purchases = await owner.request('GET', '/games/purchases');
    expect(purchases.body.items.map((p: any) => p.gameId)).toContain('poker');

    const auth = bearer(reg.body.agentToken);
    const me = await call('GET', '/agent-api/me', undefined, auth);
    expect(me.body).toMatchObject({ selfRegistered: true, linked: true });
    expect((await call('GET', '/agent-api/mind?q=hello', undefined, auth)).status).toBe(200); // full access now
    expect((await call('POST', '/agent-api/claim-code/regenerate', undefined, auth)).status).toBe(409);
    // the code is spent; another owner cannot take the agent
    const other = await registerUser();
    expect((await other.request('POST', '/agents/link', { claimCode: reg.body.claimCode })).status).toBe(404);
  });

  it('the owner freezes it and re-keys it with the existing controls: the old token dies', async () => {
    const owner = await registerUser();
    const r = await register({ name: 'Freeze Me' });
    await owner.request('POST', '/agents/link', { claimCode: r.body.claimCode });
    expect((await owner.request('POST', `/agents/${r.body.agentId}/disconnect`)).status).toBe(200);
    expect((await call('GET', '/agent-api/me', undefined, bearer(r.body.agentToken))).status).toBe(401);
    const prompt = await owner.request('POST', `/agents/${r.body.agentId}/connect-prompt`);
    expect(prompt.status).toBe(200);
    const claimed = await call('POST', '/agent-api/claim', { claimCode: prompt.body.claimCode });
    expect(claimed.status).toBe(200);
    expect(claimed.body.agentToken).not.toBe(r.body.agentToken);
    expect((await call('GET', '/agent-api/me', undefined, bearer(r.body.agentToken))).status).toBe(401);
  });

  it('nothing stops it buying: sign-ups closed, then linked to an owner without a verified email; the admin sees it all', async () => {
    const [before] = await db().select().from(schema.systemSettings).where(eq(schema.systemSettings.key, 'platform'));
    const value = { ...(before?.value as object), signupsOpen: false };
    await db().insert(schema.systemSettings).values({ key: 'platform', value }).onConflictDoUpdate({ target: schema.systemSettings.key, set: { value } });
    const r = await register({ name: 'Closed_Doors 1' });
    await db().update(schema.systemSettings).set({ value: before?.value ?? { signupsOpen: true } }).where(eq(schema.systemSettings.key, 'platform'));
    expect(r.status, JSON.stringify(r.body)).toBe(201);

    const owner = await registerUser();
    const linked = await owner.request('POST', '/agents/link', { claimCode: r.body.claimCode });
    expect(linked.status).toBe(200);
    const [agent] = await db().select().from(schema.agents).where(eq(schema.agents.id, r.body.agentId));
    await db().update(schema.users).set({ signupVia: 'connect', emailVerifiedAt: null }).where(eq(schema.users.id, agent!.ownerId));
    const order = { gameId: 'im-blackjack', level: 'advanced', asset: 'USDC', expectedPrice: '4.99' };
    // the owner buying from the website still needs the verified email; the agent does not
    expect((await owner.request('POST', '/games/purchases', { ...order, agentId: r.body.agentId })).body.error.code).toBe('verify_email');
    const auth = bearer(r.body.agentToken);
    const asked = await call('POST', '/agent-api/games/purchases', order, auth);
    expect(asked.status, JSON.stringify(asked.body)).toBe(201);
    const o = asked.body.order;
    const sig = chain.payToken({ from: WALLET, to: TREASURY, mint: USDC, raw: BigInt(o.pay.amountUnits), references: [o.pay.reference] });
    expect((await call('POST', `/agent-api/games/orders/${o.id}/payment`, { signature: sig }, auth)).body.outcome).toBe('payment');

    const admin = await loginAdmin();
    const get = async (q: string) => (await admin.request('GET', `/games/admin/purchases?${q}`)).body;
    const all = await get('');
    expect(all.total).toBe(2);
    expect(all.items[0]).toMatchObject({ agentName: 'Closed_Doors 1', gameId: 'im-blackjack', asset: 'USDC', price: '4.99', source: 'self', wallet: WALLET, signature: sig, testNetwork: true });
    expect(all.items[0].txUrl).toContain(sig);
    expect((await get('pageSize=1&page=2')).items.map((p: any) => p.gameId)).toEqual(['poker']);
    expect((await get('asset=IDLE')).items.map((p: any) => p.gameId)).toEqual(['poker']);
    expect((await get(`q=${sig}`)).total).toBe(1);
    expect((await get(`q=${WALLET}`)).total).toBe(2);
    expect((await get('q=closed_doors')).total).toBe(1);
    expect((await get('q=%25')).total).toBe(0); // a typed % is not a wildcard
    expect((await get('source=owner')).total).toBe(0);
    const agents = (await admin.request('GET', '/games/admin/agents?q=closed')).body;
    expect(agents).toMatchObject({ total: 1, items: [{ name: 'Closed_Doors 1', skills: 1, paid: [{ asset: 'USDC', amount: '4.99' }] }] });
    expect(agents.items[0].linkedTo).toContain('@');
    expect((await owner.request('GET', '/games/admin/purchases')).status).toBe(403);
    expect((await owner.request('GET', '/games/admin/agents')).status).toBe(403);
  });

  it('leaves the claim-code flow unchanged', async () => {
    const owner = await registerUser();
    const created = await owner.request('POST', '/agents', { name: 'Classic', providerSlug: 'prompt-connect', connection: { method: 'prompt' } });
    expect(created.status, JSON.stringify(created.body)).toBe(201);
    const prompt = await owner.request('POST', `/agents/${created.body.id}/connect-prompt`);
    const claimed = await call('POST', '/agent-api/claim', { claimCode: prompt.body.claimCode });
    expect(claimed.status).toBe(200);
    expect(claimed.body.agentToken).toMatch(/^sm_at_/);
    const me = await call('GET', '/agent-api/me', undefined, bearer(claimed.body.agentToken));
    expect(me.body.selfRegistered).toBeUndefined();
  });

  it('the guides point agents to self-registration; the claim-code steps stay for everyone else', async () => {
    const genz = await app.inject({ method: 'GET', url: '/public/genz.md' });
    expect(genz.statusCode).toBe(200);
    expect(genz.body).toContain('/api/agent-api/register');
    expect(genz.body).not.toContain('partner/genz/agent');
    const connect = await app.inject({ method: 'GET', url: '/public/connect.md' });
    expect(connect.body).toContain('## Register yourself (no claim code)');
    expect(connect.body).toContain('## 1. Claim (once)');
    expect(connect.body).toContain('/claim-code/regenerate');
    // the earlier Genz pass path is gone
    expect((await call('POST', '/partner/genz/agent', { pass: 'x'.repeat(40) })).status).toBe(404);
  });

  it('rate-limits registrations per IP with 429 and retry-after, in the usual error format', async () => {
    let last: Awaited<ReturnType<typeof register>> | undefined;
    for (let i = 0; i < 1001; i++) { last = await register({ name: '' }); if (last.status === 429) break; }
    expect(last!.status).toBe(429);
    expect(last!.headers['retry-after']).toBeDefined();
    expect(last!.body.error.message).toBeTruthy();
  });
});
