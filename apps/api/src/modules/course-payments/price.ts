/**
 * Course prices — pure helpers (no database, no engine imports). Owner decision 2026-12-16: a course can be paid in USDC,
 * USDT or IDLE (the buyer picks), always into the ONE admin wallet (IDLE_PAYMENT_WALLET).
 *
 * The USD price (USDC and USDT, 1:1) is stored as below; the IDLE price separately as whole IDLE (`idle`).
 *
 * The admin sets one price per course in USD, stored as an exact integer of micro-dollars (PRICE_DECIMALS = 6, the
 * scale of both USDC and USDT on Solana) in the master's meta (`permissions.master.coursePrice`), together with the
 * assets the course accepts. A checkout converts it to the chosen asset's base units exactly (never rounded); floats
 * never touch money.
 */
import { config } from '../../lib/config.js';
import { decimalToRaw, rawToDecimal } from '../onchain/solana.js';
import { decimalsOf, mintOf } from '../idle-payments/assets.js';

export const COURSE_ASSETS = ['USDC', 'USDT', 'IDLE'] as const;
export type CourseAsset = (typeof COURSE_ASSETS)[number];
const STABLES: readonly CourseAsset[] = ['USDC', 'USDT'];
export const PRICE_DECIMALS = 6;
/** Highest course price the admin can set (USD). */
export const MAX_COURSE_PRICE_USD = 1_000_000;
/** Highest IDLE price the admin can set (whole IDLE). */
export const MAX_COURSE_PRICE_IDLE = 1_000_000_000;

/**
 * Stored shape (master meta). `units` = integer micro-USD as a string (the USDC/USDT price); `idle` = whole IDLE as a string
 * (the IDLE price); `assets` = what the course accepts. Normalised: USDC/USDT are only listed with a USD price above 0 and
 * IDLE only with an IDLE price above 0, so a course is FREE exactly when it accepts nothing.
 */
export interface CoursePrice { units: string; assets: CourseAsset[]; idle?: string | null }

const isAsset = (a: unknown): a is CourseAsset => (COURSE_ASSETS as readonly unknown[]).includes(a);
const normalise = (units: bigint, idle: bigint | null, wanted: unknown[]): CoursePrice => {
  const assets = COURSE_ASSETS.filter((a) => wanted.includes(a) && (a === 'IDLE' ? !!idle && idle > 0n : units > 0n));
  return { units: units.toString(), assets, idle: idle != null && idle > 0n ? idle.toString() : null };
};

/** The validated price in a master's meta, or null when none is set (or it is malformed). */
export function coursePriceOf(meta: { coursePrice?: unknown } | null | undefined): CoursePrice | null {
  const p = meta?.coursePrice as { units?: unknown; assets?: unknown; idle?: unknown } | null | undefined;
  if (!p || typeof p.units !== 'string' || !/^\d{1,20}$/.test(p.units) || !Array.isArray(p.assets)) return null;
  const idle = typeof p.idle === 'string' && /^\d{1,12}$/.test(p.idle) ? BigInt(p.idle) : null;
  const out = normalise(BigInt(p.units), idle, p.assets as unknown[]);
  if ((BigInt(p.units) > 0n || (idle ?? 0n) > 0n) && !out.assets.length) return null; // a price but nothing to pay it with
  return out;
}

/** Free = nothing to pay with (the admin set 0). */
export const isFreePrice = (p: CoursePrice) => p.assets.length === 0;

/** Admin input: USD "25" / "25.50" (USDC/USDT) and/or IDLE "500", and the accepted assets. */
export function parseCoursePrice(amount: string, assets: string[], idle?: string | null): CoursePrice {
  const units = decimalToRaw(amount || '0', PRICE_DECIMALS); // throws on bad input / too many decimals
  if (units > BigInt(MAX_COURSE_PRICE_USD) * 10n ** BigInt(PRICE_DECIMALS)) throw new Error(`The price can be at most ${MAX_COURSE_PRICE_USD} USD`);
  if (assets.some((a) => !isAsset(a))) throw new Error('Accepted assets are USDC, USDT and IDLE');
  let idleUnits: bigint | null = null;
  if (idle != null && idle.trim() !== '') {
    if (!/^\d{1,12}$/.test(idle.trim())) throw new Error('The IDLE price is a whole number of IDLE');
    idleUnits = BigInt(idle.trim());
    if (idleUnits > BigInt(MAX_COURSE_PRICE_IDLE)) throw new Error(`The IDLE price can be at most ${MAX_COURSE_PRICE_IDLE} IDLE`);
  }
  if (assets.includes('IDLE') && !(idleUnits && idleUnits > 0n) && units > 0n) throw new Error('Set an IDLE price to accept IDLE');
  const out = normalise(units, idleUnits, assets);
  if ((units > 0n || (idleUnits ?? 0n) > 0n) && !out.assets.length) throw new Error('Choose at least one accepted asset (USDC, USDT and/or IDLE)');
  return out;
}

export const priceUsd = (p: Pick<CoursePrice, 'units'>) => rawToDecimal(BigInt(p.units), PRICE_DECIMALS);

/** Public view of a price, e.g. { amount: '25', currency: 'USD', assets: ['USDC','USDT'], label: '25 USDC or USDT' }. */
/** Public view: { amount (USD), idle (IDLE price or null), assets, free, label: '25 USDC or USDT · 500 IDLE' }. */
export function priceView(p: CoursePrice | null) {
  if (!p) return null;
  const amount = priceUsd(p);
  // the IDLE price only appears when the course is sold for IDLE
  return { amount, units: p.units, decimals: PRICE_DECIMALS, currency: 'USD' as const, ...(p.assets.includes('IDLE') ? { idle: p.idle ?? null } : {}), assets: p.assets, free: isFreePrice(p), label: priceLabel(p) };
}
export function priceLabel(p: CoursePrice): string {
  if (isFreePrice(p)) return 'Free';
  const stables = p.assets.filter((a) => STABLES.includes(a));
  const parts = [];
  if (stables.length) parts.push(`${priceUsd(p)} ${stables.join(' or ')}`);
  if (p.assets.includes('IDLE')) parts.push(`${p.idle} IDLE`);
  return parts.join(' · ');
}

export const assetDecimals = (asset: CourseAsset) => decimalsOf(asset);
export const assetMint = (asset: CourseAsset) => mintOf(asset);

/** The exact amount to pay for a course in one asset (base units). */
export function coursePriceUnits(p: CoursePrice, asset: CourseAsset): bigint {
  if (asset === 'IDLE') return BigInt(p.idle ?? '0') * 10n ** BigInt(decimalsOf('IDLE'));
  return priceToAssetUnits(BigInt(p.units), decimalsOf(asset));
}

/** Price (micro-USD) → exact base units of an asset with `decimals`. Throws if it cannot be represented exactly. */
export function priceToAssetUnits(priceUnits: bigint, decimals: number): bigint {
  if (decimals >= PRICE_DECIMALS) return priceUnits * 10n ** BigInt(decimals - PRICE_DECIMALS);
  const div = 10n ** BigInt(PRICE_DECIMALS - decimals);
  if (priceUnits % div !== 0n) throw new Error(`The price cannot be paid exactly in a token with ${decimals} decimals`);
  return priceUnits / div;
}

/** The stablecoin rail is the deployment's course currency (COURSE_PAYMENT_RAIL=stablecoin). */
export const stablecoinRail = () => config.COURSE_PAYMENT_RAIL === 'stablecoin';
/** Courses are sold on-chain (USDC/USDT/IDLE) — the name stays from when only stablecoins were taken. */
export const onchainCourseRail = stablecoinRail;

/** Whether a checkout can be opened right now on this deployment, with an owner-facing reason when not. */
/** Local demo checkout (COURSE_PAYMENT_DEMO=true, never in production): payments are simulated, nothing touches a chain. */
export const demoPayments = () => stablecoinRail() && config.COURSE_PAYMENT_DEMO && !config.isProd;
/** Network recorded on demo checkouts and their synthetic receipts; signatures of those receipts start with 'demo-'. */
export const DEMO_NETWORK = 'demo';
export const isDemoSignature = (s: string | null | undefined) => !!s && s.startsWith('demo-');

export function checkoutAvailability(): { ok: true } | { ok: false; reason: string } {
  if (!stablecoinRail()) return { ok: false, reason: 'Courses are not sold for USDC, USDT or IDLE on this platform.' };
  if (demoPayments()) return { ok: true };
  if (!courseChainOn()) return { ok: false, reason: 'Course payments are not available on this platform right now.' };
  return { ok: true };
}

/** Course payments go on-chain into the ONE admin wallet: on when IDLE payments are on and the admin wallet is set. */
export const courseChainOn = () => config.IDLE_PAYMENTS_ENABLED && !!config.IDLE_PAYMENT_WALLET;
/** Where course payments are paid (the admin wallet). */
export const courseRecipient = () => config.IDLE_PAYMENT_WALLET;
