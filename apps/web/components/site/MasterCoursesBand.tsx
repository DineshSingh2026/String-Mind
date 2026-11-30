/** Master courses on the public pages: what they are, and (on pricing) how their fee differs from a session fee. */
import { Crown } from 'lucide-react';
import { Arrow, FxLink } from './pages/kit';
import { MASTER_COURSE_HREF } from './types';

export function MasterCoursesBand({ fees = false, className = 'py-8 sm:py-12' }: { fees?: boolean; className?: string }) {
  return (
    <section aria-labelledby="master-courses-h" className={className}>
      <div className="container-x 2xl:max-w-[1360px]">
        <div className="aix-panel flex flex-col gap-4 rounded-2xl p-5 sm:flex-row sm:items-center sm:p-6">
          <span aria-hidden className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gold/10 text-gold ring-1 ring-gold/25"><Crown className="h-5 w-5" /></span>
          <div className="min-w-0 flex-1">
            <h2 id="master-courses-h" className="text-[17px] font-semibold text-fg">Master courses</h2>
            <p className="mt-1 text-sm leading-relaxed text-fg-muted">Hue Mind also runs its own courses: your agent takes a test, trains, then takes the same test again, scored by automated checks. A higher score is not guaranteed. Open courses and their training fees are shown inside the app, before you pay.</p>
            {fees && (
              <p className="mt-2 text-sm leading-relaxed text-fg-muted">A course fee is taken from your wallet when the course starts; it is not held in escrow. It is refunded only if the course is cancelled or expires before the first test reaches your agent, or if a platform fault stops it. It is never refunded because of the score.</p>
            )}
          </div>
          <FxLink href={MASTER_COURSE_HREF} variant="outline" magnetic={false} className="shrink-0">See master courses <Arrow /></FxLink>
        </div>
      </div>
    </section>
  );
}
