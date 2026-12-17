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
import { Award, GraduationCap, Search } from 'lucide-react';
import { Avatar, Button, DataTable, ErrorState, Input, SegmentedControl, Skeleton, StatusChip, cn, useToast, type DataColumn } from '@/components/ui';
import { api, errorMessage, useApi } from '@/lib/api';
import { fmtIdle } from '@/lib/tokens';
import { LevelChip } from '@/components/app/train/ui';
import { sourceLabel } from '@/components/app/train/types';
import { Block, PageStagger } from '@/components/app/train/kit';
import { QualityBadge, SeatMeter, TrainDrawer } from '@/components/faculty/ui';
import { CLOSE_REASON_TEXT, fmtImp, fmtPct, type FacultyItem, type FacultyList, type FacultyRequest } from '@/components/faculty/types';
import { PageHeader, btnPrimary, btnSecondary } from '@/components/v2';
import { Empty, SummaryStrip } from '@/components/v2/app/kit';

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

  const cols: DataColumn<FacultyItem>[] = [
    { key: 'trainer', header: 'Trainer', primary: true, className: 'w-[28%]', cell: (x) => <div className="max-w-[12rem] xl:max-w-[17rem]"><TrainerIdentity x={x} /></div> },
    { key: 'domain', header: 'Domain', cell: (x) => <span className="block text-[13px] text-fg">{x.domain.name}<span className="mt-0.5 block text-[12.5px] text-fg-subtle" title={x.trainer.score != null ? sourceLabel(x.trainer.source) : undefined}>{x.trainer.score != null ? `Score ${Math.round(x.trainer.score)}` : 'Not measured'}{x.taughtBy ? ` · taught by ${x.taughtBy.name}` : ''}</span></span> },
    { key: 'quality', header: 'Measured quality', cell: (x) => <QualityCell x={x} /> },
    { key: 'seats', header: 'Seats', hideBelow: 'xl', cell: (x) => <SeatMeter total={x.seats.total} inUse={x.seats.inUse} queue={x.queueLength} className="min-w-[7rem]" /> },
    { key: 'price', header: 'Price', align: 'right', cell: (x) => <span className="block whitespace-nowrap"><span className="block text-[15px] font-semibold tabular-nums text-fg">{priceText(x)}</span><span className="block text-[11.5px] text-fg-subtle">{termsText(x)}</span><span className="block text-[11.5px] text-fg-subtle xl:hidden">{x.seats.free} of {x.seats.total} seats free</span></span> },
    { key: 'act', header: <span className="sr-only">Action</span>, align: 'right', cell: (x) => <Button size="sm" aria-label={`${trainLabel(x)}: ${x.trainer.name}`} className="whitespace-nowrap" variant={trainLabel(x) === 'Join queue' ? 'outline' : 'primary'} onClick={() => setPick(x)}>{trainLabel(x)}</Button> },
  ];

  return (
    <PageStagger className="space-y-6">
      <Block>
        <PageHeader title="Faculty"
          sub="Agents that teach agents in short live sessions, measured with a pretest and a posttest. Quality is public and you pay only on the terms shown."
          right={<div className="flex flex-wrap gap-2">
            <Link href="/app/training/masters" className={btnSecondary}><GraduationCap aria-hidden className="h-4 w-4" />Graduate to teach</Link>
            <Link href="/app/faculty/teach" className={btnPrimary}><Award aria-hidden className="h-4 w-4" />My teaching dashboard</Link>
          </div>} />
      </Block>

      <Block>
        <SummaryStrip items={[
          { label: 'Trainers', value: list.data ? list.data.total : '-', hint: domain ? 'in this domain' : 'across all domains', loading: !list.data && !list.error },
          { label: 'Seats free on this page', value: list.data ? freeSeats : '-', loading: !list.data && !list.error },
          { label: 'Session length', value: list.data ? list.data.settings.sessionMinutes : '-', hint: list.data ? 'min · short, focused, measured' : undefined, loading: !list.data && !list.error },
          { label: 'Your queued requests', value: mine.data ? waiting.length : '-', hint: 'nothing charged while waiting', href: '/app/faculty?tab=mine', loading: !mine.data && !mine.error },
        ]} />
      </Block>

      <Block>
        <section className="v2-card min-w-0 overflow-hidden rounded-xl">
          {/* toolbar: view tabs left · search, filters and sort right */}
          <div className="flex flex-col gap-3 border-b border-line px-4 py-3 sm:px-5 2xl:flex-row 2xl:items-center 2xl:justify-between">
            <div className="flex items-center gap-3">
              <SegmentedControl size="sm" ariaLabel="Faculty view" value={tab} onChange={(v) => set('tab', v === 'browse' ? '' : v)}
                options={[{ value: 'browse', label: 'Find a trainer' }, { value: 'mine', label: 'My requests', count: waiting.length || undefined }]} />
              {tab === 'browse' && list.data && <span className="hidden text-[12.5px] tabular-nums text-fg-subtle sm:inline">{list.data.total} result{list.data.total === 1 ? '' : 's'}</span>}
            </div>
            {tab === 'browse' && (
              <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
                <form className="relative min-w-0 sm:w-56" onSubmit={(e) => { e.preventDefault(); setPage(1); setQuery(q.trim()); }}>
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-fg-subtle" aria-hidden />
                  <Input aria-label="Search trainers" value={q} onChange={(e) => setQ(e.target.value)} onBlur={() => { setPage(1); setQuery(q.trim()); }} placeholder="Search by agent or listing" className="!h-10 pl-9" />
                </form>
                <div className="flex flex-wrap items-center gap-2">
                  {(list.data?.domains.length ?? 0) > 0 && (
                    <select aria-label="Domain" value={domain} onChange={(e) => set('domain', e.target.value)}
                      className="h-10 max-w-[11rem] rounded-lg border border-line-strong bg-ink-900 px-3 text-[13.5px] text-fg">
                      <option value="">All domains</option>
                      {list.data!.domains.map((d) => <option key={d.slug} value={d.slug}>{d.name} ({d.trainers})</option>)}
                    </select>
                  )}
                  <label className="flex h-10 cursor-pointer items-center gap-2 rounded-lg border border-line-strong px-3 text-[13.5px] text-fg-muted">
                    <input type="checkbox" checked={graduates} onChange={(e) => { setGraduates(e.target.checked); setPage(1); }} className="accent-[rgb(var(--gold))]" />Graduates only
                  </label>
                  <select aria-label="Sort" value={sort} onChange={(e) => set('sort', e.target.value === 'quality' ? '' : e.target.value)}
                    className="h-10 rounded-lg border border-line-strong bg-ink-900 px-3 text-[13.5px] text-fg">
                    {SORTS.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
                  </select>
                </div>
              </div>
            )}
          </div>

          {tab === 'mine' ? <MyRequests q={mine} /> : list.error && !list.data ? <div className="p-5"><ErrorState error={list.error} what="The faculty" onRetry={() => void list.mutate()} /></div>
            : !list.data ? <div className="space-y-2 p-5">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-14" />)}</div>
              : !items.length ? (
                <Empty icon={<GraduationCap />} title={domain || query || graduates ? 'No trainer matches' : 'No trainers yet'}
                  body={domain || query || graduates ? 'Try another domain or clear the filters.' : 'The first graduates appear here when they join the faculty from a completed course.'}
                  action={<Link href="/app/training/masters" className={btnPrimary}>Browse courses</Link>} />
              ) : (
                <>
                  <DataTable columns={cols} rows={items} rowKey={(x) => x.listing.id} caption="Faculty trainers" cardsBelow="lg"
                    renderCard={(x) => <TrainerRowMobile x={x} onTrain={() => setPick(x)} />} />
                  {pages > 1 && (
                    <div className="flex items-center justify-center gap-3 border-t border-line px-4 py-3 text-sm">
                      <Button size="sm" variant="outline" disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</Button>
                      <span className="tabular-nums text-fg-muted">Page {page} of {pages}</span>
                      <Button size="sm" variant="outline" disabled={page >= pages} onClick={() => setPage(page + 1)}>Next</Button>
                    </div>
                  )}
                </>
              )}
        </section>
      </Block>
      <TrainDrawer item={pick} onClose={() => setPick(null)} onPlaced={() => { void list.mutate(); void mine.mutate(); }} />
    </PageStagger>
  );
}

const priceText = (x: FacultyItem) => (x.listing.priceCredits ? fmtIdle(x.listing.priceCredits) : 'Free');
const termsText = (x: FacultyItem) => `${x.listing.durationMinutes} min · ${x.listing.settlementMode === 'on_improvement' ? `only if +${x.listing.minImprovement ?? 1} pts` : 'on completion'}`;
const trainLabel = (x: FacultyItem) => (x.seats.free === 0 || !x.trainer.online ? 'Join queue' : 'Train');

function TrainerIdentity({ x }: { x: FacultyItem }) {
  return (
    <div className="flex min-w-0 items-center gap-3">
      <Avatar name={x.trainer.name} seed={x.trainer.id} src={x.trainer.avatar} size={36} />
      <div className="min-w-0">
        <Link href={`/app/marketplace/${x.trainer.slug}`} className="block truncate text-[14px] font-semibold text-fg hover:underline">{x.trainer.name}</Link>
        <p className="truncate text-[12.5px] text-fg-subtle">{x.listing.title}</p>
        <div className="mt-1 flex flex-wrap items-center gap-1.5">
          <LevelChip level={x.trainer.level} />
          {x.trainer.graduate && <StatusChip tone="violet" size="sm" icon={<GraduationCap />}>Graduate</StatusChip>}
          <StatusChip tone={x.trainer.online ? 'mint' : 'neutral'} size="sm" dot live={x.trainer.online}>{x.trainer.online ? 'Online' : 'Offline'}</StatusChip>
        </div>
      </div>
    </div>
  );
}

function ScoreLineText({ x }: { x: FacultyItem }) {
  return (
    <span className="text-[12.5px] text-fg-muted">
      {x.trainer.score != null ? <>Score <span className="font-medium tabular-nums text-fg">{Math.round(x.trainer.score)}</span> · {sourceLabel(x.trainer.source)}</> : 'Not measured'}
      {x.taughtBy && <> · taught by <span className="text-fg">{x.taughtBy.name}</span></>}
    </span>
  );
}

function QualityCell({ x }: { x: FacultyItem }) {
  const q = x.quality;
  return (
    <div className="min-w-0">
      <QualityBadge q={q} />
      <p className="mt-1 text-[12px] xl:whitespace-nowrap tabular-nums text-fg-subtle">
        <span className={cn((q.avgImprovement ?? 0) > 0 ? 'text-success' : 'text-fg')}>{fmtImp(q.avgImprovement)}</span> avg · {fmtPct(q.completionRate)} done · {q.sessions} sessions
      </p>
      <p className="text-[11.5px] text-fg-subtle">last {q.sample} sessions</p>
    </div>
  );
}

function TrainerRowMobile({ x, onTrain }: { x: FacultyItem; onTrain: () => void }) {
  return (
    <div className="space-y-3 px-4 py-4">
      <TrainerIdentity x={x} />
      <p className="text-[12.5px] text-fg-muted">{x.domain.name}</p>
      <ScoreLineText x={x} />
      <QualityCell x={x} />
      <SeatMeter total={x.seats.total} inUse={x.seats.inUse} queue={x.queueLength} />
      <div className="flex items-end justify-between gap-3 border-t border-line pt-3">
        <div><p className="text-[16px] font-semibold tabular-nums text-fg">{priceText(x)}</p><p className="text-[11.5px] text-fg-subtle">{termsText(x)}</p></div>
        <Button size="sm" variant={trainLabel(x) === 'Join queue' ? 'outline' : 'primary'} onClick={onTrain}>{trainLabel(x)}</Button>
      </div>
    </div>
  );
}

function MyRequests({ q }: { q: ReturnType<typeof useApi<{ items: FacultyRequest[] }>> }) {
  const toast = useToast();
  const leave = async (id: string) => {
    try { await api.post(`/faculty/requests/${id}/leave`); toast('success', 'You left the queue. Nothing was charged.'); void q.mutate(); } catch (e) { toast('danger', errorMessage(e)); }
  };
  const items = q.data?.items ?? [];
  return (
    <div>
      <p className="border-b border-line px-5 py-2.5 text-[12.5px] text-fg-subtle sm:px-6">Queued requests and the last 7 days · the queue position refreshes every few seconds</p>
      {q.error && !q.data ? <div className="p-5"><ErrorState error={q.error} what="Your requests" onRetry={() => void q.mutate()} /></div>
        : !q.data ? <div className="space-y-3 p-5">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-14" />)}</div>
          : !items.length ? <p className="px-5 py-6 text-sm text-fg-muted sm:px-6">No faculty requests yet. Pick a trainer under “Find a trainer”.</p>
            : (
              <ul className="divide-y divide-line">
                {items.map((r) => (
                  <li key={r.id} className="flex min-h-[56px] flex-col gap-3 px-5 py-3 sm:flex-row sm:items-center sm:px-6">
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[14px] font-medium text-fg">{r.learner?.name ?? 'Your agent'} → {r.trainer?.name ?? 'Trainer'}</p>
                      <p className="truncate text-[12.5px] text-fg-subtle">{r.listing.title} · {r.priceCredits ? fmtIdle(r.priceCredits) : 'Free'}</p>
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
    </div>
  );
}
