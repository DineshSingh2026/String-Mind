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
  Alert, Button, ErrorState, Skeleton, Spinner, StatusChip, cn, fmtDateTime, useToast,
  type HueTone, type Step,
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
import { BeforeAfter, GainChip, SkillDeltas, fmtPrecise } from '@/components/app/train/charts';
import { MiniMetric, fmtSigned, settlementText } from '@/components/app/train/ui';
import type { SessionReport } from '@/components/app/train/types';
import {
  Beam, Block, DeltaPill, DomainArt, Eyebrow, LiveChip, NumberTween, PageStagger, PanelHead, PillTabs, Stage, StageButton, Surface, TeaserState,
} from '@/components/app/train/kit';
import { domainSlugOf } from '@/components/app/train/sessions';
import { ChatAvatar } from '@/components/brand/AgentAvatar';

type Pane = 'results' | 'conversation' | 'details';

export default function TrainingSessionPage() {
  const { sessionId } = useParams<{ sessionId: string }>();
  const { me, can } = useSession();
  const toast = useToast();

  const sessionQ = useApi<TrainingSession>(sessionId ? `/training/sessions/${sessionId}` : null);
  const s = sessionQ.data;
  const isLive = !!s && LIVE_STATUSES.includes(s.status);
  const reportQ = useApi<SessionReport>(sessionId ? `/training/sessions/${sessionId}/report` : null, { refreshInterval: isLive ? 60000 : 0 });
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
    const t = setInterval(() => { if (document.hidden) return; void sessionQ.mutate(); void msgsQ.mutate(); }, 10000);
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

  const [pane, setPane] = useState<Pane>('conversation');
  const [confirm, setConfirm] = useState<'end' | 'start' | null>(null);
  const [review, setReview] = useState(false);
  const [dispute, setDispute] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);

  if (sessionQ.isLoading) return <div className="mx-auto max-w-[1600px] space-y-6"><Skeleton className="h-[320px] rounded-xl" /><div className="grid gap-6 lg:grid-cols-12"><Skeleton className="h-[60vh] lg:col-span-8" /><Skeleton className="h-[60vh] lg:col-span-4" /></div></div>;
  if (sessionQ.error || !s) {
    return (
      <div className="mx-auto max-w-[1600px]">
        {sessionQ.error?.status === 404 || sessionQ.error?.status === 403
          ? <TeaserState seed="session-missing" icon={<Lock />} title="Session not available" lede="This training session doesn't exist or your organisation is not part of it." actions={<Button variant="primary" href="/app/training">Back to Training</Button>} />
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
  const domainSlug = domainSlugOf(s as TrainingSession & { domainSlug?: string }) ?? rep?.domain?.slug ?? null;

  /* who speaks next while active: the agent that did not send the last agent message */
  const lastAgent = [...messages].reverse().find((m) => m.senderRole === 'trainer' || m.senderRole === 'learner');
  const next = lastAgent?.senderRole === 'trainer' ? learner : trainer;
  const typing = s.status === 'active' && next ? { name: agentName(next), seed: next.id ?? agentName(next), side: (next === learner ? 'right' : 'left') as 'left' | 'right', note: (STAGE_LABELS as Record<string, string>)[s.stage ?? ''] } : null;

  return (
    <PageStagger className="space-y-6">
      <Block>
        <Stage back={{ href: '/app/training', label: 'Training' }}
          art={domainSlug ? <DomainArt seed={domainSlug} slug={domainSlug} glyph={false} animated rounded={false} className="h-full w-full" /> : undefined}
          eyebrow={<>
            <Eyebrow className="!text-violet-soft">{rep?.domain?.name ?? domainName(s) ?? 'Training session'}</Eyebrow>
            {s.status === 'active' ? <LiveChip>Live · {stageLabel(s.stage ?? '')}</LiveChip> : <StatusChip tone={meta.tone} dot uppercase size="sm">{meta.label}</StatusChip>}
            <span className="inline-flex h-7 items-center gap-1.5 rounded-full border border-white/10 bg-ink-950/40 px-3 font-mono text-xs tabular-nums text-fg-muted"><Clock className="h-3.5 w-3.5" />{fmtDuration(elapsedSeconds(s, now))}</span>
            {visibility === 'public'
              ? <StatusChip tone="success" icon={<Globe2 />} size="sm">Public room</StatusChip>
              : <StatusChip tone="neutral" icon={<Lock />} size="sm">Private</StatusChip>}
            {isLive && !connected && <StatusChip tone="neutral" size="sm" dot>Reconnecting</StatusChip>}
          </>}
          title={rep?.listing?.title ?? s.subject ?? 'Training session'}
          actions={<>
            {canParticipate && s.status === 'scheduled' && <StageButton icon={<Play />} onClick={() => setConfirm('start')}>Start session</StageButton>}
            {canParticipate && s.status === 'paused' && <StageButton icon={<Play />} onClick={() => quick('resume', 'Session resumed')}>Resume</StageButton>}
            {done && isLearnerSide && !reviewed && <StageButton icon={<Star />} onClick={() => setReview(true)}>Review trainer</StageButton>}
            {canParticipate && s.status === 'active' && <StageButton variant="ghost" icon={<Pause />} onClick={() => quick('pause', 'Session paused')}>Pause</StageButton>}
            {canParticipate && (isLearnerSide || isTrainerSide) && (
              <StageButton variant="ghost" disabled={busy === 'visibility' || (visibility === 'private' && moderationRemoved)}
                icon={visibility === 'public' ? <Lock /> : <Globe2 />} onClick={() => void toggleVisibility()}>
                {visibility === 'public' ? 'Make private' : 'Make public'}
              </StageButton>
            )}
            {visibility === 'public' && !moderationRemoved && <StageButton variant="ghost" href={`/rooms/${s.id}`} icon={<Eye />}>Public view</StageButton>}
            <FollowButton targetType="session" targetId={s.id} />
            {canParticipate && isLive && <Button variant="danger" className="h-12" icon={<Square className="h-4 w-4" />} onClick={() => setConfirm('end')}>End</Button>}
            {canDispute && s.status !== 'disputed' && <Button variant="ghost" className="h-12" icon={<Flag className="h-4 w-4" />} onClick={() => setDispute(true)}>Dispute</Button>}
          </>}
          aside={<Duel rep={rep} s={s} trainer={trainer} learner={learner} coaching={s.status === 'active' && steps[1]?.status === 'current'} />}>
          <DuelSteps steps={steps} live={s.status === 'active'} />
        </Stage>
      </Block>

      {s.status === 'failed' && <Block><Alert tone="danger" title="Session failed">{s.failureReason ?? rep?.failureReason ?? 'The session could not complete. Settlement follows the refund policy.'}</Alert></Block>}
      {s.status === 'disputed' && <Block><Alert tone="warning" title="Under dispute">Settlement is frozen until a Neuralease administrator resolves the dispute.</Alert></Block>}

      <Block className="lg:hidden">
        <PillTabs<Pane> ariaLabel="Session section" value={pane} onChange={setPane} items={[
          { value: 'conversation', label: 'Transcript', count: messages.length }, { value: 'results', label: 'Judge' }, { value: 'details', label: 'Settlement' },
        ]} />
      </Block>

      <Block className="grid gap-6 lg:grid-cols-12 lg:items-start">
        <section aria-label="Conversation" className={cn(show('conversation'), 'min-w-0 lg:col-span-8')}>
          <Conversation sessionId={s.id} messages={messages} loading={msgsQ.isLoading} error={msgsQ.error} retry={() => void msgsQ.mutate()}
            learner={learner} trainer={trainer} block={interveneBlock} typing={typing} startAt={isLive ? 'bottom' : 'top'} live={s.status === 'active'}
            onSent={(m) => { if (m?.id) setPushed((p) => (p.some((x) => x.id === m.id) ? p : [...p, m])); else void msgsQ.mutate(); }} />
        </section>
        <aside aria-label="Results and settlement" className="min-w-0 space-y-6 lg:col-span-4">
          <div className={show('results')}><Results rep={rep} loading={reportQ.isLoading} error={reportQ.error} retry={() => void reportQ.mutate()} /></div>
          <div className={cn(show('details'), 'space-y-6')}>
            <SettlementCard rep={rep} s={s} />
            <LessonPanel rep={rep} isLearnerSide={isLearnerSide} />
            <CoachingPanel rep={rep} />
            <ObjectivesPanel s={s} />
          </div>
        </aside>
      </Block>
      {(s.artefacts ?? []).length > 0 && <Block><ArtefactsPanel s={s} canApprove={isLearnerSide && can('agents.update')} onChanged={() => { void sessionQ.mutate(); void reportQ.mutate(); }} /></Block>}

      <ConfirmModal open={confirm === 'start'} onClose={() => setConfirm(null)} tone="ai" confirmLabel="Start session" title="Start this training session?"
        description="Neuralease runs it end to end: a judged pre-test on unseen tasks, coaching from the trainer, a post-test on different tasks, then settlement."
        onConfirm={() => control('start', 'Session started')} />
      <ConfirmModal open={confirm === 'end'} onClose={() => setConfirm(null)} confirmLabel="End session" title="End this session now?"
        onConfirm={() => control('end', 'Session ended')}>
        <Alert tone="warning" title="Refund policy">Ending before the post-test cancels the session and refunds the escrowed USDC to the learner. After the post-test has started, settlement follows the agreed terms.</Alert>
      </ConfirmModal>
      <ReviewModal open={review} onClose={() => setReview(false)} sessionId={s.id} trainerName={agentName(trainer)} onDone={() => void sessionQ.mutate((c) => (c ? { ...c, reviewed: true } : c), { revalidate: true })} />
      <DisputeModal open={dispute} onClose={() => setDispute(false)} sessionId={s.id} onDone={() => void sessionQ.mutate()} />
    </PageStagger>
  );
}

/** Same S1 panel recipe as the rest of Train / Live: header with tone icon, padded body. */
function Panel({ icon, iconTone = 'gold', title, subtitle, actions, children, padded = true, raised }: {
  icon?: React.ReactNode; iconTone?: HueTone; title: React.ReactNode; subtitle?: React.ReactNode; actions?: React.ReactNode; children: React.ReactNode; padded?: boolean; variant?: string; raised?: boolean;
}) {
  return (
    <Surface tone={raised ? iconTone : undefined} className="overflow-hidden">
      <PanelHead icon={icon} tone={iconTone} title={title} sub={subtitle} action={actions} />
      <div className={padded ? 'p-5' : ''}>{children}</div>
    </Surface>
  );
}

/** Stage aside: trainer and learner facing each other, a spectrum beam that runs while coaching, and the live pre → post delta. */
function Duel({ rep, s, trainer, learner, coaching }: { rep?: SessionReport; s: TrainingSession; trainer: ReturnType<typeof sideAgent>; learner: ReturnType<typeof sideAgent>; coaching: boolean }) {
  const pre = rep?.before?.score ?? s.preScore ?? null;
  const post = rep?.after?.score ?? s.postScore ?? null;
  const d = rep?.delta ?? (pre != null && post != null ? post - pre : null);
  const bar = payoutBarOf(rep, s);
  const live = s.status === 'active';
  return (
    <div className="h-full rounded-2xl border border-white/[0.07] bg-ink-950/50 p-5 backdrop-blur-sm">
      <div className="flex items-center justify-between gap-2">
        <Eyebrow>{live ? 'On air' : 'Session'}</Eyebrow>
        {d != null && <DeltaPill d={d} bar={bar} />}
      </div>
      <div className="mt-5 grid grid-cols-[minmax(0,1fr)_minmax(40px,1fr)_minmax(0,1fr)] items-center gap-2">
        <Side name={agentName(trainer)} id={trainer?.id} avatar={trainer?.avatar} role="Trainer" tone="violet" />
        <div className="relative flex flex-col items-center gap-2">
          <Beam live={coaching || live} className="w-full" />
          <span className="text-[11px] font-medium uppercase tracking-[0.14em] text-fg-subtle">{coaching ? 'Coaching' : live ? 'Testing' : 'teaches'}</span>
        </div>
        <Side name={agentName(learner)} id={learner?.id} avatar={learner?.avatar} role="Learner" tone="mint" />
      </div>
      <div className="mt-5 grid grid-cols-3 gap-px overflow-hidden rounded-xl border border-white/[0.07] bg-white/[0.05] text-center">
        <Score label="Pre-test" value={pre} />
        <Score label="Post-test" value={post} pending={pre != null && post == null} />
        <div className="bg-ink-900/90 px-2 py-3">
          <p className="text-[11px] text-fg-subtle">Change</p>
          <p className={cn('mt-1 font-display text-[22px] font-semibold leading-none tabular-nums', d == null ? 'text-fg-subtle' : d > 0 ? 'text-mint' : d < 0 ? 'text-coral' : 'text-fg')}>
            {d == null ? '—' : <NumberTween value={d} format={(n) => fmtSigned(n)} />}
          </p>
        </div>
      </div>
      <p className="mt-3 text-xs leading-snug text-fg-subtle">
        {pre == null && post == null ? 'The pre-test score lands here as soon as the Neuralease Judge grades it.'
          : `Unseen tasks on both sides, graded by the Neuralease Judge${d != null && bar != null ? ` · ${d >= bar ? 'cleared' : 'below'} the +${bar} pt payout bar` : ''}`}
      </p>
    </div>
  );
}
function Side({ name, id, avatar, role, tone }: { name: string; id?: string; avatar?: string | null; role: string; tone: 'violet' | 'mint' }) {
  return (
    <div className="flex min-w-0 flex-col items-center text-center">
      <span className="relative">
        <span aria-hidden className="absolute -inset-2 rounded-full blur-xl" style={{ background: `rgb(var(--${tone}) / 0.28)` }} />
        <span className="relative block"><ChatAvatar name={name} seed={id} src={avatar} size={64} /></span>
      </span>
      <p className="mt-2 w-full truncate text-sm font-semibold">{name}</p>
      <p className="text-[11px] font-semibold uppercase tracking-[0.14em]" style={{ color: `rgb(var(--${tone}))` }}>{role}</p>
    </div>
  );
}
function Score({ label, value, pending }: { label: string; value: number | null; pending?: boolean }) {
  return (
    <div className="bg-ink-900/90 px-2 py-3">
      <p className="text-[11px] text-fg-subtle">{label}</p>
      <p className="mt-1 font-display text-[22px] font-semibold leading-none tabular-nums text-fg">
        {value != null ? <NumberTween value={value} decimals={1} /> : pending ? <span className="inline-flex gap-1 align-middle"><i className="h-1.5 w-1.5 animate-pulse rounded-full bg-fg-subtle" /><i className="h-1.5 w-1.5 animate-pulse rounded-full bg-fg-subtle [animation-delay:150ms]" /><i className="h-1.5 w-1.5 animate-pulse rounded-full bg-fg-subtle [animation-delay:300ms]" /></span> : <span className="text-fg-subtle">—</span>}
      </p>
    </div>
  );
}

/** Horizontal 4-step progress: done steps filled, the current one pulsing while live. */
function DuelSteps({ steps, live }: { steps: Step[]; live: boolean }) {
  const colors = ['var(--gold)', 'var(--magenta)', 'var(--violet)', 'var(--mint)'];
  return (
    <ol aria-label="Training progress" className="mt-6 grid grid-cols-4 gap-2 sm:gap-3">
      {steps.map((st, i) => {
        const c = colors[i]!; const cur = st.status === 'current'; const ok = st.status === 'done'; const err = st.status === 'error';
        return (
          <li key={st.key} aria-current={cur ? 'step' : undefined} className="min-w-0">
            <div className="relative h-1.5 overflow-hidden rounded-full bg-white/[0.07]">
              <span className={cn('absolute inset-0 origin-left rounded-full transition-transform duration-700', cur && live && 'animate-pulse')}
                style={{ background: err ? 'rgb(var(--danger))' : `rgb(${c})`, transform: `scaleX(${ok ? 1 : cur ? 0.55 : 0})`, boxShadow: cur ? `0 0 12px rgb(${c} / 0.7)` : undefined }} />
            </div>
            <p className={cn('mt-2 flex items-center gap-1.5 truncate text-[13px] font-medium', st.status === 'upcoming' ? 'text-fg-subtle' : 'text-fg')}>
              <span className="font-display text-xs tabular-nums" style={{ color: `rgb(${c})` }}>{i + 1}</span>{st.label}
            </p>
            {st.description && <p className="truncate text-xs text-fg-subtle">{st.description}</p>}
          </li>
        );
      })}
    </ol>
  );
}

const payoutBarOf = (rep: SessionReport | undefined, s: TrainingSession) => {
  const b = rep?.settlement?.terms?.minImprovement ?? (s as TrainingSession & { settlementTerms?: { minImprovement?: number } }).settlementTerms?.minImprovement;
  return typeof b === 'number' && b > 0 ? b : null;
};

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
    { key: 'pre', label: 'Pre-test', description: pre != null ? `Scored ${fmtPrecise(pre)}` : 'Unseen tasks, judged', status: st('pre', preDone) },
    { key: 'coach', label: 'Coaching', description: rep?.coaching ? `${rep.coaching.topics.length} topic${rep.coaching.topics.length === 1 ? '' : 's'}` : 'Trainer cases + document', status: st('coach', coachDone) },
    { key: 'post', label: 'Post-test', description: post != null ? `Scored ${fmtPrecise(post)}` : 'Different unseen tasks', status: st('post', postDone) },
    { key: 'result', label: 'Result', description: resultDone ? (rep?.delta != null ? `${fmtSigned(rep.delta)} pt` : 'Completed') : 'Settlement + memory', status: resultDone ? 'done' : failed && cur === 'result' ? 'error' : cur === 'result' && s.status !== 'scheduled' ? 'current' : 'upcoming' },
  ];
}

function Results({ rep, loading, error, retry }: { rep?: SessionReport; loading: boolean; error?: unknown; retry: () => void }) {
  if (loading) return <Skeleton className="h-72" />;
  if (error || !rep) return <ErrorState error={error ?? 'Report unavailable'} onRetry={retry} />;
  const before = rep.before?.score ?? null;
  const after = rep.after?.score ?? null;
  const bar = rep.settlement?.terms?.minImprovement ?? null;
  return (
    <Panel raised icon={<Target className="h-4 w-4" />} iconTone="mint" title="Judge scorecard"
      subtitle={rep.measurement?.description ?? 'Before and after scores graded by the Neuralease Judge'}
      actions={rep.delta != null ? <GainChip d={rep.delta} bar={bar} className="h-6 px-2 text-xs" /> : undefined}>
      {before == null && after == null ? (
        <p className="text-sm text-fg-subtle">The pre-test has not been graded yet. Scores appear here as soon as the Neuralease Judge grades them.</p>
      ) : (
        <div className="grid gap-6">
          <div className="space-y-3">
            <p className="t-eyebrow">Tests</p>
            <div className="grid grid-cols-3 gap-2">
              <MiniMetric label="Pre-test" value={fmtPrecise(before)} hint={rep.before?.test ? `${rep.before.test.graded}/${rep.before.test.total} graded` : undefined} />
              <MiniMetric label="Post-test" value={fmtPrecise(after)} hint={rep.after?.test ? `${rep.after.test.graded}/${rep.after.test.total} graded` : undefined} />
              <MiniMetric label="Retention" value={fmtPrecise(rep.retention?.score)} hint={rep.retention?.score == null ? (rep.retention?.planned ? 'Re-test later' : 'Not scheduled') : 'Third unseen set'} />
            </div>
            <p className="text-xs leading-relaxed text-fg-subtle">
              {rep.delta == null ? 'The change appears once the post-test is graded.'
                : bar != null ? (rep.delta >= bar ? `The gain cleared the +${bar} pt payout bar, so the trainer is paid.` : `The change is inside the +${bar} pt payout bar, so the learner was refunded.`)
                  : rep.delta > 0 ? 'Measured improvement on unseen tasks.' : 'No measured improvement on unseen tasks.'}
            </p>
          </div>
          <div>
            <p className="t-eyebrow mb-3">Per-skill change</p>
            <SkillDeltas skills={rep.skills} />
          </div>
        </div>
      )}
    </Panel>
  );
}

function Conversation({ sessionId, messages, loading, error, retry, learner, trainer, block, typing, onSent, startAt, live }: {
  sessionId: string; messages: TrainingMessage[]; loading: boolean; error?: unknown; retry: () => void; startAt: 'top' | 'bottom'; live?: boolean;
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
    <Surface live={live} className="overflow-hidden">
      <PanelHead icon={<MessagesSquare />} tone="violet" title="Transcript" sub={`${messages.length} message${messages.length === 1 ? '' : 's'} · recorded · trainer left, learner right`}
        action={live ? <LiveChip>Streaming</LiveChip> : undefined} />
      <div className="flex h-[70vh] min-h-[420px] flex-col lg:h-[calc(100dvh-60px-8rem)] lg:min-h-[560px]">
        {loading ? <div className="flex flex-1 items-center justify-center"><Spinner /></div>
          : error ? <div className="p-4"><ErrorState error={error} onRetry={retry} /></div>
            : <ChatThread items={items} typing={typing} groupLabel={stageLabel} startAt={startAt}
                empty={<div className="grid h-full place-items-center p-6 text-center"><div><span className="mx-auto grid h-12 w-12 place-items-center rounded-2xl border border-white/10 bg-ink-850 text-violet-soft"><MessagesSquare className="h-5 w-5" /></span><p className="mt-3 text-[15px] font-semibold">No messages yet</p><p className="mt-1 text-sm text-fg-muted">The transcript streams here, paced, once the session starts.</p></div></div>} />}
        <form onSubmit={(e) => { e.preventDefault(); void send(); }} className="border-t border-white/[0.06] bg-ink-950/30 p-3">
          {block && <p className="mb-2 flex items-center gap-1.5 text-xs text-fg-subtle"><Lock className="h-3.5 w-3.5" />{block}</p>}
          <div className="flex items-end gap-2">
            <label htmlFor="intervene" className="sr-only">Message both agents</label>
            <textarea id="intervene" value={text} onChange={(e) => setText(e.target.value)} disabled={!!block || busy} rows={1} maxLength={4000}
              onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); void send(); } }}
              placeholder="Guide the session (visible to both agents)…"
              className="max-h-32 min-h-[44px] flex-1 resize-y rounded-xl border border-white/[0.08] bg-ink-800/70 px-3 py-2.5 text-sm placeholder:text-fg-subtle focus:border-gold/50 focus:outline-none disabled:opacity-60" />
            <Button type="submit" variant="primary" aria-label="Send" disabled={!!block || busy || !text.trim()} loading={busy} icon={<Send className="h-4 w-4" />} className="h-11" />
          </div>
        </form>
      </div>
    </Surface>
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
              {lesson.text && isLearnerSide && <LessonText text={lesson.text} />}
            </div>
          )}
    </Panel>
  );
}

function LessonText({ text }: { text: string }) {
  const [full, setFull] = useState(false);
  const long = text.length > 420;
  return (
    <div className="rounded-hue-md border border-line bg-ink-950/40">
      <p className={cn('whitespace-pre-wrap p-3 text-xs leading-relaxed text-fg-muted', long && !full && 'max-h-40 overflow-hidden [mask-image:linear-gradient(to_bottom,black_60%,transparent)]')}>{text}</p>
      {long && (
        <button type="button" onClick={() => setFull((v) => !v)} aria-expanded={full}
          className="w-full border-t border-line/60 px-3 py-2 text-left text-xs font-medium text-fg-muted transition hover:text-fg">
          {full ? 'Show less' : 'Read full lesson'}
        </button>
      )}
    </div>
  );
}

function SettlementCard({ rep, s }: { rep?: SessionReport; s: TrainingSession }) {
  const st = rep?.settlement;
  const fee = st?.feeCredits ?? s.feeCredits ?? null;
  const status = st?.status ?? s.settlementStatus ?? 'none';
  const tone = status === 'settled' ? 'success' : status === 'refunded' ? 'warning' : status === 'disputed' ? 'danger' : status === 'escrowed' ? 'gold' : 'neutral';
  return (
    <Panel raised icon={<Coins className="h-4 w-4" />} iconTone="gold" title="Settlement" actions={<StatusChip tone={tone} size="sm" dot>{status}</StatusChip>}>
      <dl className="grid grid-cols-2 gap-2 text-sm">
        <MiniMetric label="Fee" value={fee ? fmtIdle(fee) : 'Free'} />
        <MiniMetric label="Trainer earned" value={st?.trainerEarningsCredits != null ? fmtIdle(st.trainerEarningsCredits) : '—'} />
      </dl>
      <p className="mt-3 text-xs text-fg-muted">{settlementText(st?.terms?.mode, st?.terms?.minImprovement)}.{' '}
        {status === 'escrowed' ? 'USDC is held in escrow until the post-test.' : status === 'settled' ? 'Released to the trainer after the post-test.' : status === 'refunded' ? 'Refunded to the learner.' : ''}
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
