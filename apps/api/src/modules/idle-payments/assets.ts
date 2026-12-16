/**
 * The tokens Neuralease takes and gives (owner decision 2026-12-16): IDLE, USDC and USDT on Solana, all paid into and
 * sent from ONE admin wallet (IDLE_PAYMENT_WALLET). Courses and game skill sets can be priced in any of them; the buyer
 * picks one. The owner bonus can be any of them too.
 *
 *   IDLE        IDLE_PAYMENT_MINT / IDLE_PAYMENT_DECIMALS (priced in whole IDLE)
 *   USDC, USDT  USDC_MINT / USDT_MINT and their decimals (priced in USD, 1:1, up to 6 decimals)
 *
 * A token is only offered when its mint is set and belongs to the network in use: a test network never quotes a
 * mainnet mint, so no real money can be asked for during a rehearsal.
 */
import { PublicKey } from '@solana/web3.js';
import { TOKEN_2022_PROGRAM_ID } from '@solana/spl-token';
import { MAINNET_MINTS, config } from '../../lib/config.js';
import { AppError } from '../../lib/errors.js';
import * as sol from '../onchain/solana.js';

export const PAY_ASSETS = ['IDLE', 'USDC', 'USDT'] as const;
export type PayAsset = (typeof PAY_ASSETS)[number];
export const STABLE_ASSETS = ['USDC', 'USDT'] as const;
export const isPayAsset = (a: unknown): a is PayAsset => (PAY_ASSETS as readonly unknown[]).includes(a);
export const isStable = (a: PayAsset) => a === 'USDC' || a === 'USDT';

/** USD prices are stored as integer micro-dollars (the scale of USDC and USDT). */
export const USD_DECIMALS = 6;

export const mintOf = (a: PayAsset): string => (a === 'IDLE' ? config.IDLE_PAYMENT_MINT : a === 'USDC' ? config.USDC_MINT : config.USDT_MINT);
export const decimalsOf = (a: PayAsset): number => (a === 'IDLE' ? Number(config.IDLE_PAYMENT_DECIMALS || 0) : a === 'USDC' ? config.USDC_DECIMALS : config.USDT_DECIMALS);

const validKey = (v: string) => { try { return new PublicKey(v).toBase58() === v; } catch { return false; } };

/** The token is set up on this network (mint configured; never a mainnet mint on a test network). */
export function assetConfigured(a: PayAsset): boolean {
  const mint = mintOf(a);
  if (!mint || !validKey(mint)) return false;
  if (config.isTestNetwork && MAINNET_MINTS.has(mint)) return false;
  return true;
}

/** Payments are on and this token can be paid with right now. */
export const assetPayable = (a: PayAsset) => config.IDLE_PAYMENTS_ENABLED && !!config.IDLE_PAYMENT_WALLET && assetConfigured(a);
export const payableAssets = (): PayAsset[] => PAY_ASSETS.filter(assetPayable);

/** Which of our tokens a mint is (mint AND decimals must match), or null. */
export function assetOfMint(mint: string, decimals?: number): PayAsset | null {
  for (const a of PAY_ASSETS) if (assetConfigured(a) && mintOf(a) === mint && (decimals === undefined || decimalsOf(a) === decimals)) return a;
  return null;
}

/** Whole-token decimal string ("2.5") → exact base units. Throws on bad input or too many decimals. */
export const toUnits = (amount: string, a: PayAsset): bigint => sol.decimalToRaw(amount, decimalsOf(a));
export const fromUnits = (units: bigint | string, a: PayAsset): string => sol.rawToDecimal(BigInt(units), decimalsOf(a));

/** A USD price (micro-dollars) in a stablecoin's base units, exactly. */
export function usdToUnits(usdMicro: bigint, a: PayAsset): bigint {
  const d = decimalsOf(a);
  if (d >= USD_DECIMALS) return usdMicro * 10n ** BigInt(d - USD_DECIMALS);
  const div = 10n ** BigInt(USD_DECIMALS - d);
  if (usdMicro % div !== 0n) throw new AppError(503, 'payments_misconfigured', `The price cannot be paid exactly in ${a}.`);
  return usdMicro / div;
}

/** Admin input "25" / "4.99" (USD) → micro-dollars. */
export const parseUsd = (amount: string): bigint => sol.decimalToRaw(amount.trim(), USD_DECIMALS);
export const usdLabel = (usdMicro: bigint | string) => sol.rawToDecimal(BigInt(usdMicro), USD_DECIMALS);

/* ───────────── the mint must be real ───────────── */

const verified = new Set<string>();

/** The mint exists on this network, is a token, and has the configured decimals. Checked once per configuration. */
export async function verifyAssetMint(a: PayAsset): Promise<void> {
  if (!assetConfigured(a)) throw new AppError(409, 'asset_unavailable', `${a} payments are not set up on this platform.`);
  const mint = mintOf(a);
  const key = `${config.SOLANA_NETWORK}:${mint}:${decimalsOf(a)}`;
  if (verified.has(key)) return;
  let res: { value: { owner: string; data: { parsed?: { type?: string; info?: { decimals?: number } } } } | null };
  try {
    res = await sol.rpc('getAccountInfo', [mint, { encoding: 'jsonParsed', commitment: 'confirmed' }]);
  } catch (e) {
    console.warn('[payments] RPC call failed:', e instanceof Error ? e.message.slice(0, 200) : e);
    throw new AppError(503, 'chain_unavailable', 'Solana cannot be reached right now. Nothing was lost: try again in a minute.');
  }
  const v = res.value;
  const isToken = !!v && [sol.TOKEN_PROGRAM_ID.toBase58(), TOKEN_2022_PROGRAM_ID.toBase58()].includes(v.owner) && v.data.parsed?.type === 'mint';
  if (!isToken || v.data.parsed?.info?.decimals !== decimalsOf(a)) {
    console.error(`[payments] the ${a} mint ${mint} is not a token with ${decimalsOf(a)} decimals on ${config.SOLANA_NETWORK}`);
    throw new AppError(503, 'payments_misconfigured', `${a} payments are not set up correctly yet. The team has to fix the token settings.`);
  }
  verified.add(key);
}
export const resetVerifiedMintsForTests = () => verified.clear();
