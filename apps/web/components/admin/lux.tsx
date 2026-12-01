'use client';
/**
 * Admin "Ivory & Navy" primitives (v2 premium layer). Admin-only; the shared kit stays untouched.
 *   AdminPanel — v2 card with a serif title, optional subtitle / actions / footer (drop-in for the kit's Panel)
 *   LuxChart   — single-series area chart in navy with a champagne wash: crosshair + tooltip, arrow-key
 *                inspection, and a visually hidden table of every value (no colour-only meaning)
 *   Delta      — signed change pill: arrow + sign + number (never colour alone)
 *   QuietNote  — calm inline empty / info line
 * Every number comes from props (API data). Nothing here invents a value.
 */
import Link from 'next/link';
import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { ArrowDownRight, ArrowRight, ArrowUpRight, Minus } from 'lucide-react';
import { clsx as cn } from 'clsx';
import './admin-v2.css';

/* ───────────── panel ───────────── */

export function AdminPanel({ title, subtitle, actions, footer, children, className, bodyClassName, padded = true, as: As = 'section', id, eyebrow }: {
  title?: ReactNode; subtitle?: ReactNode; actions?: ReactNode; footer?: ReactNode; children?: ReactNode; className?: string; bodyClassName?: string;
  padded?: boolean; as?: 'section' | 'div' | 'article' | 'aside'; id?: string; eyebrow?: ReactNode;
  /** accepted for drop-in compatibility with the kit's Panel; the v2 card carries no icon tile */
  icon?: ReactNode; iconTone?: string; variant?: string; accent?: boolean;
}) {
  const head = title || actions;
  return (
    <As id={id} className={cn('v2-card adm-panel flex min-w-0 flex-col rounded-[22px]', className)}>
      {head && (
        <div className="flex min-h-[64px] flex-wrap items-center justify-between gap-x-3 gap-y-2 border-b border-line px-5 py-3.5 sm:px-6">
          <div className="min-w-0 flex-[1_1_12rem]">
            {eyebrow && <p className="mb-1 text-[11px] font-semibold uppercase tracking-[0.18em] text-gold-soft">{eyebrow}</p>}
            {title && <h2 className="v2-serif text-[22px] leading-[1.15] text-fg">{title}</h2>}
            {subtitle && <p className="mt-0.5 text-[13px] leading-snug text-fg-subtle">{subtitle}</p>}
          </div>
          {actions && <div className="flex min-w-0 max-w-full shrink-0 flex-wrap items-center gap-2">{actions}</div>}
        </div>
      )}
      <div className={cn('min-w-0 flex-1', padded && 'p-5 sm:p-6', bodyClassName)}>{children}</div>
      {footer && <div className="border-t border-line px-5 py-3 sm:px-6">{footer}</div>}
    </As>
  );
}

/** Quiet text link with an arrow, for panel headers ("Audit log →"). 44px tall touch target. */
export function PanelAction({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link href={href} className="group/pa -mr-2 inline-flex min-h-[44px] items-center gap-1 rounded-lg px-2 text-[13.5px] font-semibold text-gold-soft transition-colors hover:text-gold-deep">
      {children}<ArrowRight aria-hidden className="h-3.5 w-3.5 transition-transform group-hover/pa:translate-x-0.5" />
    </Link>
  );
}

/* ───────────── delta ───────────── */

export function Delta({ value, suffix = '%', invert, className, vs = 'previous period' }: { value: number | null | undefined; suffix?: string; invert?: boolean; className?: string; vs?: string }) {
  if (value == null || !Number.isFinite(value)) return null;
  const flat = value === 0;
  const good = invert ? value < 0 : value > 0;
  const Icon = flat ? Minus : value > 0 ? ArrowUpRight : ArrowDownRight;
  const abs = Math.abs(value).toLocaleString('en-US', { maximumFractionDigits: 1 });
  return (
    <span className={cn('adm-delta', flat ? 'adm-delta--flat' : good ? 'adm-delta--good' : 'adm-delta--bad', className)} title={`vs ${vs}`}>
      <Icon aria-hidden className="h-3 w-3" />{value > 0 ? '+' : value < 0 ? '−' : ''}{abs}{suffix}
      <span className="sr-only"> vs {vs}</span>
    </span>
  );
}

export function QuietNote({ children, className }: { children: ReactNode; className?: string }) {
  return <p className={cn('flex items-center justify-center rounded-2xl border border-dashed border-line-strong bg-ink-950/50 px-5 py-8 text-center text-[14px] leading-relaxed text-fg-muted', className)}>{children}</p>;
}

/* ───────────── chart ───────────── */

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
function niceTicks(max: number, count = 4) {
  if (max <= 0) return [0, 1];
  const step0 = max / count;
  const mag = 10 ** Math.floor(Math.log10(step0));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= step0) ?? step0;
  const out: number[] = [];
  for (let v = 0; v <= Math.ceil(max / step) * step + step / 2; v += step) out.push(Math.round(v * 1e6) / 1e6);
  return out;
}
const fmtDefault = (n: number) => new Intl.NumberFormat('en-US', { notation: Math.abs(n) >= 10_000 ? 'compact' : 'standard', maximumFractionDigits: 1 }).format(n);

/**
 * One series, navy line over a champagne wash. Hover or focus + arrow keys to read any bucket; the tooltip names the
 * bucket, the series and the value in words. A hidden table carries the same values for screen readers.
 */
export function LuxChart({ labels, values, seriesLabel, height = 280, labelFormat = (l) => l, tipLabelFormat, valueFormat = fmtDefault, unitLabel, empty, ariaLabel, className }: {
  labels: string[]; values: (number | null)[]; seriesLabel: string; height?: number;
  labelFormat?: (l: string) => string; tipLabelFormat?: (l: string) => string; valueFormat?: (n: number) => string;
  /** appended to values in the tooltip and table, e.g. "IDLE" */
  unitLabel?: string; empty?: ReactNode; ariaLabel?: string; className?: string;
}) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const gid = useId().replace(/[^a-zA-Z0-9]/g, '');
  const n = labels.length;
  const nums = values.map((v) => (typeof v === 'number' && Number.isFinite(v) ? v : null));
  const max = Math.max(0, ...nums.map((v) => v ?? 0));
  const ticks = useMemo(() => niceTicks(max), [max]);
  const hi = ticks[ticks.length - 1] || 1;
  const allZero = !nums.some((v) => (v ?? 0) !== 0);
  const tipFmt = tipLabelFormat ?? labelFormat;

  if (n === 0 || allZero) {
    return <div ref={ref} className={cn('flex items-center justify-center rounded-2xl border border-dashed border-line-strong bg-ink-950/40 px-5 text-center text-[14px] text-fg-muted', className)} style={{ height: Math.min(height, 180) }}>{empty ?? 'Nothing recorded in this window yet.'}</div>;
  }
  const padL = 40, padR = 14, padT = 14, padB = 30;
  const iw = Math.max(0, width - padL - padR), ih = height - padT - padB;
  const x = (i: number) => padL + (n === 1 ? iw / 2 : (i / (n - 1)) * iw);
  const y = (v: number) => padT + ih - (v / hi) * ih;
  let line = ''; const segs: string[] = [];
  nums.forEach((v, i) => { if (v != null) line += `${line ? 'L' : 'M'}${x(i).toFixed(1)} ${y(v).toFixed(1)}`; else if (line) { segs.push(line); line = ''; } });
  if (line) segs.push(line);
  const xEvery = Math.max(1, Math.ceil(n / Math.max(2, Math.floor(iw / 84))));
  const onMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const i = n === 1 ? 0 : Math.round(((e.clientX - r.left - padL) / iw) * (n - 1));
    setHover(Math.max(0, Math.min(n - 1, i)));
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { e.preventDefault(); setHover((h) => Math.max(0, Math.min(n - 1, (h ?? n - 1) + (e.key === 'ArrowRight' ? 1 : -1)))); }
    else if (e.key === 'Home') { e.preventDefault(); setHover(0); } else if (e.key === 'End') { e.preventDefault(); setHover(n - 1); } else if (e.key === 'Escape') setHover(null);
  };
  const hv = hover != null ? nums[hover] : null;
  const tipW = 188;
  const tipLeft = hover != null ? Math.min(Math.max(x(hover) - tipW / 2, 0), Math.max(0, width - tipW)) : 0;
  const unit = unitLabel ? ` ${unitLabel}` : '';
  return (
    <div ref={ref} className={cn('adm-chart relative w-full select-none', className)} style={{ height }}>
      {width > 0 && (
        <svg width={width} height={height} role="img" tabIndex={0} aria-label={`${ariaLabel ?? seriesLabel}. Use the arrow keys to read each point.`}
          onPointerMove={onMove} onPointerLeave={() => setHover(null)} onKeyDown={onKey} onBlur={() => setHover(null)} className="touch-pan-y rounded-xl outline-none focus-visible:shadow-[var(--ring)]">
          <defs>
            <linearGradient id={`lx${gid}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="rgb(var(--champagne))" stopOpacity="0.34" />
              <stop offset="1" stopColor="rgb(var(--champagne))" stopOpacity="0.02" />
            </linearGradient>
          </defs>
          {ticks.map((t) => (
            <g key={t}>
              <line x1={padL} x2={width - padR} y1={y(t)} y2={y(t)} stroke="rgb(var(--line-strong))" strokeOpacity={t === 0 ? 1 : 0.55} strokeDasharray={t === 0 ? undefined : '2 5'} />
              <text x={padL - 10} y={y(t)} dy="0.32em" textAnchor="end" className="fill-fg-subtle text-[11px] tabular-nums">{valueFormat(t)}</text>
            </g>
          ))}
          {labels.map((l, i) => ((i % xEvery === 0 && n - 1 - i >= xEvery * 0.6) || i === n - 1) && (
            <text key={i} x={x(i)} y={height - 9} textAnchor={i === 0 ? 'start' : i === n - 1 ? 'end' : 'middle'} className="fill-fg-subtle text-[11px]">{labelFormat(l)}</text>
          ))}
          {segs.map((d, k) => {
            const xs = [...d.matchAll(/[ML]([\d.]+) /g)].map((m) => m[1]);
            return <path key={`a${k}`} d={`${d} L${xs[xs.length - 1]} ${y(0)} L${xs[0]} ${y(0)} Z`} fill={`url(#lx${gid})`} />;
          })}
          {segs.map((d, k) => <path key={`l${k}`} d={d} fill="none" stroke="rgb(var(--navy))" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />)}
          {hover != null && (
            <g pointerEvents="none">
              <line x1={x(hover)} x2={x(hover)} y1={padT} y2={padT + ih} stroke="rgb(var(--navy))" strokeOpacity={0.28} />
              {hv != null && <circle cx={x(hover)} cy={y(hv)} r={5} fill="rgb(var(--navy))" stroke="rgb(var(--ink-900))" strokeWidth={2.5} />}
            </g>
          )}
        </svg>
      )}
      {hover != null && (
        <div className="pointer-events-none absolute top-1 z-10 rounded-xl border border-line bg-ink-900 px-3.5 py-2.5 shadow-elev-3" style={{ left: tipLeft, width: tipW }} role="status">
          <p className="text-[11.5px] font-medium text-fg-subtle">{tipFmt(labels[hover]!)}</p>
          <p className="mt-1 flex items-baseline justify-between gap-3"><span className="text-[12.5px] text-fg-muted">{seriesLabel}</span><span className="v2-num text-[20px] leading-none text-fg">{hv == null ? '—' : valueFormat(hv)}<span className="ml-1 font-sans text-[11px] font-semibold text-fg-subtle">{unitLabel}</span></span></p>
        </div>
      )}
      <div className="sr-only">
        <table>
          <caption>{ariaLabel ?? seriesLabel}</caption>
          <thead><tr><th scope="col">Bucket</th><th scope="col">{seriesLabel}</th></tr></thead>
          <tbody>{labels.map((l, i) => <tr key={l + i}><th scope="row">{tipFmt(l)}</th><td>{nums[i] == null ? 'no data' : `${valueFormat(nums[i]!)}${unit}`}</td></tr>)}</tbody>
        </table>
      </div>
    </div>
  );
}

/** Drop-in for the kit's ChartCard (same props) in the v2 card language. */
export function AdminChartCard({ title, subtitle, controls, value, valueHint, legend, children, className, footer }: {
  title: ReactNode; subtitle?: ReactNode; controls?: ReactNode; value?: ReactNode; valueHint?: ReactNode; legend?: ReactNode;
  children: ReactNode; className?: string; footer?: ReactNode; icon?: ReactNode; iconTone?: string;
}) {
  return (
    <AdminPanel title={title} subtitle={subtitle} className={className} footer={footer}>
      {controls && <div className="-mt-1 mb-4 flex min-w-0 flex-wrap items-center gap-2">{controls}</div>}
      {(value != null || valueHint) && (
        <div className="mb-3 flex flex-wrap items-baseline gap-x-3 gap-y-1">
          {value != null && <span className="v2-num text-[clamp(26px,0.8vw+18px,34px)] leading-none text-fg">{value}</span>}
          {valueHint && <span className="text-[13px] text-fg-subtle">{valueHint}</span>}
        </div>
      )}
      {legend && <div className="mb-2">{legend}</div>}
      {children}
    </AdminPanel>
  );
}

/** Drop-in for the kit's TrendChart when it plots one series: renders LuxChart (navy line, champagne wash). */
export function AdminTrendChart({ labels, series, height = 240, labelFormat, valueFormat, empty, ariaLabel, className }: {
  labels: string[]; series: { key: string; label: string; values: (number | null)[]; tone?: string; color?: string }[]; height?: number; kind?: 'line' | 'area';
  labelFormat?: (l: string) => string; valueFormat?: (n: number) => string; empty?: ReactNode; ariaLabel?: string; className?: string; yMin?: number;
}) {
  const s = series[0];
  if (!s) return null;
  const label = s.label.charAt(0).toUpperCase() + s.label.slice(1);
  return <LuxChart labels={labels} values={s.values} seriesLabel={label} height={height} labelFormat={labelFormat} tipLabelFormat={bucketLong} valueFormat={valueFormat} empty={empty} ariaLabel={ariaLabel ?? label} className={className} />;
}

/** Full bucket label for tooltips: '2026-12-01T14:00' → 'Tue 1 Dec, 14:00'; '2026-12-01' → 'Tue 1 Dec'. */
export function bucketLong(l: string) {
  const d = new Date(l.includes('T') ? `${l}:00` : `${l}T00:00:00`);
  if (Number.isNaN(d.getTime())) return l;
  const day = d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
  return l.includes('T') ? `${day}, ${l.slice(11, 16)}` : day;
}
