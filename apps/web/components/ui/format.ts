/**
 * The ONE number/date formatter module for dashboards (Neuralease Dashboard Language v2 §E).
 * en-US grouping everywhere (180,100 — never the Indian 1,80,100); en-GB short dates ("23 Nov").
 * Components must not call bare `toLocaleString()` or hard-code a locale; import from here (or the `@/components/ui` barrel).
 */
import { fmtIdle as idle } from '@/lib/tokens';

const intFmt = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 });
const compactFmt = new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 });

const ok = (n: number | null | undefined): n is number => typeof n === 'number' && Number.isFinite(n);

/** 180100 → "180,100". */
export const fmtInt = (n: number | null | undefined) => (ok(n) ? intFmt.format(Math.round(n)) : '—');

/** Number with up to `d` decimals, en-US grouping. */
export const fmtNum = (n: number | null | undefined, d = 0) => (ok(n) ? new Intl.NumberFormat('en-US', { maximumFractionDigits: d }).format(n) : '—');

/** 180100 → "180.1K" (exact below 10,000). */
export const fmtCompactUS = (n: number | null | undefined) => {
  if (!ok(n)) return '—';
  return Math.abs(n) < 10_000 ? new Intl.NumberFormat('en-US', { maximumFractionDigits: Math.abs(n) < 10 && !Number.isInteger(n) ? 1 : 0 }).format(n) : compactFmt.format(n);
};

/** Score with one decimal when not an integer: 19.94 → "19.9", 13 → "13". Never rounds 19.96 up to "20". */
export const fmtScore1 = (n: number | null | undefined) => {
  if (!ok(n)) return '—';
  const t = Math.floor(n * 10 + 1e-9) / 10; // floor to one decimal so a below-gate score never displays at the gate
  return Number.isInteger(t) ? String(t) : t.toFixed(1);
};

/** Gate-related score: ALWAYS one decimal ("19.9/20", "13.0"). */
export const fmtGateScore = (n: number | null | undefined) => (ok(n) ? (Math.floor(n * 10 + 1e-9) / 10).toFixed(1) : '—');

/** USDC amount ("25 USDC"). */
export const fmtIdle = idle;

/** "23 Nov" (en-GB). Pass `year` for "23 Nov 2026". */
export const fmtDay = (s: string | number | Date | null | undefined, year = false) =>
  s == null ? '—' : new Date(s).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', ...(year ? { year: 'numeric' } : {}) });

/** "2m ago", "3h ago", "4d ago", then "23 Nov". */
export function fmtAgo(s: string | number | Date | null | undefined) {
  if (s == null) return '—';
  const t = new Date(s).getTime();
  if (!Number.isFinite(t)) return '—';
  const sec = Math.max(0, (Date.now() - t) / 1000);
  if (sec < 45) return 'just now';
  if (sec < 3600) return `${Math.max(1, Math.round(sec / 60))}m ago`;
  if (sec < 86400) return `${Math.floor(sec / 3600)}h ago`;
  if (sec < 86400 * 14) return `${Math.floor(sec / 86400)}d ago`;
  return fmtDay(s);
}

/** Signed number "+511" / "−3,112" (true minus sign). */
export const fmtSigned = (n: number | null | undefined, d = 0) => (ok(n) ? `${n > 0 ? '+' : n < 0 ? '−' : ''}${fmtNum(Math.abs(n), d)}` : '—');
