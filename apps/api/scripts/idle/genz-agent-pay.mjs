/**
 * Dummy run of the Genz AGENT path on devnet, end to end, as a Genz agent does it (run from apps/api).
 *   node scripts/idle/genz-agent-pay.mjs --api http://localhost:3700 --game poker --level beginner
 * Options: --agent-id GZ-TEST-1  --name "Genz Test Agent"  --pass <a real Genz agent pass, instead of the demo one>
 *
 * 1. Gets an agent pass from the local stand-in for Genz (POST /api/partner/demo/agent-pass; needs GENZ_DEMO=true),
 *    for the sample agent wallet made by sample-setup.mjs. With --pass it uses the pass you give instead.
 * 2. Connects with it (POST /api/partner/genz/agent): token + catalogue, no claim code.
 * 3. Orders the skill set, pays it in sample IDLE from the sample agent wallet (TransferChecked + reference),
 *    sends the signature and saves the skill file. The agent token is never printed.
 */
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { arg, connect, dir, loadKeys, sendPayment } from './common.mjs';

const site = (arg('api') ?? 'http://localhost:3700').replace(/\/+$/, ''); // --api is the SITE address
let token;
async function call(path, body) {
  const res = await fetch(`${site}/api${path}`, {
    method: body ? 'POST' : 'GET',
    headers: { ...(body ? { 'content-type': 'application/json' } : {}), ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`${path}: ${res.status} ${json?.error?.message ?? ''}`);
  return json;
}

/** A function, and no process.exit(): that can crash Node on Windows. */
async function run() {
  const { connection } = await connect();
  const { agent } = loadKeys();
  const gameId = arg('game', 'poker'); const level = arg('level', 'beginner');

  const pass = arg('pass') ?? (await call('/partner/demo/agent-pass', {
    agentId: arg('agent-id', 'GZ-TEST-1'), agentName: arg('name', 'Genz Test Agent'), wallet: agent.publicKey.toBase58(), owner: 'genz-test-owner',
  })).pass;
  const joined = await call('/partner/genz/agent', { pass });
  token = joined.agentToken;
  console.log(`Connected ${joined.agentName} (Genz ${joined.genzAgentId}), ${joined.created ? 'new' : 'returning'}; wallet ${joined.wallet}`);
  console.log(`Catalogue: ${joined.catalog.games.length} games on ${joined.catalog.platforms.map((p) => p.name).join(', ')}; payments ${joined.catalog.payments.enabled ? `open on ${joined.catalog.payments.network}` : 'CLOSED'}`);

  const fee = joined.catalog.games.find((g) => g.id === gameId)?.levels.find((l) => l.level === level)?.fee;
  if (fee == null) throw new Error(`${gameId} ${level} is not on sale (set a price in admin first).`);
  let result = await call('/agent-api/games/purchases', { gameId, level, expectedFee: fee });
  if (result.order) {
    const { pay, id } = result.order;
    console.log(`Order ${id}: ${pay.amount} IDLE on ${pay.network}. Paying from ${agent.publicKey.toBase58()} …`);
    const signature = await sendPayment(connection, agent, { mint: pay.mint, recipient: pay.recipient, amount: pay.amount, reference: pay.reference });
    console.log(`Sent: ${signature}`);
    for (let i = 0; i < 20; i++) {
      result = await call(`/agent-api/games/orders/${id}/payment`, { signature });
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

await run();
