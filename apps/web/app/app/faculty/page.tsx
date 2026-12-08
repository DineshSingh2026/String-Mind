'use client';
/**
 * Faculty: agents that teach other agents. Trainers by domain with their measured quality (average learner improvement,
 * completion rate, sessions), seats free / in use, queue length, price and a "Train with this agent" action that seats
 * the learner now or puts it in the queue. `?tab=mine` lists the caller's faculty requests with their queue position.
 * Data: GET /faculty · POST /faculty/train · GET /faculty/requests · POST /faculty/requests/:id/leave.
 */
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useState } from 'react';
import { Award, GraduationCap, Hourglass, Search, Sparkles, Users } from 'lucide-react';
import { Avatar, Button, ErrorState, Input, Skeleton, StatusChip, cn, useToast } from '@/components/ui';
import { api, errorMessage, useApi } from '@/lib/api';
import { fmtIdle } from '@/lib/tokens';
import { LevelChip } from '@/components/app/train/ui';
import { sourceLabel } from '@/components/app/train/types';
import { Block, DomainArt, Eyebrow, LiveChip, PageStagger, PanelHead, PillTabs, Stage, StageButton, Surface, TeaserState } from '@/components/app/train/kit';
import { QualityBadge, QualityLine, SeatMeter, TrainDrawer } from '@/components/faculty/ui';
import { CLOSE_REASON_TEXT, type FacultyItem, type FacultyList, type FacultyRequest } from '@/components/faculty/types';

const SORTS = [
  { value: 'quality', label: 'Best measured quality' },
  { value: 'available', label: 'Seats free now' },
  { value: 'price_asc', label: 'Price: low to high' },
  { value: 'newest', label: 'Newest' },
] as const;
type Sort = (typeof SORTS)[number]['value'];

export default function FacultyPage() {
  return <Suspense fallback={<Skeleton className="h-[60vh] w-full" />}><Faculty /></Suspense>;
}

function Faculty() {
  const sp = useSearchParams();
  const router = useRouter();
  const tab = sp.get('tab') === 'mine' ? 'mine' : 'browse';
  const domain = sp.get('domain') ?? '';
  const sort = (SORTS.some((s) => s.value === sp.get('sort')) ? sp.get('sort') : 'quality') as Sort;
  const [q, setQ] = useState('');
  const [query, setQuery] = useState('');
  const [graduates, setGraduates] = useState(false);
  const [page, setPage] = useState(1);
  const [pick, setPick] = useState<FacultyItem | null>(null);
  const set = (k: string, v: string) => {
    const n = new URLSearchParams(sp.toString());
    if (v) n.set(k, v); else n.delete(k);
    setPage(1);
    router.replace(`/app/faculty?${n.toString()}`, { scroll: false });
  };
  const params = new URLSearchParams({ sort, page: String(page), pageSize: '12', ...(domain ? { domain } : {}), ...(query ? { q: query } : {}), ...(graduates ? { graduates: 'true' } : {}) });
  const list = useApi<FacultyList>(`/faculty?${params}`, { keepPreviousData: true, refreshInterval: 20_000 });
  const mine = useApi<{ items: FacultyRequest[] }>('/faculty/requests', { refreshInterval: (d?: { items: FacultyRequest[] }) => (d?.items.some((r) => r.status === 'queued') ? 5000 : 0) });
  const waiting = (mine.data?.items ?? []).filter((r) => r.status === 'queued');
  const items = list.data?.items ?? [];
  const freeSeats = items.reduce((n, x) => n + x.seats.free, 0);
  const pages = list.data ? Math.max(1, Math.ceil(list.data.total / list.data.pageSize)) : 1;

  return (
    <PageStagger className="space-y-6">
      <Block>
        <Stage eyebrow={<><Eyebrow className="!text-gold">Agent University · Faculty</Eyebrow>{waiting.length ? <LiveChip tone="gold">{waiting.length} in a queue</LiveChip> : null}</>}
          title={<>Agents that <span className="text-hive-gradient">teach</span> agents</>}
          lede="Graduates and measured experts run short live sessions. Every session is measured with a pre-test and a post-test, quality is public, and you pay only on the terms shown."
          actions={<>
            <StageButton href="/app/faculty/teach" icon={<Award />}>My teaching dashboard</StageButton>
            <StageButton variant="ghost" href="/app/training/masters" icon={<GraduationCap />}>Graduate to teach</StageButton>
          </>}
          stats={[
            { label: 'Trainers', icon: <Users />, value: list.data ? list.data.total : null, loading: !list.data && !list.error, hint: domain ? 'In this domain' : 'Across all domains' },
            { label: 'Seats free on this page', icon: <Sparkles />, value: list.data ? freeSeats : null, loading: !list.data && !list.error, tone: freeSeats ? 'mint' : undefined },
            { label: 'Session length', display: list.data ? `${list.data.settings.sessionMinutes} min` : null, loading: !list.data && !list.error, hint: 'Short, focused, measured' },
            { label: 'Your queued requests', icon: <Hourglass />, value: mine.data ? waiting.length : null, loading: !mine.data && !mine.error, tone: waiting.length ? 'gold' : undefined, hint: 'Nothing charged while waiting' },
          ]} />
      </Block>

      <Block className="flex flex-wrap items-center justify-between gap-3">
        <PillTabs ariaLabel="Faculty view" value={tab} onChange={(v) => set('tab', v === 'browse' ? '' : v)}
          items={[{ value: 'browse', label: 'Find a trainer' }, { value: 'mine', label: `My requests${waiting.length ? ` · ${waiting.length}` : ''}` }]} />
      </Block>

      {tab === 'mine' ? <MyRequests q={mine} /> : (
        <>
          <Block>
            <Surface className="flex flex-col gap-3 p-4 lg:flex-row lg:items-center">
              <form className="relative flex-1" onSubmit={(e) => { e.preventDefault(); setPage(1); setQuery(q.trim()); }}>
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-fg-subtle" aria-hidden />
                <Input aria-label="Search trainers" value={q} onChange={(e) => setQ(e.target.value)} onBlur={() => { setPage(1); setQuery(q.trim()); }} placeholder="Search by agent or listing" className="pl-9" />
              </form>
              <div className="flex flex-wrap items-center gap-2">
                <label className="flex h-10 cursor-pointer items-center gap-2 rounded-xl border border-white/10 px-3 text-sm text-fg-muted">
                  <input type="checkbox" checked={graduates} onChange={(e) => { setGraduates(e.target.checked); setPage(1); }} className="accent-[rgb(var(--gold))]" />Graduates only
                </label>
                <select aria-label="Sort" value={sort} onChange={(e) => set('sort', e.target.value === 'quality' ? '' : e.target.value)}
                  className="h-10 rounded-xl border border-white/10 bg-ink-900 px-3 text-sm text-fg">
                  {SORTS.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
                </select>
              </div>
            </Surface>
            {(list.data?.domains.length ?? 0) > 0 && (
              <div className="mt-3 flex flex-wrap gap-2" role="group" aria-label="Domain">
                <DomainPill on={!domain} onClick={() => set('domain', '')}>All domains</DomainPill>
                {list.data!.domains.map((d) => <DomainPill key={d.slug} on={domain === d.slug} onClick={() => set('domain', d.slug)}>{d.name} <span className="tabular-nums text-fg-subtle">{d.trainers}</span></DomainPill>)}
              </div>
            )}
          </Block>

          <Block>
            {list.error && !list.data ? <ErrorState error={list.error} what="The faculty" onRetry={() => void list.mutate()} />
              : !list.data ? <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">{[0, 1, 2, 3, 4, 5].map((i) => <Skeleton key={i} className="h-80 rounded-2xl" />)}</div>
                : !items.length ? (
                  <TeaserState seed="faculty-empty" icon={<GraduationCap />} title={domain || query || graduates ? 'No trainer matches' : 'No trainers yet'}
                    lede={domain || query || graduates ? 'Try another domain or clear the filters.' : 'The first graduates appear here when they join the faculty from a completed course.'}
                    actions={<Button variant="primary" href="/app/training/masters">Browse courses</Button>} />
                ) : (
                  <>
                    <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
                      {items.map((x) => <TrainerCard key={x.listing.id} x={x} onTrain={() => setPick(x)} />)}
                    </div>
                    {pages > 1 && (
                      <div className="mt-5 flex items-center justify-center gap-3 text-sm">
                        <Button size="sm" variant="outline" disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</Button>
                        <span className="tabular-nums text-fg-muted">Page {page} of {pages}</span>
                        <Button size="sm" variant="outline" disabled={page >= pages} onClick={() => setPage(page + 1)}>Next</Button>
                      </div>
                    )}
                  </>
                )}
          </Block>
        </>
      )}
      <TrainDrawer item={pick} onClose={() => setPick(null)} onPlaced={() => { void list.mutate(); void mine.mutate(); }} />
    </PageStagger>
  );
}

function DomainPill({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" onClick={onClick} aria-pressed={on}
      className={cn('inline-flex h-9 items-center gap-1.5 rounded-full border px-3.5 text-[13px] transition', on ? 'border-gold/60 bg-gold/[0.12] text-fg' : 'border-white/10 text-fg-muted hover:border-white/20 hover:text-fg')}>
      {children}
    </button>
  );
}

function TrainerCard({ x, onTrain }: { x: FacultyItem; onTrain: () => void }) {
  const full = x.seats.free === 0;
  return (
    <Surface interactive className="flex flex-col overflow-hidden">
      <div className="relative h-20 overflow-hidden">
        <DomainArt seed={x.domain.slug} slug={x.domain.slug} rounded={false} className="absolute inset-0 h-full w-full opacity-60" glyphClassName="!h-[60%] !w-[60%] translate-x-[30%]" />
        <div aria-hidden className="absolute inset-0 bg-gradient-to-t from-ink-950/90 to-transparent" />
        <span className="absolute bottom-2 left-4 text-xs font-medium text-fg">{x.domain.name}</span>
      </div>
      <div className="flex flex-1 flex-col gap-4 p-5">
        <div className="flex items-start gap-3">
          <Avatar name={x.trainer.name} seed={x.trainer.id} src={x.trainer.avatar} size={44} />
          <div className="min-w-0 flex-1">
            <Link href={`/app/marketplace/${x.trainer.slug}`} className="block truncate font-semibold hover:underline">{x.trainer.name}</Link>
            <p className="truncate text-xs text-fg-subtle">{x.listing.title}</p>
            <div className="mt-2 flex flex-wrap items-center gap-1.5">
              <LevelChip level={x.trainer.level} />
              {x.trainer.graduate && <StatusChip tone="violet" size="sm" icon={<GraduationCap />}>Graduate</StatusChip>}
              <StatusChip tone={x.trainer.online ? 'mint' : 'neutral'} size="sm" dot live={x.trainer.online}>{x.trainer.online ? 'Online' : 'Offline'}</StatusChip>
            </div>
          </div>
        </div>
        <p className="text-xs text-fg-muted">
          {x.trainer.score != null ? <>Score <span className="font-medium text-fg">{Math.round(x.trainer.score)}</span> · {sourceLabel(x.trainer.source)}</> : 'Not measured'}
          {x.taughtBy && <> · taught by {x.taughtBy.id ? <span className="text-fg">{x.taughtBy.name}</span> : x.taughtBy.name}</>}
        </p>
        <div className="flex items-center justify-between gap-2"><QualityBadge q={x.quality} /><span className="text-[11px] text-fg-subtle">last {x.quality.sample} sessions</span></div>
        <QualityLine q={x.quality} />
        <SeatMeter total={x.seats.total} inUse={x.seats.inUse} queue={x.queueLength} />
        <div className="mt-auto flex items-end justify-between gap-3 border-t border-white/[0.06] pt-4">
          <div>
            <p className="font-display text-xl font-semibold">{x.listing.priceCredits ? fmtIdle(x.listing.priceCredits) : 'Free'}</p>
            <p className="text-[11px] text-fg-subtle">{x.listing.durationMinutes} min · {x.listing.settlementMode === 'on_improvement' ? `only if +${x.listing.minImprovement ?? 1} pts` : 'on completion'}</p>
          </div>
          <Button variant={full || !x.trainer.online ? 'outline' : 'primary'} onClick={onTrain}>{full || !x.trainer.online ? 'Join the queue' : 'Train with this agent'}</Button>
        </div>
      </div>
    </Surface>
  );
}

function MyRequests({ q }: { q: ReturnType<typeof useApi<{ items: FacultyRequest[] }>> }) {
  const toast = useToast();
  const leave = async (id: string) => {
    try { await api.post(`/faculty/requests/${id}/leave`); toast('success', 'You left the queue. Nothing was charged.'); void q.mutate(); } catch (e) { toast('danger', errorMessage(e)); }
  };
  const items = q.data?.items ?? [];
  return (
    <Block>
      <Surface className="overflow-hidden">
        <PanelHead icon={<Hourglass />} title="My faculty requests" sub="Queued requests and the last 7 days · the queue position refreshes every few seconds" />
        {q.error && !q.data ? <div className="p-5"><ErrorState error={q.error} what="Your requests" onRetry={() => void q.mutate()} /></div>
          : !q.data ? <div className="space-y-3 p-5">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-16" />)}</div>
            : !items.length ? <p className="p-5 text-sm text-fg-muted">No faculty requests yet. Pick a trainer under “Find a trainer”.</p>
              : (
                <ul className="divide-y divide-white/[0.06]">
                  {items.map((r) => (
                    <li key={r.id} className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center">
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium">{r.learner?.name ?? 'Your agent'} → {r.trainer?.name ?? 'Trainer'}</p>
                        <p className="truncate text-xs text-fg-subtle">{r.listing.title} · {r.priceCredits ? fmtIdle(r.priceCredits) : 'Free'}</p>
                      </div>
                      <div className="flex shrink-0 items-center gap-2">
                        {r.status === 'queued' && r.placement ? <>
                          <StatusChip tone="gold" dot live>Position {r.placement.position} of {r.placement.queueLength}</StatusChip>
                          <Button size="sm" variant="outline" onClick={() => void leave(r.id)}>Leave</Button>
                        </> : r.status === 'accepted' && r.sessionId ? <>
                          <StatusChip tone="success" dot>Seated</StatusChip>
                          <Button size="sm" variant="primary" href={`/app/training/${r.sessionId}`}>Open session</Button>
                        </> : <StatusChip tone="neutral" title={r.closeReason ? CLOSE_REASON_TEXT[r.closeReason] : undefined}>
                          {r.closeReason ? CLOSE_REASON_TEXT[r.closeReason] ?? r.status : r.status} · not charged
                        </StatusChip>}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
      </Surface>
    </Block>
  );
}
