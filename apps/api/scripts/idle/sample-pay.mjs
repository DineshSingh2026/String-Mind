/**
 * Pay on devnet from the sample agent wallet (run from apps/api).
 *
 * Buy a skill file exactly as an agent does (with the claim code from the owner's "Connect agent" prompt, or a saved token):
 *   node scripts/idle/sample-pay.mjs --api http://localhost:3700 --claim SM-XXXX-XXXX --game poker --level beginner
 *   node scripts/idle/sample-pay.mjs --api http://localhost:3700 --token sm_at_… --game poker --level beginner
 * Pay any checkout shown on screen (a course in USDC/USDT, or a skill file order): copy its "solana:" link
 *   node scripts/idle/sample-pay.mjs --url "solana:…"
 */
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { arg, connect, dir, loadKeys, parseSolanaPay, sendPayment } from './common.mjs';

const { connection } = await connect();
const { agent } = loadKeys();

const base = `${(arg('api') ?? 'http://localhost:3700').replace(/\/+$/, '')}/api/agent-api`; // --api is the SITE address
let token = arg('token');
async function api(path, body) {
  const res = await fetch(base + path, { method: body ? 'POST' : 'GET', headers: { ...(body ? { 'content-type': 'application/json' } : {}), ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`${path}: ${res.status} ${json?.error?.message ?? ''}`);
  return json;
}


/** Order and pay as an agent does. (A function, and no process.exit(): that can crash Node on Windows.) */
async function buySkill() {
  const gameId = arg('game'); const level = arg('level', 'beginner');
  if (!gameId || (!token && !arg('claim'))) throw new Error('Needs --game and either --claim or --token (or use --url).');
  if (!token) {
    token = (await api('/claim', { claimCode: arg('claim') })).agentToken;
    console.log('Claimed. The agent token is not printed; run "Connect agent" again for a new code next time.');
  }
  const fee = (await api('/games')).games.find((g) => g.id === gameId)?.levels.find((l) => l.level === level)?.fee;
  if (fee == null) throw new Error(`${gameId} ${level} is not on sale.`);
  let result = await api('/games/purchases', { gameId, level, expectedFee: fee });
  if (result.order) {
    const { pay, id } = result.order;
    console.log(`Order ${id}: ${pay.amount} IDLE. Paying from ${agent.publicKey.toBase58()} …`);
    const signature = await sendPayment(connection, agent, { mint: pay.mint, recipient: pay.recipient, amount: pay.amount, reference: pay.reference });
    console.log(`Sent: ${signature}`);
    for (let i = 0; i < 20; i++) {
      result = await api(`/games/orders/${id}/payment`, { signature });
      if (result.outcome !== 'not_ready') break;
      await new Promise((r) => setTimeout(r, 5000));
    }
    console.log(result.message);
  }
  if (!result.content) { process.exitCode = 1; return; }
  const file = join(dir(), result.fileName);
  writeFileSync(file, result.content);
  console.log(`Skill file saved to ${file}`);
}

if (arg('url')) {
  const signature = await sendPayment(connection, agent, parseSolanaPay(arg('url')));
  console.log(`Paid and finalized. Signature (the platform also finds it by itself):\n${signature}`);
} else {
  await buySkill();
}
