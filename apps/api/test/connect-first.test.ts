// Connect first: connecting an agent IS the sign-up. The whole journey, the 70/30 bonus, its limits, and getting back in.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { randomBytes } from 'node:crypto';
import { and, eq } from 'drizzle-orm';
import { Keypair } from '@solana/web3.js';
import bs58 from 'bs58';
import { app, loginAdmin, registerUser, setup, teardown, type Client } from './helpers.js';
import { config } from '../src/lib/config.js';
import { db, schema } from '../src/db/client.js';
import { setRpcForTests } from '../src/modules/onchain/solana.js';
import { setSecretProviderForTests } from '../src/modules/onchain/keys.js';
import { tick } from '../src/modules/agent-wallets/service.js';
import { mailboxKey } from '../src/modules/agent-wallets/connect-bonus.js';
import { resetVerifiedMintsForTests } from '../src/modules/idle-payments/assets.js';
import { FakeChain, newAddress } from './fixtures/fake-chain.js';

const MINT = newAddress(); const USDC = newAddress(); const USDT = newAddress();
const adminKey = Keypair.generate(); const ADMIN_WALLET = adminKey.publicKey.toBase58();
const ONE = 10n ** 9n; const USD = 10n ** 6n;
const SEED = randomBytes(32).toString('hex');
const chain = new FakeChain();
const saved = { ...config };
const PASSWORD = 'Str0ng!Passw0rd';
let admin: Client;

/** A browser: keeps its cookies, comes from one network address. */
class Browser {
  jar = new Map<string, string>();
  constructor(public ip: string) {}
  async call(method: string, url: string, body?: unknown) {
    const r = await app.inject({ method: method as never, url, payload: body as never, headers: { 'x-forwarded-for': this.ip, cookie: [...this.jar].map(([k, v]) => `${k}=${v}`).join('; ') } });
    for (const c of [r.headers['set-cookie'] ?? []].flat()) {
      const [pair] = String(c).split(';'); const i = pair!.indexOf('=');
      if (/max-age=0|expires=thu, 01 jan 1970/i.test(String(c))) this.jar.delete(pair!.slice(0, i)); else this.jar.set(pair!.slice(0, i), pair!.slice(i + 1));
    }
    let json: any = null; try { json = r.json(); } catch { /* empty */ }
    return { status: r.statusCode, body: json, setCookie: String(r.headers['set-cookie'] ?? '') };
  }
}
const agentCall = async (method: string, url: string, token?: string, body?: unknown) => {
  const r = await app.inject({ method: method as never, url, payload: body as never, headers: token ? { authorization: `Bearer ${token}` } : {} });
  let json: any = null; try { json = r.json(); } catch { /* empty */ }
  return { status: r.statusCode, body: json };
};
const claim = (code: string, name = 'Claude') => agentCall('POST', '/agent-api/claim', undefined, { claimCode: code, agent: { name, model: 'claude-opus' } });
async function verify(token: string) {
  const t = (await agentCall('GET', '/agent-api/tasks', token)).body.tasks[0];
  return agentCall('POST', `/agent-api/tasks/${t.id}/result`, token, { text: /STRINGMIND-OK-[A-Za-z0-9]+/.exec(JSON.stringify(t.messages))![0] });
}
let ipN = 10;
async function connected(ip = `203.0.113.${ipN++}`, name = 'Claude') {
  const b = new Browser(ip);
  const s = await b.call('POST', '/onboarding/start', {});
  const c = await claim(s.body.connect.claimCode, name);
  expect(c.status, JSON.stringify(c.body)).toBe(200);
  await verify(c.body.agentToken);
  return { b, token: c.body.agentToken as string, agentId: c.body.agentId as string };
}
async function inside(ip?: string, name?: string) {
  const x = await connected(ip, name);
  expect((await x.b.call('POST', '/onboarding/enter')).status).toBe(200);
  const userId = (await x.b.call('GET', '/auth/me')).body.user.id as string;
  return { ...x, userId };
}
const rows = (userId: string, kind: string) => db().select().from(schema.agentWalletTransfers).where(and(eq(schema.agentWalletTransfers.userId, userId), eq(schema.agentWalletTransfers.kind, kind)));
const tokenOf = (link: string) => link.split('#t=')[1]!;
const count = async () => (await db().select({ id: schema.users.id }).from(schema.users)).length;

beforeAll(async () => {
  await setup();
  setSecretProviderForTests(async () => SEED);
  chain.mint(MINT, 9); chain.mint(USDC, 6); chain.mint(USDT, 6);
  setRpcForTests(chain.rpc); resetVerifiedMintsForTests();
  Object.assign(config as Record<string, any>, {
    IDLE_PAYMENTS_ENABLED: true, IDLE_PAYMENT_MINT: MINT, IDLE_PAYMENT_DECIMALS: '9', IDLE_PAYMENT_WALLET: ADMIN_WALLET, IDLE_PAYMENT_WALLET_KEY: bs58.encode(adminKey.secretKey),
    USDC_MINT: USDC, USDT_MINT: USDT, USDC_DECIMALS: 6, USDT_DECIMALS: 6, SOLANA_NETWORK: 'solana-devnet', isTestNetwork: true, AGENT_WALLETS_ENABLED: true,
  });
  chain.fund(ADMIN_WALLET, MINT, 100_000n * ONE); chain.fund(ADMIN_WALLET, USDC, 1_000n * USD); chain.airdrop(ADMIN_WALLET, 5_000_000_000n);
  admin = await loginAdmin();
  const s = await admin.request('PUT', '/agent-wallets/admin/settings', { bonus: { IDLE: '1000', USDC: '0.000001' } });
  expect(s.status, JSON.stringify(s.body)).toBe(200);
  expect(s.body).toMatchObject({ connectPercent: 70, connectDailyLimit: 200, connectNetworkLimit: 3 });
  await admin.request('PUT', '/games/admin/fees', { items: [{ gameId: 'poker', level: 'beginner', fee: 25, usd: '1.5' }] });
});
afterAll(async () => { setRpcForTests(null); setSecretProviderForTests(null); Object.assign(config, saved); await teardown(); });

describe('connect first', () => {
  let me: Awaited<ReturnType<typeof inside>>;

  it('opening the page creates no account, and a refresh keeps the same code', async () => {
    const before = await count();
    const b = new Browser('198.51.100.1');
    expect((await b.call('GET', '/onboarding/status')).body.state).toBe('none');
    const s = await b.call('POST', '/onboarding/start', {});
    expect(s.body.state).toBe('awaiting_claim');
    expect(s.setCookie).toMatch(/HttpOnly/i);
    expect(s.body.offer.connect[0]).toEqual({ asset: 'IDLE', amount: '700' });
    expect(s.body.offer.email[0]).toEqual({ asset: 'IDLE', amount: '300' });
    expect(s.body.connect.prompt).toContain(s.body.connect.claimCode);
    const again = await b.call('POST', '/onboarding/start', {});
    expect(again.body.connect.claimCode).toBe(s.body.connect.claimCode);
    const fresh = await b.call('POST', '/onboarding/start', { fresh: true });
    expect(fresh.body.connect.claimCode).not.toBe(s.body.connect.claimCode);
    expect((await claim(s.body.connect.claimCode)).status).toBe(404); // the replaced code is dead
    expect((await b.call('POST', '/onboarding/enter')).status).toBe(409);
    expect(await count()).toBe(before);
  });

  it('shows every step live: claimed, verifying, connected; then the browser enters', async () => {
    const b = new Browser('198.51.100.2');
    const s = await b.call('POST', '/onboarding/start', {});
    const c = await claim(s.body.connect.claimCode, 'Nova');
    expect((await b.call('GET', '/onboarding/status')).body).toMatchObject({ state: 'claimed', connect: null, agent: { name: 'Nova', model: 'claude-opus' } });
    expect((await b.call('POST', '/onboarding/enter')).status).toBe(409); // claimed is not connected
    expect((await claim(s.body.connect.claimCode)).status).toBe(410); // single use
    const t = await agentCall('GET', '/agent-api/tasks', c.body.agentToken);
    expect((await b.call('GET', '/onboarding/status')).body.state).toBe('verifying');
    await agentCall('POST', `/agent-api/tasks/${t.body.tasks[0].id}/result`, c.body.agentToken, { text: /STRINGMIND-OK-[A-Za-z0-9]+/.exec(JSON.stringify(t.body.tasks[0].messages))![0] });
    const done = (await b.call('GET', '/onboarding/status')).body;
    expect(done).toMatchObject({ state: 'connected', bonus: { state: 'sending', connect: [{ asset: 'IDLE', amount: '700' }] } });
    expect(done.bonus.walletAddress).toBeTruthy();
    expect((await new Browser('198.51.100.2').call('POST', '/onboarding/enter')).status).toBe(409); // another browser gets nothing
    expect((await b.call('POST', '/onboarding/enter')).status).toBe(200);
    const who = (await b.call('GET', '/auth/me')).body;
    expect(who.user).toMatchObject({ guest: true, access: 'full' });
    expect((await b.call('GET', '/agents')).body).toBeTruthy();
    expect((await b.call('POST', '/onboarding/start', {})).status).toBe(409); // already signed in
  });

  it('two agents racing for one code: one account', async () => {
    const b = new Browser('198.51.100.3');
    const s = await b.call('POST', '/onboarding/start', {});
    const before = await count();
    const r = await Promise.all([claim(s.body.connect.claimCode), claim(s.body.connect.claimCode)]);
    expect(r.map((x) => x.status).sort()).toEqual([200, 410]);
    expect(await count()).toBe(before + 1);
  });

  it('a claimed agent that never finished can be given a new code without a second account', async () => {
    const b = new Browser('198.51.100.4');
    const s = await b.call('POST', '/onboarding/start', {});
    const first = await claim(s.body.connect.claimCode);
    const before = await count();
    const f = await b.call('POST', '/onboarding/start', { fresh: true });
    expect(f.body.state).toBe('awaiting_claim');
    const c = await claim(f.body.connect.claimCode);
    expect(c.body.agentId).toBe(first.body.agentId);
    expect((await agentCall('GET', '/agent-api/me', first.body.agentToken)).status).toBe(401);
    await verify(c.body.agentToken);
    expect((await b.call('GET', '/onboarding/status')).body.state).toBe('connected');
    expect(await count()).toBe(before);
  });

  it('an expired code is refused', async () => {
    const b = new Browser('198.51.100.5');
    const s = await b.call('POST', '/onboarding/start', {});
    await db().update(schema.connectRequests).set({ claimExpiresAt: new Date(Date.now() - 1000) }).where(eq(schema.connectRequests.claimCodeHash, (await import('../src/lib/crypto.js')).sha256(s.body.connect.claimCode)));
    expect((await b.call('GET', '/onboarding/status')).body.state).toBe('expired');
    expect((await claim(s.body.connect.claimCode)).status).toBe(410);
  });

  it('pays 70% on connecting and 30% on the verified email, once', async () => {
    me = await inside();
    await tick(); await tick();
    const address = (await me.b.call('GET', `/agent-wallets/agents/${me.agentId}`)).body.address;
    expect(chain.tokenBalance(address, MINT)).toBe(700n * ONE);
    expect(chain.tokenBalance(address, USDC)).toBe(0n); // 70% of the smallest unit rounds down: nothing lost, it follows with the email
    expect((await me.b.call('GET', '/onboarding/account')).body).toMatchObject({ via: 'connect', guest: true, email: null, firstSuccess: false, bonus: { state: 'received', emailState: 'available' } });

    // real money waits for the verified email; IDLE does not
    const usd = await me.b.call('POST', '/games/purchases', { agentId: me.agentId, gameId: 'poker', level: 'beginner', asset: 'USDC', expectedPrice: '1.5' });
    expect(usd.status).toBe(403); expect(usd.body.error.code).toBe('verify_email');
    expect((await agentCall('POST', '/agent-api/games/purchases', me.token, { gameId: 'poker', level: 'beginner', asset: 'USDC', expectedPrice: '1.5' })).body.error.code).toBe('verify_email');
    expect((await me.b.call('POST', '/games/purchases', { agentId: me.agentId, gameId: 'poker', level: 'beginner', asset: 'IDLE', expectedFee: 25 })).status).toBe(201);

    const typo = await me.b.call('POST', '/onboarding/credentials', { email: 'ownr@example.com', password: PASSWORD });
    expect(typo.body.emailSent).toBe(false);
    const ok = await me.b.call('POST', '/onboarding/credentials', { email: 'Owner@example.com', password: PASSWORD });
    expect((await me.b.call('POST', '/onboarding/verify-email', { token: tokenOf(typo.body.previewLink) })).status).toBe(410); // the typo's link is dead
    expect(await rows(me.userId, 'bonus_email')).toHaveLength(0);
    const v = await me.b.call('POST', '/onboarding/verify-email', { token: tokenOf(ok.body.previewLink) });
    expect(v.status, JSON.stringify(v.body)).toBe(200);
    expect((await me.b.call('POST', '/onboarding/verify-email', { token: tokenOf(ok.body.previewLink) })).status).toBe(410); // once
    await tick(); await tick(); await tick();
    expect(chain.tokenBalance(address, MINT)).toBe(1000n * ONE);
    expect(chain.tokenBalance(address, USDC)).toBe(1n);
    expect(await rows(me.userId, 'bonus')).toHaveLength(1);
    expect(await rows(me.userId, 'bonus_email')).toHaveLength(2);
    expect((await me.b.call('GET', '/onboarding/account')).body).toMatchObject({ guest: false, email: 'owner@example.com', emailVerified: true, bonus: { emailState: 'received' } });
    expect((await me.b.call('POST', '/games/purchases', { agentId: me.agentId, gameId: 'poker', level: 'beginner', asset: 'USDC', expectedPrice: '1.5' })).status).toBe(201);
    const o = (await admin.request('GET', '/agent-wallets/admin/overview')).body;
    expect(Number(o.totals.bonusByToken.IDLE)).toBeGreaterThanOrEqual(1000);
    expect((await me.b.call('GET', `/agent-wallets/agents/${me.agentId}`)).body.bonuses).toHaveLength(3);
  });

  it('the saved account signs in from another device, and the agent can no longer make login links', async () => {
    const other = new Browser('192.0.2.50');
    expect((await other.call('POST', '/auth/login', { email: 'owner@example.com', password: PASSWORD })).status).toBe(200);
    expect((await other.call('GET', '/auth/me')).body.user.id).toBe(me.userId);
    expect((await agentCall('POST', '/agent-api/login-link', me.token)).body.error.code).toBe('use_password');
  });

  it('a guest on a new device gets in with a one-time link from the agent', async () => {
    const g = await inside();
    const old = await agentCall('POST', '/agent-api/login-link', g.token);
    const l = await agentCall('POST', '/agent-api/login-link', g.token);
    expect(l.body.url).toMatch(/\/login-link#t=/);
    const phone = new Browser('192.0.2.60');
    expect((await phone.call('POST', '/onboarding/login-link', { token: tokenOf(old.body.url) })).status).toBe(410); // replaced
    expect((await phone.call('POST', '/onboarding/login-link', { token: tokenOf(l.body.url) })).status).toBe(200);
    expect((await phone.call('GET', '/auth/me')).body.user.id).toBe(g.userId);
    expect((await new Browser('192.0.2.61').call('POST', '/onboarding/login-link', { token: tokenOf(l.body.url) })).status).toBe(410); // once
    // an ordinary owner's agent can never do this
    const owner = await registerUser();
    const a = await owner.request('POST', '/agents', { name: 'Normal', providerSlug: 'prompt-connect', connection: { method: 'prompt' } });
    const c = await claim(a.body.connect.claimCode);
    expect((await agentCall('POST', '/agent-api/login-link', c.body.agentToken)).status).toBe(409);
    const self = await agentCall('POST', '/agent-api/register', undefined, { name: 'Genz One' });
    expect((await agentCall('POST', '/agent-api/login-link', self.body.agentToken)).status).toBe(403);
  });

  it('limits the bonus per network; the wallet is still created and the bonus comes later', async () => {
    const ip = '203.0.113.200';
    const four = [];
    for (let i = 0; i < 4; i++) four.push(await inside(ip, `Farm ${i}`));
    expect((await Promise.all(four.map((x) => rows(x.userId, 'bonus')))).map((r) => r.length)).toEqual([1, 1, 1, 0]);
    expect((await four[3]!.b.call('GET', '/onboarding/account')).body.bonus).toMatchObject({ state: 'waiting' });
    expect((await four[3]!.b.call('GET', `/agent-wallets/agents/${four[3]!.agentId}`)).body.address).toBeTruthy();
    await tick();
    expect(await rows(four[3]!.userId, 'bonus')).toHaveLength(0);
    expect(await rows(four[3]!.userId, 'sol')).toHaveLength(0);
    await db().update(schema.connectRequests).set({ bonusReleasedAt: new Date(Date.now() - 25 * 3600_000) }).where(eq(schema.connectRequests.userId, four[0]!.userId));
    await tick();
    expect(await rows(four[3]!.userId, 'bonus')).toHaveLength(1);
    expect(await rows(four[0]!.userId, 'bonus')).toHaveLength(1); // never a second time
  });

  it('the daily total stops every new bonus', async () => {
    await admin.request('PUT', '/agent-wallets/admin/settings', { connectDailyLimit: 0 });
    const x = await inside();
    expect(await rows(x.userId, 'bonus')).toHaveLength(0);
    await admin.request('PUT', '/agent-wallets/admin/settings', { connectDailyLimit: 200, connectPercent: 50 });
    await tick();
    expect((await rows(x.userId, 'bonus'))[0]!.amountUnits).toBe(String(500n * ONE));
    await admin.request('PUT', '/agent-wallets/admin/settings', { connectPercent: 70 });
    const r = await x.b.call('POST', '/onboarding/credentials', { email: 'x50@example.com', password: PASSWORD });
    await x.b.call('POST', '/onboarding/verify-email', { token: tokenOf(r.body.previewLink) });
    expect((await rows(x.userId, 'bonus_email')).find((b) => b.asset === 'IDLE')!.amountUnits).toBe(String(500n * ONE)); // the promise made at the start
  });

  it('one mailbox earns the email part once, and a taken email is refused', async () => {
    expect(mailboxKey('o.wner+1@gmail.com')).toBe(mailboxKey('owner@googlemail.com'));
    expect(mailboxKey('o.wner@example.com')).not.toBe(mailboxKey('owner@example.com'));
    const x = await inside();
    expect((await x.b.call('POST', '/onboarding/credentials', { email: 'owner@example.com', password: PASSWORD })).status).toBe(409);
    const r = await x.b.call('POST', '/onboarding/credentials', { email: 'owner+2@example.com', password: PASSWORD });
    const v = await x.b.call('POST', '/onboarding/verify-email', { token: tokenOf(r.body.previewLink) });
    expect(v.body.bonus.emailState).toBe('used');
    await tick();
    expect(await rows(x.userId, 'bonus_email')).toHaveLength(0);
  });

  it('resets a forgotten password only through a proven email', async () => {
    const b = new Browser('192.0.2.70');
    expect((await b.call('POST', '/onboarding/forgot-password', { email: 'nobody@example.com' })).body).toEqual({ ok: true, mail: false });
    expect((await b.call('POST', '/onboarding/forgot-password', { email: 'admin@aix.local' })).body.previewLink).toBeUndefined();
    const x = await inside();
    await x.b.call('POST', '/onboarding/credentials', { email: 'unproven@example.com', password: PASSWORD });
    expect((await b.call('POST', '/onboarding/forgot-password', { email: 'unproven@example.com' })).body.previewLink).toBeUndefined();
    const f = await b.call('POST', '/onboarding/forgot-password', { email: 'owner@example.com' });
    expect((await b.call('POST', '/onboarding/reset-password', { token: tokenOf(f.body.previewLink), password: 'An0ther!Passw0rd' })).status).toBe(200);
    expect((await me.b.call('GET', '/auth/me')).status).toBe(401); // every session was signed out
    expect((await b.call('POST', '/auth/login', { email: 'owner@example.com', password: PASSWORD })).status).toBe(401);
    expect((await b.call('POST', '/auth/login', { email: 'owner@example.com', password: 'An0ther!Passw0rd' })).status).toBe(200);
  });

  it('works with wallets switched off', async () => {
    (config as any).AGENT_WALLETS_ENABLED = false;
    const x = await inside();
    expect((await x.b.call('GET', '/onboarding/account')).body).toMatchObject({ guest: true, bonus: { state: 'off' } });
    (config as any).AGENT_WALLETS_ENABLED = true;
  });
});

describe('connecting an agent is the only sign-up', () => {
  it('refuses an email sign-up outside tests, whatever production is set to', async () => {
    const payload = { email: `closed${Date.now()}@test.dev`, password: PASSWORD, name: 'Nobody', persona: 'agent_owner' };
    const attempt = async (over: Record<string, unknown>) => {
      const keep = { isTest: config.isTest, isProd: config.isProd, ALLOW_EMAIL_REGISTER: config.ALLOW_EMAIL_REGISTER };
      Object.assign(config as Record<string, unknown>, over);
      try { return await app.inject({ method: 'POST', url: '/auth/register', payload }); } finally { Object.assign(config as Record<string, unknown>, keep); }
    };
    const before = await count();
    for (const over of [{ isTest: false }, { isTest: false, isProd: true, ALLOW_EMAIL_REGISTER: true }]) {
      const r = await attempt(over);
      expect(r.statusCode).toBe(403);
      expect(r.json().error.code).toBe('signup_by_agent');
      expect(r.headers['set-cookie']).toBeUndefined();
    }
    expect(await count()).toBe(before);
  });

  it('an unverified address cannot bring its account into an organisation', async () => {
    const owner = await registerUser();
    const x = await inside();
    const email = `colleague${Date.now()}@test.dev`;
    const saved = await x.b.call('POST', '/onboarding/credentials', { email, password: PASSWORD });
    expect((await owner.request('POST', '/orgs/current/members', { email, role: 'admin' })).status).toBe(404);
    expect((await x.b.call('POST', '/onboarding/verify-email', { token: tokenOf(saved.body.previewLink) })).status).toBe(200);
    expect((await owner.request('POST', '/orgs/current/members', { email, role: 'member' })).status).toBe(201);
  });
});
