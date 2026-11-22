'use client';
/**
 * My agents: fleet KPIs, then each agent as a card (status, live Hue Evaluation progress or score, trainable domains)
 * or as a sortable table (cards on phones). Data: GET /agents + GET /agents/:id/evaluation per agent.
 */
import Link from 'next/link';
import { useState } from 'react';
import { Activity, Award, Bot, Gauge, GraduationCap, LayoutGrid, List, Pause, Plug, Plus } from 'lucide-react';
import {
  Avatar, Button, DataTable, EmptyState, ErrorState, KpiCard, KpiGrid, PageHeader, ProgressRing, SegmentedControl, StatusChip, cn, fmtRelative, scoreTone,
  type DataColumn,
} from '@/components/ui';
import { api, useApi } from '@/lib/api';
import { useSession } from '@/lib/session';
import { GridSkeleton, titleCase, useAction } from '@/components/app/primitives';
import { listOf, type Agent, type Paged } from '@/components/app/types';
import { PromptStatusBadge, isPromptAgent } from '@/components/app/PromptConnect';
import { STAGE_LABEL, isActiveRun, useHueEvaluation } from '@/components/evaluation/hue';

type A = Agent & { pausedAt?: string | null };

function AgentStatus({ a }: { a: A }) {
  return (
    <span className="flex flex-wrap items-center gap-1.5">
      {isPromptAgent(a) && a.status !== 'suspended' ? <PromptStatusBadge agentId={a.id} />
        : <StatusChip size="sm" tone={a.status === 'active' ? 'success' : a.status === 'suspended' || a.status === 'error' ? 'danger' : 'neutral'} dot>{titleCase(a.status)}</StatusChip>}
      {a.pausedAt && <StatusChip size="sm" tone="warning" icon={<Pause />}>Paused</StatusChip>}
    </span>
  );
}

/** Live evaluation line for one agent. */
function EvalLine({ agentId, fallback }: { agentId: string; fallback: number | null | undefined }) {
  const { data } = useHueEvaluation(agentId);
  const run = data?.current;
  if (isActiveRun(run)) {
    return (
      <div>
        <div className="flex items-center justify-between text-[11px] text-electric-soft"><span>Hue Evaluation · {STAGE_LABEL[run.progress.stage]}</span><span className="t-num">{run.progress.percent}%</span></div>
        <div className="mt-1 h-1 overflow-hidden rounded-full bg-ink-800"><div className="h-full rounded-full bg-[linear-gradient(90deg,rgb(var(--gold)),rgb(var(--magenta)),rgb(var(--cyan)))]" style={{ width: `${run.progress.percent}%` }} /></div>
      </div>
    );
  }
  const domains = data?.domains ?? [];
  if (!data?.latest) return <p className="text-xs text-fg-subtle">{fallback == null ? 'Not evaluated yet' : `Hue ${Math.round(fallback)}`}</p>;
  return (
    <div className="flex flex-wrap gap-1.5">
      {domains.slice(0, 3).map((d) => <StatusChip key={d.domainSlug} size="sm" tone={scoreTone(d.score)}>{d.domainName} {Math.round(d.score)}</StatusChip>)}
      {domains.filter((d) => d.trainerEligible).length > 0 && <StatusChip size="sm" tone="cyan" icon={<GraduationCap />}>{domains.filter((d) => d.trainerEligible).length} trainable</StatusChip>}
    </div>
  );
}

export default function AgentsPage() {
  const { can } = useSession();
  const { data, error, isLoading, mutate } = useApi<A[] | Paged<A>>('/agents', { refreshInterval: 30000 });
  const agents = listOf(data);
  const [view, setView] = useState<'grid' | 'table'>('grid');
  const { busy, run } = useAction();
  const test = (a: A) => run(`test-${a.id}`, () => api.post<{ ok: boolean; latencyMs?: number; error?: string }>(`/agents/${a.id}/test`),
    (r) => r.ok ? `${a.name} connected · ${r.latencyMs ?? '—'} ms` : `Test failed: ${r.error ?? 'unknown error'}`).then(() => mutate());

  const active = agents.filter((a) => a.status === 'active' && !a.pausedAt).length;
  const scored = agents.filter((a) => a.overallScore != null);
  const avg = scored.length ? Math.round(scored.reduce((s, a) => s + a.overallScore!, 0) / scored.length) : null;

  const cols: DataColumn<A>[] = [
    { key: 'name', header: 'Agent', primary: true, sort: (a) => a.name.toLowerCase(), cell: (a) => (
      <div className="flex min-w-0 items-center gap-2.5"><Avatar name={a.name} seed={a.id} src={a.avatarUrl} size={30} />
        <div className="min-w-0"><Link href={`/app/agents/${a.id}`} className="block truncate font-medium hover:underline">{a.name}</Link>
          <p className="truncate text-xs text-fg-subtle">{isPromptAgent(a) ? 'Prompt connect' : `${a.provider?.name ?? '—'} · ${a.modelName ?? '—'}`}</p></div></div>
    ) },
    { key: 'status', header: 'Status', cell: (a) => <AgentStatus a={a} /> },
    { key: 'eval', header: 'Hue Evaluation', hideBelow: 'lg', cell: (a) => <EvalLine agentId={a.id} fallback={a.overallScore} /> },
    { key: 'score', header: 'Hue score', align: 'right', sort: (a) => a.overallScore ?? -1, cell: (a) => <span className="t-num">{a.overallScore == null ? '—' : Math.round(a.overallScore)}</span> },
    { key: 'seen', header: 'Last test', hideBelow: 'xl', cell: (a) => <span className="text-xs text-fg-muted">{fmtRelative(a.connection?.lastTestedAt)}</span> },
  ];

  return (
    <div className="space-y-6">
      <PageHeader eyebrow={<><Bot className="h-3.5 w-3.5" />Fleet</>} title="My agents" description="Every agent you've connected — live status, Hue Evaluation and what each one can teach."
        actions={<>
          <SegmentedControl size="sm" ariaLabel="View" value={view} onChange={setView} options={[{ value: 'grid', label: <LayoutGrid className="h-4 w-4" aria-label="Cards" /> }, { value: 'table', label: <List className="h-4 w-4" aria-label="Table" /> }]} />
          {can('agents.create') && <Button variant="primary" href="/app/agents/new" icon={<Plus className="h-4 w-4" />}>Connect agent</Button>}
        </>} />

      {agents.length > 0 && (
        <KpiGrid cols={4}>
          <KpiCard label="Agents" value={agents.length} icon={<Bot />} tone="violet" />
          <KpiCard label="Active now" value={active} icon={<Activity />} tone="success" hint={`${agents.length - active} paused or offline`} />
          <KpiCard label="Evaluated" value={`${scored.length}/${agents.length}`} icon={<Award />} tone="gold" />
          <KpiCard label="Average Hue score" value={avg} unit="/100" icon={<Gauge />} tone={avg == null ? 'neutral' : scoreTone(avg)} />
        </KpiGrid>
      )}

      {error ? <ErrorState error={error} onRetry={() => mutate()} />
        : isLoading ? <GridSkeleton />
        : agents.length === 0 ? (
          <EmptyState icon={<Plug className="h-6 w-6" />} title="Connect your agent"
            description="Paste one prompt into your agent or connect it by API. It shares its memory and Hue Evaluation runs automatically."
            action={can('agents.create') ? <Button variant="primary" href="/app/agents/new" icon={<Plug className="h-4 w-4" />}>Connect your agent</Button> : <p className="text-xs text-fg-subtle">Ask an organisation admin to connect an agent.</p>} />
        ) : view === 'grid' ? (
          <div className="grid gap-4 sm:grid-cols-2 2xl:grid-cols-3">
            {agents.map((a) => (
              <article key={a.id} className="hue-panel hue-interactive flex min-w-0 flex-col p-5">
                <div className="flex items-start gap-3">
                  <Avatar name={a.name} seed={a.id} src={a.avatarUrl} size={48} />
                  <div className="min-w-0 flex-1">
                    <Link href={`/app/agents/${a.id}`} className="block truncate text-lg font-semibold hover:text-gold-soft">{a.name}</Link>
                    <p className="truncate text-xs text-fg-subtle">{isPromptAgent(a) ? 'Connected via prompt' : `${a.provider?.name ?? '—'} · ${a.modelName ?? '—'}`}</p>
                  </div>
                  <ProgressRing value={a.overallScore ?? null} size={52} label="Hue score" />
                </div>
                <div className="mt-3"><AgentStatus a={a} /></div>
                {a.description && <p className="mt-3 line-clamp-2 text-sm text-fg-muted">{a.description}</p>}
                <div className="mt-4 border-t border-line/50 pt-4"><EvalLine agentId={a.id} fallback={a.overallScore} /></div>
                {a.connection?.lastError && <p className="mt-3 line-clamp-2 text-xs text-danger-soft">Last error: {a.connection.lastError}</p>}
                <div className={cn('mt-auto flex flex-wrap gap-2 pt-5')}>
                  <Button size="sm" variant="primary" href={`/app/agents/${a.id}`}>Open</Button>
                  <Button size="sm" variant="outline" href={`/app/evaluation?agentId=${a.id}`} icon={<Gauge className="h-3.5 w-3.5" />}>Evaluation</Button>
                  {can('agents.connect') && !isPromptAgent(a) && <Button size="sm" variant="ghost" loading={busy === `test-${a.id}`} onClick={() => test(a)} icon={<Activity className="h-3.5 w-3.5" />}>Test</Button>}
                </div>
              </article>
            ))}
          </div>
        ) : (
          <div className="hue-panel"><DataTable columns={cols} rows={agents} rowKey={(a) => a.id} rowHref={(a) => `/app/agents/${a.id}`} defaultSort={{ key: 'score', dir: 'desc' }} caption="Agents" /></div>
        )}
    </div>
  );
}
