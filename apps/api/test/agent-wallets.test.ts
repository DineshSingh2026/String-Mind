import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { randomBytes } from 'node:crypto';
import { and, eq } from 'drizzle-orm';
import { app, loginAdmin, registerUser, setup, teardown, type Client } from './helpers.js';
import { assertOnchainConfig, config } from '../src/lib/config.js';
import { db, schema } from '../src/db/client.js';
import { setRpcForTests } from '../src/modules/onchain/solana.js';
import { bonusPoolAddress, getSecret, resetBonusPoolCacheForTests, setSecretProviderForTests } from '../src/modules/onchain/keys.js';
import { backfillWallets, tick } from '../src/modules/agent-wallets/service.js';
import { FakeChain, newAddress } from './fixtures/fake-chain.js';

const MINT = newAddress(); const ADMIN_WALLET = newAddress();
const DEC = 9; const ONE = 10n ** BigInt(DEC);
const MASTER_SEED = randomBytes(32).toString('hex');
const chain = new FakeChain();
const saved = { ...config };
let POOL = '';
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
const bonusesOf = async (userId: string) => db().select().from(schema.agentWalletTransfers).where(and(eq(schema.agentWalletTransfers.kind, 'bonus'), eq(schema.agentWalletTransfers.userId, userId)));
const userIdOf = async (agentId: string) => (await db().select({ o: schema.agents.ownerId }).from(schema.agents).where(eq(schema.agents.id, agentId)))[0]!.o;

beforeAll(async () => {
  await setup();
  setSecretProviderForTests(async (id) => { if (id === config.WALLET_MASTER_SEED_SECRET_ID) return MASTER_SEED; throw new Error(`no secret ${id}`); });
  resetBonusPoolCacheForTests();
  chain.mint(MINT, DEC);
  setRpcForTests(chain.rpc);
  Object.assign(config as Record<string, any>, {
    IDLE_PAYMENTS_ENABLED: true, IDLE_PAYMENT_MINT: MINT, IDLE_PAYMENT_DECIMALS: String(DEC), IDLE_PAYMENT_WALLET: ADMIN_WALLET,
    SOLANA_NETWORK: 'solana-devnet', isTestNetwork: true, AGENT_WALLETS_ENABLED: true,
  });
  POOL = await bonusPoolAddress();
  chain.fund(POOL, MINT, 10_000n * ONE);
  chain.airdrop(POOL, 1_000_000_000n);
  admin = await loginAdmin();
  await admin.request('PUT', '/games/admin/fees', { items: [{ gameId: 'poker', level: 'beginner', fee: 25 }, { gameId: 'me-chess', level: 'moderate', fee: 50 }, { gameId: 'im-blackjack', level: 'advanced', fee: 5000 }] });
});
afterAll(async () => { setRpcForTests(null); setSecretProviderForTests(null); resetBonusPoolCacheForTests(); Object.assign(config, saved); await teardown(); });

describe('Agent wallets: owners\' agents get a wallet and a one-time bonus; Genz agents pay from their own', () => {
  let owner: Client; let first: { id: string; token: string }; let address = '';

  it('an owner\'s agent gets its wallet at once, and the owner\'s 1,000 IDLE bonus arrives on-chain', async () => {
    owner = await registerUser();
    first = await connectAgent(owner, 'Claude Helper');
    const w = await walletOf(first.id);
    expect(w).toBeTruthy();
    address = w!.publicAddress;
    const [b] = await bonusesOf(await userIdOf(first.id));
    expect(b).toMatchObject({ amount: 1000, status: 'pending', toAddress: address, fromAddress: POOL });
    expect((await owner.request('GET', `/agent-wallets/agents/${first.id}`)).body.balance.idle).toBe('0'); // read (and cached) before the bonus
    await tick(); // signs and sends
    await tick(); // sees it confirmed
    expect(chain.tokenBalance(address, MINT)).toBe(1000n * ONE);
    expect(chain.solBalance(address)).toBe(0n); // the pool paid the fees: the agent wallet needs no SOL
    const view = await owner.request('GET', `/agent-wallets/agents/${first.id}`);
    expect(view.body).toMatchObject({ paysFrom: 'platform', address, balance: { idle: '1000' }, bonus: { amount: 1000, status: 'confirmed' } });
    const notes = await owner.request('GET', '/notifications');
    expect(JSON.stringify(notes.body)).toContain('1,000 IDLE bonus sent');
  });

  it('the bonus is once per owner: a second agent gets a wallet but no second bonus', async () => {
    const second = await connectAgent(owner, 'Grok Helper');
    expect(await walletOf(second.id)).toBeTruthy();
    await tick(); await tick();
    expect(await bonusesOf(await userIdOf(second.id))).toHaveLength(1);
    expect(chain.tokenBalance((await walletOf(second.id))!.publicAddress, MINT)).toBe(0n);
  });

  it('the agent sees its wallet and pays for a skill set from it: IDLE goes to the admin wallet, the file comes back', async () => {
    const auth = bearer(first.token);
    const w = await call('GET', '/agent-api/wallet', undefined, auth);
    expect(w.body).toMatchObject({ paysFrom: 'platform', address, balance: { idle: '1000' } });
    const asked = await call('POST', '/agent-api/games/purchases', { gameId: 'poker', level: 'beginner', expectedFee: 25 }, auth);
    expect(asked.status, JSON.stringify(asked.body)).toBe(201);
    expect(asked.body.payFromWallet.endpoint).toMatch(/\/games\/orders\/.+\/pay-from-wallet$/);
    // agents' HTTP clients often send content-type: application/json with no body: that is fine here
    const raw = await app.inject({ method: 'POST', url: `/agent-api/games/orders/${asked.body.order.id}/pay-from-wallet`, headers: { ...auth, 'content-type': 'application/json' } });
    expect(raw.statusCode, raw.body).toBe(200);
    expect((await app.inject({ method: 'POST', url: '/agent-api/register', headers: { 'content-type': 'application/json' }, payload: '{bad' })).statusCode).toBe(400);
    const paid = await call('POST', `/agent-api/games/orders/${asked.body.order.id}/pay-from-wallet`, undefined, auth);
    expect(paid.body, JSON.stringify(paid.body)).toMatchObject({ status: 'confirmed', outcome: 'payment', fileName: 'skill-proxplay-poker-beginner.md' });
    expect(paid.body.content).toContain('## Basic');
    expect(chain.tokenBalance(ADMIN_WALLET, MINT)).toBe(25n * ONE);
    expect(chain.tokenBalance(address, MINT)).toBe(975n * ONE);
    // asking again changes nothing: one order, one payment
    const again = await call('POST', `/agent-api/games/orders/${asked.body.order.id}/pay-from-wallet`, undefined, auth);
    expect(again.body.outcome).toBe('payment');
    expect(chain.tokenBalance(ADMIN_WALLET, MINT)).toBe(25n * ONE);
  });

  it('the owner can pay from the agent wallet too', async () => {
    const asked = await call('POST', '/agent-api/games/purchases', { gameId: 'me-chess', level: 'moderate', expectedFee: 50 }, bearer(first.token));
    const other = await registerUser();
    expect((await other.request('POST', `/agent-wallets/orders/${asked.body.order.id}/pay`)).status).toBe(404);
    const paid = await owner.request('POST', `/agent-wallets/orders/${asked.body.order.id}/pay`);
    expect(paid.body, JSON.stringify(paid.body)).toMatchObject({ status: 'confirmed', outcome: 'payment', order: { status: 'paid' } });
    expect(chain.tokenBalance(ADMIN_WALLET, MINT)).toBe(75n * ONE);
  });

  it('refuses when the wallet holds too little IDLE, and nothing moves', async () => {
    const asked = await call('POST', '/agent-api/games/purchases', { gameId: 'im-blackjack', level: 'advanced', expectedFee: 5000 }, bearer(first.token));
    const r = await call('POST', `/agent-api/games/orders/${asked.body.order.id}/pay-from-wallet`, undefined, bearer(first.token));
    expect(r.status).toBe(402);
    expect(r.body.error.code).toBe('not_enough_idle');
    expect(chain.tokenBalance(address, MINT)).toBe(925n * ONE);
  });

  it('a dropped transaction is signed again only after it can never land, and pays once', async () => {
    const asked = await call('POST', '/agent-api/games/purchases', { gameId: 'poker', level: 'beginner', expectedFee: 25 }, bearer((await connectAgent(owner, 'OpenAI Helper')).token));
    const agentId = asked.body.order.agentId as string;
    const addr = (await walletOf(agentId))!.publicAddress;
    chain.fund(addr, MINT, 100n * ONE); // the owner topped it up
    chain.mode = 'drop';
    const r = await call('POST', `/agent-api/games/orders/${asked.body.order.id}/pay-from-wallet`, undefined, {});
    expect(r.status).toBe(401); // the agent token is required
    const paid = await owner.request('POST', `/agent-wallets/orders/${asked.body.order.id}/pay`);
    expect(paid.body.status).toBe('sent');
    const firstSig = paid.body.signature;
    await tick(); // still unknown: it could land
    chain.advance(400); // now it can never land
    chain.mode = 'normal';
    await tick(); // proven expired → back to pending
    await tick(); // signed again and sent
    await tick(); // confirmed and settled
    const [t] = await db().select().from(schema.agentWalletTransfers).where(eq(schema.agentWalletTransfers.orderId, asked.body.order.id));
    expect(t).toMatchObject({ status: 'confirmed', attempts: 2 });
    expect(t!.signature).not.toBe(firstSig);
    expect(chain.landed.has(firstSig)).toBe(false); // the dropped bytes never landed; their blockhash has expired
    expect(chain.tokenBalance(addr, MINT)).toBe(75n * ONE); // paid exactly once
    chain.dropped.length = 0;
    const order = await owner.request('GET', `/idle-payments/orders/${asked.body.order.id}`);
    expect(order.body.status).toBe('paid');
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
  });

  it('an empty bonus pool makes the bonus wait, with a reason; it goes out once the pool is topped up', async () => {
    const poolIdle = chain.tokenBalance(POOL, MINT);
    chain.tokens.get(chain.ata(POOL, MINT))!.amount = 0n;
    const late = await registerUser();
    const a = await connectAgent(late, 'Late Agent');
    await tick();
    const [b] = await bonusesOf(await userIdOf(a.id));
    expect(b).toMatchObject({ status: 'pending' });
    expect(b!.note).toMatch(/bonus pool holds 0 IDLE/);
    chain.fund(POOL, MINT, poolIdle);
    await tick(); await tick();
    expect((await bonusesOf(await userIdOf(a.id)))[0]!.status).toBe('confirmed');
  });

  it('admin: overview, change the bonus amount (new owners get the new amount), non-admins refused', async () => {
    const ov = await admin.request('GET', '/agent-wallets/admin/overview');
    expect(ov.status).toBe(200);
    expect(ov.body).toMatchObject({ enabled: true, settings: { bonusEnabled: true, bonusAmount: 1000 }, pool: { address: POOL }, adminWallet: { address: ADMIN_WALLET } });
    expect(ov.body.totals.bonusesSent).toBeGreaterThanOrEqual(2);
    expect(ov.body.transfers.length).toBeGreaterThan(0);
    expect((await owner.request('GET', '/agent-wallets/admin/overview')).status).toBe(403);
    expect((await owner.request('PUT', '/agent-wallets/admin/settings', { bonusAmount: 5 })).status).toBe(403);
    expect((await admin.request('PUT', '/agent-wallets/admin/settings', { bonusAmount: -1 })).status).toBe(400);
    const s = await admin.request('PUT', '/agent-wallets/admin/settings', { bonusAmount: 500 });
    expect(s.body).toEqual({ bonusEnabled: true, bonusAmount: 500 });
    const next = await registerUser();
    const a = await connectAgent(next, 'Five Hundred');
    await tick(); await tick();
    expect(chain.tokenBalance((await walletOf(a.id))!.publicAddress, MINT)).toBe(500n * ONE);
    await admin.request('PUT', '/agent-wallets/admin/settings', { bonusEnabled: false });
    const none = await registerUser();
    const b = await connectAgent(none, 'No Bonus');
    expect(await walletOf(b.id)).toBeTruthy();
    expect(await bonusesOf(await userIdOf(b.id))).toHaveLength(0);
    await admin.request('PUT', '/agent-wallets/admin/settings', { bonusEnabled: true, bonusAmount: 1000 });
  });

  it('SECRET_PROVIDER=setting: the live site reads the master seed from a protected setting, and never the Treasury key', async () => {
    const prev = { isProd: config.isProd, SECRET_PROVIDER: config.SECRET_PROVIDER, WALLET_MASTER_SEED_HEX: config.WALLET_MASTER_SEED_HEX, SECRET_CACHE_TTL_SECONDS: config.SECRET_CACHE_TTL_SECONDS };
    setSecretProviderForTests(null);
    Object.assign(config as Record<string, any>, { isProd: true, SECRET_PROVIDER: 'setting', WALLET_MASTER_SEED_HEX: MASTER_SEED, SECRET_CACHE_TTL_SECONDS: 0 });
    try {
      expect(await getSecret(config.WALLET_MASTER_SEED_SECRET_ID)).toBe(MASTER_SEED);
      resetBonusPoolCacheForTests();
      expect(await bonusPoolAddress()).toBe(POOL); // same seed, same pool: nothing moves
      await expect(getSecret(config.MID_WALLET_KEY_SECRET_ID)).rejects.toThrow(/only read from AWS/);
      (config as Record<string, any>).SECRET_PROVIDER = 'env';
      await expect(getSecret(config.WALLET_MASTER_SEED_SECRET_ID)).rejects.toThrow(/refused in production/);
    } finally {
      Object.assign(config as Record<string, any>, prev);
      setSecretProviderForTests(async (id) => { if (id === config.WALLET_MASTER_SEED_SECRET_ID) return MASTER_SEED; throw new Error(`no secret ${id}`); });
      resetBonusPoolCacheForTests();
    }
  });

  it('test network: a Genz agent reads the live payment details and gets test tokens once, to the wallet it pays from', async () => {
    const md = await call('GET', '/public/genz.md');
    const text = md.body === null ? (await app.inject({ method: 'GET', url: '/public/genz.md' })).body : String(md.body);
    expect(text).toContain(ADMIN_WALLET);
    expect(text).toContain(MINT);
    expect(text).toContain('TEST network');
    expect(text).toContain('/agent-api/test-tokens');
    const games = await call('GET', '/public/games');
    expect(games.body.payments).toMatchObject({ enabled: true, network: 'solana-devnet', testNetwork: true, mint: MINT, recipient: ADMIN_WALLET, decimals: DEC });

    const reg = await call('POST', '/agent-api/register', { name: 'GZ-TAP-1' });
    const h = bearer(reg.body.agentToken);
    const w = await call('GET', '/agent-api/wallet', undefined, h);
    expect(w.body).toMatchObject({ paysFrom: 'own', testTokens: { idle: 500, request: null } });
    expect((await call('GET', '/agent-api/test-tokens', undefined, h)).status).toBe(404);
    expect((await call('POST', '/agent-api/test-tokens', { address: 'nope' }, h)).body.error.code).toBe('invalid_address');
    expect((await call('POST', '/agent-api/test-tokens', { address: ADMIN_WALLET }, h)).body.error.code).toBe('invalid_address');
    const own = newAddress();
    const r = await call('POST', '/agent-api/test-tokens', { address: own }, h);
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    if (r.body.status !== 'confirmed') await tick();
    expect(chain.tokenBalance(own, MINT)).toBe(500n * ONE);
    expect(chain.solBalance(own)).toBe(10_000_000n);
    const again = await call('POST', '/agent-api/test-tokens', { address: newAddress() }, h);
    expect(again.body).toMatchObject({ status: 'confirmed', address: own, idle: 500 });
    expect(chain.tokenBalance(own, MINT)).toBe(500n * ONE); // once per agent
    expect((await call('GET', '/agent-api/test-tokens', undefined, h)).body).toMatchObject({ status: 'confirmed', address: own });
    // an owner's agent already has a Neuralease wallet with the bonus
    expect((await call('POST', '/agent-api/test-tokens', { address: newAddress() }, bearer(first.token))).body.error.code).toBe('has_wallet');
    // never on mainnet
    (config as Record<string, any>).isTestNetwork = false;
    try {
      const other = await call('POST', '/agent-api/register', { name: 'GZ-TAP-2' });
      expect((await call('POST', '/agent-api/test-tokens', { address: newAddress() }, bearer(other.body.agentToken))).body.error.code).toBe('test_network_only');
    } finally { (config as Record<string, any>).isTestNetwork = true; }
  });

  it('a bonus on a test network does not use up the owner\'s bonus on another network', async () => {
    const ownerId = await userIdOf(first.id);
    expect(await bonusesOf(ownerId)).toHaveLength(1);
    (config as Record<string, any>).SOLANA_NETWORK = 'solana-testnet';
    try {
      await backfillWallets(500);
      const rows = await bonusesOf(ownerId);
      expect(rows.map((r) => r.network).sort()).toEqual(['solana-devnet', 'solana-testnet']);
      await db().delete(schema.agentWalletTransfers).where(and(eq(schema.agentWalletTransfers.kind, 'bonus'), eq(schema.agentWalletTransfers.network, 'solana-testnet')));
    } finally { (config as Record<string, any>).SOLANA_NETWORK = 'solana-devnet'; }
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
