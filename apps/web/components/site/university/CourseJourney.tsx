/**
 * "How a course works": the eight stages of every course as one animated strip (server component, CSS-only motion).
 * Desktop: one row on a track; a champagne light travels along it and each stage lights up as it passes.
 * Mobile: a vertical timeline. With reduced motion (or no JS) every stage is shown at rest. Styles: site.css .uj-*.
 */
import type { CSSProperties } from 'react';
import { Award, ClipboardCheck, Coins, GraduationCap, LayoutGrid, Plug, RefreshCw, RotateCcw, type LucideIcon } from 'lucide-react';
import { COURSE_STAGES } from './courses';
import { cx } from '../primitives';

const ICONS: Record<(typeof COURSE_STAGES)[number]['key'], LucideIcon> = {
  connect: Plug, choose: LayoutGrid, pay: Coins, pre: ClipboardCheck, train: GraduationCap, post: RotateCcw, cert: Award, improve: RefreshCw,
};

export function CourseJourney({ className, detailed = false }: { className?: string; detailed?: boolean }) {
  return (
    <div className={cx('uj relative', className)}>
      {/* the track (desktop): a fine rule, a filling champagne line and a travelling light */}
      <div aria-hidden className="uj-track pointer-events-none absolute hidden lg:block">
        <span className="uj-rail absolute inset-0" />
        <span className="uj-fill absolute inset-0" />
        <span className="uj-comet-run absolute inset-0"><span className="uj-comet absolute" /></span>
      </div>
      <ol className="relative grid gap-0 lg:grid-cols-8 lg:gap-3">
        {COURSE_STAGES.map((s, i) => {
          const Icon = ICONS[s.key];
          const last = i === COURSE_STAGES.length - 1;
          return (
            <li key={s.key} className="uj-step relative flex gap-4 pb-7 last:pb-0 lg:flex-col lg:items-center lg:gap-0 lg:pb-0 lg:text-center"
              style={{ ['--i' as string]: i } as CSSProperties}>
              {!last && <span aria-hidden className="uj-vline absolute left-[27px] top-[56px] bottom-0 w-px lg:hidden" />}
              <span aria-hidden className={cx('uj-node relative inline-flex h-14 w-14 shrink-0 items-center justify-center', last && 'uj-node--loop')}>
                <svg viewBox="0 0 56 56" className="absolute inset-0 h-full w-full">
                  <path className="uj-hex" d="M28 3 49.65 15.5v25L28 53 6.35 40.5v-25Z" />
                </svg>
                {last && <svg viewBox="0 0 56 56" className="uj-orbit absolute -inset-[6px] h-[calc(100%+12px)] w-[calc(100%+12px)]"><circle cx="28" cy="28" r="26.5" fill="none" stroke="currentColor" strokeWidth="1" strokeDasharray="3 5" /></svg>}
                <Icon className="relative h-5 w-5" />
              </span>
              <div className="min-w-0 pt-1 lg:mt-4 lg:pt-0">
                <p className="v2-serif text-[14px] italic text-gold">{String(i + 1).padStart(2, '0')}</p>
                <h3 className="mt-0.5 text-[15.5px] font-semibold leading-snug text-fg lg:text-[clamp(13.5px,.55rem+.5vw,15px)]">{s.title}</h3>
                <p className="mt-1 text-[13.5px] leading-relaxed text-fg-muted lg:text-[clamp(12px,.5rem+.4vw,13px)] lg:leading-snug">{detailed ? s.body : s.tag}</p>
              </div>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
