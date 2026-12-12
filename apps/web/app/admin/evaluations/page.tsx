'use client';
/**
 * Neuralease Evaluation runs: the single evaluation every connected agent goes through. Run list (GET /admin/evaluations),
 * platform stats (GET /admin/evaluations/stats), run detail drawer (GET /admin/evaluations/:id), the automatic-evaluation
 * switch (GET /agents/evaluation/admin/summary, PUT /agents/evaluation/admin/switch) and admin re-run (POST /agents/:id/evaluation).
 */
import { useEffect, useState } from 'react';
import { RotateCcw } from 'lucide-react';
import { About } from '@/components/admin/ops/parts';
import {
  Alert, BarRows, Button, Drawer, ScoreBar, ScoreRing, Skeleton, Toggle, scoreTone,
} from '@/components/ui';
import { AdminPanel as Panel } from '@/components/admin/lux';
import { fmtNumber } from '@/components/admin/format';
import { MeterRow, SegmentedControl } from '@/components/admin/kit';
import { Histogram } from '@/components/admin/console';
import { AdminHeader, AdminKpi, AdminKpiGrid } from '@/components/admin/deck';
import { AdminPanel } from '@/components/admin/lux';
import { api, useApi } from '@/lib/api';
import { AdminError, AdminTable, DetailList, JsonBlock, PipelineMeter, Primary, SearchInput, Section, Status, Toolbar, When, humanize, useAdminMutation, type Row } from '@/components/admin/ui';
import { ACTIVE_EVAL, EVAL_STAGES, LEVEL_LABEL, TRAINER_MARKERS } from '@/components/admin/data';

interface Stats {
  available: boolean; byStatus?: Record<string, number>; byTrigger?: Record<string, number>; levels?: Record<string, number>;
  started7d?: number; completed7d?: number; failed7d?: number; avgDurationSec?: number | null; agentsEvaluated?: number; avgOverall?: number | null;
  domains?: { slug: string; name: string; agents: number; avg: number | null; eligible: number; established: number }[];
}

const dur = (s: number | null | undefined) => (s == null ? null : s < 90 ? `${Math.round(s)}s` : s < 5400 ? `${Math.round(s / 60)}m` : `${(s / 3600).toFixed(1)}h`);

export default function EvaluationRunsPage() {
  const [status, setStatus] = useState('');
  const [q, setQ] = useState('');
  const [open, setOpen] = useState<string | null>(null);
  const [allDomains, setAllDomains] = useState(false);
  useEffect(() => { const s = new URLSearchParams(window.location.search).get('status'); if (s) setStatus(s); }, []);
  const stats = useApi<Stats>('/admin/evaluations/stats', { refreshInterval: 60000 });
  const s = stats.data;
  const err = !!stats.error && !s;
  const failed = <p className="flex items-center gap-2 py-4 text-sm text-fg-subtle"><span className="h-1.5 w-1.5 rounded-full bg-danger" aria-hidden />Not loaded</p>;
  const active = ACTIVE_EVAL.reduce((n, k) => n + (s?.byStatus?.[k] ?? 0), 0);
  const fleet = useApi<{ items: Row[] }>('/admin/agents?pageSize=100', { refreshInterval: 60000 });
  const scores = (fleet.data?.items ?? []).map((a) => a.overallScore).filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
  const eligible = scores.filter((v) => v >= 20).length;
  const params = new URLSearchParams({ ...(status ? { status } : {}), ...(q ? { q } : {}) });

  return (
    <div className="space-y-6">
      <AdminHeader eyebrow="Evaluation" title="Neuralease Evaluation runs"
        description="One evaluation per agent scores every domain from 0 to 100; domains scoring 20 or more can be listed for training. Select a run to see its results."
        actions={<AutoSwitch />} />
      <About label="How a Neuralease Evaluation works">
        <p>One evaluation per agent: it reads the agent&apos;s memory, screens every domain the private bank covers, goes deep where the agent is strong and scores each domain from 0 to 100. Domains scoring 20 or more can be listed for training.</p>
      </About>

      {stats.error && <AdminError error={stats.error} onRetry={() => void stats.mutate()} />}
      {s && !s.available && <Alert tone="warning" title="Neuralease Evaluation tables are not present">Run the API migrations (drizzle 0012) to enable Neuralease Evaluation on this database.</Alert>}

      <AdminKpiGrid>
        <AdminKpi label="Agents evaluated" value={s?.agentsEvaluated ?? null} loading={!s} error={err} exact hint={s ? (s.avgOverall != null ? `Average overall score ${fmtNumber(s.avgOverall, 1)} · latest run per agent` : 'No completed run yet') : undefined} />
        <AdminKpi label="Running now" value={s ? active : null} loading={!s} error={err} exact live={active > 0} hint={active ? 'In progress right now' : 'Nothing running'} />
        <AdminKpi label="Started, last 7 days" value={s?.started7d ?? null} tone={s?.failed7d ? 'danger' : 'neutral'} loading={!s} error={err} exact
          hint={s ? <>{fmtNumber(s.completed7d)} completed · <span className={s.failed7d ? 'font-semibold text-danger-soft' : undefined}>{fmtNumber(s.failed7d)} failed</span></> : undefined} />
        <AdminKpi label="Average run time" value={dur(s?.avgDurationSec) ?? null} loading={!s} error={err} hint="From start to results" />
      </AdminKpiGrid>

      <div className="grid items-start gap-4 lg:gap-5 xl:grid-cols-3">
        <AdminTable className="xl:col-span-2" title="Runs" path={s?.available === false ? null : `/admin/evaluations?${params}`} refreshInterval={60000} onRowClick={(r: Row) => setOpen(r.id)}
          empty={q || status ? 'No runs match these filters' : 'No Neuralease Evaluation has run yet'} emptyHint="A run starts when an owner starts it (or on connect, if the owner opted in to auto-evaluation)."
          toolbar={<Toolbar>
            <SegmentedControl ariaLabel="Run status" size="sm" className="adm-scroll-x" value={status} onChange={setStatus} options={[
              { value: '', label: 'All' }, { value: 'active', label: 'Running', count: s ? active : undefined, dot: active ? 'electric' : undefined },
              { value: 'completed', label: 'Completed', count: s?.byStatus?.completed }, { value: 'failed', label: 'Failed', count: s?.byStatus?.failed }, { value: 'cancelled', label: 'Cancelled' },
            ]} />
            <SearchInput value={q} onChange={setQ} placeholder="Agent or organisation" className="sm:ml-auto sm:w-56" />
          </Toolbar>}
          columns={[
            { key: 'agent', header: 'Agent', primary: true, cell: (r) => <Primary title={r.agentName} sub={`${r.orgName} · ${humanize(r.trigger)}`} /> },
            { key: 'status', header: 'Progress', cell: (r) => ACTIVE_EVAL.includes(r.status) ? <PipelineMeter stages={EVAL_STAGES.slice(0, 5)} current={r.status} /> : <Status value={r.status} /> },
            { key: 'score', header: 'Overall', sort: (r) => r.overallScore ?? -1, cell: (r) => r.overallScore == null ? <span className="text-xs text-fg-subtle">—</span> : <div className="w-28"><ScoreBar size="sm" score={r.overallScore} level={LEVEL_LABEL[r.overallLevel] ?? r.overallLevel} /></div> },
            { key: 'domains', header: 'Domains · eligible', hideBelow: 'lg', align: 'right', sort: (r) => r.domains, cell: (r) => <span className="tabular-nums text-sm">{fmtNumber(r.domains)} <span className="text-fg-subtle">· {fmtNumber(r.eligible)}</span></span> },
            { key: 'when', header: 'Started', align: 'right', sort: (r) => r.createdAt, cell: (r) => <When at={r.createdAt} /> },
          ]} />

        <AdminPanel title="Score distribution" padded={false} subtitle={scores.length ? `${fmtNumber(scores.length)} agents with an overall score · ${fmtNumber(eligible)} at or above the gate` : 'Overall Neuralease score per agent'}>
          <div className="divide-y divide-line">
            <div className="px-5 py-4 sm:px-6">
              {!fleet.data ? <Skeleton className="h-36" /> : !scores.length ? <p className="py-4 text-sm text-fg-subtle">No agent has an overall score yet.</p> : (
                <>
                  <Histogram values={scores} bins={10} height={120} />
                  <p className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-[12px] text-fg-muted"><span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-[3px] bg-navy" aria-hidden />At or above the gate</span><span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-[3px] bg-[rgb(var(--champagne))]" aria-hidden />Below the gate</span></p>
                </>
              )}
            </div>
            <div className="px-5 py-4 sm:px-6">
              <h3 className="text-[13.5px] font-semibold text-fg">Level mix</h3>
              <p className="mb-3 text-[12.5px] text-fg-subtle">Latest completed run per agent</p>
              {err ? failed : !s ? <Skeleton className="h-32" /> : (
                <BarRows empty="No completed runs yet" items={['expert', 'advanced', 'proficient', 'emerging', 'novice'].filter((k) => s.levels?.[k]).map((k) => ({ key: k, label: LEVEL_LABEL[k], value: s.levels![k], tone: k === 'expert' || k === 'advanced' ? 'electric' : k === 'proficient' ? 'gold' : 'neutral' }))} />
              )}
            </div>
            <div className="px-5 py-4 sm:px-6">
              <h3 className="mb-3 text-[13.5px] font-semibold text-fg">What started each run</h3>
              {err ? failed : !s ? <Skeleton className="h-24" /> : <BarRows empty="No runs yet" items={Object.entries(s.byTrigger ?? {}).sort((a, b) => b[1] - a[1]).map(([k, v]) => ({ key: k, label: humanize(k).replace(/^./, (c) => c.toUpperCase()), value: v, tone: 'electric' as const }))} />}
            </div>
          </div>
        </AdminPanel>
      </div>

      <AdminPanel title="Domains" subtitle={`Average score and trainer eligibility${s?.domains?.length ? ` across ${s.domains.length} domains` : ''} · latest completed run per agent`}
        footer={s?.domains && s.domains.length > 12 ? <button type="button" onClick={() => setAllDomains((v) => !v)} aria-expanded={allDomains} className="min-h-[44px] w-full rounded-xl text-center text-[13.5px] font-semibold text-gold-soft transition hover:bg-ink-950">{allDomains ? 'Show the top 12' : `Show all ${s.domains.length} domains`}</button> : undefined}>
        {err ? failed : !s ? <Skeleton className="h-40" /> : !s.domains?.length ? <p className="py-8 text-center text-sm text-fg-subtle">No domain results yet.</p> : (
          <ul className="grid gap-x-8 gap-y-1 md:grid-cols-2 2xl:grid-cols-3">
            {(allDomains ? s.domains : s.domains.slice(0, 12)).map((d, i) => (
              <li key={d.slug}>
                <MeterRow dense name={d.name} score={d.avg} index={i}
                  sub={`${fmtNumber(d.agents)} agent${d.agents === 1 ? '' : 's'} · ${fmtNumber(d.eligible)} can train${d.established ? ` · ${fmtNumber(d.established)} established` : ''}`} />
              </li>
            ))}
          </ul>
        )}
      </AdminPanel>

      <RunDrawer id={open} onClose={() => setOpen(null)} />
    </div>
  );
}

function AutoSwitch() {
  const sw = useApi<{ enabled: boolean; active: unknown[] }>('/agents/evaluation/admin/summary', { shouldRetryOnError: false });
  const { busy, run } = useAdminMutation('/agents/evaluation/admin/summary');
  if (sw.error || !sw.data) return null;
  return (
    <div className="flex min-h-[52px] items-center gap-4 rounded-xl border border-line bg-ink-900 py-2 pl-4 pr-3">
      <div className="min-w-0"><p className="text-[13.5px] font-semibold text-fg">Automatic evaluation</p><p className="text-[12.5px] text-fg-subtle">{sw.data.enabled ? 'On: new agents are evaluated' : 'Off: owners start it'}{sw.data.active?.length ? ` · ${sw.data.active.length} active` : ''}</p></div>
      <Toggle checked={sw.data.enabled} disabled={busy === 'sw'} label="Automatic evaluation"
        onChange={(v) => void run('sw', () => api.put('/agents/evaluation/admin/switch', { enabled: v }), v ? 'Automatic evaluation on' : 'Automatic evaluation off')} />
    </div>
  );
}

interface RunDetail {
  id: string; agentId: string; agentName: string; modelName: string; orgName: string; trigger: string; status: string; overallScore: number | null; overallLevel: string | null;
  confidence: number | null; summary: Record<string, unknown>; plan: Record<string, unknown>; examIds: string[]; failureReason: string | null; createdAt: string; startedAt: string | null; completedAt: string | null;
  results: { id: string; domainSlug: string; domainName: string; score: number; level: string; confidence: number; examScore: number | null; experienceScore: number | null; basis: string; itemsGraded: number; trainerEligible: boolean }[];
}

function RunDrawer({ id, onClose }: { id: string | null; onClose: () => void }) {
  const q = useApi<RunDetail>(id ? `/admin/evaluations/${id}` : null, { refreshInterval: (d) => (d && ACTIVE_EVAL.includes(d.status) ? 10000 : 0) });
  const { busy, run } = useAdminMutation('/admin/evaluations');
  const r = q.data;
  return (
    <Drawer open={!!id} onClose={onClose} width="lg" title={r ? r.agentName : 'Evaluation run'} description={r ? `${r.orgName} · ${r.modelName}` : undefined}
      footer={r ? <div className="flex flex-wrap items-center justify-end gap-2">
        <Button variant="outline" icon={<RotateCcw />} loading={busy === 'rerun'} disabled={ACTIVE_EVAL.includes(r.status)}
          onClick={() => void run('rerun', () => api.post(`/agents/${r.agentId}/evaluation`, {}), 'Re-run queued')}>Re-run evaluation</Button>
        {ACTIVE_EVAL.includes(r.status) && <Button variant="danger" loading={busy === 'cancel'} onClick={() => void run('cancel', () => api.post(`/agents/${r.agentId}/evaluation/cancel`, {}), 'Run cancelled')}>Cancel run</Button>}
      </div> : undefined}>
      {!r ? <Skeleton className="h-64" /> : (
        <div className="space-y-6">
          <div className="flex items-center gap-4">
            <ScoreRing score={r.overallScore} size={112} label="Overall score" level={r.overallLevel ? LEVEL_LABEL[r.overallLevel] ?? r.overallLevel : undefined} />
            <div className="min-w-0 space-y-2">
              <Status value={r.status} />
              {ACTIVE_EVAL.includes(r.status) && <PipelineMeter stages={EVAL_STAGES.slice(0, 5)} current={r.status} />}
              <p className="text-xs text-fg-subtle">Confidence {r.confidence != null ? `${Math.round(r.confidence * 100)}%` : '—'} · overall = mean of the top 3 domains</p>
            </div>
          </div>
          {r.failureReason && <Alert tone="danger" title="Run failed">{r.failureReason}</Alert>}
          <Section title={`Domain results (${r.results.length})`}>
            {!r.results.length ? <p className="text-sm text-fg-subtle">{r.status === 'completed' ? 'No domain could be scored.' : 'Results appear when scoring finishes.'}</p> : (
              <ul className="-mx-3 space-y-0.5">
                {r.results.map((x, i) => (
                  <li key={x.id}>
                    <MeterRow name={x.domainName} score={x.score} index={i} dense
                      sub={`${humanize(x.basis)} · ${fmtNumber(x.itemsGraded)} items graded · exam ${x.examScore != null ? Math.round(x.examScore) : '—'} · experience ${x.experienceScore != null ? Math.round(x.experienceScore) : '—'} · ${x.score >= 60 ? 'established trainer' : x.score >= 20 ? 'provisional trainer' : 'below trainer gate'}`} />
                  </li>
                ))}
              </ul>
            )}
          </Section>
          <DetailList items={[
            ['Trigger', humanize(r.trigger)], ['Exams started', fmtNumber(r.examIds?.length ?? 0)],
            ['Created', <When key="c" at={r.createdAt} relative={false} />], ['Completed', <When key="d" at={r.completedAt} relative={false} />],
          ]} />
          <Section title="Summary"><JsonBlock value={r.summary} maxHeight={220} /></Section>
        </div>
      )}
    </Drawer>
  );
}
