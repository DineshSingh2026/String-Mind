/**
 * Set up the LIVE site's test-network rehearsal (devnet):   node scripts/idle/live-testnet-setup.mjs --pool <bonus pool address>
 * (run from apps/api). TEST NETWORKS ONLY: common.mjs checks the genesis hash and refuses mainnet.
 *
 *   1. creates the test IDLE token (9 decimals) if it does not exist yet; the throwaway funder is its mint authority
 *   2. mints test IDLE into the live bonus pool (it pays owners' bonuses and Genz agents' test tokens)
 *   3. sends the pool test SOL for network fees, keeping a little for the funder
 *   4. prints the Render settings. The admin wallet that receives payments is the throwaway "treasury" key.
 *
 * The pool address is public: the live site shows it on Admin → Agent wallets. Run again any time to top the pool up.
 * Needs the funder to hold devnet SOL: https://faucet.solana.com (choose Devnet).
 */
import { Keypair, LAMPORTS_PER_SOL, PublicKey, SystemProgram, Transaction } from '@solana/web3.js';
import {
  MINT_SIZE, TOKEN_PROGRAM_ID, createAssociatedTokenAccountIdempotentInstruction, createInitializeMint2Instruction,
  createMintToInstruction, getAssociatedTokenAddressSync, getMinimumBalanceForRentExemptMint,
} from '@solana/spl-token';
import { arg, connect, loadKeys, readMints, send, writeMints } from './common.mjs';

const POOL_IDLE = BigInt(arg('idle', '1000000'));
const KEEP_LAMPORTS = 0.05 * LAMPORTS_PER_SOL;
const poolArg = arg('pool');
if (!poolArg) throw new Error('Pass --pool <the live bonus pool address> (Admin → Agent wallets shows it).');
const pool = new PublicKey(poolArg);
if (!PublicKey.isOnCurve(pool.toBytes())) throw new Error('--pool must be a wallet address');

const { connection, url, network } = await connect();
const keys = loadKeys();
const funder = keys.funder;

const funderSol = await connection.getBalance(funder.publicKey);
if (funderSol < 0.1 * LAMPORTS_PER_SOL) {
  console.log(`Send devnet SOL (2 or more) to this funding wallet, then run again:\n\n  ${funder.publicKey.toBase58()}\n\n  https://faucet.solana.com  (choose Devnet)`);
  process.exitCode = 2;
} else {
  const mints = readMints();
  if (!mints.IDLE) {
    const mint = Keypair.generate();
    const rent = await getMinimumBalanceForRentExemptMint(connection);
    await send(connection, new Transaction().add(
      SystemProgram.createAccount({ fromPubkey: funder.publicKey, newAccountPubkey: mint.publicKey, space: MINT_SIZE, lamports: rent, programId: TOKEN_PROGRAM_ID }),
      createInitializeMint2Instruction(mint.publicKey, 9, funder.publicKey, null),
    ), [funder, mint]);
    mints.IDLE = mint.publicKey.toBase58();
    writeMints(mints);
    console.log(`Created test IDLE: ${mints.IDLE}`);
  }
  const mint = new PublicKey(mints.IDLE);
  const poolAta = getAssociatedTokenAddressSync(mint, pool);
  const sig = await send(connection, new Transaction().add(
    createAssociatedTokenAccountIdempotentInstruction(funder.publicKey, poolAta, pool, mint),
    createMintToInstruction(mint, poolAta, funder.publicKey, POOL_IDLE * 10n ** 9n),
  ), [funder]);
  console.log(`Minted ${POOL_IDLE} test IDLE to the pool: ${sig}`);

  const spare = (await connection.getBalance(funder.publicKey)) - KEEP_LAMPORTS;
  if (spare > 0.01 * LAMPORTS_PER_SOL) {
    const s = await send(connection, new Transaction().add(SystemProgram.transfer({ fromPubkey: funder.publicKey, toPubkey: pool, lamports: spare })), [funder]);
    console.log(`Sent ${(spare / LAMPORTS_PER_SOL).toFixed(4)} test SOL to the pool: ${s}`);
  }
  const poolSol = await connection.getBalance(pool);
  const cluster = network === 'solana-devnet' ? 'devnet' : 'testnet';
  console.log(`
Bonus pool ${pool.toBase58()}: ${(poolSol / LAMPORTS_PER_SOL).toFixed(4)} SOL
  https://explorer.solana.com/address/${pool.toBase58()}?cluster=${cluster}

Render settings (API service), test network rehearsal:
  SOLANA_TEST_NETWORK_LIVE=true
  SOLANA_NETWORK=${network}
  SOLANA_RPC_URL=${url}
  IDLE_PAYMENTS_ENABLED=true
  IDLE_PAYMENT_MINT=${mints.IDLE}
  IDLE_PAYMENT_DECIMALS=9
  IDLE_PAYMENT_WALLET=${keys.treasury.publicKey.toBase58()}
  AGENT_WALLETS_ENABLED=true
  (keep SECRET_PROVIDER=setting and WALLET_MASTER_SEED_HEX as they are; ONCHAIN_ENABLED stays off)
`);
}
