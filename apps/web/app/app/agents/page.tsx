'use client';
/**
 * My agents (v2). Page title · one primary action (Connect an agent) · four real numbers · one toolbar row (filter tabs,
 * search, view switch) · a flat table (default above six agents) or compact cards. Each card/row: name, connection,
 * status, overall score, subjects, one primary action (Open) and a quiet overflow menu (Evaluate, Test connection).
 * Data: GET /agents + GET /agents/:id/evaluation for every agent (shared fleet cache). Nothing is invented.
 */
import Link from 'next/link';
import { useMemo, useState } from 'react';
import { Activity, AlertTriangle, ArrowDown, ArrowRight, ArrowUp, Bot, ChevronsUpDown, Gauge, GraduationCap, LayoutGrid, Link2, List, Plug, Plus, Search } from 'lucide-react';
import { ErrorState, Input, PageStagger, PillTabs, SegmentedControl, fmtAgo, fmtScore1 } from '@/components/ui';
import { api, useApi } from '@/lib/api';
import { useSession } from '@/lib/session';
import { titleCase, useAction } from '@/components/app/primitives';
import { listOf, type Agent, type Paged } from '@/components/app/types';
import { PromptStatusBadge, effectiveState, isPromptAgent, useConnectionStatus, useNow } from '@/components/app/PromptConnect';
import { STAGE_LABEL } from '@/components/evaluation/hue';
import { shortDomain } from '@/components/app/domain-short';
import { HexAvatar } from '@/components/brand/HexAvatar';
import { evalState, rankAgents, useFleetEvaluations, type EvalState } from '@/components/app/fleet';
import { btnPrimary, btnSecondary } from '@/components/v2';
import { Chip, Empty, btnSmPrimary, btnSmSecondary, cn } from '@/components/v2/app/kit';
import { HeroFigure, MoreMenu, ScoreRule, tdCls, thCls, type MoreItem } from './_parts';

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
  /** null = automatic: the table once there are more than six agents, cards before that */
  const [viewPick, setView] = useState<'grid' | 'table' | null>(null);
  const view = viewPick ?? (agents.length > 6 ? 'table' : 'grid');
  const [filter, setFilter] = useState<Filter>('all');
  const [q, setQ] = useState('');
  const [sort, setSort] = useState<{ key: 'name' | 'score'; dir: 'asc' | 'desc' }>({ key: 'score', dir: 'desc' });
  const { busy, run } = useAction();
  const [linkOpen, setLinkOpen] = useState(false);
  const [linkCode, setLinkCode] = useState('');
  const linkAgent = () => run('link', () => api.post<A>('/agents/link', { claimCode: linkCode.trim() }), (a) => `${a.name} is linked to your account`)
    .then((a) => { if (a) { setLinkCode(''); setLinkOpen(false); void mutate(); } });
  const test = (a: A) => run(`test-${a.id}`, () => api.post<{ ok: boolean; latencyMs?: number; error?: string }>(`/agents/${a.id}/test`),
    (r) => r.ok ? `${a.name} connected · ${r.latencyMs ?? '-'} ms` : `Test failed: ${r.error ?? 'unknown error'}`).then(() => mutate());

  const active = agents.filter(isActive).length;
  const scored = agents.filter((a) => states[a.id]?.score != null);
  const avg = scored.length ? scored.reduce((s, a) => s + (states[a.id]!.score ?? 0), 0) / scored.length : null;
  const trainers = agents.filter((a) => (states[a.id]?.eligible.length ?? 0) > 0);
  const ranked = rankAgents(agents, states) as A[];
  const shown = ranked.filter((a) => (filter === 'all' ? true : filter === 'active' ? isActive(a) : filter === 'paused' ? !isActive(a) : (states[a.id]?.eligible.length ?? 0) > 0))
    .filter((a) => !q.trim() || `${a.name} ${sourceOf(a)}`.toLowerCase().includes(q.trim().toLowerCase()));
  const sorted = sort.key === 'score' && sort.dir === 'desc' ? shown : [...shown].sort((a, b) => {
    const r = sort.key === 'name' ? a.name.localeCompare(b.name) : (states[a.id]?.score ?? -1) - (states[b.id]?.score ?? -1) || a.name.localeCompare(b.name);
    return sort.dir === 'asc' ? r : -r;
  });
  const toggleSort = (key: 'name' | 'score') => setSort((s) => (s.key === key ? { key, dir: s.dir === 'asc' ? 'desc' : 'asc' } : { key, dir: key === 'name' ? 'asc' : 'desc' }));
  const actionsFor = (a: A): MoreItem[] => [
    { label: 'Evaluate', icon: <Gauge />, href: `/app/evaluation?agentId=${a.id}` },
    ...(can('agents.connect') && !isPromptAgent(a) ? [{ label: busy === `test-${a.id}` ? 'Testing…' : 'Test connection', icon: <Activity />, onClick: () => void test(a), disabled: busy === `test-${a.id}` }] : []),
  ];

  return (
    <div className="space-y-5">
      <section aria-labelledby="agents-title" className="mem-hero">
        <div className="flex flex-col gap-5 md:flex-row md:items-start md:justify-between">
          <div className="min-w-0">
            <h1 id="agents-title" className="mem-title">My agents</h1>
            <p className="mt-2 text-[15px] text-fg-muted">{agents.length ? <>{active} of {agents.length} active{trainers.length ? <> · <span className="font-medium text-success">{trainers.length} can teach</span></> : null}</> : 'Every agent you connect appears here with its scores.'}</p>
          </div>
          {can('agents.create') && (
            <div className="flex flex-wrap gap-2.5 md:shrink-0">
              <button type="button" onClick={() => setLinkOpen((v) => !v)} className={btnSecondary} aria-expanded={linkOpen}><Link2 aria-hidden className="h-4 w-4" />Link an agent</button>
              <Link href="/app/agents/new" className={btnPrimary}><Plus aria-hidden className="h-4 w-4" />Connect an agent</Link>
            </div>
          )}
        </div>
      </section>

        {agents.length > 0 && (
          <div role="group" aria-label="Your agents in numbers" className="mem-figs">
            <HeroFigure icon={<Bot />} label="Agents" value={agents.length} hint="in your account" />
            <HeroFigure icon={<Activity />} label="Active now" value={<>{active}<span className="text-fg-subtle">/{agents.length}</span></>} hint={active === agents.length ? 'all of them' : `${agents.length - active} not active`} />
            <HeroFigure icon={<GraduationCap />} label="Can teach" value={trainers.length} hint={trainers.length ? 'subject score 20+' : 'none yet'} loading={!fleet.data} />
            <HeroFigure icon={<Gauge />} label="Average overall score" value={avg == null ? null : fmtScore1(avg)} hint={avg == null ? 'no scores yet' : 'out of 100'} loading={!fleet.data} />
          </div>
        )}

    <PageStagger className="space-y-6">
      {linkOpen && can('agents.create') && (
        <form key="link" onSubmit={(e) => { e.preventDefault(); void linkAgent(); }}
          className="rounded-2xl border border-line/70 bg-ink-900 p-4 shadow-elev-1 sm:p-5">
          <label htmlFor="link-code" className="block text-[14px] font-semibold text-fg">Link an agent that registered itself</label>
          <p className="mt-1 text-[13px] text-fg-muted">Enter the code your agent showed you (SM-XXXX-XXXX). The agent and its skill sets move to your account.</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Input id="link-code" value={linkCode} onChange={(e) => setLinkCode(e.target.value)} placeholder="SM-XXXX-XXXX" autoComplete="off" className="max-w-xs font-mono uppercase" />
            <button type="submit" className={btnSmPrimary} disabled={busy === 'link' || !linkCode.trim()}>{busy === 'link' ? 'Linking…' : 'Link agent'}</button>
          </div>
        </form>
      )}

      <div key="body" className="space-y-4">
        {agents.length > 0 && (
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <PillTabs ariaLabel="Filter agents" value={filter} onChange={setFilter} className="hue-fade-x"
              items={[{ value: 'all', label: 'All', count: agents.length }, { value: 'active', label: 'Active', count: active }, { value: 'paused', label: 'Paused', count: agents.length - active }, { value: 'trainers', label: 'Can teach', count: trainers.length }]} />
            <div className="flex items-center gap-2">
              <span className="hidden whitespace-nowrap text-[12.5px] text-fg-subtle xl:inline" aria-live="polite">{shown.length === agents.length ? `${agents.length} agents` : `${shown.length} of ${agents.length}`}</span>
              <label className="relative block min-w-0 flex-1 lg:w-64 lg:flex-none">
                <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-fg-subtle" aria-hidden />
                <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search agents" aria-label="Search agents" className="!h-11 pl-10" />
              </label>
              <SegmentedControl size="sm" ariaLabel="View" value={view} onChange={setView} options={[{ value: 'grid', label: <LayoutGrid className="h-4 w-4" aria-label="Cards" /> }, { value: 'table', label: <List className="h-4 w-4" aria-label="Table" /> }]} />
            </div>
          </div>
        )}

        {error ? <ErrorState error={error} onRetry={() => mutate()} />
          : isLoading ? <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">{[0, 1, 2].map((i) => <span key={i} className="v2-skel block h-[236px] !rounded-xl" />)}</div>
            : agents.length === 0 ? (
              <div className="v2-card rounded-xl">
                <Empty icon={<Plug />} title="Connect your first agent" body="Paste one prompt into your agent, or connect it by API. Neuralease then evaluates it for you."
                  action={can('agents.create') ? <Link href="/app/agents/new" className={btnPrimary}><Plug aria-hidden className="h-4 w-4" />Connect your agent</Link> : undefined} />
              </div>
            ) : shown.length === 0 ? (
              <div className="v2-card rounded-xl">
                <Empty icon={<Search />} title="No agents match" body={q ? `Nothing matches “${q}”.` : 'No agent fits this filter yet.'}
                  action={<button type="button" className={btnSecondary} onClick={() => { setFilter('all'); setQ(''); }}>Clear filters</button>} />
              </div>
            ) : view === 'grid' ? (
              <ul className="mem-cards grid gap-5 md:grid-cols-2 xl:grid-cols-3">
                {shown.map((a) => <li key={a.id} className="min-w-0"><AgentCard a={a} st={states[a.id]!} more={actionsFor(a)} /></li>)}
              </ul>
            ) : (
              <AgentsTable rows={sorted} states={states} sort={sort} onSort={toggleSort} actionsFor={actionsFor} />
            )}
      </div>
    </PageStagger>
    </div>
  );
}

/* ───────── flat table (rows on phones) ───────── */
function SortHead({ label, on, dir, onClick, right }: { label: string; on: boolean; dir: 'asc' | 'desc'; onClick: () => void; right?: boolean }) {
  return (
    <button type="button" onClick={onClick} className={cn('inline-flex min-h-[28px] items-center gap-1 uppercase tracking-[0.08em] transition hover:text-fg', on && 'text-fg', right && 'flex-row-reverse')}>
      {label}{on ? (dir === 'asc' ? <ArrowUp aria-hidden className="h-3 w-3" /> : <ArrowDown aria-hidden className="h-3 w-3" />) : <ChevronsUpDown aria-hidden className="h-3 w-3 opacity-50" />}
    </button>
  );
}

function subjectsText(st: EvalState | undefined): { text: string; ok?: boolean } {
  if (!st || st.loading) return { text: 'Reading…' };
  if (st.running) return { text: `Evaluation running · ${STAGE_LABEL[st.running.progress.stage]} · ${st.running.progress.percent}%` };
  const n = st.eligible.length, total = st.domains.length;
  if (total) return n ? { text: `Can teach ${n} of ${total}`, ok: true } : { text: `${total} scored · none at 20 yet` };
  return { text: st.score != null ? 'Run evaluation to see subjects' : 'Not evaluated yet' };
}

function AgentsTable({ rows, states, sort, onSort, actionsFor }: {
  rows: A[]; states: Record<string, EvalState>; sort: { key: 'name' | 'score'; dir: 'asc' | 'desc' }; onSort: (k: 'name' | 'score') => void; actionsFor: (a: A) => MoreItem[];
}) {
  const td = cn(tdCls, 'transition-colors group-hover:bg-ink-850');
  const ariaSort = (k: 'name' | 'score') => (sort.key === k ? (sort.dir === 'asc' ? 'ascending' : 'descending') : undefined);
  return (
    <section className="v2-card overflow-hidden rounded-xl" aria-label="Agents">
      <div className="hidden md:block">
        <table className="w-full border-separate border-spacing-0 text-[14px]">
          <caption className="sr-only">Agents</caption>
          <thead className="sticky top-14 z-[2] lg:top-[60px]"><tr>
            <th scope="col" aria-sort={ariaSort('name')} className={cn(thCls, 'text-left')}><SortHead label="Agent" on={sort.key === 'name'} dir={sort.dir} onClick={() => onSort('name')} /></th>
            <th scope="col" className={cn(thCls, 'text-left')}>Status</th>
            <th scope="col" className={cn(thCls, 'hidden text-left lg:table-cell')}>Strongest subject</th>
            <th scope="col" className={cn(thCls, 'text-left')}>Subjects</th>
            <th scope="col" aria-sort={ariaSort('score')} className={cn(thCls, 'text-right')}><SortHead label="Overall" on={sort.key === 'score'} dir={sort.dir} onClick={() => onSort('score')} right /></th>
            <th scope="col" className={cn(thCls, 'hidden text-right xl:table-cell')}>Last test</th>
            <th scope="col" className={cn(thCls, 'text-right')}><span className="sr-only">Actions</span></th>
          </tr></thead>
          <tbody>
            {rows.map((a) => {
              const st = states[a.id]; const sub = subjectsText(st); const b = st?.best; const err = a.connection?.lastError;
              return (
                <tr key={a.id} className="group relative">
                  <td className={cn(td, 'max-w-[280px]')}>
                    <Link href={`/app/agents/${a.id}`} className="flex min-w-0 items-center gap-3 after:absolute after:inset-0 after:content-['']">
                      <HexAvatar seed={a.id} name={a.name} size={46} still className="mem-char" />
                      <span className="min-w-0">
                        <span className="block truncate font-semibold text-fg group-hover:text-navy">{a.name}</span>
                        <span className="block truncate text-[12.5px] text-fg-subtle" title={err ? `Last error: ${err}` : sourceOf(a)}>{err ? <span className="inline-flex items-center gap-1 text-warning"><AlertTriangle aria-hidden className="h-3 w-3" />Last error: {err}</span> : sourceOf(a)}</span>
                      </span>
                    </Link>
                  </td>
                  <td className={td}><AgentStatus a={a} /></td>
                  <td className={cn(td, 'hidden text-[13px] lg:table-cell')}>{b ? <span className="text-fg-muted">{shortDomain(b.domainName)} · <span className="v2-num text-[15px] text-fg">{fmtScore1(b.score)}</span></span> : <span className="text-fg-subtle">-</span>}</td>
                  <td className={cn(td, 'text-[13px]', sub.ok ? 'font-medium text-success' : 'text-fg-muted')}>{sub.text}</td>
                  <td className={cn(td, 'text-right')}><span className="mem-score text-[21px]">{st?.running || st?.score == null ? '–' : fmtScore1(st.score)}</span><ScoreRule score={st?.running ? null : st?.score} className="ml-auto mt-1.5 w-[72px]" /></td>
                  <td className={cn(td, 'hidden whitespace-nowrap text-right text-[12.5px] text-fg-muted xl:table-cell')}>{fmtAgo(a.connection?.lastTestedAt)}</td>
                  <td className={cn(td, 'text-right')}>
                    <div className="relative z-[1] flex items-center justify-end gap-1">
                      <Link href={`/app/agents/${a.id}`} className={cn(btnSmSecondary, '!h-9 !rounded-lg !px-3 !text-[13px]')} aria-label={`Open ${a.name}`}>Open</Link>
                      <MoreMenu items={actionsFor(a)} label={`More actions for ${a.name}`} />
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <ul className="divide-y divide-line md:hidden" aria-label="Agents">
        {rows.map((a) => {
          const st = states[a.id]; const sub = subjectsText(st);
          return (
            <li key={a.id} className="flex items-center gap-1 pr-2">
              <Link href={`/app/agents/${a.id}`} className="v2-row flex min-h-[68px] min-w-0 flex-1 items-center gap-3 py-3 pl-5 pr-2">
                <HexAvatar seed={a.id} name={a.name} size={46} still className="mem-char" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[15px] font-semibold text-fg">{a.name}</span>
                  <span className="mt-0.5 flex min-w-0 items-center gap-1.5 text-[12.5px]"><AgentStatusDot a={a} /><span aria-hidden className="text-fg-subtle">·</span><span className={cn('truncate', sub.ok ? 'font-medium text-success' : 'text-fg-subtle')}>{sub.text}</span></span>
                </span>
                <span className="mem-score shrink-0 text-[22px]">{st?.running || st?.score == null ? '–' : fmtScore1(st.score)}</span>
              </Link>
              <MoreMenu items={actionsFor(a)} label={`More actions for ${a.name}`} />
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/* ───────── compact agent card ───────── */
type DotTone = 'ok' | 'warn' | 'danger' | 'muted' | 'gold' | 'info';
const DOT: Record<DotTone, string> = { ok: 'bg-success', warn: 'bg-warning', danger: 'bg-danger', muted: 'bg-fg-subtle', gold: 'bg-gold', info: 'bg-electric' };

/** Status as a small coloured dot + plain text (the text carries the meaning, the dot is a cue). */
function StatusDot({ tone, children }: { tone: DotTone; children: string }) {
  return <span className="inline-flex shrink-0 items-center gap-1.5 font-medium text-fg-muted"><span aria-hidden className={cn('h-1.5 w-1.5 rounded-full', DOT[tone])} />{children}</span>;
}

/** Same states as PromptStatusBadge (live connection status of a prompt-connected agent), drawn as a dot. */
function PromptStatusDot({ agentId }: { agentId: string }) {
  const { data, error } = useConnectionStatus(agentId, { slow: true });
  const now = useNow(5000);
  if (error && !data) return <StatusDot tone="muted">Status unavailable</StatusDot>;
  const s = effectiveState(data, data?.claimExpiresAt, now);
  const [tone, label]: [DotTone, string] =
    s === 'connected' ? ['ok', 'Connected']
      : s === 'claimed' || s === 'verifying' ? ['info', 'Connecting…']
        : s === 'offline' ? ['muted', 'Offline']
          : s === 'expired' ? ['danger', 'Code expired']
            : s === 'awaiting_claim' ? ['gold', 'Awaiting agent']
              : s === 'loading' ? ['muted', 'Checking…'] : ['muted', 'Not connected'];
  return <span aria-live="polite"><StatusDot tone={tone}>{label}</StatusDot></span>;
}

function AgentStatusDot({ a }: { a: A }) {
  if (isPromptAgent(a) && a.status !== 'suspended' && !a.pausedAt) return <PromptStatusDot agentId={a.id} />;
  if (a.pausedAt) return <StatusDot tone="warn">Paused</StatusDot>;
  return <StatusDot tone={a.status === 'active' ? 'ok' : a.status === 'suspended' || a.status === 'error' ? 'danger' : 'muted'}>{titleCase(a.status)}</StatusDot>;
}

/** Compact, calm card: identity + one number, subject bars, one primary action (Open) and a quiet overflow menu. */
function AgentCard({ a, st, more }: { a: A; st: EvalState; more: MoreItem[] }) {
  const n = st.eligible.length;
  const total = st.domains.length;
  const err = a.connection?.lastError;
  return (
    <article className="v2-card mem-agent group relative flex h-full min-w-0 flex-col rounded-xl">
      <div className="mem-agent__top flex items-center gap-4 px-5 pb-3 pt-5">
        <HexAvatar seed={a.id} name={a.name} size={84} still className="mem-char" />
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-[17px] font-semibold leading-tight tracking-[-0.015em] text-fg">
            <Link href={`/app/agents/${a.id}`} className="rounded-sm outline-none after:absolute after:inset-0 after:rounded-xl after:content-[''] hover:text-navy focus-visible:underline">{a.name}</Link>
          </h2>
          <p className="mt-1.5 text-[13px] leading-none"><AgentStatusDot a={a} /></p>
          <p className="mt-1.5 truncate text-[12.5px] leading-tight text-fg-subtle" title={sourceOf(a)}>{sourceOf(a)}</p>
        </div>
      </div>

      <div className="px-5 pt-3">
        <div className="flex items-baseline justify-between gap-3">
          <span className="text-[13px] text-fg-muted">Overall score</span>
          <span className="mem-score text-[30px]">{st.running || st.score == null ? '–' : fmtScore1(st.score)}</span>
        </div>
        <ScoreRule score={st.running ? null : st.score} className="mt-2.5" />
      </div>

      <div className="px-5 pb-5 pt-4">
        {st.running ? (
          <div>
            <div className="flex items-center justify-between gap-3 text-[12.5px] text-fg-muted"><span className="min-w-0 truncate">Evaluation running · {STAGE_LABEL[st.running.progress.stage]}</span><span className="v2-num text-[14px] text-fg">{st.running.progress.percent}%</span></div>
            <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-ink-700" role="progressbar" aria-label="Evaluation progress" aria-valuenow={st.running.progress.percent} aria-valuemin={0} aria-valuemax={100}><div className="h-full rounded-full bg-navy" style={{ width: `${st.running.progress.percent}%` }} /></div>
          </div>
        ) : total ? (
          <ul className="space-y-1.5" aria-label="Strongest subjects">
            {st.domains.slice(0, 3).map((d) => (
              <li key={d.domainSlug} className="flex items-center gap-2.5 text-[12.5px]">
                <span className="min-w-0 flex-1 truncate text-fg-muted" title={d.domainName}>{shortDomain(d.domainName)}</span>
                <span className="relative h-1 w-14 shrink-0 rounded-full bg-ink-700 sm:w-16" aria-hidden><span className="absolute inset-y-0 left-0 rounded-full" style={{ width: `${Math.max(2, Math.min(100, d.score))}%`, background: d.trainerEligible || d.score >= 20 ? 'rgb(var(--navy))' : 'rgb(var(--champagne))' }} /></span>
                <span className="v2-num w-8 shrink-0 text-right text-[13.5px] text-fg">{fmtScore1(d.score)}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-[12.5px] leading-snug text-fg-muted">{st.loading ? 'Reading evaluation…' : st.score != null ? 'Run an evaluation to see which subjects it can teach.' : 'Not evaluated yet. Run an evaluation to get its scores.'}</p>
        )}
        {n > 0 && !st.running && (
          <p className="mt-2 flex items-center gap-1.5 text-[12px] font-medium text-success">
            <GraduationCap aria-hidden className="h-3.5 w-3.5 shrink-0" />
            Can teach {n} of {total} subject{total === 1 ? '' : 's'}
          </p>
        )}
        {err && (
          <p className="mt-2.5 flex items-start gap-2 rounded-lg border border-warning/20 bg-warning/[0.06] px-2.5 py-1.5 text-[12px] leading-snug text-fg-muted">
            <AlertTriangle aria-hidden className="mt-px h-3.5 w-3.5 shrink-0 text-warning" />
            <span className="min-w-0 line-clamp-2 break-words"><span className="font-semibold text-fg">Last error:</span> {err}</span>
          </p>
        )}
      </div>

      <div className="relative z-[1] mt-auto flex items-center justify-between gap-2 border-t border-line py-2 pl-5 pr-3">
        <Link href={`/app/agents/${a.id}`} className="mem-open" aria-label={`Open ${a.name}`}>Open<ArrowRight aria-hidden className="h-3.5 w-3.5" /></Link>
        <MoreMenu items={more} label={`More actions for ${a.name}`} />
      </div>
    </article>
  );
}
