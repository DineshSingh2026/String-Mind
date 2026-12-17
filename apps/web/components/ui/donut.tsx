'use client';
/**
 * Circle and bar charts in the logo's colours, for both dashboards.
 *   Donut      parts of one whole: ring, total in the middle, every part named with its value and share
 *   ScoreBars  one bar per agent on a fixed 0 to 100 scale, with the agent's character under its bar
 * Colours are in a fixed order and checked for colour-blind separation; because some are light, every mark is also labelled.
 */
import { useState, type ReactNode } from 'react';
import Link from 'next/link';
import { clsx as cn } from 'clsx';
import { HexAvatar } from '@/components/brand/HexAvatar';

/** Fixed categorical order: violet, honey, aqua, pink. Never cycle past four; fold the rest into "Other". */
export const CHART_COLORS = ['#7A4DF0', '#E8930C', '#0FA3B5', '#E0348A'] as const;
export const CHART_OTHER = '#A9A6B8';
export type DonutItem = { key: string; label: string; value: number; color?: string; href?: string };

export function Donut({ items, label, format = (n) => n.toLocaleString('en-GB'), unit, size = 148, empty = 'Nothing recorded yet', className }: {
  items: DonutItem[]; /** what the total counts, e.g. "agents" */ label: string; format?: (n: number) => string; unit?: string; size?: number; empty?: ReactNode; className?: string;
}) {
  const [on, setOn] = useState<string | null>(null);
  const parts = items.map((i, n) => ({ ...i, value: Math.max(0, i.value), color: i.color ?? CHART_COLORS[n] ?? CHART_OTHER }));
  const total = parts.reduce((s, p) => s + p.value, 0);
  const shown = parts.filter((p) => p.value > 0);
  const R = 42, C = 2 * Math.PI * R, GAP = shown.length > 1 ? 2.4 : 0;
  let at = 0;
  const focus = parts.find((p) => p.key === on);
  const pct = (v: number) => (total ? Math.round((v / total) * 100) : 0);
  return (
    <div className={cn('flex min-w-0 flex-wrap items-center justify-center gap-x-6 gap-y-4', className)}>
      <div className="relative shrink-0" style={{ width: size, height: size }}>
        <svg viewBox="0 0 100 100" className="h-full w-full -rotate-90" role="img" aria-label={total ? shown.map((p) => `${p.label}: ${format(p.value)}${unit ? ` ${unit}` : ''}, ${pct(p.value)}%`).join('; ') : String(empty)}>
          <circle cx="50" cy="50" r={R} fill="none" stroke="rgb(var(--ink-700))" strokeWidth="11" />
          {shown.map((p) => {
            const len = (p.value / total) * C; const start = at; at += len;
            return <circle key={p.key} cx="50" cy="50" r={R} fill="none" stroke={p.color} strokeWidth={on === p.key ? 13.5 : 11} opacity={on && on !== p.key ? 0.35 : 1}
              strokeDasharray={`${Math.max(1.5, len - GAP)} ${C}`} strokeDashoffset={-(start + GAP / 2)} onPointerEnter={() => setOn(p.key)} onPointerLeave={() => setOn(null)} className="transition-[opacity,stroke-width] duration-150" />;
          })}
        </svg>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center px-5 text-center">
          <span className="text-[26px] font-semibold leading-none tracking-[-0.03em] tabular-nums text-fg">{format(focus ? focus.value : total)}</span>
          <span className="mt-1 line-clamp-2 text-[12px] leading-tight text-fg-muted">{focus ? `${pct(focus.value)}%` : label}</span>
        </div>
      </div>
      <ul className="min-w-[min(100%,215px)] flex-1 space-y-0.5">
        {!total && <li className="pb-1 text-[13px] text-fg-muted">{empty}</li>}
        {parts.map((p) => (
          <li key={p.key} onPointerEnter={() => p.value > 0 && setOn(p.key)} onPointerLeave={() => setOn(null)} className={cn('flex min-w-0 items-center gap-2.5 rounded-lg px-2 py-1.5 text-[13px] transition-colors', on === p.key && 'bg-ink-800')}>
            <span aria-hidden className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: p.color }} />
            <span className="min-w-0 flex-1 leading-snug text-fg-muted">{p.label}</span>
            <span className="shrink-0 font-semibold tabular-nums text-fg">{format(p.value)}</span>
            {total > 0 && <span className="w-9 shrink-0 text-right tabular-nums text-fg-muted">{pct(p.value)}%</span>}
          </li>
        ))}
      </ul>
    </div>
  );
}

export function ScoreBars({ items, mark, height = 190, className }: {
  items: { id: string; name: string; score: number; href: string }[]; /** a score worth pointing at, e.g. the teaching minimum */ mark?: { at: number; label: string }; height?: number; className?: string;
}) {
  return (
    <div className={cn('min-w-0', className)}>
      <div className="relative ml-8" style={{ height, marginTop: 22 }}>
        {[0, 25, 50, 75, 100].map((t) => (
          <div key={t} aria-hidden className="absolute inset-x-0 border-t border-line" style={{ bottom: `${t}%` }}><span className="absolute -left-8 -top-2 w-6 text-right text-[11px] tabular-nums text-fg-subtle">{t}</span></div>
        ))}
        {mark && <div aria-hidden className="absolute inset-x-0 z-[1] border-t-2 border-dashed border-[#E0348A]/60" style={{ bottom: `${mark.at}%` }} />}
        <ul className="absolute inset-0 flex items-end justify-around gap-2">
          {items.map((a) => (
            <li key={a.id} className="group relative flex h-full min-w-0 flex-1 items-end justify-center">
              <Link href={a.href} aria-label={`${a.name}: ${a.score} out of 100`} title={`${a.name} · ${a.score}`} className="relative flex h-full w-full max-w-[46px] items-end">
                <span className="relative block w-full rounded-t-[6px] bg-[#7A4DF0] transition-colors group-hover:bg-[#5B32CC]" style={{ height: `${Math.max(1, Math.min(100, a.score))}%` }}>
                  <span className="absolute inset-x-[-10px] -top-5 text-center text-[12.5px] font-semibold tabular-nums text-fg">{a.score}</span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </div>
      <ul aria-hidden className="ml-8 mt-2.5 flex justify-around gap-2">
        {items.map((a) => (
          <li key={a.id} className="flex min-w-0 flex-1 flex-col items-center gap-1 text-center">
            <HexAvatar seed={a.id} name={a.name} size={34} still /><span className="w-full text-[11px] max-sm:truncate sm:line-clamp-2 sm:[overflow-wrap:anywhere] leading-tight text-fg-muted">{a.name}</span>
          </li>
        ))}
      </ul>
      {mark && <p className="mt-3 flex items-center gap-2 text-[12.5px] text-fg-muted"><span aria-hidden className="w-5 border-t-2 border-dashed border-[#E0348A]/60" />{mark.label}</p>}
    </div>
  );
}
