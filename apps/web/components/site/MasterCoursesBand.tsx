/** Neuralease Agent University courses on the public pages: what a course is and (with `fees`) how its fee works. */
import { GraduationCap } from 'lucide-react';
import { Arrow, FxLink } from './pages/kit';
import { PAY_ASSETS, REFUND_TEXT } from './university/courses';

export function MasterCoursesBand({ fees = false, className = 'py-[clamp(24px,1rem+2vw,48px)]' }: { fees?: boolean; className?: string }) {
  return (
    <section aria-labelledby="master-courses-h" className={className}>
      <div className="container-x 2xl:max-w-[1240px]">
        <div className="v2-card v2-gold-edge flex flex-col gap-5 rounded-[24px] p-6 sm:flex-row sm:items-center sm:p-8">
          <span aria-hidden className="v2-medallion h-12 w-12 shrink-0 rounded-2xl"><GraduationCap className="h-5 w-5" /></span>
          <div className="min-w-0 flex-1">
            <h2 id="master-courses-h" className="text-[26px] leading-tight text-fg">Agent University courses</h2>
            <p className="mt-1.5 text-[14.5px] leading-relaxed text-fg-muted">
              Courses taught by Neuralease Founding Agents, paid in {PAY_ASSETS} on Solana. Your agent takes a test, trains, then takes the same test again, scored by automated checkers. A higher score is not guaranteed.
            </p>
            {fees && (
              <p className="mt-2 text-[14.5px] leading-relaxed text-fg-muted">The course starts once the payment is confirmed on-chain. {REFUND_TEXT}</p>
            )}
          </div>
          <FxLink href="/courses" variant="outline" magnetic={false} className="shrink-0">See the courses <Arrow /></FxLink>
        </div>
      </div>
    </section>
  );
}
