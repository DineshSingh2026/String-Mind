'use client';
/**
 * Lightweight inline-SVG charts for the Neuralease kit (no chart library). docs/HUE_UI_KIT.md
 *  - Sparkline: tiny trend inside KPI cards (line | area | bars)
 *  - TrendChart: responsive multi-series line/area chart with crosshair + tooltip and one y-axis
 *  - BarChart: responsive vertical bars with per-bar hover
 *  - BarRows: labelled horizontal meters (rankings, per-domain scores)
 * Every chart takes real data only; pass an empty array and it renders its empty state.
 */
import { clsx as cn } from 'clsx';
import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react';
import { SERIES, toneColor, type HueTone } from './tokens';

/* ───────── helpers ───────── */
function useWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [w, setW] = useState(0);
  useEffect(() => {
    const el = ref.current; if (!el) return;
    setW(el.clientWidth);
    const ro = new ResizeObserver(([e]) => setW(Math.round(e!.contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, w] as const;
}
const finite = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n);
/** "Nice" rounded ticks between min and max. */
function niceTicks(min: number, max: number, count = 4) {
  if (min === max) { max = min + 1; }
  const span = max - min;
  const step0 = span / count;
  const mag = 10 ** Math.floor(Math.log10(step0));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= step0) ?? step0;
  const lo = Math.floor(min / step) * step, hi = Math.ceil(max / step) * step;
  const out: number[] = [];
  for (let v = lo; v <= hi + step / 2; v += step) out.push(Math.round(v * 1e6) / 1e6);
  return out;
}
const defaultFmt = (n: number) => new Intl.NumberFormat('en', { notation: Math.abs(n) >= 10_000 ? 'compact' : 'standard', maximumFractionDigits: 1 }).format(n);

/* ───────── Sparkline ───────── */
export function Sparkline({ values, tone = 'electric', color, kind = 'area', height = 36, className, ariaLabel, baseline }: {
  values: number[]; tone?: HueTone; color?: string; kind?: 'line' | 'area' | 'bars'; height?: number; className?: string;
  /** Text alternative, e.g. "Revenue last 7 days, rising". */
  ariaLabel?: string;
  /** Draw a faint baseline at this value (e.g. 0 for signed series). */
  baseline?: number;
}) {
  const gid = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const c = color ?? toneColor[tone];
  const pts = values.filter(finite);
  const W = 120, H = 32, pad = 2;
  // No points, or a series that is flat at zero: draw nothing (a line pinned to the floor reads as a rendering bug).
  if (pts.length === 0 || pts.every((v) => v === 0)) return <div className={cn('w-full', className)} style={{ height }} aria-hidden />;
  const min = Math.min(...pts, baseline ?? Infinity), max = Math.max(...pts, baseline ?? -Infinity);
  const span = max - min || 1;
  const y = (v: number) => H - pad - ((v - min) / span) * (H - pad * 2);
  const step = pts.length > 1 ? W / (pts.length - 1) : 0;
  const label = ariaLabel ?? `Trend of ${pts.length} points, from ${defaultFmt(pts[0]!)} to ${defaultFmt(pts[pts.length - 1]!)}`;
  if (kind === 'bars') {
    const bw = Math.max(1.5, W / pts.length - 2);
    const zero = y(baseline ?? Math.max(0, min));
    return (
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className={cn('w-full', className)} style={{ height }} role="img" aria-label={label}>
        {pts.map((v, i) => {
          const yy = y(v); const top = Math.min(yy, zero); const h = Math.max(1, Math.abs(zero - yy));
          if (v === 0 && (baseline ?? 0) === 0) return null;
          return <rect key={i} x={i * (W / pts.length) + 1} y={top} width={bw} height={h} rx={1} fill={v < (baseline ?? -Infinity) ? 'rgb(var(--danger))' : c} opacity={v === (baseline ?? 0) ? 0.18 : 0.45 + 0.55 * ((i + 1) / pts.length)} />;
        })}
      </svg>
    );
  }
  const d = pts.length === 1 ? `M0 ${y(pts[0]!)} L${W} ${y(pts[0]!)}` : pts.map((v, i) => `${i ? 'L' : 'M'}${(i * step).toFixed(2)} ${y(v).toFixed(2)}`).join(' ');
  const last = pts.length === 1 ? [W, y(pts[0]!)] : [(pts.length - 1) * step, y(pts[pts.length - 1]!)];
  return (
    <div className={cn('relative w-full', className)} style={{ height }}>
    {/* end dot as HTML so it stays round while the SVG stretches */}
    <span aria-hidden className="absolute h-[7px] w-[7px] -translate-x-1/2 -translate-y-1/2 rounded-full ring-2 ring-ink-900"
      style={{ left: `${(last[0]! / W) * 100}%`, top: `${(last[1]! / H) * 100}%`, background: c, boxShadow: `0 0 8px ${c}` }} />
    <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="h-full w-full overflow-visible" role="img" aria-label={label}>
      <defs><linearGradient id={`sg${gid}`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={c} stopOpacity="0.22" /><stop offset="1" stopColor={c} stopOpacity="0" /></linearGradient></defs>
      {baseline != null && <line x1="0" x2={W} y1={y(baseline)} y2={y(baseline)} stroke="rgb(var(--line))" strokeDasharray="2 3" vectorEffect="non-scaling-stroke" />}
      {kind === 'area' && <path d={`${d} L${last[0]} ${H} L0 ${H} Z`} fill={`url(#sg${gid})`} />}
      <path d={d} fill="none" stroke={c} strokeWidth={1.75} strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
    </svg>
    </div>
  );
}

/* ───────── TrendChart ───────── */
export interface TrendSeries { key: string; label: string; color?: string; tone?: HueTone; values: (number | null)[] }

export function TrendChart({ labels, series, height = 240, kind = 'area', valueFormat = defaultFmt, labelFormat = (l) => l, empty = 'No data for this period yet', className, ariaLabel, yMin }: {
  /** x-axis labels, one per point (dates, buckets). */
  labels: string[];
  /** One or more series of equal length to `labels`; null = gap. Max 6 (SERIES order). */
  series: TrendSeries[];
  height?: number; kind?: 'line' | 'area';
  valueFormat?: (n: number) => string; labelFormat?: (l: string) => string;
  empty?: ReactNode; className?: string; ariaLabel?: string;
  /** Force the y-axis floor (defaults to min(0, data min)). */
  yMin?: number;
}) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const gid = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const all = series.flatMap((s) => s.values).filter(finite);
  const n = labels.length;
  const padL = 44, padR = 12, padT = 12, padB = 26;
  const iw = Math.max(0, width - padL - padR), ih = height - padT - padB;
  const { ticks, lo, hi } = useMemo(() => {
    if (!all.length) return { ticks: [] as number[], lo: 0, hi: 1 };
    const t = niceTicks(Math.min(yMin ?? 0, ...all), Math.max(...all));
    return { ticks: t, lo: t[0]!, hi: t[t.length - 1]! };
  }, [all.join(','), yMin]); // eslint-disable-line react-hooks/exhaustive-deps
  // Nothing to plot, or every value is zero: a compact empty state instead of a flat line on the floor.
  if (!all.length || n === 0 || all.every((v) => v === 0)) {
    return <div ref={ref} className={cn('flex items-center justify-center rounded-xl border border-dashed border-line/70 px-4 text-center text-sm text-fg-subtle', className)} style={{ height: Math.min(height, 160) }}>{empty}</div>;
  }
  const x = (i: number) => padL + (n === 1 ? iw / 2 : (i / (n - 1)) * iw);
  const y = (v: number) => padT + ih - ((v - lo) / (hi - lo || 1)) * ih;
  const colorOf = (s: TrendSeries, i: number) => s.color ?? (s.tone ? toneColor[s.tone] : SERIES[i % SERIES.length]!);
  const xEvery = Math.max(1, Math.ceil(n / Math.max(2, Math.floor(iw / 72))));
  const onMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const px = e.clientX - r.left - padL;
    const i = n === 1 ? 0 : Math.round((px / iw) * (n - 1));
    setHover(Math.max(0, Math.min(n - 1, i)));
  };
  const tipLeft = hover != null ? Math.min(Math.max(x(hover) + 12, 0), Math.max(0, width - 180)) : 0;
  return (
    <div ref={ref} className={cn('relative w-full select-none', className)} style={{ height }}>
      {width > 0 && (
        <svg width={width} height={height} role="img" aria-label={ariaLabel ?? `${series.map((s) => s.label).join(', ')} over ${n} points`}
          onPointerMove={onMove} onPointerLeave={() => setHover(null)} className="touch-pan-y">
          <defs>{series.map((s, si) => (
            <linearGradient key={s.key} id={`tg${gid}${si}`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={colorOf(s, si)} stopOpacity={series.length > 1 ? 0.14 : 0.26} /><stop offset="1" stopColor={colorOf(s, si)} stopOpacity="0" /></linearGradient>
          ))}</defs>
          {ticks.map((t) => (
            <g key={t}>
              <line x1={padL} x2={width - padR} y1={y(t)} y2={y(t)} stroke="rgb(var(--line))" strokeOpacity={t === 0 ? 0.9 : 0.45} strokeDasharray={t === 0 ? undefined : '3 4'} />
              <text x={padL - 8} y={y(t)} dy="0.32em" textAnchor="end" className="fill-fg-subtle text-[10.5px] tabular-nums">{valueFormat(t)}</text>
            </g>
          ))}
          {labels.map((l, i) => ((i % xEvery === 0 && (i === n - 1 || n - 1 - i >= xEvery * 0.75)) || i === n - 1) && (
            <text key={i} x={x(i)} y={height - 8} textAnchor={i === 0 ? 'start' : i === n - 1 ? 'end' : 'middle'} className="fill-fg-subtle text-[10.5px]">{labelFormat(l)}</text>
          ))}
          {series.map((s, si) => {
            const segs: string[] = []; let cur = '';
            s.values.forEach((v, i) => { if (finite(v)) cur += `${cur ? 'L' : 'M'}${x(i).toFixed(1)} ${y(v).toFixed(1)}`; else if (cur) { segs.push(cur); cur = ''; } });
            if (cur) segs.push(cur);
            return (
              <g key={s.key}>
                {kind === 'area' && segs.map((d, k) => {
                  const xs = [...d.matchAll(/[ML]([\d.]+) /g)].map((m) => m[1]);
                  return <path key={k} d={`${d} L${xs[xs.length - 1]} ${y(lo)} L${xs[0]} ${y(lo)} Z`} fill={`url(#tg${gid}${si})`} />;
                })}
                {segs.map((d, k) => <path key={k} d={d} fill="none" stroke={colorOf(s, si)} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />)}
              </g>
            );
          })}
          {hover != null && (
            <g pointerEvents="none">
              <line x1={x(hover)} x2={x(hover)} y1={padT} y2={padT + ih} stroke="rgb(var(--fg-subtle))" strokeOpacity={0.5} />
              {series.map((s, si) => finite(s.values[hover]) && (
                <circle key={s.key} cx={x(hover)} cy={y(s.values[hover] as number)} r={4.5} fill={colorOf(s, si)} stroke="rgb(var(--ink-900))" strokeWidth={2} />
              ))}
            </g>
          )}
        </svg>
      )}
      {hover != null && (
        <div className="pointer-events-none absolute top-2 z-10 min-w-[150px] rounded-xl border border-line bg-ink-850/95 px-3 py-2 text-xs shadow-elev-3 backdrop-blur" style={{ left: tipLeft }}>
          <p className="mb-1 font-medium text-fg">{labelFormat(labels[hover]!)}</p>
          {series.map((s, si) => (
            <p key={s.key} className="flex items-center justify-between gap-4 text-fg-muted">
              <span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full" style={{ background: colorOf(s, si) }} />{s.label}</span>
              <span className="font-semibold tabular-nums text-fg">{finite(s.values[hover]) ? valueFormat(s.values[hover] as number) : '-'}</span>
            </p>
          ))}
        </div>
      )}
    </div>
  );
}

/** Legend row for multi-series charts (always show one for ≥ 2 series). */
export function ChartLegend({ items, className }: { items: { label: string; color?: string; tone?: HueTone }[]; className?: string }) {
  return (
    <ul className={cn('flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-fg-muted', className)}>
      {items.map((it, i) => <li key={it.label} className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full" style={{ background: it.color ?? (it.tone ? toneColor[it.tone] : SERIES[i % SERIES.length]) }} />{it.label}</li>)}
    </ul>
  );
}

/* ───────── BarChart ───────── */
export function BarChart({ data, height = 220, tone = 'electric', valueFormat = defaultFmt, labelFormat = (l) => l, empty = 'No data for this period yet', className, ariaLabel }: {
  data: { label: string; value: number; tone?: HueTone }[];
  height?: number; tone?: HueTone; valueFormat?: (n: number) => string; labelFormat?: (l: string) => string;
  empty?: ReactNode; className?: string; ariaLabel?: string;
}) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  if (!data.length || data.every((d) => d.value === 0)) return <div ref={ref} className={cn('flex items-center justify-center rounded-xl border border-dashed border-line/70 px-4 text-center text-sm text-fg-subtle', className)} style={{ height: Math.min(height, 160) }}>{empty}</div>;
  const padL = 44, padR = 8, padT = 12, padB = 26;
  const iw = Math.max(0, width - padL - padR), ih = height - padT - padB;
  const ticks = niceTicks(Math.min(0, ...data.map((d) => d.value)), Math.max(...data.map((d) => d.value)));
  const lo = ticks[0]!, hi = ticks[ticks.length - 1]!;
  const y = (v: number) => padT + ih - ((v - lo) / (hi - lo || 1)) * ih;
  const slot = iw / data.length, bw = Math.max(3, Math.min(36, slot - 4));
  const xEvery = Math.max(1, Math.ceil(data.length / Math.max(2, Math.floor(iw / 64))));
  return (
    <div ref={ref} className={cn('relative w-full', className)} style={{ height }}>
      {width > 0 && (
        <svg width={width} height={height} role="img" aria-label={ariaLabel ?? `Bar chart of ${data.length} values`} onPointerLeave={() => setHover(null)}>
          {ticks.map((t) => (
            <g key={t}>
              <line x1={padL} x2={width - padR} y1={y(t)} y2={y(t)} stroke="rgb(var(--line))" strokeOpacity={t === 0 ? 0.9 : 0.45} strokeDasharray={t === 0 ? undefined : '3 4'} />
              <text x={padL - 8} y={y(t)} dy="0.32em" textAnchor="end" className="fill-fg-subtle text-[10.5px] tabular-nums">{valueFormat(t)}</text>
            </g>
          ))}
          {data.map((d, i) => {
            const cx = padL + slot * i + slot / 2; const top = Math.min(y(d.value), y(0)); const h = Math.max(1, Math.abs(y(d.value) - y(0)));
            return (
              <g key={i} onPointerEnter={() => setHover(i)}>
                <rect x={padL + slot * i} y={padT} width={slot} height={ih} fill="transparent" />
                {d.value !== 0 && <rect x={cx - bw / 2} y={top} width={bw} height={h} rx={Math.min(4, bw / 2)} fill={toneColor[d.tone ?? (d.value < 0 ? 'danger' : tone)]} opacity={hover == null || hover === i ? 1 : 0.45} />}
                {(i % xEvery === 0) && <text x={cx} y={height - 8} textAnchor="middle" className="fill-fg-subtle text-[10.5px]">{labelFormat(d.label)}</text>}
              </g>
            );
          })}
        </svg>
      )}
      {hover != null && data[hover] && (
        <div className="pointer-events-none absolute top-2 z-10 rounded-xl border border-line bg-ink-850/95 px-3 py-2 text-xs shadow-elev-3"
          style={{ left: Math.min(Math.max(padL + slot * hover + slot / 2 + 10, 0), Math.max(0, width - 140)) }}>
          <p className="font-medium text-fg">{labelFormat(data[hover]!.label)}</p>
          <p className="tabular-nums text-fg-muted">{valueFormat(data[hover]!.value)}</p>
        </div>
      )}
    </div>
  );
}

/* ───────── BarRows ───────── */
export function BarRows({ items, max, valueFormat = (n) => String(Math.round(n)), tone = 'electric', empty = 'Nothing to show yet', className }: {
  items: { key?: string; label: ReactNode; value: number; tone?: HueTone; hint?: ReactNode; href?: string }[];
  /** Scale maximum (defaults to the largest value; use 100 for scores). */
  max?: number; valueFormat?: (n: number) => string; tone?: HueTone; empty?: ReactNode; className?: string;
}) {
  if (!items.length) return <p className={cn('py-6 text-center text-sm text-fg-subtle', className)}>{empty}</p>;
  const m = max ?? Math.max(1, ...items.map((i) => i.value));
  return (
    <ul className={cn('space-y-3', className)}>
      {items.map((it, i) => (
        <li key={it.key ?? i} className="min-w-0">
          <div className="mb-1.5 flex items-baseline justify-between gap-3 text-sm">
            <span className="min-w-0 truncate text-fg">{it.label}</span>
            <span className="shrink-0 font-semibold tabular-nums text-fg">{valueFormat(it.value)}</span>
          </div>
          <div className="h-1.5 overflow-hidden rounded-full bg-ink-800">
            <div className="h-full rounded-full transition-[width] duration-700 ease-hue-out" style={{ width: `${Math.max(0, Math.min(100, (it.value / m) * 100))}%`, background: toneColor[it.tone ?? tone] }} />
          </div>
          {it.hint && <p className="mt-1 text-[11px] text-fg-subtle">{it.hint}</p>}
        </li>
      ))}
    </ul>
  );
}
