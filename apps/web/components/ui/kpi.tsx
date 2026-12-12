'use client';
/**
 * KPI tiles and micro-charts (Dashboard Language v2 §F4) + the adaptive chart window (§F9).
 *  - KpiTile: icon + eyebrow + delta chip / count-up number + unit / hint / full-bleed micro-chart.
 *  - MicroChart: area | bars | posneg, 44px, flush to the card bottom. Never draws 30 zero buckets.
 *  - adaptiveBuckets / trimSeries: choose a window that spans [first activity, now] with 12–48 buckets.
 */
import Link from 'next/link';
import { useId, useMemo, type CSSProperties, type ReactNode } from 'react';
import { clsx as cn } from 'clsx';
import { ArrowUpRight } from 'lucide-react';
import { motion, useReducedMotion } from 'framer-motion';
import { DeltaChip, IconTile } from './status';
import { NumberTween } from './motion';
import { fmtCompact, toneColor, type HueTone } from './tokens';
import { fmtDay } from './format';

/** "R G B" triplet variable for a tone (for --tone on .s2 surfaces). */
export const toneVar = (t: HueTone) => (t === 'neutral' ? 'var(--fg-subtle)' : `var(--${t})`);

/* ───────── adaptive window ───────── */
export type BucketUnit = 'hour' | 'day' | 'week';
export interface AdaptiveSeries { labels: string[]; values: number[]; unit: BucketUnit; step: number; first: Date | null; label: (iso: string) => string }

const H = 3600_000, D = 86_400_000;
export const bucketLabel = (unit: BucketUnit) => (iso: string) => {
  const d = new Date(iso);
  if (unit === 'hour') return d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
  return fmtDay(d);
};

/**
 * Bucket raw events into a window that spans [first activity, now] with 12–48 buckets:
 * hourly if the span is under 3 days, daily under 90 days, weekly beyond. Returns null with no events.
 */
export function adaptiveBuckets(events: { at: string | number | Date; value?: number }[], now = Date.now(), opts: { min?: number; max?: number; first?: number | Date | null } = {}): AdaptiveSeries | null {
  const min = opts.min ?? 12, max = opts.max ?? 48;
  const ts = events.map((e) => ({ t: new Date(e.at).getTime(), v: e.value ?? 1 })).filter((e) => Number.isFinite(e.t) && e.t <= now + 60_000);
  if (!ts.length && opts.first == null) return null;
  // `first` lets two series share one window (e.g. earnings + sessions on a shared x-axis)
  const first = opts.first != null ? new Date(opts.first).getTime() : Math.min(...ts.map((e) => e.t));
  const span = Math.max(1, now - first);
  const unit: BucketUnit = span < 3 * D ? 'hour' : span < 90 * D ? 'day' : 'week';
  const base = unit === 'hour' ? H : unit === 'day' ? D : 7 * D;
  let count = Math.ceil(span / base) + 1;
  const step = Math.max(1, Math.ceil(count / max));
  const size = base * step;
  count = Math.max(min, Math.ceil(span / size) + 1);
  const floorTo = (t: number) => (unit === 'hour' ? Math.floor(t / H) * H : unit === 'day' ? new Date(new Date(t).toDateString()).getTime() : new Date(new Date(t).toDateString()).getTime());
  const end = floorTo(now);
  const start = end - (count - 1) * size;
  const values = new Array<number>(count).fill(0);
  for (const e of ts) { const i = Math.floor((e.t - start) / size); if (i >= 0 && i < count) values[i]! += e.v; }
  const labels = values.map((_, i) => new Date(start + i * size).toISOString());
  return { labels, values, unit, step, first: new Date(first), label: bucketLabel(unit) };
}

/**
 * For a pre-bucketed daily series (e.g. /analytics growth): drop the leading empty days so the chart starts one
 * bucket before first activity. Keeps at least `minBuckets` (padding with the real leading days, never invented).
 */
export function trimSeries<T>(rows: T[], valueOf: (r: T) => number, minBuckets = 7): { rows: T[]; firstIndex: number | null } {
  const idx = rows.findIndex((r) => (valueOf(r) || 0) !== 0);
  if (idx < 0) return { rows: [], firstIndex: null };
  const startAt = Math.max(0, Math.min(idx - 1, rows.length - minBuckets));
  return { rows: rows.slice(startAt), firstIndex: idx };
}

/* ───────── MicroChart ───────── */
/**
 * Full-width micro-chart (44px). `area`: 1.5px line + tone gradient + end dot (halo pulse when live).
 * `bars`: 3px radius. `posneg`: mint/coral bars about a midline. With fewer than 4 non-zero buckets it shows bars
 * for only the buckets since first activity (left-aligned, max 12) plus a "since …" caption.
 */
export function MicroChart({ values, kind = 'area', tone = 'gold', live, height, since, className }: {
  values: number[]; kind?: 'area' | 'line' | 'bars' | 'posneg'; tone?: HueTone; live?: boolean; height?: number;
  /** label for the first bucket (date string) used in the "since" caption */
  since?: string | null; className?: string;
}) {
  const gid = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const reduce = useReducedMotion();
  const c = toneColor[tone];
  const pts = values.map((v) => (Number.isFinite(v) ? v : 0));
  const firstIdx = pts.findIndex((v) => v !== 0);
  if (firstIdx < 0) return null;
  const nonZero = pts.filter((v) => v !== 0).length;
  const sparse = nonZero < 4;
  if (sparse || kind === 'bars' || kind === 'posneg') {
    const slice = sparse ? pts.slice(firstIdx).slice(-12) : pts.slice(-24);
    const maxAbs = Math.max(...slice.map(Math.abs), 1);
    const pn = kind === 'posneg' || slice.some((v) => v < 0);
    return (
      <div className={cn('relative w-full px-4 pb-1 sm:px-5', !height && 'h-11', className)} style={height ? { height } : undefined}>
        <div className={cn('flex h-full items-end gap-[3px]', sparse && 'justify-start')} role="img" aria-label={`${slice.length} buckets`}>
          {slice.map((v, i) => {
            const h = `${Math.max(5, (Math.abs(v) / maxAbs) * (pn ? 46 : 92))}%`;
            const col = v < 0 ? 'rgb(var(--coral))' : pn ? 'rgb(var(--mint))' : c;
            return (
              <span key={i} className="relative flex h-full flex-1 items-end" style={{ maxWidth: sparse ? 14 : 18 }}>
                <motion.span className="absolute left-0 right-0 rounded-[3px]"
                  style={{ height: h, background: v === 0 ? 'rgb(255 255 255 / 0.08)' : col, opacity: v === 0 ? 1 : 0.55 + 0.45 * ((i + 1) / slice.length), transformOrigin: v < 0 ? 'top' : 'bottom', ...(pn ? (v < 0 ? { top: '50%' } : { bottom: '50%' }) : { bottom: 0 }) }}
                  initial={reduce ? false : { scaleY: 0 }} whileInView={{ scaleY: 1 }} viewport={{ once: true }} transition={{ duration: 0.5, delay: i * 0.025, ease: [0.22, 1, 0.36, 1] }} />
              </span>
            );
          })}
          {pn && <span aria-hidden className="pointer-events-none absolute inset-x-5 top-1/2 h-px bg-white/10" />}
        </div>
        {sparse && since && <span className="absolute bottom-1.5 right-4 text-[11px] text-fg-subtle sm:right-5">since {since}</span>}
      </div>
    );
  }
  const W = 100, Hh = 40;
  const min = Math.min(0, ...pts), max = Math.max(...pts);
  const span = max - min || 1;
  const y = (v: number) => Hh - 3 - ((v - min) / span) * (Hh - 8);
  const step = W / (pts.length - 1 || 1);
  const d = pts.map((v, i) => `${i ? 'L' : 'M'}${(i * step).toFixed(2)} ${y(v).toFixed(2)}`).join(' ');
  const lx = (pts.length - 1) * step, ly = y(pts[pts.length - 1]!);
  return (
    <div className={cn('relative w-full', !height && 'h-11', className)} style={height ? { height } : undefined}>
      <svg viewBox={`0 0 ${W} ${Hh}`} preserveAspectRatio="none" className="absolute inset-0 h-full w-full overflow-visible" role="img" aria-label={`Trend over ${pts.length} buckets`}>
        <defs><linearGradient id={`mc${gid}`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={c} stopOpacity="0.35" /><stop offset="1" stopColor={c} stopOpacity="0" /></linearGradient></defs>
        {kind === 'area' && <motion.path d={`${d} L${lx} ${Hh} L0 ${Hh} Z`} fill={`url(#mc${gid})`} initial={reduce ? false : { opacity: 0 }} whileInView={{ opacity: 1 }} viewport={{ once: true }} transition={{ duration: 0.9, delay: 0.3 }} />}
        <motion.path d={d} fill="none" stroke={c} strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke"
          initial={reduce ? false : { pathLength: 0 }} whileInView={{ pathLength: 1 }} viewport={{ once: true }} transition={{ duration: 0.9, ease: [0.22, 1, 0.36, 1] }} />
      </svg>
      <span aria-hidden className={cn('absolute h-2 w-2 -translate-x-1/2 -translate-y-1/2 rounded-full', live && 'pulse-dot')}
        style={{ left: `calc(${(lx / W) * 100}% - 1px)`, top: `${(ly / Hh) * 100}%`, background: c, color: c, boxShadow: `0 0 8px ${c}` }} />
    </div>
  );
}

/* ───────── KpiTile ───────── */
export interface KpiTileProps {
  label: ReactNode; icon?: ReactNode; tone?: HueTone;
  value: number | string | ReactNode | null | undefined;
  unit?: ReactNode;
  /** signed change vs the previous period (real only; omit when unknown) */
  delta?: number | null; deltaSuffix?: string; deltaLabel?: string; invertDelta?: boolean; deltaDecimals?: number;
  hint?: ReactNode;
  spark?: number[]; sparkKind?: 'area' | 'line' | 'bars' | 'posneg';
  /** date label of the first spark bucket ("22 Nov") for the sparse "since" caption */
  sparkSince?: string | null;
  href?: string; live?: boolean; loading?: boolean;
  /** exact grouping (180,100) instead of compact (180.1K) */
  exact?: boolean; decimals?: number; format?: (n: number) => ReactNode;
  emptyValue?: ReactNode; valueTone?: HueTone;
  footer?: ReactNode; className?: string; style?: CSSProperties;
  /** custom bottom content in place of the micro-chart (e.g. a labelled split bar) */
  extra?: ReactNode;
}

/** KPI tile (S2 surface with the tone glow + edge light). `value=null` renders "-" (or `emptyValue`). */
export function KpiTile({ label, icon, tone = 'gold', value, unit, delta, deltaSuffix = '', deltaLabel, invertDelta, deltaDecimals, hint, spark, sparkKind = 'area', sparkSince, href, live, loading, exact, decimals, format, emptyValue, valueTone, footer, className, style, extra }: KpiTileProps) {
  // integer targets stay integers while the count-up tweens through fractions (never "0.18" on the way to 2)
  const intTarget = typeof value === 'number' && Number.isInteger(value);
  const fmt = useMemo(() => format ?? ((n: number) => (decimals != null ? new Intl.NumberFormat('en-US', { minimumFractionDigits: decimals, maximumFractionDigits: decimals }).format(n) : exact ? new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 }).format(Math.round(n)) : intTarget ? fmtCompact(Math.round(n)) : fmtCompact(Math.abs(n) < 10 && !Number.isInteger(n) ? n : Math.round(n)))), [format, decimals, exact, intTarget]);
  const hasSpark = !!spark && spark.some((v) => Number.isFinite(v) && v !== 0);
  const body = (
    <>
      <div className="flex items-center justify-between gap-2 px-4 pt-4 sm:px-5 sm:pt-5">
        <div className="flex min-w-0 items-center gap-2.5">
          {icon && <IconTile icon={icon} tone={tone} size="sm" />}
          <p className="eyebrow min-w-0 leading-[1.3] !tracking-[0.1em] sm:!tracking-[0.14em]">{label}</p>
        </div>
        {!loading && <DeltaChip value={delta} suffix={deltaSuffix} label={deltaLabel} invert={invertDelta} decimals={deltaDecimals} className="shrink-0" />}
      </div>
      <div className="px-4 sm:px-5">
        {loading ? (
          <div className="mt-3 space-y-2 pb-1"><div className="ax-shimmer h-8 w-24 rounded-lg bg-ink-800/80" /><div className="ax-shimmer h-3 w-32 rounded bg-ink-800/80" /></div>
        ) : value == null && emptyValue ? (
          <p className="mt-3 min-h-[34px] text-[14px] font-medium leading-snug text-fg-muted">{emptyValue}</p>
        ) : (
          <p className="mt-3 flex min-w-0 items-baseline">
            <span className="num truncate text-[26px] leading-none sm:text-[34px]" style={{ color: valueTone ? toneColor[valueTone] : 'rgb(var(--fg))' }}>
              {typeof value === 'number' ? <NumberTween value={value} format={fmt} /> : value ?? '-'}
            </span>
            {unit && value != null && <span className="num-unit !text-[12px] sm:!text-[13px]">{unit}</span>}
          </p>
        )}
        {hint && !loading && <p className="mt-2 line-clamp-2 text-[12px] leading-snug text-fg-subtle">{hint}</p>}
      </div>
      <div className="mt-auto pt-3">
        {extra && !loading ? <div className="px-4 pb-4 sm:px-5 sm:pb-5">{extra}</div> : hasSpark && !loading ? <MicroChart values={spark!} kind={sparkKind === 'line' ? 'area' : sparkKind} tone={tone} live={live} since={sparkSince} className="!h-8 sm:!h-11" />
          : <div className="h-3 sm:h-4" />}
      </div>
      {footer && <div className="border-t border-white/[0.06] px-4 py-2.5 text-xs text-fg-muted sm:px-5">{footer}</div>}
      {href && <ArrowUpRight className="absolute right-3 top-3 h-3.5 w-3.5 text-fg-subtle opacity-0 transition group-hover:opacity-100" aria-hidden />}
    </>
  );
  const cls = cn('s2 group flex min-w-0 flex-col overflow-hidden', href && 's2-hover', className);
  const st = { ['--tone' as string]: toneVar(tone), ...style } as CSSProperties;
  return href ? <Link href={href} className={cls} style={st}>{body}</Link> : <div className={cls} style={st}>{body}</div>;
}
