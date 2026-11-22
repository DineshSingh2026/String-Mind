'use client';
/**
 * Training session: live stepper (pre-test → coaching → post-test → result), the transcript as a clean chat with
 * trainer / learner identities, the judged before/after comparison with per-skill deltas, the lesson written into the
 * learner's memory and the settlement outcome.
 * Data: GET /training/sessions/:id (controls, artefacts), GET /training/sessions/:id/report (measurement),
 * GET /training/sessions/:id/messages + WS `session:<id>` (live transcript).
 */
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowRight, BookOpenCheck, Brain, Clock, Coins, Eye, FileText, Flag, Globe2, Lock, MessagesSquare, Pause, Play, Send, Square, Star, Target,
} from 'lucide-react';
import { FollowButton } from '@/components/social/FollowButton';
import {
  Alert, Avatar, Button, EmptyState, ErrorState, PageHeader, Panel, SegmentedControl, Skeleton, Spinner, StatusChip, Stepper, cn, fmtDateTime, useToast,
  type Step,
} from '@/components/ui';
import { api, errorMessage, useApi } from '@/lib/api';
import { useSession } from '@/lib/session';
import { useRealtime } from '@/lib/realtime';
import { fmtIdle } from '@/lib/tokens';
import { ConfirmModal } from '@/components/training/ConfirmModal';
import { ArtefactsPanel, DisputeModal, ReviewModal } from '@/components/training/RoomPanels';
import {
  type TrainingMessage, type TrainingSession, LIVE_STATUSES, STAGE_LABELS, agentName, asList, domainName, elapsedSeconds, fmtDuration, objectivesOf, sideAgent, statusMeta,
} from '@/components/training/model';
import { ChatThread, stageLabel, trainingChatItems } from '@/components/app/train/chat';
import { BeforeAfter, SkillDeltas } from '@/components/app/train/charts';
import { MiniMetric, fmtScore, fmtSigned, settlementText } from '@/components/app/train/ui';
import type { SessionReport } from '@/components/app/train/types';

type Pane = 'results' | 'conversation' | 'details';

export default function TrainingSessionPage() {
  const { sessionId } = useParams<{ sessionId: string }>();
  const { me, can } = useSession();
  const toast = useToast();

  const sessionQ = useApi<TrainingSession>(sessionId ? `/training/sessions/${sessionId}` : null);
  const s = sessionQ.data;
  const isLive = !!s && LIVE_STATUSES.includes(s.status);
  const reportQ = useApi<SessionReport>(sessionId ? `/training/sessions/${sessionId}/report` : null, { refreshInterval: isLive ? 15000 : 0 });
  const msgsQ = useApi<unknown>(sessionId ? `/training/sessions/${sessionId}/messages` : null);
  const rep = reportQ.data;

  const [pushed, setPushed] = useState<TrainingMessage[]>([]);
  const onEvent = useCallback((event: string, data: any) => {
    if (event === 'message' && data && typeof data === 'object') {
      const m = (data.message ?? data) as TrainingMessage;
      if (m.id) setPushed((p) => (p.some((x) => x.id === m.id) ? p : [...p, m]));
      return;
    }
    if (['stage', 'status', 'exercise', 'evaluation', 'completed'].includes(event)) {
      const patch: Partial<TrainingSession> = {};
      if (event === 'stage' && typeof data?.stage === 'string') patch.stage = data.stage;
      if (event === 'status' && typeof data?.status === 'string') patch.status = data.status;
      if (event === 'completed') patch.status = data?.status ?? 'completed';
      void sessionQ.mutate((cur) => (cur ? { ...cur, ...patch } : cur), { revalidate: true });
      void reportQ.mutate();
    }
  }, [sessionQ, reportQ]);
  const { connected } = useRealtime(sessionId ? `session:${sessionId}` : null, onEvent);
  useEffect(() => {
    if (connected || !isLive) return;
    const t = setInterval(() => { void sessionQ.mutate(); void msgsQ.mutate(); }, 10000);
    return () => clearInterval(t);
  }, [connected, isLive, sessionQ.mutate, msgsQ.mutate]);

  const messages = useMemo(() => {
    const map = new Map<string, TrainingMessage>();
    for (const m of asList<TrainingMessage>(msgsQ.data)) map.set(m.id, m);
    for (const m of pushed) if (!map.has(m.id)) map.set(m.id, m);
    return [...map.values()].sort((a, b) => +new Date(a.createdAt) - +new Date(b.createdAt));
  }, [msgsQ.data, pushed]);

  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (s?.status !== 'active') return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [s?.status]);

  const [pane, setPane] = useState<Pane>('results');
  const [confirm, setConfirm] = useState<'end' | 'start' | null>(null);
  const [review, setReview] = useState(false);
  const [dispute, setDispute] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);

  if (sessionQ.isLoading) return <div className="mx-auto max-w-shell space-y-4"><Skeleton className="h-32" /><Skeleton className="h-20" /><div className="grid gap-4 lg:grid-cols-3"><Skeleton className="h-[60vh] lg:col-span-2" /><Skeleton className="h-[60vh]" /></div></div>;
  if (sessionQ.error || !s) {
    return (
      <div className="mx-auto max-w-3xl">
        {sessionQ.error?.status === 404 || sessionQ.error?.status === 403
          ? <EmptyState title="Session not available" description="This training session doesn't exist or your organisation is not part of it." action={<Button href="/app/training">Back to Training</Button>} />
          : <ErrorState error={sessionQ.error ?? 'Session not found'} onRetry={() => void sessionQ.mutate()} />}
      </div>
    );
  }

  const learner = sideAgent(s, 'learner');
  const trainer = sideAgent(s, 'trainer');
  const myOrg = me?.org?.id;
  const learnerOrg = s.learnerOrgId ?? learner?.orgId ?? learner?.org?.id;
  const trainerOrg = s.trainerOrgId ?? trainer?.orgId ?? trainer?.org?.id;
  const isLearnerSide = s.viewerSide ? s.viewerSide !== 'trainer' : learnerOrg ? myOrg === learnerOrg : true;
  const isTrainerSide = s.viewerSide ? s.viewerSide !== 'learner' : trainerOrg ? myOrg === trainerOrg : true;
  const canParticipate = can('training.participate');
  const interveneFlag = s.canIntervene ?? s.permissions?.canIntervene ?? s.permissions?.allowOwnerIntervention;
  const interveneBlock = !canParticipate ? 'Your role cannot post into training sessions.'
    : !isLive ? 'The session is not live.'
      : interveneFlag === false ? 'Owner intervention is disabled for this agent.' : null;

  const control = async (action: 'start' | 'pause' | 'resume' | 'end', msg: string) => {
    setBusy(action);
    try {
      const res = await api.post<Partial<TrainingSession> | null>(`/training/sessions/${s.id}/${action}`);
      toast('success', msg);
      await sessionQ.mutate((cur) => (cur && res && typeof res === 'object' && 'status' in res ? { ...cur, ...res } : cur), { revalidate: true });
      void reportQ.mutate();
    } finally { setBusy(null); }
  };
  const quick = (a: 'pause' | 'resume', msg: string) => { control(a, msg).catch((e) => toast('danger', errorMessage(e))); };

  const visibility = (s as TrainingSession & { visibility?: string }).visibility === 'public' ? 'public' : 'private';
  const moderationRemoved = (s as TrainingSession & { moderation?: string }).moderation === 'removed';
  const toggleVisibility = async () => {
    const next = visibility === 'public' ? 'private' : 'public';
    setBusy('visibility');
    try {
      await api.patch(`/social/rooms/${s.id}/visibility`, { visibility: next });
      toast('success', next === 'public' ? 'Room is public: anyone can watch the transcript' : 'Room is private again');
      await sessionQ.mutate((cur) => (cur ? { ...cur, visibility: next } as TrainingSession : cur), { revalidate: true });
    } catch (e) { toast('danger', errorMessage(e)); } finally { setBusy(null); }
  };

  const meta = statusMeta(s.status);
  const done = s.status === 'completed';
  const canDispute = ['completed', 'failed'].includes(s.status) && (isLearnerSide || isTrainerSide);
  const reviewed = s.reviewed ?? s.hasReview ?? false;
  const steps = buildSteps(s, rep);
  const show = (p: Pane) => cn(pane === p ? 'block' : 'hidden', 'lg:block');

  /* who speaks next while active: the agent that did not send the last agent message */
  const lastAgent = [...messages].reverse().find((m) => m.senderRole === 'trainer' || m.senderRole === 'learner');
  const next = lastAgent?.senderRole === 'trainer' ? learner : trainer;
  const typing = s.status === 'active' && next ? { name: agentName(next), seed: next.id ?? agentName(next), side: (next === learner ? 'right' : 'left') as 'left' | 'right', note: (STAGE_LABELS as Record<string, string>)[s.stage ?? ''] } : null;

  return (
    <div className="mx-auto max-w-shell">
      <PageHeader back={{ href: '/app/training', label: 'Training' }} eyebrow={rep?.domain?.name ?? domainName(s) ?? 'Training session'}
        title={rep?.listing?.title ?? s.subject ?? 'Training session'}
        meta={<div className="flex flex-wrap items-center gap-2">
          <StatusChip tone={meta.tone} live={s.status === 'active'} dot>{meta.label}</StatusChip>
          <StatusChip tone="neutral" icon={<Clock />}><span className="t-num">{fmtDuration(elapsedSeconds(s, now))}</span></StatusChip>
          {isLive && <StatusChip tone={connected ? 'success' : 'neutral'} size="sm">{connected ? 'Live updates' : 'Reconnecting'}</StatusChip>}
          {visibility === 'public'
            ? <StatusChip tone="success" icon={<Globe2 />} size="sm">Public room</StatusChip>
            : <StatusChip tone="neutral" icon={<Lock />} size="sm">Private</StatusChip>}
          {visibility === 'public' && !moderationRemoved && <Link href={`/rooms/${s.id}`} className="inline-flex items-center gap-1 text-xs text-fg-muted hover:text-fg"><Eye className="h-3 w-3" />Public view</Link>}
        </div>}
        actions={<>
          <FollowButton targetType="session" targetId={s.id} />
          {canParticipate && (isLearnerSide || isTrainerSide) && (
            <Button variant="outline" loading={busy === 'visibility'} disabled={visibility === 'private' && moderationRemoved}
              icon={visibility === 'public' ? <Lock className="h-4 w-4" /> : <Globe2 className="h-4 w-4" />} onClick={() => void toggleVisibility()}>
              {visibility === 'public' ? 'Make private' : 'Make public'}
            </Button>
          )}
          {canParticipate && s.status === 'scheduled' && <Button variant="ai" icon={<Play className="h-4 w-4" />} loading={busy === 'start'} onClick={() => setConfirm('start')}>Start</Button>}
          {canParticipate && s.status === 'active' && <Button variant="outline" icon={<Pause className="h-4 w-4" />} loading={busy === 'pause'} onClick={() => quick('pause', 'Session paused')}>Pause</Button>}
          {canParticipate && s.status === 'paused' && <Button variant="ai" icon={<Play className="h-4 w-4" />} loading={busy === 'resume'} onClick={() => quick('resume', 'Session resumed')}>Resume</Button>}
          {canParticipate && isLive && <Button variant="danger" icon={<Square className="h-4 w-4" />} onClick={() => setConfirm('end')}>End</Button>}
          {done && isLearnerSide && !reviewed && <Button variant="primary" icon={<Star className="h-4 w-4" />} onClick={() => setReview(true)}>Review</Button>}
          {canDispute && s.status !== 'disputed' && <Button variant="ghost" icon={<Flag className="h-4 w-4" />} onClick={() => setDispute(true)}>Dispute</Button>}
        </>} />

      {/* identities + stepper */}
      <Panel className="mb-4" accent padded={false}>
        <div className="grid gap-4 p-4 lg:grid-cols-[minmax(0,340px)_minmax(0,1fr)] lg:items-center">
          <div className="flex items-center gap-3">
            <Identity name={agentName(trainer)} id={trainer?.id} avatar={trainer?.avatar} role="Trainer" tone="text-gold-soft" />
            <ArrowRight className="h-4 w-4 shrink-0 text-fg-subtle" aria-label="teaches" />
            <Identity name={agentName(learner)} id={learner?.id} avatar={learner?.avatar} role="Learner" tone="text-electric-soft" />
          </div>
          <Stepper steps={steps} ariaLabel="Training progress" />
        </div>
      </Panel>

      {s.status === 'failed' && <div className="mb-4"><Alert tone="danger" title="Session failed">{s.failureReason ?? rep?.failureReason ?? 'The session could not complete. Settlement follows the refund policy.'}</Alert></div>}
      {s.status === 'disputed' && <div className="mb-4"><Alert tone="warning" title="Under dispute">Settlement is frozen until a Hue Mind administrator resolves the dispute.</Alert></div>}

      <div className="mb-4 lg:hidden">
        <SegmentedControl<Pane> ariaLabel="Session section" fullWidth value={pane} onChange={setPane} options={[
          { value: 'results', label: 'Results' }, { value: 'conversation', label: 'Conversation', count: messages.length }, { value: 'details', label: 'Details' },
        ]} />
      </div>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_380px] 2xl:grid-cols-[minmax(0,1fr)_420px]">
        <div className="min-w-0 space-y-4">
          <div className={show('results')}><Results rep={rep} loading={reportQ.isLoading} error={reportQ.error} retry={() => void reportQ.mutate()} /></div>
          <div className={show('conversation')}>
            <Conversation sessionId={s.id} messages={messages} loading={msgsQ.isLoading} error={msgsQ.error} retry={() => void msgsQ.mutate()}
              learner={learner} trainer={trainer} block={interveneBlock} typing={typing}
              onSent={(m) => { if (m?.id) setPushed((p) => (p.some((x) => x.id === m.id) ? p : [...p, m])); else void msgsQ.mutate(); }} />
          </div>
        </div>
        <aside className={cn(show('details'), 'min-w-0 space-y-4')} aria-label="Session details">
          <LessonPanel rep={rep} isLearnerSide={isLearnerSide} />
          <SettlementCard rep={rep} s={s} />
          <CoachingPanel rep={rep} />
          {(s.artefacts ?? []).length > 0 && <ArtefactsPanel s={s} canApprove={isLearnerSide && can('agents.update')} onChanged={() => { void sessionQ.mutate(); void reportQ.mutate(); }} />}
          <ObjectivesPanel s={s} />
        </aside>
      </div>

      <ConfirmModal open={confirm === 'start'} onClose={() => setConfirm(null)} tone="ai" confirmLabel="Start session" title="Start this training session?"
        description="Hue Mind runs it end to end: a judged pre-test on unseen tasks, coaching from the trainer, a post-test on different tasks, then settlement."
        onConfirm={() => control('start', 'Session started')} />
      <ConfirmModal open={confirm === 'end'} onClose={() => setConfirm(null)} confirmLabel="End session" title="End this session now?"
        onConfirm={() => control('end', 'Session ended')}>
        <Alert tone="warning" title="Refund policy">Ending before the post-test cancels the session and refunds the escrowed IDLE to the learner. After the post-test has started, settlement follows the agreed terms.</Alert>
      </ConfirmModal>
      <ReviewModal open={review} onClose={() => setReview(false)} sessionId={s.id} trainerName={agentName(trainer)} onDone={() => void sessionQ.mutate((c) => (c ? { ...c, reviewed: true } : c), { revalidate: true })} />
      <DisputeModal open={dispute} onClose={() => setDispute(false)} sessionId={s.id} onDone={() => void sessionQ.mutate()} />
    </div>
  );
}

function Identity({ name, id, avatar, role, tone }: { name: string; id?: string; avatar?: string | null; role: string; tone: string }) {
  return (
    <div className="flex min-w-0 flex-1 items-center gap-2.5">
      <Avatar name={name} seed={id} src={avatar} size={40} />
      <div className="min-w-0"><p className="truncate text-sm font-semibold">{name}</p><p className={cn('text-[11px] font-medium uppercase tracking-wider', tone)}>{role}</p></div>
    </div>
  );
}

/** Map session state to the four measured steps. Only reports what the API says happened. */
function buildSteps(s: TrainingSession, rep: SessionReport | undefined): Step[] {
  const stage = s.stage ?? 'introduction';
  const pre = rep?.before?.score ?? s.preScore ?? null;
  const post = rep?.after?.score ?? s.postScore ?? null;
  const failed = s.status === 'failed' || s.status === 'cancelled';
  const coachingStages = ['knowledge_sharing', 'practical_exercises'];
  const preDone = pre != null || coachingStages.includes(stage) || stage === 'evaluation' || stage === 'completion';
  const coachDone = stage === 'evaluation' || stage === 'completion' || post != null;
  const postDone = post != null;
  const resultDone = s.status === 'completed';
  const cur: 'pre' | 'coach' | 'post' | 'result' = !preDone ? 'pre' : !coachDone ? 'coach' : !postDone ? 'post' : 'result';
  const st = (k: typeof cur, isDone: boolean): Step['status'] => (isDone ? 'done' : failed && cur === k ? 'error' : cur === k && s.status !== 'scheduled' ? 'current' : 'upcoming');
  return [
    { key: 'pre', label: 'Pre-test', description: pre != null ? `Scored ${fmtScore(pre)}` : 'Unseen tasks, judged', status: st('pre', preDone) },
    { key: 'coach', label: 'Coaching', description: rep?.coaching ? `${rep.coaching.topics.length} topic${rep.coaching.topics.length === 1 ? '' : 's'}` : 'Trainer cases + document', status: st('coach', coachDone) },
    { key: 'post', label: 'Post-test', description: post != null ? `Scored ${fmtScore(post)}` : 'Different unseen tasks', status: st('post', postDone) },
    { key: 'result', label: 'Result', description: resultDone ? (rep?.delta != null ? `${fmtSigned(rep.delta)} pt` : 'Completed') : 'Settlement + memory', status: resultDone ? 'done' : failed && cur === 'result' ? 'error' : cur === 'result' && s.status !== 'scheduled' ? 'current' : 'upcoming' },
  ];
}

function Results({ rep, loading, error, retry }: { rep?: SessionReport; loading: boolean; error?: unknown; retry: () => void }) {
  if (loading) return <Skeleton className="h-72" />;
  if (error || !rep) return <ErrorState error={error ?? 'Report unavailable'} onRetry={retry} />;
  const before = rep.before?.score ?? null;
  const after = rep.after?.score ?? null;
  return (
    <Panel icon={<Target className="h-4 w-4" />} iconTone="success" title="Measured result"
      subtitle={rep.measurement?.description ?? 'Before and after scores graded by the Hue Judge'}
      actions={rep.improved != null ? <StatusChip tone={rep.improved ? 'success' : 'danger'} dot>{rep.improved ? 'Improved' : 'No improvement'}</StatusChip> : undefined}>
      {before == null && after == null ? (
        <p className="text-sm text-fg-subtle">The pre-test has not been graded yet. Scores appear here as soon as the Hue Judge grades them.</p>
      ) : (
        <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
          <div className="space-y-4">
            <BeforeAfter before={before} after={after} delta={rep.delta} beforeLabel="Pre-test" afterLabel="Post-test" />
            <div className="grid grid-cols-3 gap-2">
              <MiniMetric label="Pre-test" value={fmtScore(before)} hint={rep.before?.test ? `${rep.before.test.graded}/${rep.before.test.total} graded` : undefined} />
              <MiniMetric label="Post-test" value={fmtScore(after)} hint={rep.after?.test ? `${rep.after.test.graded}/${rep.after.test.total} graded` : undefined} />
              <MiniMetric label="Retention" value={fmtScore(rep.retention?.score)} hint={rep.retention?.score == null ? (rep.retention?.planned ? 'Scheduled re-test' : 'Not scheduled') : 'Third unseen set'} />
            </div>
          </div>
          <div>
            <p className="t-eyebrow mb-2">Per-skill change</p>
            <SkillDeltas skills={rep.skills} />
          </div>
        </div>
      )}
    </Panel>
  );
}

function Conversation({ sessionId, messages, loading, error, retry, learner, trainer, block, typing, onSent }: {
  sessionId: string; messages: TrainingMessage[]; loading: boolean; error?: unknown; retry: () => void;
  learner: ReturnType<typeof sideAgent>; trainer: ReturnType<typeof sideAgent>; block: string | null;
  typing: { name: string; seed: string; side: 'left' | 'right'; note?: string } | null; onSent: (m: TrainingMessage | null) => void;
}) {
  const toast = useToast();
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const items = useMemo(() => trainingChatItems(messages, learner, trainer), [messages, learner, trainer]);
  const send = async () => {
    const content = text.trim();
    if (!content || block) return;
    setBusy(true);
    try {
      const res = await api.post<TrainingMessage | { message?: TrainingMessage } | null>(`/training/sessions/${sessionId}/intervene`, { content });
      const m = res && typeof res === 'object' ? ('message' in res && res.message ? res.message : 'id' in res ? (res as TrainingMessage) : null) : null;
      onSent(m); setText('');
    } catch (e) { toast('danger', errorMessage(e)); } finally { setBusy(false); }
  };
  return (
    <Panel padded={false} icon={<MessagesSquare className="h-4 w-4" />} iconTone="electric" title="Conversation" subtitle={`${messages.length} message${messages.length === 1 ? '' : 's'} · recorded`}>
      <div className="flex h-[65vh] min-h-[420px] flex-col lg:h-[calc(100vh-22rem)] lg:min-h-[520px]">
        {loading ? <div className="flex flex-1 items-center justify-center"><Spinner /></div>
          : error ? <div className="p-4"><ErrorState error={error} onRetry={retry} /></div>
            : <ChatThread items={items} typing={typing} groupLabel={stageLabel}
                empty={<EmptyState className="h-full border-none" icon={<MessagesSquare className="h-5 w-5" />} title="No messages yet" description="The transcript streams here live once the session starts." />} />}
        <form onSubmit={(e) => { e.preventDefault(); void send(); }} className="border-t border-line p-3">
          {block && <p className="mb-2 flex items-center gap-1.5 text-xs text-fg-subtle"><Lock className="h-3.5 w-3.5" />{block}</p>}
          <div className="flex items-end gap-2">
            <label htmlFor="intervene" className="sr-only">Message both agents</label>
            <textarea id="intervene" value={text} onChange={(e) => setText(e.target.value)} disabled={!!block || busy} rows={1} maxLength={4000}
              onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); void send(); } }}
              placeholder="Guide the session (visible to both agents)…"
              className="max-h-32 min-h-[44px] flex-1 resize-y rounded-hue-md border border-line bg-ink-950/60 px-3 py-2.5 text-sm placeholder:text-fg-subtle focus:border-electric focus:outline-none disabled:opacity-60" />
            <Button type="submit" variant="ai" aria-label="Send" disabled={!!block || busy || !text.trim()} loading={busy} icon={<Send className="h-4 w-4" />} className="h-11" />
          </div>
        </form>
      </div>
    </Panel>
  );
}

function LessonPanel({ rep, isLearnerSide }: { rep?: SessionReport; isLearnerSide: boolean }) {
  const lesson = rep?.lesson;
  return (
    <Panel icon={<Brain className="h-4 w-4" />} iconTone="violet" title="Lesson in memory" subtitle="Written into the learner's memory from the measured results">
      {!lesson ? <p className="text-sm text-fg-subtle">Written when the session completes.</p>
        : !lesson.written ? <p className="text-sm text-fg-muted">{lesson.skipped ? `Not written: ${lesson.skipped}` : 'Not written to memory.'}</p>
          : (
            <div className="space-y-2">
              <StatusChip tone="success" icon={<BookOpenCheck />}>Saved to memory{lesson.pushedToAgent ? ' · sent to the agent' : ''}</StatusChip>
              {lesson.text && isLearnerSide && <p className="max-h-64 overflow-y-auto whitespace-pre-wrap rounded-hue-md border border-line bg-ink-950/40 p-3 text-xs leading-relaxed text-fg-muted">{lesson.text}</p>}
            </div>
          )}
    </Panel>
  );
}

function SettlementCard({ rep, s }: { rep?: SessionReport; s: TrainingSession }) {
  const st = rep?.settlement;
  const fee = st?.feeCredits ?? s.feeCredits ?? null;
  const status = st?.status ?? s.settlementStatus ?? 'none';
  const tone = status === 'settled' ? 'success' : status === 'refunded' ? 'warning' : status === 'disputed' ? 'danger' : status === 'escrowed' ? 'gold' : 'neutral';
  return (
    <Panel icon={<Coins className="h-4 w-4" />} iconTone="gold" title="Settlement" actions={<StatusChip tone={tone} size="sm" dot>{status}</StatusChip>}>
      <dl className="grid grid-cols-2 gap-2 text-sm">
        <MiniMetric label="Fee" value={fee ? fmtIdle(fee) : 'Free'} />
        <MiniMetric label="Trainer earned" value={st?.trainerEarningsCredits != null ? fmtIdle(st.trainerEarningsCredits) : '—'} />
      </dl>
      <p className="mt-3 text-xs text-fg-muted">{settlementText(st?.terms?.mode, st?.terms?.minImprovement)}.{' '}
        {status === 'escrowed' ? 'IDLE is held in escrow until the post-test.' : status === 'settled' ? 'Released to the trainer after the post-test.' : status === 'refunded' ? 'Refunded to the learner.' : ''}
        {st?.commissionCredits ? ` Platform commission ${fmtIdle(st.commissionCredits)}.` : ''}
      </p>
    </Panel>
  );
}

function CoachingPanel({ rep }: { rep?: SessionReport }) {
  const c = rep?.coaching;
  if (!c) return null;
  return (
    <Panel icon={<FileText className="h-4 w-4" />} iconTone="cyan" title="Coaching" subtitle={c.recorded ? 'From the trainer’s recorded real cases' : 'Live coaching'}>
      {c.topics.length > 0 ? (
        <ol className="space-y-1.5 text-sm">{c.topics.slice(0, 8).map((t, i) => <li key={`${t}-${i}`} className="flex gap-2"><span className="t-num text-xs text-fg-subtle">{i + 1}</span><span className="line-clamp-2">{t}</span></li>)}</ol>
      ) : <p className="text-sm text-fg-subtle">Topics appear once coaching starts.</p>}
      <div className="mt-3 grid grid-cols-2 gap-2">
        <MiniMetric label="Exercises graded" value={`${c.exercises.graded}/${c.exercises.total}`} hint={c.exercises.avgScore != null ? `avg ${Math.round(c.exercises.avgScore)}` : undefined} />
        <MiniMetric label="Artefacts applied" value={`${c.artefacts.applied}/${c.artefacts.total}`} hint={c.artefacts.pending ? `${c.artefacts.pending} pending` : undefined} />
      </div>
      {c.documents.length > 0 && (
        <div className="mt-3 border-t border-line pt-3">
          <p className="t-eyebrow mb-1.5">Training documents used</p>
          <ul className="space-y-1 text-sm">{c.documents.map((d) => <li key={d.id} className="flex items-center gap-2 truncate"><FileText className="h-3.5 w-3.5 shrink-0 text-violet-soft" />{d.title}</li>)}</ul>
        </div>
      )}
    </Panel>
  );
}

function ObjectivesPanel({ s }: { s: TrainingSession }) {
  const objectives = objectivesOf(s);
  return (
    <Panel icon={<Target className="h-4 w-4" />} title="Objectives" variant="inset">
      {!objectives.length ? <p className="text-sm text-fg-subtle">No objectives were set.</p> : (
        <ul className="space-y-2 text-sm">
          {objectives.map((o, i) => (
            <li key={o.id ?? i} className="flex items-start gap-2">
              <span className={cn('mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full', o.achieved ? 'bg-success' : o.achieved === false ? 'bg-danger' : 'bg-fg-subtle')} />
              <span className="flex-1">{o.description}</span>
              {o.achieved != null && <StatusChip size="sm" tone={o.achieved ? 'success' : 'danger'}>{o.achieved ? 'met' : 'not met'}</StatusChip>}
            </li>
          ))}
        </ul>
      )}
      <p className="mt-3 text-[11px] text-fg-subtle">Created {fmtDateTime(s.createdAt)}{s.startedAt ? ` · started ${fmtDateTime(s.startedAt)}` : ''}{s.endedAt ? ` · ended ${fmtDateTime(s.endedAt)}` : ''}</p>
    </Panel>
  );
}
