'use client';
/**
 * The Neuralease honeycomb: a hexagon of hexagons laid out as a colour wheel (the hue of each cell follows its angle).
 * Each cell is one real benchmark domain from @aix/shared; a cell glows brighter when /public/network reports at
 * least one verified public agent in that domain. Decorative motion only runs without prefers-reduced-motion.
 */
import { useMemo } from 'react';
import { DOMAINS } from '@aix/shared';
import { hexPoints } from '@/components/brand/hex';
import type { NetworkData } from '@/components/fx';
import { cx } from '../primitives';

const SPECTRUM: [number, number, number][] = [
  [255, 181, 71], [255, 107, 107], [255, 79, 163], [155, 107, 255], [76, 141, 255], [46, 211, 230], [75, 227, 155],
];

/** Colour on the closed spectrum loop at t ∈ [0,1). */
function spectrumAt(t: number) {
  const n = SPECTRUM.length;
  const x = ((t % 1) + 1) % 1 * n;
  const i = Math.floor(x); const f = x - i;
  const a = SPECTRUM[i % n], b = SPECTRUM[(i + 1) % n];
  return `rgb(${Math.round(a[0] + (b[0] - a[0]) * f)} ${Math.round(a[1] + (b[1] - a[1]) * f)} ${Math.round(a[2] + (b[2] - a[2]) * f)})`;
}

/** Axial hex coordinates for rings 0..R, centre first, ring by ring. */
function rings(R: number) {
  const out: { q: number; r: number; ring: number }[] = [{ q: 0, r: 0, ring: 0 }];
  const dirs = [[1, 0], [1, -1], [0, -1], [-1, 0], [-1, 1], [0, 1]];
  for (let k = 1; k <= R; k++) {
    let q = -k, r = k; // start at direction 4 * k
    for (let side = 0; side < 6; side++) {
      for (let s = 0; s < k; s++) {
        out.push({ q, r, ring: k });
        q += dirs[side][0]; r += dirs[side][1];
      }
    }
  }
  return out;
}

export function HexSpectrum({ net, className, rings: R = 3 }: { net: NetworkData | null; className?: string; rings?: number }) {
  const cells = useMemo(() => {
    const size = 10; // circumradius in viewBox units
    const lit = new Map((net?.constellation ?? []).map((c) => [c.slug, c.verifiedAgents]));
    return rings(R).map((c, i) => {
      const x = size * Math.sqrt(3) * (c.q + c.r / 2);
      const y = size * 1.5 * c.r;
      const angle = Math.atan2(y, x);
      const t = (angle + Math.PI) / (2 * Math.PI);
      const domain = i === 0 ? null : DOMAINS[i - 1] ?? null;
      const verified = domain ? (lit.get(domain.slug) ?? 0) : 0;
      return { i, x, y, ring: c.ring, color: spectrumAt(t), domain, verified };
    });
  }, [net, R]);
  const span = 10 * Math.sqrt(3) * (R + 0.5) + 4;
  const anyLit = cells.some((c) => c.verified > 0);

  return (
    <svg viewBox={`${-span} ${-span} ${span * 2} ${span * 2}`} className={cx('h-full w-full overflow-visible', className)} aria-hidden>
      <defs>
        <radialGradient id="hue-core" cx="50%" cy="50%" r="50%">
          <stop offset="0" stopColor="#fff" stopOpacity=".95" />
          <stop offset="1" stopColor="#fff" stopOpacity="0" />
        </radialGradient>
        <filter id="hue-soft" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="6" /></filter>
      </defs>
      {/* blurred under-glow */}
      <g filter="url(#hue-soft)" opacity=".55">
        {cells.filter((c) => c.ring <= R - 1).map((c) => <polygon key={`g${c.i}`} points={hexPoints(c.x, c.y, 9)} fill={c.color} opacity={0.35} />)}
      </g>
      {cells.map((c) => {
        const base = c.ring === 0 ? 1 : anyLit ? (c.verified > 0 ? 0.92 : 0.2) : 0.62 - c.ring * 0.11;
        return (
          <polygon
            key={c.i}
            points={hexPoints(c.x, c.y, 8.9)}
            fill={c.ring === 0 ? 'rgb(var(--ink-950))' : c.color}
            fillOpacity={c.ring === 0 ? 1 : base}
            stroke={c.ring === 0 ? 'url(#hue-core)' : c.color}
            strokeOpacity={c.ring === 0 ? 0.9 : 0.55}
            strokeWidth={c.ring === 0 ? 0.8 : 0.4}
            className={c.ring === 0 ? undefined : 'hue-hex-cell'}
            style={c.ring === 0 ? undefined : ({ ['--d' as string]: `${(c.ring * 0.45 + (c.i % 6) * 0.12).toFixed(2)}s`, ['--o' as string]: base } as React.CSSProperties)}
          />
        );
      })}
      {/* centre: the Neuralease core */}
      <polygon points={hexPoints(0, 0, 4.2)} fill="url(#hue-core)" />
      <polygon points={hexPoints(0, 0, 1.8)} fill="#fff" />
    </svg>
  );
}
