'use client';
/** Course catalog: my courses first, then every master the API lets this organisation see. */
import Link from 'next/link';
import { useState, type CSSProperties } from 'react';
import { ArrowRight, CheckCircle2, Crown, GraduationCap, Info, Radio } from 'lucide-react';
import { Button, ErrorState, Skeleton, StatusChip, cn } from '@/components/ui';
import { useApi } from '@/lib/api';
import { useSession } from '@/lib/session';
import { listOf, type Paged } from '@/components/app/types';
import { Block, PageStagger } from '@/components/app/train/kit';
import { PageHeader, btnPrimary, btnSecondary } from '@/components/v2';
import { Chip, Empty, Section, SummaryStrip, btnSmPrimary } from '@/components/v2/app/kit';
import { deliverableLine, fmtDate, isActive, signed, statusMeta, verdictCopy } from './model';
import { EnrolModal } from './EnrolModal';
import { PAYMENT_META, isPriced, masterPriceLabel } from './fees';
import { JourneyStrip } from './ProcessFlow';
import { AgentAvatar, agentTitle, personaFor } from '@/components/brand/AgentAvatar';
import type { CourseView, MasterListItem } from './types';

/** No price set means nobody can enrol (testers with a waived fee excepted). */
export const canStart = (m: MasterListItem) => m.available && isPriced(m);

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
        <PageHeader title="Founding Agents"
          sub="Pick a Founding Agent to train yours. Tested before and after, with a certificate."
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
        <Section title="Your courses" sub={courses.length ? `${courses.length} course${courses.length === 1 ? '' : 's'} · scores are shown when a course finishes` : 'Scores are shown when a course finishes'} flush>
          {mine.isLoading ? <div className="p-5"><Skeleton className="h-16 w-full rounded-lg" /></div>
            : mine.error && !mine.data ? <div className="p-5"><ErrorState error={mine.error} what="Your courses" onRetry={() => void mine.mutate()} /></div>
              : !courses.length ? <p className="px-5 py-4 text-[14px] text-fg-muted sm:px-6">No courses yet. Pick a course below to enrol your first agent.</p>
                : (
                  <>
                    <ul className="divide-y divide-line">{(showAll ? courses : courses.slice(0, 6)).map((c) => <CourseRow key={c.id} c={c} />)}</ul>
                    {courses.length > 6 && <div className="border-t border-line p-2 text-center"><Button size="sm" variant="ghost" onClick={() => setShowAll((s) => !s)}>{showAll ? 'Show fewer' : `Show all ${courses.length}`}</Button></div>}
                  </>
                )}
        </Section>
      </Block>

      <Block as="section" id="catalog" className="scroll-mt-24">
        <div className="mb-3 flex flex-wrap items-end justify-between gap-x-4 gap-y-1">
          <div className="min-w-0">
            <h2 className="v2-title">Choose a Founding Agent</h2>
            <p className="mt-0.5 text-[13px] text-fg-muted">Each one teaches one skill. You pay when you start.</p>
          </div>
          {masters.data && items.length > 0 && <p className="text-[12.5px] tabular-nums text-fg-subtle">{items.filter(canStart).length} open · {items.length} total</p>}
        </div>
        {!mayEnrol && <p className="mb-3 text-sm text-warning">Your role can view courses. Enrolling an agent needs permission to update agents.</p>}
        {masters.isLoading ? <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">{[0, 1, 2, 3, 4, 5].map((i) => <Skeleton key={i} className="h-40 rounded-xl" />)}</div>
          : masters.error && !masters.data ? <ErrorState error={masters.error} what="The course catalog" onRetry={() => void masters.mutate()} />
            : !items.length ? <div className="v2-card rounded-xl"><Empty icon={<Crown />} title="No courses are open yet" body="Courses appear here once a Founding Agent is published." action={<Link href="/app/marketplace" className={btnSecondary}>Browse agent trainers</Link>} className="!py-8" /></div>
              : <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">{sorted.map((m) => <li key={m.id} className="min-w-0"><MasterCard m={m} onEnrol={mayEnrol ? () => setPicked(m) : undefined} /></li>)}</ul>}
      </Block>

      <Block as="section">
        <h2 className="v2-title mb-3">How a course works</h2>
        <JourneyStrip />
      </Block>

      <EnrolModal master={picked} courses={courses} onClose={() => setPicked(null)} />
    </PageStagger>
  );
}

/**
 * Display title only: every course is a Founding Agent (the section header says so once), so the repeated
 * " Founding Agent" / " Master" suffix is dropped from the card heading. The full name stays in aria labels and the enrol modal.
 */
const shortMasterName = (name: string) => name.replace(/\s+(Founding Agent|Master)$/i, '').trim() || name;

/** "15 USDC" → number + unit so the number can lead; any other label (Free, Waived for testers…) is shown as is. */
function PriceTag({ label, priced }: { label: string; priced: boolean }) {
  const parts = priced ? /^([\d.,]+)\s+([A-Za-z]+)$/.exec(label) : null;
  if (!parts) return <span className={cn('leading-none', priced ? 'v2-num text-[17px] text-fg' : 'text-[13px] font-medium text-fg-subtle')}>{label}</span>;
  return <span className="inline-flex items-baseline gap-1 leading-none"><span className="v2-num text-[20px] text-fg">{parts[1]}</span><span className="text-[11.5px] font-semibold tracking-[0.04em] text-fg-muted">{parts[2]}</span></span>;
}

export function MasterCard({ m, onEnrol }: { m: MasterListItem; onEnrol?: () => void }) {
  const open = canStart(m);
  const priced = isPriced(m);
  const title = shortMasterName(m.name);
  const p = personaFor(m.id);
  const known = p.id === m.id;
  return (
    <article aria-label={m.name} style={{ ['--ag' as string]: p.color } as CSSProperties}
      className={cn('v2-card group flex h-full min-w-0 flex-col overflow-hidden rounded-xl transition-[box-shadow,border-color,transform] duration-200',
        open ? 'hover:border-gold/45 hover:shadow-[0_2px_4px_rgb(23_33_58/0.04),0_18px_36px_-24px_rgb(23_33_58/0.35)] motion-safe:hover:-translate-y-0.5' : 'bg-ink-950/60')}>
      <div className="ag-stage relative flex items-center gap-3 px-4 py-3">
        <AgentAvatar agent={p} size={56} asleep={!open} className="ag-hop" />
        <div className="min-w-0 flex-1">
          <h3 className="v2-serif min-w-0 text-[18px] leading-snug text-fg [text-wrap:balance]">{agentTitle(title)}</h3>
          <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-fg-subtle">{open ? 'Founding Agent' : 'Not open yet'}</p>
        </div>
      </div>
      <div className="flex flex-1 flex-col p-4 pt-3">
      <p className="text-[13.5px] leading-snug text-fg-muted [overflow-wrap:anywhere]" title={deliverableLine(m.outputDescription)}>
        {known ? <>Teaches <b className="font-semibold text-fg">{p.teaches}</b></> : deliverableLine(m.outputDescription)}
      </p>

      <div className="mt-auto pt-3">
        {!open && (
          <p className="mb-3 flex items-start gap-1.5 text-[12px] leading-snug text-fg-muted">
            <Info aria-hidden className="mt-px h-3.5 w-3.5 shrink-0 text-fg-subtle" />
            <span><b className="font-semibold text-fg">Not open right now.</b> {m.reason ?? (priced ? 'This course cannot be started at the moment.' : 'No training fee has been set for this course yet.')}</span>
          </p>
        )}
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 border-t border-line pt-3">
          <p className="min-w-0">
            <span className="block text-[10.5px] font-semibold uppercase tracking-[0.1em] text-fg-subtle">Training fee</span>
            <span className="mt-1 block"><PriceTag label={masterPriceLabel(m)} priced={priced} /></span>
          </p>
          {open && (
            <button type="button" className={cn(btnSmPrimary, 'sm:!h-9 sm:!rounded-lg sm:!px-3 sm:!text-[13px] disabled:cursor-not-allowed')} disabled={!onEnrol} onClick={onEnrol}
              aria-label={`Enrol an agent in ${m.name}`}>
              Enrol an agent<ArrowRight className="h-3.5 w-3.5 transition-transform motion-safe:group-hover:translate-x-0.5" aria-hidden />
            </button>
          )}
        </div>
      </div>
      </div>
    </article>
  );
}

export function CourseRow({ c }: { c: CourseView }) {
  const meta = statusMeta(c.status);
  const refunded = c.paymentStatus === 'refunded';
  const v = c.status === 'completed' && !refunded ? verdictCopy(c.preScore, c.postScore, c.verdict) : null;
  return (
    <li>
      <Link href={`/app/training/masters/${c.id}`} className="flex min-h-[56px] flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3 transition-colors hover:bg-ink-850 sm:px-6 md:flex-nowrap">
        <span className="flex min-w-0 flex-[1_1_100%] items-center gap-3 md:flex-1">
          <AgentAvatar agent={c.master.id} size={36} badge={false} />
          <span className="min-w-0">
            <span className="block truncate text-[14px] font-medium text-fg">{agentTitle(shortMasterName(c.master.name))}</span>
            <span className="block truncate text-[12.5px] text-fg-subtle">{c.agent.name}{c.completedAt ? ` · ${fmtDate(c.completedAt)}` : ''}</span>
          </span>
        </span>
        <StatusChip tone={meta.tone} size="sm" dot live={isActive(c.status)}>{meta.label}</StatusChip>
        {!refunded && (
          <span className="text-[13.5px] tabular-nums">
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
