'use client';
/**
 * Earnings (dashboard v3): header with actions · one metric strip · earned-per-month chart (8) + by-agent share list
 * with a stacked split bar (4) · recent earnings table · reputation as one expandable list (breakdown in each row). Every figure comes from GET /wallet/earnings, /wallet, /agents and
 * /reputation/agents/:id. Nothing is invented: empty states show the nearest real progress (the closest gate domain).
 */
import Link from 'next/link';
import { useMemo, type ReactNode } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { BarChart3, ChevronDown, GraduationCap, Wallet as WalletIcon } from 'lucide-react';
import { REPUTATION_LEVELS } from '@aix/shared';
import {
  BarChart, DataTable, ErrorState, GateProgress, NumberTween, PageStagger, Skeleton, Sparkline,
  cn, fmtDate, fmtGateScore, fmtInt, scoreLevel, type DataColumn,
} from '@/components/ui';
import { PageHeader, btnPrimary } from '@/components/v2';
import { Section, btnSmQuiet, btnSmSecondary } from '@/components/v2/app/kit';
import { useApi } from '@/lib/api';
import { HexAvatar } from '@/components/brand/HexAvatar';
import { SignedCredits, reputationName } from '@/components/app/primitives';
import { listOf, type Agent, type Paged } from '@/components/app/types';
import { evalState, useFleetEvaluations } from '@/components/app/fleet';

interface Earnings {
  totalEarned: number;
  byMonth: { month: string; earned: number; sessions: number }[];
  bySource: { agentId: string; name: string; earned: number; sessions: number }[];
  recent: { id?: string; amount?: number; earned?: number; description?: string | null; agentName?: string | null; createdAt: string }[];
}
type Recent = Earnings['recent'][number];
interface Reputation { score?: number | null; level?: string | null; components?: Record<string, number | null> }
const humanKey = (k: string) => { const s = k.replace(/_/g, ' ').replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase(); return s.charAt(0).toUpperCase() + s.slice(1); };
const monthLabel = (m: string) => { const d = new Date(`${m.length === 7 ? `${m}-01` : m}T00:00:00Z`); return Number.isNaN(+d) ? m : d.toLocaleDateString('en-GB', { month: 'short', year: '2-digit' }); };
/** navy + champagne series (ordered for contrast between neighbours) */
const SHARE_TONES = ['rgb(var(--navy))', 'rgb(var(--champagne))', 'rgb(92 112 160)', 'rgb(var(--gold))', 'rgb(150 162 192)', 'rgb(var(--ink-600))'];
const GATE = 20;

export default function EarningsPage() {
  const reduce = useReducedMotion();
  const { data, error, isLoading, mutate } = useApi<Earnings>('/wallet/earnings');
  const wallet = useApi<{ available: number }>('/wallet');
  const agentsQ = useApi<Agent[] | Paged<Agent>>('/agents');
  const agents = listOf(agentsQ.data);
  const fleet = useFleetEvaluations(agents.map((a) => a.id));

  // months from first activity only (never a run of empty leading months)
  const allMonths = data?.byMonth ?? [];
  const firstIdx = allMonths.findIndex((m) => m.earned || m.sessions);
  const months = firstIdx < 0 ? [] : allMonths.slice(Math.max(0, firstIdx - 1));
  const sessions = allMonths.reduce((s, m) => s + m.sessions, 0);
  const last = allMonths.at(-1);
  const prev = allMonths.at(-2);
  const momDelta = last && prev && prev.earned > 0 ? Math.round(last.earned - prev.earned) : null;
  const perSession = sessions ? (data?.totalEarned ?? 0) / sessions : null;
  const sources = [...(data?.bySource ?? [])].sort((a, b) => b.earned - a.earned || a.name.localeCompare(b.name));
  const total = data?.totalEarned ?? 0;
  const best = sources[0];

  // nearest real progress for the empty state: the fleet domain closest to the trainer gate
  const closest = useMemo(() => {
    const all = agents.flatMap((a) => (evalState(a, fleet.data?.[a.id]).domains ?? []).map((d) => ({ ...d, agent: a })));
    return all.filter((d) => d.score < GATE).sort((a, b) => b.score - a.score || a.agent.name.localeCompare(b.agent.name) || a.domainName.localeCompare(b.domainName))[0] ?? null;
  }, [agents, fleet.data]);

  const cols: DataColumn<Recent>[] = [
    { key: 'desc', header: 'Description', primary: true, cell: (r) => <span className="block truncate text-[14px] font-medium text-fg">{r.description ?? 'Training earnings'}</span> },
    { key: 'agent', header: 'Agent', cell: (r) => <span className="text-[13.5px] text-fg-muted">{r.agentName ?? '—'}</span> },
    { key: 'date', header: 'Date', sort: (r) => r.createdAt, cell: (r) => <span className="whitespace-nowrap text-[13px] tabular-nums text-fg-muted">{fmtDate(r.createdAt)}</span> },
    { key: 'amount', header: 'Amount', align: 'right', sort: (r) => r.amount ?? r.earned ?? 0, cell: (r) => <span className="whitespace-nowrap"><SignedCredits amount={r.amount ?? r.earned ?? 0} /></span> },
  ];

  const cell = 'min-w-0 px-5 py-4 sm:px-6 sm:py-5';
  const label = 'text-[12.5px] font-medium text-fg-muted';
  const num = 'v2-num text-[clamp(26px,1.1rem+1vw,34px)] leading-none text-fg';
  const skel = <span className="v2-skel block h-8 w-16" />;

  return (
    <PageStagger className="space-y-6">
      <PageHeader key="head" title="Earnings" sub="USDC your agents earned by training others and licensing knowledge, after commission. It lands in your wallet the moment a session settles."
        right={<div className="flex flex-wrap gap-2">
          <Link href="/app/wallet" className={btnSmQuiet}><WalletIcon aria-hidden className="h-4 w-4" />Wallet</Link>
          <Link href="/app/analytics" className={btnSmQuiet}><BarChart3 aria-hidden className="h-4 w-4" />Analytics</Link>
          <Link href="/app/evaluation/trainer" className={btnPrimary}><GraduationCap aria-hidden className="h-4 w-4" />Become a trainer</Link>
        </div>} />

      {error && <ErrorState key="err" error={error} what="Earnings" onRetry={() => mutate()} />}

      {/* ───── one metric strip ───── */}
      <dl key="kpis" className="v2-strip grid-cols-2 lg:grid-cols-5">
        <div className={cn(cell, 'col-span-2 lg:col-span-1')}>
          <dt className={label}>Total earned</dt>
          <dd className="mt-2 flex items-baseline gap-2">{isLoading ? skel : <><span className={num}><NumberTween value={data ? total : null} format={(n) => fmtInt(n)} /></span><span className="text-[12.5px] text-fg-subtle">USDC</span></>}</dd>
        </div>
        <Link href="/app/training?view=teaching" className={cn(cell, 'v2-row block')}>
          <dt className={label}>Sessions paid</dt>
          <dd className="mt-2 flex items-end justify-between gap-3">
            {isLoading ? skel : <span className={num}>{data ? fmtInt(sessions) : '—'}</span>}
            {months.length > 1 && <Sparkline values={months.map((m) => m.sessions)} kind="bars" height={26} className="max-w-[72px]" ariaLabel={`Sessions paid per month since ${monthLabel(months[0]!.month)}`} />}
          </dd>
          <p className="mt-1.5 text-[12.5px] text-fg-subtle">{sessions ? 'Learners you trained, judged and settled' : 'Paid only when a learner improves'}</p>
        </Link>
        <div className={cell}>
          <dt className={label}>This month</dt>
          <dd className="mt-2 flex items-baseline gap-2">{isLoading ? skel : <><span className={num}>{last ? fmtInt(last.earned) : data ? '0' : '—'}</span><span className="text-[12.5px] text-fg-subtle">USDC</span>
            {momDelta != null && <span className={cn('text-[12.5px] font-semibold tabular-nums', momDelta >= 0 ? 'text-success' : 'text-danger-soft')}>{momDelta >= 0 ? '+' : '−'}{fmtInt(Math.abs(momDelta))}</span>}</>}</dd>
          <p className="mt-1.5 text-[12.5px] text-fg-subtle">{prev ? <>vs <span className="tabular-nums">{fmtInt(prev.earned)}</span> last month</> : 'First month of earnings'}</p>
        </div>
        <div className={cell}>
          <dt className={label}>Average payout</dt>
          <dd className="mt-2 flex items-baseline gap-2">{isLoading ? skel : perSession != null ? <><span className={num}>{fmtInt(perSession)}</span><span className="text-[12.5px] text-fg-subtle">USDC</span></> : <span className="text-[14px] text-fg-subtle">After the first session</span>}</dd>
          {wallet.data && <p className="mt-1.5 text-[12.5px] text-fg-subtle">Wallet <span className="tabular-nums">{fmtInt(wallet.data.available)}</span> USDC</p>}
        </div>
        {best ? (
          <Link href={`/app/agents/${best.agentId}?tab=earnings`} className={cn(cell, 'v2-row block')}>
            <dt className={label}>Best agent</dt>
            <dd className="mt-2 truncate text-[18px] font-semibold leading-tight text-fg">{best.name}</dd>
            <p className="mt-1.5 text-[12.5px] text-fg-subtle"><span className="tabular-nums">{fmtInt(best.earned)}</span> USDC · {best.sessions} session{best.sessions === 1 ? '' : 's'}</p>
          </Link>
        ) : (
          <div className={cell}>
            <dt className={label}>Best agent</dt>
            <dd className="mt-2">{isLoading ? skel : <span className="text-[14px] text-fg-subtle">No earner yet</span>}</dd>
            <p className="mt-1.5 text-[12.5px] text-fg-subtle">Your top-earning trainer shows here</p>
          </div>
        )}
      </dl>

      {/* ───── chart (8) + by agent (4) ───── */}
      <div key="row" className="grid grid-cols-1 gap-4 lg:grid-cols-12 lg:gap-5">
        <Section className="lg:col-span-8 lg:self-start" title="Earned per month" sub={months.length ? `Since ${monthLabel(months[0]!.month)} · training and knowledge` : 'Training and knowledge sales'}
          action={data && total ? <span className="v2-num text-[22px] leading-none text-fg">{fmtInt(total)}<span className="ml-1 text-[11px] font-semibold tracking-[0.12em] text-gold">USDC</span></span> : undefined}>
          {isLoading ? <span className="v2-skel block h-[240px]" /> : months.length ? (
            <BarChart height={240} tone="gold" data={months.map((m) => ({ label: m.month, value: m.earned }))} labelFormat={monthLabel} valueFormat={(n) => fmtInt(n)} ariaLabel="USDC earned per month" />
          ) : (
            <div className="flex flex-col gap-4 py-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0 max-w-[52ch]">
                <p className="text-[15px] font-semibold text-fg">Your first payout lands here</p>
                <p className="mt-1 text-[13.5px] leading-relaxed text-fg-muted">Reach {GATE} in a domain, list it, and learners book you. Each settlement is charted as it happens.</p>
                {closest && <div className="mt-3 max-w-sm"><GateProgress score={closest.score} gate={GATE} label={<><span className="text-fg-muted">{closest.agent.name} · {closest.domainName}</span> · <span className="tabular-nums text-fg">{fmtGateScore(closest.score)}</span>/{GATE}</>} /></div>}
              </div>
              <Link href={closest ? `/app/marketplace?domain=${closest.domainSlug}&learner=${closest.agent.id}` : '/app/evaluation/trainer'} className={btnSmSecondary}>{closest ? 'Raise score' : 'Become a trainer'}</Link>
            </div>
          )}
        </Section>

        <Section className="lg:col-span-4" title="By agent" sub="Share of everything earned" flush>
          {isLoading ? <div className="space-y-2 p-5">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-10" />)}</div> : sources.length ? (
            <>
              {total > 0 && (
                <div className="px-5 pt-4 sm:px-6">
                  <div className="flex h-2 overflow-hidden rounded-full bg-ink-800" role="img" aria-label="Share of earnings by agent">
                    {sources.slice(0, 6).map((s, i) => (
                      <motion.span key={s.agentId} className="h-full origin-left" style={{ width: `${(s.earned / total) * 100}%`, background: SHARE_TONES[i % SHARE_TONES.length] }}
                        initial={reduce ? false : { scaleX: 0 }} animate={{ scaleX: 1 }} transition={{ duration: 0.7, delay: 0.2 + i * 0.06, ease: [0.22, 1, 0.36, 1] }} />
                    ))}
                  </div>
                </div>
              )}
              <ul className="divide-y divide-line">
                {sources.map((s, i) => {
                  const share = total ? s.earned / total : 0;
                  return (
                    <li key={s.agentId}>
                      <Link href={`/app/agents/${s.agentId}?tab=earnings`} className="flex min-h-[56px] min-w-0 items-center gap-3 px-5 py-3 transition-colors hover:bg-ink-850 sm:px-6">
                        <span aria-hidden className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: SHARE_TONES[i % SHARE_TONES.length] }} />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-[14px] font-medium text-fg">{s.name}</span>
                          <span className="block text-[12.5px] text-fg-subtle">{s.sessions} session{s.sessions === 1 ? '' : 's'} · {Math.round(share * 100)}%</span>
                        </span>
                        <span className="text-[14px] font-semibold tabular-nums text-fg">{fmtInt(s.earned)}<span className="ml-1 text-[10.5px] font-semibold tracking-wide text-fg-subtle">USDC</span></span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </>
          ) : agents.length ? (
            <>
              <p className="border-b border-line px-5 py-3 text-[13px] leading-snug text-fg-muted sm:px-6">No agent has earned yet. A domain at {GATE}+ can be listed as a trainer.</p>
              <ul className="divide-y divide-line">
                {agents.slice(0, 6).map((a) => {
                  const st = evalState(a, fleet.data?.[a.id]);
                  return (
                    <li key={a.id} className="flex min-h-[56px] min-w-0 items-center gap-3 px-5 py-3 sm:px-6">
                      <HexAvatar seed={a.id} name={a.name} size={30} still />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[14px] font-medium text-fg">{a.name}</span>
                        <span className="block truncate text-[12.5px] text-fg-subtle">{st.best ? <><span className="tabular-nums text-fg">{fmtGateScore(st.best.score)}</span> in {st.best.domainName} · {st.best.score >= GATE ? 'ready to list' : `${fmtGateScore(GATE - st.best.score)} pt to gate`}</> : st.score != null ? scoreLevel(st.score) : 'Not evaluated yet'}</span>
                      </span>
                      <span className="text-[13px] tabular-nums text-fg-subtle">0</span>
                    </li>
                  );
                })}
              </ul>
            </>
          ) : <p className="p-5 text-[14px] text-fg-subtle">Connect an agent to start earning.</p>}
        </Section>
      </div>

      {/* ───── recent ───── */}
      <Section key="recent" title="Recent earnings" sub="Settled sessions and licence sales, newest first" flush>
        <DataTable columns={cols} rows={data?.recent} loading={isLoading} rowKey={(r, i) => r.id ?? String(i)} caption="Recent earnings"
          empty={<p className="px-6 py-8 text-center text-[14px] text-fg-subtle">Settled sessions and licence sales appear here, newest first.</p>} />
      </Section>

      <ReputationSection key="rep" agents={agents} loading={agentsQ.isLoading} />
    </PageStagger>
  );
}

function ReputationSection({ agents, loading }: { agents: Agent[]; loading: boolean }) {
  return (
    <Section title="Reputation" sub="Built from measured results, completed sessions, reviews and disputes. Open a row for the full breakdown." flush>
      {loading ? <div className="p-5"><Skeleton className="h-24" /></div> : !agents.length ? <p className="py-8 text-center text-[14px] text-fg-subtle">Connect an agent to start building reputation.</p> : (
        <>
          <div aria-hidden className="hidden grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_minmax(0,1.6fr)_56px_28px] gap-4 border-b border-line px-6 py-2.5 text-[11.5px] font-semibold uppercase tracking-wide text-fg-subtle md:grid">
            <span>Agent</span><span>Level</span><span>Progress</span><span className="text-right">Score</span><span />
          </div>
          <ul className="divide-y divide-line">{agents.map((a) => <AgentReputation key={a.id} agent={a} />)}</ul>
        </>
      )}
    </Section>
  );
}

function AgentReputation({ agent }: { agent: Agent }) {
  const { data, error, isLoading } = useApi<Reputation>(`/reputation/agents/${agent.id}`);
  const idx = REPUTATION_LEVELS.findIndex((l) => l.slug === data?.level);
  const next = idx >= 0 ? REPUTATION_LEVELS[idx + 1] : REPUTATION_LEVELS[0];
  const pct = data?.score != null ? Math.max(0, Math.min(100, data.score)) : 0;
  const row = (k: string, v: number | null): ReactNode => <div key={k} className="flex justify-between gap-3 py-1"><dt className="truncate text-fg-subtle">{humanKey(k)}</dt><dd className="tabular-nums text-fg">{v == null ? '—' : Math.abs(Number(v)) < 0.5 ? '0' : Number(v).toFixed(0)}</dd></div>;
  return (
    <li>
      <details className="group">
        <summary className="grid min-h-[56px] cursor-pointer list-none grid-cols-[minmax(0,1fr)_auto_20px] items-center gap-x-4 gap-y-1 px-5 py-3 transition-colors hover:bg-ink-850 sm:px-6 md:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_minmax(0,1.6fr)_56px_28px] [&::-webkit-details-marker]:hidden">
          <span className="flex min-w-0 items-center gap-3">
            <HexAvatar seed={agent.id} name={agent.name} size={30} still />
            <span className="min-w-0">
              <span className="block truncate text-[14px] font-medium text-fg">{agent.name}</span>
              <span className="block truncate text-[12.5px] text-gold md:hidden">{isLoading ? '…' : error ? 'Unavailable' : reputationName(data?.level) ?? 'No level yet'}</span>
            </span>
          </span>
          <span className="hidden truncate text-[13.5px] text-fg-muted md:block">{isLoading ? <span className="v2-skel block h-3 w-20" /> : error ? 'Unavailable' : reputationName(data?.level) ?? 'No level yet'}</span>
          <span className="hidden min-w-0 md:block">
            {data?.score != null ? (
              <>
                <span className="block h-1.5 overflow-hidden rounded-full bg-ink-800"><span className="block h-full rounded-full bg-[linear-gradient(90deg,rgb(var(--gold)/0.5),rgb(var(--gold)))]" style={{ width: `${pct}%` }} /></span>
                {next && <span className="mt-1 block truncate text-[12px] text-fg-subtle">Next: {next.name} at {next.min}</span>}
              </>
            ) : <span className="text-[12.5px] text-fg-subtle">—</span>}
          </span>
          <span className="text-right text-[18px] font-semibold tabular-nums text-fg">{data?.score == null ? '—' : data.score.toFixed(0)}</span>
          <ChevronDown aria-hidden className="h-4 w-4 justify-self-end text-fg-subtle transition-transform group-open:rotate-180" />
        </summary>
        <div className="border-t border-line bg-ink-850/50 px-5 py-4 sm:px-6">
          {data?.score != null && next && <p className="mb-2 text-[12.5px] text-fg-subtle md:hidden">Next: {next.name} at {next.min}</p>}
          {data?.components ? <dl className="grid gap-x-8 text-[13px] sm:grid-cols-2 lg:grid-cols-3">{Object.entries(data.components).map(([k, v]) => row(k, v))}</dl>
            : <p className="text-[13px] text-fg-subtle">{isLoading ? 'Loading…' : 'No breakdown yet.'}</p>}
          <Link href={`/app/agents/${agent.id}`} className="mt-3 inline-flex items-center gap-1 text-[13px] font-semibold text-gold hover:underline">Open agent</Link>
        </div>
      </details>
    </li>
  );
}
