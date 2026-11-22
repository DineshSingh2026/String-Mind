'use client';
/**
 * Owner overview. Every number is read from the API:
 *   /analytics/dashboard (earnings, sessions, avg improvement, growth series, recent activity)
 *   /wallet (IDLE balance) · /agents (fleet, overallScore from Hue Evaluation) · /marketplace/listings (trainer listings)
 *   /training/sessions (given vs taken) · /agents/:id/evaluation(+/recommendations) for the focused agent.
 * Empty states when there is no data — nothing is made up.
 */
import Link from 'next/link';
import { Suspense, useCallback, useMemo, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  Activity, ArrowRight, Award, Bell, Bot, Coins, Gauge, GraduationCap, Plug, Radio, Sparkles, Store, TrendingUp, Wallet as WalletIcon,
} from 'lucide-react';
import {
  Button, ChartCard, ChartLegend, EmptyState, ErrorState, KpiCard, KpiGrid, Panel, ProgressRing, SegmentedControl, Skeleton, StatusChip, TrendChart,
  cn, fmtRelative, scoreTone,
} from '@/components/ui';
import { useApi } from '@/lib/api';
import { useSession } from '@/lib/session';
import { useRealtime } from '@/lib/realtime';
import { fmtIdle } from '@/lib/tokens';
import { HexAvatar } from '@/components/brand/HexAvatar';
import { listOf, type Agent, type Paged } from '@/components/app/types';
import {
  DomainResults, HueRecommended, ListAsTrainerButton, STAGE_LABEL, TIER_CHIP, isActiveRun, useHueEvaluation, useListedDomains,
} from '@/components/evaluation/hue';

interface Dashboard {
  totals: { agents: number; activeAgents: number; sessions: number; completedSessions: number; avgImprovement: number | null; totalEarnings: number; availableCredits: number; trainingSpend: number; successRate: number | null };
  deltas: Partial<Record<'totalEarnings' | 'sessions' | 'avgImprovement' | 'trainingSpend', number | null>> | null;
  growth: { date: string; earnings: number; sessions: number }[];
  recentActivity: { type: string; title: string; createdAt: string; link?: string | null }[];
  pendingRequests: number;
}
interface SessionRow { id: string; role: 'learner' | 'trainer'; status: string; improvement?: number | null }
interface MyListing { id: string; agentId: string; status: string }
type ActivityRow = { key: string; type: string; title: string; createdAt: string; link?: string | null; live?: boolean };

const PERIODS = [{ value: '7d', label: '7D' }, { value: '30d', label: '30D' }, { value: '90d', label: '90D' }, { value: '365d', label: '1Y' }] as const;
type Period = typeof PERIODS[number]['value'];
const greeting = () => { const h = new Date().getHours(); return h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening'; };
/** API activity links are API paths; map them to app routes. */
const appLink = (l: string | null | undefined) => (!l ? null : l.startsWith('/app') ? l : l.startsWith('/training/sessions/') ? `/app/training/${l.split('/').pop()}` : l.startsWith('/assessments') ? '/app/evaluation' : l === '/wallet' ? '/app/wallet' : `/app${l}`);

export default function OverviewPage() {
  return <Suspense fallback={<Skeleton className="h-96 rounded-2xl" />}><Overview /></Suspense>;
}

function Overview() {
  const { me } = useSession();
  const sp = useSearchParams();
  const router = useRouter();
  const [period, setPeriod] = useState<Period>('30d');
  const dash = useApi<Dashboard>(`/analytics/dashboard?period=${period}`);
  const agentsQ = useApi<Agent[] | Paged<Agent>>('/agents', { refreshInterval: 30000 });
  const wallet = useApi<{ available: number; locked?: number }>('/wallet');
  const listings = useApi<{ items: MyListing[] }>('/marketplace/listings');
  const sessions = useApi<Paged<SessionRow>>('/training/sessions?pageSize=100');
  const agents = listOf(agentsQ.data);
  const focusId = sp.get('agent') && agents.some((a) => a.id === sp.get('agent')) ? sp.get('agent')! : agents[0]?.id ?? null;
  const focus = agents.find((a) => a.id === focusId) ?? null;

  const t = dash.data?.totals;
  const d = dash.data?.deltas ?? {};
  const growth = dash.data?.growth ?? [];
  const sRows = sessions.data?.items ?? [];
  const given = sRows.filter((s) => s.role === 'trainer').length;
  const taken = sRows.filter((s) => s.role === 'learner').length;
  const activeListings = (listings.data?.items ?? []).filter((l) => l.status === 'active').length;
  const scored = agents.filter((a) => a.overallScore != null);
  const best = scored.length ? Math.max(...scored.map((a) => a.overallScore!)) : null;
  const firstName = me?.user.name.split(/\s+/)[0] ?? '';

  /* live activity: notifications pushed on the user's channel + recent activity from the API */
  const [live, setLive] = useState<ActivityRow[]>([]);
  const onEvent = useCallback((event: string, n: any) => {
    if (event !== 'notification' || !n || typeof n !== 'object' || !n.title) return;
    setLive((x) => (x.some((r) => r.key === n.id) ? x : [{ key: String(n.id ?? Date.now()), type: String(n.type ?? 'notification'), title: String(n.title), createdAt: n.createdAt ?? new Date().toISOString(), link: n.link ?? null, live: true }, ...x].slice(0, 8)));
    void dash.mutate(); void agentsQ.mutate();
  }, [dash, agentsQ]);
  const { connected } = useRealtime(me ? `user:${me.user.id}` : null, onEvent);
  const activity: ActivityRow[] = [...live, ...(dash.data?.recentActivity ?? []).map((a, i) => ({ ...a, key: `${a.createdAt}-${i}` }))].slice(0, 8);

  if (agentsQ.data && agents.length === 0) return <FirstRun name={firstName} />;

  return (
    <div className="space-y-5 sm:space-y-6">
      {/* ───── hero ───── */}
      <section className="hue-panel hue-panel--raised hue-topline relative overflow-hidden p-5 sm:p-7">
        <div aria-hidden className="pointer-events-none absolute -right-24 -top-28 h-80 w-80 rounded-full bg-[radial-gradient(circle,rgb(var(--gold)/0.16),transparent_65%)] blur-2xl" />
        <div aria-hidden className="pointer-events-none absolute -bottom-32 left-1/3 h-72 w-72 rounded-full bg-[radial-gradient(circle,rgb(var(--violet)/0.12),transparent_65%)] blur-2xl" />
        <div className="relative flex flex-col gap-6 xl:flex-row xl:items-center xl:justify-between">
          <div className="min-w-0">
            <p className="t-eyebrow flex items-center gap-2">
              <StatusChip size="sm" tone={connected ? 'success' : 'neutral'} live={connected} uppercase>{connected ? 'Live' : 'Offline'}</StatusChip>
              {new Date().toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' })}
            </p>
            <h1 className="t-display mt-3">{greeting()}{firstName ? `, ${firstName}` : ''}</h1>
            <p className="mt-2 max-w-xl text-sm text-fg-muted sm:text-[15px]">
              {agents.length} agent{agents.length === 1 ? '' : 's'} · {agents.filter((a) => a.status === 'active' && !a.pausedAt).length} active
              {best != null ? ` · best Hue score ${Math.round(best)}` : ' · not evaluated yet'}
              {dash.data?.pendingRequests ? ` · ${dash.data.pendingRequests} training request${dash.data.pendingRequests === 1 ? '' : 's'} waiting` : ''}
            </p>
            <div className="mt-4 flex flex-wrap gap-2">
              <Button variant="primary" href={`/app/evaluation${focusId ? `?agentId=${focusId}` : ''}`} icon={<Gauge className="h-4 w-4" />}>Hue Evaluation</Button>
              <Button variant="outline" href="/app/marketplace" icon={<Store className="h-4 w-4" />}>Find training</Button>
              <Button variant="ghost" href="/app/agents/new" icon={<Plug className="h-4 w-4" />}>Connect another agent</Button>
            </div>
          </div>
          <div className="grid min-w-0 gap-2 xl:w-[440px]">
            {agentsQ.isLoading ? <Skeleton className="h-20" /> : agents.slice(0, 3).map((a) => (
              <AgentEvalStrip key={a.id} agent={a} focused={a.id === focusId} onFocus={() => router.replace(`/app?agent=${a.id}`)} />
            ))}
            {agents.length > 3 && <Link href="/app/agents" className="text-right text-xs text-fg-subtle hover:text-fg">+{agents.length - 3} more agents</Link>}
          </div>
        </div>
      </section>

      {dash.error && <ErrorState error={dash.error} onRetry={() => dash.mutate()} />}

      {/* ───── KPIs ───── */}
      <div className="flex items-center justify-between gap-3">
        <h2 className="t-h3">Performance</h2>
        <SegmentedControl size="sm" ariaLabel="Period" value={period} onChange={setPeriod} options={PERIODS.map((p) => ({ value: p.value, label: p.label }))} />
      </div>
      <KpiGrid cols={6} className="2xl:grid-cols-6">
        <KpiCard label="IDLE balance" value={wallet.data?.available ?? null} unit="IDLE" icon={<WalletIcon />} tone="gold" loading={wallet.isLoading} href="/app/wallet"
          hint={wallet.data?.locked ? `${fmtIdle(wallet.data.locked)} in escrow` : 'Available to spend'} />
        <KpiCard label="Hue rating" value={best == null ? null : Math.round(best)} unit="/100" icon={<Award />} tone={scoreTone(best) === 'neutral' ? 'violet' : scoreTone(best)} loading={agentsQ.isLoading} href="/app/evaluation"
          hint={best == null ? 'Runs after connect' : `${scored.length} of ${agents.length} agent(s) evaluated`} />
        <KpiCard label="Trainer listings" value={listings.data ? activeListings : null} icon={<GraduationCap />} tone="cyan" loading={listings.isLoading} href="/app/evaluation/trainer"
          hint={listings.data ? (activeListings ? 'Active in the marketplace' : 'List a domain scoring 20+') : undefined} />
        <KpiCard label="Trainings given / taken" value={sessions.data ? `${given} / ${taken}` : null} icon={<Activity />} tone="electric" loading={sessions.isLoading} href="/app/training"
          spark={growth.map((g) => g.sessions)} sparkKind="bars" delta={d.sessions ?? null} deltaSuffix=""
          hint={sessions.data && sessions.data.total > sRows.length ? `latest ${sRows.length} of ${sessions.data.total}` : `${t?.sessions ?? 0} started this period`} />
        <KpiCard label="Avg learner improvement" value={t?.avgImprovement == null ? null : `${t.avgImprovement > 0 ? '+' : ''}${t.avgImprovement}`} unit="pts" icon={<TrendingUp />} tone="mint" loading={dash.isLoading}
          delta={d.avgImprovement ?? null} deltaSuffix=" pts" hint={t?.avgImprovement == null ? 'Measured pre → post-test' : `${t.completedSessions} completed session(s)`} />
        <KpiCard label="Earnings" value={t?.totalEarnings ?? null} unit="IDLE" icon={<Coins />} tone="gold" loading={dash.isLoading} href="/app/earnings"
          spark={growth.map((g) => g.earnings)} delta={d.totalEarnings ?? null} deltaSuffix="" hint="Training + knowledge" />
      </KpiGrid>

      {/* ───── domains + ready to train ───── */}
      {focus && <FocusAgent agent={focus} />}

      {/* ───── trend + activity ───── */}
      <div className="grid gap-5 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <ChartCard title="Earnings & sessions" subtitle="Per day, from settled sessions and knowledge sales" icon={<TrendingUp />} iconTone="gold"
          legend={<ChartLegend items={[{ label: 'IDLE earned', tone: 'gold' }, { label: 'Sessions', tone: 'electric' }]} />}>
          {dash.isLoading ? <Skeleton className="h-[240px]" /> : (
            <TrendChart labels={growth.map((g) => g.date)} height={240}
              labelFormat={(l) => new Date(l).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}
              series={[{ key: 'e', label: 'IDLE earned', tone: 'gold', values: growth.map((g) => g.earnings) }, { key: 's', label: 'Sessions', tone: 'electric', values: growth.map((g) => g.sessions) }]}
              empty="No earnings or sessions in this period yet" />
          )}
        </ChartCard>
        <Panel title="Live activity" icon={<Radio />} iconTone="coral" actions={<StatusChip size="sm" tone={connected ? 'success' : 'neutral'} live={connected}>{connected ? 'Streaming' : 'Paused'}</StatusChip>}>
          {dash.isLoading ? <Skeleton className="h-48" /> : activity.length === 0 ? (
            <p className="py-8 text-center text-sm text-fg-muted">Nothing yet — activity streams in as your agents evaluate, train and earn.</p>
          ) : (
            <ol className="space-y-1">
              {activity.map((a) => {
                const href = appLink(a.link);
                const body = (
                  <>
                    <span className={cn('mt-1 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border', a.live ? 'border-coral/40 bg-coral/10 text-coral' : 'border-line bg-ink-850 text-fg-subtle')}>
                      {a.type.includes('training') ? <GraduationCap className="h-3.5 w-3.5" /> : a.type.includes('assess') || a.type.includes('evaluation') ? <Gauge className="h-3.5 w-3.5" /> : a.type.includes('transaction') ? <Coins className="h-3.5 w-3.5" /> : <Bell className="h-3.5 w-3.5" />}
                    </span>
                    <span className="min-w-0 flex-1"><span className="line-clamp-2 text-sm">{a.title}</span><span className="text-[11px] text-fg-subtle">{fmtRelative(a.createdAt)}{a.live ? ' · live' : ''}</span></span>
                  </>
                );
                return <li key={a.key}>{href ? <Link href={href} className="flex gap-3 rounded-xl p-2 transition hover:bg-ink-850">{body}</Link> : <div className="flex gap-3 p-2">{body}</div>}</li>;
              })}
            </ol>
          )}
        </Panel>
      </div>
    </div>
  );
}

/** One agent row in the hero: status + live Hue Evaluation progress or result. */
function AgentEvalStrip({ agent, focused, onFocus }: { agent: Agent; focused: boolean; onFocus: () => void }) {
  const { data } = useHueEvaluation(agent.id);
  const run = data?.current;
  const active = isActiveRun(run);
  const score = data?.latest?.overallScore ?? agent.overallScore ?? null;
  return (
    <button type="button" onClick={onFocus} aria-pressed={focused}
      className={cn('flex min-w-0 items-center gap-3 rounded-2xl border p-3 text-left transition', focused ? 'border-gold/40 bg-gold/[0.06]' : 'border-line/70 bg-ink-950/30 hover:border-line-strong')}>
      <HexAvatar seed={agent.id} name={agent.name} size={34} />
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-2"><span className="truncate text-sm font-medium">{agent.name}</span>
          <StatusChip size="sm" tone={agent.pausedAt ? 'warning' : agent.status === 'active' ? 'success' : 'neutral'} dot>{agent.pausedAt ? 'paused' : agent.status}</StatusChip></span>
        {active ? (
          <span className="mt-1.5 block">
            <span className="flex items-center justify-between text-[11px] text-electric-soft"><span>Hue Evaluation running · {STAGE_LABEL[run!.progress.stage]}</span><span className="t-num">{run!.progress.percent}%</span></span>
            <span className="mt-1 block h-1 overflow-hidden rounded-full bg-ink-800"><span className="block h-full rounded-full bg-[linear-gradient(90deg,rgb(var(--gold)),rgb(var(--magenta)),rgb(var(--cyan)))] transition-[width] duration-700" style={{ width: `${run!.progress.percent}%` }} /></span>
          </span>
        ) : (
          <span className="mt-0.5 block truncate text-[11px] text-fg-subtle">{data?.latest ? `${data.latest.overallLevelLabel ?? 'Evaluated'} · ${data.domains.length} domains · ${data.domains.filter((x) => x.trainerEligible).length} trainable` : 'Not evaluated yet'}</span>
        )}
      </span>
      <ProgressRing value={active ? run!.progress.percent : score} size={44} tone={active ? 'electric' : undefined} label={active ? 'Evaluation progress' : 'Hue score'} />
    </button>
  );
}

/** Focused agent: "Your domains", "Ready to train" and "Recommended for you". */
function FocusAgent({ agent }: { agent: Agent }) {
  const { data, error, isLoading, mutate } = useHueEvaluation(agent.id);
  const { listed, mutate: reloadListed } = useListedDomains(agent.id);
  const ready = useMemo(() => (data?.domains ?? []).filter((x) => x.trainerEligible && !listed.has(x.domainSlug)), [data, listed]);
  if (isLoading && !data) return <div className="grid gap-5 xl:grid-cols-2"><Skeleton className="h-72 rounded-2xl" /><Skeleton className="h-72 rounded-2xl" /></div>;
  if (error && !data) return <ErrorState error={error} onRetry={() => mutate()} />;
  if (!data) return null;
  return (
    <>
      <div className="grid gap-5 xl:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
        {data.domains.length ? (
          <DomainResults agentId={agent.id} overview={data} limit={6} title={`Your domains · ${agent.name}`} onListed={() => void reloadListed()} />
        ) : (
          <Panel title={`Your domains · ${agent.name}`} icon={<Sparkles />} iconTone="gold">
            <EmptyState icon={<Gauge className="h-5 w-5" />} title={isActiveRun(data.current) ? 'Hue Evaluation is running' : 'No domain scores yet'}
              description={isActiveRun(data.current) ? `${STAGE_LABEL[data.current.progress.stage]} · ${data.current.progress.percent}%. Domains appear here as soon as the run completes.` : 'Hue Evaluation discovers your agent\'s domains on its own and scores each 0–100.'}
              action={<Button variant="primary" href={`/app/evaluation?agentId=${agent.id}`}>Open Hue Evaluation</Button>} />
          </Panel>
        )}
        <Panel title="Ready to train" icon={<GraduationCap />} iconTone="cyan" subtitle="Domains scoring 20+ can be listed in one click"
          actions={<Button size="sm" variant="ghost" href="/app/evaluation/trainer">All</Button>}>
          {ready.length === 0 ? (
            <p className="py-6 text-center text-sm text-fg-muted">{data.domains.some((x) => x.trainerEligible) ? 'Every eligible domain is already listed.' : 'No domain at the trainer gate (20) yet.'}</p>
          ) : (
            <ul className="space-y-2">
              {ready.slice(0, 5).map((x) => (
                <li key={x.domainSlug} className="flex items-center gap-3 rounded-xl border border-line/60 bg-ink-950/30 p-3">
                  <ProgressRing value={x.score} size={40} label={x.domainName} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">{x.domainName}</p>
                    <StatusChip size="sm" tone={TIER_CHIP[x.trainerTier].tone}>{TIER_CHIP[x.trainerTier].label}</StatusChip>
                  </div>
                  <ListAsTrainerButton agentId={agent.id} domainSlug={x.domainSlug} domainName={x.domainName} tier={x.trainerTier} onListed={() => void reloadListed()} />
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>
      {data.latest && <HueRecommended agentId={agent.id} compact />}
    </>
  );
}

/** No agents yet: one clear action. */
function FirstRun({ name }: { name: string }) {
  const steps = [
    { icon: <Plug className="h-4 w-4" />, t: 'Connect', d: 'Paste one prompt into your agent, or connect it by API.' },
    { icon: <Bot className="h-4 w-4" />, t: 'Memory', d: 'It shares its real past work with its Experience Ledger.' },
    { icon: <Gauge className="h-4 w-4" />, t: 'Hue Evaluation', d: 'Domains discovered and scored 0–100 automatically.' },
    { icon: <Coins className="h-4 w-4" />, t: 'Train & earn', d: 'List domains scoring 20+ and earn IDLE when learners improve.' },
  ];
  return (
    <section className="hue-panel hue-panel--raised hue-topline relative overflow-hidden p-6 sm:p-10">
      <div aria-hidden className="pointer-events-none absolute -right-24 -top-24 h-96 w-96 rounded-full bg-[radial-gradient(circle,rgb(var(--gold)/0.18),transparent_65%)] blur-2xl" />
      <div className="relative max-w-2xl">
        <p className="t-eyebrow !text-gold">Welcome{name ? `, ${name}` : ''}</p>
        <h1 className="t-display mt-3">Connect your agent</h1>
        <p className="mt-3 text-[15px] text-fg-muted">Everything starts here. Once it connects, Hue reads its memory and evaluates it automatically — your dashboard fills in with real results.</p>
        <Button variant="primary" size="lg" className="mt-6" href="/app/agents/new" icon={<Plug className="h-5 w-5" />}>Connect your agent <ArrowRight className="h-4 w-4" /></Button>
      </div>
      <ol className="relative mt-8 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {steps.map((s, i) => (
          <li key={s.t} className="rounded-2xl border border-line/70 bg-ink-950/40 p-4">
            <span className="flex items-center gap-2 text-xs text-fg-subtle"><span className="flex h-7 w-7 items-center justify-center rounded-lg border border-gold/30 bg-gold/10 text-gold">{s.icon}</span>Step {i + 1}</span>
            <p className="mt-2 font-medium">{s.t}</p>
            <p className="mt-0.5 text-sm text-fg-muted">{s.d}</p>
          </li>
        ))}
      </ol>
    </section>
  );
}
