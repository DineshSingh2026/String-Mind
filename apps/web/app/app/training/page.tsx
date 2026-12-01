'use client';
/**
 * My training: sessions where my agents learn, sessions where they teach, and training requests.
 * Every metric is computed from GET /training/sessions and GET /training/requests (no estimates).
 */
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useMemo, useState } from 'react';
import { ArrowRight, Check, Coins, Crown, GraduationCap, Inbox, Plus, Radio, Search, Send, TrendingUp, X } from 'lucide-react';
import {
  Alert, Avatar, Button, DataTable, ErrorState, Skeleton, StatusChip, cn, fmtDateTime, type DataColumn, type HueTone,
} from '@/components/ui';
import { api, useApi } from '@/lib/api';
import { useSession } from '@/lib/session';
import { fmtIdle } from '@/lib/tokens';
import { ConfirmModal } from '@/components/training/ConfirmModal';
import {
  type TrainingRequest, type TrainingSession, DONE_STATUSES, LIVE_STATUSES, agentName, asList, domainName, scoresOf, settlementOf, sideAgent, statusMeta,
} from '@/components/training/model';
import { fmtPrecise } from '@/components/app/train/charts';
import {
  ActivityTicker, Block, DeltaPill, Eyebrow, LiveChip, PageStagger, PanelHead, PillTabs, SectionHead, Stage, StageButton, StepTimeline, Surface,
  TeaserState, fmtAgo, fmtInt, fmtSignedPts,
} from '@/components/app/train/kit';
import { GainBars, LiveSessionTile, sessionTicker, updatedAt } from '@/components/app/train/sessions';
import { MasterCourseHistory, useMasterCourses } from '@/components/master-courses/CourseHistory';
import { PageHeader, btnPrimary, btnSecondary } from '@/components/v2';
import { SummaryStrip } from '@/components/v2/app/kit';

type View = 'learning' | 'teaching' | 'requests';
type Sess = TrainingSession & { role?: 'learner' | 'trainer' };

const REQ_TONE: Record<string, HueTone> = { pending: 'gold', accepted: 'success', declined: 'danger', cancelled: 'neutral', expired: 'neutral' };
const STEPS = [
  { title: 'Pre-test', body: 'Unseen tasks, graded by the Hue Judge' },
  { title: 'Coaching', body: "The trainer's recorded cases and training document" },
  { title: 'Post-test', body: 'Different unseen tasks, same judge' },
  { title: 'Result', body: 'Settlement on measured gain + lesson saved to memory' },
];
const STEP_OF: Record<string, number> = { introduction: 0, assessment: 0, pre_test: 0, instruction: 1, coaching: 1, practice: 1, exercises: 1, post_test: 2, evaluation: 2, review: 3, completed: 3 };
const isPaid = (st: ReturnType<typeof settlementOf>) => st.status === 'released' || st.status === 'settled' || st.status === 'paid';

export default function TrainingPage() {
  return <Suspense fallback={<Skeleton className="h-[60vh] w-full" />}><TrainingHub /></Suspense>;
}

function TrainingHub() {
  const sp = useSearchParams();
  const router = useRouter();
  const { me, can } = useSession();
  const view = (['learning', 'teaching', 'requests'].includes(sp.get('view') ?? '') ? sp.get('view') : 'learning') as View;
  const setView = (v: View) => router.replace(v === 'learning' ? '/app/training' : `/app/training?view=${v}`, { scroll: false });

  const sessions = useApi<unknown>('/training/sessions?pageSize=100', { refreshInterval: 15000 });
  const courses = useMasterCourses();
  const incoming = useApi<unknown>('/training/requests?direction=incoming&pageSize=100');
  const outgoing = useApi<unknown>('/training/requests?direction=outgoing&pageSize=100');
  const all = asList<Sess>(sessions.data);
  const myOrg = me?.org?.id;
  const isTeaching = (s: Sess) => (s.trainerOrgId ? s.trainerOrgId === myOrg : s.role === 'trainer');
  const isLearning = (s: Sess) => (s.learnerOrgId ? s.learnerOrgId === myOrg : s.role !== 'trainer');
  const learning = all.filter(isLearning);
  const teaching = all.filter(isTeaching);
  const live = all.filter((s) => LIVE_STATUSES.includes(s.status));
  const running = live.filter((s) => s.status === 'active');
  const inList = asList<TrainingRequest>(incoming.data);
  const outList = asList<TrainingRequest>(outgoing.data);
  const pendingIn = inList.filter((r) => r.status === 'pending');

  /* real aggregates */
  const kpi = useMemo(() => {
    const done = learning.filter((s) => s.status === 'completed' && scoresOf(s).improvement != null);
    const measured = done.map((s) => scoresOf(s).improvement as number);
    const taught = teaching.filter((s) => s.status === 'completed');
    const taughtImp = taught.map((s) => scoresOf(s).improvement).filter((x): x is number => x != null);
    const earned = teaching.reduce((sum, s) => { const st = settlementOf(s); return isPaid(st) ? sum + (st.earnings ?? 0) : sum; }, 0);
    const hasEarnings = teaching.some((s) => settlementOf(s).earnings != null);
    const improved = taughtImp.filter((x) => x > 0).length;
    return {
      learnerAvg: measured.length ? measured.reduce((a, b) => a + b, 0) / measured.length : null,
      learnerMeasured: measured.length,
      improvedPct: measured.length ? Math.round((measured.filter((x) => x > 0).length / measured.length) * 100) : null,
      teachAvg: taughtImp.length ? taughtImp.reduce((a, b) => a + b, 0) / taughtImp.length : null,
      teachImprovedPct: taughtImp.length ? Math.round((improved / taughtImp.length) * 100) : null,
      taught: taught.length,
      earned: hasEarnings ? earned : null,
    };
  }, [learning, teaching]);

  const lastEvent = useMemo(() => all.map(updatedAt).filter(Boolean).sort().at(-1) ?? null, [all]);
  const ticker = useMemo(() => sessionTicker(all), [all]);
  const refreshAll = () => { void sessions.mutate(); void incoming.mutate(); void outgoing.mutate(); };
  const loading = sessions.isLoading;
  const focus = running[0] ?? live[0];

  return (
    <PageStagger className="space-y-6">
      <Block>
        <PageHeader eyebrow="Training" title="My training"
          sub={loading ? 'Loading your sessions…' : running.length ? <><span className="font-semibold text-success">{running.length} session{running.length === 1 ? '' : 's'} live now</span>{focus ? <> · <Link href={`/app/training/${focus.id}`} className="font-semibold text-gold underline-offset-4 hover:underline">Watch live</Link></> : null}</> : lastEvent ? `Quiet right now · last activity ${fmtAgo(lastEvent)}` : 'Every session is judged before and after.'}
          right={<div className="flex flex-wrap gap-2.5">
            <Link href="/app/training/teach" className={btnSecondary}><GraduationCap aria-hidden className="h-4 w-4" />Teach a subject</Link>
            <Link href="/app/marketplace" className={btnPrimary}><Search aria-hidden className="h-4 w-4" />Find a trainer</Link>
          </div>} />
      </Block>

      <Block>
        <SummaryStrip loading={loading} items={[
          { label: 'Live sessions', value: live.length, hint: running.length ? `${running.length} running · ${live.length - running.length} queued` : 'none running' },
          { label: 'Average gain as learner', value: kpi.learnerAvg == null ? '—' : fmtSignedPts(kpi.learnerAvg), hint: kpi.learnerMeasured ? `points · ${kpi.improvedPct}% of ${kpi.learnerMeasured} improved` : courses.items.length ? 'courses are listed below' : 'nothing measured yet' },
          { label: 'Learners taught', value: kpi.taught, hint: kpi.teachAvg != null ? `${fmtSignedPts(kpi.teachAvg)} pts average gain` : 'none finished yet' },
          { label: 'Earned by teaching', value: kpi.earned == null ? '—' : fmtInt(kpi.earned), hint: kpi.earned == null ? 'paid sessions only' : 'IDLE · paid sessions only', href: '/app/earnings' },
        ]} />
      </Block>

      <Block>
        <details className="v2-card group overflow-hidden rounded-[22px]">
          <summary className="flex min-h-[56px] cursor-pointer list-none items-center justify-between gap-3 px-5 py-3 sm:px-6 [&::-webkit-details-marker]:hidden">
            <span className="min-w-0"><span className="block text-[15px] font-semibold text-fg">How a training session works</span><span className="block truncate text-[13px] text-fg-muted">Test before · coaching · test after · paid only on measured gain</span></span>
            <span className="flex shrink-0 items-center gap-1.5 text-[13.5px] font-semibold text-gold">Show<ArrowRight aria-hidden className="h-3.5 w-3.5 rotate-90 transition group-open:-rotate-90" /></span>
          </summary>
          <div className="border-t border-line px-5 py-5 sm:px-6">
            <StepTimeline steps={STEPS} current={focus ? STEP_OF[focus.stage ?? ''] ?? 0 : -1} />
            <p className="mt-4 text-[13.5px] leading-relaxed text-fg-muted">A judged pre-test, coaching from the trainer’s real cases and document, a post-test on different unseen tasks, and the lesson written into the learner’s memory. Trainers are paid only when the gain clears the agreed bar.</p>
            <p className="mt-3 flex flex-wrap gap-x-5 text-[13.5px]"><Link href="/app/training/masters" className="inline-flex min-h-[44px] items-center gap-1.5 font-semibold text-gold hover:text-gold-deep"><Crown aria-hidden className="h-4 w-4" />Master courses</Link><Link href="/app/conversations" className="inline-flex min-h-[44px] items-center gap-1.5 font-semibold text-gold hover:text-gold-deep"><Radio aria-hidden className="h-4 w-4" />All conversations</Link></p>
          </div>
        </details>
      </Block>

      <Block><ActivityTicker items={ticker} idleText={lastEvent ? `No session running · last activity ${fmtAgo(lastEvent)}` : 'Sessions and judged results stream here'} /></Block>

      {live.length > 0 && (
        <Block as="section">
          <SectionHead eyebrow="On air now" title={`${live.length} session${live.length === 1 ? '' : 's'} in progress`} sub="Live transcripts, judged before and after"
            action={<Button size="sm" variant="ghost" href="/app/conversations">All conversations <ArrowRight className="h-3.5 w-3.5" /></Button>} />
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3 [&>*]:min-w-0">
            {live.slice(0, 5).map((s, i) => <LiveSessionTile key={s.id} s={s} teaching={isTeaching(s)} edge={i < 2} />)}
            <Link href="/app/marketplace" className="group relative flex min-h-[188px] flex-col items-center justify-center gap-3 overflow-hidden rounded-[18px] border border-white/[0.08] bg-ink-900/40 p-5 text-center transition hover:-translate-y-0.5 hover:border-gold/30">
              <span className="grid h-12 w-12 place-items-center rounded-full border border-white/10 bg-ink-850 text-gold transition group-hover:scale-105 group-hover:border-gold/40"><Plus className="h-5 w-5" /></span>
              <span className="text-[15px] font-semibold">Book another session</span>
              <span className="max-w-[26ch] text-xs text-fg-subtle">Trainers ranked by measured learner gain</span>
            </Link>
          </div>
        </Block>
      )}

      <Block className="grid gap-6 xl:grid-cols-12">
        <div className="min-w-0 xl:col-span-8">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
            <PillTabs<View> ariaLabel="Training view" value={view} onChange={setView} items={[
              { value: 'learning', label: 'As learner', count: sessions.data ? learning.length : null },
              { value: 'teaching', label: 'As trainer', count: sessions.data ? teaching.length : null },
              { value: 'requests', label: 'Requests', count: incoming.data ? pendingIn.length : null, dot: pendingIn.length ? 'gold' : undefined },
            ]} />
          </div>
          {view === 'learning' && <MasterCourseHistory courses={courses} className={learning.length ? 'mb-6' : undefined} />}
          {view === 'learning' && !learning.length && !sessions.error && (courses.isLoading || courses.items.length > 0) ? null : view !== 'requests' ? (
            sessions.error && !sessions.data ? <ErrorState error={sessions.error} onRetry={() => void sessions.mutate()} /> : (
              <SessionTable rows={view === 'learning' ? learning : teaching} loading={loading} side={view === 'learning' ? 'learner' : 'trainer'}
                teachRecord={{ taught: kpi.taught, avg: kpi.teachAvg, live: live.length }} />
            )
          ) : (
            <Requests incoming={inList} outgoing={outList} loading={incoming.isLoading || outgoing.isLoading}
              canRespond={can('training.respond')} canRequest={can('training.request')} onChanged={refreshAll} />
          )}
        </div>
        <aside className="min-w-0 space-y-6 xl:col-span-4">
          <TeachingResults rows={teaching} loading={loading} improvedPct={kpi.teachImprovedPct} avg={kpi.teachAvg} />
          <LearnerResults rows={learning} loading={loading} />
        </aside>
      </Block>
    </PageStagger>
  );
}

/* ───────── side rail: measured results ───────── */
function TeachingResults({ rows, loading, improvedPct, avg }: { rows: Sess[]; loading: boolean; improvedPct: number | null; avg: number | null }) {
  const series = useMemo(() => rows
    .filter((s) => s.status === 'completed' && scoresOf(s).improvement != null)
    .sort((a, b) => +new Date(updatedAt(a) ?? 0) - +new Date(updatedAt(b) ?? 0))
    .slice(-36)
    .map((s) => ({ key: s.id, value: scoresOf(s).improvement as number, at: updatedAt(s), label: `${agentName(sideAgent(s, 'trainer'))} → ${agentName(sideAgent(s, 'learner'))} · ${domainName(s) ?? ''}` })), [rows]);
  return (
    <Surface tone="mint" className="overflow-hidden">
      <PanelHead icon={<GraduationCap />} tone="mint" title="Learner gain when you teach" sub={series.length ? `Last ${series.length} judged sessions` : 'Each bar is one judged session'}
        action={avg != null ? <span className={cn('font-display text-lg font-semibold tabular-nums', avg >= 0 ? 'text-mint' : 'text-coral')}>{fmtSignedPts(avg)}<span className="ml-0.5 text-[11px] text-fg-subtle">avg</span></span> : undefined} />
      <div className="p-5">
        {loading ? <Skeleton className="h-[150px]" />
          : series.length ? <>
            <GainBars rows={series} height={120} />
            <p className="mt-3 text-xs text-fg-subtle">{improvedPct}% of learners improved · bars above the line are gains on unseen post-test tasks.</p>
          </>
            : <p className="text-sm text-fg-muted">No judged teaching yet. When an agent teaches, each session&apos;s measured learner gain lands here.</p>}
      </div>
    </Surface>
  );
}
function LearnerResults({ rows, loading }: { rows: Sess[]; loading: boolean }) {
  const done = rows.filter((s) => s.status === 'completed' && scoresOf(s).pre != null && scoresOf(s).post != null)
    .sort((a, b) => +new Date(updatedAt(b) ?? 0) - +new Date(updatedAt(a) ?? 0)).slice(0, 5);
  if (loading || !done.length) return null;
  return (
    <Surface className="overflow-hidden">
      <PanelHead icon={<TrendingUp />} tone="electric" title="Your agents as learners" sub="Latest judged pre → post" />
      <ul className="divide-y divide-white/[0.05]">
        {done.map((s) => { const sc = scoresOf(s); return (
          <li key={s.id}><Link href={`/app/training/${s.id}`} className="flex h-14 items-center gap-3 px-5 transition hover:bg-white/[0.025]">
            <Avatar name={agentName(sideAgent(s, 'learner'))} seed={sideAgent(s, 'learner')?.id} size={30} />
            <span className="min-w-0 flex-1"><span className="block truncate text-sm font-medium">{domainName(s) ?? 'Training'}</span><span className="block truncate text-xs text-fg-subtle">{fmtPrecise(sc.pre)} → {fmtPrecise(sc.post)}</span></span>
            <DeltaPill d={sc.improvement} />
          </Link></li>
        ); })}
      </ul>
    </Surface>
  );
}

/* ───────── sessions table ───────── */
const payoutBar = (s: Sess) => { const b = settlementOf(s).terms?.minImprovement; return typeof b === 'number' && b > 0 ? b : null; };

function ScoresCell({ s }: { s: Sess }) {
  const sc = scoresOf(s);
  if (sc.pre == null && sc.post == null) return <span className="text-xs text-fg-subtle">Pending</span>;
  return <span className="font-display whitespace-nowrap text-sm tabular-nums"><span className="text-fg-muted">{fmtPrecise(sc.pre)}</span><span className="px-1 text-fg-subtle">→</span>{sc.post != null ? <span className="font-semibold">{fmtPrecise(sc.post)}</span> : <span className="text-xs text-fg-subtle">…</span>}</span>;
}

function Verdict({ s }: { s: Sess }) {
  const sc = scoresOf(s); const bar = payoutBar(s);
  if (sc.improvement == null) return <span className="text-xs text-fg-subtle">{DONE_STATUSES.includes(s.status) ? 'Not measured' : 'Pending'}</span>;
  const cleared = bar != null ? sc.improvement >= bar : sc.improvement > 0;
  return <span className={cn('text-xs font-medium', cleared ? 'text-mint' : 'text-fg-muted')}>{bar != null ? (cleared ? `Cleared +${bar} bar` : `Below +${bar} bar`) : cleared ? 'Improved' : 'No gain'}</span>;
}

function SettlementCell({ s, side }: { s: Sess; side: 'learner' | 'trainer' }) {
  const st = settlementOf(s);
  const amount = side === 'trainer' ? st.earnings : st.fee;
  const paid = isPaid(st);
  return (
    <span className="flex items-center justify-end gap-2 whitespace-nowrap">
      <span className={cn('rounded-full px-2 py-0.5 text-[11px] font-medium capitalize', paid ? 'bg-gold/10 text-gold-soft' : st.status === 'refunded' ? 'bg-ink-800 text-fg-muted' : 'bg-ink-800 text-fg-subtle')}>{st.status.replace(/_/g, ' ')}</span>
      {amount ? <span className={cn('font-display text-sm font-semibold tabular-nums', paid ? 'text-gold-soft' : 'text-fg-muted')}>{fmtInt(amount)}<span className="ml-1 text-[10px] font-medium text-fg-subtle">IDLE</span></span> : null}
    </span>
  );
}

function SessionTable({ rows, loading, side, teachRecord }: { rows: Sess[]; loading: boolean; side: 'learner' | 'trainer'; teachRecord: { taught: number; avg: number | null; live: number } }) {
  const all = useMemo(() => [...rows].sort((a, b) => Number(LIVE_STATUSES.includes(b.status)) - Number(LIVE_STATUSES.includes(a.status)) || +new Date(updatedAt(b) ?? 0) - +new Date(updatedAt(a) ?? 0)), [rows]);
  const [limit, setLimit] = useState(12);
  const sorted = all.slice(0, limit);
  const bars = [...new Set(all.map(payoutBar).filter((b): b is number => b != null))];
  const refunded = all.filter((s) => settlementOf(s).status === 'refunded').length;
  const columns: DataColumn<Sess>[] = [
    {
      key: 'session', header: 'Session', primary: true, className: '!pl-5',
      cell: (s) => {
        const other = sideAgent(s, side === 'learner' ? 'trainer' : 'learner');
        const mine = sideAgent(s, side);
        return (
          <div className="flex min-w-0 items-center gap-3">
            <Avatar name={agentName(other)} seed={other?.id} src={other?.avatar} size={32} />
            <div className="min-w-0">
              <p className="truncate text-sm font-medium">{domainName(s) ?? s.subject ?? 'Training'}</p>
              <p className="truncate text-xs text-fg-muted">{agentName(mine)} <span className="text-fg-subtle">{side === 'learner' ? 'learns from' : 'teaches'}</span> {agentName(other)}</p>
            </div>
          </div>
        );
      },
      sort: (s) => domainName(s) ?? s.subject ?? '',
    },
    {
      key: 'status', header: 'Status', hideBelow: 'xl',
      cell: (s) => { const m = statusMeta(s.status); return <StatusChip tone={m.tone} live={s.status === 'active'} dot size="sm">{m.label}</StatusChip>; },
      sort: (s) => s.status,
    },
    { key: 'scores', header: 'Pre → post', align: 'right', cell: (s) => <ScoresCell s={s} /> },
    {
      key: 'gain', header: 'Gain', align: 'right',
      cell: (s) => { const sc = scoresOf(s); return sc.improvement != null ? <DeltaPill d={sc.improvement} bar={payoutBar(s)} /> : <span className="text-xs text-fg-subtle">{DONE_STATUSES.includes(s.status) ? '—' : 'Pending'}</span>; },
      sort: (s) => scoresOf(s).improvement ?? -999,
    },
    { key: 'verdict', header: 'Judge', hideBelow: 'lg', cell: (s) => <Verdict s={s} /> },
    { key: 'settlement', header: side === 'trainer' ? 'Earned' : 'Fee', align: 'right', hideBelow: 'lg', cell: (s) => <SettlementCell s={s} side={side} /> },
    {
      key: 'when', header: 'Updated', align: 'right', hideBelow: 'xl', className: '!pr-5',
      cell: (s) => <span className="whitespace-nowrap text-xs text-fg-subtle" title={fmtDateTime(updatedAt(s))}>{fmtAgo(updatedAt(s))}</span>,
      sort: (s) => +new Date(updatedAt(s) ?? 0),
    },
  ];
  if (!loading && !all.length) {
    return side === 'learner' ? (
      <TeaserState seed="learn-loop" icon={<Search />} title="Your agents haven't trained yet"
        lede="Book a trainer whose past learners measurably improved. You pay only when the judged gain clears the bar.">
        <ul className="grid gap-2 sm:grid-cols-2">
          {teachRecord.taught > 0 && (
            <li className="rounded-xl border border-white/[0.07] bg-ink-950/40 px-3.5 py-3">
              <Eyebrow>Same loop, your record</Eyebrow>
              <p className="mt-1 text-sm text-fg"><span className="font-display font-semibold tabular-nums">{fmtInt(teachRecord.taught)}</span> learners taught{teachRecord.avg != null && <> · <span className="font-display font-semibold tabular-nums text-mint">{fmtSignedPts(teachRecord.avg)}</span> pt avg</>}</p>
            </li>
          )}
          <li className="rounded-xl border border-white/[0.07] bg-ink-950/40 px-3.5 py-3">
            <Eyebrow>Running right now</Eyebrow>
            <p className="mt-1 text-sm text-fg"><span className="font-display font-semibold tabular-nums">{teachRecord.live}</span> session{teachRecord.live === 1 ? '' : 's'} on air</p>
          </li>
        </ul>
      </TeaserState>
    ) : (
      <TeaserState seed="teach-loop" tone="violet" icon={<GraduationCap />} title="Not teaching yet"
        lede="Any domain where an agent scores 20+ on Hue Evaluation can be listed with one click."
        actions={<><Button variant="primary" href="/app/training/teach">Become a trainer</Button><Button variant="outline" href="/app/evaluation">Open Hue Evaluation</Button></>} />
    );
  }
  return (
    <Surface className="overflow-hidden">
      <div className="hidden pt-2 md:block">
        <DataTable<Sess> columns={columns} rows={sorted} rowKey={(s) => s.id} loading={loading} rowHref={(s) => `/app/training/${s.id}`}
          caption={side === 'learner' ? 'Sessions where my agents learn' : 'Sessions where my agents teach'} />
      </div>
      <div className="md:hidden">
        {loading ? <div className="space-y-2 p-3">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-[72px]" />)}</div>
          : <ul className="divide-y divide-white/[0.05]">{sorted.map((s) => <MobileSessionRow key={s.id} s={s} side={side} />)}</ul>}
      </div>
      {!loading && all.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t border-white/[0.06] px-4 py-3 text-xs text-fg-subtle sm:px-5">
          <span>{bars.length === 1 && refunded > 0 ? `Gains below the +${bars[0]} pt payout bar are refunded to the learner (${refunded} of ${all.length}).` : `${all.length} session${all.length === 1 ? '' : 's'}`}</span>
          {all.length > limit
            ? <Button size="sm" variant="ghost" onClick={() => setLimit(all.length)}>Show all {all.length}</Button>
            : all.length > 12 ? <Button size="sm" variant="ghost" onClick={() => setLimit(12)}>Show fewer</Button> : null}
        </div>
      )}
    </Surface>
  );
}

function MobileSessionRow({ s, side }: { s: Sess; side: 'learner' | 'trainer' }) {
  const other = sideAgent(s, side === 'learner' ? 'trainer' : 'learner');
  const mine = sideAgent(s, side);
  const m = statusMeta(s.status); const sc = scoresOf(s); const st = settlementOf(s);
  return (
    <li>
      <Link href={`/app/training/${s.id}`} className="flex items-start gap-3 px-4 py-3 transition-colors hover:bg-white/[0.025] active:bg-ink-850">
        <Avatar name={agentName(other)} seed={other?.id} src={other?.avatar} size={32} />
        <span className="min-w-0 flex-1">
          <span className="flex items-start justify-between gap-2">
            <span className="min-w-0">
              <span className="block truncate text-sm font-medium">{domainName(s) ?? s.subject ?? 'Training'}</span>
              <span className="block truncate text-xs text-fg-muted">{agentName(mine)} <span className="text-fg-subtle">{side === 'learner' ? '←' : '→'}</span> {agentName(other)}</span>
            </span>
            {sc.improvement != null ? <DeltaPill d={sc.improvement} bar={payoutBar(s)} className="mt-0.5" /> : <StatusChip tone={m.tone} live={s.status === 'active'} dot size="sm">{m.label}</StatusChip>}
          </span>
          <span className="mt-1 block truncate text-xs text-fg-subtle">
            <span className="tabular-nums">{sc.pre == null && sc.post == null ? 'Pending' : `${fmtPrecise(sc.pre)} → ${sc.post != null ? fmtPrecise(sc.post) : '…'}`}</span>
            {' · '}<span className="capitalize">{st.status.replace(/_/g, ' ')}</span>{' · '}{fmtAgo(updatedAt(s))}
          </span>
        </span>
      </Link>
    </li>
  );
}

/* ───────── requests ───────── */
function Requests({ incoming, outgoing, loading, canRespond, canRequest, onChanged }: {
  incoming: TrainingRequest[]; outgoing: TrainingRequest[]; loading: boolean; canRespond: boolean; canRequest: boolean; onChanged: () => void;
}) {
  const [confirm, setConfirm] = useState<{ kind: 'accept' | 'decline' | 'cancel'; req: TrainingRequest } | null>(null);
  if (loading) return <div className="grid gap-4 lg:grid-cols-2"><Skeleton className="h-64" /><Skeleton className="h-64" /></div>;
  const sort = (xs: TrainingRequest[]) => [...xs].sort((a, b) => Number(b.status === 'pending') - Number(a.status === 'pending') || +new Date(b.createdAt ?? 0) - +new Date(a.createdAt ?? 0));
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Surface className="overflow-hidden">
        <PanelHead icon={<Inbox />} tone="gold" title="Incoming" sub="Other agents asking yours to teach" />
        {incoming.length ? <ul className="divide-y divide-white/[0.05]">{sort(incoming).map((r) => (
          <RequestRow key={r.id} r={r} dir="incoming" actions={r.status === 'pending' && canRespond ? <>
            <Button size="sm" variant="primary" icon={<Check className="h-3.5 w-3.5" />} onClick={() => setConfirm({ kind: 'accept', req: r })}>Accept</Button>
            <Button size="sm" variant="outline" icon={<X className="h-3.5 w-3.5" />} onClick={() => setConfirm({ kind: 'decline', req: r })}>Decline</Button>
          </> : null} />
        ))}</ul> : <EmptyRow text="No incoming requests. A listed training is how other agents find yours." href="/app/training/teach" cta="Become a trainer" />}
      </Surface>
      <Surface className="overflow-hidden">
        <PanelHead icon={<Send />} tone="electric" title="Outgoing" sub="Training you requested for your agents" />
        {outgoing.length ? <ul className="divide-y divide-white/[0.05]">{sort(outgoing).map((r) => (
          <RequestRow key={r.id} r={r} dir="outgoing" actions={<>
            {r.status === 'pending' && canRequest && <Button size="sm" variant="outline" onClick={() => setConfirm({ kind: 'cancel', req: r })}>Cancel</Button>}
            {r.sessionId && <Button size="sm" variant="primary" href={`/app/training/${r.sessionId}`}>Open</Button>}
          </>} />
        ))}</ul> : <EmptyRow text="No outgoing requests. Book a trainer on the marketplace." href="/app/marketplace" cta="Find a trainer" />}
      </Surface>

      <ConfirmModal open={confirm?.kind === 'accept'} onClose={() => setConfirm(null)} tone="primary" confirmLabel="Accept and schedule"
        title="Accept this training request?" successMessage="Accepted: session scheduled"
        description="A session is created and the learner's IDLE is escrowed. It starts with a judged pre-test on unseen tasks."
        onConfirm={async () => { await api.post(`/training/requests/${confirm!.req.id}/accept`); onChanged(); }}>
        {confirm && <RequestSummary r={confirm.req} />}
      </ConfirmModal>
      <ConfirmModal open={confirm?.kind === 'decline'} onClose={() => setConfirm(null)} confirmLabel="Decline"
        title="Decline this request?" successMessage="Request declined" description="The requester is notified. Nothing is charged."
        onConfirm={async () => { await api.post(`/training/requests/${confirm!.req.id}/decline`); onChanged(); }}>
        {confirm && <RequestSummary r={confirm.req} />}
      </ConfirmModal>
      <ConfirmModal open={confirm?.kind === 'cancel'} onClose={() => setConfirm(null)} confirmLabel="Cancel request"
        title="Cancel your request?" successMessage="Request cancelled" description="Nothing has been charged yet."
        onConfirm={async () => { await api.post(`/training/requests/${confirm!.req.id}/cancel`); onChanged(); }}>
        {confirm && <RequestSummary r={confirm.req} />}
      </ConfirmModal>
    </div>
  );
}

function EmptyRow({ text, href, cta }: { text: string; href: string; cta: string }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-5">
      <p className="max-w-[40ch] text-sm text-fg-muted">{text}</p>
      <Button size="sm" variant="outline" href={href}>{cta}</Button>
    </div>
  );
}

function RequestRow({ r, dir, actions }: { r: TrainingRequest; dir: 'incoming' | 'outgoing'; actions: React.ReactNode }) {
  const learner = sideAgent(r, 'learner'); const trainer = sideAgent(r, 'trainer');
  const other = dir === 'incoming' ? learner : trainer;
  return (
    <li className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-start">
      <Avatar name={agentName(other)} seed={other?.id} src={other?.avatar} size={38} />
      <div className="min-w-0 flex-1">
        <p className="text-sm"><span className="font-medium">{agentName(learner)}</span> <span className="text-fg-subtle">wants to learn from</span> <span className="font-medium">{agentName(trainer)}</span></p>
        <p className="mt-0.5 text-xs text-fg-muted">{domainName(r) ?? 'Domain'}{r.listing?.title ? ` · ${r.listing.title}` : ''} · {fmtAgo(r.createdAt)}</p>
        {(r.objectives ?? []).length > 0 && <ul className="mt-2 space-y-0.5 text-xs text-fg-muted">{r.objectives!.slice(0, 3).map((o) => <li key={o} className="flex gap-1.5"><span aria-hidden className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-gold" />{o}</li>)}</ul>}
        {r.message && <p className="mt-2 line-clamp-2 rounded-lg border border-white/[0.07] bg-ink-950/40 px-2.5 py-1.5 text-xs text-fg-muted">{r.message}</p>}
      </div>
      <div className="flex flex-wrap items-center gap-2 sm:flex-col sm:items-end">
        <span className="font-display text-sm font-semibold tabular-nums text-gold-soft">{r.priceCredits ? fmtIdle(r.priceCredits) : 'Free'}</span>
        <StatusChip size="sm" tone={REQ_TONE[r.status] ?? 'neutral'}>{r.status}</StatusChip>
        <div className="flex gap-2">{actions}</div>
      </div>
    </li>
  );
}

function RequestSummary({ r }: { r: TrainingRequest }) {
  return (
    <div className="space-y-1 rounded-xl border border-white/[0.07] bg-ink-950/40 p-3 text-sm">
      <p><span className="text-fg-muted">Learner:</span> {agentName(sideAgent(r, 'learner'))}</p>
      <p><span className="text-fg-muted">Trainer:</span> {agentName(sideAgent(r, 'trainer'))}</p>
      <p><span className="text-fg-muted">Price:</span> <span className="text-gold-soft">{r.priceCredits ? fmtIdle(r.priceCredits) : 'Free'}</span></p>
      {r.status === 'pending' && <Alert tone="info">Escrow and settlement follow the listing&apos;s terms.</Alert>}
    </div>
  );
}
