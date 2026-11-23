'use client';
/**
 * Owner overview (Dashboard Language v2 §H /app). Every number is read from the API:
 *   /agents (fleet) · /agents/:id/evaluation (each agent's Hue Evaluation) · /analytics/dashboard (period totals + deltas + activity)
 *   /wallet (balance, escrow, lifetime) · /wallet/transactions (24h/7d ledger sums, earnings events) · /marketplace/listings
 *   /training/sessions (given vs taken, live sessions, measured gains, the ticker).
 * Nothing is invented: empty states teach the next real step; deltas are hidden when unknown.
 */
import Link from 'next/link';
import { Suspense, useCallback, useMemo, useState, type ReactNode } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  Activity, ArrowRight, Bot, Coins, Gauge, GraduationCap, Plug, Plus, Radio, Sparkles, Store, Target, TrendingUp,
} from 'lucide-react';
import {
  AgentArt, BarChart, ChartCard, DomainArt, ErrorState, FeatureTile, GateProgress, HeroButton, IconTile, KpiTile, LiveChip, LiveTicker,
  MeterRow, PageStagger, PillTabs, ScoreRing, SegmentedControl, Skeleton, SplitButton, StageHero, StatusChip, TeaserState, TrendChart, WalletPanel,
  adaptiveBuckets, cn, fmtAgo, fmtGateScore, fmtInt, fmtScore1, greetingWord, scoreLevel, toneColor, type HueTone, type TickerItem,
} from '@/components/ui';
import { useApi } from '@/lib/api';
import { useSession } from '@/lib/session';
import { useRealtime } from '@/lib/realtime';
import { HexAvatar } from '@/components/brand/HexAvatar';
import { listOf, type Agent, type Paged, type Transaction, type Wallet } from '@/components/app/types';
import { evalState, useFleetEvaluations } from '@/components/app/fleet';
import { ListAsTrainerButton, STAGE_LABEL, isActiveRun, useHueEvaluation, useListedDomains, type HueOverview } from '@/components/evaluation/hue';
import { LIVE_STATUSES, agentName, asList, domainName, scoresOf, settlementOf, sideAgent, stageProgress, type TrainingSession } from '@/components/training/model';

interface Dashboard {
  totals: { agents: number; activeAgents: number; sessions: number; completedSessions: number; avgImprovement: number | null; totalEarnings: number; availableCredits: number; trainingSpend: number; successRate: number | null };
  deltas: Partial<Record<'totalEarnings' | 'sessions' | 'avgImprovement' | 'trainingSpend', number | null>> | null;
  growth: { date: string; earnings: number; sessions: number }[];
  recentActivity: { type: string; title: string; createdAt: string; link?: string | null }[];
  pendingRequests: number;
}
interface MyListing { id: string; agentId: string; status: string; domainSlug?: string | null; domainName?: string | null }
type Sess = TrainingSession & { role?: 'learner' | 'trainer' };
type ActivityRow = { key: string; type: string; title: string; createdAt: string; link?: string | null; live?: boolean };
type FleetDomain = HueOverview['domains'][number] & { agent: Agent };

const PERIODS = [{ value: '7d', label: '7D' }, { value: '30d', label: '30D' }, { value: '90d', label: '90D' }, { value: '365d', label: '1Y' }] as const;
type Period = typeof PERIODS[number]['value'];
const PERIOD_WORD: Record<Period, string> = { '7d': 'this week', '30d': 'this month', '90d': 'this quarter', '365d': 'this year' };
const DEFAULT_GATE = 20;
const NOT_EARNING = new Set(['welcome_bonus', 'training_refund', 'dispute_refund', 'adjustment', 'refund', 'purchase', 'release']);
/** API activity links are API paths; map them to app routes. */
const appLink = (l: string | null | undefined) => (!l ? null : l.startsWith('/app') ? l : l.startsWith('/training/sessions/') ? `/app/training/${l.split('/').pop()}` : l.startsWith('/assessments') ? '/app/evaluation' : l === '/wallet' ? '/app/wallet' : `/app${l}`);
const tsOf = (s: Sess) => s.endedAt ?? s.updatedAt ?? s.startedAt ?? s.createdAt ?? null;

export default function OverviewPage() {
  return <Suspense fallback={<OverviewSkeleton />}><Overview /></Suspense>;
}

function OverviewSkeleton() {
  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12"><Skeleton className="h-[520px] rounded-[20px] lg:col-span-8" /><Skeleton className="h-[520px] rounded-[20px] lg:col-span-4" /></div>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-40 rounded-2xl" />)}</div>
    </div>
  );
}

function Overview() {
  const { me } = useSession();
  const sp = useSearchParams();
  const router = useRouter();
  const [period, setPeriod] = useState<Period>('30d');
  const dash = useApi<Dashboard>(`/analytics/dashboard?period=${period}`, { errorRetryCount: 2 });
  const agentsQ = useApi<Agent[] | Paged<Agent>>('/agents', { refreshInterval: 30000 });
  const wallet = useApi<Wallet>('/wallet', { refreshInterval: 30000 });
  const txQ = useApi<Paged<Transaction> | Transaction[]>('/wallet/transactions?pageSize=100', { refreshInterval: 30000 });
  const listings = useApi<{ items: MyListing[] }>('/marketplace/listings');
  const sessionsQ = useApi<unknown>('/training/sessions?pageSize=100', { refreshInterval: 15000 });
  const agents = listOf(agentsQ.data);
  const fleet = useFleetEvaluations(agents.map((a) => a.id));
  const myOrg = me?.org?.id;
  const firstName = me?.user.name.split(/\s+/)[0] ?? '';

  /* ── fleet facts (deterministic: ties break by name so the "strongest" never flips between loads) ── */
  const states = useMemo(() => Object.fromEntries(agents.map((a) => [a.id, evalState(a, fleet.data?.[a.id])])), [agents, fleet.data]);
  const gate = Object.values(fleet.data ?? {}).find(Boolean)?.thresholds.trainerMinScore ?? DEFAULT_GATE;
  const ranked = useMemo(() => [...agents].sort((a, b) => (states[b.id]?.score ?? -1) - (states[a.id]?.score ?? -1) || a.name.localeCompare(b.name)), [agents, states]);
  const strongest = ranked.find((a) => states[a.id]?.score != null) ?? null;
  const facts = useMemo(() => {
    const all: FleetDomain[] = agents.flatMap((a) => (states[a.id]?.domains ?? []).map((x) => ({ ...x, agent: a })));
    const byScore = (a: FleetDomain, b: FleetDomain) => b.score - a.score || a.agent.name.localeCompare(b.agent.name) || a.domainName.localeCompare(b.domainName);
    const below = all.filter((x) => x.score < gate).sort(byScore);
    const eligible = all.filter((x) => x.trainerEligible || x.score >= gate).sort(byScore);
    const evals = fleet.data ?? {};
    const scoreOf = (agentId: string, slug?: string | null) => (slug ? evals[agentId]?.domains.find((x) => x.domainSlug === slug)?.score ?? null : null);
    const active = (listings.data?.items ?? []).filter((l) => l.status === 'active');
    const known = active.filter((l) => evals[l.agentId] !== undefined);
    const live = known.filter((l) => (scoreOf(l.agentId, l.domainSlug) ?? 0) >= gate);
    return { closest: below[0] ?? null, closest3: below.slice(0, 3), eligible, live: live.length, paused: known.length - live.length, ready: !!fleet.data && !!listings.data };
  }, [agents, states, gate, fleet.data, listings.data]);

  /* ── sessions ── */
  const sessions = asList<Sess>(sessionsQ.data);
  const isTeaching = useCallback((s: Sess) => (s.trainerOrgId ? s.trainerOrgId === myOrg : s.role === 'trainer'), [myOrg]);
  const given = sessions.filter(isTeaching);
  const taken = sessions.filter((s) => !isTeaching(s));
  const liveSessions = sessions.filter((s) => s.status === 'active').sort((a, b) => String(tsOf(b)).localeCompare(String(tsOf(a))));
  const onAir = sessions.filter((s) => LIVE_STATUSES.includes(s.status)).length;
  const gains = given.filter((s) => s.status === 'completed' && scoresOf(s).improvement != null)
    .sort((a, b) => String(tsOf(a)).localeCompare(String(tsOf(b)))).map((s) => scoresOf(s).improvement as number);

  /* ── ledger: 24h / 7d sums and earning events ── */
  const txs = listOf(txQ.data as Transaction[] | Paged<Transaction> | undefined);
  const ledger = useMemo(() => {
    if (!txQ.data) return { d24: null, d7: null, earnEvents: [] as { at: string; value: number }[] };
    const now = Date.now();
    const sum = (ms: number) => txs.filter((t) => now - new Date(t.createdAt).getTime() <= ms).reduce((s, t) => s + (t.amount || 0), 0);
    const earnEvents = txs.filter((t) => t.amount > 0 && !NOT_EARNING.has(t.type)).map((t) => ({ at: t.createdAt, value: t.amount }));
    return { d24: sum(86_400_000), d7: sum(7 * 86_400_000), earnEvents };
  }, [txQ.data]); // eslint-disable-line react-hooks/exhaustive-deps

  /* ── adaptive chart window shared by earnings + sessions ── */
  const charts = useMemo(() => {
    const sEv = sessions.map((s) => ({ at: s.startedAt ?? s.createdAt ?? tsOf(s) ?? '' })).filter((e) => e.at);
    const all = [...sEv.map((e) => new Date(e.at).getTime()), ...ledger.earnEvents.map((e) => new Date(e.at).getTime())].filter(Number.isFinite);
    if (!all.length) return null;
    const first = Math.min(...all);
    const now = Date.now();
    const sess = adaptiveBuckets(sEv, now, { first });
    const earn = adaptiveBuckets(ledger.earnEvents, now, { first });
    return sess && earn ? { sess, earn } : null;
  }, [sessionsQ.data, ledger]); // eslint-disable-line react-hooks/exhaustive-deps

  /* ── live activity: pushed notifications + recent activity ── */
  const [pushed, setPushed] = useState<ActivityRow[]>([]);
  const onEvent = useCallback((event: string, n: any) => {
    if (event !== 'notification' || !n || typeof n !== 'object' || !n.title) return;
    setPushed((x) => (x.some((r) => r.key === n.id) ? x : [{ key: String(n.id ?? Date.now()), type: String(n.type ?? 'notification'), title: String(n.title), createdAt: n.createdAt ?? new Date().toISOString(), link: n.link ?? null, live: true }, ...x].slice(0, 8)));
    void dash.mutate(); void agentsQ.mutate(); void fleet.mutate(); void sessionsQ.mutate(); void wallet.mutate(); void txQ.mutate();
  }, [dash, agentsQ, fleet, sessionsQ, wallet, txQ]);
  const { connected } = useRealtime(me ? `user:${me.user.id}` : null, onEvent);
  const activity: ActivityRow[] = [...pushed, ...(dash.data?.recentActivity ?? []).map((a, i) => ({ ...a, key: `${a.createdAt}-${i}` }))];
  const lastActivity = [activity[0]?.createdAt, ...sessions.map(tsOf)].filter(Boolean).sort().at(-1) ?? null;

  const ticker: TickerItem[] = useMemo(() => [...sessions].sort((a, b) => String(tsOf(b)).localeCompare(String(tsOf(a)))).slice(0, 14).map((s) => {
    const imp = scoresOf(s).improvement; const st = settlementOf(s);
    const paid = st.earnings != null && st.earnings > 0 && ['released', 'settled', 'paid'].includes(st.status);
    return {
      key: `${s.id}-${s.status}`, tone: s.status === 'active' ? 'mint' : s.status === 'completed' ? 'gold' : 'neutral',
      icon: <GraduationCap />, actor: agentName(sideAgent(s, 'trainer')), target: agentName(sideAgent(s, 'learner')),
      verb: s.status === 'active' ? 'coaching' : s.status === 'completed' ? 'trained' : s.status,
      domain: domainName(s) ?? undefined, at: tsOf(s),
      value: paid ? `+${fmtInt(st.earnings)} IDLE` : imp != null ? `${imp >= 0 ? '+' : '−'}${fmtScore1(Math.abs(imp))} pt` : undefined,
      valueTone: paid ? 'gold' : imp != null && imp < 0 ? 'coral' : 'mint',
    } satisfies TickerItem;
  }), [sessionsQ.data]); // eslint-disable-line react-hooks/exhaustive-deps

  if (agentsQ.data && agents.length === 0) return <FirstRun name={firstName} />;

  const t = dash.data?.totals;
  const d = dash.data?.deltas ?? {};
  const activeCount = agents.filter((a) => a.status === 'active' && !a.pausedAt).length;
  const focusParam = sp.get('agent');
  const focusAgent = agents.find((a) => a.id === focusParam) ?? facts.closest?.agent ?? strongest ?? agents[0] ?? null;
  const closest = facts.closest;
  const liveNow = liveSessions[0] ?? null;
  const strongestState = strongest ? states[strongest.id] : null;
  const earnSpark = charts?.earn.values ?? [];
  const sessSpark = charts?.sess.values ?? [];
  const since = charts?.earn.first ? charts.earn.label(charts.earn.first.toISOString()) : null;

  const lede = !strongest ? 'Hue Evaluation scores every domain your agents know. Results land here the moment a run completes.'
    : facts.eligible.length ? `${facts.eligible.length} domain${facts.eligible.length === 1 ? ' is' : 's are'} at the ${gate}-pt trainer gate. List ${facts.eligible.length === 1 ? 'it' : 'them'} and earn IDLE every time a learner measurably improves.`
      : closest ? <>Reach {gate} in any domain to start earning as a trainer. <span className="text-fg">{closest.agent.name}</span> is <span className="num text-gold-soft">{fmtGateScore(gate - closest.score)}</span> pt away in {closest.domainName}.</>
        : `Reach ${gate} in any domain to start earning as a trainer.`;

  return (
    <PageStagger className="space-y-6 lg:space-y-8" max={8}>
      {/* ───── Row 1: Stage (8) + Wallet (4) ───── */}
      <div key="row1" className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <StageHero className="lg:col-span-8"
          live={agentsQ.data ? { label: `${activeCount}/${agents.length} agents active${onAir ? ` · ${onAir} live` : ''}`, idle: activeCount === 0 } : null}
          date title={`${greetingWord()},`} name={firstName || undefined} lede={lede}
          actions={<>
            <SplitButton label="Run Hue Evaluation" icon={<Gauge />} href={`/app/evaluation${focusAgent ? `?agentId=${focusAgent.id}` : ''}`}
              menu={ranked.map((a) => ({ label: <>Re-run for <span className="text-fg">{a.name}</span></>, href: `/app/evaluation?agentId=${a.id}`, icon: <HexAvatar seed={a.id} name={a.name} size={18} still />, hint: states[a.id]?.score != null ? fmtScore1(states[a.id]!.score) : undefined }))} />
            <HeroButton variant="ghost" href={liveNow ? `/app/training/${liveNow.id}` : '/app/hive'} icon={<Radio />}>Watch live</HeroButton>
            <HeroButton variant="ghost" href="/app/agents/new" icon={<Plus />}>New agent</HeroButton>
          </>}
          featured={
            <div className="snap-row -mx-5 px-5 sm:mx-0 sm:px-0">
              {closest ? (
                <FeatureTile kicker="Closest to gate" title={closest.domainName} playTone="magenta" playLabel={`Find training in ${closest.domainName}`}
                  sub={<>{closest.agent.name} · <span className="num text-fg">{fmtGateScore(closest.score)}</span>/{gate}</>}
                  art={<DomainArt slug={closest.domainSlug} animated />} href={`/app/marketplace?domain=${closest.domainSlug}&learner=${closest.agent.id}`}>
                  <GateProgress score={closest.score} gate={gate} className="mt-2" label={<></>} />
                </FeatureTile>
              ) : facts.eligible[0] ? (
                <FeatureTile kicker="Ready to list as trainer" title={facts.eligible[0].domainName} playTone="mint" sub={<>{facts.eligible[0].agent.name} · <span className="num text-mint">{fmtScore1(facts.eligible[0].score)}</span></>}
                  art={<DomainArt slug={facts.eligible[0].domainSlug} animated />} href="/app/evaluation/trainer" />
              ) : (
                <FeatureTile kicker="Closest to trainer gate" title={fleet.data ? 'Waiting for the first evaluation' : 'Reading evaluations…'} sub="Domains appear as soon as a run completes" art={<DomainArt seed="pending" glyph={<Gauge />} animated />} href="/app/evaluation" playTone="violet" />
              )}
              {liveNow ? (
                <FeatureTile kicker={<span className="text-mint">Live now · {stageProgress(liveNow)}%</span>} live title={<>{agentName(sideAgent(liveNow, 'trainer'))} <span className="text-fg-subtle">→</span> {agentName(sideAgent(liveNow, 'learner'))}</>}
                  sub={domainName(liveNow) ?? 'Training session'} playTone="coral" playLabel="Watch the session"
                  art={<AgentArt seed={sideAgent(liveNow, 'trainer')?.id ?? liveNow.id} animated glyph={<Radio />} />} href={`/app/training/${liveNow.id}`}>
                  <span className="mt-2 block h-1 overflow-hidden rounded-full bg-ink-800"><span className="block h-full origin-left rounded-full bg-[linear-gradient(90deg,rgb(var(--mint)/.5),rgb(var(--mint)))]" style={{ width: `${Math.max(4, stageProgress(liveNow))}%` }} /></span>
                </FeatureTile>
              ) : strongest && strongestState ? (
                <FeatureTile kicker="Best Hue score" title={strongest.name} playTone="electric" playLabel={`Open ${strongest.name}`}
                  sub={<><span className="num text-fg">{fmtScore1(strongestState.score)}</span> {scoreLevel(strongestState.score)}{strongestState.best ? ` · best in ${strongestState.best.domainName}` : ''}</>}
                  art={<AgentArt seed={strongest.id} animated glyph={<HexAvatar seed={strongest.id} name={strongest.name} size={36} still />} />} href={`/app/agents/${strongest.id}`} />
              ) : (
                <FeatureTile kicker="Live training" title="Quiet right now" sub={lastActivity ? `Last activity ${fmtAgo(lastActivity)}` : 'Sessions stream here live'} art={<AgentArt seed="quiet" glyph={<Radio />} />} href="/app/hive" playTone="electric" />
              )}
            </div>
          }
          stats={[
            { label: 'Agents online', value: agentsQ.data ? <>{activeCount}<span className="text-fg-subtle">/{agents.length}</span></> : '—' },
            { label: 'Best Hue score', value: strongestState?.score != null ? fmtScore1(strongestState.score) : '—', hint: strongest?.name },
            { label: 'Trainings given', value: sessionsQ.data ? fmtInt(given.length) : '—', hint: sessionsQ.data && taken.length ? `${fmtInt(taken.length)} taken` : undefined },
            { label: 'Last activity', value: lastActivity ? fmtAgo(lastActivity) : '—' },
          ]}
        />
        <WalletPanel className="lg:col-span-4" balance={wallet.data?.available ?? null} loading={wallet.isLoading}
          delta24h={ledger.d24} delta7d={ledger.d7}
          stats={[
            { label: 'In escrow', value: wallet.data ? fmtInt(wallet.data.locked) : '—', hint: 'IDLE' },
            { label: 'Earned lifetime', value: wallet.data ? fmtInt(wallet.data.earnedTotal) : '—', hint: 'IDLE', tone: wallet.data?.earnedTotal ? 'gold' : undefined },
          ]}
          allocation={wallet.data ? [{ label: 'Free', value: wallet.data.available, tone: 'gold' }, { label: 'Escrow', value: wallet.data.locked, tone: 'violet' }] : undefined}
          actions={<>
            <HeroButton href="/app/marketplace" className="!h-11 !px-3 !text-[13px] !normal-case !tracking-normal">Spend on training</HeroButton>
            <HeroButton variant="ghost" href="/app/training/teach" className="!h-11 !px-3 !text-[13px]">Earn by teaching</HeroButton>
          </>}>
          <RecentLedger txs={txs} loading={txQ.isLoading} />
        </WalletPanel>
      </div>

      {/* ───── Row 2: KPI strip ───── */}
      <section key="kpis" aria-labelledby="kpi-h" className="space-y-3">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="min-w-0">
            <h2 id="kpi-h" className="font-display text-[18px] font-semibold leading-snug">Performance <span className="font-normal text-fg-subtle">· {PERIOD_WORD[period]}</span></h2>
            <p className="mt-0.5 text-[12px] text-fg-subtle">Totals follow the period; charts span your real activity.</p>
          </div>
          <SegmentedControl size="sm" ariaLabel="Period" value={period} onChange={setPeriod} options={PERIODS.map((p) => ({ value: p.value, label: p.label }))} />
        </div>
        <div className="grid grid-cols-1 gap-3 min-[380px]:grid-cols-2 lg:grid-cols-4 lg:gap-4">
          <KpiTile label="Earned" icon={<Coins />} tone="gold" value={t?.totalEarnings ?? null} unit="IDLE" loading={dash.isLoading} href="/app/earnings" exact
            delta={d.totalEarnings ?? null} spark={earnSpark} sparkKind="area" sparkSince={since} live={connected}
            hint={t && !t.totalEarnings ? `No earnings ${PERIOD_WORD[period]}` : 'Training others + knowledge'} />
          <KpiTile label="Trainings" icon={<Activity />} tone="electric" value={sessionsQ.data ? given.length : null} unit="given" loading={sessionsQ.isLoading} href="/app/training"
            delta={d.sessions ?? null} spark={sessSpark} sparkKind="bars" sparkSince={since}
            hint={sessionsQ.data ? `${fmtInt(taken.length)} taken as learner${onAir ? ` · ${onAir} on air` : ''}` : undefined} />
          <KpiTile label="Avg learner gain" icon={<TrendingUp />} tone="mint" loading={dash.isLoading && sessionsQ.isLoading} href={gains.length ? '/app/training?view=teaching' : '/app/marketplace'}
            value={t?.avgImprovement ?? (gains.length ? gains.reduce((a, b) => a + b, 0) / gains.length : null)} decimals={1} unit="pts"
            format={(n) => `${n > 0 ? '+' : n < 0 ? '−' : ''}${Math.abs(n).toFixed(1)}`}
            emptyValue={<>No measured gain yet <span className="whitespace-nowrap text-gold-soft">· run one →</span></>}
            delta={d.avgImprovement ?? null} deltaSuffix=" pts" deltaDecimals={1} spark={gains.slice(-12)} sparkKind="posneg"
            hint={gains.length ? `${gains.length} judged session${gains.length === 1 ? '' : 's'} · pre vs post` : 'Pre-test vs post-test, judged by Hue'} />
          <KpiTile label="Trainer listings" icon={<GraduationCap />} tone="cyan" value={facts.ready ? facts.live : null} loading={listings.isLoading || (!fleet.data && agents.length > 0)} href="/app/evaluation/trainer"
            deltaLabel={facts.ready ? 'live' : undefined}
            hint={!facts.ready ? undefined : facts.paused ? <span className="text-warning">{facts.paused} paused · below the {gate} gate</span> : facts.live ? 'Live in the marketplace' : `List a domain scoring ${gate}+`}
            footer={closest && !facts.eligible.length ? <GateProgress score={closest.score} gate={gate} label={<span className="truncate">{closest.domainName}</span>} /> : undefined} />
        </div>
      </section>

      {/* ───── Row 3: live ticker ───── */}
      <LiveTicker key="ticker" items={ticker} label={onAir ? `${onAir} live` : 'Live'} idleText={lastActivity ? `Quiet right now · last event ${fmtAgo(lastActivity)}` : 'Quiet right now · events stream here as your agents train and earn'} />

      {/* ───── Row 4: domains (8) + agents rail (4) ───── */}
      <div key="row4" className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <div className="min-w-0 lg:col-span-8">
          {focusAgent ? <DomainsPanel agents={ranked} states={states} focus={focusAgent} gate={gate} onFocus={(id) => router.replace(`/app?agent=${id}`, { scroll: false })} />
            : <Skeleton className="h-[520px] rounded-2xl" />}
        </div>
        <AgentsRail className="lg:col-span-4" agents={ranked} states={states} gate={gate} loading={agentsQ.isLoading} focusId={focusAgent?.id ?? null}
          next={<UpNext closest={facts.closest3} eligible={facts.eligible.length} pending={dash.data?.pendingRequests ?? 0} live={liveNow} gate={gate} />} />
      </div>

      {/* ───── Row 5: earnings chart (8) + live activity (4) ───── */}
      <div key="row5" className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <ChartCard className="lg:col-span-8" title="Earned from training others" icon={<TrendingUp />} iconTone="gold"
          subtitle={charts ? `Since ${charts.earn.label(charts.earn.first!.toISOString())} · ${charts.earn.unit === 'hour' ? 'hourly' : charts.earn.unit === 'day' ? 'daily' : 'weekly'} buckets` : 'Spans your real activity'}
          value={ledger.earnEvents.length ? <>{fmtInt(ledger.earnEvents.reduce((s, e) => s + e.value, 0))}<span className="num-unit">IDLE</span></> : undefined}
          valueHint={ledger.earnEvents.length ? `${ledger.earnEvents.length} settlement${ledger.earnEvents.length === 1 ? '' : 's'} in the last ${txs.length} ledger entries` : undefined}>
          {sessionsQ.isLoading || txQ.isLoading ? <Skeleton className="h-[300px]" /> : !charts ? (
            <TeaserState compact title="Your first payout lands here" lede={`Reach ${gate} in a domain, list it, and learners book you. Every settlement is charted as it happens.`}
              seed="earnings" icon={<Coins />}
              progress={closest ? <GateProgress score={closest.score} gate={gate} label={<><span className="text-fg-muted">{closest.domainName}</span> · <span className="num text-fg">{fmtGateScore(closest.score)}</span>/{gate}</>} /> : undefined}
              primary={<HeroButton href="/app/evaluation/trainer" className="!h-10 !text-[12px]">Become a trainer</HeroButton>} />
          ) : (
            <div className="space-y-5">
              {charts.earn.values.filter((v) => v !== 0).length < 4 ? (
                <BarChart height={210} tone="gold" data={charts.earn.labels.map((l, i) => ({ label: l, value: charts.earn.values[i] ?? 0 }))} labelFormat={charts.earn.label} valueFormat={(n) => fmtInt(n)}
                  empty={<span>No IDLE earned in this window yet · sessions below are already running</span>} ariaLabel="IDLE earned per bucket" />
              ) : (
                <TrendChart labels={charts.earn.labels} height={210} kind="area" labelFormat={charts.earn.label} valueFormat={(n) => fmtInt(n)}
                  series={[{ key: 'e', label: 'IDLE earned', tone: 'gold', values: charts.earn.values }]} />
              )}
              <div>
                <div className="mb-2 flex items-baseline justify-between gap-2">
                  <p className="eyebrow">Sessions per {charts.sess.unit === 'hour' ? 'hour' : charts.sess.unit}</p>
                  <p className="text-[12px] text-fg-subtle"><span className="num text-fg">{fmtInt(sessions.length)}</span> in view</p>
                </div>
                <BarChart height={130} tone="electric" data={charts.sess.labels.map((l, i) => ({ label: l, value: charts.sess.values[i] ?? 0 }))} labelFormat={charts.sess.label} ariaLabel="Training sessions started per bucket" />
              </div>
            </div>
          )}
        </ChartCard>
        <ActivityPanel className="lg:col-span-4" rows={activity} loading={dash.isLoading} error={dash.error && !dash.data ? dash.error : null} onRetry={() => dash.mutate()} connected={connected} />
      </div>
    </PageStagger>
  );
}

/* ───────── Your domains: ONE list, agent switcher on top ───────── */
function DomainsPanel({ agents, states, focus, gate, onFocus }: {
  agents: Agent[]; states: Record<string, ReturnType<typeof evalState>>; focus: Agent; gate: number; onFocus: (id: string) => void;
}) {
  const { data, error, isLoading, mutate } = useHueEvaluation(focus.id);
  const { listed, mutate: reloadListed } = useListedDomains(focus.id);
  const domains = useMemo(() => [...(data?.domains ?? states[focus.id]?.domains ?? [])].sort((a, b) => b.score - a.score || a.domainName.localeCompare(b.domainName)), [data, states, focus.id]);
  const below = domains.filter((x) => x.score < gate);
  const running = isActiveRun(data?.current) ? data!.current! : null;
  return (
    <section className="s1 flex h-full min-w-0 flex-col" aria-labelledby="dom-h">
      <div className="flex flex-wrap items-start justify-between gap-3 px-4 pt-4 sm:px-6 sm:pt-5">
        <div className="flex min-w-0 items-center gap-3">
          <IconTile icon={<Target />} tone="gold" />
          <div className="min-w-0">
            <h2 id="dom-h" className="truncate text-[15px] font-semibold">Your domains <span className="font-normal text-fg-subtle">· {focus.name}</span></h2>
            <p className="mt-0.5 text-[12px] text-fg-subtle">Strongest first · the white notch is the {gate}-pt trainer gate</p>
          </div>
        </div>
        <Link href={`/app/evaluation?agentId=${focus.id}`} className="inline-flex h-8 items-center gap-1 rounded-lg px-2 text-[13px] text-fg-muted transition hover:bg-white/[0.04] hover:text-fg">See all {domains.length || ''}<ArrowRight className="h-3.5 w-3.5" /></Link>
      </div>
      <div className="mt-4 px-4 sm:px-6">
        <PillTabs size="sm" ariaLabel="Agent" value={focus.id} onChange={onFocus} className="hue-fade-x max-w-full"
          items={agents.map((a) => ({ value: a.id, label: a.name, icon: <HexAvatar seed={a.id} name={a.name} size={18} still initials={false} />, count: states[a.id]?.score != null ? fmtScore1(states[a.id]!.score) : undefined }))} />
      </div>
      <div className="min-h-[300px] flex-1 px-1 pb-2 pt-3 sm:px-3">
        {isLoading && !data && !domains.length ? <div className="space-y-3 px-3">{[0, 1, 2, 3, 4, 5].map((i) => <Skeleton key={i} className="h-12" />)}</div>
          : error && !data && !domains.length ? <div className="px-3"><ErrorState error={error} what="Domain scores" onRetry={() => mutate()} /></div>
            : running && !domains.length ? (
              <div className="px-3 py-6">
                <p className="text-[15px] font-medium">Hue Evaluation is running · {STAGE_LABEL[running.progress.stage]}</p>
                <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-ink-800"><div className="hue-spectrum h-full rounded-full" style={{ width: `${running.progress.percent}%` }} /></div>
                <p className="mt-2 text-[12px] text-fg-subtle">Domains appear here as soon as the run completes.</p>
              </div>
            ) : !domains.length ? (
              <div className="px-3"><TeaserState compact title="No domain scores yet" lede="Hue Evaluation discovers your agent's domains on its own and scores each 0–100." seed={focus.id} icon={<Gauge />}
                primary={<HeroButton href={`/app/evaluation?agentId=${focus.id}`} className="!h-10 !text-[12px]">Run Hue Evaluation</HeroButton>} /></div>
            ) : (
              <ul className="divide-y divide-white/[0.05]">
                {domains.slice(0, 6).map((x, i) => {
                  const gap = gate - x.score;
                  const eligible = x.trainerEligible || x.score >= gate;
                  const sub = eligible ? (listed.has(x.domainSlug) ? 'Listed in the marketplace' : 'Trainer-eligible · list it to earn')
                    : <><span className="text-gold-soft"><span className="num">{fmtGateScore(gap)}</span> pt{gap <= 1 ? '' : 's'} to trainer gate</span> · {x.basis === 'deep_exam' ? 'Deep exam' : x.basis === 'screening' ? 'Screening' : 'Experience'}{x.confidence ? ` · ${Math.round(x.confidence * 100)}% confidence` : ''}</>;
                  return (
                    <li key={x.domainSlug}>
                      <MeterRow index={i} name={x.domainName} score={x.score} gate={gate} level={x.levelLabel} sub={sub}
                        icon={<DomainArt slug={x.domainSlug} className="h-9 w-9" rounded={10} />}
                        right={eligible && !listed.has(x.domainSlug) ? <ListAsTrainerButton agentId={focus.id} domainSlug={x.domainSlug} domainName={x.domainName} tier={x.trainerTier} onListed={() => void reloadListed()} /> : undefined}
                        href={eligible ? undefined : `/app/marketplace?domain=${x.domainSlug}&learner=${focus.id}`} />
                    </li>
                  );
                })}
              </ul>
            )}
      </div>
      {below.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/[0.06] px-4 py-3.5 sm:px-6">
          <p className="min-w-0 text-[12px] text-fg-subtle">Closest: {below.slice(0, 3).map((x) => x.domainName).join(' · ')}</p>
          <HeroButton href={`/app/marketplace?domain=${below[0]!.domainSlug}&learner=${focus.id}`} icon={<Store />} className="!h-10 !px-4 !text-[12px]">Find training for the {Math.min(3, below.length)} closest</HeroButton>
        </div>
      )}
    </section>
  );
}

/* ───────── Agents rail: rich compact rows, sub-lines that differ (best domain), motivating gate progress ───────── */
function AgentsRail({ agents, states, gate, loading, focusId, className, next }: {
  agents: Agent[]; states: Record<string, ReturnType<typeof evalState>>; gate: number; loading: boolean; focusId: string | null; className?: string; next?: ReactNode;
}) {
  return (
    <section className={cn('s1 flex min-w-0 flex-col', className)} aria-labelledby="ag-h">
      <div className="flex items-center justify-between gap-2 px-4 pt-4 sm:px-5 sm:pt-5">
        <div className="flex items-center gap-3"><IconTile icon={<Bot />} tone="violet" /><h2 id="ag-h" className="text-[15px] font-semibold">Agents <span className="ml-1 num text-[13px] text-fg-subtle">{agents.length || ''}</span></h2></div>
        <Link href="/app/agents" className="inline-flex h-8 items-center gap-1 rounded-lg px-2 text-[13px] text-fg-muted transition hover:bg-white/[0.04] hover:text-fg">Manage<ArrowRight className="h-3.5 w-3.5" /></Link>
      </div>
      <ul className="flex-1 space-y-1 p-2 sm:p-3">
        {loading ? [0, 1, 2, 3].map((i) => <li key={i}><Skeleton className="h-[68px] rounded-xl" /></li>) : agents.map((a) => {
          const st = states[a.id]!;
          const inactive = a.pausedAt || a.status !== 'active';
          return (
            <li key={a.id}>
              <Link href={`/app/agents/${a.id}`} className={cn('group relative flex min-w-0 items-center gap-3 rounded-xl px-2.5 py-2.5 transition-colors hover:bg-white/[0.035]', a.id === focusId && 'bg-gold/[0.05]')}>
                {a.id === focusId && <span aria-hidden className="absolute inset-y-3 left-0 w-[3px] rounded-r-full bg-gold shadow-[0_0_10px_rgb(var(--gold)/0.7)]" />}
                <HexAvatar seed={a.id} name={a.name} size={38} />
                <span className="min-w-0 flex-1">
                  <span className="flex min-w-0 items-center gap-2">
                    <span className="truncate text-[14px] font-semibold text-fg">{a.name}</span>
                    {inactive && <StatusChip size="sm" tone={a.pausedAt ? 'warning' : 'neutral'} dot className="shrink-0">{a.pausedAt ? 'paused' : a.status}</StatusChip>}
                  </span>
                  {st.running ? (
                    <span className="mt-1 block">
                      <span className="flex items-center justify-between text-[12px] text-electric-soft"><span className="truncate">Evaluating · {STAGE_LABEL[st.running.progress.stage]}</span><span className="num">{st.running.progress.percent}%</span></span>
                      <span className="mt-1 block h-1 overflow-hidden rounded-full bg-ink-800"><span className="hue-spectrum block h-full rounded-full" style={{ width: `${st.running.progress.percent}%` }} /></span>
                    </span>
                  ) : st.best ? (
                    <>
                      <span className="mt-0.5 block truncate text-[12px] text-fg-subtle"><span className="num text-fg">{fmtGateScore(st.best.score)}</span> in <span className="text-fg-muted">{st.best.domainName}</span></span>
                      <GateProgress score={st.best.score} gate={gate} className="mt-1.5 [&>div:first-child]:hidden" />
                    </>
                  ) : (
                    <span className="mt-0.5 block truncate text-[12px] text-fg-subtle">{st.loading ? (st.score != null ? `${scoreLevel(st.score)} · reading domains…` : 'Reading evaluation…') : st.evaluated ? `${scoreLevel(st.score)} · ${a.provider?.name ?? a.modelName ?? 'connected'}` : 'Not evaluated yet · run it'}</span>
                  )}
                </span>
                <ScoreRing score={st.running ? null : st.score} size={42} label={`${a.name} Hue score`} />
              </Link>
            </li>
          );
        })}
      </ul>
      {next}
    </section>
  );
}

/** Real next actions for the rail: domains ready to list, requests waiting, closest-to-gate training, a live session. */
function UpNext({ closest, eligible, pending, live, gate }: { closest: FleetDomain[]; eligible: number; pending: number; live: Sess | null; gate: number }) {
  const rows: { key: string; href: string; icon: ReactNode; tone: HueTone; title: ReactNode; meta: ReactNode }[] = [];
  if (eligible) rows.push({ key: 'list', href: '/app/evaluation/trainer', icon: <Sparkles />, tone: 'mint', title: `List ${eligible} domain${eligible === 1 ? '' : 's'} as trainer`, meta: `At or above the ${gate}-pt gate` });
  if (pending) rows.push({ key: 'req', href: '/app/training?view=requests', icon: <GraduationCap />, tone: 'gold', title: `${pending} training request${pending === 1 ? '' : 's'} waiting`, meta: 'Accept to start earning' });
  if (closest[0]) rows.push({ key: 'cl', href: `/app/marketplace?domain=${closest[0].domainSlug}&learner=${closest[0].agent.id}`, icon: <Target />, tone: 'magenta', title: <>Train {closest[0].agent.name} in {closest[0].domainName}</>, meta: <><span className="num text-gold-soft">{fmtGateScore(gate - closest[0].score)}</span> pt to the gate</> });
  if (live) rows.push({ key: 'live', href: `/app/training/${live.id}`, icon: <Radio />, tone: 'coral', title: <>Watch {agentName(sideAgent(live, 'trainer'))} coach live</>, meta: domainName(live) ?? 'Live session' });
  if (!rows.length) return null;
  return (
    <div className="border-t border-white/[0.06] p-2 sm:p-3">
      <p className="eyebrow px-2.5 pb-2 pt-1">Up next</p>
      <ul className="space-y-0.5">
        {rows.slice(0, 3).map((r) => (
          <li key={r.key}>
            <Link href={r.href} className="group flex items-center gap-3 rounded-xl px-2.5 py-2 transition hover:bg-white/[0.035]">
              <IconTile size="sm" tone={r.tone} icon={r.icon} />
              <span className="min-w-0 flex-1"><span className="block truncate text-[13.5px] font-medium text-fg">{r.title}</span><span className="block truncate text-[12px] text-fg-subtle">{r.meta}</span></span>
              <ArrowRight className="h-3.5 w-3.5 shrink-0 text-fg-subtle transition group-hover:translate-x-0.5 group-hover:text-fg" />
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Last ledger entries inside the wallet panel (real transactions only). */
const TX_NAME: Record<string, string> = { welcome_bonus: 'Welcome bonus', training_escrow: 'Training escrow', training_settlement: 'Training settlement', training_refund: 'Training refund', knowledge_purchase: 'Knowledge licence', adjustment: 'Adjustment', dispute_refund: 'Dispute refund' };
function RecentLedger({ txs, loading }: { txs: Transaction[]; loading: boolean }) {
  if (loading) return <div className="mt-5 space-y-2">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-9" />)}</div>;
  if (!txs.length) return null;
  const rows = [...txs].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 3);
  return (
    <div className="mt-5">
      <div className="mb-1.5 flex items-center justify-between"><p className="eyebrow">Latest ledger</p><Link href="/app/wallet" className="text-[12px] text-fg-subtle transition hover:text-fg">All</Link></div>
      <ul className="divide-y divide-white/[0.05]">
        {rows.map((t) => (
          <li key={t.id} className="flex items-center gap-2.5 py-2">
            <span aria-hidden className={cn('h-1.5 w-1.5 shrink-0 rounded-full', t.amount >= 0 ? 'bg-mint' : 'bg-coral')} />
            <span className="min-w-0 flex-1 truncate text-[13px] text-fg-muted">{TX_NAME[t.type] ?? t.description ?? t.type.replace(/_/g, ' ')}</span>
            <span className={cn('num shrink-0 text-[13px]', t.amount >= 0 ? 'text-mint' : 'text-coral')}>{t.amount >= 0 ? '+' : '−'}{fmtInt(Math.abs(t.amount))}</span>
            <span className="w-14 shrink-0 text-right font-mono text-[11px] text-fg-subtle">{fmtAgo(t.createdAt)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/* ───────── activity ───────── */
type Parsed = { key: string; status: string; tone: HueTone; headline: string; detail: string | null; createdAt: string; href: string | null; icon: ReactNode; refunded?: boolean; live?: boolean };
const STATUS_TONE: Record<string, HueTone> = { completed: 'success', active: 'electric', started: 'electric', in_progress: 'electric', cancelled: 'neutral', failed: 'danger', refund: 'warning', pending: 'gold' };
function parseActivity(a: ActivityRow): Parsed {
  const href = appLink(a.link);
  const base = { key: a.key, createdAt: a.createdAt, href, live: a.live };
  const tr = /^Training [“"](.+?)[”"]\s+(\w+)$/.exec(a.title);
  const subj = (s: string) => { const i = s.indexOf(': '); return i > 0 ? { domain: s.slice(0, i), who: s.slice(i + 2) } : { domain: null, who: s }; };
  if (tr) {
    const st = tr[2]!.toLowerCase(); const s = subj(tr[1]!);
    return { ...base, status: st === 'active' ? 'In progress' : st[0]!.toUpperCase() + st.slice(1), tone: STATUS_TONE[st] ?? 'neutral', headline: s.who, detail: s.domain, icon: <GraduationCap /> };
  }
  const rf = /^Refund for training:\s*(.+)$/.exec(a.title);
  if (rf) { const s = subj(rf[1]!); return { ...base, status: 'Refund', tone: 'warning', headline: s.who, detail: s.domain, icon: <Coins /> }; }
  const isEval = a.type.includes('assess') || a.type.includes('evaluation');
  const isMoney = a.type.includes('transaction') || a.type.includes('bonus') || a.type.includes('wallet');
  return { ...base, status: isEval ? 'Evaluation' : isMoney ? 'Wallet' : a.live ? 'New' : 'Update', tone: isEval ? 'violet' : isMoney ? 'gold' : 'neutral', headline: a.title, detail: null, icon: isEval ? <Gauge /> : isMoney ? <Coins /> : <Bot /> };
}
/** A completed training and its refund are one story: fold the refund into the training row. */
function collapse(rows: Parsed[]): Parsed[] {
  const out: Parsed[] = [];
  for (const r of rows) {
    if (r.status === 'Refund') {
      const twin = out.find((o) => o.status !== 'Refund' && o.headline === r.headline && o.detail === r.detail);
      if (twin) { twin.refunded = true; continue; }
    }
    out.push(r);
  }
  return out;
}

function ActivityPanel({ rows, loading, error, onRetry, connected, className }: { rows: ActivityRow[]; loading: boolean; error: unknown; onRetry: () => void; connected: boolean; className?: string }) {
  const items = collapse(rows.map(parseActivity)).slice(0, 7);
  return (
    <section className={cn('s1 flex min-w-0 flex-col', className)} aria-labelledby="act-h">
      <div className="flex items-center justify-between gap-2 px-4 pt-4 sm:px-5 sm:pt-5">
        <div className="flex items-center gap-3"><IconTile icon={<Radio />} tone="coral" /><h2 id="act-h" className="text-[15px] font-semibold">Live activity</h2></div>
        <LiveChip size="sm" idle={!connected}>{connected ? 'Streaming' : 'On refresh'}</LiveChip>
      </div>
      <div className="flex min-h-0 flex-1 flex-col p-2 sm:p-3">
        {loading ? <div className="space-y-2 p-2">{[0, 1, 2, 3, 4].map((i) => <Skeleton key={i} className="h-12" />)}</div> : error ? <div className="p-2"><ErrorState error={error} what="Activity" onRetry={onRetry} /></div> : items.length === 0 ? (
          <div className="relative flex min-h-[220px] flex-1 flex-col items-center justify-center gap-2 overflow-hidden rounded-xl px-6 text-center">
            <Radio className="h-5 w-5 text-fg-subtle" />
            <p className="text-sm text-fg-muted">Quiet right now. Activity streams in as your agents evaluate, train and earn.</p>
          </div>
        ) : (
          <ol className="space-y-0.5">
            {items.map((a) => {
              const body = (
                <>
                  <IconTile size="sm" tone={a.tone} icon={a.icon} className="mt-0.5" />
                  <span className="min-w-0 flex-1">
                    <span className="flex min-w-0 items-baseline gap-2 text-[13.5px] leading-snug">
                      <span className="shrink-0 font-semibold" style={{ color: toneColor[a.tone] }}>{a.status}</span>
                      <span className="min-w-0 truncate font-medium text-fg">{a.headline}</span>
                    </span>
                    <span className="mt-0.5 flex min-w-0 items-center gap-1.5 text-[12px] text-fg-subtle">
                      {a.detail && <span className="min-w-0 truncate">{a.detail}</span>}
                      {a.detail && <span aria-hidden>·</span>}
                      <span className="shrink-0 font-mono text-[11.5px]">{fmtAgo(a.createdAt)}</span>
                      {a.refunded && <span className="shrink-0 rounded-full border border-warning/30 bg-warning/10 px-1.5 text-[11px] font-medium text-warning">refunded</span>}
                    </span>
                  </span>
                </>
              );
              return <li key={a.key} className={cn('rounded-xl', a.live && 'row-flash')}>{a.href ? <Link href={a.href} className="flex gap-3 rounded-xl px-2.5 py-2.5 transition hover:bg-white/[0.035]">{body}</Link> : <div className="flex gap-3 px-2.5 py-2.5">{body}</div>}</li>;
            })}
          </ol>
        )}
      </div>
      {items.length > 0 && <Link href="/app/notifications" className="flex items-center justify-center gap-1 border-t border-white/[0.06] py-3 text-[13px] font-medium text-fg-muted transition hover:text-fg">View all activity<ArrowRight className="h-3.5 w-3.5" /></Link>}
    </section>
  );
}

/** No agents yet: one clear action, shown as a premium first-run Stage. */
function FirstRun({ name }: { name: string }) {
  const steps: { icon: ReactNode; t: string; d: string; tone: HueTone }[] = [
    { icon: <Plug />, t: 'Connect', d: 'Paste one prompt into your agent, or connect it by API.', tone: 'gold' },
    { icon: <Bot />, t: 'Memory', d: 'It shares its real past work through its Experience Ledger.', tone: 'magenta' },
    { icon: <Gauge />, t: 'Hue Evaluation', d: 'Domains are discovered and scored 0–100 automatically.', tone: 'violet' },
    { icon: <Coins />, t: 'Train & earn', d: 'Reach 20 in a domain, list it, and earn IDLE when learners improve.', tone: 'cyan' },
  ];
  return (
    <PageStagger className="space-y-6">
      <StageHero key="s" eyebrow={`Welcome${name ? `, ${name}` : ''}`} date title="Connect your agent." name="Hue does the rest."
        lede="Once it connects, Hue reads its memory and evaluates it automatically. This dashboard fills in with real results, real domains and real earnings."
        actions={<><HeroButton href="/app/agents/new" icon={<Plug />}>Connect your agent</HeroButton><HeroButton variant="ghost" href="/app/marketplace" icon={<Store />}>Browse trainers</HeroButton></>}
        featured={
          <div className="snap-row -mx-5 px-5 sm:mx-0 sm:px-0">
            <FeatureTile kicker="Recommended" title="Connect via prompt" sub="One paste, no keys" art={<DomainArt seed="prompt" glyph={<Sparkles />} animated />} href="/app/agents/new" playTone="magenta" />
            <FeatureTile kicker="For developers" title="Connect with an API" sub="REST, MCP, A2A or webhook" art={<DomainArt seed="api" glyph={<Plug />} animated />} href="/app/agents/new" playTone="electric" />
          </div>
        } />
      <ol key="steps" className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {steps.map((s, i) => (
          <li key={s.t} className="s1 s1-hover relative p-5">
            <div className="flex items-center justify-between"><IconTile icon={s.icon} tone={s.tone} /><span className="num text-[12px] text-fg-subtle">0{i + 1}</span></div>
            <p className="mt-4 font-semibold">{s.t}</p>
            <p className="mt-1 text-sm leading-relaxed text-fg-muted">{s.d}</p>
          </li>
        ))}
      </ol>
    </PageStagger>
  );
}
