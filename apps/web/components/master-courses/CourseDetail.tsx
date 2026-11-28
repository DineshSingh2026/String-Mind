'use client';
/** One master course: live stage progress (polls every 5s while running), results, lessons, downloads. */
import Link from 'next/link';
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
import { PAYMENT_META, REFUND_RULE } from './fees';
import { fmtIdle } from '@/lib/tokens';
import { HeldOutPanel, LessonsPanel, ScoreBoard, TaughtChecks } from './results';
import type { CourseView } from './types';

/** Label for the end time of a course that is no longer running. */
const END_LABEL: Partial<Record<CourseView['status'], string>> = { completed: 'Finished', cancelled: 'Cancelled on', expired: 'Expired on', incomplete: 'Ended' };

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
    refreshInterval: (d?: CourseView) => (d && isActive(d.status) ? 5000 : 0),
  });
  if (!q.data) {
    if (!q.error) return <CourseSkeleton />;
    if (q.error.status === 404) {
      return <TeaserState icon={<SearchX />} title="Course not found" lede="It may belong to another organisation, or the link is wrong."
        actions={<Button variant="primary" href="/app/training/masters">Back to master courses</Button>} />;
    }
    return <ErrorState error={q.error} what="This course" onRetry={() => void q.mutate()} />;
  }
  return <Loaded course={q.data} stale={q.error} refresh={() => void q.mutate()} />;
}

function Loaded({ course, stale, refresh }: { course: CourseView; stale: unknown; refresh: () => void }) {
  const { can } = useSession();
  const [cancelling, setCancelling] = useState(false);
  const active = isActive(course.status);
  const meta = statusMeta(course.status);
  const now = statusNarrative(course);
  const cert = course.certificate;
  const pay = course.paymentStatus ? PAYMENT_META[course.paymentStatus] : null;
  const payText = !pay ? null : course.paymentStatus === 'paid' || course.paymentStatus === 'refunded'
    ? `${fmtIdle(course.fee)} · ${pay.label}` : pay.label;
  const facts: [string, string][] = [
    ['Agent', course.agent.name],
    ['Test brief (before and after)', course.testBrief?.title ?? '—'],
    ['Practice brief', course.practiceBrief?.title ?? '—'],
    active ? ['Course closes', fmtWhen(course.expiresAt)] : course.completedAt ? [END_LABEL[course.status] ?? 'Ended', fmtWhen(course.completedAt)] : ['Status', meta.label],
    ...(payText ? [['Training fee', payText] as [string, string]] : []),
  ];

  return (
    <PageStagger className="space-y-6">
      <Block>
        <Stage back={{ href: '/app/training/masters', label: 'Master courses' }} compact
          eyebrow={<>
            {active ? <LiveChip>{meta.label} · updates every 5s</LiveChip> : <StatusChip tone={meta.tone} dot>{meta.label}</StatusChip>}
            <Eyebrow className="!text-gold">{course.master.name}</Eyebrow>
          </>}
          title={<span className="break-words">{now.title}</span>}
          lede={now.body}
          actions={<>
            <StageButton variant="ghost" icon={<Bot />} href={`/app/agents/${course.agent.id}`}>Open agent</StageButton>
            {active && can('agents.update') && <StageButton variant="ghost" icon={<Ban />} onClick={() => setCancelling(true)}>Cancel course</StageButton>}
          </>}
          aside={
            <div className="h-full rounded-2xl border border-white/[0.07] bg-ink-950/45 p-5 backdrop-blur-sm">
              <Eyebrow className="mb-4 block">Course progress</Eyebrow>
              {/* phones: step names only, so the scores are not pushed far down */}
              <StepTimeline steps={COURSE_STEPS} current={stepIndex(course.status)} className="max-sm:space-y-2 max-sm:[&_.leading-snug]:hidden" />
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

      {course.paymentStatus === 'refunded' && (
        <Block>
          <Alert tone="info" title={`Training fee refunded: ${fmtIdle(course.fee)}`}>
            Returned to your wallet{course.refund?.at ? ` on ${fmtDate(course.refund.at)}` : ''}.{course.refund?.reason ? ` Reason: ${course.refund.reason}` : ''} A refunded enrolment has no report or certificate.
          </Alert>
        </Block>
      )}

      <Block><ScoreBoard course={course} /></Block>

      <Block className="grid gap-6 xl:grid-cols-12">
        <div className="min-w-0 space-y-6 xl:col-span-8">
          <TaughtChecks rows={course.taughtChecks ?? []} active={active} />
          <LessonsPanel course={{ ...course, taughtChecks: course.taughtChecks ?? [] }} />
        </div>
        <aside className="order-first min-w-0 space-y-6 xl:order-none xl:col-span-4">
          <Surface tone="gold" className="overflow-hidden">
            <PanelHead icon={cert ? <Award /> : <FileText />} tone="gold" title="Report and certificate" sub={cert ? `Certificate issued ${fmtDate(cert.issuedAt)}` : 'Downloads'} />
            <div className="space-y-4 p-5">
              {cert && (
                <div className="rounded-xl border border-white/[0.08] bg-ink-950/50 p-3.5">
                  <Eyebrow>Certificate code</Eyebrow>
                  <p className="mt-1 break-all font-mono text-lg font-semibold tracking-[0.08em] text-gold-soft">{cert.code}</p>
                  {cert.revoked && <StatusChip tone="danger" dot className="mt-2">Revoked</StatusChip>}
                  <Link href={`/verify/${encodeURIComponent(cert.code)}`} target="_blank" className="mt-2 flex w-fit items-center gap-1.5 text-sm text-fg-muted underline-offset-2 hover:text-fg hover:underline">
                    Public verification page<ExternalLink className="h-3.5 w-3.5" aria-hidden />
                  </Link>
                </div>
              )}
              {course.paymentStatus === 'refunded'
                ? <p className="text-sm text-fg-muted">The fee was refunded, so this enrolment has no report or certificate download.</p>
                : !active
                ? <DownloadButtons courseId={course.id} kinds={cert && !cert.revoked ? ['certificate', 'report'] : ['report']} />
                : <p className="text-sm text-fg-muted">The results report and certificate become available when the course ends.</p>}
              {cert?.revoked && <p className="text-xs text-fg-subtle">This certificate was revoked, so it can no longer be downloaded.</p>}
              {!active && !cert && course.paymentStatus !== 'refunded' && <p className="text-xs text-fg-subtle">No certificate was issued for this course. The report records what was measured.</p>}
              {!active && course.status !== 'completed' && <Button variant="outline" href="/app/training/masters" className="w-full">Back to the catalog</Button>}
            </div>
          </Surface>
          <div className="hidden xl:block"><HeldOutPanel heldOut={course.heldOut ?? { pre: null, post: null }} /></div>
        </aside>
        <div className="xl:hidden"><HeldOutPanel heldOut={course.heldOut ?? { pre: null, post: null }} /></div>
      </Block>

      <BodyPortal><ConfirmModal open={cancelling} onClose={() => setCancelling(false)} title="Cancel this course?" confirmLabel="Cancel course" successMessage="Course cancelled"
        description="Open course tasks are closed and no certificate is issued."
        onConfirm={async () => { await api.post(`/master-courses/${course.id}/cancel`); refresh(); }}>
        <p className="text-sm text-fg-muted">A cancelled course cannot be resumed.</p>
        {course.paymentStatus === 'paid' && <p className="mt-2 text-sm text-fg-muted">You paid {fmtIdle(course.fee)}. {REFUND_RULE}</p>}
      </ConfirmModal></BodyPortal>
    </PageStagger>
  );
}
