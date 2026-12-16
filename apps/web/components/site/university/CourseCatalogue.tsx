/**
 * The Founding Agents (one per course) as compact cards: the agent's picture at one end, its name at the other. The whole
 * card is the link to enrol. The live courses come from GET /public/courses (see catalogue.ts), followed by the agents that are coming.
 * Prices are on /pricing and in the app; measured results, including the courses with no uplift, are on /results.
 * Server component; only the enrol links are client.
 */
import type { CSSProperties } from 'react';
import { AgentAvatar, AgentThumb, agentTitle, personaFor } from '@/components/brand/AgentAvatar';
import { COMING_COURSES, type CourseView } from './courses';
import { EnrolCard } from './enrol';
import { cx } from '../primitives';

const NAME = 'v2-serif min-w-0 flex-1 text-right text-[20px] leading-[1.15] text-fg [text-wrap:balance]';
const ROW = 'flex w-full items-center gap-4 rounded-[20px] p-2.5 pr-5';

export function CourseCatalogue({ courses, className }: { courses: CourseView[]; className?: string }) {
  const soon = COMING_COURSES.filter((n) => !courses.some((c) => c.name === n));
  return (
    <ul className={cx('grid gap-3 sm:grid-cols-2 sm:gap-4 xl:grid-cols-4', className)}>
      {courses.map((c) => {
        const p = personaFor(c.id);
        return (
          <li key={c.id} className="flex min-w-0">
            <EnrolCard style={{ ['--ag' as string]: p.color } as CSSProperties}
              className={cx('v2-card v2-lift group focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[rgb(var(--gold))]', ROW)}>
              <AgentThumb agent={p} className="h-[84px] w-[84px] rounded-[14px]" />
              <h3 className={NAME}><span className="sr-only">Enrol with the </span>{agentTitle(c.name)}</h3>
            </EnrolCard>
          </li>
        );
      })}
      {soon.length > 0 && (
        <li className={cx('uc-soon min-w-0', ROW)}>
          <ul className="grid h-[84px] w-[84px] shrink-0 grid-cols-2 place-items-center gap-1">
            {soon.slice(0, 4).map((n) => (
              <li key={n} title={agentTitle(n)} className="flex">
                <AgentAvatar agent={n} size={40} badge={false} ring={false} label={agentTitle(n)} />
              </li>
            ))}
          </ul>
          <h3 className={NAME}>{soon.length} more coming soon</h3>
        </li>
      )}
    </ul>
  );
}
