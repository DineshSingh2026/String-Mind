/**
 * The Founding Agents (one per course) as a line-up with no boxes: each character stands on the page with its name beside it,
 * and the pair is the link to enrol. The live courses come from GET /public/courses (see catalogue.ts), followed by the agents that are coming.
 * Prices are on /pricing and in the app; measured results, including the courses with no uplift, are on /results.
 * Server component; only the enrol links are client.
 */
import type { CSSProperties } from 'react';
import { AgentFigure, agentTitle, personaFor } from '@/components/brand/AgentAvatar';
import { COMING_COURSES, type CourseView } from './courses';
import { EnrolCard } from './enrol';
import { cx } from '../primitives';

const NAME = 'v2-serif min-w-0 text-[22px] leading-[1.12] text-fg [text-wrap:balance]';
const ROW = 'flex w-full items-center gap-2.5';

export function CourseCatalogue({ courses, className }: { courses: CourseView[]; className?: string }) {
  const soon = COMING_COURSES.filter((n) => !courses.some((c) => c.name === n));
  return (
    <ul className={cx('mx-auto grid max-w-[360px] gap-x-5 gap-y-3 sm:max-w-none sm:grid-cols-2 sm:gap-y-9 lg:grid-cols-3 xl:grid-cols-4', className)}>
      {courses.map((c) => {
        const p = personaFor(c.id);
        return (
          <li key={c.id} className="flex min-w-0">
            <EnrolCard style={{ ['--ag' as string]: p.color } as CSSProperties}
              className={cx('ag-person group rounded-2xl focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[rgb(var(--gold))]', ROW)}>
              <AgentFigure agent={p} className="h-[114px] w-[114px]" />
              <h3 className={NAME}><span className="sr-only">Enrol with the </span><span className="ag-underline">{agentTitle(c.name)}</span></h3>
            </EnrolCard>
          </li>
        );
      })}
      {soon.length > 0 && (
        <li className={cx('min-w-0', ROW)}>
          <ul className="grid h-[114px] w-[114px] shrink-0 grid-cols-2 place-items-center">
            {soon.slice(0, 4).map((n) => (
              <li key={n} title={agentTitle(n)}><AgentFigure agent={n} className="h-[55px] w-[55px]" /><span className="sr-only">{agentTitle(n)}</span></li>
            ))}
          </ul>
          <h3 className={cx(NAME, '!text-fg-muted')}>{soon.length} more coming soon</h3>
        </li>
      )}
    </ul>
  );
}
