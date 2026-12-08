/**
 * Admin number/date formatting. One locale everywhere: en-US digit grouping (180,100), en-GB short dates (23 Nov).
 * Never use 'en-IN' or a bare toLocaleString() in admin components; import from here.
 */
const intFmt = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 });
const decFmt = (d: number) => new Intl.NumberFormat('en-US', { maximumFractionDigits: d, minimumFractionDigits: 0 });
const compactFmt = new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 });

/** 180100 → "180,100"; `d` keeps up to that many decimals. Null-safe (em dash). */
export function fmtInt(n: number | null | undefined, d = 0): string {
  if (n == null || Number.isNaN(n)) return '—';
  return d ? decFmt(d).format(n) : intFmt.format(n);
}
/** Same signature as the kit's fmtNumber, en-US. */
export const fmtNumber = fmtInt;

/** 180100 → "180.1K"; exact below 10,000. */
export function fmtCompact(n: number | null | undefined): string {
  if (n == null || Number.isNaN(n)) return '—';
  const a = Math.abs(n);
  if (a < 10_000) return decFmt(a < 10 && !Number.isInteger(n) ? 2 : 0).format(n);
  return compactFmt.format(n);
}

/** Gate-safe score: one decimal when not an integer (19.9), never rounds across 20. */
export function fmtScore(n: number | null | undefined): string {
  if (n == null || Number.isNaN(n)) return '—';
  return Number.isInteger(n) ? String(n) : n.toFixed(1);
}

export function fmtIdle(n: number | null | undefined, opts: { signed?: boolean; symbol?: boolean } = {}): string {
  if (n == null || Number.isNaN(n)) return '—';
  const sign = opts.signed && n > 0 ? '+' : '';
  return `${sign}${decFmt(2).format(n)}${opts.symbol === false ? '' : ' USDC'}`;
}

/** "23 Nov" (or "23 Nov 2025" when not this year). */
export function fmtDate(s: string | Date | null | undefined): string {
  if (!s) return '—';
  const d = new Date(s);
  if (Number.isNaN(d.getTime())) return '—';
  const sameYear = d.getFullYear() === new Date().getFullYear();
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', ...(sameYear ? {} : { year: 'numeric' }) });
}
/** "23 Nov, 14:05". */
export function fmtDateTime(s: string | Date | null | undefined): string {
  if (!s) return '—';
  const d = new Date(s);
  if (Number.isNaN(d.getTime())) return '—';
  return `${fmtDate(d)}, ${d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}`;
}
/** "just now", "4m ago", "3h ago", then a date. */
export function fmtAgo(s: string | Date | null | undefined): string {
  if (!s) return '—';
  const diff = (Date.now() - new Date(s).getTime()) / 1000;
  if (!Number.isFinite(diff)) return '—';
  if (diff < 45) return 'just now';
  if (diff < 3600) return `${Math.max(1, Math.round(diff / 60))}m ago`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
  if (diff < 86400 * 7) return `${Math.floor(diff / 86400)}d ago`;
  return fmtDate(s);
}
export const fmtRelative = fmtAgo;
/** Long date for stage eyebrows: "Monday, 23 November 2026". */
export const fmtLongDate = (d = new Date()) => d.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
