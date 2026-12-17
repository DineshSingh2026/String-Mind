'use client';
/**
 * Admin "Ivory & Navy" primitives (v2 premium layer). Admin-only; the shared kit stays untouched.
 *   AdminPanel, v2 card with a serif title, optional subtitle / actions / footer (drop-in for the kit's Panel)
 *   LuxChart, single-series area chart in navy with a champagne wash: crosshair + tooltip, arrow-key
 *                inspection, and a visually hidden table of every value (no colour-only meaning)
 *   Delta, signed change pill: arrow + sign + number (never colour alone)
 *   QuietNote, calm inline empty / info line
 * Every number comes from props (API data). Nothing here invents a value.
 */
import Link from 'next/link';
import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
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
    <As id={id} className={cn('v2-card adm-panel flex min-w-0 flex-col rounded-xl', className)}>
      {head && (
        <div className="flex min-h-[48px] flex-wrap items-center justify-between gap-x-3 gap-y-2 border-b border-line px-5 py-2">
          <div className="min-w-0 flex-[1_1_8rem]">
            {eyebrow && <p className="mb-1 text-[11px] font-semibold uppercase tracking-[0.18em] text-gold-soft">{eyebrow}</p>}
            {title && <h2 className="v2-title">{title}</h2>}
            {subtitle && <p className="mt-0.5 text-[13px] leading-snug text-fg-subtle">{subtitle}</p>}
          </div>
          {actions && <div className="flex min-w-0 max-w-full shrink-0 flex-wrap items-center gap-2">{actions}</div>}
        </div>
      )}
      <div className={cn('min-w-0 flex-1', padded && 'p-5', bodyClassName)}>{children}</div>
      {footer && <div className="border-t border-line px-5 py-3 sm:px-6">{footer}</div>}
    </As>
  );
}

/** Quiet text link with an arrow, for panel headers ("Audit log →"). 44px tall touch target. */
export function PanelAction({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link href={href} className="group/pa -mr-2 inline-flex min-h-[32px] items-center gap-1 rounded-lg px-2 text-[13px] font-medium text-fg-muted transition-colors hover:text-fg">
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
  /** appended to values in the tooltip and table, e.g. "USDC" */
  unitLabel?: string; empty?: ReactNode; ariaLabel?: string; className?: string;
}) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const n = labels.length;
  const nums = values.map((v) => (typeof v === 'number' && Number.isFinite(v) ? v : null));
  const max = Math.max(0, ...nums.map((v) => v ?? 0));
  const ticks = useMemo(() => niceTicks(max), [max]);
  const hi = ticks[ticks.length - 1] || 1;
  const allZero = !nums.some((v) => (v ?? 0) !== 0);
  const tipFmt = tipLabelFormat ?? labelFormat;

  if (n === 0 || allZero) {
    return <div ref={ref} className={cn('flex items-center justify-center rounded-lg bg-ink-850 px-5 text-center text-[13.5px] text-fg-subtle', className)} style={{ height: height }}>{empty ?? 'Nothing recorded in this window yet.'}</div>;
  }
  const padL = 40, padR = 14, padT = 14, padB = 30;
  const iw = Math.max(0, width - padL - padR), ih = height - padT - padB;
  // every series here is a total per hour or day, so each bucket is its own bar
  const slot = iw / n, bw = Math.max(2, Math.min(40, slot * 0.56));
  const x = (i: number) => padL + slot * (i + 0.5);
  const y = (v: number) => padT + ih - (v / hi) * ih;
  const xEvery = Math.max(1, Math.ceil(n / Math.max(2, Math.floor(iw / 84))));
  const onMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const i = Math.floor((e.clientX - r.left - padL) / slot);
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
          {ticks.map((t) => (
            <g key={t}>
              <line x1={padL} x2={width - padR} y1={y(t)} y2={y(t)} stroke="rgb(var(--line-strong))" strokeOpacity={t === 0 ? 0.9 : 0.4} strokeDasharray={undefined} />
              <text x={padL - 10} y={y(t)} dy="0.32em" textAnchor="end" className="fill-fg-subtle text-[11px] tabular-nums">{valueFormat(t)}</text>
            </g>
          ))}
          {labels.map((l, i) => ((i % xEvery === 0 && n - 1 - i >= xEvery * 0.6) || i === n - 1) && (
            <text key={i} x={x(i)} y={height - 9} textAnchor="middle" className="fill-fg-subtle text-[11px]">{labelFormat(l)}</text>
          ))}
          {hover != null && <rect x={padL + slot * hover} y={padT} width={slot} height={ih} rx={6} fill="rgb(var(--navy))" fillOpacity={0.06} pointerEvents="none" />}
          {nums.map((v, i) => v != null && v > 0 && (() => {
            const t = y(v), h = y(0) - t, q = Math.min(5, bw / 2, h);
            return <path key={i} d={`M${x(i) - bw / 2} ${y(0)}V${t + q}q0 ${-q} ${q} ${-q}h${bw - 2 * q}q${q} 0 ${q} ${q}V${y(0)}Z`} fill={hover === i ? '#5B32CC' : '#7A4DF0'} />;
          })())}
        </svg>
      )}
      {hover != null && (
        <div className="pointer-events-none absolute top-1 z-10 rounded-xl border border-line bg-ink-900 px-3.5 py-2.5 shadow-elev-3" style={{ left: tipLeft, width: tipW }} role="status">
          <p className="text-[11.5px] font-medium text-fg-subtle">{tipFmt(labels[hover]!)}</p>
          <p className="mt-1 flex items-baseline justify-between gap-3"><span className="text-[12.5px] text-fg-muted">{seriesLabel}</span><span className="v2-num text-[20px] leading-none text-fg">{hv == null ? '-' : valueFormat(hv)}<span className="ml-1 font-sans text-[11px] font-semibold text-fg-subtle">{unitLabel}</span></span></p>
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
