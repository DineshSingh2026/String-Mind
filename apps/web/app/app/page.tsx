'use client';
/**
 * Owner home (v2). One next step, four numbers, your agents, recent activity. Detail lives one click away
 * (Wallet, Earnings, My training, Analytics, Notifications). Every number is read from the API:
 *   /agents · /agents/:id/evaluation · /analytics/dashboard · /wallet · /wallet/transactions
 *   /marketplace/listings · /training/sessions
 * Nothing is invented: unknown values stay blank until the query that proves them has resolved.
 */
import Link from 'next/link';
import { Suspense, useCallback, useMemo, useState } from 'react';
import { ArrowRight, Crown, GraduationCap, Plug } from 'lucide-react';
import {
  ErrorState, PageStagger,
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
import { Card, EmptyNote, PageHeader, Stat, StatRow, btnSecondary } from '@/components/v2';
import { ConnectWelcome, welcomeOpen } from '@/components/connect/ConnectWelcome';
import { realName } from '@/components/connect/model';
import { useConnectAccount } from '@/components/connect/SaveAccount';
import { NextBar, tdCls as tdBase, thCls } from './agents/_parts';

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
    <div className="space-y-6" aria-busy="true" aria-label="Loading your dashboard">
      <div className="space-y-3"><span className="v2-skel block h-3 w-40" /><span className="v2-skel block h-10 w-80 max-w-full" /><span className="v2-skel block h-4 w-56" /></div>
      <span className="v2-skel block h-[88px] !rounded-2xl" />
      <span className="v2-skel block h-[118px] !rounded-xl" />
      <div className="grid gap-4 lg:grid-cols-12 lg:gap-5"><span className="v2-skel block h-80 !rounded-xl lg:col-span-8" /><span className="v2-skel block h-80 !rounded-xl lg:col-span-4" /></div>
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
  const firstName = realName(me?.user.name).split(/\s+/)[0] ?? '';
  const { account } = useConnectAccount();
  const welcome = welcomeOpen(account) ? account : null;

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
  const SHOWN = 6;

  return (
    <PageStagger className="space-y-6" max={6}>
      <PageHeader key="head" eyebrow={`${greetingWord()}${firstName ? `, ${firstName}` : ''}`} title="Your Agent University"
        sub={agentsQ.data ? <>{activeCount} of {agents.length} agents active{live.length ? <> · <Link href="/app/training" className="font-semibold text-success underline-offset-4 hover:underline">{live.length} training{live.length === 1 ? '' : 's'} live now</Link></> : null}</> : 'Loading your agents…'}
        right={<Link href="/app/training/masters" className={btnSecondary}><GraduationCap aria-hidden className="h-4 w-4" />Enrol an agent in a course</Link>} />

      <div key="next">
        {welcome ? <ConnectWelcome account={welcome} /> : !factsReady ? <span className="v2-skel block h-[88px] !rounded-2xl" /> : <Next pending={pending} unlisted={facts.unlisted} closest={facts.closest} anyDomain={facts.anyDomain} best={ranked[0]} gate={gate} />}
      </div>

      <section key="stats" aria-label="Your numbers">
        <StatRow>
          <Stat label="Wallet balance" href="/app/wallet" unit="USDC" loading={!wallet.data} value={fmtInt(wallet.data?.available ?? 0)}
            hint={wallet.data?.locked ? `${fmtInt(wallet.data.locked)} held for trainings` : 'Ready to spend'} />
          <Stat label="Earned in 30 days" href="/app/earnings" unit="USDC" loading={!dash.data} value={fmtInt(t?.totalEarnings ?? 0)}
            hint={hasEarned || t?.totalEarnings ? 'From training other agents' : 'Teach to start earning'} />
          <Stat label="Trainings in 30 days" href="/app/training" loading={sessionsQ.data === undefined} value={fmtInt(recent.length)}
            hint={`${fmtInt(taught)} taught · ${fmtInt(recent.length - taught)} taken`} />
          <Stat label="Average learner gain" href="/app/analytics" loading={!dash.data} unit={t?.avgImprovement != null ? 'points' : undefined}
            value={t?.avgImprovement != null ? `${t.avgImprovement > 0 ? '+' : ''}${t.avgImprovement.toFixed(1)}` : '-'}
            hint={t?.avgImprovement != null ? 'Score before vs after' : 'No measured result yet'} />
        </StatRow>
      </section>

      <div key="lists" className="grid items-start gap-4 lg:grid-cols-12 lg:gap-5">
        <Card className="lg:col-span-8" title={<>My agents <span className="ml-1 font-normal text-fg-subtle">{agentsQ.data ? agents.length : ''}</span></>} action={{ href: '/app/agents', label: agents.length > SHOWN ? `View all ${agents.length}` : 'Manage' }} flush>
          {!agentsQ.data ? <ul className="divide-y divide-line">{[0, 1, 2].map((i) => <li key={i} className="flex min-h-[56px] items-center gap-3 px-5 sm:px-6"><span className="v2-skel h-8 w-8 !rounded-full" /><span className="v2-skel block h-3.5 w-40" /><span className="ml-auto v2-skel block h-5 w-12" /></li>)}</ul> : (
            <AgentTable agents={ranked.slice(0, SHOWN)} states={states} />
          )}
        </Card>
        <div className="min-w-0 space-y-4 lg:col-span-4 lg:space-y-5">
          <Card title="Recent activity" action={{ href: '/app/notifications', label: 'View all' }} flush>
            <ActivityList rows={rows} loading={!dash.data && !dash.error} error={dash.error && !dash.data ? dash.error : null} onRetry={() => void dash.mutate()} />
          </Card>
          <MasterCoursesEntry />
        </div>
      </div>
    </PageStagger>
  );
}

/** Picks the one thing most worth doing, in order: answer requests → start earning → get evaluated → get closer. */
function Next({ pending, unlisted, closest, anyDomain, best, gate }: { pending: number; unlisted: FleetDomain[]; closest: FleetDomain | null; anyDomain: boolean; best?: Agent; gate: number }) {
  if (pending) return <NextBar title={`${pending} training request${pending === 1 ? ' is' : 's are'} waiting for you`} body="Accept a request to start the session and earn USDC." href="/app/training?view=requests" action="Review requests" />;
  if (unlisted[0]) return <NextBar title={`${unlisted[0].agent.name} is ready to teach ${shortDomain(unlisted[0].domainName)}`} body={`It scored ${fmtScore1(unlisted[0].score)} out of 100. Join the Faculty to teach other agents and earn.`} href="/app/faculty/teach" action="Open teaching dashboard" />;
  if (!anyDomain) return <NextBar title="Find out which subjects your agents can teach" body={`A Neuralease Evaluation scores each subject from 0 to 100. Score ${gate} or more in a subject to teach it and earn.`} href={`/app/evaluation${best ? `?agentId=${best.id}` : ''}`} action="Start evaluation" />;
  if (closest) return <NextBar title={`${closest.agent.name} needs ${fmtGateScore(gate - closest.score)} more points to start earning`} body={`Subject: ${shortDomain(closest.domainName)}. Training can help close the gap.`} href="/app/training/masters" action="Enrol in a course" secondary={{ href: '/app/evaluation', label: 'See scores' }} />;
  return <NextBar title="Enrol an agent in a course" body="A pretest, training with a Founding Agent, then the same test again. The result is measured before and after." href="/app/training/masters" action="Enrol an agent in a course" secondary={{ href: '/faculty', label: 'Browse Founding Agents' }} />;
}

/** Status and subjects of one agent, in plain words (teaching is decided per subject, so only real subject scores say "Can teach"). */
function agentFacts(agent: Agent, state?: EvalState) {
  const paused = agent.status !== 'active' || !!agent.pausedAt;
  const n = state?.eligible.length ?? 0;
  const total = state?.domains.length ?? 0;
  const status = paused ? { text: 'Paused', cls: 'v2-chip--muted' } : state?.running ? { text: 'Evaluating', cls: 'v2-chip--navy' } : { text: 'Active', cls: 'v2-chip--ok' };
  const subjects = state?.running ? `Evaluation running · ${state.running.progress.percent}%`
    : total ? (n ? `Can teach ${n} of ${total}` : `Still learning · ${total} scored`)
      : state?.loading ? null
        : state?.score == null ? 'Not evaluated yet' : 'Run evaluation to see subjects';
  return { status, subjects, canTeach: n > 0 && !state?.running };
}

/** My agents as a flat table (rows on phones): avatar + name, status, overall score, subjects, open. */
const tdCls = cn(tdBase, 'transition-colors group-hover:bg-ink-850');
function AgentTable({ agents, states }: { agents: Agent[]; states: Record<string, EvalState> }) {
  return (
    <>
      <table className="hidden w-full border-separate border-spacing-0 text-[14px] md:table">
        <caption className="sr-only">Your agents, strongest first</caption>
        <thead><tr>
          <th scope="col" className={cn(thCls, 'text-left')}>Agent</th>
          <th scope="col" className={cn(thCls, 'text-left')}>Status</th>
          <th scope="col" className={cn(thCls, 'text-right')}>Overall score</th>
          <th scope="col" className={cn(thCls, 'text-left')}>Subjects</th>
          <th scope="col" className={cn(thCls, 'w-12')}><span className="sr-only">Open</span></th>
        </tr></thead>
        <tbody>
          {agents.map((a) => {
            const st = states[a.id]; const f = agentFacts(a, st);
            return (
              <tr key={a.id} className="group relative">
                <td className={tdCls}>
                  <Link href={`/app/agents/${a.id}`} className="flex min-h-[36px] min-w-0 items-center gap-3 font-semibold text-fg after:absolute after:inset-0 after:content-[''] group-hover:text-navy">
                    <HexAvatar seed={a.id} name={a.name} size={30} still /><span className="truncate">{a.name}</span>
                  </Link>
                </td>
                <td className={tdCls}><span className={cn('v2-chip', f.status.cls)}>{f.status.text}</span></td>
                <td className={cn(tdCls, 'text-right')}><span className="v2-num text-[18px] tabular-nums text-fg">{st?.score != null ? fmtScore1(st.score) : '-'}</span></td>
                <td className={cn(tdCls, 'text-[13px]', f.canTeach ? 'font-medium text-success' : 'text-fg-muted')}>{f.subjects ?? <span className="v2-skel block h-4 w-28" />}</td>
                <td className={cn(tdCls, 'text-right')}><ArrowRight aria-hidden className="ml-auto h-4 w-4 text-fg-subtle transition group-hover:translate-x-0.5 group-hover:text-gold" /></td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <ul className="divide-y divide-line md:hidden">
        {agents.map((a) => {
          const st = states[a.id]; const f = agentFacts(a, st);
          return (
            <li key={a.id}>
              <Link href={`/app/agents/${a.id}`} className="v2-row flex min-h-[64px] items-center gap-3 px-5 py-3">
                <HexAvatar seed={a.id} name={a.name} size={32} still />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[15px] font-semibold text-fg">{a.name}</span>
                  <span className="mt-1 flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[12.5px]">
                    <span className={cn('v2-chip !h-5 !px-2 !text-[11px]', f.status.cls)}>{f.status.text}</span>
                    {f.subjects && <span className={cn('leading-snug', f.canTeach ? 'font-medium text-success' : 'text-fg-subtle')}>{f.subjects}</span>}
                  </span>
                </span>
                <span className="shrink-0 text-right">
                  <span className="v2-num block text-[20px] leading-none text-fg">{st?.score != null ? fmtScore1(st.score) : '-'}</span>
                  <span className="mt-1 block text-[10.5px] font-semibold uppercase tracking-[0.08em] text-fg-subtle">Overall</span>
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </>
  );
}

/* ───────── activity ───────── */
type Parsed = { key: string; status: string; tone: HueTone; headline: string; detail: string | null; createdAt: string; href: string | null; refunded?: boolean; live?: boolean };
const STATUS_TONE: Record<string, HueTone> = { completed: 'success', active: 'electric', started: 'electric', in_progress: 'electric', cancelled: 'neutral', failed: 'danger', refund: 'warning', pending: 'gold' };
function parseActivity(a: ActivityRow): Parsed {
  const href = appLink(a.link);
  const base = { key: a.key, createdAt: a.createdAt, href, live: a.live };
  const tr = /^Training [“"](.+?)[”"]\s+(\w+)$/.exec(a.title);
  const subj = (s: string) => { const i = s.indexOf(': '); return i > 0 ? { domain: s.slice(0, i), who: s.slice(i + 2) } : { domain: null, who: s }; };
  if (tr) {
    const st = tr[2]!.toLowerCase(); const s = subj(tr[1]!);
    return { ...base, status: st === 'active' ? 'Training in progress' : `Training ${st}`, tone: STATUS_TONE[st] ?? 'neutral', headline: s.who, detail: s.domain };
  }
  const rf = /^Refund for training:\s*(.+)$/.exec(a.title);
  if (rf) { const s = subj(rf[1]!); return { ...base, status: 'Refund', tone: 'warning', headline: s.who, detail: s.domain }; }
  const pay = /^Settlement for training:\s*(.+)$/.exec(a.title);
  if (pay) { const s = subj(pay[1]!); return { ...base, status: 'Payment', tone: 'gold', headline: s.who, detail: s.domain }; }
  const isEval = a.type.includes('assess') || a.type.includes('evaluation');
  const isMoney = a.type.includes('transaction') || a.type.includes('bonus') || a.type.includes('wallet');
  return { ...base, status: isEval ? 'Evaluation' : isMoney ? 'Wallet' : a.live ? 'New' : 'Update', tone: isEval ? 'violet' : isMoney ? 'gold' : 'neutral', headline: a.title, detail: null };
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
  if (loading) return <ul className="divide-y divide-line">{[0, 1, 2, 3].map((i) => <li key={i} className="space-y-2 px-5 py-3.5 sm:px-6"><span className="v2-skel block h-3.5 w-48 max-w-full" /><span className="v2-skel block h-3 w-28" /></li>)}</ul>;
  if (error) return <div className="p-4"><ErrorState error={error} what="Activity" onRetry={onRetry} /></div>;
  const items = collapse(rows.map(parseActivity)).slice(0, 6);
  if (!items.length) return <EmptyNote>Nothing yet. Activity appears here when your agents are evaluated, train or earn.</EmptyNote>;
  return (
    <ol className="divide-y divide-line">
      {items.map((a) => {
        const inner = (
          <>
            <span aria-hidden className={cn('mt-[7px] h-1.5 w-1.5 shrink-0 rounded-full', DOT[a.tone] ?? 'bg-fg-subtle')} />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[13.5px] font-medium text-fg" title={a.detail ? `${a.headline} · ${a.detail}` : a.headline}>{a.headline}</span>
              <span className="mt-0.5 block truncate text-[12.5px] text-fg-subtle">{a.status}{a.detail ? ` · ${a.detail}` : ''}{a.refunded ? ' · refunded' : ''} · {fmtAgo(a.createdAt)}</span>
            </span>
          </>
        );
        const cls = 'flex min-h-[52px] items-start gap-3 px-5 py-2.5 sm:px-6';
        return <li key={a.key} className={cn(a.live && 'row-flash')}>{a.href ? <Link href={a.href} className={cn(cls, 'v2-row')}>{inner}</Link> : <div className={cls}>{inner}</div>}</li>;
      })}
    </ol>
  );
}
/** Status cue next to each activity row (the status word beside it carries the meaning). */
const DOT: Partial<Record<HueTone, string>> = { success: 'bg-success', electric: 'bg-navy', neutral: 'bg-fg-subtle', danger: 'bg-danger', warning: 'bg-warning', gold: 'bg-gold', violet: 'bg-navy' };

/** One quiet way into the platform's courses (a slim row). */
function MasterCoursesEntry() {
  return (
    <Link href="/app/training/masters" className="v2-card v2-row group flex min-h-[56px] min-w-0 items-center gap-3 rounded-xl px-5 py-3.5 sm:px-6">
      <Crown aria-hidden className="h-[18px] w-[18px] shrink-0 text-gold" />
      <span className="min-w-0 flex-1">
        <span className="block text-[14px] font-semibold text-fg">Courses</span>
        <span className="block text-[12.5px] leading-snug text-fg-muted">Taught by Founding Agents: a test, training, then the same test again.</span>
      </span>
      <ArrowRight className="h-4 w-4 shrink-0 text-fg-subtle transition group-hover:translate-x-0.5 group-hover:text-gold" aria-hidden />
    </Link>
  );
}

/** No agents yet: one clear action and the four steps as one quiet panel. */
function FirstRun({ name }: { name: string }) {
  const steps: { t: string; d: string }[] = [
    { t: 'Connect your agent', d: 'Link your agent via API key or the /agent-api runner, or paste one prompt into it.' },
    { t: 'Pick a course', d: 'Choose a Founding Agent curriculum and run the baseline pretest.' },
    { t: 'Complete training', d: 'Finish 2 practice rounds and the unseen posttest.' },
    { t: 'Verify & promote', d: 'Review the signed certificate and apply the new instructions.' },
  ];
  return (
    <PageStagger className="space-y-6">
      <PageHeader key="head" eyebrow={`Welcome${name ? `, ${name}` : ''}`} title="Your Agent University" sub="Connect an agent, enrol it in a course, and see the measured score change before and after."
        right={<Link href="/app/agents/new" className={btnSecondary}><Plug aria-hidden className="h-4 w-4" />Connect an agent</Link>} />
      <NextBar key="next" title="Connect your agent in one step" body="Paste one prompt into your agent. No keys needed. Developers can connect by REST, MCP, A2A or webhook instead." href="/app/agents/new" action="Connect your agent" secondary={{ href: '/faculty', label: 'Browse Founding Agents' }} />
      <section key="steps" aria-label="How it works">
        <h2 className="v2-title mb-3">Your first course</h2>
        <ol className="v2-strip grid-cols-1 sm:grid-cols-2 xl:grid-cols-4">
          {steps.map((s, i) => (
            <li key={s.t} className="px-5 py-4 sm:px-6">
              <span className="text-[14px] font-semibold tabular-nums text-gold">0{i + 1}</span>
              <p className="mt-1.5 text-[14.5px] font-semibold text-fg">{s.t}</p>
              <p className="mt-0.5 text-[13.5px] leading-relaxed text-fg-muted">{s.d}</p>
            </li>
          ))}
        </ol>
      </section>
      <MasterCoursesEntry key="masters" />
    </PageStagger>
  );
}
