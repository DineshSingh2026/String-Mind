/**
 * Shared by the sample-token scripts. TEST NETWORKS ONLY: the genesis hash is checked and mainnet is refused.
 * Throwaway keys live outside the repository (default: ~/neuralease-sample-tokens/keys.json) and are never printed.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { Connection, Keypair, PublicKey, Transaction, TransactionInstruction } from '@solana/web3.js';
import { createAssociatedTokenAccountIdempotentInstruction, createTransferCheckedInstruction, getAssociatedTokenAddressSync, getMint } from '@solana/spl-token';

const DEVNET_GENESIS = 'EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG';
const TESTNET_GENESIS = '4uhcVJyU9pJkvQyS88uRDiswHXSCkY3zQawwpjk2NsNY';
const MEMO = new PublicKey('MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr');

export const arg = (name, fallback) => { const i = process.argv.indexOf(`--${name}`); return i > 0 ? process.argv[i + 1] : fallback; };
export const flag = (name) => process.argv.includes(`--${name}`);
export const dir = () => arg('dir', join(homedir(), 'neuralease-sample-tokens'));

export async function connect() {
  const url = arg('rpc', 'https://api.devnet.solana.com');
  const connection = new Connection(url, 'finalized');
  const genesis = await connection.getGenesisHash();
  if (genesis !== DEVNET_GENESIS && genesis !== TESTNET_GENESIS) throw new Error(`Refusing to run: ${url} is not Solana devnet or testnet.`);
  return { connection, url, network: genesis === DEVNET_GENESIS ? 'solana-devnet' : 'solana-testnet' };
}

/** Sign, send and wait until FINALIZED (polling, which is steadier than websockets on public test RPCs). */
export async function send(connection, tx, signers) {
  const { blockhash, lastValidBlockHeight } = await connection.getLatestBlockhash('finalized');
  tx.recentBlockhash = blockhash; tx.lastValidBlockHeight = lastValidBlockHeight; tx.feePayer = signers[0].publicKey;
  tx.sign(...signers);
  const raw = tx.serialize();
  const signature = await connection.sendRawTransaction(raw);
  for (let i = 0; i < 90; i++) {
    const { value: [status] } = await connection.getSignatureStatuses([signature]);
    if (status?.err) throw new Error(`The transaction failed: ${JSON.stringify(status.err)}`);
    if (status?.confirmationStatus === 'finalized') return signature;
    await new Promise((r) => setTimeout(r, 2000));
    if (i % 5 === 4) await connection.sendRawTransaction(raw).catch(() => undefined);
  }
  throw new Error(`Not finalized after 3 minutes. Check it on the explorer before paying again: ${signature}`);
}

/** funder pays for the setup; agent is the paying wallet; treasury receives IDLE; mid receives course USDC/USDT. */
export function loadKeys() {
  const file = join(dir(), 'keys.json');
  let saved = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : null;
  if (!saved) {
    saved = Object.fromEntries(['funder', 'agent', 'treasury', 'mid'].map((n) => [n, Array.from(Keypair.generate().secretKey)]));
    mkdirSync(dir(), { recursive: true });
    writeFileSync(file, JSON.stringify(saved), { mode: 0o600 });
  }
  return { file, ...Object.fromEntries(Object.entries(saved).map(([n, k]) => [n, Keypair.fromSecretKey(Uint8Array.from(k))])) };
}

export const readMints = () => { const f = join(dir(), 'mints.json'); return existsSync(f) ? JSON.parse(readFileSync(f, 'utf8')) : {}; };
export const writeMints = (m) => writeFileSync(join(dir(), 'mints.json'), JSON.stringify(m, null, 2));

/**
 * Everything the API needs to run against the sample tokens, written next to the keys (outside the repository), because
 * course refunds need the sample Treasury key. Returns the file path.
 */
export function writeEnv({ network, url, mints, keys }) {
  const file = join(dir(), 'api.env');
  const seed = (existsSync(file) && /DEV_WALLET_MASTER_SEED_HEX=([0-9a-f]{64})/.exec(readFileSync(file, 'utf8'))?.[1]) || randomBytes(32).toString('hex');
  writeFileSync(file, `# Sample tokens, local testing only. Copy into apps/api/.env (NODE_ENV must not be production).
SOLANA_NETWORK=${network}
SOLANA_RPC_URL=${url}

IDLE_PAYMENTS_ENABLED=true
IDLE_PAYMENT_MINT=${mints.IDLE}
IDLE_PAYMENT_DECIMALS=9
IDLE_PAYMENT_WALLET=${keys.treasury.publicKey.toBase58()}

COURSE_PAYMENT_RAIL=stablecoin
ONCHAIN_ENABLED=true
USDC_MINT=${mints.USDC}
USDT_MINT=${mints.USDT}
IDLEMINE_MINT=${mints.IDLE}
MID_WALLET_ADDRESS=${keys.mid.publicKey.toBase58()}
SECRET_PROVIDER=env
DEV_MID_WALLET_PRIVATE_KEY=${JSON.stringify(Array.from(keys.mid.secretKey))}
DEV_WALLET_MASTER_SEED_HEX=${seed}
TEST_SOL_USD_PRICE=150
TEST_IDLEMINE_USD_PRICE=0.01
`, { mode: 0o600 });
  return file;
}

/** The transfer a payer wallet makes for a Neuralease order: TransferChecked with the reference attached (and the memo, if any). */
export function paymentInstructions({ payer, mint, recipient, amountUnits, decimals, reference, memo, program }) {
  const from = getAssociatedTokenAddressSync(mint, payer, false, program);
  const to = getAssociatedTokenAddressSync(mint, recipient, true, program);
  const transfer = createTransferCheckedInstruction(from, mint, to, payer, amountUnits, decimals, [], program);
  transfer.keys.push({ pubkey: reference, isSigner: false, isWritable: false });
  return [
    createAssociatedTokenAccountIdempotentInstruction(payer, to, recipient, mint, program),
    ...(memo ? [new TransactionInstruction({ programId: MEMO, keys: [], data: Buffer.from(memo, 'utf8') })] : []),
    transfer,
  ];
}

/** Pay from the sample agent wallet. `amount` is a decimal string; returns the signature once finalized. */
export async function sendPayment(connection, payer, { mint, recipient, amount, reference, memo }) {
  const mintKey = new PublicKey(mint);
  const owner = (await connection.getAccountInfo(mintKey))?.owner;
  if (!owner) throw new Error(`Token ${mint} does not exist on this network.`);
  const { decimals } = await getMint(connection, mintKey, 'confirmed', owner);
  const [whole, frac = ''] = String(amount).split('.');
  if (frac.length > decimals) throw new Error('The amount has more decimals than the token.');
  const amountUnits = BigInt(whole + frac.padEnd(decimals, '0'));
  const tx = new Transaction().add(...paymentInstructions({ payer: payer.publicKey, mint: mintKey, recipient: new PublicKey(recipient), amountUnits, decimals, reference: new PublicKey(reference), memo, program: owner }));
  return send(connection, tx, [payer]);
}

export const parseSolanaPay = (url) => {
  const [recipient, query] = url.replace(/^solana:/, '').split('?');
  const q = new URLSearchParams(query);
  return { recipient, mint: q.get('spl-token'), amount: q.get('amount'), reference: q.get('reference'), memo: q.get('memo') ?? undefined };
};
