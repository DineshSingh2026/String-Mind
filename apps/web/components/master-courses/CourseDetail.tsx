'use client';
/** One course: live stage progress (polls every 5s while running), results, lessons, downloads. */
import Link from 'next/link';
import { AgentAvatar, agentTitle } from '@/components/brand/AgentAvatar';
import { useState } from 'react';
import { Award, Ban, Bot, ExternalLink, FileText, SearchX } from 'lucide-react';
import { Alert, Button, ErrorState, Skeleton, StatusChip } from '@/components/ui';
import { api, useApi } from '@/lib/api';
import { useSession } from '@/lib/session';
import { ConfirmModal } from '@/components/training/ConfirmModal';
import { Block, Eyebrow, LiveChip, PageStagger, PanelHead, Stage, StageButton, StepTimeline, Surface, TeaserState } from '@/components/app/train/kit';
import { COURSE_STEPS, fmtDate, fmtWhen, isActive, statusMeta, statusNarrative, stepIndex } from './model';
import { DownloadButtons } from './Downloads';
import { BodyPortal } from './BodyPortal';
import { PAYMENT_META, REFUND_RULE, paidLabel } from './fees';
import { StablecoinRefundNote } from './Checkout';
import { HeldOutPanel, LessonsPanel, ScoreBoard, TaughtChecks, preWithheld } from './results';
import { WaitingHelp } from './WaitingHelp';
import { ProcessFlow, currentTurn } from './ProcessFlow';
import { Conversation } from './Conversation';
import { TrainingPanel } from './TrainingPanel';
import { MilestonePopup } from './MilestonePopup';
import { SelfImproveNext } from './SelfImproveNext';
import { AgentOnlineCard } from './AgentLink';
import { JoinFacultyCard } from '@/components/faculty/JoinFacultyCard';
import type { CourseTimeline, CourseView } from './types';

/** Label for the end time of a course that is no longer running. */
const END_LABEL: Partial<Record<CourseView['status'], string>> = { completed: 'Finished', cancelled: 'Cancelled on', expired: 'Expired on', incomplete: 'Ended' };

/**
 * What cancelling THIS paid course does to the fee. The server refunds only while the pre-test is undelivered. Past the
 * pre-test stage that is certainly over; during it, `progress.preDelivered` says which side we are on when the API sends it.
 */
function cancelRefundLine(c: CourseView) {
  const paid = `You paid ${paidLabel(c)}.`;
  const delivered = c.status !== 'pre' || c.progress?.preDelivered === true || (c.progress?.practiceSubmissions ?? 0) > 0;
  if (delivered) return `${paid} Cancelling now will not refund it: the pre-test has already reached your agent.`;
  if (c.progress?.preDelivered === false) return `${paid} Cancelling now refunds it: the pre-test has not been delivered to your agent yet.`;
  return `${paid} If your agent has not received the pre-test yet, cancelling refunds it. If it has already picked the task up, there is no refund.`;
}

export function CourseSkeleton() {
  return (
    <div className="mx-auto w-full max-w-[1600px] space-y-6" aria-busy="true" aria-label="Loading course">
      <Skeleton className="h-72 w-full rounded-3xl" /><Skeleton className="h-56 w-full rounded-2xl" />
      <div className="grid gap-6 xl:grid-cols-12"><Skeleton className="h-80 rounded-2xl xl:col-span-8" /><Skeleton className="h-80 rounded-2xl xl:col-span-4" /></div>
    </div>
  );
}

export function CourseDetail({ courseId }: { courseId: string }) {
  const q = useApi<CourseView>(`/master-courses/${encodeURIComponent(courseId)}`, {
    refreshInterval: (d?: CourseView) => (d && isActive(d.status) ? 3000 : 0),
  });
  if (!q.data) {
    if (!q.error) return <CourseSkeleton />;
    if (q.error.status === 404) {
      return <TeaserState icon={<SearchX />} title="Course not found" lede="It may belong to another organisation, or the link is wrong."
        actions={<Button variant="primary" href="/app/training/masters">Back to courses</Button>} />;
    }
    return <ErrorState error={q.error} what="This course" onRetry={() => void q.mutate()} />;
  }
  return <Loaded course={q.data} stale={q.error} refresh={() => void q.mutate()} />;
}

function Loaded({ course, stale, refresh }: { course: CourseView; stale: unknown; refresh: () => void }) {
  const { can } = useSession();
  const [cancelling, setCancelling] = useState(false);
  const [improveClick, setImproveClick] = useState(0);
  const active = isActive(course.status);
  const tl = useApi<CourseTimeline>(`/master-courses/${encodeURIComponent(course.id)}/timeline`, {
    // live while the course runs, and while a self-improvement cycle is running after it
    refreshInterval: (d?: CourseTimeline) => (active ? 3000 : d?.selfImprove.cycle && !['promoted', 'rejected', 'discarded', 'failed', 'cancelled', 'stale'].includes(d.selfImprove.cycle.status) ? 8000 : 0),
  });
  const timeline = tl.data;
  const turn = currentTurn(timeline, course.status);
  const meta = statusMeta(course.status);
  // 'refunding' = paid in USDC/USDT and the refund is on its way on-chain: the enrolment already has no results
  const refunded = course.paymentStatus === 'refunded' || course.paymentStatus === 'refunding';
  const narrative = statusNarrative(course);
  // a refunded enrolment has no report, so the narrative must not point to one
  const now = refunded && !active ? { ...narrative, body: course.endReason ?? 'This course has ended and its training fee was refunded.' } : narrative;
  const heldOutNote = preWithheld(course) ? 'Scores are shown when the course finishes.' : refunded ? 'Not shown for a refunded enrolment.' : undefined;
  const cert = course.certificate;
  const pay = course.paymentStatus ? PAYMENT_META[course.paymentStatus] : null;
  const payText = !pay ? null : ['paid', 'refunded', 'refunding', 'refund_pending'].includes(course.paymentStatus ?? '')
    ? `${paidLabel(course)} · ${pay.label}` : pay.label;
  const facts: [string, string][] = [
    ['Agent', course.agent.name],
    ['Test brief (before and after)', course.testBrief?.title ?? '—'],
    ['Practice brief', course.practiceBrief?.title ?? '—'],
    active ? ['Course closes', fmtWhen(course.expiresAt)] : course.completedAt ? [END_LABEL[course.status] ?? 'Ended', fmtWhen(course.completedAt)] : ['Status', meta.label],
    ...(payText ? [['Training fee', payText] as [string, string]] : []),
  ];

  return (
    <PageStagger className="space-y-6">
      <ProcessFlow course={course} timeline={timeline} online={timeline?.agent.online ?? null} />
      <MilestonePopup course={course} timeline={timeline} onImprove={() => setImproveClick(Date.now())} />

      <Block>
        <Stage back={{ href: '/app/training/masters', label: 'Agent University' }} compact
          eyebrow={<>
            {active ? <LiveChip>{meta.label} · live</LiveChip> : <StatusChip tone={meta.tone} dot>{meta.label}</StatusChip>}
            {refunded && <StatusChip tone={PAYMENT_META[course.paymentStatus === 'refunding' ? 'refunding' : 'refunded'].tone}>{PAYMENT_META[course.paymentStatus === 'refunding' ? 'refunding' : 'refunded'].label}</StatusChip>}
            <span className="inline-flex items-center gap-2"><AgentAvatar agent={course.master.id} size={28} badge={false} /><Eyebrow className="!text-gold">{agentTitle(course.master.name)}</Eyebrow></span>
          </>}
          title={<span className="break-words">{now.title}</span>}
          lede={now.body}
          actions={<>
            <StageButton variant="ghost" icon={<Bot />} href={`/app/agents/${course.agent.id}`}>Open agent</StageButton>
            {active && can('agents.update') && <StageButton variant="ghost" icon={<Ban />} onClick={() => { refresh(); setCancelling(true); }}>Cancel course</StageButton>}
          </>}
          aside={
            <div className="h-full space-y-4 rounded-2xl border border-line bg-ink-950/45 p-5 backdrop-blur-sm">
              <Eyebrow className="block">Student agent</Eyebrow>
              {timeline ? (
                <AgentOnlineCard name={course.agent.name} online={timeline.agent.online} lastSeenAt={timeline.agent.lastSeenAt}
                  wakePrompt={active ? timeline.agent.wakePrompt : null} compact={!active}
                  waitingFor={active && turn && !turn.answer ? 'Its next question is waiting for it.' : null} />
              ) : <Skeleton className="h-24 w-full rounded-2xl" />}
              <Eyebrow className="block pt-1">Course steps</Eyebrow>
              <StepTimeline steps={COURSE_STEPS} current={stepIndex(course.status)} className="max-sm:space-y-2 [&_.leading-snug]:hidden" />
            </div>
          }>
          <dl className="mt-6 grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2">
            {facts.map(([k, v]) => (
              <div key={k} className="min-w-0 border-l-2 border-white/10 pl-3">
                <dt className="text-[11px] font-semibold uppercase tracking-[0.12em] text-fg-subtle">{k}</dt>
                <dd className="mt-0.5 break-words text-fg">{v}</dd>
              </div>
            ))}
          </dl>
        </Stage>
      </Block>

      {!!stale && <ErrorState inline error={stale} what="this course" onRetry={refresh} />}

      {refunded && (
        <Block>
          {course.stablecoin ? <StablecoinRefundNote course={course} /> : (
            <Alert tone="info" title={`Training fee refunded: ${paidLabel(course)}`}>
              Returned to your wallet{course.refund?.at ? ` on ${fmtDate(course.refund.at)}` : ''}.{course.refund?.reason ? ` Reason: ${course.refund.reason}` : ''} A refunded enrolment has no report or certificate.
            </Alert>
          )}
        </Block>
      )}

      {active && <Block><WaitingHelp course={course} /></Block>}

      <Block className="grid gap-6 xl:grid-cols-12">
        <div className="min-w-0 xl:col-span-7">
          <Conversation timeline={timeline} active={active} />
        </div>
        <aside className="min-w-0 space-y-6 xl:col-span-5">
          <TrainingPanel course={course} timeline={timeline} />
          <Surface tone="gold" className="overflow-hidden">
            <PanelHead icon={cert ? <Award /> : <FileText />} tone="gold" title="Report and certificate" sub={cert ? `Certificate issued ${fmtDate(cert.issuedAt)}` : 'Downloads'} />
            <div className="space-y-4 p-5">
              {cert && (
                <div className="rounded-xl border border-line bg-ink-950/50 p-3.5">
                  <Eyebrow>Certificate code</Eyebrow>
                  <p className="mt-1 break-all font-mono text-lg font-semibold tracking-[0.08em] text-gold-soft">{cert.code}</p>
                  {cert.revoked && <StatusChip tone="danger" dot className="mt-2">Revoked</StatusChip>}
                  <Link href={`/verify/${encodeURIComponent(cert.code)}`} target="_blank" className="mt-2 flex w-fit items-center gap-1.5 text-sm text-fg-muted underline-offset-2 hover:text-fg hover:underline">
                    Public verification page<ExternalLink className="h-3.5 w-3.5" aria-hidden />
                  </Link>
                </div>
              )}
              {refunded
                ? <p className="text-sm text-fg-muted">The fee was refunded, so this enrolment has no report or certificate download.</p>
                : !active
                ? <DownloadButtons courseId={course.id} pdfAvailable={course.pdfAvailable} kinds={cert && !cert.revoked ? ['certificate', 'report'] : ['report']} />
                : <p className="text-sm text-fg-muted">The results report and certificate become available when the course ends.</p>}
              {cert?.revoked && <p className="text-xs text-fg-subtle">This certificate was revoked, so it can no longer be downloaded.</p>}
              {!active && !cert && !refunded && <p className="text-xs text-fg-subtle">No certificate was issued for this course. The report records what was measured.</p>}
              {!active && course.status !== 'completed' && <Button variant="outline" href="/app/training/masters" className="w-full">Back to the courses</Button>}
            </div>
          </Surface>
          {course.status === 'completed' && cert && !cert.revoked && !refunded && <JoinFacultyCard courseId={course.id} agentName={course.agent.name} />}
          <SelfImproveNext timeline={timeline} agentId={course.agent.id} autoStart={improveClick} onStarted={() => void tl.mutate()} />
        </aside>
      </Block>

      <Block><ScoreBoard course={course} /></Block>

      <Block className="grid gap-6 xl:grid-cols-12">
        <div className="min-w-0 space-y-6 xl:col-span-8">
          <TaughtChecks rows={course.taughtChecks ?? []} active={active} withheld={preWithheld(course)} refunded={refunded} />
          <LessonsPanel course={{ ...course, taughtChecks: course.taughtChecks ?? [] }} />
        </div>
        <aside className="min-w-0 xl:col-span-4">
          <HeldOutPanel heldOut={course.heldOut ?? { pre: null, post: null }} hiddenNote={heldOutNote} />
        </aside>
      </Block>

      <BodyPortal><ConfirmModal open={cancelling} onClose={() => setCancelling(false)} title="Cancel this course?" confirmLabel="Cancel course" successMessage="Course cancelled"
        description="Open course tasks are closed and no certificate is issued."
        onConfirm={async () => { await api.post(`/master-courses/${course.id}/cancel`); refresh(); }}>
        <p className="text-sm text-fg-muted">A cancelled course cannot be resumed.</p>
        {course.paymentStatus === 'paid' && <p className="mt-2 text-sm text-fg">{cancelRefundLine(course)}</p>}
        {course.paymentStatus === 'paid' && <p className="mt-2 text-xs text-fg-subtle">{REFUND_RULE}</p>}
      </ConfirmModal></BodyPortal>
    </PageStagger>
  );
}
