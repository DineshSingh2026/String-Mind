'use client';
/**
 * HoneyComb: a generative honeycomb banner drawn from real scores (an agent's Neuralease domain scores).
 * A field of small hex cells (cell = circumradius px, ~16px tall at the default) sized to its container. Scores are
 * placed strongest-first around a focus point, so the agent's best domains form a glowing nucleus and weak ones
 * sink into the ink; cells beyond the agent's domain count stay as faint outlines. Colour = the Neuralease score ramp.
 * Layers: soft spectrum wash · cells · blurred glow of the strongest cells · grain · vignette (+ optional light sweep).
 * Pure SVG + CSS (transform/opacity entrance, static under prefers-reduced-motion). No data → outline field only.
 */
import { useEffect, useId, useMemo, useRef, useState, type CSSProperties } from 'react';
import { clsx as cn } from 'clsx';
import { hexPoints } from '@/components/brand/hex';
import { liftScore as lift, rampColor } from './ramp';

export interface CombScore { score: number; ok?: boolean; key?: string }

function useSize<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [s, setS] = useState<{ w: number; h: number }>({ w: 0, h: 0 });
  useEffect(() => {
    const el = ref.current; if (!el) return;
    const set = () => setS({ w: el.clientWidth, h: el.clientHeight });
    set();
    const ro = new ResizeObserver(set);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, s] as const;
}

export function HoneyComb({ scores, gate = 20, cell = 8, focus = [0.5, 0.5], sweep, loading, fade = 'bottom', className, style, wash = true, label }: {
  scores: CombScore[]; gate?: number; cell?: number;
  /** nucleus position as a fraction of width/height */
  focus?: [number, number];
  /** slow diagonal light sweep (signature surfaces only) */
  sweep?: boolean; loading?: boolean;
  /** vignette direction: fade the comb into the card body */
  fade?: 'bottom' | 'left' | 'none';
  className?: string; style?: CSSProperties; wash?: boolean; label?: string;
}) {
  const id = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const [ref, { w, h }] = useSize<HTMLDivElement>();
  const g = useMemo(() => {
    if (!w || !h) return null;
    const R = cell, cw = Math.sqrt(3) * R, rh = 1.5 * R;
    const cols = Math.ceil(w / cw) + 2, rows = Math.ceil(h / rh) + 2;
    const fx = w * focus[0], fy = h * focus[1];
    const pts: { x: number; y: number; d: number }[] = [];
    for (let r = -1; r < rows; r++) for (let c = -1; c < cols; c++) {
      const x = c * cw + (r & 1 ? cw / 2 : 0), y = r * rh;
      pts.push({ x, y, d: Math.hypot((x - fx) * 0.85, (y - fy) * 1.25) });
    }
    pts.sort((a, b) => a.d - b.d);
    const sorted = [...scores].filter((s) => Number.isFinite(s.score)).sort((a, b) => b.score - a.score);
    const maxD = pts[pts.length - 1]?.d || 1;
    const top = sorted[0]?.score ?? 0;
    const cells = pts.map((p, i) => ({ ...p, s: sorted[i] ?? null, i, far: p.d / maxD }));
    return { cells, R, top, n: sorted.length };
  }, [w, h, cell, focus[0], focus[1], scores]); // eslint-disable-line react-hooks/exhaustive-deps

  const mask = fade === 'bottom' ? 'linear-gradient(180deg, #000 45%, transparent 100%)' : fade === 'left' ? 'linear-gradient(90deg, transparent 0%, #000 38%)' : undefined;
  return (
    <div ref={ref} aria-hidden={!label} role={label ? 'img' : undefined} aria-label={label}
      className={cn('comb isolate overflow-hidden', !/(^|\s)(absolute|fixed)(\s|$)/.test(className ?? '') && 'relative', loading && 'comb--loading', className)} style={style}>
      {wash && <div aria-hidden className="comb-wash absolute inset-0" style={{ ['--fx' as string]: `${focus[0] * 100}%`, ['--fy' as string]: `${focus[1] * 100}%` }} />}
      {g && (
        <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} className="absolute inset-0 block" style={mask ? { maskImage: mask, WebkitMaskImage: mask } : undefined}>
          <defs>
            <filter id={`cg${id}`} x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation={g.R * 0.9} /></filter>
            <filter id={`gr${id}`}><feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" stitchTiles="stitch" /><feColorMatrix values="0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  0 0 0 0.55 0" /></filter>
            <radialGradient id={`vg${id}`} cx={`${focus[0] * 100}%`} cy={`${focus[1] * 100}%`} r="75%">
              <stop offset="0.35" stopColor="#07080d" stopOpacity="0" /><stop offset="1" stopColor="#07080d" stopOpacity="0.85" />
            </radialGradient>
          </defs>
          {/* glow of the strongest cells */}
          {!loading && g.n > 0 && (
            <g filter={`url(#cg${id})`} opacity={0.8}>
              {g.cells.filter((c) => c.s && c.s.score >= g.top * 0.6).map((c) => <polygon key={`g${c.i}`} points={hexPoints(c.x, c.y, g.R)} fill={rampColor(lift(c.s!.score, gate))} />)}
            </g>
          )}
          {g.cells.map((c) => {
            const s = loading ? null : c.s;
            const delay = Math.min(1.1, c.d / 260);
            if (!s) return <polygon key={c.i} className="comb-cell" points={hexPoints(c.x, c.y, g.R - 1.1)} fill="rgb(255 255 255 / 0.022)" stroke="rgb(255 255 255)" strokeOpacity={0.11 * (1 - c.far * 0.7)} strokeWidth={0.6} style={{ ['--d' as string]: `${delay}s` }} />;
            const ok = s.ok || s.score >= gate;
            const k = g.top > 0 ? s.score / g.top : 0;
            const col = rampColor(lift(s.score, gate));
            return (
              <polygon key={c.i} className="comb-cell" points={hexPoints(c.x, c.y, g.R - 1.1)} fill={col} fillOpacity={0.42 + 0.58 * Math.pow(k, 1.1)}
                stroke={ok ? 'rgb(var(--mint))' : col} strokeOpacity={ok ? 0.95 : 0.35} strokeWidth={ok ? 1.1 : 0.6} style={{ ['--d' as string]: `${delay}s` }} />
            );
          })}
          <rect width={w} height={h} fill={`url(#vg${id})`} />
          <rect width={w} height={h} filter={`url(#gr${id})`} opacity={0.07} style={{ mixBlendMode: 'overlay' }} />
        </svg>
      )}
      {sweep && !loading && <span aria-hidden className="comb-sweep" />}
      {loading && <span aria-hidden className="ax-shimmer absolute inset-0 opacity-60" />}
    </div>
  );
}
