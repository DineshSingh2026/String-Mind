/**
 * The Founding Agents (one per course) as portrait cards: the agent's picture, then its name. The whole card is the link
 * to enrol. The live courses come from GET /public/courses (see catalogue.ts), followed by the agents that are coming.
 * Prices are on /pricing and in the app; measured results, including the courses with no uplift, are on /results.
 * Server component; only the enrol links are client.
 */
import type { CSSProperties } from 'react';
import { AgentAvatar, AgentScene, agentTitle, personaFor } from '@/components/brand/AgentAvatar';
import { COMING_COURSES, type CourseView } from './courses';
import { EnrolCard } from './enrol';
import { cx } from '../primitives';

const NAME = 'v2-serif text-[clamp(17px,.85rem+.6vw,22px)] leading-tight text-fg [text-wrap:balance]';

export function CourseCatalogue({ courses, className }: { courses: CourseView[]; className?: string }) {
  const soon = COMING_COURSES.filter((n) => !courses.some((c) => c.name === n));
  return (
    <ul className={cx('grid grid-cols-2 gap-3 sm:gap-5 lg:grid-cols-4', className)}>
      {courses.map((c) => {
        const p = personaFor(c.id);
        return (
          <li key={c.id} className="flex min-w-0">
            <EnrolCard style={{ ['--ag' as string]: p.color } as CSSProperties}
              className="v2-card v2-lift group flex w-full flex-col overflow-hidden rounded-[24px] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[rgb(var(--gold))]">
              <AgentScene agent={p} />
              <div className="flex min-h-[68px] flex-1 items-center justify-center px-3 py-3 text-center sm:min-h-[76px] sm:px-4">
                <h3 className={NAME}><span className="sr-only">Enrol with the </span>{agentTitle(c.name)}</h3>
              </div>
            </EnrolCard>
          </li>
        );
      })}
      {soon.length > 0 && (
        <li className="uc-soon flex min-w-0 flex-col overflow-hidden rounded-[24px]">
          <ul className="grid flex-1 grid-cols-2 content-center gap-x-1 gap-y-3 p-3 sm:gap-x-2 sm:gap-y-5 sm:p-5">
            {soon.map((n) => (
              <li key={n} className="flex min-w-0 flex-col items-center gap-1.5 text-center">
                <AgentAvatar agent={n} size={80} badge={false} ring={false} className="uc-soon-av" />
                <span className="text-[11.5px] font-medium leading-tight text-fg-muted sm:text-[12.5px]">{n}</span>
              </li>
            ))}
          </ul>
          <div className="flex min-h-[68px] items-center justify-center border-t border-dashed border-[rgb(var(--champagne)/.6)] px-3 py-3 text-center sm:min-h-[76px]">
            <h3 className={NAME}>Coming soon</h3>
          </div>
        </li>
      )}
    </ul>
  );
}
