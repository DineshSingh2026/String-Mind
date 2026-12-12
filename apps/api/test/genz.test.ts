import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
vi.hoisted(() => { process.env.GENZ_DEMO = 'true'; });
import { app, loginAdmin, registerUser, setup, teardown } from './helpers.js';
import { config } from '../src/lib/config.js';
import { setRpcForTests } from '../src/modules/onchain/solana.js';
import { FakeChain, newAddress } from './fixtures/fake-chain.js';

const MINT = newAddress(); const TREASURY = newAddress(); const AGENT_WALLET = newAddress();
const chain = new FakeChain();
const saved = { ...config };

const handoff = (pass: string) => app.inject({ method: 'POST', url: '/partner/genz/handoff', payload: { pass } });
const demoPass = async (email: string) => (await app.inject({ method: 'POST', url: '/partner/demo/pass', payload: { name: 'Aida', email, agentName: 'Genz Scout', wallet: AGENT_WALLET } })).json().pass as string;

function client(cookie: string) {
  return async (method: string, url: string, body?: unknown, headers: Record<string, string> = { cookie }) => {
    const r = await app.inject({ method: method as never, url, payload: body as never, headers });
    let json: any = null; try { json = r.json(); } catch { /* empty */ }
    return { status: r.statusCode, body: json };
  };
}
async function player(email: string) {
  const r = await handoff(await demoPass(email));
  expect(r.statusCode, r.body).toBe(200);
  return client(String(r.headers['set-cookie']).split(';')[0]!);
}

let p: Awaited<ReturnType<typeof player>>; let agentId: string; let admin: Awaited<ReturnType<typeof loginAdmin>>;

beforeAll(async () => {
  await setup();
  chain.mint(MINT, 9);
  chain.fund(AGENT_WALLET, MINT, 1000_000_000_000n);
  chain.airdrop(AGENT_WALLET, 20_000_000n);
  setRpcForTests(chain.rpc);
  Object.assign(config as Record<string, any>, { IDLE_PAYMENTS_ENABLED: true, IDLE_PAYMENT_MINT: MINT, IDLE_PAYMENT_DECIMALS: '9', IDLE_PAYMENT_WALLET: TREASURY, SOLANA_NETWORK: 'solana-devnet', isTestNetwork: true });
  admin = await loginAdmin();
  await admin.request('PUT', '/games/admin/fees', { items: [{ gameId: 'poker', level: 'beginner', fee: 5 }] });
  p = await player('aida@genz.test');
  agentId = (await p('GET', '/agents')).body.items[0].id;
});
afterAll(async () => { setRpcForTests(null); Object.assign(config, saved); await teardown(); });

describe('Genz players', () => {
  it('arrives with an agent and its wallet, and no platform money', async () => {
    expect((await p('GET', '/auth/me')).body.user.access).toBe('games');
    expect((await p('GET', '/partner/status')).body).toMatchObject({ balance: 0, canUnlock: false, agentWallet: { address: AGENT_WALLET, tokens: '1000', sol: '0.02' } });
    const again = await player('aida@genz.test');
    expect((await again('GET', '/agents')).body.items).toHaveLength(1);
  });

  it('refuses a reused, tampered or unsigned pass, and an existing direct email', async () => {
    const pass = await demoPass('bek@genz.test');
    expect((await handoff(pass)).statusCode).toBe(200);
    expect((await handoff(pass)).statusCode).toBe(401);
    const [body, sig] = (await demoPass('cem@genz.test')).split('.');
    const forged = Buffer.from(JSON.stringify({ ...JSON.parse(Buffer.from(body!, 'base64url').toString()), email: 'x@y.test' })).toString('base64url');
    expect((await handoff(`${forged}.${sig}`)).statusCode).toBe(401);
    await registerUser('direct@genz.test');
    expect((await handoff(await demoPass('direct@genz.test'))).statusCode).toBe(409);
  });

  it('is closed out of everything that is not games', async () => {
    for (const [m, url] of [['GET', '/training/sessions'], ['GET', '/master-courses'], ['GET', '/faculty'], ['GET', '/marketplace/listings'], ['GET', '/hive/rooms'],
      ['POST', `/agents/${agentId}/playground`], ['GET', `/agents/${agentId}/evaluation`], ['POST', '/orgs'], ['GET', '/developer/keys'], ['POST', '/course-payments']] as const) {
      const r = await p(m, url, m === 'POST' ? {} : undefined);
      expect([403, 404], `${m} ${url} → ${r.status}`).toContain(r.status);
      if (r.status === 403) expect(r.body.error.code).toBe('games_only');
    }
    expect((await p('GET', '/games')).status).toBe(200);
    expect((await p('GET', '/wallet')).status).toBe(200);
  });

  it('lets the agent connect, pay from its own wallet and get the file', async () => {
    const prompt = await p('POST', `/agents/${agentId}/connect-prompt`);
    const code = JSON.stringify(prompt.body).match(/SM-[A-Z0-9]{4}-[A-Z0-9]{4}/)![0];
    const token = (await p('POST', '/agent-api/claim', { claimCode: code }, {})).body.agentToken;
    const auth = { authorization: `Bearer ${token}` };
    expect((await p('GET', '/agent-api/games', undefined, auth)).status).toBe(200);
    expect((await p('GET', '/agent-api/mind?q=hello', undefined, auth)).body.error.code).toBe('games_only');
    const asked = await p('POST', '/agent-api/games/purchases', { gameId: 'poker', level: 'beginner', expectedFee: 5 }, auth);
    expect(asked.status, JSON.stringify(asked.body)).toBe(201);
    expect(asked.body.content).toBeUndefined();
    const o = asked.body.order;
    expect((await p('GET', `/agent-api/games/orders/${o.id}`, undefined, auth)).body.content).toBeUndefined();
    const sig = chain.payToken({ from: AGENT_WALLET, to: TREASURY, mint: MINT, raw: BigInt(o.pay.amountUnits), references: [o.pay.reference] });
    const paid = await p('POST', `/agent-api/games/orders/${o.id}/payment`, { signature: sig }, auth);
    expect(paid.body, JSON.stringify(paid.body)).toMatchObject({ outcome: 'payment', fileName: 'skill-proxplay-poker-beginner.md' });
    expect((await p('GET', `/agent-api/games/orders/${o.id}`, undefined, auth)).body.content).toContain('## Beginner');
  });

  it('unlocks the full platform only after an own-money recharge', async () => {
    expect((await p('POST', '/partner/unlock')).status).toBe(402);
    expect((await p('GET', '/faculty')).status).toBe(403);
    expect((await p('POST', '/partner/demo/recharge', { amount: 50 })).body).toMatchObject({ balance: 50, canUnlock: true });
    expect((await p('POST', '/partner/unlock')).body).toMatchObject({ access: 'full' });
    expect((await p('GET', '/faculty')).status).not.toBe(403);
  });

  it('lets only the admin track players, bonus and sales', async () => {
    expect((await p('GET', '/partner/admin/overview')).status).toBe(403);
    const r = (await admin.request('GET', '/partner/admin/overview')).body;
    expect(r.totals).toMatchObject({ players: 2, unlocked: 1, skills: 1, paid: 5 });
    expect(r.players.find((x: any) => x.email === 'aida@genz.test')).toMatchObject({ wallet: AGENT_WALLET, paid: 5, access: 'full', balance: { tokens: '995' } });
  });
});
