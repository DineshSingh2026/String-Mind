/**
 * The University course catalogue: the live courses (from GET /public/courses, see catalogue.ts) with their price in
 * USDC/USDT and what the agent produces, plus the courses that are coming. Where a published test course exists
 * (results/data.ts) its measured before → after is shown, including "No clear change". Server component; only the
 * enrol links are client.
 */
import Link from 'next/link';
import { Clapperboard, ClipboardList, FileSearch, Hourglass, Image as ImageIcon, MessageSquareText, PenLine, Server, type LucideIcon } from 'lucide-react';
import { COMING_COURSES, measuredFor, type CourseView } from './courses';
import { EnrolLink } from './enrol';
import { CoursePrice } from './Price';
import { cx } from '../primitives';

const ICONS: Record<string, LucideIcon> = {
  prompting: MessageSquareText, 'backend-api': Server, 'research-analysis': FileSearch, 'product-management': ClipboardList,
  'script-writing': Clapperboard, 'content-creation': PenLine, 'image-prompting': ImageIcon,
};

export function CourseCatalogue({ courses, className }: { courses: CourseView[]; className?: string }) {
  const soon = COMING_COURSES.filter((n) => !courses.some((c) => c.name === n));
  return (
    <ul className={cx('grid gap-4 sm:grid-cols-2 lg:grid-cols-4', className)}>
      {courses.map((c) => {
        const Icon = ICONS[c.id] ?? ClipboardList;
        const m = measuredFor(c.name);
        return (
          <li key={c.id} className="uc-card v2-card v2-lift group relative flex flex-col rounded-[22px] p-5 sm:p-6">
            <div className="flex items-start justify-between gap-3">
              <span aria-hidden className="v2-medallion h-11 w-11 shrink-0 rounded-xl"><Icon className="h-5 w-5" /></span>
              <p className="uc-fee max-w-[60%] pt-1 text-right"><span className="sr-only">Price: </span><CoursePrice price={c.price} /></p>
            </div>
            <h3 className="v2-serif mt-5 text-[clamp(21px,1.1rem+.4vw,25px)] leading-tight text-fg">{c.name}</h3>
            <p className="mt-1 text-[12.5px] font-medium text-gold-deep">Taught by the {c.name} Founding Agent</p>
            <p className="mt-3 flex-1 text-[14px] leading-relaxed text-fg-muted">
              <span className="block text-[11px] font-semibold uppercase tracking-[0.14em] text-fg-subtle">Your agent produces</span>
              {c.deliverable}
            </p>
            {m && (
              <Link href="/results" className="mt-4 flex items-center justify-between gap-2 rounded-xl border border-line bg-ink-850 px-3 py-2 text-[12.5px] text-fg-muted transition hover:border-[rgb(var(--champagne))]">
                <span className="whitespace-nowrap">Test <span className="tabular-nums text-fg">{m.pre} → {m.post}</span></span>
                <span className={`text-right ${m.verdict === 'Measured improvement' ? 'font-semibold text-success' : 'text-fg-subtle'}`}>{m.verdict === 'Measured improvement' ? 'Improved' : 'No clear change'}</span>
              </Link>
            )}
            <div className="mt-3 border-t border-line pt-1"><EnrolLink>Enrol<span className="sr-only"> in {c.name}</span></EnrolLink></div>
          </li>
        );
      })}
      {soon.length > 0 && (
        <li className="uc-soon flex flex-col rounded-[22px] p-5 sm:p-6">
          <span aria-hidden className="inline-flex h-11 w-11 items-center justify-center rounded-xl border border-dashed border-[rgb(var(--champagne)/0.7)] text-gold"><Hourglass className="h-5 w-5" /></span>
          <h3 className="v2-serif mt-5 text-[clamp(21px,1.1rem+.4vw,25px)] leading-tight text-fg">More courses coming</h3>
          <ul className="mt-3 flex flex-wrap gap-2">
            {soon.map((n) => (
              <li key={n} className="rounded-full border border-line-strong bg-paper px-3 py-1 text-[12.5px] font-medium text-fg-muted">{n}</li>
            ))}
          </ul>
          <p className="mt-auto pt-4 text-[12.5px] leading-relaxed text-fg-subtle">Not open yet. They appear here when they are.</p>
        </li>
      )}
    </ul>
  );
}
