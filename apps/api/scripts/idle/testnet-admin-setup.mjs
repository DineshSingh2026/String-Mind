/**
 * Set up the TESTNET rehearsal with ONE wallet, the admin wallet (run from apps/api):
 *
 *   node scripts/idle/testnet-admin-setup.mjs                 make or load the admin wallet, show what it holds
 *   node scripts/idle/testnet-admin-setup.mjs --airdrop       also ask the public testnet faucet for 1 SOL
 *   node scripts/idle/testnet-admin-setup.mjs --mint          create test IDLE and test USDT (if missing) and mint them to the admin wallet
 *
 * The admin wallet receives every payment (skill sets, courses), sends every bonus, the SOL for agent wallets and test
 * tokens, and pays every network fee. It is also the mint authority of the test IDLE and test USDT made here, so funding
 * this one wallet funds everything. Test USDC is the owner's testnet token (H2Sa…8wTM): send it to the admin wallet.
 *
 * TESTNET ONLY: the genesis hash is checked. Keys live outside the repository (default ~/neuralease-testnet, --dir to
 * change) and are never printed: admin-key.txt holds the base58 key to paste into Render as IDLE_PAYMENT_WALLET_KEY.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import bs58 from 'bs58';
import { Connection, Keypair, LAMPORTS_PER_SOL, PublicKey, SystemProgram, Transaction } from '@solana/web3.js';
import {
  MINT_SIZE, TOKEN_PROGRAM_ID, createAssociatedTokenAccountIdempotentInstruction, createInitializeMint2Instruction,
  createMintToInstruction, getAssociatedTokenAddressSync, getMinimumBalanceForRentExemptMint,
} from '@solana/spl-token';

const TESTNET_GENESIS = '4uhcVJyU9pJkvQyS88uRDiswHXSCkY3zQawwpjk2NsNY';
const USDC_TESTNET = 'H2SaTEcU2G1s11TrnpwynC1kgEw3TGG1j3cKfTfz8wTM';
const arg = (name, fallback) => { const i = process.argv.indexOf(`--${name}`); return i > 0 ? process.argv[i + 1] : fallback; };
const flag = (name) => process.argv.includes(`--${name}`);
const dir = arg('dir', join(homedir(), 'neuralease-testnet'));
const url = arg('rpc', 'https://api.testnet.solana.com');
const usdcMint = arg('usdc', USDC_TESTNET);
const MINT_IDLE = BigInt(arg('idle', '10000000')); // whole test IDLE minted to the admin wallet per --mint run
const MINT_USDT = BigInt(arg('usdt', '1000000'));

const connection = new Connection(url, 'finalized');
if ((await connection.getGenesisHash()) !== TESTNET_GENESIS) throw new Error(`Refusing to run: ${url} is not Solana testnet.`);

mkdirSync(dir, { recursive: true });
const keyFile = join(dir, 'admin.json');
if (!existsSync(keyFile)) writeFileSync(keyFile, JSON.stringify(Array.from(Keypair.generate().secretKey)), { mode: 0o600 });
const admin = Keypair.fromSecretKey(Uint8Array.from(JSON.parse(readFileSync(keyFile, 'utf8'))));
writeFileSync(join(dir, 'admin-key.txt'), `${bs58.encode(admin.secretKey)}\n`, { mode: 0o600 });
const mintsFile = join(dir, 'mints.json');
const mints = existsSync(mintsFile) ? JSON.parse(readFileSync(mintsFile, 'utf8')) : {};

/** Sign, send and wait until FINALIZED (polling; steadier than websockets on the public RPC). */
async function send(tx, signers) {
  const { blockhash, lastValidBlockHeight } = await connection.getLatestBlockhash('finalized');
  tx.recentBlockhash = blockhash; tx.lastValidBlockHeight = lastValidBlockHeight; tx.feePayer = signers[0].publicKey;
  tx.sign(...signers);
  const raw = tx.serialize();
  const signature = await connection.sendRawTransaction(raw);
  for (let i = 0; i < 90; i++) {
    const { value: [s] } = await connection.getSignatureStatuses([signature]);
    if (s?.err) throw new Error(`The transaction failed: ${JSON.stringify(s.err)}`);
    if (s?.confirmationStatus === 'finalized') return signature;
    await new Promise((r) => setTimeout(r, 2000));
    if (i % 5 === 4) await connection.sendRawTransaction(raw).catch(() => undefined);
  }
  throw new Error(`Not finalized after 3 minutes. Check it before trying again: ${signature}`);
}

async function createMint(decimals) {
  const mint = Keypair.generate();
  const rent = await getMinimumBalanceForRentExemptMint(connection);
  await send(new Transaction().add(
    SystemProgram.createAccount({ fromPubkey: admin.publicKey, newAccountPubkey: mint.publicKey, space: MINT_SIZE, lamports: rent, programId: TOKEN_PROGRAM_ID }),
    createInitializeMint2Instruction(mint.publicKey, decimals, admin.publicKey, null),
  ), [admin, mint]);
  return mint.publicKey.toBase58();
}

async function mintTo(mintAddress, decimals, whole) {
  const mint = new PublicKey(mintAddress);
  const ata = getAssociatedTokenAddressSync(mint, admin.publicKey);
  return send(new Transaction().add(
    createAssociatedTokenAccountIdempotentInstruction(admin.publicKey, ata, admin.publicKey, mint),
    createMintToInstruction(mint, ata, admin.publicKey, whole * 10n ** BigInt(decimals)),
  ), [admin]);
}

async function tokenBalance(mintAddress) {
  const { value } = await connection.getParsedTokenAccountsByOwner(admin.publicKey, { mint: new PublicKey(mintAddress) });
  return value.reduce((s, a) => s + Number(a.account.data.parsed.info.tokenAmount.uiAmountString ?? 0), 0);
}

const address = admin.publicKey.toBase58();
if (flag('airdrop')) {
  try {
    const sig = await connection.requestAirdrop(admin.publicKey, LAMPORTS_PER_SOL);
    await connection.confirmTransaction(sig, 'confirmed');
    console.log('Airdropped 1 test SOL.');
  } catch (e) { console.log(`The faucet refused (${e instanceof Error ? e.message.slice(0, 120) : e}). Use https://faucet.solana.com (choose Testnet).`); }
}
let sol = (await connection.getBalance(admin.publicKey)) / LAMPORTS_PER_SOL;

if (flag('mint')) {
  if (sol < 0.05) {
    console.log(`The admin wallet needs test SOL first (has ${sol}). Send 2 or more testnet SOL to:\n\n  ${address}\n\n  https://faucet.solana.com (choose Testnet)`);
    process.exit(2);
  }
  // the USDC mint must be the owner's real testnet token with 6 decimals
  const usdcInfo = await connection.getParsedAccountInfo(new PublicKey(usdcMint));
  const usdcDecimals = usdcInfo.value?.data?.parsed?.info?.decimals;
  if (usdcDecimals !== 6) throw new Error(`${usdcMint} is not a 6-decimal token on testnet.`);
  if (!mints.IDLE) { mints.IDLE = await createMint(9); writeFileSync(mintsFile, JSON.stringify(mints, null, 2)); console.log(`Created test IDLE (9 decimals): ${mints.IDLE}`); }
  if (!mints.USDT) { mints.USDT = await createMint(6); writeFileSync(mintsFile, JSON.stringify(mints, null, 2)); console.log(`Created test USDT (6 decimals): ${mints.USDT}`); }
  console.log(`Minted ${MINT_IDLE} test IDLE: ${await mintTo(mints.IDLE, 9, MINT_IDLE)}`);
  console.log(`Minted ${MINT_USDT} test USDT: ${await mintTo(mints.USDT, 6, MINT_USDT)}`);
  // an empty USDC account, so the owner can send test USDC to the plain wallet address
  const usdcAta = getAssociatedTokenAddressSync(new PublicKey(usdcMint), admin.publicKey);
  if (!(await connection.getAccountInfo(usdcAta))) {
    await send(new Transaction().add(createAssociatedTokenAccountIdempotentInstruction(admin.publicKey, usdcAta, admin.publicKey, new PublicKey(usdcMint))), [admin]);
    console.log('Opened the admin wallet\'s USDC account.');
  }
  sol = (await connection.getBalance(admin.publicKey)) / LAMPORTS_PER_SOL;
}

console.log(`
Admin wallet (testnet): ${address}
  https://explorer.solana.com/address/${address}?cluster=testnet
  SOL  ${sol}
  IDLE ${mints.IDLE ? await tokenBalance(mints.IDLE) : 'not created yet (run with --mint)'}
  USDC ${await tokenBalance(usdcMint)}
  USDT ${mints.USDT ? await tokenBalance(mints.USDT) : 'not created yet (run with --mint)'}

Render settings (API service), testnet rehearsal:
  SOLANA_TEST_NETWORK_LIVE=true
  SOLANA_NETWORK=solana-testnet
  SOLANA_RPC_URL=${url}
  IDLE_PAYMENTS_ENABLED=true
  IDLE_PAYMENT_WALLET=${address}
  IDLE_PAYMENT_WALLET_KEY=<paste the contents of ${join(dir, 'admin-key.txt')}, never share it>
  IDLE_PAYMENT_MINT=${mints.IDLE ?? '<run with --mint>'}
  IDLE_PAYMENT_DECIMALS=9
  USDC_MINT=${usdcMint}
  USDC_DECIMALS=6
  USDT_MINT=${mints.USDT ?? '<run with --mint>'}
  USDT_DECIMALS=6
  IDLEMINE_MINT=${mints.IDLE ?? '<run with --mint>'}
  AGENT_WALLETS_ENABLED=true
  COURSE_PAYMENT_RAIL=stablecoin
  (ONCHAIN_ENABLED stays off; keep SECRET_PROVIDER and WALLET_MASTER_SEED_HEX as they are)
`);
