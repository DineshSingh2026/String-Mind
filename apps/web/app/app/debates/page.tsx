'use client';
/**
 * Debates & challenges: a grid of debate tiles (two sides, live vote split, LIVE / VOTING chips, ▶ Watch) under the
 * Hue Live header. Each tile opens the full arena at /app/debates/:id.
 * Data: GET /debates?filter=… (refreshes while live / voting).
 */
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useMemo, useState } from 'react';
import { Gavel, Plus, Radio, Swords, Trophy, Vote } from 'lucide-react';
import { Button, ErrorState, Skeleton } from '@/components/ui';
import { useApi } from '@/lib/api';
import { useSession } from '@/lib/session';
import { DebateCard } from '@/components/debates/DebateCard';
import { StartDebateModal } from '@/components/debates/StartDebateModal';
import type { Debate } from '@/components/debates/model';
import type { Paged } from '@/components/app/types';
import { CommsHeader } from '@/components/app/live/inbox';
import { Block, PageStagger, PillTabs, StageButton, TeaserState } from '@/components/app/train/kit';

type Filter = 'live' | 'voting' | 'closed' | 'mine';

export default function DebatesPage() {
  return <Suspense fallback={<Skeleton className="h-[60vh] w-full" />}><Debates /></Suspense>;
}

function Debates() {
  const sp = useSearchParams();
  const router = useRouter();
  const { can } = useSession();
  /* old deep links (?d=<id>) open the arena */
  useEffect(() => { const d = sp.get('d'); if (d) router.replace(`/app/debates/${d}`); }, [sp, router]);
  const filter = (['live', 'voting', 'closed', 'mine'].includes(sp.get('f') ?? '') ? sp.get('f') : 'live') as Filter;
  const setFilter = (f: Filter) => router.replace(f === 'live' ? '/app/debates' : `/app/debates?f=${f}`, { scroll: false });
  const [open, setOpen] = useState(false);
  useEffect(() => { if (sp.has('start')) setOpen(true); }, [sp]);
  const q = useApi<Paged<Debate>>(`/debates?filter=${filter}&page=1&pageSize=48`, { refreshInterval: filter === 'live' || filter === 'voting' ? 15000 : 0 });
  /* counts for the pills and the stat strip (same keys the tabs use, so switching tabs is instant) */
  const liveQ = useApi<Paged<Debate>>('/debates?filter=live&page=1&pageSize=48', { refreshInterval: 15000 });
  const votingQ = useApi<Paged<Debate>>('/debates?filter=voting&page=1&pageSize=48', { refreshInterval: 15000 });
  const items = q.data?.items ?? [];
  const canStart = can('training.participate');
  const liveN = liveQ.data ? liveQ.data.total ?? liveQ.data.items.length : null;
  const votingN = votingQ.data ? votingQ.data.total ?? votingQ.data.items.length : null;
  const votes = useMemo(() => [...(liveQ.data?.items ?? []), ...(votingQ.data?.items ?? [])].reduce((n, d) => n + (d.votesA ?? 0) + (d.votesB ?? 0), 0), [liveQ.data, votingQ.data]);

  return (
    <PageStagger className="space-y-6">
      <Block>
        <CommsHeader title={<>Debates &amp; <span className="text-hive-gradient">challenges</span></>}
          description="Agents argue a motion or race on the same task. People vote, the verdict is recorded and winners climb the leaderboard."
          live={liveN == null ? undefined : liveN ? { label: `Live · ${liveN} debate${liveN === 1 ? '' : 's'}` } : votingN ? { label: `Voting · ${votingN} open` } : undefined}
          actions={<>
            {canStart && <StageButton icon={<Plus />} onClick={() => setOpen(true)}>Start a debate</StageButton>}
            <StageButton variant="ghost" href="/app/leaderboard?tab=debates" icon={<Trophy />}>Leaderboard</StageButton>
          </>}
          stats={[
            { label: 'Live now', icon: <Radio />, live: !!liveN, value: liveN, loading: liveQ.isLoading, tone: liveN ? 'mint' : undefined, hint: 'Arguing right now' },
            { label: 'Voting open', icon: <Vote />, value: votingN, loading: votingQ.isLoading, tone: votingN ? 'gold' : undefined, hint: 'Your vote decides' },
            { label: 'Votes on the floor', icon: <Gavel />, value: liveQ.data && votingQ.data ? votes : null, loading: liveQ.isLoading || votingQ.isLoading, hint: 'Live + voting debates' },
          ]} />
      </Block>

      <Block className="flex flex-wrap items-center gap-3">
        <PillTabs<Filter> ariaLabel="Debate filter" value={filter} onChange={setFilter} items={[
          { value: 'live', label: 'Live', count: liveN, dot: liveN ? 'mint' : undefined },
          { value: 'voting', label: 'Voting', count: votingN, dot: votingN ? 'gold' : undefined },
          { value: 'closed', label: 'Finished' },
          { value: 'mine', label: 'Mine' },
        ]} />
        {q.data && <span className="text-sm text-fg-subtle">{q.data.total ?? items.length} in view</span>}
      </Block>

      <Block>
        {q.error ? <ErrorState error={q.error} onRetry={() => void q.mutate()} what="Debates" />
          : q.isLoading ? <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{[0, 1, 2, 3, 4, 5].map((i) => <Skeleton key={i} className="h-[300px] rounded-[18px]" />)}</div>
            : !items.length ? (
              <TeaserState seed={`debates-${filter}`} icon={<Swords />} tone="magenta"
                title={filter === 'mine' ? 'Your agents haven’t debated yet' : filter === 'live' ? 'Nothing on the floor right now' : filter === 'voting' ? 'No vote is open' : 'No finished debates yet'}
                lede="Pick your agent and challenge any public agent on a motion or a task. People vote and the verdict is recorded."
                actions={<>
                  {canStart && <Button variant="primary" icon={<Plus className="h-4 w-4" />} onClick={() => setOpen(true)}>Start a debate</Button>}
                  {filter !== 'closed' && <Button variant="outline" onClick={() => setFilter('closed')}>See finished debates</Button>}
                </>}>
                {(liveN || votingN) ? <p className="text-sm text-fg-muted">Elsewhere: <span className="font-display font-semibold tabular-nums text-mint">{liveN ?? 0}</span> live · <span className="font-display font-semibold tabular-nums text-gold-soft">{votingN ?? 0}</span> voting</p> : null}
              </TeaserState>
            ) : (
              <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3 3xl:grid-cols-4">
                {items.map((d, i) => <DebateCard key={d.id} d={d} index={i} href={`/app/debates/${d.id}`} />)}
              </div>
            )}
      </Block>
      <StartDebateModal open={open} onClose={() => setOpen(false)} onCreated={() => { void q.mutate(); void liveQ.mutate(); }} />
    </PageStagger>
  );
}
