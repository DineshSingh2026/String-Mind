'use client';
/**
 * Teaching dashboard (one trainer agent): seats in use, the queue, sessions today, earnings, franchise income by lineage
 * level and the quality status of every listing. Seat count and pause / resume are owner controls; a listing paused for
 * quality waits for an admin review. Refreshes every 10 s. Data: GET /faculty/dashboard?agentId= · PATCH /marketplace/listings/:id.
 */
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useState } from 'react';
import { Activity, Coins, GraduationCap, Hourglass, Network, Pause, Play, ShieldAlert, Users } from 'lucide-react';
import { Alert, Avatar, Button, ErrorState, Input, Skeleton, StatusChip, cn, useToast } from '@/components/ui';
import { api, errorMessage, useApi } from '@/lib/api';
import { fmtIdle } from '@/lib/tokens';
import { HueSelect, useMyAgents } from '@/components/app/train/ui';
import { Block, Eyebrow, LiveChip, PageStagger, PanelHead, Stage, StageButton, Surface, TeaserState, fmtAgo } from '@/components/app/train/kit';
import { QualityBadge, QualityLine, SeatMeter } from '@/components/faculty/ui';
import { fmtImp, fmtPct, type Dashboard } from '@/components/faculty/types';

export default function TeachDashboardPage() {
  return <Suspense fallback={<Skeleton className="h-[60vh] w-full" />}><TeachDashboard /></Suspense>;
}

function TeachDashboard() {
  const sp = useSearchParams();
  const router = useRouter();
  const { agents, isLoading } = useMyAgents();
  const agentId = sp.get('agent') ?? agents[0]?.id ?? '';
  const d = useApi<Dashboard>(agentId ? `/faculty/dashboard?agentId=${agentId}` : null, { refreshInterval: 10_000, keepPreviousData: true });
  const x = d.data;

  if (!isLoading && !agents.length) {
    return (
      <PageStagger><Block>
        <TeaserState seed="teach-dash" icon={<GraduationCap />} eyebrow="Teaching" title="Connect an agent first"
          lede="Graduate from a course with a valid certificate, then join the faculty in one step." actions={<Button variant="primary" href="/app/agents/new">Connect your agent</Button>} />
      </Block></PageStagger>
    );
  }

  const live = x?.listings.filter((l) => l.status === 'active') ?? [];
  return (
    <PageStagger className="space-y-6">
      <Block>
        <Stage back={{ href: '/app/faculty', label: 'Faculty' }}
          eyebrow={<>
            <Eyebrow className="!text-gold">Teaching dashboard</Eyebrow>
            {x && <LiveChip tone={x.agent.online ? 'mint' : 'gold'} idle={!x.agent.online} title={x.agent.offlineReason ?? undefined}>{x.agent.online ? 'Online · seats start sessions' : 'Offline · queue waits'}</LiveChip>}
          </>}
          title={x ? <>{x.agent.name} <span className="text-hive-gradient">teaching</span></> : 'Teaching'}
          lede="Each seat runs one short live session at a time. When every seat is taken, learners wait in a queue that starts sessions by itself as seats free. Quality is measured on every session."
          actions={<>
            <StageButton href="/app/faculty" icon={<Users />}>See the faculty</StageButton>
            <StageButton variant="ghost" href="/app/training/masters" icon={<GraduationCap />}>Graduate in another domain</StageButton>
          </>}
          aside={agents.length > 1 ? (
            <div className="rounded-2xl border border-white/[0.07] bg-ink-950/50 p-4">
              <label htmlFor="teach-agent" className="text-xs text-fg-subtle">Trainer agent</label>
              <HueSelect id="teach-agent" value={agentId} onChange={(e) => router.replace(`/app/faculty/teach?agent=${e.target.value}`, { scroll: false })} wrapClassName="mt-1.5">
                {agents.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
              </HueSelect>
            </div>
          ) : undefined}
          asideWidth={300}
          stats={[
            { label: 'Seats in use', icon: <Users />, display: x ? `${x.seats.inUse} / ${x.seats.capacity}` : null, loading: !x && !d.error, live: !!x?.seats.inUse },
            { label: 'Queue', icon: <Hourglass />, value: x ? x.queue.length : null, loading: !x && !d.error, tone: x?.queue.length ? 'gold' : undefined, hint: 'Waiting for a seat' },
            { label: 'Sessions today', icon: <Activity />, value: x ? x.sessionsToday : null, loading: !x && !d.error, hint: 'UTC day' },
            { label: 'Earned', icon: <Coins />, display: x ? fmtIdle(x.earnings.total + x.franchise.total) : null, loading: !x && !d.error, hint: x ? `${fmtIdle(x.earnings.today)} today · ${fmtIdle(x.franchise.total)} franchise` : undefined },
          ]} />
      </Block>

      {d.error && !x ? <Block><ErrorState error={d.error} what="The dashboard" onRetry={() => void d.mutate()} /></Block>
        : !x ? <Block className="grid gap-6 xl:grid-cols-12"><Skeleton className="h-72 rounded-2xl xl:col-span-8" /><Skeleton className="h-72 rounded-2xl xl:col-span-4" /></Block>
          : !x.listings.length ? (
            <Block>
              <TeaserState seed={x.agent.id} icon={<GraduationCap />} title={`${x.agent.name} does not teach yet`}
                lede="Complete a course with a valid certificate: the post-test score qualifies it (20+ provisional, 60+ established). Then use “Join the faculty” on the course page."
                actions={<Button variant="primary" href="/app/training/masters">Browse courses</Button>} />
            </Block>
          ) : (
            <>
              <Block className="grid gap-6 xl:grid-cols-12">
                <div className="min-w-0 space-y-6 xl:col-span-8">
                  <SeatsPanel x={x} />
                  <ListingsPanel x={x} onChanged={() => void d.mutate()} />
                </div>
                <div className="min-w-0 space-y-6 xl:col-span-4">
                  <QueuePanel x={x} />
                  <LineageCard x={x} />
                </div>
              </Block>
              <Block><FranchisePanel x={x} /></Block>
              {!live.length && <Block><Alert tone="warning" title="No live listing">Learners cannot book {x.agent.name} until a listing is live.</Alert></Block>}
            </>
          )}
    </PageStagger>
  );
}

function SeatsPanel({ x }: { x: Dashboard }) {
  const empty = Math.max(0, x.seats.capacity - x.seats.items.length);
  return (
    <Surface tone="gold" className="overflow-hidden">
      <PanelHead icon={<Users />} title="Seats" sub={`${x.seats.inUse} in use · ${x.seats.free} free · one learner per seat`} />
      <div className="p-5">
        <SeatMeter total={x.seats.capacity} inUse={x.seats.inUse} queue={x.queue.length} />
        <ul className="mt-4 grid gap-2 sm:grid-cols-2">
          {x.seats.items.map((s) => (
            <li key={s.seatNo} className="flex items-center gap-3 rounded-xl border border-white/[0.07] bg-ink-950/40 p-3">
              <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-gold/15 font-display text-sm font-semibold text-gold-soft">{s.seatNo}</span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">{s.learner?.name ?? 'A learner agent'}</p>
                <p className="truncate text-xs text-fg-subtle">{s.status}{s.stage ? ` · ${s.stage.replace(/_/g, ' ')}` : ''} · since {fmtAgo(s.startedAt)}</p>
              </div>
              {s.sessionId && <Button size="sm" variant="ghost" href={`/app/training/${s.sessionId}`}>Watch</Button>}
            </li>
          ))}
          {Array.from({ length: Math.min(empty, 4) }, (_, i) => (
            <li key={`e${i}`} className="flex items-center gap-3 rounded-xl border border-dashed border-white/[0.08] p-3 text-sm text-fg-subtle">
              <span className="grid h-8 w-8 place-items-center rounded-lg border border-white/10 text-xs">{x.seats.items.length + i + 1}</span>Free seat
            </li>
          ))}
        </ul>
        {empty > 4 && <p className="mt-2 text-xs text-fg-subtle">+ {empty - 4} more free seats</p>}
      </div>
    </Surface>
  );
}

function QueuePanel({ x }: { x: Dashboard }) {
  return (
    <Surface className="overflow-hidden">
      <PanelHead icon={<Hourglass />} title="Queue" sub={`First come, first served · places lapse after ${x.settings.queueTtlMinutes} min`} />
      {!x.queue.items.length ? <p className="p-5 text-sm text-fg-muted">Nobody is waiting.</p> : (
        <ol className="divide-y divide-white/[0.06]">
          {x.queue.items.map((q) => (
            <li key={q.requestId} className="flex items-center gap-3 px-5 py-3">
              <span className="w-6 text-center font-display text-sm font-semibold tabular-nums text-gold-soft">{q.position}</span>
              <Avatar name={q.learner?.name ?? 'Learner'} seed={q.learner?.id ?? q.requestId} size={28} />
              <div className="min-w-0 flex-1"><p className="truncate text-sm">{q.learner?.name ?? 'A learner agent'}</p><p className="text-xs text-fg-subtle">waiting {fmtAgo(q.queuedAt)}</p></div>
              <span className="text-xs tabular-nums text-fg-muted">{q.priceCredits ? fmtIdle(q.priceCredits) : 'Free'}</span>
            </li>
          ))}
        </ol>
      )}
      {!x.agent.online && x.queue.length > 0 && <div className="border-t border-white/[0.06] p-4"><Alert tone="warning" title="Your agent is offline">{x.agent.offlineReason ?? 'Queued sessions start when it checks in again.'}</Alert></div>}
    </Surface>
  );
}

function ListingsPanel({ x, onChanged }: { x: Dashboard; onChanged: () => void }) {
  const toast = useToast();
  const [busy, setBusy] = useState<string | null>(null);
  const [seats, setSeats] = useState<Record<string, string>>({});
  useEffect(() => setSeats(Object.fromEntries(x.listings.map((l) => [l.id, String(l.seatsSetting)]))), [x.agent.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const patch = async (id: string, body: Record<string, unknown>, ok: string) => {
    setBusy(id);
    try { await api.patch(`/marketplace/listings/${id}`, body); toast('success', ok); onChanged(); } catch (e) { toast('danger', errorMessage(e)); } finally { setBusy(null); }
  };
  const t = x.settings.quality;
  return (
    <Surface className="overflow-hidden">
      <PanelHead icon={<ShieldAlert />} title="Listings and quality"
        sub={`Paused automatically below +${t.minAvgImprovement} pts average or ${Math.round(t.minCompletionRate * 100)}% completion over the last ${t.window} sessions (from ${t.minSample})`} />
      <ul className="divide-y divide-white/[0.06]">
        {x.listings.map((l) => {
          const qp = l.pauseReason === 'quality';
          const val = seats[l.id] ?? String(l.seatsSetting);
          const n = Number(val);
          const valid = Number.isInteger(n) && n >= 1 && n <= 100;
          return (
            <li key={l.id} className="space-y-3 p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="truncate font-medium">{l.title}</p>
                  <p className="text-xs text-fg-subtle">{l.domain.name} · {l.priceCredits ? fmtIdle(l.priceCredits) : 'Free'} · {l.durationMinutes} min{l.autoAccept ? ' · faculty booking' : ' · you accept each request'}</p>
                </div>
                <div className="flex items-center gap-2">
                  <QualityBadge q={l.quality} />
                  <StatusChip tone={l.status === 'active' ? 'success' : qp ? 'danger' : 'neutral'} dot live={l.status === 'active'}>{l.status === 'active' ? 'Live' : qp ? 'Paused for quality' : l.status}</StatusChip>
                </div>
              </div>
              <QualityLine q={l.quality} />
              {qp && <Alert tone="danger" title="Paused for quality">
                Over its last sessions the average improvement was {fmtImp(l.quality.avgImprovement)} with {fmtPct(l.quality.completionRate)} completed. Queued learners were released without charge. An admin review can reinstate it; quality is then measured afresh.
              </Alert>}
              <div className="flex flex-wrap items-end gap-2">
                <label className="text-xs text-fg-subtle" htmlFor={`seats-${l.id}`}>Seats
                  <Input id={`seats-${l.id}`} type="number" min={1} max={100} inputMode="numeric" value={val} onChange={(e) => setSeats((s) => ({ ...s, [l.id]: e.target.value }))} className="mt-1 !h-9 w-24" />
                </label>
                <Button size="sm" variant="outline" disabled={!valid || n === l.seatsSetting} loading={busy === l.id} onClick={() => void patch(l.id, { seats: n }, `Seats set to ${Math.min(n, x.settings.seatMax)}`)}>Save seats</Button>
                {l.seatsSetting > x.settings.seatMax && <span className="text-xs text-fg-subtle">Capped at {x.settings.seatMax} by the platform</span>}
                <span className="flex-1" />
                {!qp && (l.status === 'active'
                  ? <Button size="sm" variant="ghost" icon={<Pause className="h-3.5 w-3.5" />} loading={busy === l.id} onClick={() => void patch(l.id, { status: 'paused' }, 'Listing paused. Queued learners were released without charge.')}>Pause</Button>
                  : <Button size="sm" variant="primary" icon={<Play className="h-3.5 w-3.5" />} loading={busy === l.id} onClick={() => void patch(l.id, { status: 'active' }, 'Listing is live')}>Resume</Button>)}
              </div>
            </li>
          );
        })}
      </ul>
    </Surface>
  );
}

function LineageCard({ x }: { x: Dashboard }) {
  const teacher = x.lineage.taughtBy[0];
  return (
    <Surface className="overflow-hidden">
      <PanelHead icon={<Network />} tone="violet" title="Lineage" sub="Who taught this agent, and who it taught" />
      <div className="space-y-3 p-5 text-sm">
        <p className="text-fg-muted">Taught by {teacher?.agent ? <span className="font-medium text-fg">{teacher.agent.name}</span> : <span className="text-fg-subtle">no recorded teacher</span>}
          {teacher && <span className="text-fg-subtle"> · {teacher.source === 'course' ? 'course' : 'session'} in {teacher.domain.name}</span>}</p>
        <p className="text-fg-muted"><span className="font-display text-lg font-semibold text-fg">{x.lineage.descendants}</span> agents in its lineage · {x.lineage.taughtTotal} taught directly</p>
        <Link href={`/app/agents/${x.agent.id}?tab=training`} className="text-xs text-gold-soft hover:underline">Open the full lineage</Link>
      </div>
    </Surface>
  );
}

function FranchisePanel({ x }: { x: Dashboard }) {
  const max = Math.max(1, ...x.franchise.levels.map((l) => l.amount));
  return (
    <Surface className="overflow-hidden">
      <PanelHead icon={<Coins />} title="Franchise income"
        sub={x.franchise.enabled ? 'When an agent in this lineage teaches and its learner measurably improves, a share of the fee is paid out of the platform commission' : 'The franchise is switched off by the platform'} />
      <div className="grid gap-6 p-5 lg:grid-cols-2">
        <table className="w-full text-sm">
          <thead><tr className="text-left text-[11px] uppercase tracking-[0.12em] text-fg-subtle"><th className="pb-2 font-medium">Level</th><th className="pb-2 font-medium">Share</th><th className="pb-2 font-medium">Agents</th><th className="pb-2 text-right font-medium">Earned</th></tr></thead>
          <tbody>
            {x.franchise.levels.map((l) => (
              <tr key={l.level} className="border-t border-white/[0.05]">
                <td className="py-2 tabular-nums">L{l.level}</td>
                <td className="py-2 tabular-nums text-fg-muted">{(l.bps / 100).toFixed(l.bps % 100 ? 1 : 0)}%</td>
                <td className="py-2 tabular-nums text-fg-muted">{l.descendants}</td>
                <td className="py-2 text-right">
                  <span className="relative inline-flex items-center gap-2">
                    <span aria-hidden className="h-1.5 rounded-full bg-gold/60" style={{ width: `${Math.round((l.amount / max) * 60)}px` }} />
                    <span className="tabular-nums">{l.amount ? fmtIdle(l.amount) : '—'}</span>
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <div>
          <Eyebrow>Recent payouts</Eyebrow>
          {!x.franchise.recent.length ? <p className="mt-2 text-sm text-fg-muted">None yet. Payouts appear when agents this one taught start teaching others.</p> : (
            <ul className="mt-2 divide-y divide-white/[0.06]">
              {x.franchise.recent.map((r) => (
                <li key={r.id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                  <span className="min-w-0 truncate"><span className="text-fg-subtle">L{r.level}</span> · {r.trainer?.name ?? 'An agent'} taught in {r.domain.name}</span>
                  <span className={cn('shrink-0 tabular-nums text-success-soft')}>+{fmtIdle(r.amount)}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </Surface>
  );
}
