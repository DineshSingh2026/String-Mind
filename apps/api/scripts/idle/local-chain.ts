/**
 * LOCAL TESTING ONLY: a simulated Solana (devnet) on http://localhost:8899, so agent wallets, the owner bonus and skill set
 * payments can be tried on localhost without devnet SOL. It runs the same simulated chain as the API tests: real signed
 * transactions are checked and executed, balances are kept in memory (they reset when this stops).
 *
 *   npx tsx scripts/idle/local-chain.ts
 *
 * Extra method for testing: POST { "method": "fund", "params": [address, idle, sol] } gives an address test IDLE and SOL.
 * Prints the settings to start the local API with. Never point a live site at it.
 */
import { createServer } from 'node:http';
import { Keypair } from '@solana/web3.js';
import { FakeChain } from '../../test/fixtures/fake-chain.js';

const PORT = Number(process.env.LOCAL_CHAIN_PORT ?? 8899);
const DEC = 9;
const ONE = 10n ** BigInt(DEC);
const chain = new FakeChain();
chain.genesis = 'EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG'; // reports itself as devnet, so the API accepts it as SOLANA_NETWORK=solana-devnet
const mint = Keypair.generate().publicKey.toBase58();
const adminWallet = Keypair.generate().publicKey.toBase58();
chain.mint(mint, DEC);
setInterval(() => chain.advance(2), 1000).unref(); // blocks move on, as on a real chain

const server = createServer((req, res) => {
  let body = '';
  req.on('data', (c) => { body += c; });
  req.on('end', async () => {
    let id: unknown = null;
    try {
      const msg = JSON.parse(body || '{}') as { id?: unknown; method: string; params?: any[] };
      id = msg.id ?? null;
      if (msg.method === 'fund') {
        const [address, idle = 0, sol = 0] = msg.params ?? [];
        if (idle) chain.fund(address, mint, BigInt(Math.round(Number(idle))) * ONE);
        if (sol) chain.airdrop(address, BigInt(Math.round(Number(sol) * 1e9)));
        res.end(JSON.stringify({ jsonrpc: '2.0', id, result: { idle: (chain.tokenBalance(address, mint) / ONE).toString(), sol: Number(chain.solBalance(address)) / 1e9 } }));
        return;
      }
      const result = await chain.rpc(msg.method, msg.params ?? []);
      res.setHeader('content-type', 'application/json');
      res.end(JSON.stringify({ jsonrpc: '2.0', id, result }));
    } catch (e) {
      res.setHeader('content-type', 'application/json');
      res.end(JSON.stringify({ jsonrpc: '2.0', id, error: { code: -32000, message: e instanceof Error ? e.message : String(e) } }));
    }
  });
});

server.listen(PORT, () => {
  console.log(`Local simulated Solana on http://localhost:${PORT} (test only, resets when stopped)\n`);
  console.log('Start the local API with:');
  console.log(`  SOLANA_NETWORK=solana-devnet SOLANA_RPC_URL=http://localhost:${PORT}`);
  console.log(`  IDLE_PAYMENTS_ENABLED=true IDLE_PAYMENT_MINT=${mint} IDLE_PAYMENT_DECIMALS=${DEC} IDLE_PAYMENT_WALLET=${adminWallet}`);
  console.log('  AGENT_WALLETS_ENABLED=true SECRET_PROVIDER=env DEV_WALLET_MASTER_SEED_HEX=<64 hex characters>\n');
  console.log(`Then fund the bonus pool (address on Admin → Agent wallets):`);
  console.log(`  curl -s localhost:${PORT} -d '{"method":"fund","params":["<pool address>",100000,10]}'`);
});
