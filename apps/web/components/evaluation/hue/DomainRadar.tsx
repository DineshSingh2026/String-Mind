'use client';
/** Radar of the agent's strongest domains (0–100). Needs ≥ 3 domains; the caller falls back to bars otherwise. */
import { useId } from 'react';
import { motion, useReducedMotion } from 'framer-motion';

export function DomainRadar({ items, size = 300, className }: { items: { label: string; value: number }[]; size?: number; className?: string }) {
  const reduce = useReducedMotion();
  const gid = useId().replace(/:/g, '');
  const n = items.length;
  if (n < 3) return null;
  const pad = 56;
  const W = size + pad * 2;
  const c = W / 2;
  const R = size / 2;
  const pt = (i: number, v: number) => {
    const a = (Math.PI * 2 * i) / n - Math.PI / 2;
    return [c + Math.cos(a) * R * (v / 100), c + Math.sin(a) * R * (v / 100)] as const;
  };
  const poly = items.map((it, i) => pt(i, Math.max(2, Math.min(100, it.value))).join(',')).join(' ');
  const rings = [20, 40, 60, 80, 100];
  const short = (s: string) => (s.length > 18 ? `${s.slice(0, 17)}…` : s);
  return (
    <svg viewBox={`0 0 ${W} ${W}`} className={className} role="img"
      aria-label={`Domain scores: ${items.map((i) => `${i.label} ${Math.round(i.value)}`).join(', ')}`}>
      <defs>
        <linearGradient id={`rg-${gid}`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="rgb(var(--gold))" stopOpacity="0.55" />
          <stop offset="50%" stopColor="rgb(var(--magenta))" stopOpacity="0.4" />
          <stop offset="100%" stopColor="rgb(var(--cyan))" stopOpacity="0.45" />
        </linearGradient>
      </defs>
      {rings.map((r) => (
        <polygon key={r} points={items.map((_, i) => pt(i, r).join(',')).join(' ')} fill="none"
          stroke={r === 20 || r === 60 ? 'rgb(var(--fg-subtle) / 0.45)' : 'rgb(var(--line) / 0.8)'} strokeDasharray={r === 20 || r === 60 ? '3 3' : undefined} strokeWidth={1} />
      ))}
      {items.map((_, i) => { const [x, y] = pt(i, 100); return <line key={i} x1={c} y1={c} x2={x} y2={y} stroke="rgb(var(--line) / 0.6)" strokeWidth={1} />; })}
      <motion.polygon points={poly} fill={`url(#rg-${gid})`} stroke="rgb(var(--gold))" strokeWidth={1.6} strokeLinejoin="round"
        initial={reduce ? false : { opacity: 0, scale: 0.6 }} animate={{ opacity: 1, scale: 1 }} style={{ transformOrigin: `${c}px ${c}px` }}
        transition={{ duration: reduce ? 0 : 0.7, ease: [0.2, 0.7, 0.2, 1] }} />
      {items.map((it, i) => { const [x, y] = pt(i, Math.max(2, it.value)); return <circle key={i} cx={x} cy={y} r={3} fill="rgb(var(--gold))" />; })}
      {items.map((it, i) => {
        const [x, y] = pt(i, 118);
        const anchor = Math.abs(x - c) < 8 ? 'middle' : x > c ? 'start' : 'end';
        return (
          <g key={it.label}>
            <text x={x} y={y} textAnchor={anchor} dominantBaseline="middle" fontSize={11} fill="rgb(var(--fg-muted))">{short(it.label)}</text>
            <text x={x} y={y + 13} textAnchor={anchor} dominantBaseline="middle" fontSize={11} fontWeight={600} fill="rgb(var(--fg))">{Math.round(it.value)}</text>
          </g>
        );
      })}
    </svg>
  );
}
