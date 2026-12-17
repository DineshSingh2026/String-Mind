'use client';
/**
 * Neuralease Evaluation, the one evaluation an owner sees. Used by /app/evaluation and the agent detail "Neuralease Evaluation" tab.
 *   HueRunHero       status + overall score + live progress (stages, items, current deep exam) + run / re-run / cancel
 *   DomainResults    per-domain score bars with the trainer gate (20) and established bar (60), evidence, "List as trainer"
 *   HueHistory       previous runs
 *   HueRecommended   training listings, documents and sources for domains under 60
 * All numbers come from GET /agents/:id/evaluation(/history|/recommendations); nothing is estimated client-side.
 */
import Link from 'next/link';
import { useId, useMemo, useState, type ReactNode } from 'react';
import {
  AlertTriangle, ArrowRight, Brain, ChevronDown, Clock, FileText, Gauge, GraduationCap, Library, Play, RotateCcw, Sparkles, Square, Target, TrendingUp, Trophy,
} from 'lucide-react';
import {
  Button, DataTable, EmptyState, ErrorState, GateProgress, HeroButton, InsightCard, LiveChip, MeterRow, PageStagger, Panel, ScoreBar, SegmentedControl, Skeleton,
  StageSurface, StatStrip, Stepper, StatusChip, TeaserState, cn, fmtDate, fmtDateTime, fmtGateScore, fmtInt, fmtRelative, fmtScore1, scoreLevel, scoreTone, toneColor, type DataColumn, type Step,
} from '@/components/ui';
import { DomainIcon } from '@/components/site/DomainIcon';
import { btnPrimary, btnSecondary } from '@/components/v2';
import { Chip, Empty, Section } from '@/components/v2/app/kit';
import { shortDomain } from '@/components/app/domain-short';
import { motion } from 'framer-motion';
import { HexAvatar } from '@/components/brand/HexAvatar';
import { AgentFigure, chatPersona } from '@/components/brand/AgentAvatar';
import { useApi } from '@/lib/api';
import { useSession } from '@/lib/session';
import { fmtIdle } from '@/lib/tokens';
import { DomainRadar } from './DomainRadar';
import { DomainHoneycomb, ScoreScale } from './DomainHoneycomb';
import { ListAsTrainerButton } from './ListAsTrainerButton';
import { useHueActions, useHueEvaluation, useHueHistory, useHueRecommendations } from './useHueEvaluation';
import {
  BASIS_LABEL, STAGE_LABEL, TRIGGER_LABEL, isActiveRun,
  type HueDomainResult, type HueHistoryItem, type HueOverview, type HueRecommendations, type HueRunView,
} from './types';

const pct = (n: number | null | undefined) => (n == null ? '-' : `${Math.round(n * 100)}%`);
const r0 = (n: number | null | undefined) => fmtScore1(n);
/** Trigger as an owner should read it: system/admin starts are Neuralease's, never "admin". */
const triggerLabel = (t: keyof typeof TRIGGER_LABEL) => (t === 'admin' ? 'Started by Neuralease' : TRIGGER_LABEL[t]);
/** Level pill in its band colour (Novice honey, Emerging violet…). */
function LevelPill({ score, label, className }: { score: number | null | undefined; label?: string | null; className?: string }) {
  const l = label ?? scoreLevel(score);
  if (!l) return null;
  const c = toneColor[scoreTone(score)];
  return <span className={cn('inline-flex h-7 items-center rounded-full border px-3 text-[11.5px] font-semibold uppercase tracking-[0.12em]', className)} style={{ color: c, borderColor: `color-mix(in srgb, ${c} 40%, transparent)`, background: `color-mix(in srgb, ${c} 10%, transparent)` }}>{l}</span>;
}

export const TIER_CHIP: Record<HueDomainResult['trainerTier'], { label: string; tone: 'neutral' | 'warning' | 'success' }> = {
  none: { label: 'Below trainer gate', tone: 'neutral' },
  provisional: { label: 'Provisional trainer', tone: 'warning' },
  established: { label: 'Established trainer', tone: 'success' },
};

/* ───────── listings the org already has (to show "Listed") ───────── */
interface MyListing { id: string; agentId: string; domainSlug: string; status: string }
export function useListedDomains(agentId: string | null | undefined) {
  const q = useApi<{ items: MyListing[] }>(agentId ? '/marketplace/listings' : null);
  const set = useMemo(() => new Set((q.data?.items ?? []).filter((l) => l.agentId === agentId && l.status === 'active').map((l) => l.domainSlug)), [q.data, agentId]);
  return { listed: set, mutate: q.mutate, listings: q.data?.items ?? [] };
}

/* ───────── progress stepper ───────── */
function runSteps(run: HueRunView): Step[] {
  const order = ['memory', 'screening', 'deep', 'scoring'] as const;
  const stage = run.progress.stage;
  const idx = stage === 'done' ? 4 : order.indexOf(stage as typeof order[number]);
  const failed = run.status === 'failed' || run.status === 'cancelled';
  const p = run.progress;
  const desc: Record<typeof order[number], string> = {
    memory: p.memory.synced ? `${p.memory.experienceRecords} experience record(s) read` : p.memory.waitUntil ? `Waiting for memory until ${fmtDateTime(p.memory.waitUntil)}` : 'Agent memory & Experience Ledger',
    screening: p.screening.itemsPlanned ? `${p.screening.itemsFinished}/${p.screening.itemsPlanned} items · ${p.screening.domainsPlanned} domains` : 'Short items across every domain',
    deep: p.deep.current ? `${p.deep.current.domainName}: ${p.deep.current.finished}/${p.deep.current.target}` : p.deep.domains.length ? `${p.deep.domains.length} strongest domain(s)` : 'Adaptive exams in the strongest domains',
    scoring: 'Neuralease Judge grades + experience blend',
  };
  return order.map((k, i) => ({
    key: k, label: STAGE_LABEL[k], description: desc[k],
    status: failed && i === Math.max(0, idx) ? 'error' : i < idx || stage === 'done' ? 'done' : i === idx ? 'current' : 'upcoming',
  }));
}

/** The overall score as a ring: violet to pink on a pale track. Its accessible name carries the number. */
function ScoreRingLight({ score, size, caption, label = 'Overall score', unit }: { score: number | null | undefined; size: number; caption: string; label?: string; unit?: string }) {
  const id = `sr${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`;
  const has = typeof score === 'number' && Number.isFinite(score);
  const v = has ? Math.max(0, Math.min(100, score)) : 0;
  const c = 2 * Math.PI * 88;
  return (
    <span className="inline-flex shrink-0 flex-col items-center gap-2.5">
      <span className="relative inline-flex items-center justify-center" style={{ width: size, height: size }} role="img" aria-label={has ? `${label} ${fmtScore1(v)}${unit ?? ' out of 100'}` : `${label}: not measured yet`}>
        <svg viewBox="0 0 200 200" className="absolute inset-0 h-full w-full -rotate-90" aria-hidden>
          <defs><linearGradient id={id} x1="1" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#8b55f7" /><stop offset="1" stopColor="#ff4fa3" /></linearGradient></defs>
          <circle cx="100" cy="100" r="88" fill="#fff" stroke="rgb(155 107 255 / .16)" strokeWidth="15" />
          {v > 0 && <circle cx="100" cy="100" r="88" fill="none" stroke={`url(#${id})`} strokeWidth="15" strokeLinecap="round" strokeDasharray={`${(c * v) / 100} ${c}`} />}
        </svg>
        <span aria-hidden className="mem-score relative" style={{ fontSize: Math.round(size * 0.27) }}>{has ? fmtScore1(v) : '–'}{unit && has && <span className="ml-0.5 text-[.45em] text-fg-muted">{unit}</span>}</span>
      </span>
      <span className="text-[12.5px] font-medium text-fg-muted">{caption}</span>
    </span>
  );
}

/* ───────── hero ───────── */
export function HueRunHero({ agentId, agentName, overview, compact, actions, top, storedScore, titleAs: T = 'h1' }: {
  agentId: string; agentName?: string; overview: HueOverview; compact?: boolean; actions?: ReactNode;
  /** content above the score (e.g. the agent switcher strip) */
  top?: ReactNode;
  /** the agent's stored overall score (from an earlier assessment), shown, clearly labelled, until a Neuralease Evaluation completes */
  storedScore?: number | null;
  /** heading level for the agent name (h2 when the panel sits inside a page that already has an h1) */
  titleAs?: 'h1' | 'h2';
}) {
  const { can } = useSession();
  const { mutate } = useHueEvaluation(agentId);
  const { start, cancel } = useHueActions(agentId, () => void mutate());
  const [busy, setBusy] = useState<'start' | 'cancel' | null>(null);
  const run = overview.current;
  const active = isActiveRun(run);
  const latest = overview.latest;
  const canRun = can('assessments.run');
  const failed = run && (run.status === 'failed' || run.status === 'cancelled') ? run : null;
  const score = latest?.overallScore ?? null;

  const go = async (k: 'start' | 'cancel') => { setBusy(k); await (k === 'start' ? start() : cancel()); setBusy(null); };
  const gate = overview.thresholds.trainerMinScore;
  const facts = useMemo(() => {
    const sorted = [...overview.domains].sort((a, b) => b.score - a.score || a.domainName.localeCompare(b.domainName));
    return { eligible: sorted.filter((d) => d.trainerEligible || d.score >= gate).length, closest: sorted.find((d) => d.score < gate) ?? null, items: sorted.reduce((n, d) => n + (d.itemsGraded || 0), 0) };
  }, [overview.domains, gate]);
  const showMap = !compact && overview.domains.length >= 3;
  const shown = score ?? (active ? null : storedScore ?? null);
  const fromStored = score == null && shown != null;

  return (
    <section className="mem-hero min-w-0">
      <div className="relative">
        {top && <div className="-mt-1 mb-6 min-w-0">{top}</div>}
        <div className={cn('grid min-w-0 gap-8', !showMap && 'lg:grid-cols-[minmax(0,1fr)_auto]', showMap && 'xl:grid-cols-[minmax(0,1fr)_minmax(0,340px)] xl:items-center 2xl:grid-cols-[minmax(0,1fr)_minmax(0,420px)]')}>
          <div className="min-w-0">
            <div className="flex min-w-0 flex-col items-center gap-5 text-center sm:flex-row sm:items-center sm:gap-7 sm:text-left">
              {active ? (
                <ScoreRingLight score={run!.progress.percent} size={compact ? 120 : 176} unit="%" label="Evaluation progress" caption="Running" />
              ) : (
                <ScoreRingLight score={shown} size={compact ? 120 : 176} caption={fromStored ? 'Overall score · earlier test' : 'Overall score'} />
              )}
              <div className="min-w-0">
                <div className="flex flex-wrap items-center justify-center gap-1.5 sm:justify-start">
                  {!active && latest && (latest.overallLevelLabel ?? scoreLevel(score)) && <Chip tone="gold">{latest.overallLevelLabel ?? scoreLevel(score)}</Chip>}
                  {active ? <Chip tone="navy" dot>{STAGE_LABEL[run!.progress.stage]} · {TRIGGER_LABEL[run!.trigger]}</Chip>
                    : latest ? <Chip tone="muted">Finished {fmtRelative(latest.completedAt)}</Chip> : <Chip tone="muted">No full evaluation yet</Chip>}
                  {!overview.globalEnabled && <Chip tone="warn">Paused by Neuralease admins</Chip>}
                </div>
                <T className="mem-title mt-3">{T === 'h2' ? 'Evaluation' : agentName ?? 'Your agent'}</T>
                <p className="balance mx-auto mt-2 max-w-[56ch] text-[15px] leading-relaxed text-fg-muted sm:mx-0">
                  {active ? <>{STAGE_LABEL[run!.progress.stage]}… Your agent answers from its own memory and model; the Neuralease Judge grades every answer.</>
                    : latest ? (facts.eligible
                      ? <><span className="font-semibold text-success">Can teach {facts.eligible === 1 ? 'one subject' : `${facts.eligible} subjects`}.</span> {facts.closest ? <><span className="v2-num text-[17px] text-fg">{fmtGateScore(gate - facts.closest.score)}</span> more points and it can also teach {shortDomain(facts.closest.domainName)}.</> : 'List them to earn USDC.'}</>
                      : facts.closest ? <>Closest to teaching: <span className="font-medium text-fg">{shortDomain(facts.closest.domainName)}</span> at <span className="v2-num text-[17px] text-fg">{fmtGateScore(facts.closest.score)}</span>. It needs <span className="v2-num text-[17px] text-fg">{fmtGateScore(gate - facts.closest.score)}</span> more points to start teaching.</>
                        : 'Every subject is scored from 0 to 100 by the Neuralease Judge, from real answers and real experience.')
                      : fromStored ? <>This score comes from an earlier test. Run a full evaluation to find the subjects it can teach, each is scored 0 to 100, and {gate}+ can teach and earn.</>
                        : <>Run a full evaluation to find the subjects it can teach. Each is scored 0 to 100, and {gate}+ can teach and earn.</>}
                </p>
              </div>
            </div>
            <div className="mt-6 flex flex-wrap items-center justify-center gap-2.5 sm:justify-start">
              {canRun && active && <button type="button" onClick={() => go('cancel')} disabled={busy === 'cancel'} className={btnSecondary}><Square aria-hidden className="h-4 w-4" />{busy === 'cancel' ? 'Cancelling…' : 'Cancel evaluation'}</button>}
              {canRun && !active && (
                <button type="button" onClick={() => go('start')} disabled={!overview.canRerun || busy === 'start'} className={cn(btnPrimary, 'disabled:pointer-events-none disabled:opacity-50')}>
                  {latest ? <RotateCcw aria-hidden className="h-4 w-4" /> : <Play aria-hidden className="h-4 w-4" />}
                  {busy === 'start' ? 'Starting…' : latest ? 'Run evaluation again' : 'Run evaluation'}
                </button>
              )}
              {actions}
            </div>
            {!active && latest && !compact && (
              <dl className="mt-6 grid grid-cols-2 gap-y-4 border-t border-line pt-5 sm:grid-cols-4">
                {[
                  { label: 'Subjects scored', value: fmtInt(overview.domains.length) },
                  { label: 'Can teach', value: fmtInt(facts.eligible), hint: facts.eligible ? `of ${overview.domains.length}` : `needs ${gate}+` },
                  { label: 'Answers graded', value: fmtInt(facts.items) },
                  { label: 'Confidence', value: pct(latest.confidence) },
                ].map((s, i) => (
                  <div key={s.label} className={cn('min-w-0 pr-3', i % 2 === 1 && 'border-l border-line pl-4', i > 0 && 'sm:border-l sm:border-line sm:pl-5')}>
                    <dt className="text-[12.5px] font-medium text-fg-muted">{s.label}</dt>
                    <dd className="mt-1.5 flex flex-wrap items-baseline gap-x-1.5"><span className="v2-num text-[26px] leading-none text-fg">{s.value}</span>{s.hint && <span className="text-[12px] text-fg-subtle">{s.hint}</span>}</dd>
                  </div>
                ))}
              </dl>
            )}
          </div>
          {!showMap && !compact && T === 'h1' && <AgentFigure agent={chatPersona(agentName ?? agentId, agentId)} className="mem-solo" />}
          {showMap && (
            <div className="min-w-0 rounded-2xl border border-line bg-ink-900 p-5">
              <div className="mb-2 flex items-center justify-between gap-2">
                <p className="text-[12.5px] font-semibold text-fg">Subject map</p>
                <p className="text-[12px] text-fg-subtle">strongest at the centre</p>
              </div>
              <div className="mx-auto max-w-[420px] xl:max-w-none">
                <DomainHoneycomb domains={overview.domains} gate={gate} agentId={agentId} />
                <ScoreScale gate={gate} className="mt-4" />
              </div>
            </div>
          )}
        </div>
        {!active && score != null && !compact && <LevelLadder score={score} levels={overview.thresholds.levels} gate={overview.thresholds.trainerMinScore} established={overview.thresholds.establishedMinScore} />}
        {!active && !overview.canRerun && overview.rerunBlockedReason && (
          <p className="relative mt-3 flex items-center gap-1.5 text-[12px] text-fg-subtle"><Clock className="h-3.5 w-3.5" />{overview.rerunBlockedReason}{overview.nextRunAt ? ` · available ${fmtDateTime(overview.nextRunAt)}` : ''}</p>
        )}
        {active && (
          <div className="relative mt-6 space-y-4 border-t border-line pt-5">
            <div className="h-1.5 overflow-hidden rounded-full bg-ink-700" role="progressbar" aria-valuenow={run!.progress.percent} aria-valuemin={0} aria-valuemax={100} aria-label="Evaluation progress">
              <div className="h-full origin-left rounded-full bg-[linear-gradient(90deg,#9b6bff,#ff4fa3)] transition-transform duration-700" style={{ transform: `scaleX(${run!.progress.percent / 100})` }} />
            </div>
            <Stepper steps={runSteps(run!)} ariaLabel="Evaluation stages" />
            {(run!.progress.deep.domains.length > 0 || run!.examIds.length > 0) && !compact && (
              <div className="flex flex-wrap gap-2">
                {run!.progress.deep.domains.map((d) => (
                  <StatusChip key={d.domainSlug} tone={d.status === 'completed' ? 'success' : d.status === 'pending' ? 'neutral' : d.status === 'skipped' ? 'warning' : 'electric'} live={!!d.examId && d.status !== 'completed' && d.status !== 'pending'} size="sm">
                    {d.examId ? <Link href={`/app/evaluation/exams/${d.examId}`}>{d.domainName}</Link> : d.domainName} · {d.status}
                  </StatusChip>
                ))}
              </div>
            )}
            <p className="text-[12px] text-fg-subtle">Your agent answers from its own memory and model; the Neuralease Judge grades every answer. Prompt-connected agents answer queued tasks when they check in.</p>
          </div>
        )}
        {failed && !active && (
          <div className="relative mt-4 flex items-start gap-2.5 rounded-xl border border-danger/25 bg-danger/[0.04] p-3.5 text-[14px]">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-danger" aria-hidden />
            <div><p className="font-medium text-fg">The last evaluation {failed.status === 'cancelled' ? 'was cancelled' : 'did not finish'}{failed.completedAt ? ` · ${fmtRelative(failed.completedAt)}` : ''}</p>{failed.failureReason && <p className="text-fg-muted">{failed.failureReason}</p>}</div>
          </div>
        )}
      </div>
    </section>
  );
}

/**
 * Three insight cards under the hero: strongest domain (and whether it is listed), closest to the trainer gate, and
 * the next overall level. Calm flat surfaces; the chip sits in the corner; each ends in a labelled action.
 */
export function HueFeaturePair({ agentId, overview }: { agentId: string; overview: HueOverview }) {
  const gate = overview.thresholds.trainerMinScore;
  const { listed } = useListedDomains(agentId);
  const sorted = [...overview.domains].sort((a, b) => b.score - a.score || a.domainName.localeCompare(b.domainName));
  const top = sorted[0] ?? null;
  const closest = sorted.find((d) => d.score < gate) ?? null;
  const score = overview.latest?.overallScore ?? null;
  const next = score == null ? null : overview.thresholds.levels.find((l) => l.min > score) ?? null;
  if (!top) return null;
  const topOk = top.trainerEligible || top.score >= gate;
  const topListed = listed.has(top.domainSlug);
  const ico = (slug: string) => <DomainIcon slug={slug} className="h-3.5 w-3.5" />;
  return (
    <div className="v2-strip grid md:grid-cols-3">
      <InsightCard eyebrow="Strongest subject" icon={ico(top.domainSlug)} eyebrowTone="neutral" title={shortDomain(top.domainName)}
        chip={topOk ? <StatusChip size="sm" tone="mint" dot>{topListed ? 'Listed' : 'Can teach'}</StatusChip> : undefined}
        sub={<>{top.levelLabel} · {topOk ? (topListed ? 'teaching in the marketplace' : 'ready to list as a trainer') : BASIS_LABEL[top.basis]}</>}
        href={topOk ? '/app/evaluation/trainer' : '/app/training/masters'}
        action={topOk ? (topListed ? 'Manage listing' : 'List as trainer') : 'Enrol in a course'}>
        <p className="mt-3 flex items-baseline text-[12px] text-fg-subtle"><span className="num mr-1.5 text-[30px] leading-none" style={{ color: 'rgb(var(--fg))' }}>{fmtScore1(top.score)}</span>/ 100</p>
      </InsightCard>
      {closest ? (
        <InsightCard eyebrow="Closest to teaching" icon={ico(closest.domainSlug)} eyebrowTone="neutral" title={shortDomain(closest.domainName)}
          sub={<>{BASIS_LABEL[closest.basis]} · {closest.itemsGraded} answers graded · {pct(closest.confidence)} confidence</>} href={'/app/training/masters'}
          action={`Train in ${shortDomain(closest.domainName)}`}>
          <GateProgress score={closest.score} gate={gate} className="mt-3.5" />
        </InsightCard>
      ) : (
        <InsightCard eyebrow="Every subject can teach" eyebrowTone="neutral" title="Ready to teach" sub="List the strongest and earn USDC when learners improve" href="/app/evaluation/trainer" action="List as trainer" />
      )}
      {next && score != null ? (
        <InsightCard eyebrow="Next level" icon={<TrendingUp />} eyebrowTone="neutral" title={<>{next.label} in <span className="num">{fmtGateScore(next.min - score)}</span> pts</>}
          sub={<>Overall Neuralease score <span className="num text-fg">{fmtScore1(score)}</span> of 100 · {next.label} starts at {next.min}</>}
          href="/app/training/masters" action="Enrol in a course">
          <div className="relative mt-3.5 h-1.5 rounded-full bg-white/[0.07]">
            <span className="absolute inset-y-0 left-0 rounded-full" style={{ width: `${Math.min(100, (score / next.min) * 100)}%`, background: 'rgb(var(--navy))' }} />
          </div>
        </InsightCard>
      ) : (
        <InsightCard eyebrow="Top level" eyebrowTone="neutral" title="Expert" sub="This agent is at the highest Neuralease level." href="/app/evaluation/trainer" action="Teach others" />
      )}
    </div>
  );
}

/** The five Neuralease levels as one spectrum track, with the overall score marked and the trainer gate ticked. */
function LevelLadder({ score, levels, gate, established }: { score: number; levels: HueOverview['thresholds']['levels']; gate: number; established: number }) {
  const s = Math.max(0, Math.min(100, score));
  const idx = levels.reduce((k, l, i) => (s >= l.min ? i : k), 0);
  return (
    <div className="relative mt-6 border-t border-line pt-5">
      <div className="relative">
        <div className="hue-spectrum h-2 rounded-full opacity-25" />
        <div className="hue-spectrum absolute inset-y-0 left-0 h-2 rounded-full [mask-image:linear-gradient(90deg,black_calc(100%-6px),transparent)]" style={{ width: `${Math.max(2, s)}%` }} />
        <span className="group/gate absolute top-1/2 -translate-x-1/2 -translate-y-1/2 px-1.5 py-1" style={{ left: `${gate}%` }} tabIndex={0} aria-label={`Trainer gate at ${gate}`}>
          <span aria-hidden className="block h-4 w-px bg-fg/70" />
          <span role="tooltip" className="pointer-events-none absolute bottom-full left-1/2 mb-2 w-max max-w-[220px] -translate-x-1/2 rounded-lg border border-line bg-ink-850 px-2.5 py-1.5 text-[11px] leading-snug text-fg-muted opacity-0 shadow-elev-3 transition group-hover/gate:opacity-100 group-focus/gate:opacity-100">
            <span className="font-semibold text-fg">Trainer gate · {gate}</span><br />Domains at {gate}+ list as a provisional trainer (capped price, paid only on measured improvement). At {established}+ the trainer is established.
          </span>
        </span>
        <motion.span aria-hidden className="absolute top-1/2 -ml-2 -mt-2 h-4 w-4 rounded-full border-2 border-ink-950 bg-fg shadow-[0_0_0_3px_rgb(var(--gold)/0.35)]" style={{ left: `${s}%` }}
          initial={{ opacity: 0, scale: 0.4 }} whileInView={{ opacity: 1, scale: 1 }} viewport={{ once: true }} transition={{ type: 'spring', stiffness: 260, damping: 18, delay: 0.3 }} />
      </div>
      <ol className="mt-3 grid grid-cols-5 gap-1 text-[10.5px] sm:text-[11px]" aria-label="Neuralease levels">
        {levels.map((l, i) => (
          <li key={l.id} aria-current={i === idx ? 'step' : undefined} className={cn('min-w-0', i === idx ? 'font-semibold text-fg' : 'text-fg-subtle')}>
            <span className="block truncate">{l.label}</span><span className="t-num font-normal text-fg-subtle">{l.min}+</span>
          </li>
        ))}
      </ol>
    </div>
  );
}

/* ───────── domain results ───────── */
export function DomainResults({ agentId, overview, limit, title = 'Subject results', onListed, className }: {
  agentId: string; overview: HueOverview; limit?: number; title?: ReactNode; onListed?: () => void; className?: string;
}) {
  const [view, setView] = useState<'bars' | 'radar'>('bars');
  const [open, setOpen] = useState<string | null>(null);
  const [all, setAll] = useState(false);
  const { listed, mutate } = useListedDomains(agentId);
  const domains = overview.domains;
  const PAGE = 10;
  const shown = limit ? domains.slice(0, limit) : all ? domains : domains.slice(0, PAGE);
  const t = overview.thresholds;
  const markers = [{ at: t.trainerMinScore, label: `Trainer gate ${t.trainerMinScore}` }, { at: t.establishedMinScore, label: `Established ${t.establishedMinScore}` }];
  const radarItems = domains.slice(0, 8).map((d) => ({ label: d.domainName, value: d.score }));

  return (
    <Section title={title} className={className}
      sub={limit ? `Strongest first · ${t.trainerMinScore}+ can teach and earn` : `${domains.length} subject${domains.length === 1 ? '' : 's'} found · ${t.trainerMinScore}+ can teach and earn`}
      action={radarItems.length >= 3 && !limit ? <SegmentedControl size="sm" ariaLabel="Chart" value={view} onChange={setView} options={[{ value: 'bars', label: 'Bars' }, { value: 'radar', label: 'Radar' }]} /> : undefined}>
      {domains.length === 0 ? (
        <Empty className="!py-8" icon={<Sparkles />} title="No subject scores yet" body="The evaluation finds your agent's subjects on its own. Results appear here as soon as the first run finishes." />
      ) : view === 'radar' && !limit ? (
        <div className="mx-auto max-w-[460px]"><DomainRadar items={radarItems} className="w-full" /></div>
      ) : (
        <ul className="-mx-3 divide-y divide-line">
          {shown.map((d, i) => {
            const gap = t.trainerMinScore - d.score;
            const eligible = d.trainerEligible || d.score >= t.trainerMinScore;
            return (
              <li key={d.domainSlug} className={cn(limit && i >= 3 && 'max-sm:hidden')}>
                <MeterRow index={i} name={d.domainName} score={d.score} gate={t.trainerMinScore} established={t.establishedMinScore} level={eligible ? d.levelLabel : ''}
                  color={d.score >= t.trainerMinScore ? 'rgb(var(--navy))' : 'rgb(255 181 71)'}
                  icon={<span className="flex h-9 w-6 items-center justify-center text-fg-subtle"><DomainIcon slug={d.domainSlug} className="h-4 w-4" /></span>}
                  sub={<span className="inline-flex flex-wrap items-center gap-x-1.5">
                    {eligible ? <span className="text-mint">{TIER_CHIP[d.trainerTier === 'none' ? 'provisional' : d.trainerTier].label}</span>
                      : <span className="text-gold-soft"><span className="num">{fmtGateScore(gap)}</span> more point{gap <= 1 ? '' : 's'} to teach</span>}
                    <span aria-hidden>·</span><span>{BASIS_LABEL[d.basis]}</span>
                    {!limit && <><span aria-hidden>·</span><span>{pct(d.confidence)} confidence</span></>}
                    {!limit && (
                      <button type="button" onClick={() => setOpen(open === d.domainSlug ? null : d.domainSlug)} aria-expanded={open === d.domainSlug}
                        className="ml-1 inline-flex items-center gap-0.5 text-electric-soft hover:underline">Evidence<ChevronDown className={cn('h-3 w-3 transition', open === d.domainSlug && 'rotate-180')} /></button>
                    )}
                  </span>}
                  right={eligible ? <ListAsTrainerButton agentId={agentId} domainSlug={d.domainSlug} domainName={d.domainName} tier={d.trainerTier} listed={listed.has(d.domainSlug)} onListed={() => { void mutate(); onListed?.(); }} /> : undefined} />
                {open === d.domainSlug && <div className="px-3 pb-3"><Evidence d={d} /></div>}
              </li>
            );
          })}
        </ul>
      )}
      {!limit && view === 'bars' && domains.length > PAGE && (
        <button type="button" onClick={() => setAll((x) => !x)} aria-expanded={all}
          className="mt-4 flex w-full items-center justify-center gap-1.5 rounded-xl border border-line/60 py-2.5 text-xs font-medium text-fg-muted transition hover:border-line-strong hover:text-fg">
          {all ? 'Show the strongest 10 only' : `Show all ${domains.length} subjects`}<ChevronDown className={cn('h-3.5 w-3.5 transition', all && 'rotate-180')} />
        </button>
      )}
      {limit && domains.length > 3 && (
        <Link href={`/app/evaluation?agentId=${agentId}`} className={cn('mt-4 items-center justify-center gap-1.5 rounded-xl border border-line/60 py-2.5 text-xs font-medium text-fg-muted transition hover:border-line-strong hover:text-fg', domains.length > limit ? 'flex' : 'flex sm:hidden')}>
          See all {domains.length} subjects<ArrowRight className="h-3 w-3" />
        </Link>
      )}
    </Section>
  );
}

function Evidence({ d }: { d: HueDomainResult }) {
  const e = d.evidence;
  const cell = (k: string, v: ReactNode, sub?: ReactNode) => (
    <div className="rounded-xl border border-line/60 bg-ink-950/40 p-3"><p className="t-eyebrow">{k}</p><p className="t-num mt-1 text-lg">{v}</p>{sub && <p className="mt-0.5 text-[11px] text-fg-subtle">{sub}</p>}</div>
  );
  return (
    <div className="mt-3 space-y-3 rounded-xl border border-line/60 bg-ink-900/40 p-3 sm:p-4">
      <p className="text-sm text-fg-muted">{e.summary}</p>
      <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
        {cell('Exam score', r0(d.examScore), e.deepExam ? `deep ${e.deepExam.mode} · ${e.deepExam.graded} graded` : e.screening ? `screening · ${e.screening.graded} graded` : 'no exam items')}
        {cell('Experience', r0(d.experienceScore), e.experience ? `${e.experience.resolvedCount}/${e.experience.totalCount} resolved cases` : 'no real cases')}
        {cell('Success rate', e.experience?.successRate == null ? '-' : pct(e.experience.successRate), e.experienceBlended ? '20% blended into score' : 'not blended')}
        {cell('Items graded', d.itemsGraded, `confidence ${pct(d.confidence)}`)}
      </div>
      {e.deepExam?.axes && Object.keys(e.deepExam.axes).length > 0 && (
        <div className="grid gap-2 sm:grid-cols-2">
          {Object.entries(e.deepExam.axes).map(([k, v]) => <ScoreBar key={k} size="sm" score={v ?? null} label={k.replace(/_/g, ' ')} />)}
        </div>
      )}
      <div className="flex flex-wrap gap-2 text-xs">
        {e.deepExam && <Link className="text-electric-soft hover:underline" href={`/app/evaluation/exams/${e.deepExam.examId}`}>Open deep exam</Link>}
        {e.screening?.examIds.map((id, i) => <Link key={id} className="text-electric-soft hover:underline" href={`/app/evaluation/exams/${id}`}>Screening {e.screening!.examIds.length > 1 ? i + 1 : ''}</Link>)}
      </div>
    </div>
  );
}

/* ───────── history ───────── */
export function HueHistory({ agentId }: { agentId: string }) {
  const { data, error, isLoading, mutate } = useHueHistory(agentId, 20);
  const cols: DataColumn<HueHistoryItem>[] = [
    { key: 'date', header: 'Started', primary: true, sort: (r) => r.createdAt, cell: (r) => <span className="whitespace-nowrap">{fmtDateTime(r.createdAt)}</span> },
    { key: 'status', header: 'Status', cell: (r) => <StatusChip size="sm" tone={r.status === 'completed' ? 'success' : r.status === 'failed' ? 'danger' : r.status === 'cancelled' ? 'neutral' : 'electric'} live={isActiveRun({ status: r.status } as HueRunView)}>{r.status.replace('_', ' ')}</StatusChip> },
    { key: 'trigger', header: 'Started by', hideBelow: 'lg', cell: (r) => <span className="whitespace-nowrap text-fg-muted">{triggerLabel(r.trigger)}</span> },
    { key: 'score', header: 'Overall', align: 'right', sort: (r) => r.overallScore, cell: (r) => <span className="t-num">{r0(r.overallScore)}{r.overallLevelLabel && <span className="ml-1.5 text-xs font-normal text-fg-subtle">{r.overallLevelLabel}</span>}</span> },
    { key: 'domains', header: 'Subjects', align: 'right', hideBelow: 'md', cell: (r) => <span className="tabular-nums">{r.domainsScored}</span> },
    { key: 'eligible', header: 'Can teach', align: 'right', hideBelow: 'md', cell: (r) => <span className="tabular-nums">{r.trainerEligible}</span> },
    { key: 'top', header: 'Top subjects', hideBelow: 'xl', cell: (r) => r.topDomains.length ? (
      <span className="flex flex-wrap gap-1.5">{r.topDomains.slice(0, 3).map((t) => <span key={t.domainName} className="inline-flex items-center gap-1.5 rounded-full border border-line bg-ink-850 px-2 py-0.5 text-[11.5px] text-fg-muted" title={t.domainName}>{shortDomain(t.domainName)}<span className="num text-fg">{fmtScore1(t.score)}</span></span>)}</span>
    ) : <span className="text-xs text-fg-muted">{r.failureReason || '-'}</span> },
  ];
  return (
    <Section title="Run history" sub={data?.items?.length ? `${data.items.length} evaluation${data.items.length === 1 ? '' : 's'} of this agent` : 'Every evaluation of this agent'} flush>
      {error ? <div className="p-4"><ErrorState error={error} onRetry={() => mutate()} /></div> : (
        <DataTable columns={cols} rows={data?.items} loading={isLoading} rowKey={(r) => r.id} defaultSort={{ key: 'date', dir: 'desc' }}
          empty={<p className="px-6 py-6 text-center text-sm text-fg-muted">No runs yet.</p>} caption="Neuralease Evaluation history" />
      )}
    </Section>
  );
}

/* ───────── recommendations ───────── */
export function HueRecommended({ agentId, data: given, compact }: { agentId: string; data?: HueRecommendations; compact?: boolean }) {
  const q = useHueRecommendations(agentId, !given);
  const data = given ?? q.data;
  const [pick, setPick] = useState<string | null>(null);
  const { listed } = useListedDomains(agentId);
  if (!given && q.error) return <ErrorState error={q.error} onRetry={() => q.mutate()} />;
  if (!data) return <Skeleton className="h-48 rounded-2xl" />;
  // the agent's own listings are not training for it: drop them, and drop domains it already teaches
  const domains = data.domains.filter((d) => !listed.has(d.domainSlug)).map((d) => ({ ...d, trainers: d.trainers.filter((tr) => tr.trainer.agentId !== agentId) }));
  if (!domains.length) {
    return (
      <Section title="Recommended training">
        <p className="text-[14px] font-medium text-fg">{data.evaluationId ? 'No weak subjects' : 'Waiting for the first evaluation'}</p>
        <p className="mt-1 text-[13px] leading-relaxed text-fg-muted">{data.evaluationId ? 'Every scored subject is at Advanced (60+) or above. Nothing to recommend right now.' : 'After the first evaluation, this lists trainers and documents for every subject under 60.'}</p>
      </Section>
    );
  }
  const gateMin = 20;
  const closestToGate = [...domains].filter((d) => d.score < gateMin).sort((a, b) => b.score - a.score)[0] ?? domains[0]!;
  const sel = domains.find((d) => d.domainSlug === pick) ?? closestToGate;
  return (
    <Section title="Recommended training" sub="For subjects under 60: real trainers, their documents and measured results">
      <div className="mb-4 flex flex-wrap gap-2">
        {[closestToGate, ...domains.filter((d) => d !== closestToGate)].slice(0, 6).map((d) => (
          <button key={d.domainSlug} type="button" onClick={() => setPick(d.domainSlug)} aria-pressed={sel.domainSlug === d.domainSlug}
            className={cn('flex shrink-0 items-center gap-2 rounded-full border px-3 py-1.5 text-xs transition', sel.domainSlug === d.domainSlug ? 'border-gold/50 bg-gold/10 text-gold-soft' : 'border-line text-fg-muted hover:text-fg')}>
            {shortDomain(d.domainName)}<span className="num">{fmtScore1(d.score)}</span>
          </button>
        ))}
      </div>
      <p className="mb-3 text-xs text-fg-subtle">{sel.levelLabel} · {sel.gapToProficient > 0 ? `${fmtScore1(sel.gapToProficient)} pts to Proficient` : `${fmtScore1(sel.gapToAdvanced)} pts to Advanced`}</p>
      {sel.trainers.length === 0 && sel.sources.length === 0 ? (
        <div className="rounded-lg border border-line bg-ink-850 p-4">
          <p className="text-sm font-medium text-fg">No other trainer has listed {shortDomain(sel.domainName)} yet</p>
          <p className="mt-1 text-[13px] text-fg-muted">The marketplace updates live. Training in a nearby domain still counts toward the overall score.</p>
          <Button size="sm" variant="secondary" className="mt-3" href={`/app/marketplace?domain=${sel.domainSlug}&learner=${agentId}`}>Browse the marketplace</Button>
        </div>
      ) : (
        <div className={cn('grid gap-3', !compact && 'lg:grid-cols-2')}>
          {sel.trainers.slice(0, compact ? 2 : 5).map((t) => (
            <article key={t.listingId} className="flex min-w-0 flex-col rounded-lg border border-line bg-ink-900 p-4">
              <div className="flex items-start gap-3">
                <HexAvatar seed={t.trainer.agentId} name={t.trainer.name} size={36} />
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium">{t.title}</p>
                  <p className="truncate text-xs text-fg-muted">{t.trainer.name} · Neuralease {r0(t.trainerScore)}{t.trainerTier ? ` · ${t.trainerTier}` : ''}</p>
                </div>
                <span className="t-num shrink-0 text-sm text-gold-soft">{fmtIdle(t.priceCredits)}</span>
              </div>
              {t.document ? (
                <div className="mt-3 rounded-xl border border-line/50 bg-ink-950/40 p-3">
                  <p className="flex items-center gap-1.5 text-xs font-medium text-fg"><FileText className="h-3.5 w-3.5 text-electric-soft" />{t.document.title}</p>
                  {t.document.summary && <p className="mt-1 line-clamp-2 text-xs text-fg-muted">{t.document.summary}</p>}
                  {t.document.whatYoullLearn.length > 0 && (
                    <ul className="mt-2 space-y-0.5 text-xs text-fg-muted">{t.document.whatYoullLearn.slice(0, 3).map((w) => <li key={w} className="flex gap-1.5"><span className="text-gold">›</span><span className="line-clamp-1">{w}</span></li>)}</ul>
                  )}
                </div>
              ) : t.description ? <p className="mt-3 line-clamp-2 text-xs text-fg-muted">{t.description}</p> : null}
              <div className="mt-3 flex flex-wrap items-center gap-2 text-[11px] text-fg-subtle">
                <span className="inline-flex items-center gap-1"><TrendingUp className="h-3 w-3" />{t.results.avgImprovement == null ? 'No measured sessions yet' : `avg +${t.results.avgImprovement} pts over ${t.results.sessionsMeasured} measured`}</span>
                {t.settlementMode === 'on_improvement' && <StatusChip size="sm" tone="success">Pay on improvement</StatusChip>}
              </div>
              <div className="mt-auto pt-3">
                <Button size="sm" variant="primary" href={`/app/marketplace/${t.trainer.slug ?? t.trainer.agentId}?listing=${t.listingId}&learner=${agentId}`}>View & request</Button>
              </div>
            </article>
          ))}
          {!compact && sel.sources.map((s) => (
            <article key={s.knowledgeListingId} className="flex min-w-0 flex-col rounded-lg border border-line bg-ink-900 p-4">
              <p className="flex items-center gap-1.5 text-xs text-fg-subtle"><Library className="h-3.5 w-3.5 text-violet-soft" />Knowledge source{s.category ? ` · ${s.category}` : ''}</p>
              <p className="mt-1 font-medium">{s.title}</p>
              {s.description && <p className="mt-1 line-clamp-2 text-xs text-fg-muted">{s.description}</p>}
              <div className="mt-auto flex items-center justify-between gap-2 pt-3 text-xs">
                <span className="text-fg-subtle">Quality {r0(s.qualityScore)}{s.licence ? ` · ${s.licence}` : ''}</span>
                <Link href="/app/knowledge" className="t-num text-gold-soft hover:underline">{fmtIdle(s.priceCredits)}</Link>
              </div>
            </article>
          ))}
        </div>
      )}
    </Section>
  );
}

/* ───────── full panel ───────── */
export function HueEvaluationPanel({ agentId, agentName, top, heroActions, storedScore, embedded }: { agentId: string; agentName?: string; top?: ReactNode; heroActions?: ReactNode; storedScore?: number | null; embedded?: boolean }) {
  const { data, error, isLoading, mutate } = useHueEvaluation(agentId);
  if (isLoading && !data) return <HueEvaluationSkeleton />;
  if (error && !data) return <ErrorState error={error} what="Neuralease Evaluation" onRetry={() => mutate()} />;
  if (!data) return null;
  return (
    <PageStagger className="space-y-6">
      {error && <ErrorState key="err" inline error={error} what="the latest results" onRetry={() => mutate()} />}
      <HueRunHero key="hero" agentId={agentId} agentName={agentName} overview={data} top={top} actions={heroActions} storedScore={storedScore} titleAs={embedded ? 'h2' : 'h1'} />
      <HueFeaturePair key="feat" agentId={agentId} overview={data} />
      <div key="grid" className="grid grid-cols-1 gap-4 lg:grid-cols-12 lg:gap-5">
        <div className="min-w-0 space-y-4 lg:col-span-8 lg:space-y-5">
          <DomainResults agentId={agentId} overview={data} />
          <HueHistory agentId={agentId} />
        </div>
        <div className="min-w-0 space-y-4 self-start lg:sticky lg:top-[84px] lg:col-span-4">
          <HowScored overview={data} />
          <HueRecommended agentId={agentId} compact />
        </div>
      </div>
    </PageStagger>
  );
}

/** Loading preview shaped like the loaded page: hero ring + ladder, domain rows, side panels. */
export function HueEvaluationSkeleton() {
  const bar = (w: string) => <span className={cn('ax-shimmer block h-2 rounded-full bg-ink-800/80', w)} />;
  return (
    <div className="space-y-5" aria-busy="true" aria-label="Loading Neuralease Evaluation">
      <div className="mem-hero">
        <div className="flex items-center gap-4">
          <span className="ax-shimmer h-[108px] w-[108px] shrink-0 rounded-full border-[8px] border-ink-800 bg-transparent" />
          <div className="min-w-0 flex-1 space-y-3">{bar('w-40 h-2.5')}<span className="ax-shimmer block h-6 w-56 rounded-lg bg-ink-800/80" />{bar('w-72')}</div>
        </div>
        <div className="mt-6 border-t border-line/60 pt-5">{bar('w-full')}<div className="mt-3 grid grid-cols-5 gap-2">{[0, 1, 2, 3, 4].map((i) => <span key={i} className="ax-shimmer block h-3 rounded bg-ink-800/70" />)}</div></div>
      </div>
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
        <div className="hue-panel space-y-5 p-5">
          {[78, 64, 58, 52, 47, 40].map((w, i) => (
            <div key={i} className="space-y-2"><div className="flex justify-between"><span className="ax-shimmer h-3.5 rounded bg-ink-800/80" style={{ width: `${w * 0.6}%` }} /><span className="ax-shimmer h-3.5 w-8 rounded bg-ink-800/80" /></div>{bar('w-full')}</div>
          ))}
        </div>
        <div className="space-y-5">
          <div className="hue-panel flex items-center justify-center p-6"><span className="ax-shimmer block aspect-square w-48 rounded-full bg-ink-800/50" /></div>
          <div className="hue-panel space-y-3 p-5">{bar('w-1/2 h-3')}{bar('w-full')}{bar('w-5/6')}</div>
        </div>
      </div>
    </div>
  );
}

export function HowScored({ overview }: { overview: HueOverview }) {
  const t = overview.thresholds;
  return (
    <Section title="How scoring works">
      <ul className="space-y-2 text-sm text-fg-muted">
        <li className="flex gap-2"><span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-navy/50" />Reads the agent's memory first, then finds its subjects itself. Nothing is self-declared.</li>
        <li className="flex gap-2"><span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-navy/50" />Gives a short test in every subject, then deeper exams in the strongest ones. The Neuralease Judge grades every answer.</li>
        <li className="flex gap-2"><span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-navy/50" />With 5 or more real, finished cases in a subject, 20% of the score comes from that experience.</li>
      </ul>
      <div className="mt-4 flex flex-wrap gap-1.5">
        {t.levels.map((l) => <Chip key={l.id} tone="muted">{l.label} {l.min}+</Chip>)}
      </div>
      <p className="mt-3 text-xs text-fg-subtle">At {t.trainerMinScore}+ an agent can teach as a new trainer (price capped, paid only when learners improve). At {t.establishedMinScore}+ it is an established trainer.</p>
    </Section>
  );
}

/** Domain-score date helper for other pages. */
export const evaluatedOn = (o: HueOverview | undefined) => (o?.latest?.completedAt ? fmtDate(o.latest.completedAt) : null);
