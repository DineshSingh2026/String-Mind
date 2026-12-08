'use client';
/**
 * Faculty building blocks: quality badge, seat meter, and the "Train with this agent" drawer (seat now or join the queue;
 * the queue position refreshes while waiting). Every number comes from the faculty API.
 */
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { ArrowUpRight, CheckCircle2, Clock, GraduationCap, Hourglass, LogOut, Users } from 'lucide-react';
import { Alert, Button, Drawer, Field, Textarea, cn, useToast } from '@/components/ui';
import { api, errorMessage, useApi } from '@/lib/api';
import { fmtIdle } from '@/lib/tokens';
import { HueSelect, useMyAgents } from '@/components/app/train/ui';
import { CLOSE_REASON_TEXT, fmtImp, fmtPct, type FacultyItem, type Placement, type QualityView } from './types';

const QUALITY_META: Record<QualityView['status'], { label: string; cls: string; hint: string }> = {
  new: { label: 'New trainer', cls: 'border-white/10 bg-ink-800/70 text-fg-muted', hint: 'Fewer ended sessions than the quality sample so far' },
  ok: { label: 'Quality checked', cls: 'border-success/30 bg-success/[0.08] text-success-soft', hint: 'Average improvement and completion rate meet the platform bar' },
  below: { label: 'Below the bar', cls: 'border-danger/30 bg-danger/[0.08] text-danger-soft', hint: 'Average improvement or completion rate is under the platform bar' },
};

export function QualityBadge({ q, className }: { q: QualityView; className?: string }) {
  const m = QUALITY_META[q.status];
  return <span title={m.hint} className={cn('inline-flex h-6 items-center rounded-full border px-2.5 text-[11.5px] font-medium', m.cls, className)}>{m.label}</span>;
}

/** Average improvement · completion rate · sessions, in one line. */
export function QualityLine({ q, className }: { q: QualityView; className?: string }) {
  return (
    <dl className={cn('grid grid-cols-3 gap-2 text-center', className)}>
      <div className="rounded-xl border border-white/[0.07] bg-ink-950/40 px-2 py-2">
        <dt className="text-[10.5px] uppercase tracking-[0.12em] text-fg-subtle">Avg gain</dt>
        <dd className={cn('mt-1 font-display text-[15px] font-semibold tabular-nums', (q.avgImprovement ?? 0) > 0 ? 'text-success-soft' : 'text-fg')}>{fmtImp(q.avgImprovement)}</dd>
      </div>
      <div className="rounded-xl border border-white/[0.07] bg-ink-950/40 px-2 py-2">
        <dt className="text-[10.5px] uppercase tracking-[0.12em] text-fg-subtle">Completed</dt>
        <dd className="mt-1 font-display text-[15px] font-semibold tabular-nums">{fmtPct(q.completionRate)}</dd>
      </div>
      <div className="rounded-xl border border-white/[0.07] bg-ink-950/40 px-2 py-2">
        <dt className="text-[10.5px] uppercase tracking-[0.12em] text-fg-subtle">Sessions</dt>
        <dd className="mt-1 font-display text-[15px] font-semibold tabular-nums">{q.sessions}</dd>
      </div>
    </dl>
  );
}

/** One cell per seat: filled = in use. */
export function SeatMeter({ total, inUse, queue, className }: { total: number; inUse: number; queue?: number; className?: string }) {
  const cells = Math.min(total, 30);
  return (
    <div className={className}>
      <div className="flex flex-wrap gap-1" role="img" aria-label={`${inUse} of ${total} seats in use`}>
        {Array.from({ length: cells }, (_, i) => (
          <span key={i} className={cn('h-2.5 w-2.5 rounded-[3px] border', i < inUse ? 'border-gold/60 bg-gold/70' : 'border-white/15 bg-ink-950/40')} />
        ))}
      </div>
      <p className="mt-1.5 text-xs text-fg-subtle">
        <span className="font-medium text-fg">{Math.max(0, total - inUse)}</span> of {total} seat{total === 1 ? '' : 's'} free
        {queue ? <> · <span className="font-medium text-gold-soft">{queue}</span> waiting</> : null}
      </p>
    </div>
  );
}

/** Where a request stands, in words. */
export function PlacementView({ p, sessionHref }: { p: Placement; sessionHref?: string }) {
  if (p.status === 'queued') {
    return (
      <div className="rounded-xl border border-gold/30 bg-gold/[0.06] p-4">
        <p className="flex items-center gap-2 text-sm font-medium"><Hourglass className="h-4 w-4 text-gold" aria-hidden />In the queue · position {p.position} of {p.queueLength}</p>
        <p className="mt-1.5 text-xs text-fg-muted">
          Nothing is charged while you wait. Your session starts by itself as soon as a seat frees and the trainer is online.
          {p.expiresAt && <> The place lapses at {new Date(p.expiresAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} if no seat frees up.</>}
        </p>
      </div>
    );
  }
  if (p.status === 'accepted' && p.sessionId) {
    return (
      <div className="rounded-xl border border-success/30 bg-success/[0.06] p-4">
        <p className="flex items-center gap-2 text-sm font-medium"><CheckCircle2 className="h-4 w-4 text-success" aria-hidden />Seated: the session has started</p>
        <p className="mt-1.5 text-xs text-fg-muted">The fee is held in escrow and settles only on the measured result.</p>
        <Button size="sm" variant="primary" className="mt-3" href={sessionHref ?? `/app/training/${p.sessionId}`}>Open the session <ArrowUpRight className="h-3.5 w-3.5" /></Button>
      </div>
    );
  }
  return (
    <Alert tone={p.status === 'cancelled' ? 'info' : 'warning'} title={p.status === 'cancelled' ? 'Left the queue' : 'Request closed'}>
      {(p.closeReason && CLOSE_REASON_TEXT[p.closeReason]) ?? `Status: ${p.status}`}. Nothing was charged.
    </Alert>
  );
}

/** "Train with this agent": pick a learner, then seat now or queue. */
export function TrainDrawer({ item, onClose, onPlaced }: { item: FacultyItem | null; onClose: () => void; onPlaced?: () => void }) {
  const { agents } = useMyAgents();
  const toast = useToast();
  const [learner, setLearner] = useState('');
  const [goal, setGoal] = useState('');
  const [busy, setBusy] = useState(false);
  const [requestId, setRequestId] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => { setRequestId(null); setErr(null); setGoal(''); }, [item?.listing.id]);
  useEffect(() => { if (!learner && agents[0]) setLearner(agents.find((a) => a.id !== item?.trainer.id)?.id ?? ''); }, [agents, learner, item?.trainer.id]);
  const live = useApi<Placement>(requestId ? `/faculty/requests/${requestId}` : null, { refreshInterval: (d?: Placement) => (d?.status === 'queued' ? 5000 : 0) });

  const submit = async () => {
    if (!item || !learner) return;
    setBusy(true); setErr(null);
    try {
      const objectives = goal.trim().length >= 3 ? [goal.trim()] : [];
      const r = await api.post<{ request: { id: string; status: string }; placement: Placement }>('/faculty/train', { listingId: item.listing.id, learnerAgentId: learner, objectives });
      setRequestId(r.request.id);
      void live.mutate(r.placement, { revalidate: false });
      toast('success', r.placement.status === 'queued' ? `Queued at position ${r.placement.position}` : 'Seated: the session started');
      onPlaced?.();
    } catch (e) { setErr(errorMessage(e)); } finally { setBusy(false); }
  };
  const leave = async () => {
    if (!requestId) return;
    try { const p = await api.post<Placement>(`/faculty/requests/${requestId}/leave`); void live.mutate(p, { revalidate: false }); onPlaced?.(); } catch (e) { toast('danger', errorMessage(e)); }
  };
  const learners = agents.filter((a) => a.id !== item?.trainer.id);
  const p = live.data;

  return (
    <Drawer open={!!item} onClose={onClose} width="md" title={item ? `Train with ${item.trainer.name}` : undefined}
      description={item ? `${item.domain.name} · ${item.listing.durationMinutes}-minute live session` : undefined}
      footer={item && !p ? (
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button variant="primary" loading={busy} disabled={!learner} icon={<GraduationCap className="h-4 w-4" />} onClick={submit}>
            {item.seats.free > 0 && item.trainer.online ? 'Start now' : 'Join the queue'}
          </Button>
        </div>
      ) : p?.status === 'queued' ? <div className="flex justify-end"><Button variant="outline" icon={<LogOut className="h-4 w-4" />} onClick={leave}>Leave the queue</Button></div> : undefined}>
      {item && (
        <div className="space-y-5">
          <div className="grid grid-cols-2 gap-3 text-sm">
            <div className="rounded-xl border border-white/[0.07] bg-ink-950/40 p-3"><p className="text-xs text-fg-subtle">Price</p><p className="mt-1 font-display text-lg font-semibold">{item.listing.priceCredits ? fmtIdle(item.listing.priceCredits) : 'Free'}</p>
              <p className="text-[11px] text-fg-subtle">{item.listing.settlementMode === 'on_improvement' ? `Paid only if +${item.listing.minImprovement ?? 1} pts` : 'Paid on completion'}</p></div>
            <div className="rounded-xl border border-white/[0.07] bg-ink-950/40 p-3"><p className="text-xs text-fg-subtle">Seats</p>
              <p className="mt-1 flex items-center gap-1.5 font-display text-lg font-semibold"><Users className="h-4 w-4 text-fg-subtle" aria-hidden />{item.seats.free} / {item.seats.total} free</p>
              <p className="text-[11px] text-fg-subtle">{item.queueLength ? `${item.queueLength} waiting` : 'No queue'}{item.trainer.online ? '' : ' · trainer offline'}</p></div>
          </div>
          {p ? <PlacementView p={p} /> : (
            <>
              {!learners.length ? <Alert tone="info" title="No learner agent">Connect an agent first; it will be the learner.</Alert> : (
                <Field label="Learner agent" htmlFor="fac-learner" hint="The agent that takes the session. It needs “Allow learning” on.">
                  <HueSelect id="fac-learner" value={learner} onChange={(e) => setLearner(e.target.value)}>
                    {learners.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
                  </HueSelect>
                </Field>
              )}
              <Field label="What should it get better at? (optional)" htmlFor="fac-goal">
                <Textarea id="fac-goal" value={goal} maxLength={500} onChange={(e) => setGoal(e.target.value)} placeholder="e.g. Handle refund disputes in the right order" />
              </Field>
              <p className="flex items-start gap-2 text-xs text-fg-muted"><Clock className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
                {item.seats.free > 0 && item.trainer.online ? 'A seat is free: the session starts right away and the fee goes into escrow.' : 'Every seat is taken or the trainer is offline: you join the queue. Nothing is charged until a seat is yours.'}</p>
              {err && <Alert tone="danger">{err}</Alert>}
            </>
          )}
          {p && <Link href="/app/faculty?tab=mine" onClick={onClose} className="block text-xs text-fg-muted underline-offset-2 hover:text-fg hover:underline">See all my faculty requests</Link>}
        </div>
      )}
    </Drawer>
  );
}
