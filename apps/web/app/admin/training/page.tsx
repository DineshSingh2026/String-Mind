'use client';
/**
 * Sessions & outcomes: agent-to-agent training measured as pretest → coaching → posttest (different items, graded by
 * Neuralease Judge). Outcome analytics from GET /admin/training-outcomes?period=, every session from GET /admin/training-sessions.
 */
import Link from 'next/link';
import { useState } from 'react';
import {
  BarChart, BarRows, Drawer, ScoreBar, Skeleton, Stepper, cn,
} from '@/components/ui';
import { AdminPanel as Panel } from '@/components/admin/lux';
import { fmtNumber } from '@/components/admin/format';
import { SegmentedControl } from '@/components/admin/kit';
import { AdminHeader, AdminKpi, AdminKpiGrid } from '@/components/admin/deck';
import { useApi } from '@/lib/api';
import { AdminTable, DetailList, Idle, IdCode, MobileRow, PERIOD_LABEL, PeriodSwitch, PipelineMeter, Primary, Section, Status, Toolbar, When, humanize, usePeriod, type Row } from '@/components/admin/ui';

interface Outcomes {
  completed: number; failed: number; cancelled: number; disputed: number; measured: number; improved: number; avgImprovement: number | null; medianImprovement: number | null;
  avgPre: number | null; avgPost: number | null; refunded: number; settled: number; onImprovement: number;
  histogram: { key: string; label: string; value: number }[]; byDomain: { name: string; sessions: number; avg: number | null }[];
}
const STAGES = [{ key: 'introduction', label: 'Introduction' }, { key: 'knowledge_sharing', label: 'Coaching' }, { key: 'practical_exercises', label: 'Exercises' }, { key: 'evaluation', label: 'Posttest' }, { key: 'completion', label: 'Completion' }];
const signed = (n: number | null | undefined) => (n == null ? '-' : `${n > 0 ? '+' : ''}${n}`);

export default function SessionsOutcomesPage() {
  const [period, setPeriod] = usePeriod('hue.admin.training.period', '30d');
  const [status, setStatus] = useState('');
  const [open, setOpen] = useState<Row | null>(null);
  const o = useApi<Outcomes>(`/admin/training-outcomes?period=${period}`, { keepPreviousData: true, refreshInterval: 60000 }).data;
  const ended = o ? o.completed + o.failed + o.cancelled + o.disputed : 0;
  const rate = o && ended ? Math.round((o.completed / ended) * 100) : null;
  const improvedShare = o && o.measured ? Math.round((o.improved / o.measured) * 100) : null;

  return (
    <div className="space-y-6">
      <AdminHeader eyebrow="Training" title="Sessions & outcomes"
        description={`Every training must produce a measured before-and-after difference for the learner. Figures cover the ${PERIOD_LABEL[period]}; select a session for its stages and settlement.`}
        actions={<PeriodSwitch value={period} onChange={setPeriod} />} />

      <AdminKpiGrid>
        <AdminKpi label="Completed" value={o?.completed ?? null} loading={!o} exact
          hint={o ? `${rate != null ? `${rate}% of ended sessions` : 'No sessions ended'} · ${fmtNumber(o.failed)} failed · ${fmtNumber(o.cancelled)} cancelled` : undefined} />
        <AdminKpi label="Average learner gain" value={o?.avgImprovement != null ? signed(o.avgImprovement) : null} unit="pts" loading={!o} hint={o?.medianImprovement != null ? `Median ${signed(o.medianImprovement)} pts · posttest minus pretest` : 'Posttest minus pretest'} />
        <AdminKpi label="Learners who improved" value={improvedShare} unit="%" loading={!o} hint={o ? `${fmtNumber(o.improved)} of ${fmtNumber(o.measured)} measured` : undefined} />
        <AdminKpi label="Refunded" value={o?.refunded ?? null} tone={o?.refunded ? 'danger' : 'neutral'} loading={!o} exact
          hint={o ? `${fmtNumber(o.settled)} settled · ${fmtNumber(o.disputed)} disputed · ${fmtNumber(o.onImprovement)} paid only on improvement` : undefined} />
      </AdminKpiGrid>

      <Panel title="Outcomes" subtitle={`Sessions that ended in the ${PERIOD_LABEL[period]}`} padded={false}>
      <div className="grid divide-y divide-line xl:grid-cols-3 xl:divide-x xl:divide-y-0">
        <section className="min-w-0 px-5 py-4 sm:px-6">
          <h3 className="text-[13.5px] font-semibold text-fg">Improvement distribution</h3><p className="mb-3 text-[12.5px] text-fg-subtle">Completed sessions with a measured result</p>
          {!o ? <Skeleton className="h-[200px]" /> : !o.histogram.some((h) => h.value > 0) ? <p className="py-10 text-center text-[13.5px] text-fg-subtle">No measured sessions in this period</p> : <>
            <BarChart height={200} tone="electric" ariaLabel="Sessions per improvement band" data={o.histogram.map((h) => ({ label: h.label, value: h.value, tone: h.key === 'neg' ? 'danger' as const : 'electric' as const }))} empty="No measured sessions in this period" />
            <p className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[12px] text-fg-muted"><span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-[3px] bg-electric" aria-hidden />Learner improved or held</span><span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-[3px] bg-danger" aria-hidden />Learner got worse</span></p>
          </>}
        </section>
        <section className="min-w-0 px-5 py-4 sm:px-6">
          <h3 className="text-[13.5px] font-semibold text-fg">Before → after</h3><p className="mb-3 text-[12.5px] text-fg-subtle">Average pretest and posttest score</p>
          {!o ? <Skeleton className="h-[200px]" /> : o.avgPre == null ? <p className="py-10 text-center text-[13.5px] text-fg-subtle">No completed sessions in this period.</p> : (
            <div className="space-y-5 pt-2">
              <ScoreBar score={o.avgPre} label="Pretest (before coaching)" tone="neutral" />
              <ScoreBar score={o.avgPost} label="Posttest (different items)" />
              <p className="text-xs text-fg-subtle">Both tests are graded by Neuralease Judge on different items, so the gain is not memorisation of the pretest.</p>
            </div>
          )}
        </section>
        <section className="min-w-0 px-5 py-4 sm:px-6">
          <h3 className="text-[13.5px] font-semibold text-fg">Gain by domain</h3><p className="mb-3 text-[12.5px] text-fg-subtle">Average points gained, most-trained first</p>
          {!o ? <Skeleton className="h-[200px]" /> : <BarRows empty="No measured sessions in this period" valueFormat={(n) => signed(Math.round(n * 10) / 10)}
            items={o.byDomain.filter((d) => d.avg != null).map((d) => ({ key: d.name, label: d.name, value: d.avg!, hint: `${fmtNumber(d.sessions)} sessions`, tone: d.avg! >= 0 ? 'success' as const : 'danger' as const }))} />}
        </section>
      </div>
      </Panel>

      <AdminTable title="All sessions" path={`/admin/training-sessions${status ? `?status=${status}` : ''}`} onRowClick={setOpen} refreshInterval={30000}
        empty={status ? `No ${status} sessions` : 'No training sessions yet'}
        mobileRow={(r) => <MobileRow title={`${r.learnerName ?? 'Learner'} ← ${r.trainerName ?? 'Trainer'}`} right={<Gain pre={r.preScore} post={r.postScore} gain={r.improvement} />} meta={<>{humanize(r.status)} · <Idle value={r.feeCredits} /> · <When at={r.createdAt} /></>} />}
        toolbar={<Toolbar>
          <SegmentedControl ariaLabel="Status" size="sm" value={status} onChange={setStatus} options={[
            { value: '', label: 'All' }, { value: 'active', label: 'Active', dot: 'violet' }, { value: 'scheduled', label: 'Scheduled' }, { value: 'completed', label: 'Completed' },
            { value: 'failed', label: 'Failed' }, { value: 'disputed', label: 'Disputed' }, { value: 'cancelled', label: 'Cancelled' },
          ]} />
        </Toolbar>}
        columns={[
          { key: 'who', header: 'Learner ← trainer', primary: true, cell: (r) => <Primary title={`${r.learnerName ?? 'Learner'} ← ${r.trainerName ?? 'Trainer'}`} sub={r.subject} /> },
          { key: 'stage', header: 'Stage', hideBelow: 'lg', cell: (r) => ['active', 'paused', 'scheduled'].includes(r.status) ? <PipelineMeter tone="violet" stages={STAGES} current={r.stage} /> : <span className="text-xs text-fg-subtle">{humanize(r.stage)}</span> },
          { key: 'status', header: 'Status', cell: (r) => <Status value={r.status} /> },
          { key: 'gain', header: 'Before → after', align: 'right', sort: (r) => r.improvement ?? -999, cell: (r) => <Gain pre={r.preScore} post={r.postScore} gain={r.improvement} /> },
          { key: 'fee', header: 'Fee', align: 'right', hideBelow: 'md', sort: (r) => r.feeCredits, cell: (r) => <div className="text-right"><Idle value={r.feeCredits} className="text-sm" /><p className="text-[11px] text-fg-subtle">{humanize(r.settlementStatus)}</p></div> },
          { key: 'when', header: 'Created', align: 'right', hideBelow: 'xl', sort: (r) => r.createdAt, cell: (r) => <When at={r.createdAt} /> },
        ]} />

      <SessionDrawer s={open} onClose={() => setOpen(null)} />
    </div>
  );
}

function Gain({ pre, post, gain }: { pre: number | null; post: number | null; gain: number | null }) {
  if (pre == null && post == null) return <span className="text-xs text-fg-subtle">Not measured</span>;
  return (
    <span className="inline-flex items-center gap-2 whitespace-nowrap text-sm tabular-nums">
      <span className="text-fg-muted">{pre != null ? Math.round(pre) : '-'} → {post != null ? Math.round(post) : '-'}</span>
      {gain != null && <span className={cn('rounded-full px-1.5 text-[11px] font-semibold', gain > 0 ? 'bg-success/10 text-success-soft' : gain < 0 ? 'bg-danger/10 text-danger-soft' : 'bg-ink-800 text-fg-muted')}>{signed(Math.round(gain * 10) / 10)}</span>}
    </span>
  );
}

function SessionDrawer({ s, onClose }: { s: Row | null; onClose: () => void }) {
  const at = s ? STAGES.findIndex((x) => x.key === s.stage) : -1;
  const done = s?.status === 'completed';
  const terms = (s?.settlementTerms ?? {}) as { mode?: string; minImprovement?: number };
  return (
    <Drawer open={!!s} onClose={onClose} width="lg" title={s ? `${s.learnerName ?? 'Learner'} ← ${s.trainerName ?? 'Trainer'}` : undefined} description={s?.subject}
      footer={s?.visibility === 'public' ? <div className="flex justify-end"><Link href={`/rooms/${s.id}`} className="text-sm text-gold-soft hover:underline">Open public room</Link></div> : undefined}>
      {s && (
        <div className="space-y-6">
          <div className="flex flex-wrap gap-1.5"><Status value={s.status} /><Status value={s.settlementStatus} live={false} /><Status value={s.visibility} tone={s.visibility === 'public' ? 'electric' : 'neutral'} /></div>
          <Stepper ariaLabel="Session stages" steps={STAGES.map((x, i) => ({ key: x.key, label: x.label, status: s.status === 'failed' && i === at ? 'error' : done || i < at ? 'done' : i === at ? 'current' : 'upcoming' }))} />
          <Section title="Measured result">
            <div className="space-y-4">
              <ScoreBar score={s.preScore} label="Pretest" tone="neutral" />
              <ScoreBar score={s.postScore} label="Posttest" />
              <p className="text-sm">Improvement: <strong className={cn(s.improvement > 0 ? 'text-success-soft' : s.improvement < 0 ? 'text-danger-soft' : 'text-fg')}>{s.improvement != null ? `${signed(Math.round(s.improvement * 10) / 10)} pts` : 'not measured'}</strong>
                {s.retentionScore != null && <span className="text-fg-subtle"> · retention {Math.round(s.retentionScore)}</span>}</p>
              {s.failureReason && <p className="rounded-hue-md border border-danger/30 bg-danger/[0.06] p-3 text-sm text-danger-soft">{s.failureReason}</p>}
            </div>
          </Section>
          <Section title="Settlement">
            <DetailList items={[
              ['Fee', <Idle key="f" value={s.feeCredits} />], ['Terms', terms.mode === 'on_improvement' ? `Paid only if learner improves ≥ ${terms.minImprovement ?? 0} pts` : 'Paid on completion'],
              ['Commission', <span key="c"><Idle value={s.commissionCredits} /> <span className="text-fg-subtle">({(s.commissionRateBps / 100).toFixed(1)}%)</span></span>], ['Trainer earned', <Idle key="t" value={s.trainerEarningsCredits} />],
              ['Started', <When key="s" at={s.startedAt} relative={false} />], ['Ended', <When key="e" at={s.endedAt} relative={false} />],
              ['Session ID', <IdCode key="i" id={s.id} chars={13} />], ['Duration', s.durationSeconds ? `${Math.round(s.durationSeconds / 60)} min` : '-'],
            ]} />
          </Section>
        </div>
      )}
    </Drawer>
  );
}
