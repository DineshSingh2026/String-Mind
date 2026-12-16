/**
 * Move everything the OLD derived bonus pool holds (IDLE and SOL) into the admin wallet. Run once, when you switch to
 * the single main wallet (IDLE_PAYMENT_WALLET_KEY). Works on any network, including mainnet.
 *
 * Shows what it would do and sends NOTHING unless you add --send. Never prints a key.
 *
 *   WALLET_MASTER_SEED_HEX=<the API's master seed> node scripts/idle/sweep-pool-to-admin.mjs \
 *     --rpc <RPC address> --mint <IDLE mint> --admin <admin wallet address> [--send]
 */
import { createHmac } from 'node:crypto';
import { Connection, Keypair, PublicKey, SystemProgram, Transaction } from '@solana/web3.js';
import { createAssociatedTokenAccountIdempotentInstruction, createCloseAccountInstruction, createTransferCheckedInstruction, getAccount, getAssociatedTokenAddressSync, getMint, TOKEN_PROGRAM_ID } from '@solana/spl-token';

const arg = (n) => { const i = process.argv.indexOf(`--${n}`); return i > 0 ? process.argv[i + 1] : undefined; };
const seedHex = (process.env.WALLET_MASTER_SEED_HEX || '').trim();
const [rpc, mintStr, adminStr] = [arg('rpc'), arg('mint'), arg('admin')];
if (!/^[0-9a-fA-F]{64,}$/.test(seedHex) || !rpc || !mintStr || !adminStr) { console.error('Needs WALLET_MASTER_SEED_HEX in the environment and --rpc, --mint, --admin.'); process.exit(1); }

// the same derivation as apps/api/src/modules/onchain/keys.ts (bonus-pool scope)
const pool = Keypair.fromSeed(createHmac('sha256', Buffer.from(seedHex, 'hex')).update('hivemind/solana/bonus-pool/v1/00000000-0000-4000-8000-000000000001').digest());
const admin = new PublicKey(adminStr);
const mint = new PublicKey(mintStr);
if (pool.publicKey.equals(admin)) { console.error('The pool and the admin wallet are the same wallet. Nothing to move.'); process.exit(1); }
const c = new Connection(rpc, 'finalized');
const dec = (await getMint(c, mint)).decimals;
const fromAta = getAssociatedTokenAddressSync(mint, pool.publicKey);
const toAta = getAssociatedTokenAddressSync(mint, admin);
let idle = 0n; try { idle = (await getAccount(c, fromAta)).amount; } catch { /* no token account */ }
const lamports = BigInt(await c.getBalance(pool.publicKey));
console.log(`Old bonus pool: ${pool.publicKey.toBase58()}\nAdmin wallet:   ${admin.toBase58()}\nThe pool holds ${Number(idle) / 10 ** dec} IDLE and ${Number(lamports) / 1e9} SOL.`);
if (!process.argv.includes('--send')) { console.log('Dry run: nothing sent. Add --send to move it.'); process.exit(0); }

const tx = new Transaction();
if (idle > 0n) {
  tx.add(createAssociatedTokenAccountIdempotentInstruction(pool.publicKey, toAta, admin, mint));
  tx.add(createTransferCheckedInstruction(fromAta, mint, toAta, pool.publicKey, idle, dec));
  tx.add(createCloseAccountInstruction(fromAta, pool.publicKey, pool.publicKey, [], TOKEN_PROGRAM_ID)); // returns the account's rent
}
const { blockhash, lastValidBlockHeight } = await c.getLatestBlockhash('finalized');
tx.recentBlockhash = blockhash; tx.feePayer = pool.publicKey;
if (idle > 0n || lamports > 0n) {
  const fee = BigInt((await c.getFeeForMessage(tx.compileMessage()))?.value ?? 10000) + 5000n; // small cushion
  const after = BigInt(await c.getBalance(pool.publicKey)) + (idle > 0n ? 2039280n : 0n); // the closed account's rent comes back
  const move = after - fee;
  if (move > 0n) tx.add(SystemProgram.transfer({ fromPubkey: pool.publicKey, toPubkey: admin, lamports: move }));
}
if (!tx.instructions.length) { console.log('The pool is empty. Nothing to move.'); process.exit(0); }
tx.sign(pool);
const sig = await c.sendRawTransaction(tx.serialize());
await c.confirmTransaction({ signature: sig, blockhash, lastValidBlockHeight }, 'finalized');
console.log(`Moved. Signature: ${sig}`);
