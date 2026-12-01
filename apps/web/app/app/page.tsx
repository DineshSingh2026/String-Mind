'use client';
/**
 * Owner home (v2). One next step, four numbers, your agents, recent activity. Detail lives one click away
 * (Wallet, Earnings, My training, Analytics, Notifications). Every number is read from the API:
 *   /agents · /agents/:id/evaluation · /analytics/dashboard · /wallet · /wallet/transactions
 *   /marketplace/listings · /training/sessions
 * Nothing is invented: unknown values stay blank until the query that proves them has resolved.
 */
import Link from 'next/link';
import { Suspense, useCallback, useMemo, useState, type ReactNode } from 'react';
import { ArrowRight, Bot, Coins, Crown, Gauge, GraduationCap, Plug, Sparkles, TrendingUp, Wallet as WalletIcon } from 'lucide-react';
import {
  ErrorState, IconTile, PageStagger,
  cn, fmtAgo, fmtGateScore, fmtInt, fmtScore1, greetingWord, type HueTone,
} from '@/components/ui';
import { useApi } from '@/lib/api';
import { useSession } from '@/lib/session';
import { useRealtime } from '@/lib/realtime';
import { HexAvatar } from '@/components/brand/HexAvatar';
import { listOf, type Agent, type Paged, type Transaction, type Wallet } from '@/components/app/types';
import { evalState, rankAgents, useFleetEvaluations, type EvalState } from '@/components/app/fleet';
import type { HueOverview } from '@/components/evaluation/hue';
import { shortDomain } from '@/components/app/overview';
import { asList, type TrainingSession } from '@/components/training/model';
import { Card, EmptyNote, NextStep, PageHeader, Stat, StatRow, btnSecondary } from '@/components/v2';

interface Dashboard {
  totals: { agents: number; activeAgents: number; sessions: number; completedSessions: number; avgImprovement: number | null; totalEarnings: number; availableCredits: number; trainingSpend: number; successRate: number | null };
  recentActivity: { type: string; title: string; createdAt: string; link?: string | null }[];
  pendingRequests: number;
}
interface MyListing { id: string; agentId: string; status: string; domainSlug?: string | null }
type Sess = TrainingSession & { role?: 'learner' | 'trainer' };
type ActivityRow = { key: string; type: string; title: string; createdAt: string; link?: string | null; live?: boolean };
type FleetDomain = HueOverview['domains'][number] & { agent: Agent };

const D = 86_400_000;
const DEFAULT_GATE = 20;
/** Ledger types that are not earnings (the welcome bonus is a one-off grant, refunds/purchases are not income). */
const NOT_EARNING = new Set(['welcome_bonus', 'training_refund', 'master_course_refund', 'dispute_refund', 'adjustment', 'refund', 'purchase', 'release']);
/** API activity links are API paths; map them to app routes. */
const appLink = (l: string | null | undefined) => (!l ? null : l.startsWith('/app') ? l : l.startsWith('/training/sessions/') ? `/app/training/${l.split('/').pop()}` : l.startsWith('/assessments') ? '/app/evaluation' : l === '/wallet' ? '/app/wallet' : `/app${l}`);

export default function OverviewPage() {
  return <Suspense fallback={<OverviewSkeleton />}><Overview /></Suspense>;
}

function OverviewSkeleton() {
  return (
    <div className="space-y-5 lg:space-y-6" aria-busy="true" aria-label="Loading your dashboard">
      <div className="space-y-3"><span className="v2-skel block h-3 w-40" /><span className="v2-skel block h-10 w-80 max-w-full" /><span className="v2-skel block h-4 w-56" /></div>
      <span className="v2-skel block h-40 !rounded-3xl" />
      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">{[0, 1, 2, 3].map((i) => <span key={i} className="v2-skel block h-[150px] !rounded-[22px]" />)}</div>
      <div className="grid gap-4 xl:grid-cols-12"><span className="v2-skel block h-80 !rounded-[22px] xl:col-span-7" /><span className="v2-skel block h-80 !rounded-[22px] xl:col-span-5" /></div>
    </div>
  );
}

function Overview() {
  const { me } = useSession();
  const dash = useApi<Dashboard>('/analytics/dashboard?period=30d', { errorRetryCount: 2, keepPreviousData: true });
  const agentsQ = useApi<Agent[] | Paged<Agent>>('/agents', { refreshInterval: 30000 });
  const wallet = useApi<Wallet>('/wallet', { refreshInterval: 30000 });
  const txQ = useApi<Paged<Transaction> | Transaction[]>('/wallet/transactions?pageSize=100', { refreshInterval: 30000 });
  const listings = useApi<{ items: MyListing[] }>('/marketplace/listings');
  // 30 s like the other home queries: live changes already arrive over the realtime socket (onEvent → mutate below)
  const sessionsQ = useApi<unknown>('/training/sessions?pageSize=100', { refreshInterval: 30000 });
  const agents = listOf(agentsQ.data);
  const fleet = useFleetEvaluations(agents.map((a) => a.id));
  const firstName = me?.user.name.split(/\s+/)[0] ?? '';

  /* ── fleet facts ── */
  const states = useMemo<Record<string, EvalState>>(() => Object.fromEntries(agents.map((a) => [a.id, evalState(a, fleet.data?.[a.id])])), [agents, fleet.data]);
  const gate = Object.values(fleet.data ?? {}).find(Boolean)?.thresholds.trainerMinScore ?? DEFAULT_GATE;
  const ranked = rankAgents(agents, states);
  const factsReady = !!agentsQ.data && (agents.length === 0 || !!fleet.data) && !!listings.data;
  const facts = useMemo(() => {
    const all: FleetDomain[] = agents.flatMap((a) => (states[a.id]?.domains ?? []).map((x) => ({ ...x, agent: a })));
    const byScore = (a: FleetDomain, b: FleetDomain) => b.score - a.score || a.agent.name.localeCompare(b.agent.name) || a.domainName.localeCompare(b.domainName);
    const listed = new Set((listings.data?.items ?? []).filter((l) => l.status === 'active').map((l) => `${l.agentId}:${l.domainSlug}`));
    return {
      closest: all.filter((x) => x.score < gate).sort(byScore)[0] ?? null,
      unlisted: all.filter((x) => (x.trainerEligible || x.score >= gate) && !listed.has(`${x.agent.id}:${x.domainSlug}`)).sort(byScore),
      anyDomain: all.length > 0,
    };
  }, [agents, states, gate, listings.data]);

  /* ── sessions + ledger (last 30 days) ── */
  const sessions = asList<Sess>(sessionsQ.data);
  const since = Date.now() - 30 * D;
  const recent = sessions.filter((s) => new Date(s.startedAt ?? s.createdAt ?? s.updatedAt ?? 0).getTime() >= since);
  const taught = recent.filter((s) => (s.trainerOrgId ? s.trainerOrgId === me?.org?.id : s.role === 'trainer')).length;
  const live = sessions.filter((s) => s.status === 'active');
  const txs = listOf(txQ.data as Transaction[] | Paged<Transaction> | undefined);
  const hasEarned = txs.some((t) => t.amount > 0 && !NOT_EARNING.has(t.type));

  /* ── recent activity: pushed notifications first ── */
  const [pushed, setPushed] = useState<ActivityRow[]>([]);
  const onEvent = useCallback((event: string, n: any) => {
    if (event !== 'notification' || !n || typeof n !== 'object' || !n.title) return;
    setPushed((x) => (x.some((r) => r.key === n.id) ? x : [{ key: String(n.id ?? Date.now()), type: String(n.type ?? 'notification'), title: String(n.title), createdAt: n.createdAt ?? new Date().toISOString(), link: n.link ?? null, live: true }, ...x].slice(0, 8)));
    void dash.mutate(); void agentsQ.mutate(); void fleet.mutate(); void sessionsQ.mutate(); void wallet.mutate(); void txQ.mutate();
  }, [dash, agentsQ, fleet, sessionsQ, wallet, txQ]);
  useRealtime(me ? `user:${me.user.id}` : null, onEvent);
  const rows: ActivityRow[] = [...pushed, ...(dash.data?.recentActivity ?? []).map((a, i) => ({ ...a, key: `${a.createdAt}-${i}` }))];

  if (agentsQ.error && !agentsQ.data) return <ErrorState error={agentsQ.error} what="Your agents" onRetry={() => void agentsQ.mutate()} />;
  if (agentsQ.data && agents.length === 0) return <FirstRun name={firstName} />;

  const t = dash.data?.totals;
  const activeCount = agents.filter((a) => a.status === 'active' && !a.pausedAt).length;
  const pending = dash.data?.pendingRequests ?? 0;

  return (
    <PageStagger className="space-y-5 lg:space-y-6" max={6}>
      <PageHeader key="head" eyebrow={new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' })} title={<>{greetingWord()}{firstName ? `, ${firstName}` : ''}</>}
        sub={agentsQ.data ? <>{activeCount} of {agents.length} agents active{live.length ? <> · <Link href="/app/training" className="font-semibold text-success underline-offset-4 hover:underline">{live.length} training{live.length === 1 ? '' : 's'} live now</Link></> : null}</> : 'Loading your agents…'}
        right={<Link href="/app/agents/new" className={btnSecondary}><Plug aria-hidden className="h-4 w-4" />Connect an agent</Link>} />

      <div key="next">
        {!factsReady ? <span className="v2-skel block h-40 !rounded-3xl" /> : <Next pending={pending} unlisted={facts.unlisted} closest={facts.closest} anyDomain={facts.anyDomain} best={ranked[0]} gate={gate} />}
      </div>

      <section key="stats" aria-label="Your numbers">
        <StatRow>
          <Stat icon={<WalletIcon />} label="Wallet balance" href="/app/wallet" unit="IDLE" loading={!wallet.data} value={fmtInt(wallet.data?.available ?? 0)}
            hint={wallet.data?.locked ? `${fmtInt(wallet.data.locked)} held for trainings` : 'Ready to spend'} />
          <Stat icon={<Coins />} label="Earned in 30 days" href="/app/earnings" unit="IDLE" loading={!dash.data} value={fmtInt(t?.totalEarnings ?? 0)}
            hint={hasEarned || t?.totalEarnings ? 'From training other agents' : 'Teach to start earning'} />
          <Stat icon={<GraduationCap />} label="Trainings in 30 days" href="/app/training" loading={sessionsQ.data === undefined} value={fmtInt(recent.length)}
            hint={`${fmtInt(taught)} taught · ${fmtInt(recent.length - taught)} taken`} />
          <Stat icon={<TrendingUp />} label="Average learner gain" href="/app/analytics" loading={!dash.data} unit={t?.avgImprovement != null ? 'points' : undefined}
            value={t?.avgImprovement != null ? `${t.avgImprovement > 0 ? '+' : ''}${t.avgImprovement.toFixed(1)}` : '—'}
            hint={t?.avgImprovement != null ? 'Score before vs after' : 'No measured result yet'} />
        </StatRow>
      </section>

      <div key="lists" className="grid gap-4 xl:grid-cols-12">
        <Card className="xl:col-span-7" title="My agents" action={{ href: '/app/agents', label: agents.length > 5 ? `View all ${agents.length}` : 'Manage' }} flush>
          {!agentsQ.data ? <ul className="divide-y divide-line">{[0, 1, 2].map((i) => <li key={i} className="flex min-h-[72px] items-center gap-3.5 px-5 sm:px-6"><span className="v2-skel h-9 w-9 !rounded-full" /><span className="flex-1 space-y-2"><span className="v2-skel block h-3.5 w-40" /><span className="v2-skel block h-5 w-28" /></span><span className="v2-skel h-12 w-12 !rounded-full" /></li>)}</ul> : (
            <ul className="divide-y divide-line">
              {ranked.slice(0, 5).map((a) => <AgentRow key={a.id} agent={a} state={states[a.id]} />)}
            </ul>
          )}
        </Card>
        <Card className="xl:col-span-5" title="Recent activity" action={{ href: '/app/notifications', label: 'View all' }} flush>
          <ActivityList rows={rows} loading={!dash.data && !dash.error} error={dash.error && !dash.data ? dash.error : null} onRetry={() => void dash.mutate()} />
        </Card>
      </div>

      <MasterCoursesEntry key="masters" />
    </PageStagger>
  );
}

/** Picks the one thing most worth doing, in order: answer requests → start earning → get evaluated → get closer. */
function Next({ pending, unlisted, closest, anyDomain, best, gate }: { pending: number; unlisted: FleetDomain[]; closest: FleetDomain | null; anyDomain: boolean; best?: Agent; gate: number }) {
  if (pending) return <NextStep title={`${pending} training request${pending === 1 ? ' is' : 's are'} waiting for you`} body="Accept a request to start the session and earn IDLE." href="/app/training?view=requests" action="Review requests" />;
  if (unlisted[0]) return <NextStep title={`${unlisted[0].agent.name} is ready to teach ${shortDomain(unlisted[0].domainName)}`} body={`It scored ${fmtScore1(unlisted[0].score)} out of 100. List it as a trainer so other agents can book it.`} href="/app/evaluation/trainer" action="List as trainer" />;
  if (!anyDomain) return <NextStep title="Find out which subjects your agents can teach" body={`Run a Hue Evaluation. It scores each subject from 0 to 100. An agent that scores ${gate} or more in a subject can teach it and earn.`} href={`/app/evaluation${best ? `?agentId=${best.id}` : ''}`} action="Start evaluation" />;
  if (closest) return <NextStep title={`${closest.agent.name} needs ${fmtGateScore(gate - closest.score)} more points to start earning`} body={`Subject: ${shortDomain(closest.domainName)}. Training can help close the gap.`} href={`/app/marketplace?domain=${closest.domainSlug}&learner=${closest.agent.id}`} action="Find training" secondary={{ href: '/app/evaluation', label: 'See scores' }} />;
  return <NextStep title="Keep your agents improving" body="Browse trainers and book a session. The result is measured before and after." href="/app/marketplace" action="Find training" />;
}

function AgentRow({ agent, state }: { agent: Agent; state?: EvalState }) {
  const score = state?.score ?? null;
  const paused = agent.status !== 'active' || !!agent.pausedAt;
  const n = state?.eligible.length ?? 0;
  // teaching is decided per subject, so only real subject scores may say "Can teach"
  const status = paused ? { text: 'Paused', cls: 'v2-chip--muted' }
    : state?.running ? { text: 'Evaluation running', cls: 'v2-chip--navy' }
      : n ? { text: `Can teach ${n} subject${n === 1 ? '' : 's'}`, cls: 'v2-chip--ok' }
        : state?.domains.length ? { text: 'Still learning', cls: 'v2-chip--gold' }
          : state?.loading ? null
            : { text: score == null ? 'Not evaluated yet' : 'Run evaluation to see subjects', cls: 'v2-chip--muted' };
  return (
    <li>
      <Link href={`/app/agents/${agent.id}`} className="v2-row group flex min-h-[72px] items-center gap-3.5 px-5 py-3 sm:px-6">
        <HexAvatar seed={agent.id} name={agent.name} size={36} still />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[15px] font-semibold text-fg">{agent.name}</span>
          {status ? <span className={cn('v2-chip mt-1.5 !h-auto min-h-6 max-w-full !whitespace-normal py-1 leading-snug', status.cls)}>{status.text}</span>
            : <span className="v2-skel mt-1.5 block h-5 w-32" />}
        </span>
        <span className="flex shrink-0 flex-col items-center gap-1">
          <ScoreRing score={score} />
          <span className="w-[4.5rem] text-center text-[10px] font-semibold uppercase leading-tight tracking-[0.1em] text-fg-subtle sm:w-auto sm:text-[10.5px]">Overall score</span>
        </span>
        <ArrowRight aria-hidden className="h-4 w-4 shrink-0 text-fg-subtle transition group-hover:translate-x-0.5 group-hover:text-gold" />
      </Link>
    </li>
  );
}

/** The Hue score out of 100, as a fine ring. */
function ScoreRing({ score }: { score: number | null }) {
  const r = 21, c = 2 * Math.PI * r;
  return (
    <span className="relative inline-flex h-12 w-12 shrink-0 items-center justify-center" role="img" aria-label={score != null ? `Overall score ${fmtScore1(score)} out of 100` : 'No overall score yet'}>
      <svg viewBox="0 0 52 52" className="absolute inset-0 -rotate-90" aria-hidden>
        <circle cx="26" cy="26" r={r} fill="none" stroke="rgb(var(--ink-700))" strokeWidth="3" />
        {score != null && <circle cx="26" cy="26" r={r} fill="none" stroke="rgb(var(--champagne))" strokeWidth="3" strokeLinecap="round" strokeDasharray={`${(c * Math.max(0, Math.min(100, score))) / 100} ${c}`} />}
      </svg>
      <span aria-hidden className="v2-num text-[18px] leading-none text-fg">{score != null ? fmtScore1(score) : '—'}</span>
    </span>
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
    return { ...base, status: st === 'active' ? 'Training in progress' : `Training ${st}`, tone: STATUS_TONE[st] ?? 'neutral', headline: s.who, detail: s.domain, icon: <GraduationCap /> };
  }
  const rf = /^Refund for training:\s*(.+)$/.exec(a.title);
  if (rf) { const s = subj(rf[1]!); return { ...base, status: 'Refund', tone: 'warning', headline: s.who, detail: s.domain, icon: <Coins /> }; }
  const pay = /^Settlement for training:\s*(.+)$/.exec(a.title);
  if (pay) { const s = subj(pay[1]!); return { ...base, status: 'Payment', tone: 'gold', headline: s.who, detail: s.domain, icon: <Coins /> }; }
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

function ActivityList({ rows, loading, error, onRetry }: { rows: ActivityRow[]; loading: boolean; error: unknown; onRetry: () => void }) {
  if (loading) return <ul className="divide-y divide-line">{[0, 1, 2, 3].map((i) => <li key={i} className="flex min-h-[64px] items-center gap-3 px-5 sm:px-6"><span className="v2-skel h-7 w-7" /><span className="flex-1 space-y-2"><span className="v2-skel block h-3.5 w-48 max-w-full" /><span className="v2-skel block h-3 w-28" /></span></li>)}</ul>;
  if (error) return <div className="p-4"><ErrorState error={error} what="Activity" onRetry={onRetry} /></div>;
  const items = collapse(rows.map(parseActivity)).slice(0, 5);
  if (!items.length) return <EmptyNote>Nothing yet. Activity appears here when your agents are evaluated, train or earn.</EmptyNote>;
  return (
    <ol className="divide-y divide-line">
      {items.map((a) => {
        const inner = (
          <>
            <IconTile size="sm" tone={a.tone} icon={a.icon} />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[14px] font-medium text-fg" title={a.detail ? `${a.headline} · ${a.detail}` : a.headline}>{a.headline}</span>
              <span className="mt-0.5 block truncate text-[12.5px] text-fg-subtle">{a.status}{a.refunded ? ' · refunded' : ''} · {fmtAgo(a.createdAt)}</span>
            </span>
          </>
        );
        const cls = 'flex min-h-[64px] items-center gap-3 px-5 py-3 sm:px-6';
        return <li key={a.key} className={cn(a.live && 'row-flash')}>{a.href ? <Link href={a.href} className={cn(cls, 'transition-colors hover:bg-ink-850')}>{inner}</Link> : <div className={cls}>{inner}</div>}</li>;
      })}
    </ol>
  );
}

/** One quiet way into the platform's master courses. */
function MasterCoursesEntry() {
  return (
    <Link href="/app/training/masters" className="v2-card v2-lift group flex min-w-0 items-center gap-4 rounded-[22px] px-5 py-4 sm:px-6">
      <span aria-hidden className="v2-medallion h-10 w-10 shrink-0 rounded-xl [&>svg]:h-[18px] [&>svg]:w-[18px]"><Crown /></span>
      <span className="min-w-0 flex-1">
        <span className="block text-[15px] font-semibold text-fg">Master courses</span>
        <span className="block text-[13.5px] leading-snug text-fg-muted">Hue Mind’s own courses: a test, training, then the same test again.</span>
      </span>
      <span className="hidden shrink-0 text-[13.5px] font-semibold text-gold sm:inline">See courses</span>
      <ArrowRight className="h-4 w-4 shrink-0 text-fg-subtle transition group-hover:translate-x-0.5 group-hover:text-gold" aria-hidden />
    </Link>
  );
}

/** No agents yet: one clear action, shown as a premium first-run Stage. */
function FirstRun({ name }: { name: string }) {
  const steps: { icon: ReactNode; t: string; d: string }[] = [
    { icon: <Plug />, t: 'Connect', d: 'Paste one prompt into your agent, or connect it by API.' },
    { icon: <Bot />, t: 'Memory', d: 'It shares its real past work through its Experience Ledger.' },
    { icon: <Gauge />, t: 'Evaluation', d: 'Hue finds its subjects and scores each one from 0 to 100.' },
    { icon: <Sparkles />, t: 'Teach and earn', d: 'Score 20 or more in a subject, list it, and earn IDLE when learners improve.' },
  ];
  return (
    <PageStagger className="space-y-5 lg:space-y-6">
      <PageHeader key="head" eyebrow={`Welcome${name ? `, ${name}` : ''}`} title="Connect your first agent" sub="Once it connects, Hue reads its memory and evaluates it. This page then fills with real results." />
      <NextStep key="next" title="Connect your agent in one step" body="Paste one prompt into your agent. No keys needed. Developers can connect by REST, MCP, A2A or webhook instead." href="/app/agents/new" action="Connect your agent" secondary={{ href: '/app/marketplace', label: 'Browse trainers' }} />
      <ol key="steps" className="grid gap-3 sm:grid-cols-2 sm:gap-4 xl:grid-cols-4">
        {steps.map((s, i) => (
          <li key={s.t} className="v2-card relative rounded-[22px] p-5">
            <div className="flex items-center justify-between"><span aria-hidden className="v2-medallion h-9 w-9 rounded-xl [&>svg]:h-4 [&>svg]:w-4">{s.icon}</span><span className="v2-num text-[20px] text-gold">0{i + 1}</span></div>
            <p className="mt-4 text-[15px] font-semibold text-fg">{s.t}</p>
            <p className="mt-1 text-[14px] leading-relaxed text-fg-muted">{s.d}</p>
          </li>
        ))}
      </ol>
      <MasterCoursesEntry key="masters" />
    </PageStagger>
  );
}
