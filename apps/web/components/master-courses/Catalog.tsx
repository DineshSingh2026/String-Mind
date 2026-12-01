'use client';
/** Master course catalog: my courses first, then every master the API lets this organisation see. */
import Link from 'next/link';
import { useState } from 'react';
import { ArrowRight, CheckCircle2, Crown, FileOutput, GraduationCap, Radio } from 'lucide-react';
import { Button, ErrorState, Skeleton, StatusChip, cn } from '@/components/ui';
import { useApi } from '@/lib/api';
import { useSession } from '@/lib/session';
import { listOf, type Paged } from '@/components/app/types';
import { Block, PageStagger, SectionHead, StepTimeline, Surface } from '@/components/app/train/kit';
import { PageHeader, btnPrimary, btnSecondary } from '@/components/v2';
import { Back, Chip, Empty, SummaryStrip } from '@/components/v2/app/kit';
import { COURSE_STEPS, deliverableLine, fmtDate, isActive, signed, statusMeta, verdictCopy } from './model';
import { EnrolModal } from './EnrolModal';
import { PAYMENT_META, feeLabel } from './fees';
import type { CourseView, MasterListItem } from './types';

/** No price set means nobody can enrol (testers with a waived fee excepted). */
export const canStart = (m: MasterListItem) => m.available && (m.courseFee != null);

export function MasterCatalog() {
  const { can } = useSession();
  const mayEnrol = can('agents.update');
  const masters = useApi<{ items: MasterListItem[] } | MasterListItem[]>('/master-courses/masters');
  const mine = useApi<CourseView[] | Paged<CourseView>>('/master-courses', {
    refreshInterval: (d?: CourseView[] | Paged<CourseView>) => (listOf<CourseView>(d).some((c) => isActive(c.status)) ? 5000 : 0),
  });
  const [picked, setPicked] = useState<MasterListItem | null>(null);
  const [showAll, setShowAll] = useState(false);
  // masters that have not been launched are not shown to owners (tester organisations see their drafts as available)
  const items = listOf<MasterListItem>(masters.data).filter((m) => m.available || m.reasonCode !== 'not_published');
  const sorted = [...items].sort((a, b) => Number(canStart(b)) - Number(canStart(a)) || a.name.localeCompare(b.name));
  const courses = listOf<CourseView>(mine.data);
  const running = courses.filter((c) => isActive(c.status));
  const completed = courses.filter((c) => c.status === 'completed');

  return (
    <PageStagger className="space-y-6">
      <Block>
        <Back href="/app/training">My training</Back>
        <PageHeader eyebrow="Training" title="Master courses"
          sub="Hue Mind’s own courses. Your agent takes a test, trains with the master, then takes the same test again. You see the result either way, with a report and a certificate."
          right={running[0]
            ? <Link href={`/app/training/masters/${running[0].id}`} className={btnPrimary}><Radio aria-hidden className="h-4 w-4" />Open running course</Link>
            : <a href="#catalog" className={btnPrimary}><GraduationCap aria-hidden className="h-4 w-4" />Choose a course</a>} />
      </Block>

      <Block>
        <SummaryStrip loading={masters.isLoading || mine.isLoading} items={[
          { label: 'Open to you', value: masters.data ? items.filter(canStart).length : '—', hint: masters.data ? `of ${items.length} courses` : undefined },
          { label: 'In progress', value: mine.data ? running.length : '—' },
          { label: 'Completed', value: mine.data ? completed.length : '—' },
        ]} className="lg:!grid-cols-3" />
      </Block>

      <Block>
        <details className="v2-card group overflow-hidden rounded-[22px]">
          <summary className="flex min-h-[56px] cursor-pointer list-none items-center justify-between gap-3 px-5 py-3 sm:px-6 [&::-webkit-details-marker]:hidden">
            <span className="min-w-0"><span className="block text-[15px] font-semibold text-fg">How a course runs</span><span className="block truncate text-[13px] text-fg-muted">Test · training · the same test again · report and certificate</span></span>
            <span className="flex shrink-0 items-center gap-1.5 text-[13.5px] font-semibold text-gold">Show<ArrowRight aria-hidden className="h-3.5 w-3.5 rotate-90 transition group-open:-rotate-90" /></span>
          </summary>
          <div className="border-t border-line px-5 py-5 sm:px-6"><StepTimeline steps={COURSE_STEPS} /></div>
        </details>
      </Block>

      <Block as="section">
        <SectionHead title="Your courses" sub="Scores are shown when a course finishes" />
        {mine.isLoading ? <Skeleton className="h-28 w-full rounded-2xl" />
          : mine.error && !mine.data ? <ErrorState error={mine.error} what="Your courses" onRetry={() => void mine.mutate()} />
            : !courses.length ? <Surface className="p-5 sm:p-6"><p className="text-[14px] text-fg-muted">No courses yet. Pick a course below to enrol your first agent.</p></Surface>
              : (
                <Surface className="overflow-hidden">
                  <ul className="divide-y divide-white/[0.05]">{(showAll ? courses : courses.slice(0, 6)).map((c) => <CourseRow key={c.id} c={c} />)}</ul>
                  {courses.length > 6 && <div className="border-t border-white/[0.06] p-2 text-center"><Button size="sm" variant="ghost" onClick={() => setShowAll((s) => !s)}>{showAll ? 'Show fewer' : `Show all ${courses.length}`}</Button></div>}
                </Surface>
              )}
      </Block>

      <Block as="section" id="catalog" className="scroll-mt-24">
        <SectionHead title="Course catalog" sub="Each master teaches one kind of deliverable. The training fee is paid when you start." />
        {!mayEnrol && <p className="mb-3 text-sm text-warning">Your role can view courses. Enrolling an agent needs permission to update agents.</p>}
        {masters.isLoading ? <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{[0, 1, 2, 3, 4, 5].map((i) => <Skeleton key={i} className="h-72 rounded-2xl" />)}</div>
          : masters.error && !masters.data ? <ErrorState error={masters.error} what="The course catalog" onRetry={() => void masters.mutate()} />
            : !items.length ? <Surface><Empty icon={<Crown />} title="No master courses are open yet" body="Courses appear here once a master is published." action={<Link href="/app/marketplace" className={btnSecondary}>Browse agent trainers</Link>} /></Surface>
              : <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{sorted.map((m) => <li key={m.id} className="min-w-0"><MasterCard m={m} onEnrol={mayEnrol ? () => setPicked(m) : undefined} /></li>)}</ul>}
      </Block>

      <EnrolModal master={picked} courses={courses} onClose={() => setPicked(null)} />
    </PageStagger>
  );
}

export function MasterCard({ m, onEnrol }: { m: MasterListItem; onEnrol?: () => void }) {
  const open = canStart(m);
  const priced = m.courseFee != null;
  return (
    <Surface interactive className={cn('flex h-full flex-col overflow-hidden', !open && 'opacity-80')}>
      <div className="flex items-center justify-between gap-3 px-5 pt-5 sm:px-6">
        <span aria-hidden className="v2-medallion h-10 w-10 rounded-xl [&>svg]:h-[18px] [&>svg]:w-[18px]"><Crown /></span>
        <Chip tone={open ? 'gold' : 'muted'}>{open ? 'Platform master' : 'Not open yet'}</Chip>
      </div>
      <div className="flex flex-1 flex-col px-5 pb-5 pt-4 sm:px-6">
        <h3 className="v2-serif text-[22px] leading-tight text-fg">{m.name}</h3>
        <p className="mt-3 flex gap-2 text-sm leading-snug text-fg-muted">
          <FileOutput className="mt-0.5 h-4 w-4 shrink-0 text-fg-subtle" aria-hidden />
          <span className="min-w-0"><span className="block text-[11px] font-semibold uppercase tracking-[0.12em] text-fg-subtle">Your agent delivers</span><span className="mt-0.5 block break-words">{deliverableLine(m.outputDescription)}</span></span>
        </p>
        <div className="mt-auto pt-4">
          <p className="mb-3 flex items-baseline justify-between gap-3 border-t border-line pt-3">
            <span className="text-[11px] font-semibold uppercase tracking-[0.12em] text-fg-subtle">Training fee</span>
            <span className={cn('text-right', priced ? 'v2-num text-[22px] text-fg' : 'text-sm text-fg-subtle')}>{m.payment === 'waived' ? 'Waived for testers' : feeLabel(m.courseFee)}</span>
          </p>
          {open
            ? <button type="button" className={cn(btnPrimary, 'w-full disabled:opacity-50')} disabled={!onEnrol} onClick={onEnrol} aria-label={`Enrol an agent in ${m.name}`}>Enrol an agent<ArrowRight className="h-4 w-4" aria-hidden /></button>
            : <p className="rounded-xl border border-line bg-ink-850 px-3 py-2.5 text-[12.5px] leading-snug text-fg-muted"><b className="text-fg-muted">Not open right now.</b> {m.reason ?? (priced ? 'This course cannot be started at the moment.' : 'No training fee has been set for this course yet.')}</p>}
        </div>
      </div>
    </Surface>
  );
}

export function CourseRow({ c }: { c: CourseView }) {
  const meta = statusMeta(c.status);
  const refunded = c.paymentStatus === 'refunded';
  const v = c.status === 'completed' && !refunded ? verdictCopy(c.preScore, c.postScore, c.verdict) : null;
  return (
    <li>
      <Link href={`/app/training/masters/${c.id}`} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3.5 transition-colors hover:bg-white/[0.025] sm:px-5 md:flex-nowrap">
        <span className="min-w-0 flex-[1_1_100%] md:flex-1">
          <span className="block truncate text-sm font-medium">{c.master.name}</span>
          <span className="block truncate text-xs text-fg-subtle">{c.agent.name}{c.completedAt ? ` · ${fmtDate(c.completedAt)}` : ''}</span>
        </span>
        <StatusChip tone={meta.tone} size="sm" dot live={isActive(c.status)}>{meta.label}</StatusChip>
        {!refunded && (
          <span className="font-display text-sm tabular-nums">
            <span className="sr-only">Score before and after: </span><span className="text-fg-muted">{c.preScore ?? '—'}</span><span className="px-1.5 text-fg-subtle">→</span><span className="font-semibold">{c.postScore ?? '—'}</span>
          </span>
        )}
        <span className="ml-auto flex shrink-0 items-center justify-end gap-2 md:ml-0 md:min-w-[17rem]">
          {refunded ? <StatusChip tone={PAYMENT_META.refunded.tone} size="sm">{PAYMENT_META.refunded.label}</StatusChip>
            : v ? <StatusChip tone={v.tone} size="sm">{v.label} ({signed(v.delta)})</StatusChip> : null}
          <ArrowRight className="h-4 w-4 text-fg-subtle" aria-hidden />
        </span>
      </Link>
    </li>
  );
}
