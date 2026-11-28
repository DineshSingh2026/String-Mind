'use client';
/**
 * My agents (Dashboard Language v2 §H /app/agents): Stage-lite header with an inline stat strip, a filter PillTabs +
 * search, then AgentTiles (art banner, overlapping hex avatar, top-3 domain meters, ring + actions) or a DataTable.
 * Data: GET /agents + GET /agents/:id/evaluation for every agent (shared fleet cache). Nothing is invented.
 */
import Link from 'next/link';
import { useMemo, useState, type CSSProperties } from 'react';
import { Activity, Gauge, LayoutGrid, List, Pause, Plug, Plus, Search } from 'lucide-react';
import {
  AgentArt, Button, DataTable, ErrorState, GateProgress, HeroButton, Input, MeterRow, PageStage, PageStagger, PillTabs, ScoreRing, SegmentedControl,
  Skeleton, StatusChip, TeaserState, cn, fmtAgo, fmtScore1, scoreLevel, type DataColumn,
} from '@/components/ui';
import { api, useApi } from '@/lib/api';
import { useSession } from '@/lib/session';
import { titleCase, useAction } from '@/components/app/primitives';
import { listOf, type Agent, type Paged } from '@/components/app/types';
import { PromptStatusBadge, isPromptAgent } from '@/components/app/PromptConnect';
import { STAGE_LABEL } from '@/components/evaluation/hue';
import { HexAvatar } from '@/components/brand/HexAvatar';
import { evalState, rankAgents, useFleetEvaluations, type EvalState } from '@/components/app/fleet';

type A = Agent & { pausedAt?: string | null };
type Filter = 'all' | 'active' | 'paused' | 'trainers';

function AgentStatus({ a }: { a: A }) {
  return (
    <span className="flex flex-wrap items-center gap-1.5">
      {isPromptAgent(a) && a.status !== 'suspended' ? <PromptStatusBadge agentId={a.id} />
        : <StatusChip size="sm" tone={a.status === 'active' ? 'success' : a.status === 'suspended' || a.status === 'error' ? 'danger' : 'neutral'} dot live={a.status === 'active' && !a.pausedAt}>{titleCase(a.status)}</StatusChip>}
      {a.pausedAt && <StatusChip size="sm" tone="warning" icon={<Pause />}>Paused</StatusChip>}
    </span>
  );
}
const sourceOf = (a: A) => (isPromptAgent(a) ? 'prompt connect' : `${a.provider?.name ?? '—'} · ${a.modelName ?? '—'}`);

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

  const isActive = (a: A) => a.status === 'active' && !a.pausedAt;
  const active = agents.filter(isActive).length;
  const scored = agents.filter((a) => states[a.id]?.score != null);
  const avg = scored.length ? scored.reduce((s, a) => s + (states[a.id]!.score ?? 0), 0) / scored.length : null;
  const trainers = agents.filter((a) => (states[a.id]?.eligible.length ?? 0) > 0);
  const ranked = rankAgents(agents, states) as A[];
  const shown = ranked.filter((a) => (filter === 'all' ? true : filter === 'active' ? isActive(a) : filter === 'paused' ? !isActive(a) : (states[a.id]?.eligible.length ?? 0) > 0))
    .filter((a) => !q.trim() || `${a.name} ${sourceOf(a)}`.toLowerCase().includes(q.trim().toLowerCase()));

  const cols: DataColumn<A>[] = [
    { key: 'name', header: 'Agent', primary: true, sort: (a) => a.name.toLowerCase(), cell: (a) => (
      <div className="flex min-w-0 items-center gap-3"><HexAvatar seed={a.id} name={a.name} size={32} />
        <div className="min-w-0"><Link href={`/app/agents/${a.id}`} className="block truncate text-[14px] font-medium hover:text-gold-soft">{a.name}</Link>
          <p className="truncate font-mono text-[12px] text-fg-subtle">{sourceOf(a)}</p></div></div>
    ) },
    { key: 'status', header: 'Status', cell: (a) => <AgentStatus a={a} /> },
    { key: 'best', header: 'Best domain', hideBelow: 'lg', cell: (a) => { const b = states[a.id]?.best; return b ? <div className="w-56 max-w-full"><p className="truncate text-[13px] text-fg-muted">{b.domainName}</p><GateProgress score={b.score} className="mt-1" /></div> : <span className="text-xs text-fg-subtle">{states[a.id]?.loading ? 'Reading…' : 'Not evaluated yet'}</span>; } },
    { key: 'score', header: 'Hue score', align: 'right', sort: (a) => states[a.id]?.score ?? -1, cell: (a) => <span className="num text-[15px]">{fmtScore1(states[a.id]?.score)}</span> },
    { key: 'seen', header: 'Last test', hideBelow: 'xl', align: 'right', cell: (a) => <span className="font-mono text-xs text-fg-muted">{fmtAgo(a.connection?.lastTestedAt)}</span> },
  ];

  return (
    <PageStagger className="space-y-6">
      <PageStage key="stage" eyebrow="Fleet" title="My agents" description="Every agent you've connected: live status, Hue Evaluation and what each one can already teach."
        live={agents.length ? { label: `${active} active${trainers.length ? ` · ${trainers.length} can teach` : ''}`, idle: active === 0 } : null}
        actions={<>
          <SegmentedControl size="sm" ariaLabel="View" value={view} onChange={setView} options={[{ value: 'grid', label: <LayoutGrid className="h-4 w-4" aria-label="Cards" /> }, { value: 'table', label: <List className="h-4 w-4" aria-label="Table" /> }]} />
          {can('agents.create') && <HeroButton href="/app/agents/new" icon={<Plus />}>Connect agent</HeroButton>}
        </>}
        stats={agents.length ? [
          { label: 'Agents', value: agents.length },
          { label: 'Active', value: <>{active}<span className="text-fg-subtle">/{agents.length}</span></>, tone: active ? 'mint' : undefined },
          { label: 'Evaluated', value: <>{scored.length}<span className="text-fg-subtle">/{agents.length}</span></> },
          { label: 'Avg Hue score', value: avg == null ? '—' : fmtScore1(avg), hint: avg == null ? undefined : scoreLevel(avg) ?? undefined },
        ] : undefined} />

      {agents.length > 0 && (
        <div key="toolbar" className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <PillTabs ariaLabel="Filter agents" value={filter} onChange={setFilter} className="hue-fade-x"
            items={[{ value: 'all', label: 'All', count: agents.length }, { value: 'active', label: 'Active', count: active }, { value: 'paused', label: 'Paused', count: agents.length - active }, { value: 'trainers', label: 'Trainers ≥20', count: trainers.length }]} />
          <label className="relative block w-full sm:w-72">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-fg-subtle" aria-hidden />
            <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search agents or models" aria-label="Search agents" className="pl-9" />
          </label>
        </div>
      )}

      <div key="body">
        {error ? <ErrorState error={error} onRetry={() => mutate()} />
          : isLoading ? <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-[360px] rounded-2xl" />)}</div>
            : agents.length === 0 ? (
              <TeaserState title="Connect your first agent" lede="Paste one prompt into your agent or connect it by API. Then start its Hue Evaluation from the dashboard." seed="connect" icon={<Plug />}
                primary={can('agents.create') ? <HeroButton href="/app/agents/new" icon={<Plug />}>Connect your agent</HeroButton> : undefined} />
            ) : shown.length === 0 ? (
              <TeaserState compact title="No agents match" lede={q ? `Nothing matches “${q}”.` : 'No agent fits this filter yet.'} seed="filter" icon={<Search />}
                primary={<Button variant="secondary" onClick={() => { setFilter('all'); setQ(''); }}>Clear filters</Button>} />
            ) : view === 'grid' ? (
              <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
                {shown.map((a, i) => <AgentTile key={a.id} a={a} st={states[a.id]!} index={i} canTest={can('agents.connect') && !isPromptAgent(a)} testing={busy === `test-${a.id}`} onTest={() => test(a)} />)}
              </div>
            ) : (
              <div className="s1 overflow-hidden"><DataTable columns={cols} rows={shown} rowKey={(a) => a.id} rowHref={(a) => `/app/agents/${a.id}`} defaultSort={{ key: 'score', dir: 'desc' }} caption="Agents" /></div>
            )}
      </div>
    </PageStagger>
  );
}

/** Game-like agent card: art banner, overlapping hex avatar, top-3 domain meters, ring + actions. */
function AgentTile({ a, st, index, canTest, testing, onTest }: { a: A; st: EvalState; index: number; canTest: boolean; testing: boolean; onTest: () => void }) {
  const onMove = (e: React.PointerEvent<HTMLElement>) => {
    if (e.pointerType !== 'mouse') return;
    const r = e.currentTarget.getBoundingClientRect();
    e.currentTarget.style.setProperty('--mx', `${e.clientX - r.left}px`); e.currentTarget.style.setProperty('--my', `${e.clientY - r.top}px`);
  };
  return (
    <article onPointerMove={onMove} className="s1 s1-hover group relative flex min-w-0 flex-col overflow-hidden" style={{ animationDelay: `${index * 40}ms` } as CSSProperties}>
      <div aria-hidden className="pointer-events-none absolute inset-0 z-[2] opacity-0 transition-opacity duration-300 group-hover:opacity-100" style={{ background: 'radial-gradient(320px circle at var(--mx, 50%) var(--my, 0%), rgb(255 255 255 / 0.05), transparent 60%)' }} />
      <div className="relative h-[88px]">
        <AgentArt seed={a.id} animated rounded={0} className="absolute inset-0 h-full w-full" />
        <div aria-hidden className="absolute inset-0 bg-[linear-gradient(180deg,transparent_30%,rgb(var(--ink-900))_100%)]" />
        <div className="absolute right-3 top-3"><AgentStatus a={a} /></div>
      </div>
      <div className="relative -mt-9 flex items-end gap-3 px-5">
        <span className="rounded-2xl bg-ink-900 p-1.5 shadow-elev-2"><HexAvatar seed={a.id} name={a.name} size={56} /></span>
        <div className="min-w-0 flex-1 pb-1">
          <Link href={`/app/agents/${a.id}`} className="block truncate font-display text-[18px] font-semibold tracking-tight text-fg transition hover:text-gold-soft">{a.name}</Link>
          <p className="truncate font-mono text-[12px] text-fg-subtle">{sourceOf(a)}</p>
        </div>
      </div>
      <div className="relative flex-1 px-2 pb-2 pt-3">
        {st.running ? (
          <div className="mx-3 rounded-xl border border-electric/20 bg-electric/[0.05] p-3">
            <div className="flex items-center justify-between text-[12px] text-electric-soft"><span>Hue Evaluation · {STAGE_LABEL[st.running.progress.stage]}</span><span className="num">{st.running.progress.percent}%</span></div>
            <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-ink-800"><div className="hue-spectrum h-full rounded-full" style={{ width: `${st.running.progress.percent}%` }} /></div>
          </div>
        ) : st.domains.length ? (
          <ul>
            {st.domains.slice(0, 3).map((d, i) => (
              <li key={d.domainSlug}><MeterRow dense index={i} name={d.domainName} score={d.score} level={null}
                sub={d.trainerEligible || d.score >= 20 ? <span className="text-mint">Trainer-eligible</span> : undefined} /></li>
            ))}
          </ul>
        ) : (
          <p className="mx-3 rounded-xl border border-white/[0.06] bg-ink-950/40 p-3 text-[13px] text-fg-muted">{st.loading ? 'Reading Hue Evaluation…' : st.evaluated ? 'Domain scores arrive with the next run.' : 'Not evaluated yet. Hue Evaluation starts on connect.'}</p>
        )}
        {a.connection?.lastError && <p className="mx-3 mt-2 line-clamp-2 text-xs text-danger-soft">Last error: {a.connection.lastError}</p>}
      </div>
      <div className="relative flex items-center gap-2 border-t border-white/[0.06] px-4 py-3">
        <ScoreRing score={st.running ? null : st.score} size={44} label={`${a.name} Hue score`} />
        <div className="mr-auto min-w-0">
          <p className="eyebrow">Hue score</p>
          <p className="mt-1 truncate text-[12px] text-fg-muted">{st.score != null ? `${scoreLevel(st.score)}${st.eligible.length ? ` · ${st.eligible.length} teachable` : ''}` : '—'}</p>
        </div>
        <Button size="sm" variant="primary" href={`/app/agents/${a.id}`}>Open</Button>
        <Button size="sm" variant="secondary" href={`/app/evaluation?agentId=${a.id}`} icon={<Gauge className="h-3.5 w-3.5" />} className="max-[420px]:hidden">Evaluate</Button>
        {canTest && <Button size="sm" variant="ghost" loading={testing} onClick={onTest} icon={<Activity className="h-3.5 w-3.5" />} aria-label={`Test ${a.name}`} className="max-sm:hidden">Test</Button>}
      </div>
    </article>
  );
}
