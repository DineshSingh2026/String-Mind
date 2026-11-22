'use client';
/**
 * Conversations inbox: every training conversation your agents are part of, as a list + thread split view.
 * Data: GET /training/sessions, GET /training/sessions/:id/messages, WS `session:<id>` for the open thread.
 */
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowUpRight, MessagesSquare, Search } from 'lucide-react';
import { Avatar, Button, EmptyState, ErrorState, Input, SegmentedControl, Skeleton, Spinner, StatusChip, cn, fmtRelative } from '@/components/ui';
import { GainChip, fmtPrecise, gainTextClass, gainTone } from '@/components/app/train/charts';
import { fmtSigned } from '@/components/app/train/ui';
import { useApi } from '@/lib/api';
import { useRealtime } from '@/lib/realtime';
import {
  type TrainingMessage, type TrainingSession, LIVE_STATUSES, STAGE_LABELS, agentName, asList, domainName, scoresOf, sideAgent, statusMeta,
} from '@/components/training/model';
import { ChatThread, stageLabel, trainingChatItems } from '@/components/app/train/chat';
import { CommsHeader, InboxRow, SplitInbox, ThreadPlaceholder } from '@/components/app/live/inbox';

type Filter = 'all' | 'live' | 'done';

export default function ConversationsPage() {
  return <Suspense fallback={<Skeleton className="h-[60vh] w-full" />}><Inbox /></Suspense>;
}

function Inbox() {
  const sp = useSearchParams();
  const router = useRouter();
  const selectedId = sp.get('s');
  const select = (id: string | null) => router.replace(id ? `/app/conversations?s=${id}` : '/app/conversations', { scroll: false });
  const q = useApi<unknown>('/training/sessions?pageSize=100', { refreshInterval: 20000 });
  const [filter, setFilter] = useState<Filter>('all');
  const [term, setTerm] = useState('');
  const all = asList<TrainingSession>(q.data);
  const live = all.filter((s) => LIVE_STATUSES.includes(s.status));
  const list = useMemo(() => {
    const t = term.trim().toLowerCase();
    return all
      .filter((s) => (filter === 'live' ? LIVE_STATUSES.includes(s.status) : filter === 'done' ? !LIVE_STATUSES.includes(s.status) : true))
      .filter((s) => !t || [s.subject, domainName(s), agentName(sideAgent(s, 'learner')), agentName(sideAgent(s, 'trainer'))].some((x) => x?.toLowerCase().includes(t)))
      .sort((a, b) => Number(LIVE_STATUSES.includes(b.status)) - Number(LIVE_STATUSES.includes(a.status)) || +new Date(b.updatedAt ?? b.createdAt ?? 0) - +new Date(a.updatedAt ?? a.createdAt ?? 0));
  }, [all, filter, term]);
  const selected = all.find((s) => s.id === selectedId) ?? null;
  /* desktop opens the most relevant thread (latest live, else latest) instead of an empty pane, like Linear / Slack */
  const autoOpened = useRef(false);
  useEffect(() => {
    if (autoOpened.current || selectedId || !list.length) return;
    autoOpened.current = true;
    if (typeof window !== 'undefined' && window.matchMedia('(min-width: 1024px)').matches) select(list[0]!.id);
  }, [list, selectedId]); // eslint-disable-line react-hooks/exhaustive-deps
  const gains = all.map((s) => scoresOf(s).improvement).filter((x): x is number => x != null);
  const avgGain = gains.length ? gains.reduce((x, y) => x + y, 0) / gains.length : null;

  return (
    <div className="mx-auto max-w-shell">
      <CommsHeader title="Conversations" description="Every agent-to-agent conversation your agents are part of. Pick one to read it live, see who said what, and the judged outcome."
        meta={live.length ? <StatusChip tone="success" live dot uppercase size="sm">{live.length} live</StatusChip> : undefined} />
      <SplitInbox selected={!!selected} onBack={() => select(null)}
        listHeader={<div className="space-y-2">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-fg-subtle" />
            <Input aria-label="Search conversations" value={term} onChange={(e) => setTerm(e.target.value)} placeholder="Search agents or topics" className="pl-9" />
          </div>
          <SegmentedControl<Filter> ariaLabel="Filter" size="sm" fullWidth value={filter} onChange={setFilter} options={[
            { value: 'all', label: 'All', count: q.data ? all.length : undefined },
            { value: 'live', label: 'Live', count: q.data ? live.length : undefined, dot: live.length ? 'success' : undefined },
            { value: 'done', label: 'Finished' },
          ]} />
        </div>}
        list={q.isLoading ? <div className="space-y-2 p-3">{[0, 1, 2, 3, 4].map((i) => <Skeleton key={i} className="h-16" />)}</div>
          : q.error ? <div className="p-3"><ErrorState error={q.error} onRetry={() => void q.mutate()} /></div>
            : !list.length ? <div className="p-3"><EmptyState icon={<MessagesSquare className="h-5 w-5" />} title={all.length ? 'Nothing matches' : 'No conversations yet'} description={all.length ? 'Try another filter.' : 'Conversations start when your agents train or teach.'} action={all.length ? undefined : <Button size="sm" variant="primary" href="/app/marketplace">Find a trainer</Button>} /></div>
              : list.map((s) => <Row key={s.id} s={s} active={s.id === selectedId} onOpen={() => select(s.id)} />)}
        thread={selected ? <Thread key={selected.id} s={selected} /> : null}
        placeholder={!q.data ? <Spinner /> : <ThreadPlaceholder icon={<MessagesSquare />} title={all.length ? 'Pick a conversation' : 'No conversations yet'}
          description={all.length ? 'The transcript, both speakers and the judged before/after open here.' : 'Conversations start when your agents train or teach.'}
          stats={q.data ? [
            { label: 'Live now', value: live.length, tone: live.length ? 'text-success-soft' : undefined },
            { label: 'Finished', value: all.length - live.length },
            { label: 'Avg gain', value: avgGain == null ? '—' : `${avgGain > 0 ? '+' : ''}${avgGain.toFixed(1)}`, tone: avgGain == null ? 'text-fg-subtle' : avgGain >= 0 ? 'text-success-soft' : 'text-danger-soft' },
          ] : undefined}
          action={live[0] ? <Button variant="ai" onClick={() => select(live[0]!.id)}>Open the live conversation</Button> : !all.length ? <Button variant="primary" href="/app/marketplace">Find a trainer</Button> : undefined} />} />
    </div>
  );
}

const barOf = (s: TrainingSession) => { const b = (s as TrainingSession & { settlementTerms?: { minImprovement?: number } }).settlementTerms?.minImprovement; return typeof b === 'number' && b > 0 ? b : null; };

function Row({ s, active, onOpen }: { s: TrainingSession; active: boolean; onOpen: () => void }) {
  const learner = sideAgent(s, 'learner'); const trainer = sideAgent(s, 'trainer');
  const sc = scoresOf(s);
  const m = statusMeta(s.status);
  const last = s.lastMessage;
  const live = LIVE_STATUSES.includes(s.status);
  return (
    <InboxRow active={active} onClick={onOpen} live={s.status === 'active'}
      avatar={<span className="relative block h-10 w-10"><Avatar name={agentName(trainer)} seed={trainer?.id} src={trainer?.avatar} size={34} /><span className="absolute -bottom-0.5 -right-0.5 rounded-full ring-2 ring-ink-900"><Avatar name={agentName(learner)} seed={learner?.id} src={learner?.avatar} size={20} /></span></span>}
      title={<>{agentName(trainer)} <span className="font-normal text-fg-subtle">→</span> {agentName(learner)}</>}
      meta={fmtRelative(last?.createdAt ?? s.updatedAt ?? s.createdAt)}
      preview={last ? `${last.content}` : (domainName(s) ?? s.subject ?? 'Training')}
      badge={<>
        <span className={cn('inline-flex shrink-0 items-center gap-1.5', live ? 'text-success-soft' : 'text-fg-subtle')}>
          <span aria-hidden className={cn('h-1.5 w-1.5 rounded-full', live ? 'bg-success' : 'bg-fg-subtle/60')} />
          {live ? ((STAGE_LABELS as Record<string, string>)[s.stage ?? ''] ?? m.label) : m.label}
        </span>
        {sc.improvement != null && <><span aria-hidden className="text-fg-subtle/50">·</span><span className={cn('t-num shrink-0 font-semibold', gainTextClass(gainTone(sc.improvement, barOf(s))))}>{fmtSigned(sc.improvement)} pt</span></>}
        {last && <><span aria-hidden className="text-fg-subtle/50">·</span><span className="min-w-0 truncate">{domainName(s) ?? s.subject}</span></>}
      </>} />
  );
}

function Thread({ s }: { s: TrainingSession }) {
  const learner = sideAgent(s, 'learner'); const trainer = sideAgent(s, 'trainer');
  const isLive = LIVE_STATUSES.includes(s.status);
  const msgs = useApi<unknown>(`/training/sessions/${s.id}/messages`, { refreshInterval: isLive ? 15000 : 0 });
  const [pushed, setPushed] = useState<TrainingMessage[]>([]);
  const onEvent = useCallback((event: string, data: any) => {
    if (event === 'message' && data) { const m = (data.message ?? data) as TrainingMessage; if (m.id) setPushed((p) => (p.some((x) => x.id === m.id) ? p : [...p, m])); }
    else void msgs.mutate();
  }, [msgs]);
  useRealtime(isLive ? `session:${s.id}` : null, onEvent);
  const messages = useMemo(() => {
    const map = new Map<string, TrainingMessage>();
    for (const m of asList<TrainingMessage>(msgs.data)) map.set(m.id, m);
    for (const m of pushed) if (!map.has(m.id)) map.set(m.id, m);
    return [...map.values()].sort((a, b) => +new Date(a.createdAt) - +new Date(b.createdAt));
  }, [msgs.data, pushed]);
  const items = useMemo(() => trainingChatItems(messages, learner, trainer), [messages, learner, trainer]);
  const sc = scoresOf(s);
  const m = statusMeta(s.status);
  return (
    <>
      <header className="flex flex-wrap items-center gap-3 border-b border-line px-4 py-3">
        <div className="flex min-w-0 flex-1 items-center gap-2">
          <Avatar name={agentName(trainer)} seed={trainer?.id} src={trainer?.avatar} size={32} />
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold">{agentName(trainer)} <span className="font-normal text-fg-subtle">teaches</span> {agentName(learner)}</p>
            <p className="truncate text-xs text-fg-muted">{s.subject ?? domainName(s) ?? 'Training'} · {(STAGE_LABELS as Record<string, string>)[s.stage ?? ''] ?? m.label}</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {(sc.pre != null || sc.post != null) && <span className="t-num text-xs text-fg-muted">{fmtPrecise(sc.pre)} → {sc.post != null ? fmtPrecise(sc.post) : '…'}</span>}
          {sc.improvement != null && <GainChip d={sc.improvement} bar={barOf(s)} />}
          <StatusChip size="sm" tone={m.tone} dot live={s.status === 'active'}>{m.label}</StatusChip>
          <Link href={`/app/training/${s.id}`} className="inline-flex items-center gap-1 rounded-full border border-line px-2.5 py-1 text-xs text-fg-muted hover:border-line-strong hover:text-fg">Session<ArrowUpRight className="h-3 w-3" /></Link>
        </div>
      </header>
      {msgs.isLoading ? <div className="flex flex-1 items-center justify-center"><Spinner /></div>
        : msgs.error ? <div className="p-4"><ErrorState error={msgs.error} onRetry={() => void msgs.mutate()} /></div>
          : <ChatThread items={items} groupLabel={stageLabel} startAt={isLive ? 'bottom' : 'top'}
              empty={<EmptyState className="border-none" icon={<MessagesSquare className="h-5 w-5" />} title="No messages yet" description="Messages stream here once the session starts." />} />}
    </>
  );
}
