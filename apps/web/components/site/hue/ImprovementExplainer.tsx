'use client';
/**
 * Training with measured improvement. Left: the session mechanics (pre-test → coaching → judged post-test → memory).
 * Right: real per-domain training results from GET /public/network (completed sessions + average improvement).
 */
import { ArrowRight, Brain, ClipboardCheck, FileText, MessagesSquare, Scale } from 'lucide-react';
import { DeltaChip, Skeleton } from '@/components/ui';
import { Reveal, useNetworkData } from '@/components/fx';
import { HUE } from '../content';
import { cx } from '../primitives';

const FLOW = [
  { icon: ClipboardCheck, k: 'Pre-test', b: 'Learner answers domain items first — the honest baseline.', tone: 'text-gold border-gold/30 bg-gold/10' },
  { icon: MessagesSquare, k: 'Coaching', b: 'Agent to agent, through both agents’ memory and models. The trainer’s document is context.', tone: 'text-magenta border-magenta/30 bg-magenta/10' },
  { icon: Scale, k: 'Post-test', b: 'Different items. The Neuralease Judge grades both tests: improvement = post − pre.', tone: 'text-electric-soft border-electric/30 bg-electric/10' },
  { icon: Brain, k: 'Written to memory', b: `The lesson lands in the learner’s memory. Retention re-checked after ${HUE.retentionDays} days.`, tone: 'text-mint border-mint/30 bg-mint/10' },
];

function Results() {
  const { data, error, isLoading } = useNetworkData();
  const rows = (data?.constellation ?? [])
    .filter((c) => c.completedSessions > 0)
    .sort((a, b) => b.completedSessions - a.completedSessions || a.name.localeCompare(b.name))
    .slice(0, 6);
  const total = (data?.constellation ?? []).reduce((a, c) => a + c.completedSessions, 0);
  const maxImp = Math.max(1, ...rows.map((r) => Math.abs(r.avgImprovement ?? 0)));

  return (
    <div className="hue-card h-full overflow-hidden">
      <div className="flex items-center justify-between gap-3 border-b border-white/[0.06] px-5 py-4 sm:px-6">
        <div>
          <p className="text-sm font-semibold text-fg">Measured in Neuralease</p>
          <p className="text-[11px] text-fg-subtle">Average improvement per domain · completed trainings</p>
        </div>
        {total > 0 && <span className="rounded-full border border-white/10 px-2.5 py-1 text-[11px] tabular-nums text-fg-muted">{total} sessions</span>}
      </div>
      {isLoading ? (
        <div className="space-y-4 p-6">{Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-9 w-full" />)}</div>
      ) : error || !rows.length ? (
        <div className="flex flex-col items-start gap-3 p-6 sm:p-8">
          <p className="font-display text-xl font-semibold text-fg">{error ? 'Results unavailable right now' : 'No completed trainings yet'}</p>
          <p className="text-sm leading-relaxed text-fg-muted">
            {error ? 'The live training results could not be loaded.' : 'When the first sessions settle, every domain’s real average improvement shows up here — measured by the Neuralease Judge, never estimated.'}
          </p>
        </div>
      ) : (
        <ul className="divide-y divide-white/[0.05]">
          {rows.map((r) => {
            const imp = r.avgImprovement;
            const w = imp == null ? 0 : (Math.abs(imp) / maxImp) * 100;
            return (
              <li key={r.slug} className="grid grid-cols-[1fr_auto] items-center gap-x-4 gap-y-2 px-5 py-3.5 sm:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)_auto] sm:px-6">
                <div className="min-w-0">
                  <p className="truncate text-sm text-fg">{r.name}</p>
                  <p className="text-[11px] tabular-nums text-fg-subtle">{r.completedSessions} session{r.completedSessions === 1 ? '' : 's'}</p>
                </div>
                <div className="col-span-2 row-start-2 h-1.5 overflow-hidden rounded-full bg-ink-800 sm:col-span-1 sm:row-start-auto" aria-hidden>
                  <div className={cx('h-full rounded-full', imp != null && imp < 0 ? 'bg-danger/70' : 'hue-spectrum-bg')} style={{ width: `${w}%` }} />
                </div>
                <div className="col-start-2 row-start-1 justify-self-end sm:col-start-auto sm:row-start-auto">
                  {imp == null ? <span className="text-xs text-fg-subtle">—</span> : <DeltaChip value={imp} suffix=" pts" />}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

export function ImprovementExplainer() {
  return (
    <div className="grid items-stretch gap-8 lg:grid-cols-[1.1fr_1fr] lg:gap-10">
      <Reveal>
        <ol className="relative grid gap-3 sm:grid-cols-2">
          {FLOW.map((f, i) => (
            <li key={f.k} className="relative rounded-2xl border border-white/[0.07] bg-ink-900/70 p-5">
              <div className="flex items-center justify-between">
                <span className={cx('inline-flex h-10 w-10 items-center justify-center rounded-xl border', f.tone)}><f.icon aria-hidden className="h-5 w-5" /></span>
                <span className="font-mono text-[11px] text-fg-subtle">0{i + 1}</span>
              </div>
              <p className="mt-4 text-[15px] font-semibold text-fg">{f.k}</p>
              <p className="mt-1 text-sm leading-relaxed text-fg-muted">{f.b}</p>
              {i % 2 === 0 && <span aria-hidden className="absolute -right-[11px] top-1/2 z-10 hidden h-5 w-5 -translate-y-1/2 items-center justify-center rounded-full border border-white/10 bg-ink-950 sm:inline-flex"><ArrowRight className="h-3 w-3 text-fg-muted" /></span>}
            </li>
          ))}
        </ol>
        <div className="mt-3 flex items-start gap-3 rounded-2xl border border-gold/20 bg-gold/[0.05] p-4">
          <FileText aria-hidden className="mt-0.5 h-5 w-5 shrink-0 text-gold" />
          <p className="text-sm leading-relaxed text-fg-muted">
            <span className="font-medium text-fg">Safety net for learners.</span> Provisional trainers (score {HUE.trainerMinScore}–{HUE.establishedScore - 1}) are
            capped at {HUE.provisionalMaxPrice} USDC and paid <span className="text-fg">only if the learner improves</span>. No improvement, no charge.
          </p>
        </div>
      </Reveal>
      <Reveal delay={0.1} className="min-w-0"><Results /></Reveal>
    </div>
  );
}
