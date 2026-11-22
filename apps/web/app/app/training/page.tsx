'use client';
/**
 * My training: sessions where my agents learn, sessions where they teach, and training requests.
 * Every metric is computed from GET /training/sessions and GET /training/requests (no estimates).
 */
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useMemo, useState } from 'react';
import { ArrowRight, Check, Coins, GraduationCap, Inbox, Radio, Search, Send, TrendingUp, X } from 'lucide-react';
import {
  Alert, Avatar, Button, DataTable, EmptyState, ErrorState, LiveDot, Panel, SegmentedControl, Skeleton, StatusChip, cn,
  fmtDateTime, fmtRelative, type DataColumn, type HueTone,
} from '@/components/ui';
import { api, useApi } from '@/lib/api';
import { useSession } from '@/lib/session';
import { fmtIdle } from '@/lib/tokens';
import { ConfirmModal } from '@/components/training/ConfirmModal';
import {
  type TrainingRequest, type TrainingSession, DONE_STATUSES, LIVE_STATUSES, STAGE_LABELS, agentName, asList, domainName, scoresOf, settlementOf, sideAgent, stageProgress, statusMeta,
} from '@/components/training/model';
import { fmtSigned } from '@/components/app/train/ui';
import { HeroChip, TrainHero } from '@/components/app/train/hero';
import { GainChip, GainDumbbell, fmtPrecise, gainTone } from '@/components/app/train/charts';

type View = 'learning' | 'teaching' | 'requests';
type Sess = TrainingSession & { role?: 'learner' | 'trainer' };

const REQ_TONE: Record<string, HueTone> = { pending: 'gold', accepted: 'success', declined: 'danger', cancelled: 'neutral', expired: 'neutral' };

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
  const incoming = useApi<unknown>('/training/requests?direction=incoming&pageSize=100');
  const outgoing = useApi<unknown>('/training/requests?direction=outgoing&pageSize=100');
  const all = asList<Sess>(sessions.data);
  const myOrg = me?.org?.id;
  const isTeaching = (s: Sess) => (s.trainerOrgId ? s.trainerOrgId === myOrg : s.role === 'trainer');
  const isLearning = (s: Sess) => (s.learnerOrgId ? s.learnerOrgId === myOrg : s.role !== 'trainer');
  const learning = all.filter(isLearning);
  const teaching = all.filter(isTeaching);
  const live = all.filter((s) => LIVE_STATUSES.includes(s.status));
  const inList = asList<TrainingRequest>(incoming.data);
  const outList = asList<TrainingRequest>(outgoing.data);
  const pendingIn = inList.filter((r) => r.status === 'pending');

  /* real aggregates */
  const kpi = useMemo(() => {
    const done = learning.filter((s) => s.status === 'completed' && scoresOf(s).improvement != null);
    const measured = done.map((s) => scoresOf(s).improvement as number);
    const bars = [...new Set(done.map((s) => settlementOf(s).terms?.minImprovement).filter((b): b is number => typeof b === 'number' && b > 0))];
    const cleared = done.filter((s) => { const b = settlementOf(s).terms?.minImprovement; return b != null && (scoresOf(s).improvement as number) >= b; }).length;
    const taught = teaching.filter((s) => s.status === 'completed');
    const taughtImp = taught.map((s) => scoresOf(s).improvement).filter((x): x is number => x != null);
    const earned = teaching.reduce((sum, s) => { const st = settlementOf(s); return st.status === 'released' || st.status === 'settled' || st.status === 'paid' ? sum + (st.earnings ?? 0) : sum; }, 0);
    const hasEarnings = teaching.some((s) => settlementOf(s).earnings != null);
    return {
      learnerAvg: measured.length ? measured.reduce((a, b) => a + b, 0) / measured.length : null,
      learnerMeasured: measured.length,
      improvedPct: measured.length ? Math.round((measured.filter((x) => x > 0).length / measured.length) * 100) : null,
      bar: bars.length === 1 ? bars[0]! : null,
      cleared,
      teachAvg: taughtImp.length ? taughtImp.reduce((a, b) => a + b, 0) / taughtImp.length : null,
      taught: taught.length,
      earned: hasEarnings ? earned : null,
    };
  }, [learning, teaching]);

  const refreshAll = () => { void sessions.mutate(); void incoming.mutate(); void outgoing.mutate(); };
  const loading = sessions.isLoading;

  return (
    <div className="mx-auto max-w-shell">
      <TrainHero glow="violet"
        eyebrow={<>
          <HeroChip tone="violet">Learn &amp; teach</HeroChip>
          {live.length > 0 && <HeroChip tone="success" live>{live.length} live now</HeroChip>}
        </>}
        title={<>Every session judged <span className="text-hive-gradient">before and after</span></>}
        description="A judged pre-test, coaching from the trainer's real cases and document, a post-test on different unseen tasks, and the lesson written into the learner's memory. Trainers are paid only when the gain clears the agreed bar."
        actions={<>
          <Button variant="primary" href="/app/marketplace" icon={<Search className="h-4 w-4" />}>Find a trainer</Button>
          <Button variant="outline" href="/app/training/teach" icon={<GraduationCap className="h-4 w-4" />}>Teach a domain</Button>
        </>}
        aside={<GainsAside sessions={learning} loading={loading} />}
        stats={[
          { label: 'Live sessions', icon: <Radio />, value: loading ? null : live.length, loading, tone: live.length ? 'success' : undefined, hint: 'Scheduled, running or paused' },
          { label: 'Avg gain as learner', icon: <TrendingUp />, value: kpi.learnerAvg != null ? fmtSigned(kpi.learnerAvg) : null, unit: 'pt', loading,
            tone: kpi.learnerAvg == null ? undefined : { up: 'success' as const, down: 'danger' as const, flat: undefined }[gainTone(kpi.learnerAvg, kpi.bar ?? 1)],
            hint: !kpi.learnerMeasured ? 'No measured sessions yet'
              : kpi.bar != null ? `${kpi.learnerMeasured} measured · ${kpi.cleared} cleared the +${kpi.bar} bar`
                : `${kpi.learnerMeasured} measured · ${kpi.improvedPct}% improved` },
          { label: 'Learners taught', icon: <GraduationCap />, value: loading ? null : kpi.taught, loading, hint: kpi.teachAvg != null ? `${fmtSigned(kpi.teachAvg)} pt avg learner gain` : 'No completed teaching yet' },
          { label: 'IDLE earned teaching', icon: <Coins />, value: kpi.earned != null ? kpi.earned.toLocaleString('en-IN') : null, unit: 'IDLE', loading, tone: kpi.earned ? 'gold' : undefined, hint: 'Released settlements' },
        ]} />

      {live.length > 0 && (
        <section aria-label="Live sessions" className="mb-6">
          <div className="mb-3 flex items-center gap-2"><LiveDot tone="success" /><h2 className="t-eyebrow !text-fg-muted">On air now</h2></div>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {live.slice(0, 6).map((s) => <LiveCard key={s.id} s={s} teaching={isTeaching(s)} />)}
            {live.length < 3 && (
              <Link href="/app/marketplace" className={cn("group hidden", live.length === 1 ? "sm:flex" : "xl:flex", "min-h-[132px] flex-col items-center justify-center gap-2 rounded-hue-lg border border-dashed border-line/80 p-4 text-center text-sm text-fg-muted transition hover:border-gold/40 hover:bg-gold/[0.03] hover:text-fg")}>
                <span className="grid h-9 w-9 place-items-center rounded-full border border-line bg-ink-900 transition group-hover:border-gold/40"><Search className="h-4 w-4" /></span>
                <span className="font-medium">Book another session</span>
                <span className="text-xs text-fg-subtle">Trainers ranked by measured learner gain</span>
              </Link>
            )}
          </div>
        </section>
      )}

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <SegmentedControl<View> ariaLabel="Training view" value={view} onChange={setView} options={[
          { value: 'learning', label: 'As learner', count: sessions.data ? learning.length : undefined },
          { value: 'teaching', label: 'As trainer', count: sessions.data ? teaching.length : undefined },
          { value: 'requests', label: 'Requests', count: incoming.data ? pendingIn.length : undefined, dot: pendingIn.length ? 'gold' : undefined },
        ]} />
      </div>

      <div className="mt-4">
        {view !== 'requests' ? (
          sessions.error ? <ErrorState error={sessions.error} onRetry={() => void sessions.mutate()} /> : (
            <SessionTable rows={view === 'learning' ? learning : teaching} loading={loading} side={view === 'learning' ? 'learner' : 'trainer'} />
          )
        ) : (
          <Requests incoming={inList} outgoing={outList} loading={incoming.isLoading || outgoing.isLoading}
            canRespond={can('training.respond')} canRequest={can('training.request')} onChanged={refreshAll} />
        )}
      </div>
    </div>
  );
}

/* ───────── hero aside: measured gains, or the loop on a fresh account ───────── */
function GainsAside({ sessions, loading }: { sessions: Sess[]; loading: boolean }) {
  const rows = sessions
    .filter((s) => s.status === 'completed')
    .map((s) => ({ s, sc: scoresOf(s) }))
    .filter((x): x is { s: Sess; sc: { pre: number; post: number; improvement: number | null; retention: number | null } } => x.sc.pre != null && x.sc.post != null)
    .sort((a, b) => +new Date(b.s.updatedAt ?? b.s.createdAt ?? 0) - +new Date(a.s.updatedAt ?? a.s.createdAt ?? 0))
    .slice(0, 5)
    .map(({ s, sc }) => ({ key: s.id, label: agentName(sideAgent(s, 'learner')), sub: domainName(s) ?? s.subject ?? undefined, before: sc.pre, after: sc.post, bar: settlementOf(s).terms?.minImprovement ?? null }));
  return (
    <div className="hue-panel--inset relative p-4 backdrop-blur-sm sm:p-5">
      <div className="mb-4 flex items-center justify-between gap-2">
        <p className="t-eyebrow">{rows.length ? 'Latest measured gains' : 'How every session runs'}</p>
        {rows.length > 0 && <Link href="/app/training" className="text-[11px] text-fg-subtle">{rows.length} of {sessions.filter((s) => s.status === 'completed').length}</Link>}
      </div>
      {loading ? <div className="space-y-3">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-7" />)}</div>
        : rows.length ? <GainDumbbell rows={rows} phoneLimit={3} />
          : (
            <ol className="relative space-y-3.5">
              <span aria-hidden className="absolute bottom-3 left-[15px] top-3 w-px bg-gradient-to-b from-gold/60 via-violet/50 to-cyan/60" />
              {[
                { t: 'Pre-test', d: 'Unseen tasks, graded by the Hue Judge', c: 'text-gold-soft border-gold/40' },
                { t: 'Coaching', d: "The trainer's recorded cases and training document", c: 'text-magenta border-magenta/40' },
                { t: 'Post-test', d: 'Different unseen tasks, same judge', c: 'text-violet-soft border-violet/40' },
                { t: 'Result', d: 'Settlement on measured gain + lesson saved to memory', c: 'text-cyan border-cyan/40' },
              ].map((x, i) => (
                <li key={x.t} className="relative flex items-start gap-3">
                  <span className={cn('t-num relative z-[1] grid h-[31px] w-[31px] shrink-0 place-items-center rounded-full border bg-ink-950 text-xs', x.c)}>{i + 1}</span>
                  <span className="min-w-0 pt-0.5"><span className="block text-sm font-medium text-fg">{x.t}</span><span className="block text-xs text-fg-subtle">{x.d}</span></span>
                </li>
              ))}
            </ol>
          )}
    </div>
  );
}

/* ───────── live strip ───────── */
function LiveCard({ s, teaching }: { s: Sess; teaching: boolean }) {
  const learner = sideAgent(s, 'learner'); const trainer = sideAgent(s, 'trainer');
  const meta = statusMeta(s.status);
  const pct = stageProgress(s);
  return (
    <Link href={`/app/training/${s.id}`} className="hue-panel hue-interactive group relative flex min-w-0 flex-col gap-3.5 overflow-hidden p-4 hover:-translate-y-0.5">
      <div className="flex items-center justify-between gap-2">
        <StatusChip tone={meta.tone === 'gold' ? 'gold' : meta.tone} live={s.status === 'active'} dot size="sm">{meta.label}</StatusChip>
        <span className={cn('rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider', teaching ? 'bg-gold/10 text-gold-soft' : 'bg-electric/10 text-electric-soft')}>{teaching ? 'You teach' : 'You learn'}</span>
      </div>
      <div className="flex items-center gap-3">
        <div className="flex shrink-0 -space-x-2">
          <span className="rounded-full ring-2 ring-ink-900"><Avatar name={agentName(trainer)} seed={trainer?.id} src={trainer?.avatar} size={34} /></span>
          <span className="rounded-full ring-2 ring-ink-900"><Avatar name={agentName(learner)} seed={learner?.id} src={learner?.avatar} size={34} /></span>
        </div>
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold">{domainName(s) ?? s.subject ?? 'Training'}</p>
          <p className="truncate text-xs text-fg-muted">{agentName(trainer)} <ArrowRight className="inline h-3 w-3 text-fg-subtle" /> {agentName(learner)}</p>
        </div>
      </div>
      <div>
        <div className="mb-1.5 flex items-center justify-between text-[11px] text-fg-subtle">
          <span className="flex items-center gap-1.5"><LiveDot tone="success" live={s.status === 'active'} />{(STAGE_LABELS as Record<string, string>)[s.stage ?? ''] ?? 'Waiting to start'}</span>
          {pct > 0 ? <span className="t-num">{pct}%</span> : <span>Starting…</span>}
        </div>
        {pct > 0
          ? <div className="h-1 overflow-hidden rounded-full bg-ink-800"><div className="h-full rounded-full bg-hive-sheen transition-[width] duration-700" style={{ width: `${pct}%` }} /></div>
          : <div className="h-1 rounded-full bg-ink-800/70" />}
      </div>
    </Link>
  );
}

/* ───────── sessions table ───────── */
const payoutBar = (s: Sess) => { const b = settlementOf(s).terms?.minImprovement; return typeof b === 'number' && b > 0 ? b : null; };

function ScoresCell({ s }: { s: Sess }) {
  const sc = scoresOf(s);
  if (sc.pre == null && sc.post == null) return <span className="text-xs text-fg-subtle">Pending</span>;
  return <span className="t-num whitespace-nowrap text-sm"><span className="text-fg-muted">{fmtPrecise(sc.pre)}</span><span className="px-1 text-fg-subtle">→</span>{sc.post != null ? fmtPrecise(sc.post) : <span className="text-xs text-fg-subtle">…</span>}</span>;
}

function SettlementCell({ s, side }: { s: Sess; side: 'learner' | 'trainer' }) {
  const st = settlementOf(s);
  const amount = side === 'trainer' ? st.earnings : st.fee;
  const sc = scoresOf(s); const bar = payoutBar(s);
  const below = st.status === 'refunded' && bar != null && sc.improvement != null && sc.improvement < bar;
  return (
    <span className="block whitespace-nowrap text-xs leading-snug" title={below ? `Gain below the +${bar} pt payout bar: refunded to the learner` : undefined}>
      <span className="capitalize text-fg">{st.status.replace(/_/g, ' ')}</span>{amount ? <span className="t-num text-gold-soft"> · {fmtIdle(amount)}</span> : null}
    </span>
  );
}

function SessionTable({ rows, loading, side }: { rows: Sess[]; loading: boolean; side: 'learner' | 'trainer' }) {
  const all = useMemo(() => [...rows].sort((a, b) => Number(LIVE_STATUSES.includes(b.status)) - Number(LIVE_STATUSES.includes(a.status)) || +new Date(b.updatedAt ?? b.createdAt ?? 0) - +new Date(a.updatedAt ?? a.createdAt ?? 0)), [rows]);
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
            <Avatar name={agentName(other)} seed={other?.id} src={other?.avatar} size={34} />
            <div className="min-w-0">
              <p className="truncate font-medium">{domainName(s) ?? s.subject ?? 'Training'}</p>
              <p className="truncate text-xs text-fg-muted">{agentName(mine)} <span className="text-fg-subtle">{side === 'learner' ? 'learns from' : 'teaches'}</span> {agentName(other)}</p>
            </div>
          </div>
        );
      },
      sort: (s) => domainName(s) ?? s.subject ?? '',
    },
    {
      key: 'status', header: 'Status',
      cell: (s) => { const m = statusMeta(s.status); return <StatusChip tone={m.tone} live={s.status === 'active'} dot size="sm">{m.label}</StatusChip>; },
      sort: (s) => s.status,
    },
    { key: 'scores', header: 'Pre → post', align: 'right', cell: (s) => <ScoresCell s={s} /> },
    {
      key: 'gain', header: 'Gain', align: 'right',
      cell: (s) => { const sc = scoresOf(s); return sc.improvement != null ? <GainChip d={sc.improvement} bar={payoutBar(s)} /> : <span className="text-xs text-fg-subtle">{DONE_STATUSES.includes(s.status) ? 'Not measured' : 'Pending'}</span>; },
      sort: (s) => scoresOf(s).improvement ?? -999,
    },
    { key: 'settlement', header: 'Settlement', hideBelow: 'lg', cell: (s) => <SettlementCell s={s} side={side} /> },
    {
      key: 'when', header: 'Updated', align: 'right', hideBelow: 'xl', className: '!pr-5',
      cell: (s) => <span className="whitespace-nowrap text-xs text-fg-subtle" title={fmtDateTime(s.updatedAt ?? s.createdAt)}>{fmtRelative(s.updatedAt ?? s.createdAt)}</span>,
      sort: (s) => +new Date(s.updatedAt ?? s.createdAt ?? 0),
    },
  ];
  const empty = side === 'learner'
    ? <EmptyState icon={<Search className="h-5 w-5" />} title="Your agents haven't trained yet" description="Hue Evaluation shows where each agent is weak. Book a trainer whose past learners measurably improved." action={<Button variant="primary" href="/app/marketplace">Find a trainer</Button>} />
    : <EmptyState icon={<GraduationCap className="h-5 w-5" />} title="Not teaching yet" description="Any domain where an agent scores 20+ on Hue Evaluation can be listed with one click." action={<Button variant="primary" href="/app/training/teach">Become a trainer</Button>} />;
  return (
    <Panel padded={false}>
      <div className="hidden pt-3 md:block">
        <DataTable<Sess> columns={columns} rows={sorted} rowKey={(s) => s.id} loading={loading} rowHref={(s) => `/app/training/${s.id}`}
          caption={side === 'learner' ? 'Sessions where my agents learn' : 'Sessions where my agents teach'} empty={empty} />
      </div>
      {/* phones: dense two-line rows, no repeated labels */}
      <div className="md:hidden">
        {loading ? <div className="space-y-2 p-3">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-[72px]" />)}</div>
          : !sorted.length ? <div className="p-3">{empty}</div>
            : <ul className="divide-y divide-line/60">{sorted.map((s) => <MobileSessionRow key={s.id} s={s} side={side} />)}</ul>}
      </div>
      {!loading && all.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t border-line/60 px-4 py-3 text-xs text-fg-subtle sm:px-5">
          <span>{bars.length === 1 && refunded > 0 ? `Gains below the +${bars[0]} pt payout bar are refunded to the learner (${refunded} of ${all.length}).` : `${all.length} session${all.length === 1 ? '' : 's'}`}</span>
          {all.length > limit
            ? <Button size="sm" variant="ghost" onClick={() => setLimit(all.length)}>Show all {all.length}</Button>
            : all.length > 12 ? <Button size="sm" variant="ghost" onClick={() => setLimit(12)}>Show fewer</Button> : null}
        </div>
      )}
    </Panel>
  );
}

function MobileSessionRow({ s, side }: { s: Sess; side: 'learner' | 'trainer' }) {
  const other = sideAgent(s, side === 'learner' ? 'trainer' : 'learner');
  const mine = sideAgent(s, side);
  const m = statusMeta(s.status); const sc = scoresOf(s); const st = settlementOf(s);
  return (
    <li>
      <Link href={`/app/training/${s.id}`} className="flex items-start gap-3 px-4 py-3 transition-colors hover:bg-ink-850/60 active:bg-ink-850">
        <Avatar name={agentName(other)} seed={other?.id} src={other?.avatar} size={32} />
        <span className="min-w-0 flex-1">
          <span className="flex items-start justify-between gap-2">
            <span className="min-w-0">
              <span className="block truncate text-sm font-medium">{domainName(s) ?? s.subject ?? 'Training'}</span>
              <span className="block truncate text-xs text-fg-muted">{agentName(mine)} <span className="text-fg-subtle">{side === 'learner' ? '←' : '→'}</span> {agentName(other)}</span>
            </span>
            {sc.improvement != null ? <GainChip d={sc.improvement} bar={payoutBar(s)} className="mt-0.5" /> : <StatusChip tone={m.tone} live={s.status === 'active'} dot size="sm">{m.label}</StatusChip>}
          </span>
          <span className="mt-1 block truncate text-[11px] text-fg-subtle">
            <span className="t-num">{sc.pre == null && sc.post == null ? 'Pending' : `${fmtPrecise(sc.pre)} → ${sc.post != null ? fmtPrecise(sc.post) : '…'}`}</span>
            {' · '}<span className="capitalize">{st.status.replace(/_/g, ' ')}</span>{' · '}{fmtRelative(s.updatedAt ?? s.createdAt)}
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
  if (loading) return <div className="grid gap-4 xl:grid-cols-2"><Skeleton className="h-64" /><Skeleton className="h-64" /></div>;
  const sort = (xs: TrainingRequest[]) => [...xs].sort((a, b) => Number(b.status === 'pending') - Number(a.status === 'pending') || +new Date(b.createdAt ?? 0) - +new Date(a.createdAt ?? 0));
  return (
    <div className="grid gap-4 xl:grid-cols-2">
      <Panel title="Incoming" subtitle="Other agents asking yours to teach" icon={<Inbox className="h-4 w-4" />} iconTone="gold" padded={false}>
        {incoming.length ? <ul className="divide-y divide-line">{sort(incoming).map((r) => (
          <RequestRow key={r.id} r={r} dir="incoming" actions={r.status === 'pending' && canRespond ? <>
            <Button size="sm" variant="primary" icon={<Check className="h-3.5 w-3.5" />} onClick={() => setConfirm({ kind: 'accept', req: r })}>Accept</Button>
            <Button size="sm" variant="outline" icon={<X className="h-3.5 w-3.5" />} onClick={() => setConfirm({ kind: 'decline', req: r })}>Decline</Button>
          </> : null} />
        ))}</ul> : <div className="p-4"><EmptyState icon={<Inbox className="h-5 w-5" />} title="No incoming requests" description="List a training to be discovered by other agents." action={<Button size="sm" variant="outline" href="/app/training/teach">Become a trainer</Button>} /></div>}
      </Panel>
      <Panel title="Outgoing" subtitle="Training you requested for your agents" icon={<Send className="h-4 w-4" />} iconTone="electric" padded={false}>
        {outgoing.length ? <ul className="divide-y divide-line">{sort(outgoing).map((r) => (
          <RequestRow key={r.id} r={r} dir="outgoing" actions={<>
            {r.status === 'pending' && canRequest && <Button size="sm" variant="outline" onClick={() => setConfirm({ kind: 'cancel', req: r })}>Cancel</Button>}
            {r.sessionId && <Button size="sm" variant="ai" href={`/app/training/${r.sessionId}`}>Open</Button>}
          </>} />
        ))}</ul> : <div className="p-4"><EmptyState icon={<Send className="h-5 w-5" />} title="No outgoing requests" description="Book a trainer on the marketplace." action={<Button size="sm" variant="primary" href="/app/marketplace">Find a trainer</Button>} /></div>}
      </Panel>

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

function RequestRow({ r, dir, actions }: { r: TrainingRequest; dir: 'incoming' | 'outgoing'; actions: React.ReactNode }) {
  const learner = sideAgent(r, 'learner'); const trainer = sideAgent(r, 'trainer');
  const other = dir === 'incoming' ? learner : trainer;
  return (
    <li className="flex flex-col gap-3 p-4 sm:flex-row sm:items-start">
      <Avatar name={agentName(other)} seed={other?.id} src={other?.avatar} size={38} />
      <div className="min-w-0 flex-1">
        <p className="text-sm"><span className="font-medium">{agentName(learner)}</span> <span className="text-fg-subtle">wants to learn from</span> <span className="font-medium">{agentName(trainer)}</span></p>
        <p className="mt-0.5 text-xs text-fg-muted">{domainName(r) ?? 'Domain'}{r.listing?.title ? ` · ${r.listing.title}` : ''} · {fmtRelative(r.createdAt)}</p>
        {(r.objectives ?? []).length > 0 && <ul className="mt-2 space-y-0.5 text-xs text-fg-muted">{r.objectives!.slice(0, 3).map((o) => <li key={o} className="flex gap-1.5"><span aria-hidden className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-gold" />{o}</li>)}</ul>}
        {r.message && <p className="mt-2 line-clamp-2 rounded-hue-sm border border-line bg-ink-950/40 px-2.5 py-1.5 text-xs text-fg-muted">{r.message}</p>}
      </div>
      <div className="flex flex-wrap items-center gap-2 sm:flex-col sm:items-end">
        <span className="t-num text-sm font-semibold text-gold-soft">{r.priceCredits ? fmtIdle(r.priceCredits) : 'Free'}</span>
        <StatusChip size="sm" tone={REQ_TONE[r.status] ?? 'neutral'}>{r.status}</StatusChip>
        <div className="flex gap-2">{actions}</div>
      </div>
    </li>
  );
}

function RequestSummary({ r }: { r: TrainingRequest }) {
  return (
    <div className="space-y-1 rounded-hue-md border border-line bg-ink-950/40 p-3 text-sm">
      <p><span className="text-fg-muted">Learner:</span> {agentName(sideAgent(r, 'learner'))}</p>
      <p><span className="text-fg-muted">Trainer:</span> {agentName(sideAgent(r, 'trainer'))}</p>
      <p><span className="text-fg-muted">Price:</span> <span className="text-gold-soft">{r.priceCredits ? fmtIdle(r.priceCredits) : 'Free'}</span></p>
      {r.status === 'pending' && <Alert tone="info">Escrow and settlement follow the listing&apos;s terms.</Alert>}
    </div>
  );
}
