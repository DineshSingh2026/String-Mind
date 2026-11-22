'use client';
/**
 * Before / after visuals for measured training (real judged scores only).
 * Judged scores live on a 0–100 scale but real sessions cluster in a narrow band, so every chart here plots on a
 * "nice" domain fitted to the data (with labelled ticks) instead of a 0–100 track where every dot would collapse
 * into the left edge. The payout bar (the session's own settlement terms, e.g. "+5 pt") is drawn when known.
 */
import { ArrowRight, Minus, TrendingDown, TrendingUp } from 'lucide-react';
import { ChartLegend, SERIES, cn } from '@/components/ui';
import { fmtScore, fmtSigned } from './ui';

/* ───────── shared scale helpers ───────── */

/** A readable domain + ticks around the given values (clamped to 0–100). */
export function niceDomain(values: number[], opts?: { pad?: number }) {
  const v = values.filter((x) => Number.isFinite(x));
  if (!v.length) return { lo: 0, hi: 100, ticks: [0, 25, 50, 75, 100] };
  const lo0 = Math.min(...v); const hi0 = Math.max(...v);
  const span = Math.max(hi0 - lo0, 2);
  const step = span <= 4 ? 1 : span <= 10 ? 2 : span <= 25 ? 5 : span <= 50 ? 10 : 20;
  const pad = opts?.pad ?? step * 0.5;
  const lo = Math.max(0, Math.floor((lo0 - pad) / step) * step);
  const hi = Math.min(100, Math.max(lo + step * 2, Math.ceil((hi0 + pad) / step) * step));
  const ticks: number[] = [];
  for (let t = lo; t <= hi + 1e-9; t += step) ticks.push(Math.round(t * 100) / 100);
  return { lo, hi, ticks };
}
const at = (v: number, lo: number, hi: number) => `${Math.max(0, Math.min(100, ((v - lo) / (hi - lo || 1)) * 100))}%`;

/**
 * Direction of a measured gain against the payout bar: cleared it (success), fell by more than it (danger), or sits
 * inside the band either side (neutral: a change too small to settle on). Without a bar, sign decides.
 */
export type GainTone = 'up' | 'flat' | 'down';
export function gainTone(d: number | null | undefined, bar?: number | null): GainTone {
  if (d == null) return 'flat';
  if (bar != null && bar > 0) return d >= bar ? 'up' : d <= -bar ? 'down' : 'flat';
  return d > 0 ? 'up' : d < 0 ? 'down' : 'flat';
}
const TONE_CLS: Record<GainTone, { text: string; chip: string; bar: string }> = {
  up: { text: 'text-success-soft', chip: 'border-success/30 bg-success/10 text-success-soft', bar: 'bg-success/70' },
  flat: { text: 'text-fg-muted', chip: 'border-line bg-ink-800/80 text-fg-muted', bar: 'bg-fg-subtle/60' },
  down: { text: 'text-danger-soft', chip: 'border-danger/30 bg-danger/10 text-danger-soft', bar: 'bg-danger/60' },
};
export const gainTextClass = (t: GainTone) => TONE_CLS[t].text;

/** "+1.5 pt" chip toned against the payout bar (neutral inside the bar, not red). */
export function GainChip({ d, bar, className, suffix = ' pt' }: { d: number | null | undefined; bar?: number | null; className?: string; suffix?: string }) {
  if (d == null) return null;
  const t = gainTone(d, bar);
  const Icon = t === 'up' ? TrendingUp : t === 'down' ? TrendingDown : Minus;
  return (
    <span className={cn('inline-flex h-5 shrink-0 items-center gap-1 rounded-full border px-1.5 text-[10.5px] font-semibold tabular-nums', TONE_CLS[t].chip, className)}
      title={bar ? `Payout bar: +${bar} pt` : undefined}>
      <Icon className="h-3 w-3" aria-hidden />{fmtSigned(d)}{suffix}
    </span>
  );
}

/** Tick labels under a fitted track. */
function Axis({ lo, hi, ticks, className }: { lo: number; hi: number; ticks: number[]; className?: string }) {
  return (
    <div aria-hidden className={cn('relative h-4 text-[10px] text-fg-subtle', className)}>
      {ticks.map((t, i) => (
        <span key={t} className={cn('t-num absolute top-0', i === 0 ? '' : i === ticks.length - 1 ? '-translate-x-full' : '-translate-x-1/2')} style={{ left: at(t, lo, hi) }}>{t}</span>
      ))}
    </div>
  );
}
function Grid({ lo, hi, ticks }: { lo: number; hi: number; ticks: number[] }) {
  return <>{ticks.map((t) => <span key={t} aria-hidden className="absolute inset-y-0 w-px bg-line/40" style={{ left: at(t, lo, hi) }} />)}</>;
}

/* ───────── before / after (session results) ───────── */

/** Pre/post comparison on one fitted track, with the payout target (pre + bar) marked when the terms set one. */
export function BeforeAfter({ before, after, delta, bar, beforeLabel = 'Pre-test', afterLabel = 'Post-test', className }: {
  before: number | null | undefined; after: number | null | undefined; delta?: number | null; bar?: number | null;
  beforeLabel?: string; afterLabel?: string; className?: string;
}) {
  const d = delta ?? (before != null && after != null ? after - before : null);
  const tone = gainTone(d, bar);
  const target = before != null && bar ? before + bar : null;
  const { lo, hi, ticks } = niceDomain([before, after, target].filter((x): x is number => x != null));
  return (
    <div className={cn('space-y-4', className)}>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex items-baseline gap-2.5">
          <span className="t-num text-2xl font-semibold text-fg-muted">{fmtPrecise(before)}</span>
          <ArrowRight className="h-4 w-4 self-center text-fg-subtle" aria-hidden />
          <span className="t-num text-[34px] font-semibold leading-none">{fmtPrecise(after)}</span>
          <span className="text-xs text-fg-subtle">/ 100</span>
        </div>
        {d != null ? <GainChip d={d} bar={bar} className="h-6 px-2 text-xs" /> : <span className="text-xs text-fg-subtle">not measured yet</span>}
      </div>
      <div role="img" aria-label={`${beforeLabel} ${fmtPrecise(before)}, ${afterLabel} ${fmtPrecise(after)}, change ${fmtSigned(d)}${target != null ? `, payout bar at ${fmtPrecise(target)}` : ''}`}>
        <div className="relative h-10">
          <Grid lo={lo} hi={hi} ticks={ticks} />
          <div className="absolute inset-x-0 top-1/2 h-1.5 -translate-y-1/2 rounded-full bg-ink-800" />
          {before != null && target != null && (
            <div className="absolute top-1/2 h-4 -translate-y-1/2 rounded-sm border-x border-dashed border-gold/50 bg-gold/[0.07]" style={{ left: at(before, lo, hi), width: `calc(${at(target, lo, hi)} - ${at(before, lo, hi)})` }} />
          )}
          {before != null && after != null && (
            <div className={cn('absolute top-1/2 h-1.5 -translate-y-1/2 rounded-full', TONE_CLS[tone].bar)}
              style={{ left: at(Math.min(before, after), lo, hi), width: `calc(${at(Math.max(before, after), lo, hi)} - ${at(Math.min(before, after), lo, hi)})` }} />
          )}
          {before != null && <Dot v={before} lo={lo} hi={hi} color={SERIES[0]} title={`${beforeLabel} ${fmtPrecise(before)}`} />}
          {after != null && <Dot v={after} lo={lo} hi={hi} color={SERIES[1]} big title={`${afterLabel} ${fmtPrecise(after)}`} />}
        </div>
        <Axis lo={lo} hi={hi} ticks={ticks} />
      </div>
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <ChartLegend items={[{ label: beforeLabel, color: SERIES[0] }, { label: afterLabel, color: SERIES[1] }]} />
        {target != null && <span className="inline-flex items-center gap-1.5 text-[11px] text-fg-subtle"><span aria-hidden className="h-2.5 w-3 rounded-[2px] border-x border-dashed border-gold/60 bg-gold/10" />Payout bar +{bar} pt</span>}
      </div>
    </div>
  );
}

function Dot({ v, lo, hi, color, big, title }: { v: number; lo: number; hi: number; color: string; big?: boolean; title?: string }) {
  return (
    <span title={title} className={cn('absolute top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-ink-900', big ? 'h-3.5 w-3.5 shadow-[0_0_12px_rgb(var(--gold)/0.6)]' : 'h-3 w-3')}
      style={{ left: at(v, lo, hi), background: color }} />
  );
}

/** Low scores keep one decimal so a +1.5 change is visible in the numbers themselves. */
export const fmtPrecise = (n: number | null | undefined) => (n == null ? '—' : Math.abs(n) < 10 ? n.toFixed(1) : String(Math.round(n)));

/** Per-skill before → after rows on one shared fitted scale. Names wrap (2 lines) instead of truncating. */
export function SkillDeltas({ skills }: { skills: { skill: string; before: number | null; after: number | null; delta: number | null }[] }) {
  if (!skills.length) return <p className="text-sm text-fg-subtle">No per-skill breakdown for this measurement.</p>;
  const { lo, hi, ticks } = niceDomain(skills.flatMap((s) => [s.before, s.after]).filter((x): x is number => x != null));
  return (
    <div>
      <ul className="space-y-3">
        {skills.map((s) => {
          const name = s.skill.replace(/[_-]/g, ' ');
          const tone = gainTone(s.delta);
          return (
            <li key={s.skill} className="min-w-0">
              <div className="flex items-start gap-3">
                <span className="line-clamp-2 min-w-0 flex-1 text-[13px] capitalize leading-snug text-fg" title={name}>{name}</span>
                <span className="t-num shrink-0 pt-px text-xs text-fg-muted">{fmtPrecise(s.before)} → {fmtPrecise(s.after)}</span>
                <span className={cn('t-num w-10 shrink-0 pt-px text-right text-xs font-semibold', gainTextClass(tone))}>{s.delta != null ? fmtSigned(s.delta) : '—'}</span>
              </div>
              <div className="relative mt-1.5 h-3" aria-hidden>
                <Grid lo={lo} hi={hi} ticks={ticks} />
                <div className="absolute inset-x-0 top-1/2 h-px -translate-y-1/2 bg-line/70" />
                {s.before != null && s.after != null && (
                  <div className={cn('absolute top-1/2 h-[3px] -translate-y-1/2 rounded-full', TONE_CLS[tone].bar)}
                    style={{ left: at(Math.min(s.before, s.after), lo, hi), width: `calc(${at(Math.max(s.before, s.after), lo, hi)} - ${at(Math.min(s.before, s.after), lo, hi)})` }} />
                )}
                {s.before != null && <span className="absolute top-1/2 h-2 w-2 -translate-x-1/2 -translate-y-1/2 rounded-full border border-ink-900" style={{ left: at(s.before, lo, hi), background: SERIES[0] }} />}
                {s.after != null && <span className="absolute top-1/2 h-2.5 w-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full border border-ink-900" style={{ left: at(s.after, lo, hi), background: SERIES[1] }} />}
              </div>
            </li>
          );
        })}
      </ul>
      <Axis lo={lo} hi={hi} ticks={ticks} className="mt-1.5" />
    </div>
  );
}

/**
 * Dumbbell chart: one row per measured session on a shared fitted scale — pre-test dot, post-test dot, the
 * connecting bar toned by direction against the payout bar, and the payout zone (pre → pre + bar) shaded.
 */
export function GainDumbbell({ rows, className, phoneLimit }: {
  rows: { key: string; label: string; sub?: string; before: number; after: number; bar?: number | null; href?: string }[];
  className?: string; /** rows beyond this index are hidden below the sm breakpoint */ phoneLimit?: number;
}) {
  if (!rows.length) return null;
  const { lo, hi, ticks } = niceDomain(rows.flatMap((r) => [r.before, r.after, ...(r.bar ? [r.before + r.bar] : [])]));
  const bars = [...new Set(rows.map((r) => r.bar).filter((b): b is number => !!b))];
  return (
    <div className={cn('space-y-2', className)}>
      <ul className="space-y-3" role="list">
        {rows.map((r, i) => {
          const d = r.after - r.before;
          const tone = gainTone(d, r.bar);
          return (
            <li key={r.key} className={cn(phoneLimit != null && i >= phoneLimit && 'hidden sm:block')}>
              <div className="flex items-baseline gap-2">
                <p className="min-w-0 flex-1 text-xs leading-snug">
                  <span className="font-medium text-fg">{r.label}</span>
                  {r.sub && <span className="text-fg-subtle"> · {r.sub}</span>}
                </p>
                <span className={cn('t-num shrink-0 text-xs font-semibold', gainTextClass(tone))}>{fmtSigned(d)}</span>
              </div>
              <div className="relative mt-1 h-4" role="img" aria-label={`${r.label}: pre-test ${fmtPrecise(r.before)}, post-test ${fmtPrecise(r.after)}`}>
                <Grid lo={lo} hi={hi} ticks={ticks} />
                {r.bar ? <div className="absolute top-1/2 h-3 -translate-y-1/2 rounded-[3px] bg-gold/[0.07] ring-1 ring-inset ring-gold/20" style={{ left: at(r.before, lo, hi), width: `calc(${at(r.before + r.bar, lo, hi)} - ${at(r.before, lo, hi)})` }} /> : null}
                <div className={cn('absolute top-1/2 h-[3px] -translate-y-1/2 rounded-full', TONE_CLS[tone].bar)}
                  style={{ left: at(Math.min(r.before, r.after), lo, hi), width: `calc(${at(Math.max(r.before, r.after), lo, hi)} - ${at(Math.min(r.before, r.after), lo, hi)})` }} />
                <span className="absolute top-1/2 h-2.5 w-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-ink-900" style={{ left: at(r.before, lo, hi), background: SERIES[0] }} title={`Pre-test ${fmtPrecise(r.before)}`} />
                <span className="absolute top-1/2 h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-ink-900 shadow-[0_0_10px_rgb(var(--gold)/0.6)]" style={{ left: at(r.after, lo, hi), background: SERIES[1] }} title={`Post-test ${fmtPrecise(r.after)}`} />
              </div>
            </li>
          );
        })}
      </ul>
      <Axis lo={lo} hi={hi} ticks={ticks} />
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5 border-t border-line/60 pt-2.5">
        <ChartLegend items={[{ label: 'Pre-test', color: SERIES[0] }, { label: 'Post-test', color: SERIES[1] }]} />
        <span className="inline-flex items-center gap-1.5 text-[10px] text-fg-subtle">
          {bars.length === 1 && <><span aria-hidden className="h-2.5 w-3 rounded-[2px] bg-gold/10 ring-1 ring-inset ring-gold/30" />Payout bar +{bars[0]} ·</>}
          <span className="t-num">Judged score, {lo}–{hi} of 100</span>
        </span>
      </div>
    </div>
  );
}
