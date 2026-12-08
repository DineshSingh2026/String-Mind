'use client';
/**
 * DualTimeline: earnings (running total, area) stacked over sessions started (bars) on ONE shared time axis — same
 * x-domain, same bucket centres, same tick positions, one synced hover crosshair across both plots with a single
 * tooltip. Real buckets only (the caller builds them from the ledger and /training/sessions).
 */
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { cn, fmtInt, type BucketUnit } from '@/components/ui';

export interface TimelineBucket { t: number; earn: number; earnCum: number; sess: number }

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
function niceMax(v: number) {
  if (v <= 0) return 1;
  const mag = 10 ** Math.floor(Math.log10(v));
  return ([1, 1.2, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10].map((m) => m * mag).find((s) => s >= v) ?? v);
}
const dayFmt = (t: number) => new Date(t).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
const timeFmt = (t: number) => new Date(t).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });

export function DualTimeline({ buckets, unit, topHeight = 200, barHeight = 76, className, earnLabel = 'USDC earned' }: {
  buckets: TimelineBucket[]; unit: BucketUnit; topHeight?: number; barHeight?: number; className?: string; earnLabel?: string;
}) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const reduce = useReducedMotion();
  const gid = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const [hover, setHover] = useState<number | null>(null);
  const n = buckets.length;
  const padL = 44, padR = 10, gap = 44, axisH = 22;
  const iw = Math.max(0, width - padL - padR);
  const H = topHeight + gap + barHeight + axisH;
  const geo = useMemo(() => {
    const eMax = niceMax(Math.max(...buckets.map((b) => b.earnCum), 0));
    const sMax = Math.max(1, ...buckets.map((b) => b.sess));
    const bw = n ? iw / n : 0;
    const x = (i: number) => padL + (i + 0.5) * bw;
    const yE = (v: number) => 8 + (topHeight - 8) * (1 - v / eMax);
    const barTop = topHeight + gap;
    const hS = (v: number) => (v / sMax) * (barHeight - 4);
    const line = buckets.map((b, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${yE(b.earnCum).toFixed(1)}`).join(' ');
    const area = n ? `${line} L${x(n - 1).toFixed(1)} ${topHeight} L${x(0).toFixed(1)} ${topHeight} Z` : '';
    // shared ticks: ≤ 6 evenly spaced bucket indices, always including the last
    const k = Math.max(2, Math.min(6, n, Math.floor(iw / 92)));
    const ticks = k <= 1 ? [Math.max(0, n - 1)] : Array.from({ length: k }, (_, j) => Math.round(((n - 1) * j) / (k - 1)));
    return { eMax, sMax, bw, x, yE, barTop, hS, line, area, ticks: [...new Set(ticks)] };
  }, [buckets, iw, n, topHeight, barHeight]); // eslint-disable-line react-hooks/exhaustive-deps

  const tickLabel = (i: number, j: number) => {
    const t = buckets[i]!.t;
    if (unit !== 'hour') return dayFmt(t);
    const prev = j > 0 ? buckets[geo.ticks[j - 1]!]?.t : null;
    const newDay = prev == null || new Date(prev).getDate() !== new Date(t).getDate();
    return newDay ? `${dayFmt(t)} ${timeFmt(t)}` : timeFmt(t);
  };
  const onMove = (e: React.PointerEvent<SVGRectElement>) => {
    const r = (e.currentTarget as SVGRectElement).getBoundingClientRect();
    const i = Math.floor(((e.clientX - r.left) / r.width) * n);
    setHover(i >= 0 && i < n ? i : null);
  };
  const h = hover != null ? buckets[hover] : null;
  const eTicks = [0, geo.eMax / 2, geo.eMax];

  return (
    <div ref={ref} className={cn('relative w-full min-w-0 select-none', className)} style={{ height: H }}>
      {width > 0 && n > 0 && (
        <svg width={width} height={H} className="block overflow-visible" role="img" aria-label={`Running total of ${earnLabel} and sessions started per ${unit}, ${n} buckets`}>
          <defs>
            <linearGradient id={`ea${gid}`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="rgb(var(--gold))" stopOpacity="0.32" /><stop offset="1" stopColor="rgb(var(--gold))" stopOpacity="0" /></linearGradient>
          </defs>
          {/* y grid (earnings) */}
          {eTicks.map((v) => (
            <g key={v}>
              <line x1={padL} x2={width - padR} y1={geo.yE(v)} y2={geo.yE(v)} stroke="rgb(255 255 255 / 0.06)" strokeDasharray={v === 0 ? undefined : '2 4'} />
              <text x={padL - 8} y={geo.yE(v)} dy="0.32em" textAnchor="end" className="fill-fg-subtle font-mono text-[10.5px]">{fmtInt(v)}</text>
            </g>
          ))}
          {/* shared vertical tick lines through BOTH plots */}
          {geo.ticks.map((i) => <line key={`v${i}`} x1={geo.x(i)} x2={geo.x(i)} y1={8} y2={geo.barTop + barHeight} stroke="rgb(255 255 255 / 0.04)" />)}
          {/* earnings */}
          <motion.path d={geo.area} fill={`url(#ea${gid})`} initial={reduce ? false : { opacity: 0 }} whileInView={{ opacity: 1 }} viewport={{ once: true }} transition={{ duration: 0.8, delay: 0.25 }} />
          <motion.path d={geo.line} fill="none" stroke="rgb(var(--gold))" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round"
            initial={reduce ? false : { pathLength: 0 }} whileInView={{ pathLength: 1 }} viewport={{ once: true }} transition={{ duration: 1, ease: [0.22, 1, 0.36, 1] }} />
          {/* sessions */}
          <text x={padL} y={geo.barTop - 12} className="fill-fg-subtle text-[10.5px] font-semibold uppercase tracking-[0.14em]">Sessions started</text>
          <text x={padL - 8} y={geo.barTop + 4} dy="0.32em" textAnchor="end" className="fill-fg-subtle font-mono text-[10.5px]">{geo.sMax}</text>
          <line x1={padL} x2={width - padR} y1={geo.barTop + barHeight} y2={geo.barTop + barHeight} stroke="rgb(255 255 255 / 0.08)" />
          {buckets.map((b, i) => {
            const bh = geo.hS(b.sess);
            const bw = Math.max(2, Math.min(18, geo.bw * 0.62));
            return b.sess > 0 ? (
              <motion.rect key={i} x={geo.x(i) - bw / 2} y={geo.barTop + barHeight - bh} width={bw} height={bh} rx={Math.min(3, bw / 2)}
                fill="rgb(var(--electric))" fillOpacity={hover == null || hover === i ? 0.9 : 0.35}
                style={{ transformBox: 'fill-box', transformOrigin: 'bottom' }} initial={reduce ? false : { scaleY: 0 }} whileInView={{ scaleY: 1 }} viewport={{ once: true }}
                transition={{ duration: 0.5, delay: 0.2 + i * 0.012, ease: [0.22, 1, 0.36, 1] }} />
            ) : null;
          })}
          {/* shared x axis */}
          {geo.ticks.map((i, j) => (
            <text key={`t${i}`} x={geo.x(i)} y={H - 6} textAnchor={j === 0 && geo.ticks.length > 1 ? 'start' : j === geo.ticks.length - 1 && geo.ticks.length > 1 ? 'end' : 'middle'}
              className="fill-fg-subtle font-mono text-[10.5px]">{tickLabel(i, j)}</text>
          ))}
          {/* crosshair */}
          {h && hover != null && (
            <g pointerEvents="none">
              <line x1={geo.x(hover)} x2={geo.x(hover)} y1={8} y2={geo.barTop + barHeight} stroke="rgb(var(--fg))" strokeOpacity={0.35} />
              <circle cx={geo.x(hover)} cy={geo.yE(h.earnCum)} r={4.5} fill="rgb(var(--gold))" stroke="rgb(var(--ink-950))" strokeWidth={2} />
            </g>
          )}
          <rect x={padL} y={0} width={iw} height={geo.barTop + barHeight} fill="transparent" onPointerMove={onMove} onPointerLeave={() => setHover(null)} />
        </svg>
      )}
      {h && hover != null && (
        <div className="s4 pointer-events-none absolute top-2 z-10 w-max min-w-[168px] px-3 py-2.5 text-[12px]"
          style={{ left: Math.min(Math.max(geo.x(hover) + 12, 0), Math.max(0, width - 190)) }}>
          <p className="font-mono text-[11px] text-fg-subtle">{unit === 'hour' ? `${dayFmt(h.t)} · ${timeFmt(h.t)}` : dayFmt(h.t)}</p>
          <p className="mt-1.5 flex items-baseline justify-between gap-4"><span className="text-fg-muted">Earned to date</span><span className="num text-fg">{fmtInt(h.earnCum)}</span></p>
          <p className="flex items-baseline justify-between gap-4"><span className="text-fg-muted">This {unit}</span><span className={cn('num', h.earn > 0 ? 'text-gold-soft' : 'text-fg-subtle')}>{h.earn > 0 ? `+${fmtInt(h.earn)}` : '0'}</span></p>
          <p className="flex items-baseline justify-between gap-4"><span className="text-fg-muted">Sessions</span><span className="num text-electric-soft">{h.sess}</span></p>
        </div>
      )}
    </div>
  );
}
