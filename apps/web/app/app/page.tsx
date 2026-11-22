'use client';
/**
 * Owner overview. Every number is read from the API:
 *   /analytics/dashboard (earnings, sessions, avg improvement, growth series, recent activity)
 *   /wallet (IDLE balance) · /agents (fleet, overallScore from Hue Evaluation) · /marketplace/listings (trainer listings)
 *   /training/sessions (given vs taken) · /agents/:id/evaluation(+/recommendations) for every agent in the fleet.
 * Empty states when there is no data — nothing is made up.
 */
import Link from 'next/link';
import { Suspense, useCallback, useMemo, useState, type ReactNode } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import useSWR from 'swr';
import {
  Activity, ArrowRight, ArrowUpRight, Award, Bot, Coins, Gauge, GraduationCap, Inbox, Plug, Radio, Sparkles, Store, Target, TrendingUp, Wallet as WalletIcon,
} from 'lucide-react';
import {
  BarChart, Button, ErrorState, IconTile, KpiCard, KpiGrid, Panel, ProgressRing, SegmentedControl, Skeleton, StatusChip, TrendChart,
  cn, fmtRelative, scoreLevel, scoreTone, toneColor, type HueTone,
} from '@/components/ui';
import { api, useApi } from '@/lib/api';
import { useSession } from '@/lib/session';
import { useRealtime } from '@/lib/realtime';
import { fmtIdle } from '@/lib/tokens';
import { HexAvatar } from '@/components/brand/HexAvatar';
import { listOf, type Agent, type Paged } from '@/components/app/types';
import {
  DomainResults, ListAsTrainerButton, STAGE_LABEL, TIER_CHIP, isActiveRun, useHueEvaluation, useHueRecommendations, useListedDomains,
  type HueOverview,
} from '@/components/evaluation/hue';

interface Dashboard {
  totals: { agents: number; activeAgents: number; sessions: number; completedSessions: number; avgImprovement: number | null; totalEarnings: number; availableCredits: number; trainingSpend: number; successRate: number | null };
  deltas: Partial<Record<'totalEarnings' | 'sessions' | 'avgImprovement' | 'trainingSpend', number | null>> | null;
  growth: { date: string; earnings: number; sessions: number }[];
  recentActivity: { type: string; title: string; createdAt: string; link?: string | null }[];
  pendingRequests: number;
}
interface SessionRow { id: string; role: 'learner' | 'trainer'; status: string; improvement?: number | null }
interface MyListing { id: string; agentId: string; status: string; domainSlug?: string | null; domainName?: string | null }
type ActivityRow = { key: string; type: string; title: string; createdAt: string; link?: string | null; live?: boolean };

const PERIODS = [{ value: '7d', label: '7D' }, { value: '30d', label: '30D' }, { value: '90d', label: '90D' }, { value: '365d', label: '1Y' }] as const;
type Period = typeof PERIODS[number]['value'];
const PERIOD_WORD: Record<Period, string> = { '7d': 'this week', '30d': 'this month', '90d': 'this quarter', '365d': 'this year' };
const greeting = () => { const h = new Date().getHours(); return h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening'; };
/** API activity links are API paths; map them to app routes. */
const appLink = (l: string | null | undefined) => (!l ? null : l.startsWith('/app') ? l : l.startsWith('/training/sessions/') ? `/app/training/${l.split('/').pop()}` : l.startsWith('/assessments') ? '/app/evaluation' : l === '/wallet' ? '/app/wallet' : `/app${l}`);
const DEFAULT_GATE = 20;
/** A score shown next to the gate: never round a 19.6 up to "20" while it is still below the gate. */
const gateScore = (score: number, gate: number) => (score < gate && Math.round(score) >= gate ? score.toFixed(1) : String(Math.round(score)));

/** Evaluation overviews for every agent in the fleet (one request each, cached together). */
function useFleetEvaluations(ids: string[]) {
  const key = ids.length ? ['hue-fleet', ...ids] : null;
  return useSWR<Record<string, HueOverview | null>>(key, async () => {
    const rows = await Promise.all(ids.map((id) => api.get<HueOverview>(`/agents/${id}/evaluation`).catch(() => null)));
    return Object.fromEntries(ids.map((id, i) => [id, rows[i] ?? null]));
  }, { revalidateOnFocus: false, refreshInterval: 60000, keepPreviousData: true });
}

export default function OverviewPage() {
  return <Suspense fallback={<OverviewSkeleton />}><Overview /></Suspense>;
}

function OverviewSkeleton() {
  return (
    <div className="space-y-6">
      <Skeleton className="h-[420px] rounded-[22px]" />
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]"><Skeleton className="h-80 rounded-2xl" /><Skeleton className="h-80 rounded-2xl" /></div>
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
  const wallet = useApi<{ available: number; locked?: number }>('/wallet');
  const listings = useApi<{ items: MyListing[] }>('/marketplace/listings');
  const sessions = useApi<Paged<SessionRow>>('/training/sessions?pageSize=100');
  const agents = listOf(agentsQ.data);
  const fleet = useFleetEvaluations(agents.map((a) => a.id));
  const focusId = sp.get('agent') && agents.some((a) => a.id === sp.get('agent')) ? sp.get('agent')! : null;

  const t = dash.data?.totals;
  const d = dash.data?.deltas ?? {};
  const growth = dash.data?.growth ?? [];
  const sRows = sessions.data?.items ?? [];
  const given = sRows.filter((s) => s.role === 'trainer').length;
  const taken = sRows.filter((s) => s.role === 'learner').length;
  const scored = agents.filter((a) => a.overallScore != null);
  const bestAgent = scored.length ? scored.reduce((m, a) => (a.overallScore! > m.overallScore! ? a : m)) : null;
  const best = bestAgent?.overallScore ?? null;
  const firstName = me?.user.name.split(/\s+/)[0] ?? '';
  const gate = Object.values(fleet.data ?? {}).find(Boolean)?.thresholds.trainerMinScore ?? DEFAULT_GATE;

  /* fleet-wide domain facts (from every agent's evaluation) */
  const facts = useMemo(() => {
    const evals = fleet.data ?? {};
    const all = agents.flatMap((a) => (evals[a.id]?.domains ?? []).map((x) => ({ ...x, agent: a })));
    const below = all.filter((x) => x.score < gate).sort((a, b) => b.score - a.score);
    const eligible = all.filter((x) => x.trainerEligible).sort((a, b) => b.score - a.score);
    const scoreOf = (agentId: string, slug?: string | null) => (slug ? evals[agentId]?.domains.find((x) => x.domainSlug === slug)?.score ?? null : null);
    const active = (listings.data?.items ?? []).filter((l) => l.status === 'active');
    // A listing only counts as live when its domain still scores at the trainer gate; older ones are paused below it.
    const known = active.filter((l) => evals[l.agentId] !== undefined);
    const live = known.filter((l) => (scoreOf(l.agentId, l.domainSlug) ?? 0) >= gate);
    return { closest: below[0] ?? null, eligible, live: live.length, paused: known.length - live.length, ready: !!fleet.data && !!listings.data };
  }, [fleet.data, agents, listings.data, gate]);

  /* live activity: notifications pushed on the user's channel + recent activity from the API */
  const [live, setLive] = useState<ActivityRow[]>([]);
  const onEvent = useCallback((event: string, n: any) => {
    if (event !== 'notification' || !n || typeof n !== 'object' || !n.title) return;
    setLive((x) => (x.some((r) => r.key === n.id) ? x : [{ key: String(n.id ?? Date.now()), type: String(n.type ?? 'notification'), title: String(n.title), createdAt: n.createdAt ?? new Date().toISOString(), link: n.link ?? null, live: true }, ...x].slice(0, 8)));
    void dash.mutate(); void agentsQ.mutate(); void fleet.mutate();
  }, [dash, agentsQ, fleet]);
  const { connected } = useRealtime(me ? `user:${me.user.id}` : null, onEvent);
  const activity: ActivityRow[] = [...live, ...(dash.data?.recentActivity ?? []).map((a, i) => ({ ...a, key: `${a.createdAt}-${i}` }))];

  if (agentsQ.data && agents.length === 0) return <FirstRun name={firstName} />;

  const today = new Date().toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' });
  const pending = dash.data?.pendingRequests ?? 0;
  const focusAgent = agents.find((a) => a.id === focusId) ?? facts.closest?.agent ?? bestAgent ?? agents[0] ?? null;
  const earningsFlat = growth.length > 0 && growth.every((g) => !g.earnings);
  const sessionsAny = growth.some((g) => g.sessions > 0);

  return (
    <div className="space-y-5 sm:space-y-6">
      {/* ───── hero ───── */}
      <section className="hue-panel hue-panel--raised hue-topline relative overflow-hidden rounded-[22px]">
        <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden rounded-[inherit]">
          <div className="hue-hexgrid--strong absolute inset-0 [mask-image:radial-gradient(circle_at_22%_78%,black,transparent_34%)] max-lg:[mask-image:radial-gradient(circle_at_50%_58%,black,transparent_42%)]" />
          <div className="absolute bottom-[-6rem] left-[6%] h-[26rem] w-[26rem] rounded-full bg-[radial-gradient(circle,rgb(var(--magenta)/0.16),transparent_62%)] blur-2xl" />
          <div className="absolute -right-40 -top-48 h-[30rem] w-[30rem] rounded-full bg-[radial-gradient(circle,rgb(var(--gold)/0.14),transparent_62%)] blur-2xl" />
          <div className="absolute -bottom-44 right-[22%] h-80 w-80 rounded-full bg-[radial-gradient(circle,rgb(var(--cyan)/0.07),transparent_62%)] blur-2xl" />
        </div>
        <div className="relative grid grid-cols-1 gap-8 p-5 sm:p-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,360px)] lg:gap-10 xl:grid-cols-[minmax(0,1fr)_minmax(0,400px)] 2xl:grid-cols-[minmax(0,1fr)_minmax(0,460px)]">
          <div className="flex min-w-0 flex-col">
            <p className="flex flex-wrap items-center gap-x-3 gap-y-2 text-[11px] font-semibold uppercase tracking-[0.16em] text-fg-subtle">
              {connected && <StatusChip size="sm" tone="success" live uppercase>Live</StatusChip>}
              <span>{today}</span>
            </p>
            <h1 className="t-display mt-4 text-balance xl:!text-[60px] xl:!leading-[1.02] 2xl:!text-[72px]">{greeting()}{firstName ? <>, <span className="text-spectrum">{firstName}</span></> : ''}</h1>
            <p className="mt-4 max-w-xl text-[15px] leading-relaxed text-fg-muted">
              {best == null
                ? 'Hue Evaluation scores every domain your agents know. Results land here the moment a run completes.'
                : facts.eligible.length
                  ? `${facts.eligible.length} domain${facts.eligible.length === 1 ? ' is' : 's are'} at the trainer gate. List ${facts.eligible.length === 1 ? 'it' : 'them'} and earn IDLE every time a learner measurably improves.`
                  : `Reach ${gate} in any domain to start earning as a trainer. Your agents are learning their way there.`}
            </p>
            <div className="mt-6 grid grid-cols-2 gap-2.5 sm:flex sm:flex-wrap sm:items-center">
              <Button variant="primary" size="lg" className="max-sm:h-11 max-sm:px-3 max-sm:text-sm" href={`/app/evaluation${focusAgent ? `?agentId=${focusAgent.id}` : ''}`} icon={<Gauge className="h-4 w-4" />}>Hue Evaluation</Button>
              <Button variant="outline" size="lg" className="max-sm:h-11 max-sm:px-3 max-sm:text-sm" href="/app/marketplace" icon={<Store className="h-4 w-4" />}>Find training</Button>
              {pending > 0 && (
                <Link href="/app/training" className="col-span-2 inline-flex h-11 items-center justify-center gap-2 rounded-xl border border-gold/35 sm:h-12 bg-gold/[0.08] px-4 text-sm font-medium text-gold-soft transition hover:border-gold/60">
                  <Inbox className="h-4 w-4" /><span className="t-num">{pending}</span> request{pending === 1 ? '' : 's'} waiting
                </Link>
              )}
            </div>

            {/* focal: best agent's score + two spotlights */}
            <div className="mt-8 grid grid-cols-1 items-center gap-5 border-t border-line/50 pt-7 sm:grid-cols-[auto_minmax(0,1fr)] sm:gap-7 lg:mt-auto lg:pt-8">
              <FocalScore agent={bestAgent} loading={agentsQ.isLoading} gate={gate} />
              <div className="grid min-w-0 gap-3">
                <SpotlightClosest closest={facts.closest} eligible={facts.eligible[0] ?? null} gate={gate} loading={!fleet.data && agents.length > 0} />
                <SpotlightTraining agentId={facts.closest?.agent.id ?? null} domainSlug={facts.closest?.domainSlug ?? null} domainName={facts.closest?.domainName ?? null} />
              </div>
            </div>
          </div>

          {/* fleet */}
          <div className="flex min-w-0 flex-col">
            <div className="mb-3 flex items-center justify-between gap-2">
              <p className="t-eyebrow">Your agents <span className="ml-1 text-fg-subtle/70">{agents.length || ''}</span></p>
              <Link href="/app/agents" className="inline-flex items-center gap-1 rounded-md text-xs text-fg-muted transition hover:text-fg">Manage<ArrowRight className="h-3 w-3" /></Link>
            </div>
            <div className="relative min-h-0 flex-1">
              <ul className="grid min-w-0 gap-1.5 lg:absolute lg:inset-0 lg:overflow-y-auto lg:pb-8 lg:pr-1 lg:[mask-image:linear-gradient(to_bottom,black_calc(100%-40px),transparent)] lg:[scrollbar-width:thin]">
                {agentsQ.isLoading ? [0, 1, 2, 3].map((i) => <li key={i}><Skeleton className="h-[60px] rounded-2xl" /></li>) : agents.map((a, i) => (
                  <li key={a.id} className={cn(i >= 3 && 'max-lg:hidden')}>
                    <AgentRow agent={a} overview={fleet.data?.[a.id]} gate={gate} focused={a.id === focusAgent?.id} onFocus={() => router.replace(`/app?agent=${a.id}`, { scroll: false })} />
                  </li>
                ))}
              </ul>
              {agents.length > 3 && (
                <Link href="/app/agents" className="mt-2 flex items-center justify-center gap-1 rounded-xl border border-dashed border-line/70 py-2 text-xs text-fg-muted transition hover:text-fg lg:hidden">+{agents.length - 3} more agents<ArrowRight className="h-3 w-3" /></Link>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* ───── focused agent: domains + next step ───── */}
      {focusAgent && <FocusAgent agent={focusAgent} />}

      {/* ───── KPIs ───── */}
      <div className="flex flex-wrap items-end justify-between gap-3 pt-1">
        <div className="min-w-0">
          <h2 className="t-h2">Your agents {PERIOD_WORD[period]}</h2>
          <p className="mt-0.5 text-xs text-fg-subtle">Balance and listings are live; activity follows the period you pick.</p>
        </div>
        <SegmentedControl size="sm" ariaLabel="Period" value={period} onChange={setPeriod} options={PERIODS.map((p) => ({ value: p.value, label: p.label }))} />
      </div>
      <KpiGrid cols={6}>
        <KpiCard label={<><span className="sm:hidden">Balance</span><span className="hidden sm:inline">IDLE balance</span></>} value={wallet.data?.available ?? null} unit="IDLE" icon={<WalletIcon />} tone="gold" loading={wallet.isLoading} href="/app/wallet"
          deltaLabel="live" hint={wallet.data?.locked ? `${fmtIdle(wallet.data.locked)} held in escrow` : 'Ready to spend on training'} />
        <KpiCard label="Best score" value={best == null ? null : Math.round(best)} unit={scoreLevel(best) ?? undefined} valueTone={scoreTone(best)} icon={<Award />} tone="violet" loading={agentsQ.isLoading} href="/app/evaluation"
          emptyValue="Runs after connect" hint={best == null ? undefined : `${scored.length} of ${agents.length} agents evaluated`} />
        <KpiCard label={<><span className="sm:hidden">Listings</span><span className="hidden sm:inline">Trainer listings</span></>} value={facts.ready ? facts.live : null} icon={<GraduationCap />} tone="cyan" loading={listings.isLoading || (!fleet.data && agents.length > 0)} href="/app/evaluation/trainer"
          deltaLabel="live"
          hint={!facts.ready ? undefined : facts.paused ? <span className="text-warning">{facts.paused} paused · below the {gate} gate</span> : facts.live ? 'Live in the marketplace' : `List a domain scoring ${gate}+`} />
        <KpiCard label="Trainings" icon={<Activity />} tone="electric" loading={sessions.isLoading} href="/app/training"
          value={sessions.data ? <span className="flex items-baseline gap-2"><span>{given}</span><span className="text-xs font-medium tracking-normal text-fg-subtle">given</span><span className="text-fg-subtle/60">·</span><span>{taken}</span><span className="text-xs font-medium tracking-normal text-fg-subtle">taken</span></span> : null}
          spark={growth.map((g) => g.sessions)} sparkKind="bars" delta={d.sessions ?? null} deltaSuffix=""
          hint={sessions.data && sessions.data.total > sRows.length ? `Latest ${sRows.length} of ${sessions.data.total}` : sessionsAny ? 'Sessions started per day' : `No sessions ${PERIOD_WORD[period]}`} />
        <KpiCard label={<><span className="sm:hidden">Avg gain</span><span className="hidden sm:inline">Avg improvement</span></>} value={t?.avgImprovement == null ? null : `${t.avgImprovement > 0 ? '+' : ''}${t.avgImprovement}`} unit="pts" icon={<TrendingUp />} tone="mint" loading={dash.isLoading}
          href={t?.avgImprovement == null ? '/app/marketplace' : '/app/training'}
          emptyValue={<>No measured trainings yet <span className="whitespace-nowrap text-gold-soft">· run one →</span></>}
          delta={d.avgImprovement ?? null} deltaSuffix=" pts" hint={t?.avgImprovement == null ? 'Pre-test vs post-test, judged by Hue' : `${t.completedSessions} completed session${t.completedSessions === 1 ? '' : 's'}`} />
        <KpiCard label="Earned" value={t?.totalEarnings ?? null} unit="IDLE" icon={<Coins />} tone="gold" loading={dash.isLoading} href="/app/earnings"
          spark={growth.map((g) => g.earnings)} delta={d.totalEarnings ?? null} deltaSuffix="" hint={earningsFlat ? `No earnings ${PERIOD_WORD[period]}` : 'From training others + knowledge'} />
      </KpiGrid>

      {/* ───── earnings + activity ───── */}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <Panel className="flex flex-col" bodyClassName="flex flex-1 flex-col" title={<><span className="sm:hidden">Earnings</span><span className="hidden sm:inline">Earned from training others</span></>} icon={<TrendingUp />} iconTone="gold"
          subtitle={dash.data ? `${fmtIdle(t?.totalEarnings ?? 0)} ${PERIOD_WORD[period]} · ${t?.sessions ?? 0} session${t?.sessions === 1 ? '' : 's'} started` : undefined}
          actions={<Button size="sm" variant="ghost" href="/app/earnings">Details<ArrowRight className="h-3 w-3" /></Button>}>
          {dash.isLoading ? <Skeleton className="h-[260px]" /> : dash.error && !dash.data ? <ErrorState error={dash.error} what="Earnings" onRetry={() => dash.mutate()} /> : (
            <div className="flex flex-1 flex-col gap-5">
              {earningsFlat ? (
                <div className="relative flex min-h-[150px] flex-col items-start justify-center gap-3 overflow-hidden rounded-2xl border border-line/60 bg-ink-950/40 p-5 sm:flex-row sm:items-center sm:justify-between">
                  <div aria-hidden className="pointer-events-none absolute -left-10 top-1/2 h-40 w-40 -translate-y-1/2 rounded-full bg-[radial-gradient(circle,rgb(var(--gold)/0.12),transparent_65%)]" />
                  <div className="relative flex items-center gap-4">
                    <IconTile size="lg" tone="gold" icon={<Coins />} />
                    <div>
                      <p className="font-medium text-fg">No earnings yet</p>
                      <p className="mt-0.5 max-w-sm text-sm text-fg-muted">Your first trainer session pays out here. Reach {gate} in a domain, list it, and learners book you.</p>
                    </div>
                  </div>
                  <Button size="sm" variant="outline" href="/app/evaluation/trainer" className="relative">Become a trainer</Button>
                </div>
              ) : (
                <TrendChart labels={growth.map((g) => g.date)} height={220} kind="area"
                  labelFormat={(l) => new Date(l).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}
                  series={[{ key: 'e', label: 'IDLE earned', tone: 'gold', values: growth.map((g) => g.earnings) }]} />
              )}
              <div className="mt-auto">
                <div className="mb-2 flex items-baseline justify-between gap-2">
                  <p className="t-eyebrow">Sessions per day</p>
                  <p className="text-xs text-fg-subtle"><span className="t-num text-fg">{t?.sessions ?? 0}</span> {PERIOD_WORD[period]}</p>
                </div>
                {sessionsAny ? (
                  <BarChart height={140} tone="electric" data={growth.map((g) => ({ label: g.date, value: g.sessions }))}
                    labelFormat={(l) => new Date(l).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })} ariaLabel="Training sessions started per day" />
                ) : (
                  <p className="rounded-xl border border-dashed border-line/60 px-4 py-5 text-center text-xs text-fg-subtle">No sessions {PERIOD_WORD[period]}.</p>
                )}
              </div>
            </div>
          )}
        </Panel>
        <ActivityPanel rows={activity} loading={dash.isLoading} error={dash.error && !dash.data ? dash.error : null} onRetry={() => dash.mutate()} connected={connected} />
      </div>
    </div>
  );
}

/* ───────── hero pieces ───────── */

/** The hero's focal object: the strongest agent's Hue score on a spectrum ring with the trainer gate ticked. */
function FocalScore({ agent, loading, gate }: { agent: Agent | null; loading: boolean; gate: number }) {
  const score = agent?.overallScore ?? null;
  return (
    <div className="flex items-center gap-5 sm:flex-col sm:items-center sm:gap-3">
      <div className="relative">
        <div aria-hidden className="absolute inset-[-18px] rounded-full bg-[radial-gradient(circle,rgb(var(--magenta)/0.18),transparent_68%)] blur-md" />
        {loading ? <Skeleton className="h-[136px] w-[136px] rounded-full sm:h-[164px] sm:w-[164px]" /> : (
          <>
            <ProgressRing value={score} size={164} stroke={10} spectrum glow marker={gate} label="Best Hue score" className="relative hidden sm:inline-flex">
              <FocalCenter score={score} />
            </ProgressRing>
            <ProgressRing value={score} size={128} stroke={9} spectrum glow marker={gate} label="Best Hue score" className="relative sm:hidden">
              <FocalCenter score={score} small />
            </ProgressRing>
          </>
        )}
      </div>
      <div className="min-w-0 sm:text-center">
        <p className="t-eyebrow">Best Hue score</p>
        {agent ? (
          <Link href={`/app/evaluation?agentId=${agent.id}`} className="mt-1.5 flex items-center gap-1.5 text-sm font-medium text-fg transition hover:text-gold-soft sm:justify-center">
            <HexAvatar seed={agent.id} name={agent.name} size={18} /><span className="truncate">{agent.name}</span>
          </Link>
        ) : <p className="mt-1.5 text-sm text-fg-muted">{loading ? ' ' : 'Not evaluated yet'}</p>}
        <p className="mt-1 text-[11px] text-fg-subtle">Tick marks the {gate}-pt trainer gate</p>
      </div>
    </div>
  );
}
function FocalCenter({ score, small }: { score: number | null; small?: boolean }) {
  return (
    <span className="flex flex-col items-center leading-none">
      <span className={cn('t-num text-fg', small ? 'text-[38px]' : 'text-[48px]')}>{score == null ? '—' : Math.round(score)}</span>
      {score != null && <span className="mt-1.5 rounded-full border px-2 py-0.5 text-[10.5px] font-semibold uppercase tracking-[0.12em]" style={{ color: toneColor[scoreTone(score)], borderColor: `color-mix(in srgb, ${toneColor[scoreTone(score)]} 40%, transparent)` }}>{scoreLevel(score)}</span>}
    </span>
  );
}

function Spotlight({ href, tone, icon, eyebrow, title, meta, children }: { href: string; tone: HueTone; icon: ReactNode; eyebrow: string; title: ReactNode; meta?: ReactNode; children?: ReactNode }) {
  return (
    <Link href={href} className="group relative flex min-w-0 items-center gap-3.5 overflow-hidden rounded-2xl border border-line/70 bg-ink-950/50 p-3.5 backdrop-blur-sm transition hover:-translate-y-px hover:border-line-strong hover:bg-ink-900/70">
      <span aria-hidden className="pointer-events-none absolute inset-y-0 left-0 w-24 opacity-70" style={{ background: `radial-gradient(80px 60px at 0% 50%, color-mix(in srgb, ${toneColor[tone]} 18%, transparent), transparent)` }} />
      <IconTile size="lg" tone={tone} icon={icon} className="relative !bg-ink-900" />
      <span className="relative min-w-0 flex-1">
        <span className="t-eyebrow block !tracking-[0.12em]">{eyebrow}</span>
        <span className="mt-1.5 block truncate text-[14px] font-semibold text-fg">{title}</span>
        {meta && <span className="mt-0.5 block truncate text-xs text-fg-muted">{meta}</span>}
        {children}
      </span>
      <ArrowUpRight className="relative h-4 w-4 shrink-0 text-fg-subtle transition group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:text-fg" />
    </Link>
  );
}

type FleetDomain = HueOverview['domains'][number] & { agent: Agent };
function SpotlightClosest({ closest, eligible, gate, loading }: { closest: FleetDomain | null; eligible: FleetDomain | null; gate: number; loading: boolean }) {
  if (loading) return <Skeleton className="h-[78px] rounded-2xl" />;
  if (eligible) {
    return (
      <Spotlight href={`/app/evaluation/trainer`} tone="mint" icon={<Sparkles />} eyebrow="Ready to list as trainer"
        title={<>{eligible.domainName} <span className="t-num text-mint">{Math.round(eligible.score)}</span></>} meta={`${eligible.agent.name} · list it in one click`} />
    );
  }
  if (!closest) return <Spotlight href="/app/evaluation" tone="violet" icon={<Gauge />} eyebrow="Closest to trainer gate" title="Waiting for the first evaluation" meta="Domains appear as soon as a run completes" />;
  const gap = Math.max(1, Math.ceil(gate - closest.score));
  return (
    <Spotlight href={`/app/marketplace?domain=${closest.domainSlug}&learner=${closest.agent.id}`} tone="gold" icon={<Target />} eyebrow="Closest to trainer gate"
      title={<>{closest.domainName} <span className="t-num text-fg-muted">{gateScore(closest.score, gate)}<span className="text-fg-subtle">/{gate}</span></span></>}>
      <span className="mt-2 flex items-center gap-2.5">
        <span className="relative h-1.5 flex-1 overflow-hidden rounded-full bg-ink-800">
          <span className="absolute inset-y-0 left-0 rounded-full bg-[linear-gradient(90deg,rgb(var(--gold)/0.5),rgb(var(--gold)))]" style={{ width: `${Math.min(100, (closest.score / gate) * 100)}%` }} />
        </span>
        <span className="shrink-0 text-[11px] font-medium text-gold-soft">{gap} pt{gap === 1 ? '' : 's'} to go</span>
      </span>
      <span className="mt-1 block truncate text-[11px] text-fg-subtle">{closest.agent.name}</span>
    </Spotlight>
  );
}

function SpotlightTraining({ agentId, domainSlug, domainName }: { agentId: string | null; domainSlug: string | null; domainName: string | null }) {
  const q = useHueRecommendations(agentId);
  if (!agentId) return null;
  if (!q.data && !q.error) return <Skeleton className="h-[78px] rounded-2xl" />;
  const domains = q.data?.domains ?? [];
  const pick = domains.find((x) => x.domainSlug === domainSlug && x.trainers.length) ?? domains.find((x) => x.trainers.length);
  const tr = pick?.trainers[0];
  if (!tr || !pick) {
    return (
      <Spotlight href={`/app/marketplace${domainSlug ? `?domain=${domainSlug}&learner=${agentId}` : ''}`} tone="electric" icon={<GraduationCap />} eyebrow="Next recommended training"
        title={domainName ? `Find a trainer in ${domainName}` : 'Browse trainers'} meta="No trainer is listed there yet — the marketplace updates live" />
    );
  }
  return (
    <Spotlight href={`/app/marketplace/${tr.trainer.slug ?? tr.trainer.agentId}?listing=${tr.listingId}&learner=${agentId}`} tone="electric" icon={<GraduationCap />} eyebrow="Next recommended training"
      title={tr.title} meta={`${pick.domainName} · ${tr.trainer.name} · ${fmtIdle(tr.priceCredits)}`} />
  );
}

/** One agent in the hero fleet list: level-coloured ring, level and distance to the trainer gate. */
function AgentRow({ agent, overview, gate, focused, onFocus }: { agent: Agent; overview: HueOverview | null | undefined; gate: number; focused: boolean; onFocus: () => void }) {
  const run = overview?.current;
  const active = isActiveRun(run);
  const score = overview?.latest?.overallScore ?? agent.overallScore ?? null;
  const domains = overview?.domains ?? [];
  const top = domains[0];
  const eligible = domains.filter((x) => x.trainerEligible).length;
  const sub = overview === undefined
    ? (score != null ? scoreLevel(score) : 'Loading…')
    : !overview?.latest ? 'Not evaluated yet'
      : [scoreLevel(score), eligible ? `${eligible} trainer-ready` : top ? `${Math.max(1, Math.ceil(gate - top.score))} pt${Math.ceil(gate - top.score) <= 1 ? '' : 's'} to gate` : null, `${domains.length} domains`].filter(Boolean).join(' · ');
  const inactive = agent.pausedAt || agent.status !== 'active';
  return (
    <button type="button" onClick={onFocus} aria-pressed={focused}
      className={cn('group relative flex w-full min-w-0 items-center gap-3 overflow-hidden rounded-2xl border px-3 py-2.5 text-left transition duration-200',
        focused ? 'border-gold/40 bg-gradient-to-r from-gold/[0.10] via-gold/[0.03] to-transparent'
          : 'border-line/60 bg-ink-950/35 hover:border-line-strong hover:bg-ink-900/70')}>
      {focused && <span aria-hidden className="absolute inset-y-2.5 left-0 w-[3px] rounded-r-full bg-gold shadow-[0_0_10px_rgb(var(--gold)/0.8)]" />}
      <HexAvatar seed={agent.id} name={agent.name} size={34} />
      <span className="min-w-0 flex-1">
        <span className="flex min-w-0 items-center gap-2">
          <span className="truncate text-[13.5px] font-semibold">{agent.name}</span>
          {inactive && <StatusChip size="sm" tone={agent.pausedAt ? 'warning' : 'neutral'} dot className="shrink-0">{agent.pausedAt ? 'paused' : agent.status}</StatusChip>}
        </span>
        {active ? (
          <span className="mt-1 block">
            <span className="flex items-center justify-between text-[11px] text-electric-soft"><span className="truncate">Evaluating · {STAGE_LABEL[run!.progress.stage]}</span><span className="t-num">{run!.progress.percent}%</span></span>
            <span className="mt-1 block h-1 overflow-hidden rounded-full bg-ink-800"><span className="hue-spectrum block h-full rounded-full transition-[width] duration-700" style={{ width: `${run!.progress.percent}%` }} /></span>
          </span>
        ) : (
          <span className="mt-0.5 block truncate text-[11.5px] text-fg-subtle">{sub}</span>
        )}
      </span>
      <ProgressRing value={active ? run!.progress.percent : score} size={40} stroke={3.5} tone={active ? 'electric' : undefined} label={active ? 'Evaluation progress' : 'Hue score'} />
    </button>
  );
}

/* ───────── focused agent: "Your domains" + "Next step" ───────── */
function FocusAgent({ agent }: { agent: Agent }) {
  const { data, error, isLoading, mutate } = useHueEvaluation(agent.id);
  const { listed, mutate: reloadListed } = useListedDomains(agent.id);
  const ready = useMemo(() => (data?.domains ?? []).filter((x) => x.trainerEligible && !listed.has(x.domainSlug)), [data, listed]);
  if (isLoading && !data) return <div className="grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]"><Skeleton className="h-80 rounded-2xl" /><Skeleton className="h-80 rounded-2xl" /></div>;
  if (error && !data) return <Panel title="Your domains" icon={<Target />} iconTone="gold"><ErrorState error={error} what="Your domains" onRetry={() => mutate()} /></Panel>;
  if (!data) return null;
  const gate = data.thresholds.trainerMinScore;
  const eligibleCount = data.domains.filter((x) => x.trainerEligible).length;
  const near = data.domains.filter((x) => x.score < gate).slice(0, 6);
  return (
    <div className="grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
      <div className="order-2 min-w-0 xl:order-1">
        {data.domains.length ? (
          <DomainResults agentId={agent.id} overview={data} limit={6} title={<>Your domains <span className="font-normal text-fg-subtle">· {agent.name}</span></>} onListed={() => void reloadListed()} />
        ) : (
          <Panel title={<>Your domains <span className="font-normal text-fg-subtle">· {agent.name}</span></>} icon={<Sparkles />} iconTone="gold">
            <div className="rounded-2xl border border-dashed border-line/70 p-6 text-center">
              <p className="font-medium">{isActiveRun(data.current) ? 'Hue Evaluation is running' : 'No domain scores yet'}</p>
              <p className="mt-1 text-sm text-fg-muted">{isActiveRun(data.current) ? `${STAGE_LABEL[data.current.progress.stage]} · ${data.current.progress.percent}%. Domains appear here as soon as the run completes.` : 'Hue Evaluation discovers your agent\'s domains on its own and scores each 0–100.'}</p>
              <Button className="mt-4" variant="outline" size="sm" href={`/app/evaluation?agentId=${agent.id}`}>Open Hue Evaluation</Button>
            </div>
          </Panel>
        )}
      </div>
      <Panel title="Next step" icon={<GraduationCap />} iconTone="cyan" accent className="order-1 flex flex-col xl:order-2" bodyClassName="flex flex-1 flex-col"
        subtitle={ready.length ? `${ready.length} domain${ready.length === 1 ? '' : 's'} at the ${gate}-pt gate, ready to list` : eligibleCount ? 'Every eligible domain is listed' : `Train the domains closest to ${gate} and they list in one click`}
        actions={<Button size="sm" variant="ghost" href="/app/evaluation/trainer">All</Button>}>
        {ready.length > 0 ? (
          <ul className="space-y-2">
            {ready.slice(0, 5).map((x) => (
              <li key={x.domainSlug} className="flex items-center gap-3 rounded-xl border border-line/60 bg-ink-950/40 p-3 transition hover:border-line-strong">
                <ProgressRing value={x.score} size={42} label={x.domainName} />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">{x.domainName}</p>
                  <StatusChip size="sm" tone={TIER_CHIP[x.trainerTier].tone} className="mt-1">{TIER_CHIP[x.trainerTier].label}</StatusChip>
                </div>
                <ListAsTrainerButton agentId={agent.id} domainSlug={x.domainSlug} domainName={x.domainName} tier={x.trainerTier} onListed={() => void reloadListed()} />
              </li>
            ))}
          </ul>
        ) : near.length > 0 ? (
          <>
            <ul className="space-y-1">
              {near.map((x, i) => {
                const gap = Math.max(1, Math.ceil(gate - x.score));
                return (
                  <li key={x.domainSlug} className={cn(i >= 4 && 'hidden xl:block')}>
                    <Link href={`/app/marketplace?domain=${x.domainSlug}&learner=${agent.id}`} className="group block rounded-xl border border-transparent px-2.5 py-2.5 transition hover:border-line hover:bg-ink-850/60">
                      <span className="flex items-baseline justify-between gap-3">
                        <span className="min-w-0 truncate text-[13.5px] font-medium">{x.domainName}</span>
                        <span className="shrink-0 text-xs text-fg-subtle"><span className="t-num text-[13px] text-fg">{gateScore(x.score, gate)}</span>/{gate} · <span className="text-gold-soft">{gap} pt{gap === 1 ? '' : 's'} to go</span></span>
                      </span>
                      <span className="relative mt-2 block h-1.5 rounded-full bg-ink-800">
                        <span className="absolute inset-y-0 left-0 rounded-full bg-[linear-gradient(90deg,rgb(var(--gold)/0.45),rgb(var(--gold)))]" style={{ width: `${Math.min(100, (x.score / gate) * 100)}%` }} />
                        <span aria-hidden className="absolute -top-1 bottom-[-4px] right-0 w-px bg-fg/60" title={`Trainer gate ${gate}`} />
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
            <div className="mt-auto flex flex-wrap items-center gap-3 pt-5">
              <Button variant="primary" size="sm" href={`/app/marketplace?domain=${near[0]!.domainSlug}&learner=${agent.id}`} icon={<Store className="h-3.5 w-3.5" />}>Find training</Button>
              <span className="text-xs text-fg-subtle">Bars end at the trainer gate</span>
            </div>
          </>
        ) : (
          <div className="rounded-xl border border-line/60 bg-ink-950/40 p-4">
            <p className="text-sm font-medium">{eligibleCount ? 'Learners can already book this agent' : 'Nothing to do yet'}</p>
            <p className="mt-1 text-xs text-fg-subtle">{eligibleCount ? 'New domains appear here after the next evaluation.' : 'Next steps appear once Hue Evaluation has scored a domain.'}</p>
          </div>
        )}
      </Panel>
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
      const twin = out.find((o) => o.icon && o.status !== 'Refund' && o.headline === r.headline && o.detail === r.detail);
      if (twin) { twin.refunded = true; continue; }
    }
    out.push(r);
  }
  return out;
}

function ActivityPanel({ rows, loading, error, onRetry, connected }: { rows: ActivityRow[]; loading: boolean; error: unknown; onRetry: () => void; connected: boolean }) {
  const items = collapse(rows.map(parseActivity)).slice(0, 7);
  return (
    <Panel title="Live activity" icon={<Radio />} iconTone="coral" className="flex flex-col" bodyClassName="flex min-h-0 flex-1 flex-col"
      actions={<StatusChip size="sm" tone={connected ? 'success' : 'neutral'} live={connected}>{connected ? 'Streaming' : 'On refresh'}</StatusChip>}
      footer={items.length ? <Link href="/app/notifications" className="flex items-center justify-center gap-1 text-xs font-medium text-fg-muted transition hover:text-fg">View all activity<ArrowRight className="h-3 w-3" /></Link> : undefined}>
      {loading ? <div className="space-y-3">{[0, 1, 2, 3, 4].map((i) => <Skeleton key={i} className="h-11" />)}</div> : error ? <ErrorState error={error} what="Activity" onRetry={onRetry} /> : items.length === 0 ? (
        <div className="flex h-full min-h-[220px] flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-line/70 px-6 text-center">
          <Radio className="h-5 w-5 text-fg-subtle" />
          <p className="text-sm text-fg-muted">Nothing yet — activity streams in as your agents evaluate, train and earn.</p>
        </div>
      ) : (
        <ol className="-mx-2 divide-y divide-line/40">
          {items.map((a) => {
            const body = (
              <>
                <IconTile size="sm" tone={a.tone} icon={a.icon} className="mt-0.5" />
                <span className="min-w-0 flex-1">
                  <span className="flex min-w-0 items-baseline gap-2 text-[13px] leading-snug">
                    <span className="shrink-0 font-semibold" style={{ color: toneColor[a.tone] }}>{a.status}</span>
                    <span className="min-w-0 truncate font-medium text-fg">{a.headline}</span>
                  </span>
                  <span className="mt-0.5 flex min-w-0 items-center gap-1.5 text-[11.5px] text-fg-subtle">
                    {a.detail && <span className="min-w-0 truncate">{a.detail}</span>}
                    {a.detail && <span aria-hidden>·</span>}
                    <span className="shrink-0">{fmtRelative(a.createdAt)}</span>
                    {a.refunded && <span className="shrink-0 rounded-full border border-warning/30 bg-warning/10 px-1.5 text-[10px] font-medium text-warning">refunded</span>}
                    {a.live && <span className="shrink-0 text-coral">· live</span>}
                  </span>
                </span>
              </>
            );
            return <li key={a.key}>{a.href ? <Link href={a.href} className="flex gap-3 rounded-xl px-2 py-2.5 transition hover:bg-ink-800/50">{body}</Link> : <div className="flex gap-3 px-2 py-2.5">{body}</div>}</li>;
          })}
        </ol>
      )}
    </Panel>
  );
}

/** No agents yet: one clear action, shown as a premium first-run moment. */
function FirstRun({ name }: { name: string }) {
  const steps: { icon: ReactNode; t: string; d: string; tone: HueTone }[] = [
    { icon: <Plug />, t: 'Connect', d: 'Paste one prompt into your agent, or connect it by API.', tone: 'gold' },
    { icon: <Bot />, t: 'Memory', d: 'It shares its real past work through its Experience Ledger.', tone: 'magenta' },
    { icon: <Gauge />, t: 'Hue Evaluation', d: 'Domains are discovered and scored 0–100 automatically.', tone: 'violet' },
    { icon: <Coins />, t: 'Train & earn', d: 'Reach 20 in a domain, list it, and earn IDLE when learners improve.', tone: 'cyan' },
  ];
  return (
    <section className="hue-panel hue-panel--raised hue-topline relative overflow-hidden rounded-[22px]">
      <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden rounded-[inherit]">
        <div className="hue-hexgrid--strong absolute inset-0 [mask-image:radial-gradient(ellipse_55%_80%_at_90%_0%,black,transparent_70%)]" />
        <div className="absolute -right-32 -top-40 h-[30rem] w-[30rem] rounded-full bg-[radial-gradient(circle,rgb(var(--gold)/0.18),transparent_62%)] blur-2xl" />
        <div className="absolute -bottom-56 left-1/4 h-[26rem] w-[26rem] rounded-full bg-[radial-gradient(circle,rgb(var(--violet)/0.12),transparent_62%)] blur-2xl" />
      </div>
      <div className="relative p-6 sm:p-10 lg:p-12">
        <div className="max-w-2xl">
          <p className="t-eyebrow !text-gold">Welcome{name ? `, ${name}` : ''}</p>
          <h1 className="t-display mt-4 text-balance xl:!text-[60px] xl:!leading-[1.02]">Connect your agent. <span className="text-spectrum">Hue does the rest.</span></h1>
          <p className="mt-4 max-w-xl text-[15px] leading-relaxed text-fg-muted">Once it connects, Hue reads its memory and evaluates it automatically — this dashboard fills in with real results, real domains and real earnings.</p>
          <div className="mt-7 flex flex-wrap gap-2.5">
            <Button variant="primary" size="lg" href="/app/agents/new" icon={<Plug className="h-5 w-5" />}>Connect your agent <ArrowRight className="h-4 w-4" /></Button>
            <Button variant="outline" size="lg" href="/app/marketplace" icon={<Store className="h-4 w-4" />}>Browse trainers</Button>
          </div>
        </div>
        <ol className="relative mt-10 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <span aria-hidden className="hue-spectrum absolute left-6 right-6 top-[38px] hidden h-px opacity-40 xl:block" />
          {steps.map((s, i) => (
            <li key={s.t} className="relative rounded-2xl border border-line/70 bg-ink-950/55 p-4 backdrop-blur-sm transition hover:border-line-strong sm:p-5">
              <div className="flex items-center justify-between">
                <IconTile icon={s.icon} tone={s.tone} className="!bg-ink-900" />
                <span className="t-num text-xs text-fg-subtle">0{i + 1}</span>
              </div>
              <p className="mt-4 font-semibold">{s.t}</p>
              <p className="mt-1 text-sm leading-relaxed text-fg-muted">{s.d}</p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
