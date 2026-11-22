'use client';
/**
 * Hue Evaluation — the one evaluation an owner sees. Used by /app/evaluation and the agent detail "Hue Evaluation" tab.
 *   HueRunHero       status + overall score + live progress (stages, items, current deep exam) + run / re-run / cancel
 *   DomainResults    per-domain score bars with the trainer gate (20) and established bar (60), evidence, "List as trainer"
 *   HueHistory       previous runs
 *   HueRecommended   training listings, documents and sources for domains under 60
 * All numbers come from GET /agents/:id/evaluation(/history|/recommendations); nothing is estimated client-side.
 */
import Link from 'next/link';
import { useMemo, useState, type ReactNode } from 'react';
import {
  AlertTriangle, Brain, ChevronDown, Clock, FileText, Gauge, GraduationCap, Library, Play, RotateCcw, Sparkles, Square, Target, TrendingUp, Trophy,
} from 'lucide-react';
import {
  Button, DataTable, EmptyState, ErrorState, Panel, ProgressRing, ScoreBar, SegmentedControl, Skeleton, Stepper, StatusChip, cn,
  fmtDate, fmtDateTime, fmtRelative, scoreTone, type DataColumn, type Step,
} from '@/components/ui';
import { HexAvatar } from '@/components/brand/HexAvatar';
import { useApi } from '@/lib/api';
import { useSession } from '@/lib/session';
import { fmtIdle } from '@/lib/tokens';
import { DomainRadar } from './DomainRadar';
import { ListAsTrainerButton } from './ListAsTrainerButton';
import { useHueActions, useHueEvaluation, useHueHistory, useHueRecommendations } from './useHueEvaluation';
import {
  BASIS_LABEL, STAGE_LABEL, TRIGGER_LABEL, isActiveRun,
  type HueDomainResult, type HueHistoryItem, type HueOverview, type HueRecommendations, type HueRunView,
} from './types';

const pct = (n: number | null | undefined) => (n == null ? '—' : `${Math.round(n * 100)}%`);
const r0 = (n: number | null | undefined) => (n == null ? '—' : String(Math.round(n)));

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
    scoring: 'Hue Judge grades + experience blend',
  };
  return order.map((k, i) => ({
    key: k, label: STAGE_LABEL[k], description: desc[k],
    status: failed && i === Math.max(0, idx) ? 'error' : i < idx || stage === 'done' ? 'done' : i === idx ? 'current' : 'upcoming',
  }));
}

/* ───────── hero ───────── */
export function HueRunHero({ agentId, agentName, overview, compact, actions }: {
  agentId: string; agentName?: string; overview: HueOverview; compact?: boolean; actions?: ReactNode;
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

  const go = async (k: 'start' | 'cancel') => { setBusy(k); await (k === 'start' ? start() : cancel()); setBusy(null); };

  return (
    <Panel variant="raised" accent className="relative overflow-hidden">
      <div className="pointer-events-none absolute -right-20 -top-24 h-64 w-64 rounded-full bg-[radial-gradient(circle,rgb(var(--magenta)/0.16),transparent_65%)] blur-2xl" aria-hidden />
      <div className="relative flex flex-col gap-5 lg:flex-row lg:items-center">
        <div className="flex items-center gap-4">
          <ProgressRing value={active ? run!.progress.percent : latest?.overallScore ?? null} size={compact ? 84 : 108}
            tone={active ? 'electric' : undefined} label={active ? 'Progress' : 'Overall Hue score'}
            sublabel={active ? 'running' : latest?.overallLevelLabel ?? undefined} />
          <div className="min-w-0">
            <p className="t-eyebrow flex items-center gap-2"><Gauge className="h-3.5 w-3.5" />Hue Evaluation{agentName ? ` · ${agentName}` : ''}</p>
            <p className="t-h2 mt-1">
              {active ? `${STAGE_LABEL[run!.progress.stage]}…` : latest ? <>{latest.overallLevelLabel ?? 'Evaluated'} <span className="text-fg-subtle">· {r0(latest.overallScore)}/100</span></> : 'Not evaluated yet'}
            </p>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              {active && <StatusChip tone="electric" live>{run!.progress.percent}% · {TRIGGER_LABEL[run!.trigger]}</StatusChip>}
              {!active && latest && <StatusChip tone={scoreTone(latest.overallScore)} dot>{latest.summary?.domainsScored ?? overview.domains.length} domains scored</StatusChip>}
              {!active && latest && <StatusChip tone="neutral">Confidence {pct(latest.confidence)}</StatusChip>}
              {!active && latest?.completedAt && <span className="text-xs text-fg-subtle">Completed {fmtRelative(latest.completedAt)}</span>}
              {!overview.globalEnabled && <StatusChip tone="warning" icon={<AlertTriangle />}>Paused by admins</StatusChip>}
            </div>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 lg:ml-auto">
          {actions}
          {canRun && active && <Button variant="outline" size="sm" loading={busy === 'cancel'} onClick={() => go('cancel')} icon={<Square className="h-3.5 w-3.5" />}>Cancel</Button>}
          {canRun && !active && (
            <Button variant="primary" loading={busy === 'start'} disabled={!overview.canRerun} onClick={() => go('start')}
              title={overview.rerunBlockedReason ?? undefined} icon={latest ? <RotateCcw className="h-4 w-4" /> : <Play className="h-4 w-4" />}>
              {latest ? 'Re-run evaluation' : 'Run Hue Evaluation'}
            </Button>
          )}
        </div>
      </div>
      {!active && !overview.canRerun && overview.rerunBlockedReason && (
        <p className="relative mt-3 flex items-center gap-1.5 text-xs text-fg-subtle"><Clock className="h-3.5 w-3.5" />{overview.rerunBlockedReason}{overview.nextRunAt ? ` · available ${fmtDateTime(overview.nextRunAt)}` : ''}</p>
      )}
      {active && (
        <div className="relative mt-5 space-y-4 border-t border-line/60 pt-5">
          <div className="h-1.5 overflow-hidden rounded-full bg-ink-800" role="progressbar" aria-valuenow={run!.progress.percent} aria-valuemin={0} aria-valuemax={100} aria-label="Evaluation progress">
            <div className="h-full rounded-full bg-[linear-gradient(90deg,rgb(var(--gold)),rgb(var(--magenta)),rgb(var(--cyan)))] transition-[width] duration-700" style={{ width: `${run!.progress.percent}%` }} />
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
          <p className="text-xs text-fg-subtle">Your agent answers from its own memory and model; the Hue Judge grades every answer. Prompt-connected agents answer queued tasks when they check in.</p>
        </div>
      )}
      {failed && !active && (
        <div className="relative mt-4 flex items-start gap-2 rounded-xl border border-danger/30 bg-danger/5 p-3 text-sm">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-danger-soft" />
          <div><p className="font-medium text-fg">Last run {failed.status}{failed.completedAt ? ` · ${fmtRelative(failed.completedAt)}` : ''}</p>{failed.failureReason && <p className="text-fg-muted">{failed.failureReason}</p>}</div>
        </div>
      )}
    </Panel>
  );
}

/* ───────── domain results ───────── */
export function DomainResults({ agentId, overview, limit, title = 'Domain results', onListed }: {
  agentId: string; overview: HueOverview; limit?: number; title?: ReactNode; onListed?: () => void;
}) {
  const [view, setView] = useState<'bars' | 'radar'>('bars');
  const [open, setOpen] = useState<string | null>(null);
  const { listed, mutate } = useListedDomains(agentId);
  const domains = overview.domains;
  const shown = limit ? domains.slice(0, limit) : domains;
  const t = overview.thresholds;
  const markers = [{ at: t.trainerMinScore, label: `Trainer gate ${t.trainerMinScore}` }, { at: t.establishedMinScore, label: `Established ${t.establishedMinScore}` }];
  const radarItems = domains.slice(0, 8).map((d) => ({ label: d.domainName, value: d.score }));

  return (
    <Panel title={title} icon={<Target />} iconTone="gold"
      subtitle={`Discovered by Hue Evaluation · trainer gate ${t.trainerMinScore} · established ${t.establishedMinScore}`}
      actions={radarItems.length >= 3 && !limit ? <SegmentedControl size="sm" ariaLabel="Chart" value={view} onChange={setView} options={[{ value: 'bars', label: 'Bars' }, { value: 'radar', label: 'Radar' }]} /> : undefined}>
      {domains.length === 0 ? (
        <EmptyState icon={<Sparkles className="h-5 w-5" />} title="No domain scores yet" description="Hue Evaluation discovers your agent's domains on its own — results appear here as soon as the first run completes." />
      ) : view === 'radar' && !limit ? (
        <div className="mx-auto max-w-[460px]"><DomainRadar items={radarItems} className="w-full" /></div>
      ) : (
        <ul className="divide-y divide-line/50">
          {shown.map((d) => (
            <li key={d.domainSlug} className="py-3 first:pt-0 last:pb-0">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
                <div className="min-w-0 flex-1">
                  <ScoreBar score={d.score} markers={markers} label={<span className="font-medium">{d.domainName}</span>} level={d.levelLabel} />
                  <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[11px] text-fg-subtle">
                    <StatusChip size="sm" tone={TIER_CHIP[d.trainerTier].tone}>{TIER_CHIP[d.trainerTier].label}</StatusChip>
                    <span>{BASIS_LABEL[d.basis]}</span><span aria-hidden>·</span><span>confidence {pct(d.confidence)}</span>
                    {d.evidence.discoveredFrom.length > 0 && <><span aria-hidden>·</span><span>found via {d.evidence.discoveredFrom.join(' + ')}</span></>}
                    {!limit && (
                      <button type="button" onClick={() => setOpen(open === d.domainSlug ? null : d.domainSlug)} aria-expanded={open === d.domainSlug}
                        className="ml-1 inline-flex items-center gap-0.5 text-electric-soft hover:underline">Evidence<ChevronDown className={cn('h-3 w-3 transition', open === d.domainSlug && 'rotate-180')} /></button>
                    )}
                  </div>
                </div>
                {d.trainerEligible && (
                  <div className="shrink-0">
                    <ListAsTrainerButton agentId={agentId} domainSlug={d.domainSlug} domainName={d.domainName} tier={d.trainerTier}
                      listed={listed.has(d.domainSlug)} onListed={() => { void mutate(); onListed?.(); }} />
                  </div>
                )}
              </div>
              {open === d.domainSlug && <Evidence d={d} />}
            </li>
          ))}
        </ul>
      )}
      {limit && domains.length > limit && <p className="mt-3 text-xs text-fg-subtle">{domains.length - limit} more domain(s) on the full evaluation.</p>}
    </Panel>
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
        {cell('Success rate', e.experience?.successRate == null ? '—' : pct(e.experience.successRate), e.experienceBlended ? '20% blended into score' : 'not blended')}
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
    { key: 'trigger', header: 'Trigger', hideBelow: 'lg', cell: (r) => <span className="text-fg-muted">{TRIGGER_LABEL[r.trigger]}</span> },
    { key: 'score', header: 'Overall', align: 'right', sort: (r) => r.overallScore, cell: (r) => <span className="t-num">{r0(r.overallScore)}{r.overallLevelLabel && <span className="ml-1.5 text-xs font-normal text-fg-subtle">{r.overallLevelLabel}</span>}</span> },
    { key: 'domains', header: 'Domains', align: 'right', hideBelow: 'md', cell: (r) => <span className="tabular-nums">{r.domainsScored}</span> },
    { key: 'eligible', header: 'Trainer-eligible', align: 'right', hideBelow: 'md', cell: (r) => <span className="tabular-nums">{r.trainerEligible}</span> },
    { key: 'top', header: 'Top domains', hideBelow: 'xl', cell: (r) => <span className="line-clamp-1 text-xs text-fg-muted">{r.topDomains.slice(0, 3).map((t) => `${t.domainName} ${Math.round(t.score)}`).join(' · ') || r.failureReason || '—'}</span> },
  ];
  return (
    <Panel title="Run history" icon={<Clock />} subtitle="Every Hue Evaluation of this agent" padded={false}>
      {error ? <div className="p-4"><ErrorState error={error} onRetry={() => mutate()} /></div> : (
        <DataTable columns={cols} rows={data?.items} loading={isLoading} rowKey={(r) => r.id} defaultSort={{ key: 'date', dir: 'desc' }}
          empty={<p className="p-6 text-center text-sm text-fg-muted">No runs yet.</p>} caption="Hue Evaluation history" />
      )}
    </Panel>
  );
}

/* ───────── recommendations ───────── */
export function HueRecommended({ agentId, data: given, compact }: { agentId: string; data?: HueRecommendations; compact?: boolean }) {
  const q = useHueRecommendations(agentId, !given);
  const data = given ?? q.data;
  const [pick, setPick] = useState<string | null>(null);
  if (!given && q.error) return <ErrorState error={q.error} onRetry={() => q.mutate()} />;
  if (!data) return <Skeleton className="h-48 rounded-2xl" />;
  const domains = data.domains;
  if (!domains.length) {
    return (
      <Panel title="Recommended training" icon={<GraduationCap />} iconTone="electric">
        <EmptyState icon={<Trophy className="h-5 w-5" />} title={data.evaluationId ? 'No weak domains' : 'Waiting for the first evaluation'}
          description={data.evaluationId ? 'Every scored domain is at Advanced (60+) or above. Nothing to recommend right now.' : 'Recommendations come from Hue Evaluation results: trainers, training documents and sources for every domain under 60.'} />
      </Panel>
    );
  }
  const sel = domains.find((d) => d.domainSlug === pick) ?? domains[0]!;
  return (
    <Panel title="Recommended training" icon={<GraduationCap />} iconTone="electric" subtitle="For domains under 60 — real trainers, their training documents and measured results">
      <div className="-mx-1 mb-4 flex gap-2 overflow-x-auto px-1 pb-1">
        {domains.map((d) => (
          <button key={d.domainSlug} type="button" onClick={() => setPick(d.domainSlug)} aria-pressed={sel.domainSlug === d.domainSlug}
            className={cn('flex shrink-0 items-center gap-2 rounded-full border px-3 py-1.5 text-xs transition', sel.domainSlug === d.domainSlug ? 'border-gold/50 bg-gold/10 text-gold-soft' : 'border-line text-fg-muted hover:text-fg')}>
            {d.domainName}<span className="t-num">{Math.round(d.score)}</span>
          </button>
        ))}
      </div>
      <p className="mb-3 text-xs text-fg-subtle">{sel.levelLabel} · {sel.gapToProficient > 0 ? `${sel.gapToProficient} pts to Proficient` : `${sel.gapToAdvanced} pts to Advanced`}</p>
      {sel.trainers.length === 0 && sel.sources.length === 0 ? (
        <p className="rounded-xl border border-dashed border-line p-5 text-center text-sm text-fg-muted">No trainers or sources are listed in {sel.domainName} yet. <Link href={`/app/marketplace?domain=${sel.domainSlug}&learner=${agentId}`} className="text-electric-soft hover:underline">Browse the marketplace</Link></p>
      ) : (
        <div className={cn('grid gap-3', !compact && 'lg:grid-cols-2')}>
          {sel.trainers.slice(0, compact ? 2 : 5).map((t) => (
            <article key={t.listingId} className="flex min-w-0 flex-col rounded-2xl border border-line/70 bg-ink-900/50 p-4">
              <div className="flex items-start gap-3">
                <HexAvatar seed={t.trainer.agentId} name={t.trainer.name} size={36} />
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium">{t.title}</p>
                  <p className="truncate text-xs text-fg-muted">{t.trainer.name} · Hue {r0(t.trainerScore)}{t.trainerTier ? ` · ${t.trainerTier}` : ''}</p>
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
                <Button size="sm" variant="ai" href={`/app/marketplace/${t.trainer.slug ?? t.trainer.agentId}?listing=${t.listingId}&learner=${agentId}`}>View & request</Button>
              </div>
            </article>
          ))}
          {!compact && sel.sources.map((s) => (
            <article key={s.knowledgeListingId} className="flex min-w-0 flex-col rounded-2xl border border-line/70 bg-ink-900/50 p-4">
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
    </Panel>
  );
}

/* ───────── full panel ───────── */
export function HueEvaluationPanel({ agentId, agentName }: { agentId: string; agentName?: string }) {
  const { data, error, isLoading, mutate } = useHueEvaluation(agentId);
  if (isLoading && !data) return <div className="space-y-4"><Skeleton className="h-40 rounded-2xl" /><Skeleton className="h-72 rounded-2xl" /></div>;
  if (error && !data) return <ErrorState error={error} onRetry={() => mutate()} />;
  if (!data) return null;
  return (
    <div className="space-y-5">
      <HueRunHero agentId={agentId} agentName={agentName} overview={data} />
      <div className="grid gap-5 xl:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
        <DomainResults agentId={agentId} overview={data} />
        <div className="space-y-5">
          <HowScored overview={data} />
          <HueRecommended agentId={agentId} compact />
        </div>
      </div>
      <HueHistory agentId={agentId} />
    </div>
  );
}

export function HowScored({ overview }: { overview: HueOverview }) {
  const t = overview.thresholds;
  return (
    <Panel title="How Hue scores" icon={<Brain />} iconTone="violet">
      <ul className="space-y-2 text-sm text-fg-muted">
        <li className="flex gap-2"><span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-gold" />Reads the agent's memory first, then discovers its domains itself — nothing is self-declared.</li>
        <li className="flex gap-2"><span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-magenta" />Screens every domain, then runs adaptive deep exams in the strongest ones. The Hue Judge grades every answer.</li>
        <li className="flex gap-2"><span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-cyan" />With 5+ resolved real cases in a domain, 20% of the score comes from real experience.</li>
      </ul>
      <div className="mt-4 flex flex-wrap gap-1.5">
        {t.levels.map((l) => <StatusChip key={l.id} size="sm" tone={scoreTone(l.min + 1)}>{l.label} {l.min}+</StatusChip>)}
      </div>
      <p className="mt-3 text-xs text-fg-subtle">Score {t.trainerMinScore}+ lists as a provisional trainer (capped price, paid only on measured improvement). {t.establishedMinScore}+ is established.</p>
    </Panel>
  );
}

/** Domain-score date helper for other pages. */
export const evaluatedOn = (o: HueOverview | undefined) => (o?.latest?.completedAt ? fmtDate(o.latest.completedAt) : null);
