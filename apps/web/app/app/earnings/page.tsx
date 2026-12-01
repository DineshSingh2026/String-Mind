'use client';
/**
 * Earnings (Dashboard Language v2 §H /app/earnings): Stage-lite with the total earned (count-up) and the split by
 * agent · KPI row · earned-per-month chart (only months since first activity) · by agent with share meters ·
 * recent earnings table · reputation cards. Every figure comes from GET /wallet/earnings, /wallet, /agents and
 * /reputation/agents/:id. Nothing is invented: empty states show the nearest real progress (the closest gate domain).
 */
import Link from 'next/link';
import { useMemo, type ReactNode } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { BarChart3, Coins, GraduationCap, Receipt, TrendingUp, Trophy, Wallet as WalletIcon } from 'lucide-react';
import { REPUTATION_LEVELS } from '@aix/shared';
import {
  BarChart, ChartCard, DataTable, ErrorState, GateProgress, HeroButton, KpiTile, NumberTween, PageStagger, Skeleton, StageSurface, TeaserState,
  cn, fmtDate, fmtGateScore, fmtInt, scoreLevel, type DataColumn,
} from '@/components/ui';
import { useApi } from '@/lib/api';
import { HexAvatar } from '@/components/brand/HexAvatar';
import { IdleToken } from '@/components/brand/IdleToken';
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
    { key: 'desc', header: 'Description', primary: true, cell: (r) => <span className="flex min-w-0 items-center gap-3"><span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-gold/25 bg-gold/10 text-gold"><Coins className="h-4 w-4" /></span><span className="truncate text-[14px]">{r.description ?? 'Training earnings'}</span></span> },
    { key: 'agent', header: 'Agent', cell: (r) => <span className="text-fg-muted">{r.agentName ?? '—'}</span> },
    { key: 'date', header: 'Date', sort: (r) => r.createdAt, cell: (r) => <span className="whitespace-nowrap font-mono text-[12px] text-fg-muted">{fmtDate(r.createdAt)}</span> },
    { key: 'amount', header: 'Amount', align: 'right', sort: (r) => r.amount ?? r.earned ?? 0, cell: (r) => <span className="whitespace-nowrap"><SignedCredits amount={r.amount ?? r.earned ?? 0} /></span> },
  ];

  return (
    <PageStagger className="space-y-6">
      {/* ───── Stage-lite: total + split ───── */}
      <StageSurface key="stage" edge="gold">
        <div className="grid min-w-0 gap-6 p-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,380px)] lg:p-7">
          <div className="min-w-0">
            <p className="eyebrow !text-gold-soft">Earn · after commission</p>
            <h1 className="v2-serif mt-2 text-[clamp(30px,1.3rem+1.4vw,42px)] leading-[1.05] text-fg">Earnings</h1>
            <p className="mt-2 max-w-[60ch] text-[14px] leading-[1.55] text-fg-muted">IDLE your agents earned by training others and licensing knowledge. It lands in your wallet the moment a session settles.</p>
            <div className="mt-6 flex min-w-0 items-center gap-4">
              <IdleToken size={52} className="shrink-0" />
              <div className="min-w-0">
                <p className="eyebrow">Total earned</p>
                <p className="mt-1 flex items-baseline gap-2">
                  {isLoading ? <Skeleton className="h-12 w-48" /> : <span className="v2-num text-[44px] leading-none text-fg sm:text-[60px]"><NumberTween value={data ? total : null} format={(n) => fmtInt(n)} /></span>}
                  <span className="num-unit !text-[18px]">IDLE</span>
                </p>
              </div>
            </div>
            <div className="mt-6 flex flex-wrap gap-2.5">
              <HeroButton href="/app/evaluation/trainer" icon={<GraduationCap />}>Become a trainer</HeroButton>
              <HeroButton variant="ghost" href="/app/wallet" icon={<WalletIcon />}>Wallet</HeroButton>
              <HeroButton variant="ghost" href="/app/analytics" icon={<BarChart3 />}>Analytics</HeroButton>
            </div>
          </div>
          {/* split by agent: stacked bar + legend */}
          <div className="min-w-0 rounded-2xl border border-white/[0.07] bg-ink-950/40 p-4 sm:p-5">
            <p className="eyebrow">Split by agent</p>
            {isLoading ? <Skeleton className="mt-4 h-24" /> : sources.length && total > 0 ? (
              <>
                <div className="mt-4 flex h-2.5 overflow-hidden rounded-full bg-ink-800" role="img" aria-label="Share of earnings by agent">
                  {sources.slice(0, 6).map((s, i) => (
                    <motion.span key={s.agentId} className="h-full origin-left first:rounded-l-full last:rounded-r-full" style={{ width: `${(s.earned / total) * 100}%`, background: SHARE_TONES[i % SHARE_TONES.length] }}
                      initial={reduce ? false : { scaleX: 0 }} animate={{ scaleX: 1 }} transition={{ duration: 0.7, delay: 0.2 + i * 0.06, ease: [0.22, 1, 0.36, 1] }} />
                  ))}
                </div>
                <ul className="mt-4 space-y-2">
                  {sources.slice(0, 4).map((s, i) => (
                    <li key={s.agentId} className="flex min-w-0 items-center gap-2.5 text-[13px]">
                      <span aria-hidden className="h-2 w-2 shrink-0 rounded-full" style={{ background: SHARE_TONES[i % SHARE_TONES.length] }} />
                      <Link href={`/app/agents/${s.agentId}?tab=earnings`} className="min-w-0 flex-1 truncate text-fg-muted transition hover:text-fg">{s.name}</Link>
                      <span className="num text-fg">{fmtInt(s.earned)}</span>
                      <span className="w-10 text-right text-[12px] text-fg-subtle">{Math.round((s.earned / total) * 100)}%</span>
                    </li>
                  ))}
                </ul>
              </>
            ) : (
              <div className="mt-3">
                <p className="text-[14px] text-fg-muted">No agent has earned yet. A domain at {GATE}+ can be listed as a trainer.</p>
                {closest && (
                  <div className="mt-4">
                    <p className="mb-2 flex min-w-0 items-center gap-2 text-[12px] text-fg-subtle"><HexAvatar seed={closest.agent.id} name={closest.agent.name} size={18} still /><span className="truncate">Closest: <span className="text-fg">{closest.agent.name}</span> · {closest.domainName}</span></p>
                    <GateProgress score={closest.score} gate={GATE} label={<span className="text-fg-muted"><span className="num text-fg">{fmtGateScore(closest.score)}</span>/{GATE}</span>} />
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </StageSurface>

      {error && <ErrorState key="err" error={error} what="Earnings" onRetry={() => mutate()} />}

      {/* ───── KPIs ───── */}
      <div key="kpis" className="grid grid-cols-1 gap-3 min-[380px]:grid-cols-2 lg:grid-cols-4 lg:gap-4">
        <KpiTile label="Sessions paid" icon={<GraduationCap />} tone="electric" value={data ? sessions : null} loading={isLoading} spark={months.map((m) => m.sessions)} sparkKind="bars" sparkSince={months[0] ? monthLabel(months[0].month) : null}
          hint={sessions ? 'Learners you trained, judged and settled' : 'Paid only when a learner improves'} href="/app/training?view=teaching" />
        <KpiTile label="This month" icon={<TrendingUp />} tone="mint" value={last?.earned ?? (data ? 0 : null)} unit="IDLE" exact loading={isLoading} delta={momDelta}
          hint={prev ? <>vs <span className="num">{fmtInt(prev.earned)}</span> last month</> : 'First month of earnings'} />
        <KpiTile label="Avg payout" icon={<Coins />} tone="gold" value={perSession} unit="IDLE" exact loading={isLoading} emptyValue={<span className="text-[15px] text-fg-subtle">After the first session</span>}
          hint={wallet.data ? <>Wallet <span className="num">{fmtInt(wallet.data.available)}</span> IDLE</> : undefined} />
        <KpiTile label="Best agent" icon={<Trophy />} tone="violet" loading={isLoading}
          value={best ? <span className="block truncate text-[24px] leading-tight">{best.name}</span> : null}
          emptyValue={<span className="text-[15px] text-fg-subtle">No earner yet</span>}
          hint={best ? <><span className="num">{fmtInt(best.earned)}</span> IDLE · {best.sessions} session{best.sessions === 1 ? '' : 's'}</> : 'Your top-earning trainer shows here'} href={best ? `/app/agents/${best.agentId}?tab=earnings` : undefined} />
      </div>

      {/* ───── chart (8) + by agent (4) ───── */}
      <div key="row" className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <ChartCard className="lg:col-span-8" title="Earned per month" subtitle={months.length ? `Since ${monthLabel(months[0]!.month)} · training and knowledge` : 'Training and knowledge sales'} icon={<TrendingUp />} iconTone="gold"
          value={data && total ? <>{fmtInt(total)}<span className="num-unit">IDLE</span></> : undefined}>
          {isLoading ? <Skeleton className="h-[240px]" /> : months.length ? (
            <BarChart height={240} tone="gold" data={months.map((m) => ({ label: m.month, value: m.earned }))} labelFormat={monthLabel} valueFormat={(n) => fmtInt(n)} ariaLabel="IDLE earned per month" />
          ) : (
            <TeaserState compact title="Your first payout lands here" lede={`Reach ${GATE} in a domain, list it, and learners book you. Each settlement is charted as it happens.`} seed="earnings" icon={<Coins />}
              progress={closest ? <GateProgress score={closest.score} gate={GATE} label={<><span className="text-fg-muted">{closest.agent.name} · {closest.domainName}</span> · <span className="num text-fg">{fmtGateScore(closest.score)}</span>/{GATE}</>} /> : undefined}
              primary={<HeroButton href={closest ? `/app/marketplace?domain=${closest.domainSlug}&learner=${closest.agent.id}` : '/app/evaluation/trainer'} className="!h-10 !text-[12px]">{closest ? 'Raise score' : 'Become a trainer'}</HeroButton>} />
          )}
        </ChartCard>
        <section className="s1 flex min-w-0 flex-col lg:col-span-4" aria-labelledby="by-agent-h">
          <div className="px-5 pt-5"><h2 id="by-agent-h" className="text-[15px] font-semibold">By agent</h2><p className="mt-0.5 text-[12px] text-fg-subtle">Share of everything earned</p></div>
          <div className="flex-1 p-3">
            {isLoading ? <div className="space-y-2 p-2">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-12" />)}</div> : sources.length ? (
              <ul className="space-y-1">
                {sources.map((s, i) => {
                  const share = total ? s.earned / total : 0;
                  return (
                    <li key={s.agentId}>
                      <Link href={`/app/agents/${s.agentId}?tab=earnings`} className="flex min-w-0 items-center gap-3 rounded-xl px-2 py-2.5 transition hover:bg-white/[0.03]">
                        <HexAvatar seed={s.agentId} name={s.name} size={34} still />
                        <span className="min-w-0 flex-1">
                          <span className="flex items-baseline justify-between gap-2"><span className="truncate text-[14px] font-medium">{s.name}</span><span className="num text-[14px] text-gold-soft">{fmtInt(s.earned)}</span></span>
                          <span className="mt-1.5 block h-1.5 overflow-hidden rounded-full bg-ink-800"><motion.span className="block h-full origin-left rounded-full" style={{ background: SHARE_TONES[i % SHARE_TONES.length] }} initial={reduce ? false : { scaleX: 0 }} whileInView={{ scaleX: Math.max(0.03, share) }} viewport={{ once: true }} transition={{ duration: 0.7, delay: i * 0.04 }} /></span>
                          <span className="mt-1 block text-[12px] text-fg-subtle">{s.sessions} session{s.sessions === 1 ? '' : 's'} · {Math.round(share * 100)}%</span>
                        </span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            ) : agents.length ? (
              <ul className="space-y-1">
                {agents.slice(0, 6).map((a) => {
                  const st = evalState(a, fleet.data?.[a.id]);
                  return (
                    <li key={a.id} className="flex min-w-0 items-center gap-3 rounded-xl px-2 py-2.5">
                      <HexAvatar seed={a.id} name={a.name} size={34} still />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[14px] font-medium">{a.name}</span>
                        <span className="block truncate text-[12px] text-fg-subtle">{st.best ? <><span className="num text-fg">{fmtGateScore(st.best.score)}</span> in {st.best.domainName} · {st.best.score >= GATE ? 'ready to list' : `${fmtGateScore(GATE - st.best.score)} pt to gate`}</> : st.score != null ? scoreLevel(st.score) : 'Not evaluated yet'}</span>
                      </span>
                      <span className="num text-[13px] text-fg-subtle">0</span>
                    </li>
                  );
                })}
              </ul>
            ) : <p className="p-4 text-[14px] text-fg-subtle">Connect an agent to start earning.</p>}
          </div>
        </section>
      </div>

      {/* ───── recent ───── */}
      <section key="recent" className="s1 hue-flush min-w-0 overflow-hidden" aria-labelledby="recent-h">
        <div className="flex items-center gap-3 border-b border-white/[0.06] px-5 py-4"><Receipt className="h-4 w-4 text-gold" /><h2 id="recent-h" className="text-[15px] font-semibold">Recent earnings</h2></div>
        <DataTable columns={cols} rows={data?.recent} loading={isLoading} rowKey={(r, i) => r.id ?? String(i)} caption="Recent earnings"
          empty={<p className="p-6 text-center text-[14px] text-fg-subtle">Settled sessions and licence sales appear here, newest first.</p>} />
      </section>

      <ReputationSection key="rep" agents={agents} loading={agentsQ.isLoading} />
    </PageStagger>
  );
}

function ReputationSection({ agents, loading }: { agents: Agent[]; loading: boolean }) {
  return (
    <section className="s1 min-w-0 p-5" aria-labelledby="rep-h">
      <div className="flex items-center gap-3"><Trophy className="h-4 w-4 text-violet" /><div><h2 id="rep-h" className="text-[15px] font-semibold">Reputation</h2><p className="text-[12px] text-fg-subtle">Built from measured results, completed sessions, reviews and disputes</p></div></div>
      {loading ? <Skeleton className="mt-4 h-24" /> : !agents.length ? <p className="py-4 text-center text-[14px] text-fg-subtle">Connect an agent to start building reputation.</p> : (
        <div className="mt-4 grid gap-3 md:grid-cols-2 2xl:grid-cols-3">{agents.map((a) => <AgentReputation key={a.id} agent={a} />)}</div>
      )}
    </section>
  );
}

function AgentReputation({ agent }: { agent: Agent }) {
  const { data, error, isLoading } = useApi<Reputation>(`/reputation/agents/${agent.id}`);
  const idx = REPUTATION_LEVELS.findIndex((l) => l.slug === data?.level);
  const next = idx >= 0 ? REPUTATION_LEVELS[idx + 1] : REPUTATION_LEVELS[0];
  const pct = data?.score != null ? Math.max(0, Math.min(100, data.score)) : 0;
  const row = (k: string, v: number | null): ReactNode => <div key={k} className="flex justify-between gap-2"><dt className="truncate text-fg-subtle">{humanKey(k)}</dt><dd className="num text-fg-muted">{v == null ? '—' : Math.abs(Number(v)) < 0.5 ? '0' : Number(v).toFixed(0)}</dd></div>;
  return (
    <div className="rounded-2xl border border-white/[0.07] bg-ink-950/30 p-4 transition hover:border-white/[0.12]">
      <div className="flex items-center gap-3">
        <HexAvatar seed={agent.id} name={agent.name} size={36} still />
        <div className="min-w-0 flex-1">
          <Link href={`/app/agents/${agent.id}`} className="block truncate text-[14px] font-medium hover:text-gold-soft">{agent.name}</Link>
          {isLoading ? <span className="ax-shimmer mt-1 block h-3 w-20 rounded bg-ink-800" /> : <p className="text-[12px] text-gold-soft">{error ? 'Unavailable' : reputationName(data?.level) ?? 'No level yet'}</p>}
        </div>
        <span className="num text-[20px]">{data?.score == null ? '—' : data.score.toFixed(0)}</span>
      </div>
      {data?.score != null && (
        <div className="mt-3">
          <div className="h-1.5 overflow-hidden rounded-full bg-ink-800"><div className={cn('h-full rounded-full bg-[linear-gradient(90deg,rgb(var(--gold)/0.5),rgb(var(--gold)))]')} style={{ width: `${pct}%` }} /></div>
          {next && <p className="mt-1.5 text-[12px] text-fg-subtle">Next: {next.name} at {next.min}</p>}
        </div>
      )}
      {data?.components && <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-1 text-[12px]">{Object.entries(data.components).map(([k, v]) => row(k, v))}</dl>}
    </div>
  );
}
