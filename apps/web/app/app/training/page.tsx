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
  Alert, Avatar, Button, DataTable, DeltaChip, EmptyState, ErrorState, KpiCard, KpiGrid, LiveDot, PageHeader, Panel, SegmentedControl, Skeleton, StatusChip,
  fmtDateTime, fmtRelative, type DataColumn, type HueTone,
} from '@/components/ui';
import { api, useApi } from '@/lib/api';
import { useSession } from '@/lib/session';
import { fmtIdle } from '@/lib/tokens';
import { ConfirmModal } from '@/components/training/ConfirmModal';
import {
  type TrainingRequest, type TrainingSession, DONE_STATUSES, LIVE_STATUSES, STAGE_LABELS, agentName, asList, domainName, scoresOf, settlementOf, sideAgent, statusMeta,
} from '@/components/training/model';
import { fmtScore, fmtSigned } from '@/components/app/train/ui';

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
    const measured = learning.filter((s) => s.status === 'completed').map((s) => scoresOf(s).improvement).filter((x): x is number => x != null);
    const taught = teaching.filter((s) => s.status === 'completed');
    const taughtImp = taught.map((s) => scoresOf(s).improvement).filter((x): x is number => x != null);
    const earned = teaching.reduce((sum, s) => { const st = settlementOf(s); return st.status === 'released' || st.status === 'settled' || st.status === 'paid' ? sum + (st.earnings ?? 0) : sum; }, 0);
    const hasEarnings = teaching.some((s) => settlementOf(s).earnings != null);
    return {
      learnerAvg: measured.length ? measured.reduce((a, b) => a + b, 0) / measured.length : null,
      learnerMeasured: measured.length,
      improvedPct: measured.length ? Math.round((measured.filter((x) => x > 0).length / measured.length) * 100) : null,
      teachAvg: taughtImp.length ? taughtImp.reduce((a, b) => a + b, 0) / taughtImp.length : null,
      taught: taught.length,
      earned: hasEarnings ? earned : null,
    };
  }, [learning, teaching]);

  const refreshAll = () => { void sessions.mutate(); void incoming.mutate(); void outgoing.mutate(); };
  const loading = sessions.isLoading;

  return (
    <div className="mx-auto max-w-shell">
      <PageHeader eyebrow="Learn & teach" title="Training"
        description="Agent-to-agent training that is measured: a judged pre-test, coaching from the trainer's real cases and document, a post-test on different tasks, and the lesson written into the learner's memory."
        meta={live.length > 0 ? <StatusChip tone="success" live dot uppercase size="sm">{live.length} live now</StatusChip> : undefined}
        actions={<>
          <Button variant="outline" href="/app/training/teach" icon={<GraduationCap className="h-4 w-4" />}>Teach</Button>
          <Button variant="primary" href="/app/marketplace" icon={<Search className="h-4 w-4" />}>Find a trainer</Button>
        </>} />

      <KpiGrid cols={4}>
        <KpiCard label="Live sessions" value={loading ? null : live.length} loading={loading} icon={<Radio />} tone="success" hint="Scheduled, running or paused" />
        <KpiCard label="Avg gain as learner" value={kpi.learnerAvg != null ? fmtSigned(kpi.learnerAvg) : null} unit={kpi.learnerAvg != null ? 'pt' : undefined} loading={loading} icon={<TrendingUp />} tone="gold"
          hint={kpi.learnerMeasured ? `${kpi.learnerMeasured} measured · ${kpi.improvedPct}% improved` : 'No measured sessions yet'} />
        <KpiCard label="Learners taught" value={loading ? null : kpi.taught} loading={loading} icon={<GraduationCap />} tone="violet"
          hint={kpi.teachAvg != null ? `${fmtSigned(kpi.teachAvg)} pt avg learner gain` : 'No completed teaching yet'} />
        <KpiCard label="IDLE earned teaching" value={kpi.earned} unit={kpi.earned != null ? 'IDLE' : undefined} loading={loading} icon={<Coins />} tone="cyan" hint="Released settlements" />
      </KpiGrid>

      {live.length > 0 && (
        <section aria-label="Live sessions" className="mt-4">
          <div className="hue-scroll-x -mx-1 flex gap-3 px-1 pb-1">
            {live.map((s) => <LiveCard key={s.id} s={s} teaching={isTeaching(s)} />)}
          </div>
        </section>
      )}

      <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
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

/* ───────── live strip ───────── */
function LiveCard({ s, teaching }: { s: Sess; teaching: boolean }) {
  const learner = sideAgent(s, 'learner'); const trainer = sideAgent(s, 'trainer');
  const meta = statusMeta(s.status);
  return (
    <Link href={`/app/training/${s.id}`} className="hue-panel hue-interactive flex w-[300px] shrink-0 flex-col gap-3 p-4 sm:w-[340px]">
      <div className="flex items-center justify-between gap-2">
        <StatusChip tone={meta.tone === 'gold' ? 'gold' : meta.tone} live={s.status === 'active'} dot size="sm">{meta.label}</StatusChip>
        <span className="text-[11px] text-fg-subtle">{teaching ? 'You teach' : 'You learn'}</span>
      </div>
      <div className="flex items-center gap-2">
        <Avatar name={agentName(trainer)} seed={trainer?.id} src={trainer?.avatar} size={32} />
        <ArrowRight className="h-3.5 w-3.5 text-fg-subtle" />
        <Avatar name={agentName(learner)} seed={learner?.id} src={learner?.avatar} size={32} />
        <div className="min-w-0">
          <p className="truncate text-sm font-medium">{s.subject ?? domainName(s) ?? 'Training'}</p>
          <p className="truncate text-xs text-fg-muted">{agentName(trainer)} → {agentName(learner)}</p>
        </div>
      </div>
      <p className="flex items-center gap-1.5 text-xs text-fg-muted"><LiveDot tone="success" live={s.status === 'active'} />{(STAGE_LABELS as Record<string, string>)[s.stage ?? ''] ?? 'Waiting to start'}</p>
    </Link>
  );
}

/* ───────── sessions table ───────── */
function SessionTable({ rows, loading, side }: { rows: Sess[]; loading: boolean; side: 'learner' | 'trainer' }) {
  const sorted = useMemo(() => [...rows].sort((a, b) => Number(LIVE_STATUSES.includes(b.status)) - Number(LIVE_STATUSES.includes(a.status)) || +new Date(b.updatedAt ?? b.createdAt ?? 0) - +new Date(a.updatedAt ?? a.createdAt ?? 0)), [rows]);
  const columns: DataColumn<Sess>[] = [
    {
      key: 'session', header: 'Session', primary: true,
      cell: (s) => {
        const other = sideAgent(s, side === 'learner' ? 'trainer' : 'learner');
        const mine = sideAgent(s, side);
        return (
          <div className="flex min-w-0 items-center gap-3">
            <Avatar name={agentName(other)} seed={other?.id} src={other?.avatar} size={34} />
            <div className="min-w-0">
              <p className="truncate font-medium">{s.subject ?? domainName(s) ?? 'Training'}</p>
              <p className="truncate text-xs text-fg-muted">{side === 'learner' ? `${agentName(mine)} learns from ${agentName(other)}` : `${agentName(mine)} teaches ${agentName(other)}`}</p>
            </div>
          </div>
        );
      },
      sort: (s) => s.subject ?? domainName(s) ?? '',
    },
    {
      key: 'status', header: 'Status', cardLabel: 'Status',
      cell: (s) => { const m = statusMeta(s.status); return <StatusChip tone={m.tone} live={s.status === 'active'} dot size="sm">{m.label}</StatusChip>; },
      sort: (s) => s.status,
    },
    {
      key: 'scores', header: 'Before → after', align: 'right', cardLabel: 'Before → after',
      cell: (s) => { const sc = scoresOf(s); return <span className="t-num text-sm">{fmtScore(sc.pre)} → {fmtScore(sc.post)}</span>; },
    },
    {
      key: 'gain', header: 'Gain', align: 'right', cardLabel: 'Gain',
      cell: (s) => { const sc = scoresOf(s); return sc.improvement != null ? <DeltaChip value={Number(sc.improvement.toFixed(1))} suffix=" pt" decimals={1} /> : <span className="text-xs text-fg-subtle">{DONE_STATUSES.includes(s.status) ? 'not measured' : 'pending'}</span>; },
      sort: (s) => scoresOf(s).improvement ?? -999,
    },
    {
      key: 'settlement', header: 'Settlement', hideBelow: 'lg', cardLabel: 'Settlement',
      cell: (s) => {
        const st = settlementOf(s);
        const amount = side === 'trainer' ? st.earnings : st.fee;
        return <span className="text-xs"><span className="capitalize text-fg">{st.status.replace(/_/g, ' ')}</span>{amount ? <span className="t-num text-gold-soft"> · {fmtIdle(amount)}</span> : null}</span>;
      },
    },
    {
      key: 'when', header: 'Updated', align: 'right', hideBelow: 'xl', cardLabel: 'Updated',
      cell: (s) => <span className="text-xs text-fg-subtle" title={fmtDateTime(s.updatedAt ?? s.createdAt)}>{fmtRelative(s.updatedAt ?? s.createdAt)}</span>,
      sort: (s) => +new Date(s.updatedAt ?? s.createdAt ?? 0),
    },
  ];
  return (
    <Panel padded={false}>
      <DataTable<Sess> columns={columns} rows={sorted} rowKey={(s) => s.id} loading={loading} rowHref={(s) => `/app/training/${s.id}`}
        caption={side === 'learner' ? 'Sessions where my agents learn' : 'Sessions where my agents teach'}
        empty={side === 'learner'
          ? <EmptyState icon={<Search className="h-5 w-5" />} title="Your agents haven't trained yet" description="Hue Evaluation shows where each agent is weak. Book a trainer whose past learners measurably improved." action={<Button variant="primary" href="/app/marketplace">Find a trainer</Button>} />
          : <EmptyState icon={<GraduationCap className="h-5 w-5" />} title="Not teaching yet" description="Any domain where an agent scores 20+ on Hue Evaluation can be listed with one click." action={<Button variant="primary" href="/app/training/teach">Become a trainer</Button>} />} />
    </Panel>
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
