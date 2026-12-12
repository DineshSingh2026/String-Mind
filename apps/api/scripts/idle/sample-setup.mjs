/**
 * Create sample tokens for testing on devnet:   node scripts/idle/sample-setup.mjs        (run from apps/api)
 * Makes a sample IDLE token (9 decimals) and sample USDC / USDT (6 decimals), gives the sample agent wallet 1000 of
 * each, and prints the settings to put in apps/api/.env. Needs a little devnet SOL once, from https://faucet.solana.com.
 * `--dry-run <any funded devnet address>` simulates the token creation without signing or sending anything.
 */
import { Keypair, LAMPORTS_PER_SOL, PublicKey, SystemProgram, Transaction } from '@solana/web3.js';
import {
  MINT_SIZE, TOKEN_PROGRAM_ID, createAssociatedTokenAccountIdempotentInstruction, createInitializeMint2Instruction,
  createMintToInstruction, getAssociatedTokenAddressSync, getMinimumBalanceForRentExemptMint,
} from '@solana/spl-token';
import { arg, connect, loadKeys, readMints, send, writeEnv, writeMints } from './common.mjs';

const TOKENS = [['IDLE', 9], ['USDC', 6], ['USDT', 6]];
const { connection, url, network } = await connect();
const keys = loadKeys();
const dryRun = arg('dry-run');
const payer = dryRun ? new PublicKey(dryRun) : keys.funder.publicKey;

const needsSol = !dryRun && await connection.getBalance(payer) < 0.1 * LAMPORTS_PER_SOL;
if (needsSol) {
  console.log(`Send devnet SOL (0.5 is enough) to this sample funding wallet, then run again:\n\n  ${payer.toBase58()}\n\n  https://faucet.solana.com  (choose Devnet)`);
  process.exitCode = 2;
}

async function createTokens() {

const mints = readMints();
const rent = await getMinimumBalanceForRentExemptMint(connection);
for (const [name, decimals] of TOKENS) {
  if (mints[name]) continue;
  const mint = Keypair.generate();
  const holder = getAssociatedTokenAddressSync(mint.publicKey, keys.agent.publicKey);
  const tx = new Transaction().add(
    SystemProgram.createAccount({ fromPubkey: payer, newAccountPubkey: mint.publicKey, space: MINT_SIZE, lamports: rent, programId: TOKEN_PROGRAM_ID }),
    createInitializeMint2Instruction(mint.publicKey, decimals, payer, null),
    createAssociatedTokenAccountIdempotentInstruction(payer, holder, keys.agent.publicKey, mint.publicKey),
    createMintToInstruction(mint.publicKey, holder, payer, 1000n * 10n ** BigInt(decimals)),
  );
  tx.feePayer = payer;
  if (dryRun) {
    tx.recentBlockhash = (await connection.getLatestBlockhash()).blockhash;
    const sim = await connection.simulateTransaction(tx.compileMessage()); // no signatures are made
    console.log(`${name}: simulation ${sim.value.err ? `FAILED ${JSON.stringify(sim.value.err)}` : 'ok'}`);
    continue;
  }
  await send(connection, tx, [keys.funder, mint]);
  mints[name] = mint.publicKey.toBase58();
  writeMints(mints);
  console.log(`Created sample ${name}: ${mints[name]}`);
}
if (dryRun) return;

// the paying agent wallet needs SOL for fees, the course Treasury for refunds
for (const wallet of [keys.agent, keys.mid]) {
  if (await connection.getBalance(wallet.publicKey) < 0.02 * LAMPORTS_PER_SOL) {
    await send(connection, new Transaction().add(SystemProgram.transfer({ fromPubkey: payer, toPubkey: wallet.publicKey, lamports: 0.03 * LAMPORTS_PER_SOL })), [keys.funder]);
  }
}

console.log(`
Sample agent wallet (holds the sample tokens; give THIS public address to the demo Genz page):
  ${keys.agent.publicKey.toBase58()}

Settings written to: ${writeEnv({ network, url, mints, keys })}
Copy its contents into apps/api/.env and restart the API. Local testing only.

Throwaway keys: ${keys.file}  (never commit or share it)
`);
}

// no process.exit(): it can crash Node on Windows while connections are still closing
if (!needsSol) await createTokens();
