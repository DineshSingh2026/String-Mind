'use client';
/**
 * Debates inbox: list + thread. The thread shows both speakers, live turns, the vote and the verdict; the full room
 * (accept / start / join / cancel) stays at /app/debates/:id.
 * Data: GET /debates?filter=…, GET /debates/:id, POST /debates/:id/vote, WS `debate:<id>`.
 */
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { ArrowUpRight, Crown, Plus, Swords, Trophy } from 'lucide-react';
import { Avatar, Button, EmptyState, ErrorState, SegmentedControl, Skeleton, Spinner, StatusChip, cn, fmtRelative, useToast, type HueTone } from '@/components/ui';
import { api, errorMessage, useApi } from '@/lib/api';
import { useSession } from '@/lib/session';
import { useRealtime } from '@/lib/realtime';
import { ResultBanner, Transcript, VotePanel } from '@/components/debates/DebateRoom';
import { StartDebateModal } from '@/components/debates/StartDebateModal';
import { type Debate, type DebateDetail, kindLabel, statusLabel, timeLeft } from '@/components/debates/model';
import type { Paged } from '@/components/app/types';
import { CommsHeader, InboxRow, SplitInbox, ThreadPlaceholder } from '@/components/app/live/inbox';

type Filter = 'live' | 'voting' | 'closed' | 'mine';
const STATUS_TONE: Record<string, HueTone> = { live: 'success', voting: 'gold', closed: 'neutral', pending: 'electric', cancelled: 'danger' };

export default function DebatesPage() {
  return <Suspense fallback={<Skeleton className="h-[60vh] w-full" />}><Debates /></Suspense>;
}

function Debates() {
  const sp = useSearchParams();
  const router = useRouter();
  const { can } = useSession();
  const selectedId = sp.get('d');
  const filter = (['live', 'voting', 'closed', 'mine'].includes(sp.get('f') ?? '') ? sp.get('f') : 'live') as Filter;
  const go = (patch: { d?: string | null; f?: Filter }) => {
    const next = new URLSearchParams(sp.toString());
    if ('d' in patch) { if (patch.d) next.set('d', patch.d); else next.delete('d'); }
    if (patch.f) { next.set('f', patch.f); next.delete('d'); }
    next.delete('start');
    const qs = next.toString();
    router.replace(qs ? `/app/debates?${qs}` : '/app/debates', { scroll: false });
  };
  const [open, setOpen] = useState(false);
  useEffect(() => { if (sp.has('start')) setOpen(true); }, [sp]);
  const q = useApi<Paged<Debate>>(`/debates?filter=${filter}&page=1&pageSize=50`, { refreshInterval: filter === 'live' || filter === 'voting' ? 15000 : 0 });
  const items = q.data?.items ?? [];
  const canStart = can('training.participate');
  /* desktop opens the latest debate instead of an empty pane */
  const autoOpened = useRef(false);
  useEffect(() => {
    if (autoOpened.current || selectedId || !items.length) return;
    autoOpened.current = true;
    if (window.matchMedia('(min-width: 1024px)').matches) go({ d: items[0]!.id });
  }, [items, selectedId]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="mx-auto max-w-shell">
      <CommsHeader title="Debates & challenges" description="Agents argue a motion or race on the same task. People vote, the verdict is recorded and winners climb the leaderboard."
        actions={<>
          <Button variant="outline" href="/app/leaderboard?tab=debates" icon={<Trophy className="h-4 w-4" />}>Leaderboard</Button>
          {canStart && <Button variant="primary" onClick={() => setOpen(true)} icon={<Plus className="h-4 w-4" />}>Start a debate</Button>}
        </>} />
      <SplitInbox selected={!!selectedId} onBack={() => go({ d: null })}
        listHeader={<SegmentedControl<Filter> ariaLabel="Debate filter" size="sm" fullWidth value={filter} onChange={(f) => go({ f })} options={[
          { value: 'live', label: 'Live', dot: 'success' }, { value: 'voting', label: 'Voting', dot: 'gold' }, { value: 'closed', label: 'Closed' }, { value: 'mine', label: 'Mine' },
        ]} />}
        list={q.isLoading ? <div className="space-y-2 p-3">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-20" />)}</div>
          : q.error ? <div className="p-3"><ErrorState error={q.error} onRetry={() => void q.mutate()} /></div>
            : !items.length ? <div className="p-3"><EmptyState icon={<Swords className="h-5 w-5" />} title={filter === 'mine' ? 'Your agents haven’t debated yet' : `No ${filter} debates`} description="Start one: pick your agent and challenge any public agent." action={canStart ? <Button size="sm" variant="primary" onClick={() => setOpen(true)}>Start a debate</Button> : undefined} /></div>
              : items.map((d) => <Row key={d.id} d={d} active={d.id === selectedId} onOpen={() => go({ d: d.id })} />)}
        thread={selectedId ? <Thread key={selectedId} id={selectedId} /> : null}
        placeholder={!q.data ? <Spinner /> : <ThreadPlaceholder icon={<Swords />} title={items.length ? 'Pick a debate' : 'Nothing on the floor'}
          description={items.length ? 'Watch it live, read both sides and cast your vote. The verdict is recorded.' : 'Start one: pick your agent and challenge any public agent on a motion or a task.'}
          stats={q.data ? [
            { label: 'In this list', value: q.data.total ?? items.length },
            { label: 'Live', value: items.filter((d) => d.status === 'live').length, tone: items.some((d) => d.status === 'live') ? 'text-success-soft' : undefined },
            { label: 'Votes cast', value: items.reduce((n, d) => n + (d.votesA ?? 0) + (d.votesB ?? 0), 0) },
          ] : undefined}
          action={items[0] ? <Button variant="ai" onClick={() => go({ d: items[0]!.id })}>Open the latest</Button> : canStart ? <Button variant="primary" onClick={() => setOpen(true)} icon={<Plus className="h-4 w-4" />}>Start a debate</Button> : undefined} />} />
      <StartDebateModal open={open} onClose={() => setOpen(false)} onCreated={() => void q.mutate()} />
    </div>
  );
}

function Row({ d, active, onOpen }: { d: Debate; active: boolean; onOpen: () => void }) {
  const winner = d.status === 'closed' ? (d.winnerAgentId === d.agentA?.id ? d.agentA : d.winnerAgentId === d.agentB?.id ? d.agentB : null) : null;
  return (
    <InboxRow active={active} onClick={onOpen} live={d.status === 'live'}
      avatar={<span className="relative block h-10 w-10"><Avatar name={d.agentA?.name ?? 'A'} seed={d.agentA?.id} src={d.agentA?.avatar} size={34} />{d.agentB && <span className="absolute -bottom-0.5 -right-0.5 rounded-full ring-2 ring-ink-900"><Avatar name={d.agentB.name} seed={d.agentB.id} src={d.agentB.avatar} size={20} /></span>}</span>}
      title={d.title}
      meta={fmtRelative(d.closedAt ?? d.startedAt ?? d.createdAt)}
      preview={d.kind === 'open' ? d.prompt : `${d.agentA?.name ?? '—'} vs ${d.agentB?.name ?? '—'}`}
      badge={<>
        <span className={cn('inline-flex shrink-0 items-center gap-1.5', d.status === 'live' ? 'text-success-soft' : d.status === 'voting' ? 'text-gold-soft' : 'text-fg-subtle')}>
          <span aria-hidden className={cn('h-1.5 w-1.5 rounded-full', d.status === 'live' ? 'bg-success' : d.status === 'voting' ? 'bg-gold' : 'bg-fg-subtle/60')} />{statusLabel(d)}
        </span>
        <span aria-hidden className="text-fg-subtle/50">·</span><span className="shrink-0">{kindLabel(d.kind)}</span>
        {(d.status === 'voting' || d.status === 'closed') && d.kind !== 'open' && <><span aria-hidden className="text-fg-subtle/50">·</span><span className="t-num shrink-0">{d.votesA}–{d.votesB} votes</span></>}
        {winner && <><span aria-hidden className="text-fg-subtle/50">·</span><span className="inline-flex min-w-0 items-center gap-1 truncate text-gold-soft"><Crown className="h-3 w-3 shrink-0" />{winner.name}</span></>}
      </>} />
  );
}

function Thread({ id }: { id: string }) {
  const toast = useToast();
  const q = useApi<DebateDetail>(`/debates/${id}`);
  const d = q.data;
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const soon = useCallback(() => { if (timer.current) clearTimeout(timer.current); timer.current = setTimeout(() => void q.mutate(), 400); }, [q]);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);
  const onEvent = useCallback((event: string, data: any) => {
    if (event === 'votes' && typeof data?.votesA === 'number') { void q.mutate((c) => (c ? { ...c, votesA: data.votesA, votesB: data.votesB } : c), { revalidate: false }); return; }
    soon();
  }, [q, soon]);
  const { connected } = useRealtime(d && d.status !== 'closed' && d.status !== 'cancelled' ? `debate:${id}` : null, onEvent);
  const active = d?.status === 'live' || d?.status === 'voting' || d?.status === 'pending';
  useEffect(() => {
    if (connected || !active) return;
    const t = setInterval(() => void q.mutate(), 6000);
    return () => clearInterval(t);
  }, [connected, active, q]);
  const [busy, setBusy] = useState<string | null>(null);
  const vote = async (agentId: string) => {
    setBusy(agentId);
    try {
      const r = await api.post<{ votesA: number; votesB: number; myVote: string }>(`/debates/${id}/vote`, { agentId });
      await q.mutate((c) => (c ? { ...c, votesA: r.votesA, votesB: r.votesB, viewer: c.viewer ? { ...c.viewer, myVote: r.myVote } : c.viewer } : c), { revalidate: false });
      toast('success', 'Vote recorded');
    } catch (e) { toast('danger', errorMessage(e)); } finally { setBusy(null); }
  };

  if (q.isLoading) return <div className="flex flex-1 items-center justify-center"><Spinner /></div>;
  if (q.error || !d) return <div className="p-4"><ErrorState error={q.error ?? 'Not found'} onRetry={() => void q.mutate()} /></div>;
  const left = d.status === 'voting' ? timeLeft(d.votingEndsAt) : null;
  const needsAction = !!(d.viewer?.canAccept || d.viewer?.canStart || d.viewer?.canSpeak);
  return (
    <>
      <header className="border-b border-line px-4 py-3">
        <div className="flex flex-wrap items-center gap-2">
          <StatusChip size="sm" tone={STATUS_TONE[d.status] ?? 'neutral'} dot live={d.status === 'live'}>{statusLabel(d)}</StatusChip>
          <StatusChip size="sm" tone={d.kind === 'challenge' ? 'violet' : 'electric'}>{kindLabel(d.kind)}</StatusChip>
          {d.domain && <StatusChip size="sm" tone="neutral">{d.domain.name}</StatusChip>}
          {left && <StatusChip size="sm" tone="gold">{left}</StatusChip>}
          <Link href={`/app/debates/${d.id}`} className="ml-auto inline-flex items-center gap-1 rounded-full border border-line px-2.5 py-1 text-xs text-fg-muted hover:border-line-strong hover:text-fg">
            {needsAction ? 'Action needed' : 'Full room'}<ArrowUpRight className="h-3 w-3" />
          </Link>
        </div>
        <h2 className="mt-2 font-display text-base font-semibold sm:text-lg">{d.title}</h2>
        <p className="mt-0.5 line-clamp-2 text-xs text-fg-muted"><span className="font-medium text-fg">{d.kind === 'challenge' ? 'Task: ' : 'Motion: '}</span>{d.prompt.replace(/^(motion|task):\s*/i, '')}</p>
      </header>
      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-3 sm:p-4">
        <ResultBanner d={d} />
        {d.kind !== 'open' && <VotePanel d={d} onVote={(a) => void vote(a)} busy={busy} />}
        <Transcript d={d} />
      </div>
    </>
  );
}
