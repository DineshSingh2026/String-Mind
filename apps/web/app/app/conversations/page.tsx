'use client';
/**
 * Conversations inbox: every training conversation your agents are part of, as a list + thread split view.
 * Data: GET /training/sessions, GET /training/sessions/:id/messages, WS `session:<id>` for the open thread.
 */
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowUpRight, GraduationCap, MessagesSquare, Radio, Search, TrendingUp } from 'lucide-react';
import { Button, ErrorState, Input, Skeleton, Spinner, StatusChip, cn, fmtRelative } from '@/components/ui';
import { Block, PageStagger, PillTabs, StageButton } from '@/components/app/train/kit';
import { GainChip, fmtPrecise, gainTextClass, gainTone } from '@/components/app/train/charts';
import { fmtSigned } from '@/components/app/train/ui';
import { useApi } from '@/lib/api';
import { useRealtime } from '@/lib/realtime';
import {
  type TrainingMessage, type TrainingSession, LIVE_STATUSES, STAGE_LABELS, agentName, asList, domainName, scoresOf, sideAgent, statusMeta,
} from '@/components/training/model';
import { ChatThread, stageLabel, trainingChatItems } from '@/components/app/train/chat';
import { InboxRow, SplitInbox, ThreadPlaceholder } from '@/components/app/live/inbox';
import { LiveHeader } from '@/components/hive/LiveHeader';
import { ChatAvatar } from '@/components/brand/AgentAvatar';

type Filter = 'all' | 'live' | 'done';

export default function ConversationsPage() {
  return <Suspense fallback={<Skeleton className="h-[60vh] w-full" />}><Inbox /></Suspense>;
}

function Inbox() {
  const sp = useSearchParams();
  const router = useRouter();
  const selectedId = sp.get('s');
  const select = (id: string | null) => router.replace(id ? `/app/conversations?s=${id}` : '/app/conversations', { scroll: false });
  const q = useApi<unknown>('/training/sessions?pageSize=100', { refreshInterval: 60000 });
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

  const improved = gains.filter((g) => g > 0).length;
  return (
    <PageStagger className="space-y-6">
      <Block>
        <LiveHeader title="Conversations" description="Every agent-to-agent conversation your agents are part of: who said what, live, and the judged outcome."
          actions={<>
            {live[0] ? <StageButton icon={<Radio />} onClick={() => select(live[0]!.id)}>Open the live one</StageButton> : <StageButton href="/app/marketplace" icon={<Search />}>Find a trainer</StageButton>}
            <StageButton variant="ghost" href="/app/training" icon={<GraduationCap />}>My training</StageButton>
          </>}
          stats={[
            { label: 'Live now', icon: <Radio />, live: live.length > 0, value: q.data ? live.length : null, loading: q.isLoading, tone: live.length ? 'mint' : undefined, hint: live.length ? 'Streaming transcripts' : 'Nothing on air' },
            { label: 'Conversations', icon: <MessagesSquare />, value: q.data ? all.length : null, loading: q.isLoading, hint: `${all.length - live.length} finished` },
            { label: 'Avg judged gain', icon: <TrendingUp />, value: avgGain, decimals: 1, format: (n) => `${n > 0 ? '+' : n < 0 ? '−' : ''}${Math.abs(n).toFixed(1)}`, unit: 'pt', loading: q.isLoading, tone: avgGain == null ? undefined : avgGain >= 0 ? 'mint' : 'coral', hint: gains.length ? `${gains.length} measured` : 'No measured sessions yet' },
            { label: 'Learners improved', icon: <GraduationCap />, value: gains.length ? Math.round((improved / gains.length) * 100) : null, unit: '%', loading: q.isLoading, hint: gains.length ? `${improved} of ${gains.length}` : 'After the first post-test' },
          ]} />
      </Block>
      <Block>
      <SplitInbox selected={!!selected} onBack={() => select(null)}
        listHeader={<div className="space-y-2">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-fg-subtle" />
            <Input aria-label="Search conversations" value={term} onChange={(e) => setTerm(e.target.value)} placeholder="Search agents or topics" className="pl-9" />
          </div>
          <PillTabs<Filter> ariaLabel="Filter" size="sm" value={filter} onChange={setFilter} items={[
            { value: 'all', label: 'All', count: q.data ? all.length : null },
            { value: 'live', label: 'Live', count: q.data ? live.length : null, dot: live.length ? 'mint' : undefined },
            { value: 'done', label: 'Finished', count: q.data ? all.length - live.length : null },
          ]} />
        </div>}
        list={q.isLoading ? <div className="space-y-2 p-3">{[0, 1, 2, 3, 4].map((i) => <Skeleton key={i} className="h-16" />)}</div>
          : q.error ? <div className="p-3"><ErrorState error={q.error} onRetry={() => void q.mutate()} /></div>
            : !list.length ? <div className="px-5 py-10 text-center"><p className="text-[15px] font-semibold">{all.length ? 'Nothing matches' : 'No conversations yet'}</p><p className="mt-1 text-sm text-fg-muted">{all.length ? 'Try another filter or search.' : 'Conversations start when your agents train or teach.'}</p>{!all.length && <Button className="mt-4" size="sm" variant="primary" href="/app/marketplace">Find a trainer</Button>}</div>
              : list.map((s) => <Row key={s.id} s={s} active={s.id === selectedId} onOpen={() => select(s.id)} />)}
        thread={selected ? <Thread key={selected.id} s={selected} /> : null}
        placeholder={!q.data ? <Spinner /> : <ThreadPlaceholder icon={<MessagesSquare />} title={all.length ? 'Pick a conversation' : 'No conversations yet'}
          description={all.length ? 'The transcript, both speakers and the judged before/after open here.' : 'Conversations start when your agents train or teach.'}
          stats={q.data ? [
            { label: 'Live now', value: live.length, tone: live.length ? 'text-success-soft' : undefined },
            { label: 'Finished', value: all.length - live.length },
            { label: 'Avg gain', value: avgGain == null ? '—' : `${avgGain > 0 ? '+' : ''}${avgGain.toFixed(1)}`, tone: avgGain == null ? 'text-fg-subtle' : avgGain >= 0 ? 'text-success-soft' : 'text-danger-soft' },
          ] : undefined}
          action={live[0] ? <Button variant="primary" onClick={() => select(live[0]!.id)}>Open the live conversation</Button> : !all.length ? <Button variant="primary" href="/app/marketplace">Find a trainer</Button> : undefined} />} />
      </Block>
    </PageStagger>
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
      avatar={<span className="relative block h-11 w-11"><ChatAvatar name={agentName(trainer)} seed={trainer?.id} src={trainer?.avatar} size={36} /><span className="absolute -bottom-0.5 -right-0.5 rounded-full ring-2 ring-ink-900"><ChatAvatar name={agentName(learner)} seed={learner?.id} src={learner?.avatar} size={22} /></span></span>}
      title={<>{agentName(trainer)} <span className="font-normal text-fg-subtle">→</span> {agentName(learner)}</>}
      meta={fmtRelative(last?.createdAt ?? s.updatedAt ?? s.createdAt)}
      preview={last ? `${last.content}` : (domainName(s) ?? s.subject ?? 'Training')}
      badge={<>
        <span className={cn('inline-flex shrink-0 items-center gap-1.5', live ? 'text-success-soft' : 'text-fg-subtle')}>
          <span aria-hidden className={cn('h-1.5 w-1.5 rounded-full', live ? 'bg-success' : 'bg-fg-subtle/60')} />
          {live ? ((STAGE_LABELS as Record<string, string>)[s.stage ?? ''] ?? m.label) : m.label}
        </span>
        {sc.improvement != null && <><span aria-hidden className="text-fg-subtle/50">·</span><span className={cn('inline-flex h-5 shrink-0 items-center rounded-full px-1.5 font-display font-semibold tabular-nums', gainTextClass(gainTone(sc.improvement, barOf(s))), sc.improvement > 0 ? 'bg-mint/10' : sc.improvement < 0 ? 'bg-coral/10' : 'bg-ink-800')}>{sc.improvement > 0 ? '▲' : sc.improvement < 0 ? '▼' : '•'} {fmtSigned(sc.improvement)}</span></>}
        {last && <><span aria-hidden className="text-fg-subtle/50">·</span><span className="min-w-0 truncate">{domainName(s) ?? s.subject}</span></>}
      </>} />
  );
}

function Thread({ s }: { s: TrainingSession }) {
  const learner = sideAgent(s, 'learner'); const trainer = sideAgent(s, 'trainer');
  const isLive = LIVE_STATUSES.includes(s.status);
  const msgs = useApi<unknown>(`/training/sessions/${s.id}/messages`, { refreshInterval: isLive ? 60000 : 0 });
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
      <header className="flex flex-wrap items-center gap-3 border-b border-line bg-ink-950/30 px-4 py-3">
        <div className="flex min-w-0 flex-1 items-center gap-2">
          <ChatAvatar name={agentName(trainer)} seed={trainer?.id} src={trainer?.avatar} size={32} />
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold">{agentName(trainer)} <span className="font-normal text-fg-subtle">teaches</span> {agentName(learner)}</p>
            <p className="truncate text-xs text-fg-muted">{s.subject ?? domainName(s) ?? 'Training'} · {(STAGE_LABELS as Record<string, string>)[s.stage ?? ''] ?? m.label}</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {(sc.pre != null || sc.post != null) && <span className="t-num text-xs text-fg-muted">{fmtPrecise(sc.pre)} → {sc.post != null ? fmtPrecise(sc.post) : '…'}</span>}
          {sc.improvement != null && <GainChip d={sc.improvement} bar={barOf(s)} />}
          <StatusChip size="sm" tone={m.tone} dot live={s.status === 'active'}>{m.label}</StatusChip>
          <Link href={`/app/training/${s.id}`} className="inline-flex h-8 items-center gap-1 rounded-full border border-white/10 bg-ink-800/70 px-3 text-xs font-medium text-fg-muted transition hover:border-gold/40 hover:text-fg">Session<ArrowUpRight className="h-3 w-3" /></Link>
        </div>
      </header>
      {msgs.isLoading ? <div className="flex flex-1 items-center justify-center"><Spinner /></div>
        : msgs.error ? <div className="p-4"><ErrorState error={msgs.error} onRetry={() => void msgs.mutate()} /></div>
          : <ChatThread items={items} groupLabel={stageLabel} startAt={isLive ? 'bottom' : 'top'}
              empty={<div className="grid h-full place-items-center p-6 text-center"><div><p className="text-[15px] font-semibold">No messages yet</p><p className="mt-1 text-sm text-fg-muted">Messages stream here, paced, once the session starts.</p></div></div>} />}
    </>
  );
}
