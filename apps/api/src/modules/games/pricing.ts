/**
 * Game skill set prices: one rule for "free", and every paid level payable in every token (owner decision 2026-12-18,
 * after XLabs Studio found all 252 levels listed as free: IDLE was set to 0 next to a USD price, and "either price 0"
 * made the whole level free).
 *
 *   - A level is FREE only when every price set on it is 0. A 0 next to a real price never makes it free; the admin can
 *     no longer save that mix (see `checkPriceInput`), and older rows that have it are read as "not set in that currency".
 *   - The admin sets the IDLE-to-USD rate (`idlePerUsd`, IDLE for 1 USD). A level priced in USD only is also sold for
 *     IDLE at USD × rate (rounded UP to a whole IDLE); a level priced in IDLE only is also sold for USDC/USDT at
 *     IDLE ÷ rate (rounded UP to a cent). A price the admin typed always wins over a worked-out one.
 *   - Rate null = no conversion: each level is sold only in the currencies the admin typed.
 *
 * Integer maths only: USD in micro-dollars (6 decimals), the rate in millionths of an IDLE per USD.
 */
import { eq } from 'drizzle-orm';
import { db, schema } from '../../db/client.js';
import { AppError } from '../../lib/errors.js';
import { parseUsd, usdLabel } from '../idle-payments/assets.js';
import { decimalToRaw, rawToDecimal } from '../onchain/solana.js';

const KEY = 'game_pricing';
/** Used until the admin sets a rate. */
export const DEFAULT_IDLE_PER_USD = '5';
const RATE_DECIMALS = 6;
const MICRO = 1_000_000n;
const CENT = 10_000n; // micro-dollars in one cent
export const MAX_IDLE_PER_USD = 1_000_000;

/** What is stored for a level: whole IDLE and/or micro-dollars, either may be null. */
export interface LevelPrice { fee: number | null; usdUnits: string | null }

/** What a level actually costs. */
export interface Effective {
  free: boolean;
  /** whole IDLE, or null when it cannot be paid in IDLE */
  idle: bigint | null;
  /** micro-dollars (USDC/USDT 1:1), or null when it cannot be paid in USDC/USDT */
  usd: bigint | null;
  /** worked out from the rate rather than typed by the admin */
  idleFromRate: boolean;
  usdFromRate: boolean;
}

const ceilDiv = (a: bigint, b: bigint) => (a + b - 1n) / b;

/** Rate "5" or "2.5" → millionths; null = no conversion. Throws on bad input. */
export function parseRate(v: string | null): bigint | null {
  if (v == null || v.trim() === '') return null;
  if (!/^\d{1,7}(\.\d{1,6})?$/.test(v.trim())) throw new AppError(400, 'bad_rate', 'The IDLE rate is a number like 5 or 2.5 (IDLE for 1 USD).');
  const r = decimalToRaw(v.trim(), RATE_DECIMALS);
  if (r <= 0n) throw new AppError(400, 'bad_rate', 'The IDLE rate must be above 0. Leave it empty to turn conversion off.');
  if (r > BigInt(MAX_IDLE_PER_USD) * MICRO) throw new AppError(400, 'bad_rate', `The IDLE rate can be at most ${MAX_IDLE_PER_USD}.`);
  return r;
}

export function effectivePrice(p: LevelPrice, rate: bigint | null): Effective {
  const idleSet = p.fee != null && p.fee > 0 ? BigInt(p.fee) : null;
  const usdSet = p.usdUnits != null && BigInt(p.usdUnits) > 0n ? BigInt(p.usdUnits) : null;
  if (idleSet == null && usdSet == null) {
    // nothing positive: free when a 0 was set (a row with neither is deleted, so this is the free case)
    const free = p.fee === 0 || (p.usdUnits != null && BigInt(p.usdUnits) === 0n);
    return { free, idle: null, usd: null, idleFromRate: false, usdFromRate: false };
  }
  // usd micro × rate millionths / 10^12 = whole IDLE, rounded up
  const idle = idleSet ?? (rate && usdSet ? ceilDiv(usdSet * rate, MICRO * MICRO) : null);
  // IDLE × 10^12 / rate = micro-dollars, rounded up to a whole cent
  const usd = usdSet ?? (rate && idleSet ? ceilDiv(ceilDiv(idleSet * MICRO * MICRO, rate), CENT) * CENT : null);
  return { free: false, idle, usd, idleFromRate: idleSet == null && idle != null, usdFromRate: usdSet == null && usd != null };
}

/**
 * Refuse a price that mixes 0 (free) with a real price: that mix is what made every level free on 2026-12-18.
 * fee: whole IDLE or null; usd: "4.99", "0" or null.
 */
export function checkPriceInput(label: string, fee: number | null, usd: string | null | undefined) {
  const usdZero = usd != null && usd.trim() !== '' && parseUsd(usd) === 0n;
  const usdPos = usd != null && usd.trim() !== '' && parseUsd(usd) > 0n;
  if ((fee === 0 && usdPos) || (usdZero && fee != null && fee > 0)) {
    throw new AppError(400, 'mixed_free_price', `${label}: 0 means free, so it cannot sit next to a real price. For a paid level leave the other currency empty (it is worked out from the IDLE rate). For a free level set both to 0 or leave one empty.`);
  }
}

/* ───────────── the rate (system_settings) ───────────── */

export async function getIdlePerUsd(): Promise<string | null> {
  const [row] = await db().select().from(schema.systemSettings).where(eq(schema.systemSettings.key, KEY)).limit(1);
  if (!row) return DEFAULT_IDLE_PER_USD;
  const v = (row.value as { idlePerUsd?: unknown })?.idlePerUsd;
  if (v === null) return null;
  if (typeof v === 'string') { try { if (parseRate(v)) return v; } catch { /* fall through to the default */ } }
  return DEFAULT_IDLE_PER_USD;
}
export const getRate = async () => parseRate(await getIdlePerUsd());

export async function setIdlePerUsd(v: string | null, userId: string): Promise<string | null> {
  const r = parseRate(v);
  const value = { idlePerUsd: r == null ? null : rawToDecimal(r, RATE_DECIMALS) };
  await db().insert(schema.systemSettings).values({ key: KEY, value, updatedBy: userId })
    .onConflictDoUpdate({ target: schema.systemSettings.key, set: { value, updatedBy: userId, updatedAt: new Date() } });
  return value.idlePerUsd;
}

export const usdText = (micro: bigint) => usdLabel(micro);
