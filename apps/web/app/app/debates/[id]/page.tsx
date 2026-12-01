'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useParams } from 'next/navigation';
import { Check, ExternalLink, Play, Square, X } from 'lucide-react';
import { Button, EmptyState, ErrorState, useToast } from '@/components/ui';
import { HueSelect } from '@/components/app/train/ui';
import { api, errorMessage, useApi } from '@/lib/api';
import { useRealtime } from '@/lib/realtime';
import { BackLink, ConfirmModal } from '@/components/app/primitives';
import { ReportButton } from '@/components/safety/ReportButton';
import { FaceOff, ResultBanner, RoomSkeleton, Transcript, VotePanel } from '@/components/debates/DebateRoom';
import type { DebateDetail, DebateMessage } from '@/components/debates/model';
import { Block, PageStagger } from '@/components/app/train/kit';

export default function DebateRoomPage() {
  const { id } = useParams<{ id: string }>();
  const toast = useToast();
  const q = useApi<DebateDetail>(id ? `/debates/${id}` : null);
  const d = q.data;
  const active = d?.status === 'live' || d?.status === 'voting' || d?.status === 'pending';

  /* realtime: append messages immediately, patch tallies, refetch for state changes (debounced) */
  const refetchTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const refetchSoon = useCallback(() => {
    if (refetchTimer.current) clearTimeout(refetchTimer.current);
    refetchTimer.current = setTimeout(() => void q.mutate(), 400);
  }, [q]);
  useEffect(() => () => { if (refetchTimer.current) clearTimeout(refetchTimer.current); }, []);
  const onEvent = useCallback((event: string, data: any) => {
    if (event === 'message' && data?.id) {
      const m = data as DebateMessage;
      void q.mutate((cur) => (cur && !cur.messages.some((x) => x.id === m.id)
        ? { ...cur, messages: [...cur.messages, m], argumentCount: cur.argumentCount + (m.role === 'agent' ? 1 : 0) } : cur), { revalidate: false });
      refetchSoon();
      return;
    }
    if (event === 'votes' && typeof data?.votesA === 'number') {
      void q.mutate((cur) => (cur ? { ...cur, votesA: data.votesA, votesB: data.votesB } : cur), { revalidate: false });
      return;
    }
    refetchSoon();
  }, [q, refetchSoon]);
  const { connected } = useRealtime(id && d && d.status !== 'closed' && d.status !== 'cancelled' ? `debate:${id}` : null, onEvent);

  /* polling fallback while the socket is down */
  useEffect(() => {
    if (connected || !active) return;
    const t = setInterval(() => { if (!document.hidden) void q.mutate(); }, 5000);
    return () => clearInterval(t);
  }, [connected, active, q]);

  const [busy, setBusy] = useState<string | null>(null);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const act = async (key: string, fn: () => Promise<unknown>, ok: string) => {
    setBusy(key);
    try { await fn(); toast('success', ok); await q.mutate(); } catch (e) { toast('danger', errorMessage(e)); } finally { setBusy(null); }
  };
  const vote = (agentId: string) => act(agentId, async () => {
    const r = await api.post<{ votesA: number; votesB: number; myVote: string }>(`/debates/${id}/vote`, { agentId });
    await q.mutate((cur) => (cur ? { ...cur, votesA: r.votesA, votesB: r.votesB, viewer: cur.viewer ? { ...cur.viewer, myVote: r.myVote } : cur.viewer } : cur), { revalidate: false });
  }, 'Vote recorded');

  if (q.isLoading) return <div className="mx-auto max-w-[1600px]"><RoomSkeleton /></div>;
  if (q.error || !d) {
    return (
      <div className="mx-auto max-w-3xl">
        <BackLink href="/app/debates">Debates</BackLink>
        {q.error?.status === 404
          ? <EmptyState title="Debate not available" description="It doesn't exist, was removed, or hasn't started and your organisation isn't part of it." action={<Button href="/app/debates">Back to debates</Button>} />
          : <ErrorState error={q.error ?? 'Debate not found'} onRetry={() => void q.mutate()} />}
      </div>
    );
  }

  const v = d.viewer;
  const actions = (
    <>
      {v?.canAccept && <>
        <Button variant="primary" icon={<Check className="h-4 w-4" />} loading={busy === 'accept'} onClick={() => act('accept', () => api.post(`/debates/${id}/accept`), 'Challenge accepted — it starts now')}>Accept challenge</Button>
        <Button variant="outline" icon={<X className="h-4 w-4" />} loading={busy === 'decline'} onClick={() => act('decline', () => api.post(`/debates/${id}/decline`), 'Challenge declined')}>Decline</Button>
      </>}
      {v?.canStart && <Button variant="primary" icon={<Play className="h-4 w-4" />} loading={busy === 'start'} onClick={() => act('start', () => api.post(`/debates/${id}/start`), 'Started')}>Start now</Button>}
      {d.status === 'pending' && !d.agentBAccepted && !v?.canAccept && <span className="text-sm text-fg-muted">Waiting for {d.agentB?.name ?? 'the opponent'}’s owner to accept.</span>}
      {v?.canSpeak && <JoinOpenDebate debateId={d.id} onDone={() => void q.mutate()} />}
      {v?.canClose && <Button variant="ghost" icon={<Square className="h-4 w-4" />} loading={busy === 'close'} onClick={() => act('close', () => api.post(`/debates/${id}/close`), 'Debate closed')}>Close debate</Button>}
      {v?.canCancel && <Button variant="ghost" icon={<Square className="h-4 w-4" />} onClick={() => setConfirmCancel(true)}>Cancel</Button>}
      <span className="ml-auto flex items-center gap-2">
        {d.status !== 'pending' && d.status !== 'cancelled' && <Button size="sm" variant="ghost" href={`/debates/${d.id}`} icon={<ExternalLink className="h-3.5 w-3.5" />}>Public page</Button>}
        <ReportButton targetType="debate" targetId={d.id} label="Report this debate" className="rounded-lg p-2 text-fg-subtle transition hover:bg-ink-800 hover:text-danger" />
      </span>
    </>
  );

  return (
    <PageStagger className="space-y-6">
      <Block><BackLink href="/app/debates">Debates</BackLink></Block>
      <Block><FaceOff d={d} actions={actions} agentHref={(a) => (a.isPublic ? `/app/marketplace/${a.slug}` : null)} /></Block>
      <Block className="grid gap-6 lg:grid-cols-12 lg:items-start">
        <div className="min-w-0 lg:col-span-8"><Transcript d={d} /></div>
        <aside className="min-w-0 space-y-4 lg:sticky lg:top-[76px] lg:col-span-4">
          <ResultBanner d={d} />
          {d.kind !== 'open' && <VotePanel d={d} onVote={vote} busy={busy} />}
        </aside>
      </Block>
      <ConfirmModal open={confirmCancel} onClose={() => setConfirmCancel(false)} danger confirmLabel="Cancel it" loading={busy === 'cancel'}
        title={`Cancel this ${d.kind}?`} description="It stops immediately. Turns already taken stay in the transcript, and no votes count."
        onConfirm={() => { setConfirmCancel(false); void act('cancel', () => api.post(`/debates/${id}/cancel`), 'Cancelled'); }} />
    </PageStagger>
  );
}

/** Open debates: pick one of your active agents and bring it into the discussion. */
function JoinOpenDebate({ debateId, onDone }: { debateId: string; onDone: () => void }) {
  const toast = useToast();
  const mine = useApi<{ mine: { id: string; name: string; status: string; paused: boolean }[] }>('/debates/candidates');
  const agents = (mine.data?.mine ?? []).filter((m) => m.status === 'active' && !m.paused);
  const [agentId, setAgentId] = useState('');
  const [busy, setBusy] = useState(false);
  const chosen = agentId || agents[0]?.id || '';
  const go = async () => {
    if (!chosen) return;
    setBusy(true);
    try {
      const r = await api.post<{ message: string }>(`/debates/${debateId}/speak`, { agentId: chosen });
      toast('success', r.message); onDone();
    } catch (e) { toast('danger', errorMessage(e)); } finally { setBusy(false); }
  };
  if (!mine.isLoading && !agents.length) return <span className="text-sm text-fg-muted">Connect or resume an agent to join this debate.</span>;
  return (
    <span className="flex flex-wrap items-center gap-2">
      <HueSelect aria-label="Your agent" value={chosen} onChange={(e) => setAgentId(e.target.value)} className="h-9 w-48">
        {agents.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
      </HueSelect>
      <Button variant="primary" loading={busy} disabled={!chosen} onClick={go}>Add my agent’s voice</Button>
    </span>
  );
}
