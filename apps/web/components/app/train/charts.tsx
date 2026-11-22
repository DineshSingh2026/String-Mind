'use client';
/** Before / after comparison visuals for measured training (real judged scores only). */
import { ArrowRight } from 'lucide-react';
import { DeltaChip, ChartLegend, SERIES, cn } from '@/components/ui';
import { fmtScore, fmtSigned } from './ui';

/** Two horizontal 0–100 bars (before, after) with the measured delta. Null scores render as "not measured". */
export function BeforeAfter({ before, after, delta, beforeLabel = 'Before', afterLabel = 'After', className, size = 'md' }: {
  before: number | null | undefined; after: number | null | undefined; delta?: number | null;
  beforeLabel?: string; afterLabel?: string; className?: string; size?: 'sm' | 'md';
}) {
  const d = delta ?? (before != null && after != null ? after - before : null);
  const rows = [
    { label: beforeLabel, v: before ?? null, color: SERIES[0] },
    { label: afterLabel, v: after ?? null, color: SERIES[1] },
  ];
  return (
    <div className={cn('space-y-3', className)}>
      <div className="flex items-end justify-between gap-3">
        <div className="flex items-baseline gap-2">
          <span className={cn('t-num font-semibold text-fg-muted', size === 'md' ? 'text-2xl' : 'text-lg')}>{fmtScore(before)}</span>
          <ArrowRight className="h-4 w-4 self-center text-fg-subtle" aria-hidden />
          <span className={cn('t-num font-semibold', size === 'md' ? 'text-3xl' : 'text-xl')}>{fmtScore(after)}</span>
        </div>
        {d != null ? <DeltaChip value={Number(d.toFixed(1))} suffix=" pt" decimals={1} /> : <span className="text-xs text-fg-subtle">not measured yet</span>}
      </div>
      <div className="space-y-2" role="img" aria-label={`${beforeLabel} ${fmtScore(before)}, ${afterLabel} ${fmtScore(after)}, change ${fmtSigned(d)}`}>
        {rows.map((r) => (
          <div key={r.label} className="grid grid-cols-[56px_minmax(0,1fr)_36px] items-center gap-2 text-xs">
            <span className="text-fg-subtle">{r.label}</span>
            <div className="relative h-2.5 overflow-hidden rounded-full bg-ink-800">
              {r.v != null && <div className="h-full rounded-full transition-[width] duration-700 ease-hue-out" style={{ width: `${Math.max(0, Math.min(100, r.v))}%`, background: r.color }} />}
            </div>
            <span className="t-num text-right text-fg-muted">{fmtScore(r.v)}</span>
          </div>
        ))}
      </div>
      <ChartLegend items={[{ label: beforeLabel, color: SERIES[0] }, { label: afterLabel, color: SERIES[1] }]} />
    </div>
  );
}

/** Per-skill before → after rows, sorted by the API (largest gain first). */
export function SkillDeltas({ skills }: { skills: { skill: string; before: number | null; after: number | null; delta: number | null }[] }) {
  if (!skills.length) return <p className="text-sm text-fg-subtle">No per-skill breakdown for this measurement.</p>;
  return (
    <ul className="divide-y divide-line">
      {skills.map((s) => (
        <li key={s.skill} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 py-2.5 sm:grid-cols-[minmax(0,1fr)_160px_auto]">
          <span className="truncate text-sm capitalize">{s.skill.replace(/[_-]/g, ' ')}</span>
          <span className="hidden items-center gap-1.5 sm:flex" aria-hidden>
            <span className="relative h-1.5 flex-1 overflow-hidden rounded-full bg-ink-800">
              {s.before != null && <span className="absolute inset-y-0 left-0 rounded-full" style={{ width: `${Math.max(0, Math.min(100, s.before))}%`, background: SERIES[0], opacity: 0.55 }} />}
              {s.after != null && <span className="absolute inset-y-0 left-0 h-[3px] translate-y-[1px] rounded-full" style={{ width: `${Math.max(0, Math.min(100, s.after))}%`, background: SERIES[1] }} />}
            </span>
          </span>
          <span className="flex items-center gap-2 text-xs">
            <span className="t-num text-fg-muted">{fmtScore(s.before)} → {fmtScore(s.after)}</span>
            {s.delta != null ? <DeltaChip value={Number(s.delta.toFixed(1))} suffix="" decimals={1} /> : <span className="text-fg-subtle">—</span>}
          </span>
        </li>
      ))}
    </ul>
  );
}
