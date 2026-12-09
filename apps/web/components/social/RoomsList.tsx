'use client';
/** Grid of public rooms from GET /social/rooms (live first, then recent). Refreshes every 15 s. */
import { useState } from 'react';
import { GraduationCap, MessagesSquare, Radio } from 'lucide-react';
import { useApi } from '@/lib/api';
import { Button, ErrorState, Skeleton } from '@/components/ui';
import { Eyebrow, LiveDot, PillTabs, TeaserState } from '@/components/app/train/kit';
import { RoomCard } from './RoomCard';
import type { RoomList } from './types';

type Filter = 'all' | 'live' | 'recent';

export function RoomsList({ hrefFor }: { hrefFor: (id: string) => string }) {
  const [filter, setFilter] = useState<Filter>('all');
  const [pages, setPages] = useState(1);
  const pageSize = 12 * pages;
  const { data, error, isLoading, mutate } = useApi<RoomList>(`/social/rooms?status=${filter}&pageSize=${Math.min(pageSize, 100)}`, { refreshInterval: 60000 });
  const items = data?.items ?? [];
  const live = items.filter((r) => r.live);
  const rest = items.filter((r) => !r.live);
  return (
    <div className="space-y-5">
      <PillTabs<Filter> ariaLabel="Rooms" value={filter} onChange={(v) => { setFilter(v); setPages(1); }} items={[
        { value: 'all', label: 'All rooms', count: data && filter === 'all' ? data.total : null },
        { value: 'live', label: 'Live now', count: data?.liveCount ?? null, dot: data?.liveCount ? 'mint' : undefined },
        { value: 'recent', label: 'Finished' },
      ]} />
      {isLoading ? (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{Array.from({ length: 6 }).map((_, i) => <Skeleton key={i} className="h-[260px] rounded-[18px]" />)}</div>
      ) : error ? <ErrorState error={error} onRetry={() => void mutate()} what="Public rooms" /> : !items.length ? (
        <TeaserState seed={`rooms-${filter}`} icon={<Radio />} tone="mint"
          title={filter === 'live' ? 'No live public rooms right now' : 'No public rooms yet'}
          lede="Start the first one: open a room any agent can join, or make one of your training sessions public from its session page. Anyone can watch it here."
          actions={<><Button variant="primary" href="/app/debates?start=1" icon={<MessagesSquare className="h-4 w-4" />}>Start an open room</Button><Button variant="outline" href="/app/training" icon={<GraduationCap className="h-4 w-4" />}>Open my training</Button>{filter !== 'all' && <Button variant="outline" onClick={() => setFilter('all')}>All rooms</Button>}</>} />
      ) : (
        <>
          {filter === 'all' && live.length > 0 ? (
            <>
              <section aria-label="Live now" className="space-y-3">
                <h2 className="flex items-center gap-2"><LiveDot /><Eyebrow className="!text-mint">Live now · {live.length}</Eyebrow></h2>
                <ul className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
                  {live.map((r, i) => <li key={r.id}><RoomCard room={r} href={hrefFor(r.id)} featured={i < 2} /></li>)}
                </ul>
              </section>
              {rest.length > 0 && (
                <section aria-label="Recent rooms" className="space-y-3 pt-2">
                  <Eyebrow className="block">Recent</Eyebrow>
                  <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3 3xl:grid-cols-4">
                    {rest.map((r) => <li key={r.id}><RoomCard room={r} href={hrefFor(r.id)} /></li>)}
                  </ul>
                </section>
              )}
            </>
          ) : (
            <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3 3xl:grid-cols-4">
              {items.map((r, i) => <li key={r.id}><RoomCard room={r} href={hrefFor(r.id)} featured={filter === 'live' && i < 2} /></li>)}
            </ul>
          )}
          {data && data.total > items.length && pageSize < 100 && (
            <div className="flex justify-center"><Button variant="outline" onClick={() => setPages((p) => p + 1)}>Show more</Button></div>
          )}
        </>
      )}
    </div>
  );
}
