'use client';
/**
 * Chart palette + the tiny SVG sparkline, kept apart from the Recharts wrappers in ./charts so that pages which only
 * need a sparkline (everything that imports ./primitives) do not download Recharts. ./charts re-exports both.
 */
import { useId } from 'react';
import { motion, useReducedMotion } from 'framer-motion';

/** v2 navy + champagne chart palette (light surfaces). Green / red only for status. */
export const C = {
  gold: 'rgb(201 167 105)',
  goldSoft: 'rgb(232 210 166)',
  electric: 'rgb(44 66 120)',
  violet: 'rgb(92 112 160)',
  success: 'rgb(22 116 80)',
  danger: 'rgb(184 44 44)',
  warning: 'rgb(156 90 6)',
  grid: 'rgb(229 224 212)',
  axis: 'rgb(98 106 124)',
  surface: 'rgb(255 255 255)',
};

/** Tiny inline sparkline (no axes, no tooltip — decorative trend beside a labelled number). Draws in on mount. */
export function Sparkline({ values, color = C.success, width = 72, height = 24 }: { values: number[]; color?: string; width?: number; height?: number }) {
  const gid = useId().replace(/:/g, '');
  const reduce = useReducedMotion();
  if (values.length < 2) return null;
  const min = Math.min(...values); const max = Math.max(...values); const span = max - min || 1;
  const pts = values.map((v, i) => [(i / (values.length - 1)) * (width - 2) + 1, height - 2 - ((v - min) / span) * (height - 4)] as const);
  const d = pts.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)},${y.toFixed(1)}`).join(' ');
  const area = `${d} L${pts[pts.length - 1]![0].toFixed(1)},${height} L${pts[0]![0].toFixed(1)},${height} Z`;
  const last = pts[pts.length - 1]!;
  return (
    <svg width={width} height={height} aria-hidden className="shrink-0 overflow-visible">
      <defs><linearGradient id={`sp${gid}`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={color} stopOpacity={0.3} /><stop offset="1" stopColor={color} stopOpacity={0} /></linearGradient></defs>
      <motion.path d={area} fill={`url(#sp${gid})`} initial={reduce ? false : { opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.8, delay: 0.6 }} />
      <motion.path d={d} fill="none" stroke={color} strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" initial={reduce ? false : { pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 1.1, ease: [0.2, 0.7, 0.2, 1] }} />
      <motion.circle cx={last[0]} cy={last[1]} r={2.25} fill={color} initial={reduce ? false : { scale: 0 }} animate={{ scale: 1 }} transition={{ delay: 1.05 }} style={{ filter: `drop-shadow(0 0 3px ${color})` }} />
    </svg>
  );
}
