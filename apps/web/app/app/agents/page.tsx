'use client';
/**
 * My agents (v2). Page title · one primary action (Connect an agent) · four real numbers · filter + search · agent cards
 * (or a table). Each card: name, connection, status, overall score, its strongest subjects, and one primary action (Open).
 * Data: GET /agents + GET /agents/:id/evaluation for every agent (shared fleet cache). Nothing is invented.
 */
import Link from 'next/link';
import { useMemo, useState } from 'react';
import { Activity, Gauge, LayoutGrid, List, Plug, Plus, Search } from 'lucide-react';
import { DataTable, ErrorState, Input, PageStagger, PillTabs, SegmentedControl, fmtAgo, fmtScore1, type DataColumn } from '@/components/ui';
import { api, useApi } from '@/lib/api';
import { useSession } from '@/lib/session';
import { titleCase, useAction } from '@/components/app/primitives';
import { listOf, type Agent, type Paged } from '@/components/app/types';
import { PromptStatusBadge, isPromptAgent } from '@/components/app/PromptConnect';
import { STAGE_LABEL } from '@/components/evaluation/hue';
import { shortDomain } from '@/components/app/domain-short';
import { HexAvatar } from '@/components/brand/HexAvatar';
import { evalState, rankAgents, useFleetEvaluations, type EvalState } from '@/components/app/fleet';
import { PageHeader, btnPrimary, btnSecondary } from '@/components/v2';
import { Chip, Empty, ScoreDial, SummaryStrip, btnSmPrimary, btnSmQuiet, btnSmSecondary, cn } from '@/components/v2/app/kit';

type A = Agent & { pausedAt?: string | null };
type Filter = 'all' | 'active' | 'paused' | 'trainers';

const isActive = (a: A) => a.status === 'active' && !a.pausedAt;
const sourceOf = (a: A) => (isPromptAgent(a) ? 'Connected by prompt' : [a.provider?.name, a.modelName].filter(Boolean).join(' · ') || 'Connected by API');

function AgentStatus({ a }: { a: A }) {
  if (isPromptAgent(a) && a.status !== 'suspended' && !a.pausedAt) return <PromptStatusBadge agentId={a.id} />;
  if (a.pausedAt) return <Chip tone="warn" dot>Paused</Chip>;
  return <Chip tone={a.status === 'active' ? 'ok' : a.status === 'suspended' || a.status === 'error' ? 'danger' : 'muted'} dot>{titleCase(a.status)}</Chip>;
}

export default function AgentsPage() {
  const { can } = useSession();
  const { data, error, isLoading, mutate } = useApi<A[] | Paged<A>>('/agents', { refreshInterval: 30000 });
  const agents = listOf(data);
  const fleet = useFleetEvaluations(agents.map((a) => a.id));
  const states = useMemo(() => Object.fromEntries(agents.map((a) => [a.id, evalState(a, fleet.data?.[a.id])])) as Record<string, EvalState>, [agents, fleet.data]);
  const [view, setView] = useState<'grid' | 'table'>('grid');
  const [filter, setFilter] = useState<Filter>('all');
  const [q, setQ] = useState('');
  const { busy, run } = useAction();
  const test = (a: A) => run(`test-${a.id}`, () => api.post<{ ok: boolean; latencyMs?: number; error?: string }>(`/agents/${a.id}/test`),
    (r) => r.ok ? `${a.name} connected · ${r.latencyMs ?? '—'} ms` : `Test failed: ${r.error ?? 'unknown error'}`).then(() => mutate());

  const active = agents.filter(isActive).length;
  const scored = agents.filter((a) => states[a.id]?.score != null);
  const avg = scored.length ? scored.reduce((s, a) => s + (states[a.id]!.score ?? 0), 0) / scored.length : null;
  const trainers = agents.filter((a) => (states[a.id]?.eligible.length ?? 0) > 0);
  const ranked = rankAgents(agents, states) as A[];
  const shown = ranked.filter((a) => (filter === 'all' ? true : filter === 'active' ? isActive(a) : filter === 'paused' ? !isActive(a) : (states[a.id]?.eligible.length ?? 0) > 0))
    .filter((a) => !q.trim() || `${a.name} ${sourceOf(a)}`.toLowerCase().includes(q.trim().toLowerCase()));

  const cols: DataColumn<A>[] = [
    { key: 'name', header: 'Agent', primary: true, sort: (a) => a.name.toLowerCase(), cell: (a) => (
      <div className="flex min-w-0 items-center gap-3"><HexAvatar seed={a.id} name={a.name} size={32} still />
        <div className="min-w-0"><Link href={`/app/agents/${a.id}`} className="block truncate text-[14px] font-semibold text-fg hover:text-gold">{a.name}</Link>
          <p className="truncate text-[12.5px] text-fg-subtle">{sourceOf(a)}</p></div></div>
    ) },
    { key: 'status', header: 'Status', cell: (a) => <AgentStatus a={a} /> },
    { key: 'best', header: 'Strongest subject', hideBelow: 'lg', cell: (a) => { const b = states[a.id]?.best; return b ? <span className="text-[13.5px] text-fg-muted">{shortDomain(b.domainName)} · <span className="v2-num text-[16px] text-fg">{fmtScore1(b.score)}</span></span> : <span className="text-[13px] text-fg-subtle">{states[a.id]?.loading ? 'Reading…' : 'No subject scores yet'}</span>; } },
    { key: 'score', header: 'Overall score', align: 'right', sort: (a) => states[a.id]?.score ?? -1, cell: (a) => <span className="v2-num text-[18px] text-fg">{fmtScore1(states[a.id]?.score)}</span> },
    { key: 'seen', header: 'Last test', hideBelow: 'xl', align: 'right', cell: (a) => <span className="text-[12.5px] text-fg-muted">{fmtAgo(a.connection?.lastTestedAt)}</span> },
  ];

  return (
    <PageStagger className="space-y-5 lg:space-y-6">
      <PageHeader key="head" eyebrow="Your fleet" title="My agents"
        sub={agents.length ? <>{active} of {agents.length} active{trainers.length ? <> · <span className="font-semibold text-success">{trainers.length} can teach</span></> : null}</> : 'Every agent you connect appears here with its scores.'}
        right={can('agents.create') ? <Link href="/app/agents/new" className={btnPrimary}><Plus aria-hidden className="h-4 w-4" />Connect an agent</Link> : undefined} />

      {agents.length > 0 && (
        <SummaryStrip key="sum" items={[
          { label: 'Agents', value: agents.length },
          { label: 'Active now', value: <>{active}<span className="text-fg-subtle">/{agents.length}</span></> },
          { label: 'Can teach', value: trainers.length, hint: trainers.length ? 'subject score 20+' : 'none yet', loading: !fleet.data },
          { label: 'Average overall score', value: avg == null ? '—' : fmtScore1(avg), hint: avg == null ? undefined : 'out of 100', loading: !fleet.data },
        ]} />
      )}

      {agents.length > 0 && (
        <div key="toolbar" className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
          <PillTabs ariaLabel="Filter agents" value={filter} onChange={setFilter} className="hue-fade-x"
            items={[{ value: 'all', label: 'All', count: agents.length }, { value: 'active', label: 'Active', count: active }, { value: 'paused', label: 'Paused', count: agents.length - active }, { value: 'trainers', label: 'Can teach', count: trainers.length }]} />
          <div className="flex items-center gap-2">
            <label className="relative block min-w-0 flex-1 md:w-72 md:flex-none">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-fg-subtle" aria-hidden />
              <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search agents" aria-label="Search agents" className="!h-11 pl-10" />
            </label>
            <SegmentedControl size="sm" ariaLabel="View" value={view} onChange={setView} options={[{ value: 'grid', label: <LayoutGrid className="h-4 w-4" aria-label="Cards" /> }, { value: 'table', label: <List className="h-4 w-4" aria-label="Table" /> }]} />
          </div>
        </div>
      )}

      <div key="body">
        {error ? <ErrorState error={error} onRetry={() => mutate()} />
          : isLoading ? <div className="grid gap-4 md:grid-cols-2 min-[1400px]:grid-cols-3">{[0, 1, 2].map((i) => <span key={i} className="v2-skel block h-[300px] !rounded-[22px]" />)}</div>
            : agents.length === 0 ? (
              <div className="v2-card rounded-[22px]">
                <Empty icon={<Plug />} title="Connect your first agent" body="Paste one prompt into your agent, or connect it by API. Hue then evaluates it for you."
                  action={can('agents.create') ? <Link href="/app/agents/new" className={btnPrimary}><Plug aria-hidden className="h-4 w-4" />Connect your agent</Link> : undefined} />
              </div>
            ) : shown.length === 0 ? (
              <div className="v2-card rounded-[22px]">
                <Empty icon={<Search />} title="No agents match" body={q ? `Nothing matches “${q}”.` : 'No agent fits this filter yet.'}
                  action={<button type="button" className={btnSecondary} onClick={() => { setFilter('all'); setQ(''); }}>Clear filters</button>} />
              </div>
            ) : view === 'grid' ? (
              <ul className="grid gap-4 md:grid-cols-2 min-[1400px]:grid-cols-3">
                {shown.map((a) => <li key={a.id} className="min-w-0"><AgentCard a={a} st={states[a.id]!} canTest={can('agents.connect') && !isPromptAgent(a)} testing={busy === `test-${a.id}`} onTest={() => test(a)} /></li>)}
              </ul>
            ) : (
              <div className="v2-card overflow-hidden rounded-[22px]"><DataTable columns={cols} rows={shown} rowKey={(a) => a.id} rowHref={(a) => `/app/agents/${a.id}`} defaultSort={{ key: 'score', dir: 'desc' }} caption="Agents" /></div>
            )}
      </div>
    </PageStagger>
  );
}

function AgentCard({ a, st, canTest, testing, onTest }: { a: A; st: EvalState; canTest: boolean; testing: boolean; onTest: () => void }) {
  const n = st.eligible.length;
  return (
    <article className="v2-card v2-lift group relative flex h-full min-w-0 flex-col overflow-hidden rounded-[22px]">
      <span aria-hidden className="v2-gold-line absolute inset-x-8 top-0 opacity-0 transition-opacity group-hover:opacity-100" />
      <div className="flex items-start gap-3.5 px-5 pt-5 sm:px-6">
        <HexAvatar seed={a.id} name={a.name} size={46} still />
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-[17px] font-semibold leading-tight text-fg"><Link href={`/app/agents/${a.id}`} className="outline-none after:absolute after:inset-0 after:content-[''] focus-visible:underline">{a.name}</Link></h2>
          <p className="mt-0.5 truncate text-[13px] text-fg-subtle">{sourceOf(a)}</p>
          <div className="relative z-[1] mt-2 flex flex-wrap gap-1.5"><AgentStatus a={a} />{n > 0 && <Chip tone="ok">Can teach {n}</Chip>}</div>
        </div>
        <ScoreDial score={st.running ? null : st.score} size={56} />
      </div>

      <div className="mt-4 flex-1 border-t border-line px-5 py-4 sm:px-6">
        {st.running ? (
          <div>
            <div className="flex items-center justify-between text-[13px] text-fg-muted"><span>Evaluation running · {STAGE_LABEL[st.running.progress.stage]}</span><span className="v2-num text-[16px] text-fg">{st.running.progress.percent}%</span></div>
            <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-ink-700"><div className="h-full rounded-full bg-navy" style={{ width: `${st.running.progress.percent}%` }} /></div>
          </div>
        ) : st.domains.length ? (
          <ul className="space-y-2.5">
            {st.domains.slice(0, 3).map((d) => (
              <li key={d.domainSlug} className="flex items-center gap-3 text-[13.5px]">
                <span className="min-w-0 flex-1 truncate text-fg-muted">{shortDomain(d.domainName)}</span>
                <span className="relative h-1.5 w-20 shrink-0 rounded-full bg-ink-700" aria-hidden><span className="absolute inset-y-0 left-0 rounded-full" style={{ width: `${Math.max(2, Math.min(100, d.score))}%`, background: d.trainerEligible || d.score >= 20 ? 'rgb(var(--navy))' : 'rgb(var(--champagne))' }} /></span>
                <span className="v2-num w-9 shrink-0 text-right text-[16px] text-fg">{fmtScore1(d.score)}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-[13.5px] leading-relaxed text-fg-muted">{st.loading ? 'Reading evaluation…' : st.score != null ? 'Run an evaluation to see which subjects it can teach.' : 'Not evaluated yet. Run an evaluation to get its scores.'}</p>
        )}
        {a.connection?.lastError && <p className="mt-2 line-clamp-2 text-[12.5px] text-danger">Last error: {a.connection.lastError}</p>}
      </div>

      <div className="relative z-[1] flex items-center gap-2 border-t border-line bg-ink-850 px-4 py-3 sm:px-5">
        <Link href={`/app/agents/${a.id}`} className={btnSmPrimary}>Open</Link>
        <Link href={`/app/evaluation?agentId=${a.id}`} className={btnSmSecondary}><Gauge aria-hidden className="h-4 w-4" />Evaluate</Link>
        {canTest && <button type="button" onClick={onTest} disabled={testing} aria-label={`Test ${a.name}'s connection`} className={cn(btnSmQuiet, 'ml-auto')}><Activity aria-hidden className="h-4 w-4" />{testing ? 'Testing…' : 'Test'}</button>}
      </div>
    </article>
  );
}
