/**
 * Course prices in USD stablecoins — pure helpers (no database, no engine imports).
 *
 * The admin sets one price per course in USD, stored as an exact integer of micro-dollars (PRICE_DECIMALS = 6, the
 * scale of both USDC and USDT on Solana) in the master's meta (`permissions.master.coursePrice`), together with the
 * assets the course accepts. A checkout converts it to the chosen asset's base units exactly (never rounded); floats
 * never touch money.
 */
import { config } from '../../lib/config.js';
import { decimalToRaw, rawToDecimal } from '../onchain/solana.js';

export const COURSE_ASSETS = ['USDC', 'USDT'] as const;
export type CourseAsset = (typeof COURSE_ASSETS)[number];
export const PRICE_DECIMALS = 6;
/** Highest course price the admin can set (USD). */
export const MAX_COURSE_PRICE_USD = 1_000_000;

/** Stored shape (master meta). `units` = integer micro-USD as a string; '0' = explicitly free. */
export interface CoursePrice { units: string; assets: CourseAsset[] }

const isAsset = (a: unknown): a is CourseAsset => (COURSE_ASSETS as readonly unknown[]).includes(a);

/** The validated stablecoin price in a master's meta, or null when none is set (or it is malformed). */
export function coursePriceOf(meta: { coursePrice?: unknown } | null | undefined): CoursePrice | null {
  const p = meta?.coursePrice as { units?: unknown; assets?: unknown } | null | undefined;
  if (!p || typeof p.units !== 'string' || !/^\d{1,20}$/.test(p.units) || !Array.isArray(p.assets)) return null;
  const assets = COURSE_ASSETS.filter((a) => (p.assets as unknown[]).includes(a));
  if (BigInt(p.units) > 0n && !assets.length) return null;
  return { units: BigInt(p.units).toString(), assets };
}

/** Admin input "25" / "25.50" (USD) → stored price. Refuses more than 6 decimals, negatives and absurd amounts. */
export function parseCoursePrice(amount: string, assets: string[]): CoursePrice {
  const units = decimalToRaw(amount, PRICE_DECIMALS); // throws on bad input / too many decimals
  if (units > BigInt(MAX_COURSE_PRICE_USD) * 10n ** BigInt(PRICE_DECIMALS)) throw new Error(`The price can be at most ${MAX_COURSE_PRICE_USD} USD`);
  const list = COURSE_ASSETS.filter((a) => assets.includes(a));
  if (units > 0n && !list.length) throw new Error('Choose at least one accepted asset (USDC and/or USDT)');
  if (assets.some((a) => !isAsset(a))) throw new Error('Accepted assets are USDC and USDT');
  return { units: units.toString(), assets: list };
}

export const priceUsd = (p: Pick<CoursePrice, 'units'>) => rawToDecimal(BigInt(p.units), PRICE_DECIMALS);

/** Public view of a price, e.g. { amount: '25', currency: 'USD', assets: ['USDC','USDT'], label: '25 USDC or USDT' }. */
export function priceView(p: CoursePrice | null) {
  if (!p) return null;
  const amount = priceUsd(p);
  return { amount, units: p.units, decimals: PRICE_DECIMALS, currency: 'USD' as const, assets: p.assets, free: p.units === '0', label: priceLabel(p) };
}
export function priceLabel(p: CoursePrice): string {
  if (p.units === '0') return 'Free';
  return `${priceUsd(p)} ${p.assets.join(' or ')}`;
}

export const assetDecimals = (asset: CourseAsset) => (asset === 'USDC' ? config.USDC_DECIMALS : config.USDT_DECIMALS);
export const assetMint = (asset: CourseAsset) => (asset === 'USDC' ? config.USDC_MINT : config.USDT_MINT);

/** Price (micro-USD) → exact base units of an asset with `decimals`. Throws if it cannot be represented exactly. */
export function priceToAssetUnits(priceUnits: bigint, decimals: number): bigint {
  if (decimals >= PRICE_DECIMALS) return priceUnits * 10n ** BigInt(decimals - PRICE_DECIMALS);
  const div = 10n ** BigInt(PRICE_DECIMALS - decimals);
  if (priceUnits % div !== 0n) throw new Error(`The price cannot be paid exactly in a token with ${decimals} decimals`);
  return priceUnits / div;
}

/** The stablecoin rail is the deployment's course currency (COURSE_PAYMENT_RAIL=stablecoin). */
export const stablecoinRail = () => config.COURSE_PAYMENT_RAIL === 'stablecoin';

/** Whether a checkout can be opened right now on this deployment, with an owner-facing reason when not. */
/** Local demo checkout (COURSE_PAYMENT_DEMO=true, never in production): payments are simulated, nothing touches a chain. */
export const demoPayments = () => stablecoinRail() && config.COURSE_PAYMENT_DEMO && !config.isProd;
/** Network recorded on demo checkouts and their synthetic receipts; signatures of those receipts start with 'demo-'. */
export const DEMO_NETWORK = 'demo';
export const isDemoSignature = (s: string | null | undefined) => !!s && s.startsWith('demo-');

export function checkoutAvailability(): { ok: true } | { ok: false; reason: string } {
  if (!stablecoinRail()) return { ok: false, reason: 'Courses are not sold in USDC or USDT on this platform.' };
  if (demoPayments()) return { ok: true };
  if (!config.ONCHAIN_ENABLED || !config.MID_WALLET_ADDRESS) return { ok: false, reason: 'Payment in USDC or USDT is not available on this platform right now.' };
  return { ok: true };
}
