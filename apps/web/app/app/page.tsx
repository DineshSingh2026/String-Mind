'use client';
/**
 * Owner overview (Dashboard Language v2 §H /app). Every number is read from the API:
 *   /agents (fleet) · /agents/:id/evaluation (each agent's Hue Evaluation) · /analytics/dashboard (period totals + deltas + activity)
 *   /wallet (balance, escrow, lifetime) · /wallet/transactions (24h/7d ledger sums, earnings events) · /marketplace/listings
 *   /training/sessions (given vs taken, live sessions, measured gains, the ticker).
 * Nothing is invented: empty states teach the next real step; deltas are hidden when unknown; nothing claims
 * "quiet" or "empty" until the query that would prove it has resolved.
 */
import Link from 'next/link';
import { Suspense, useCallback, useMemo, useState, type ReactNode } from 'react';
import {
  Activity, ArrowRight, Bot, Coins, Crown, Gauge, GraduationCap, Plug, Plus, Radio, Sparkles, Store, Target, TrendingUp,
} from 'lucide-react';
import {
  ChartCard, DeltaChip, DomainArt, ErrorState, FeatureTile, GateProgress, HeroButton, IconTile, InsightCard, KpiTile, LiveChip, LiveTicker,
  PageStagger, SegmentedControl, Skeleton, SplitButton, StageHero, TeaserState, WalletPanel,
  adaptiveBuckets, cn, fmtAgo, fmtGateScore, fmtInt, fmtScore1, fmtSigned, greetingWord, stageDate, toneColor, type HueTone, type TickerItem,
} from '@/components/ui';
import { useApi } from '@/lib/api';
import { useSession } from '@/lib/session';
import { useRealtime } from '@/lib/realtime';
import { HexAvatar } from '@/components/brand/HexAvatar';
import { listOf, type Agent, type Paged, type Transaction, type Wallet } from '@/components/app/types';
import { evalState, useFleetEvaluations } from '@/components/app/fleet';
import type { HueOverview } from '@/components/evaluation/hue';
import { FleetAgentCard, InsightSkeleton, SpotlightAgent, SpotlightSkeleton, shortDomain } from '@/components/app/overview';
import { DualTimeline, type TimelineBucket } from '@/components/app/timeline';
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

const D = 86_400_000;
const PERIODS = [{ value: '7d', label: '7D' }, { value: '30d', label: '30D' }, { value: '90d', label: '90D' }, { value: '365d', label: '1Y' }] as const;
type Period = typeof PERIODS[number]['value'];
const PERIOD_WORD: Record<Period, string> = { '7d': 'this week', '30d': 'last 30 days', '90d': 'last 90 days', '365d': 'last 12 months' };
const PERIOD_MS: Record<Period, number> = { '7d': 7 * D, '30d': 30 * D, '90d': 90 * D, '365d': 365 * D };
const PERIOD_SHORT: Record<Period, string> = { '7d': '7D', '30d': '30D', '90d': '90D', '365d': '1Y' };
const DEFAULT_GATE = 20;
/** Ledger types that are not earnings (the welcome bonus is a one-off grant, refunds/purchases are not income). */
const NOT_EARNING = new Set(['welcome_bonus', 'training_refund', 'master_course_refund', 'dispute_refund', 'adjustment', 'refund', 'purchase', 'release']);
/** API activity links are API paths; map them to app routes. */
const appLink = (l: string | null | undefined) => (!l ? null : l.startsWith('/app') ? l : l.startsWith('/training/sessions/') ? `/app/training/${l.split('/').pop()}` : l.startsWith('/assessments') ? '/app/evaluation' : l === '/wallet' ? '/app/wallet' : `/app${l}`);
const tsOf = (s: Sess) => s.endedAt ?? s.updatedAt ?? s.startedAt ?? s.createdAt ?? null;
const startOf = (s: Sess) => s.startedAt ?? s.createdAt ?? tsOf(s);
/** "Settlement for training: Domain: A → B" → "A → B · Domain (short)" */
const ledgerLabel = (x: Transaction) => {
  const m = /^Settlement for training:\s*(.+?):\s*(.+)$/.exec(x.description ?? '');
  if (m) return `${m[2]} · ${shortDomain(m[1])}`;
  return x.type === 'welcome_bonus' ? 'Welcome bonus' : (x.description || x.type.replace(/_/g, ' '));
};
const sinceLabel = (t: number) => new Date(t).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

export default function OverviewPage() {
  return <Suspense fallback={<OverviewSkeleton />}><Overview /></Suspense>;
}

function OverviewSkeleton() {
  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-4"><Skeleton className="h-10 w-72" /><Skeleton className="hidden h-11 w-96 rounded-xl xl:block" /></div>
      <FeaturedSkeleton />
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-40 rounded-2xl" />)}</div>
    </div>
  );
}

function FeaturedSkeleton() {
  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
      <div className="grid min-w-0 gap-4 lg:col-span-8">
        <SpotlightSkeleton />
        <div className="grid min-w-0 gap-4 sm:grid-cols-2"><InsightSkeleton /><InsightSkeleton /></div>
      </div>
      <Skeleton className="min-h-[420px] rounded-[22px] lg:col-span-4" />
    </div>
  );
}

function Overview() {
  const { me } = useSession();
  const [period, setPeriod] = useState<Period>('30d');
  const dash = useApi<Dashboard>(`/analytics/dashboard?period=${period}`, { errorRetryCount: 2, keepPreviousData: true });
  const agentsQ = useApi<Agent[] | Paged<Agent>>('/agents', { refreshInterval: 30000 });
  const wallet = useApi<Wallet>('/wallet', { refreshInterval: 30000 });
  const txQ = useApi<Paged<Transaction> | Transaction[]>('/wallet/transactions?pageSize=100', { refreshInterval: 30000 });
  const listings = useApi<{ items: MyListing[] }>('/marketplace/listings');
  // same live source + polling interval as /app/training (training/sessions, 15s)
  const sessionsQ = useApi<unknown>('/training/sessions?pageSize=100', { refreshInterval: 15000 });
  const agents = listOf(agentsQ.data);
  const fleet = useFleetEvaluations(agents.map((a) => a.id));
  const myOrg = me?.org?.id;
  const firstName = me?.user.name.split(/\s+/)[0] ?? '';
  /** the featured row renders once, from one combined state: agents + evaluations + sessions + listings */
  const featuredReady = !!agentsQ.data && (agents.length === 0 || !!fleet.data) && sessionsQ.data !== undefined && !!listings.data;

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
    const listedKey = new Set(active.map((l) => `${l.agentId}:${l.domainSlug}`));
    const unlisted = eligible.filter((x) => !listedKey.has(`${x.agent.id}:${x.domainSlug}`));
    const known = active.filter((l) => evals[l.agentId] !== undefined);
    const live = known.filter((l) => (scoreOf(l.agentId, l.domainSlug) ?? 0) >= gate);
    return { closest: below[0] ?? null, closest3: below.slice(0, 3), eligible, unlisted, live: live.length, waiting: known.length - live.length, ready: !!fleet.data && !!listings.data };
  }, [agents, states, gate, fleet.data, listings.data]);

  /* ── sessions ── */
  const sessions = asList<Sess>(sessionsQ.data);
  const isTeaching = useCallback((s: Sess) => (s.trainerOrgId ? s.trainerOrgId === myOrg : s.role === 'trainer'), [myOrg]);
  const now = Date.now();
  const periodStart = now - PERIOD_MS[period];
  const inPeriod = (s: Sess) => { const t = new Date(startOf(s) ?? 0).getTime(); return t >= periodStart; };
  const given = sessions.filter((s) => isTeaching(s) && inPeriod(s));
  const taken = sessions.filter((s) => !isTeaching(s) && inPeriod(s));
  const liveSessions = sessions.filter((s) => s.status === 'active').sort((a, b) => String(tsOf(b)).localeCompare(String(tsOf(a))));
  const onAir = sessions.filter((s) => LIVE_STATUSES.includes(s.status)).length;
  const gains = given.filter((s) => s.status === 'completed' && scoresOf(s).improvement != null)
    .sort((a, b) => String(tsOf(a)).localeCompare(String(tsOf(b)))).map((s) => scoresOf(s).improvement as number);

  /* ── ledger: 24h / 7d net change excluding the welcome bonus, and earning events ── */
  const txs = listOf(txQ.data as Transaction[] | Paged<Transaction> | undefined);
  const ledger = useMemo(() => {
    if (!txQ.data) return { d24: null as number | null, d7: null as number | null, welcome: 0, earnEvents: [] as { at: string; value: number }[] };
    const t0 = Date.now();
    const counted = txs.filter((t) => t.type !== 'welcome_bonus');
    const sum = (ms: number) => counted.filter((t) => t0 - new Date(t.createdAt).getTime() <= ms).reduce((s, t) => s + (t.amount || 0), 0);
    const welcome = txs.filter((t) => t.type === 'welcome_bonus').reduce((s, t) => s + (t.amount || 0), 0);
    const earnEvents = txs.filter((t) => t.amount > 0 && !NOT_EARNING.has(t.type)).map((t) => ({ at: t.createdAt, value: t.amount }));
    return { d24: sum(D), d7: sum(7 * D), welcome, earnEvents };
  }, [txQ.data]); // eslint-disable-line react-hooks/exhaustive-deps

  /* ── one time window for the period, shared by the earnings + sessions plots and the KPI sparks ── */
  const timeline = useMemo(() => {
    const start = Date.now() - PERIOD_MS[period];
    const sEv = sessions.map((s) => ({ at: startOf(s) ?? '' })).filter((e) => e.at && new Date(e.at).getTime() >= start);
    const eEv = ledger.earnEvents.filter((e) => new Date(e.at).getTime() >= start);
    const times = [...sEv, ...eEv].map((e) => new Date(e.at).getTime()).filter(Number.isFinite);
    if (!times.length) return null;
    const first = Math.max(start, Math.min(...times));
    const t1 = Date.now();
    const sess = adaptiveBuckets(sEv, t1, { first, max: 36 });
    const earn = adaptiveBuckets(eEv, t1, { first, max: 36 });
    if (!sess || !earn) return null;
    let cum = 0;
    const buckets: TimelineBucket[] = earn.labels.map((iso, i) => { cum += earn.values[i] ?? 0; return { t: new Date(iso).getTime(), earn: earn.values[i] ?? 0, earnCum: cum, sess: sess.values[i] ?? 0 }; });
    return { buckets, unit: earn.unit, first, zoomed: first > start + D, earned: cum, settlements: eEv.length, sessCount: sEv.length };
  }, [sessionsQ.data, ledger, period]); // eslint-disable-line react-hooks/exhaustive-deps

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
      domain: shortDomain(domainName(s)) || undefined, at: tsOf(s),
      value: paid ? `+${fmtInt(st.earnings)} IDLE` : imp != null ? `${imp >= 0 ? '+' : '−'}${fmtScore1(Math.abs(imp))} pt` : undefined,
      valueTone: paid ? 'gold' : imp != null && imp < 0 ? 'coral' : 'mint',
    } satisfies TickerItem;
  }), [sessionsQ.data]); // eslint-disable-line react-hooks/exhaustive-deps

  if (agentsQ.data && agents.length === 0) return <FirstRun name={firstName} />;

  const t = dash.data?.totals;
  const d = dash.data?.deltas ?? {};
  const activeCount = agents.filter((a) => a.status === 'active' && !a.pausedAt).length;
  const focusAgent = facts.closest?.agent ?? strongest ?? agents[0] ?? null;
  const closest = facts.closest;
  const liveNow = liveSessions[0] ?? null;
  const latestDone = sessions.filter((s) => s.status === 'completed').sort((a, b) => String(tsOf(b)).localeCompare(String(tsOf(a))))[0] ?? null;
  const strongestState = strongest ? states[strongest.id] : null;
  const evaluating = agents.filter((a) => states[a.id]?.running).length;
  const pw = PERIOD_WORD[period], ps = PERIOD_SHORT[period];
  const vsPrev = (v: number | null | undefined, unit = '') => (v == null ? null : <>vs previous {ps} <span className={cn('num', v > 0 ? 'text-mint' : v < 0 ? 'text-coral' : 'text-fg-muted')}>{v > 0 ? '+' : v < 0 ? '−' : '±'}{fmtInt(Math.abs(v))}{unit}</span></>);
  const earn24 = ledger.earnEvents.filter((e) => now - new Date(e.at).getTime() <= D).reduce((s, e) => s + e.value, 0);

  const subline = !fleet.data && agents.length ? 'Reading your fleet…' : !strongest ? 'Run a Hue Evaluation to discover what your agents know.'
    : facts.unlisted.length ? <><span className="text-mint">{facts.unlisted.length} domain{facts.unlisted.length === 1 ? '' : 's'} ready to list</span> · start earning IDLE as a trainer</>
      : facts.live ? <><span className="text-mint">Teaching in {facts.live} domain{facts.live === 1 ? '' : 's'}</span>{closest ? <> · <span className="text-fg">{closest.agent.name}</span> is <span className="num text-gold-soft">{fmtGateScore(gate - closest.score)}</span> pt from the next</> : null}</>
        : closest ? <><span className="text-fg">{closest.agent.name}</span> is <span className="num text-gold-soft">{fmtGateScore(gate - closest.score)}</span> pt from earning in {shortDomain(closest.domainName)}</>
          : `Reach ${gate} in any domain to start earning as a trainer`;

  return (
    <PageStagger className="space-y-5 lg:space-y-6" max={8}>
      {/* ───── Command header: one-line greeting · live status · primary actions ───── */}
      <header key="hdr" className="flex min-w-0 flex-col gap-4 xl:flex-row xl:items-center xl:justify-between">
        <div className="min-w-0">
          <div className="flex min-w-0 flex-wrap items-center gap-x-3.5 gap-y-2">
            <h1 suppressHydrationWarning className="min-w-0 font-display text-[26px] font-semibold leading-[1.1] tracking-[-0.025em] text-fg sm:text-[32px]">
              {greetingWord()}{firstName ? <>, <span className="text-hive-gradient">{firstName}</span></> : null}
            </h1>
            {agentsQ.data && sessionsQ.data !== undefined && <LiveChip idle={activeCount === 0}>{activeCount}/{agents.length} active{onAir ? ` · ${onAir} live` : ''}{evaluating ? ` · ${evaluating} evaluating` : ''}</LiveChip>}
          </div>
          <p suppressHydrationWarning className="balance mt-1.5 min-w-0 text-[13.5px] leading-snug text-fg-muted"><span className="text-fg-subtle">{stageDate()}</span><span className="mx-2 text-fg-subtle/60">·</span>{subline}</p>
        </div>
        <div className="grid min-w-0 grid-cols-2 gap-2.5 sm:flex sm:flex-wrap sm:items-center xl:shrink-0 [&>*:first-child]:col-span-2">
          <SplitButton label="Hue Evaluation" icon={<Gauge />} href={`/app/evaluation${focusAgent ? `?agentId=${focusAgent.id}` : ''}`} className="!h-11 [&_a]:!h-11 [&_button]:!h-11"
            menu={ranked.map((a) => ({ label: <>Results for <span className="text-fg">{a.name}</span></>, href: `/app/evaluation?agentId=${a.id}`, icon: <HexAvatar seed={a.id} name={a.name} size={18} still />, hint: states[a.id]?.score != null ? fmtScore1(states[a.id]!.score) : undefined }))} />
          <HeroButton variant="ghost" href={closest ? `/app/marketplace?domain=${closest.domainSlug}&learner=${closest.agent.id}` : '/app/marketplace'} icon={<Store />} className="!h-11">Find training</HeroButton>
          <HeroButton variant="ghost" href="/app/agents/new" icon={<Plug />} className="!h-11">Connect agent</HeroButton>
        </div>
      </header>

      {/* ───── Featured: signature strongest agent + live/latest session + best opportunity (8) · Wallet (4) ───── */}
      {!featuredReady ? <FeaturedSkeleton key="row1" /> : (
        <div key="row1" className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          <div className="grid min-w-0 gap-4 lg:col-span-8">
            {strongest && strongestState ? <SpotlightAgent agent={strongest} state={strongestState} gate={gate} kicker={strongestState.score != null ? 'Strongest agent' : 'Your agent'} />
              : <InsightCard eyebrow="Your fleet" title="Waiting for the first Hue Evaluation" sub="Hue reads each agent's memory, discovers its domains and scores them 0–100." href="/app/evaluation" action="Open Hue Evaluation" />}
            <div className="grid min-w-0 gap-4 sm:grid-cols-2">
              {liveNow ? (
                <InsightCard live eyebrowTone="mint" eyebrow={<>Live training · <span className="num">{stageProgress(liveNow)}%</span></>}
                  title={<>{agentName(sideAgent(liveNow, 'trainer'))} <span className="text-fg-subtle">→</span> {agentName(sideAgent(liveNow, 'learner'))}</>}
                  sub={shortDomain(domainName(liveNow)) || 'Training session'} href={`/app/training/${liveNow.id}`} action="Watch live" actionIcon={<Radio />} actionTone="coral"
                  chip={liveSessions.length > 1 ? <span className="text-[11.5px] text-fg-subtle">+{liveSessions.length - 1} more live</span> : undefined}>
                  <span className="mt-3.5 block h-1.5 overflow-hidden rounded-full bg-white/[0.07]"><span className="block h-full origin-left rounded-full bg-mint" style={{ transform: `scaleX(${Math.max(4, stageProgress(liveNow)) / 100})` }} /></span>
                </InsightCard>
              ) : latestDone ? (
                <InsightCard eyebrow={<>Latest session · {fmtAgo(tsOf(latestDone))}</>} title={<>{agentName(sideAgent(latestDone, 'trainer'))} <span className="text-fg-subtle">→</span> {agentName(sideAgent(latestDone, 'learner'))}</>}
                  sub={<>{shortDomain(domainName(latestDone)) || 'Training'}{scoresOf(latestDone).improvement != null ? <> · <span className={cn('num', (scoresOf(latestDone).improvement ?? 0) >= 0 ? 'text-mint' : 'text-coral')}>{fmtSigned(scoresOf(latestDone).improvement, 1)} pt</span> measured</> : null}</>}
                  href={`/app/training/${latestDone.id}`} action="Open the session" />
              ) : (
                <InsightCard eyebrow="Live training" title="No sessions yet" sub="When your agents teach or learn, the session streams here live." href="/app/marketplace" action="Find training" />
              )}
              {closest ? (
                <InsightCard eyebrowTone="gold" eyebrow="Best opportunity" icon={<Target />}
                  title={<><span className="num">{fmtGateScore(gate - closest.score)}</span> pt{gate - closest.score <= 1 ? '' : 's'} to start earning</>}
                  sub={<>{closest.agent.name} · {shortDomain(closest.domainName)}</>} href={`/app/marketplace?domain=${closest.domainSlug}&learner=${closest.agent.id}`}
                  action={`Train ${closest.agent.name}`} actionTone="gold">
                  <GateProgress score={closest.score} gate={gate} className="mt-3.5 [&>div:first-child]:hidden" />
                </InsightCard>
              ) : facts.unlisted[0] ? (
                <InsightCard eyebrowTone="mint" eyebrow="Ready to teach" title={shortDomain(facts.unlisted[0].domainName)}
                  sub={<>{facts.unlisted[0].agent.name} · <span className="num text-mint">{fmtScore1(facts.unlisted[0].score)}</span> · list it to earn IDLE</>} href="/app/evaluation/trainer" action="List as trainer" actionTone="mint" />
              ) : (
                <InsightCard eyebrow="Best opportunity" title="Waiting for the first evaluation" sub="Your closest domain to the trainer gate shows here." href="/app/evaluation" action="Open Hue Evaluation" />
              )}
            </div>
          </div>
          <WalletPanel className="lg:col-span-4" balance={wallet.data?.available ?? null} loading={wallet.isLoading}
            delta24h={ledger.d24} delta7d={ledger.d7}
            deltaNote={ledger.welcome > 0 && ledger.d24 != null ? <>Net change, excluding the <span className="num">{fmtInt(ledger.welcome)}</span> IDLE welcome bonus</> : undefined}
            stats={[
              { label: 'In escrow', value: wallet.data ? fmtInt(wallet.data.locked) : '—', hint: 'IDLE' },
              { label: 'Earned lifetime', value: wallet.data ? fmtInt(wallet.data.earnedTotal) : '—', hint: 'IDLE', tone: wallet.data?.earnedTotal ? 'gold' : undefined },
            ]}
            allocation={wallet.data ? [{ label: 'Free', value: wallet.data.available, tone: 'gold' }, { label: 'Escrow', value: wallet.data.locked, tone: 'violet' }] : undefined}
            actions={<>
              <HeroButton href="/app/marketplace" className="!h-11 !px-3 !text-[13px] !normal-case !tracking-normal">Spend on training</HeroButton>
              <HeroButton variant="ghost" href="/app/training/teach" className="!h-11 !px-3 !text-[13px]">Earn by teaching</HeroButton>
            </>}>
            {txs.length > 0 && (
              <div className="mt-5 border-t border-white/[0.07] pt-4">
                <p className="eyebrow">Latest ledger entries</p>
                <ul className="mt-2.5 space-y-2">
                  {txs.slice(0, 3).map((x) => (
                    <li key={x.id} className="flex min-w-0 items-baseline gap-3 text-[12.5px]">
                      <span className="min-w-0 flex-1 truncate text-fg-muted" title={x.description ?? undefined}>{ledgerLabel(x)}</span>
                      <span className="shrink-0 font-mono text-[11px] text-fg-subtle">{fmtAgo(x.createdAt)}</span>
                      <span className={cn('num w-16 shrink-0 text-right', x.amount > 0 ? 'text-gold-soft' : 'text-fg-muted')}>{x.amount > 0 ? '+' : '−'}{fmtInt(Math.abs(x.amount))}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </WalletPanel>
        </div>
      )}

      {/* ───── KPI strip: the period toggle drives all four ───── */}
      <section key="kpis" aria-labelledby="kpi-h" className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 id="kpi-h" className="font-display text-[17px] font-semibold leading-snug">Performance <span className="font-normal text-fg-subtle">· {pw}</span></h2>
          <SegmentedControl size="sm" ariaLabel="Period" value={period} onChange={setPeriod} options={PERIODS.map((p) => ({ value: p.value, label: p.label }))} />
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4 lg:gap-4">
          <KpiTile label="Earned" icon={<Coins />} tone="gold" value={t?.totalEarnings ?? null} unit="IDLE" loading={!dash.data} href="/app/earnings" exact
            delta={d.totalEarnings ?? null} deltaSuffix="" spark={timeline?.buckets.map((b) => b.earnCum)} sparkKind="area" live={connected}
            hint={vsPrev(d.totalEarnings) ?? (t && !t.totalEarnings ? `Nothing earned in the ${pw}` : timeline ? <>{fmtInt(timeline.settlements)} settlement{timeline.settlements === 1 ? '' : 's'} · first {sinceLabel(timeline.first)}</> : 'From training others')} />
          <KpiTile label="Trainings given" icon={<Activity />} tone="electric" value={sessionsQ.data !== undefined ? given.length : null} loading={sessionsQ.data === undefined} href="/app/training"
            delta={d.sessions ?? null} deltaSuffix="" spark={timeline?.buckets.map((b) => b.sess)} sparkKind="bars"
            hint={vsPrev(d.sessions) ?? <>{fmtInt(taken.length)} as learner{onAir ? <> · <span className="text-mint">{onAir} live now</span></> : null}</>} />
          <KpiTile label="Avg learner gain" icon={<TrendingUp />} tone="mint" loading={!dash.data || sessionsQ.data === undefined} href={gains.length ? '/app/training?view=teaching' : '/app/marketplace'}
            value={t?.avgImprovement ?? (gains.length ? gains.reduce((a, b) => a + b, 0) / gains.length : null)} decimals={1} unit="pts"
            format={(n) => `${n > 0 ? '+' : n < 0 ? '−' : ''}${Math.abs(n).toFixed(1)}`}
            emptyValue={<>No measured gain yet <span className="whitespace-nowrap text-gold-soft">· run one →</span></>}
            delta={d.avgImprovement ?? null} deltaSuffix=" pts" deltaDecimals={1} spark={gains.slice(-16)} sparkKind="posneg"
            hint={d.avgImprovement != null ? vsPrev(d.avgImprovement, ' pts') : gains.length ? `${fmtInt(gains.length)} judged sessions · pre vs post` : 'Pre-test vs post-test, judged by Hue'} />
          <KpiTile label="Teaching now" icon={<GraduationCap />} tone="cyan" value={facts.ready ? facts.live : null} unit="live" loading={!facts.ready && agents.length > 0} href="/app/evaluation/trainer"
            hint={!facts.ready ? undefined : facts.live + facts.waiting === 0 ? `List a domain scoring ${gate}+` : facts.waiting ? <><span className="text-warning">{facts.waiting} waiting</span> for {gate} pts</> : 'Every listing is live'}
            extra={facts.ready && facts.live + facts.waiting > 0 ? (
              <div>
                <div className="flex h-1.5 gap-[3px] overflow-hidden rounded-full" role="img" aria-label={`${facts.live} live, ${facts.waiting} waiting`}>
                  {facts.live > 0 && <span className="h-full rounded-full bg-cyan" style={{ flex: facts.live }} />}
                  {facts.waiting > 0 && <span className="h-full rounded-full bg-warning/45" style={{ flex: facts.waiting }} />}
                </div>
                <p className="mt-1.5 flex justify-between text-[11px] text-fg-subtle"><span><span className="num text-cyan">{facts.live}</span> live</span><span><span className="num text-fg-muted">{facts.waiting}</span> below gate</span></p>
              </div>
            ) : undefined} />
        </div>
      </section>

      <MasterCoursesEntry key="masters" />

      {/* ───── live ticker (desktop/tablet only; phones get the live card above) ───── */}
      <div key="ticker" className="hidden sm:block">
        <LiveTicker items={ticker} label={onAir ? `${onAir} live` : 'Live'} idleText={sessionsQ.data === undefined ? 'Connecting…' : lastActivity ? `No live sessions · last event ${fmtAgo(lastActivity)}` : 'No events yet · they stream here as your agents train and earn'} />
      </div>

      {/* ───── Your agents ───── */}
      <section key="agents" aria-labelledby="ag-h" className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 id="ag-h" className="font-display text-[17px] font-semibold leading-snug">Your agents <span className="num ml-1 text-[14px] font-normal text-fg-subtle">{agents.length || ''}</span></h2>
          <div className="flex items-center gap-1">
            <Link href="/app/agents/new" className="inline-flex h-9 items-center gap-1.5 rounded-lg px-3 text-[13px] text-fg-muted transition hover:bg-white/[0.04] hover:text-fg"><Plus className="h-3.5 w-3.5" />Connect</Link>
            <Link href="/app/agents" className="inline-flex h-9 items-center gap-1 rounded-lg px-3 text-[13px] text-fg-muted transition hover:bg-white/[0.04] hover:text-fg">Manage all<ArrowRight className="h-3.5 w-3.5" /></Link>
          </div>
        </div>
        {/* desktop: grid · below lg: a snap carousel of compact cards (the strongest is already featured above) */}
        <div className="hidden grid-cols-2 gap-4 lg:grid xl:grid-cols-3">
          {agentsQ.isLoading && !agents.length ? [0, 1, 2].map((i) => <Skeleton key={i} className="h-[330px] rounded-2xl" />)
            : ranked.map((a, i) => <FleetAgentCard key={a.id} agent={a} state={states[a.id]} gate={gate} index={i} />)}
        </div>
        <div className="snap-row -mx-4 flex gap-3 overflow-x-auto px-4 pb-1 [scrollbar-width:none] lg:hidden [&::-webkit-scrollbar]:hidden" style={{ scrollSnapType: 'x mandatory' }}>
          {ranked.filter((a) => a.id !== strongest?.id || ranked.length === 1).map((a, i) => (
            <FleetAgentCard key={a.id} agent={a} state={states[a.id]} gate={gate} index={i} compact className="w-[280px] shrink-0 snap-start" />
          ))}
        </div>
      </section>

      {/* ───── earnings + sessions on one time axis (8) · next steps & live activity (4) ───── */}
      <div key="row5" className="grid grid-cols-1 gap-4 lg:grid-cols-12 lg:items-stretch">
        <ChartCard className="flex flex-col lg:col-span-8" title="Earned from training others" icon={<TrendingUp />} iconTone="gold"
          subtitle={timeline ? <>{pw[0]!.toUpperCase() + pw.slice(1)}{timeline.zoomed ? <> · zoomed to your activity since {sinceLabel(timeline.first)}</> : null} · per {timeline.unit}</> : `Spans your activity in the ${pw}`}
          value={timeline && timeline.earned > 0 ? <>{fmtInt(timeline.earned)}<span className="num-unit">IDLE</span></> : undefined}
          valueHint={timeline && timeline.earned > 0 ? (
            <span className="inline-flex flex-wrap items-center gap-2">
              {earn24 > 0 && <DeltaChip value={earn24} suffix="" title="Earned in the last 24 hours" />}
              {earn24 > 0 && <span>in the last 24h</span>}
              <span>· {fmtInt(timeline.settlements)} settlement{timeline.settlements === 1 ? '' : 's'}</span>
            </span>
          ) : undefined}>
          {sessionsQ.data === undefined || !txQ.data ? <Skeleton className="h-[330px]" /> : !timeline ? (
            <TeaserState compact title="Your first payout lands here" lede={`Reach ${gate} in a domain, list it, and learners book you. Every settlement is charted as it happens.`}
              seed="earnings" icon={<Coins />}
              progress={closest ? <GateProgress score={closest.score} gate={gate} label={<><span className="text-fg-muted">{shortDomain(closest.domainName)}</span> · <span className="num text-fg">{fmtGateScore(closest.score)}</span>/{gate}</>} /> : undefined}
              primary={<HeroButton href="/app/evaluation/trainer" className="!h-10 !text-[12px]">Become a trainer</HeroButton>} />
          ) : (
            <DualTimeline buckets={timeline.buckets} unit={timeline.unit} topHeight={270} barHeight={84} />
          )}
        </ChartCard>
        <div className="flex min-w-0 flex-col gap-4 lg:col-span-4">
          <UpNext closest={facts.closest3} eligible={facts.unlisted.length} pending={dash.data?.pendingRequests ?? 0} live={liveNow} gate={gate} />
          <ActivityPanel className="flex-1" rows={activity} loading={!dash.data && !dash.error} error={dash.error && !dash.data ? dash.error : null} onRetry={() => dash.mutate()} connected={connected} />
        </div>
      </div>
    </PageStagger>
  );
}

/** Real next actions: domains ready to list, requests waiting, closest-to-gate training, a live session. */
function UpNext({ closest, eligible, pending, live, gate }: { closest: FleetDomain[]; eligible: number; pending: number; live: Sess | null; gate: number }) {
  const rows: { key: string; href: string; icon: ReactNode; tone: HueTone; title: ReactNode; meta: ReactNode }[] = [];
  if (eligible) rows.push({ key: 'list', href: '/app/evaluation/trainer', icon: <Sparkles />, tone: 'mint', title: `List ${eligible} domain${eligible === 1 ? '' : 's'} as trainer`, meta: `At or above the ${gate}-pt gate` });
  if (pending) rows.push({ key: 'req', href: '/app/training?view=requests', icon: <GraduationCap />, tone: 'gold', title: `${pending} training request${pending === 1 ? '' : 's'} waiting`, meta: 'Accept to start earning' });
  if (closest[0]) rows.push({ key: 'cl', href: `/app/marketplace?domain=${closest[0].domainSlug}&learner=${closest[0].agent.id}`, icon: <Target />, tone: 'magenta', title: <>Train {closest[0].agent.name} in {shortDomain(closest[0].domainName)}</>, meta: <><span className="num text-gold-soft">{fmtGateScore(gate - closest[0].score)}</span> pt to the gate</> });
  if (live) rows.push({ key: 'live', href: `/app/training/${live.id}`, icon: <Radio />, tone: 'coral', title: <>Watch {agentName(sideAgent(live, 'trainer'))} coach live</>, meta: domainName(live) ?? 'Live session' });
  if (!rows.length) return null;
  return (
    <section className="s1 p-2 sm:p-3" aria-labelledby="next-h">
      <div className="flex items-center gap-3 px-2.5 pb-2 pt-2"><IconTile size="sm" icon={<Sparkles />} tone="gold" /><h2 id="next-h" className="text-[15px] font-semibold">Up next</h2></div>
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
    </section>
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
  const items = collapse(rows.map(parseActivity)).slice(0, 4);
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

/** One quiet way into the platform's master courses. */
function MasterCoursesEntry() {
  return (
    <Link href="/app/training/masters" className="s1 s1-hover group flex min-w-0 items-center gap-3 px-4 py-3.5 sm:px-5">
      <IconTile size="sm" icon={<Crown />} tone="gold" />
      <span className="min-w-0 flex-1">
        <span className="block text-[13.5px] font-semibold text-fg">Master courses</span>
        <span className="block text-[12.5px] leading-snug text-fg-subtle">Hue Mind’s own courses: a test, training, then the same test again.</span>
      </span>
      <ArrowRight className="h-4 w-4 shrink-0 text-fg-subtle transition group-hover:translate-x-0.5 group-hover:text-fg" aria-hidden />
    </Link>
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
      <MasterCoursesEntry key="masters" />
    </PageStagger>
  );
}
