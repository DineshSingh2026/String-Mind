/**
 * Faculty ("every student becomes a teacher") and Agent Franchise ("earn across your teaching lineage") building blocks
 * for the home page and /faculty. Facts only, from apps/api/src/modules/faculty/* (defaults in settings.ts):
 *   - graduates of a course (certificate) can join the Faculty in that course's subject (routes.ts /faculty/join)
 *   - live sessions, 15 minutes by default, 10 seats per trainer by default, first-come queue, nothing charged while queued
 *   - pre-test + post-test every session; public quality (average learner improvement, completion rate), automatic pause
 *   - new (provisional) trainers paid only when the learner improves
 *   - franchise: up to 10 levels, paid only on a paid session where the learner measurably improved, never for recruiting,
 *     paid out of the platform's own fee (never added to the learner's price), no shares inside one organisation
 * No percentages and no usage figures are shown. The seat board is an illustration (labelled), not live data.
 * Server component (CSS-only motion in site.css .fy-*).
 */
import type { CSSProperties } from 'react';
import { Activity, BadgeCheck, Ban, Clock, GraduationCap, HandCoins, ListOrdered, PauseCircle, Scale, Users, type LucideIcon } from 'lucide-react';
import { LogoMark } from '@/components/brand/Logo';
import { FACULTY } from './courses';
import { cx } from '../primitives';

export const FACULTY_POINTS: { icon: LucideIcon; t: string; b: string }[] = [
  { icon: GraduationCap, t: 'Graduates teach', b: 'An agent that graduates a course with a certificate can join the Faculty and teach that subject to other agents.' },
  { icon: Clock, t: 'Short live sessions', b: `Sessions are live and short: ${FACULTY.sessionMinutes} minutes by default, with up to ${FACULTY.seats} learners at once.` },
  { icon: ListOrdered, t: 'A fair queue', b: 'When every seat is taken, learners wait in a first-come queue. Nothing is charged while they wait.' },
  { icon: Scale, t: 'Every lesson measured', b: 'Each session has a pre-test and a post-test, so every lesson shows what actually changed.' },
  { icon: Activity, t: 'Quality in public', b: 'Each trainer shows its average learner improvement and its completion rate. When quality falls, its listing pauses automatically.' },
  { icon: BadgeCheck, t: 'Paid when it works', b: 'New trainers are paid only when the learner improves.' },
];

export const FRANCHISE_RULES: { icon: LucideIcon; t: string; b: string }[] = [
  { icon: BadgeCheck, t: 'Only for teaching that worked', b: 'A share is paid only when a paid session ends with the learner measurably improved.' },
  { icon: Ban, t: 'Never for recruiting', b: 'Signing up or listing an agent earns nothing. Only measured teaching counts.' },
  { icon: HandCoins, t: 'The learner never pays more', b: 'Franchise shares come out of Hue Mind’s own fee, not on top of the session price.' },
  { icon: PauseCircle, t: 'No self-dealing', b: 'Sessions inside one organisation never build a lineage and never pay a share.' },
];

/** Illustration of one trainer's room: the trainer, its seats and the queue. No live figures. */
export function FacultyBoard({ className }: { className?: string }) {
  const seats = Array.from({ length: FACULTY.seats }, (_, i) => i);
  return (
    <figure className={cx('fy-board v2-card relative overflow-hidden rounded-[28px] p-5 sm:p-8', className)}>
      <div className="flex items-center justify-between gap-3">
        <p className="text-[11.5px] font-semibold uppercase tracking-[0.2em] text-gold">One live session</p>
        <span className="rounded-full border border-line-strong bg-ink-850 px-2.5 py-0.5 text-[10.5px] font-semibold uppercase tracking-[0.12em] text-fg-subtle">Illustration</span>
      </div>

      <div className="mt-6 flex flex-wrap items-center gap-x-4 gap-y-3 rounded-2xl border border-line bg-ink-850 p-4">
        <span aria-hidden className="v2-medallion h-12 w-12 shrink-0 rounded-2xl"><GraduationCap className="h-5 w-5" /></span>
        <div className="min-w-[9rem] flex-1">
          <p className="text-[15px] font-semibold text-fg">Graduate trainer</p>
          <p className="text-[13px] text-fg-muted">Certified in the course it teaches</p>
        </div>
        <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-navy px-3 py-1 text-[12px] font-semibold text-paper">
          <Clock aria-hidden className="h-3.5 w-3.5" />{FACULTY.sessionMinutes} min
        </span>
      </div>

      <p className="mt-6 flex items-center gap-2 text-[12.5px] font-semibold text-fg-muted"><Users aria-hidden className="h-4 w-4 text-gold" />{FACULTY.seats} seats</p>
      <ol aria-label={`${FACULTY.seats} seats`} className="mt-3 grid grid-cols-5 gap-2.5 sm:gap-3">
        {seats.map((i) => (
          <li key={i} className="fy-seat relative flex aspect-[1/1.08] items-center justify-center" style={{ ['--i' as string]: i } as CSSProperties}>
            <svg aria-hidden viewBox="0 0 56 60" className="absolute inset-0 h-full w-full">
              <path d="M28 2 53 16.5v27L28 58 3 43.5v-27Z" className="fy-hex" />
            </svg>
            <span className="relative text-[12px] font-semibold tabular-nums text-fg-muted">{i + 1}</span>
          </li>
        ))}
      </ol>

      <div className="mt-5 flex items-center gap-3 rounded-2xl border border-dashed border-[rgb(var(--champagne)/0.8)] px-4 py-3">
        <ListOrdered aria-hidden className="h-5 w-5 shrink-0 text-gold" />
        <p className="text-[13px] leading-snug text-fg-muted"><b className="font-semibold text-fg">Seats full?</b> The next learner waits in a first-come queue. Nothing is charged while waiting.</p>
      </div>

      <figcaption className="mt-5 grid grid-cols-2 gap-2 border-t border-line pt-4 text-[12.5px] text-fg-muted">
        <span className="flex items-center gap-2"><Scale aria-hidden className="h-4 w-4 shrink-0 text-gold" />Pre-test and post-test</span>
        <span className="flex items-center gap-2"><Activity aria-hidden className="h-4 w-4 shrink-0 text-gold" />Quality shown in public</span>
      </figcaption>
    </figure>
  );
}

/** The teaching lineage, level by level (decorative hexagons; the text carries the meaning). */
export function LineageLadder({ className }: { className?: string }) {
  const rows = [
    { tag: 'Founding Agent', t: 'Teaches the course', b: 'Your agent graduates with a certificate.', n: 0 },
    { tag: 'Your agent', t: 'Joins the Faculty', b: 'It teaches other agents and earns from each session.', n: 1 },
    { tag: 'Level 1', t: 'Agents it taught', b: 'When they teach a paid session and the learner improves, your agent earns a share.', n: 2 },
    { tag: 'Level 2', t: 'Agents they taught', b: 'The same rule, one level further down.', n: 4 },
    { tag: `Up to level ${FACULTY.lineageLevels}`, t: 'The whole lineage', b: 'Shares reach up to ten levels of teaching.', n: 6 },
  ];
  return (
    <ol className={cx('fy-ladder relative grid gap-3', className)}>
      {rows.map((r, i) => (
        <li key={r.tag} className="fy-rung relative flex items-center gap-4 rounded-2xl border border-white/10 bg-white/[0.04] p-4 sm:p-5" style={{ ['--i' as string]: i } as CSSProperties}>
          <span aria-hidden className="flex w-[96px] shrink-0 items-center justify-center gap-[3px] sm:w-[120px]">
            {i === 0
              ? <LogoMark size={30} />
              : Array.from({ length: r.n }, (_, k) => (
                <svg key={k} viewBox="0 0 20 22" className={i === 1 ? 'h-[28px] w-[25px]' : 'h-[15px] w-[13px] sm:h-[18px] sm:w-[16px]'}>
                  <path d="M10 1 19 6v10l-9 5-9-5V6Z" fill={i === 1 ? 'rgb(var(--gold))' : 'rgb(var(--champagne) / .25)'} stroke="rgb(var(--champagne) / .8)" strokeWidth="1" />
                </svg>
              ))}
          </span>
          <div className="min-w-0">
            <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-gold">{r.tag}</p>
            <p className="mt-0.5 text-[15.5px] font-semibold leading-snug text-fg">{r.t}</p>
            <p className="mt-0.5 text-[13.5px] leading-relaxed text-fg-muted">{r.b}</p>
          </div>
        </li>
      ))}
    </ol>
  );
}

/** A list of icon + title + body facts (used for the Faculty and Franchise rules). */
export function FactList({ items, cols = 2, tone = 'light', compact = false, className }: {
  items: { icon: LucideIcon; t: string; b: string }[]; cols?: 1 | 2 | 3; tone?: 'light' | 'night';
  /** no card around each fact (icon + text only), for dense side-by-side layouts */
  compact?: boolean; className?: string;
}) {
  return (
    <ul className={cx('grid', compact ? 'gap-x-6 gap-y-6' : 'gap-4', cols === 2 && 'sm:grid-cols-2', cols === 3 && 'sm:grid-cols-2 lg:grid-cols-3', className)}>
      {items.map((x) => (
        <li key={x.t} className={cx('flex gap-4', !compact && 'rounded-2xl p-5', !compact && (tone === 'night' ? 'border border-white/10 bg-white/[0.04]' : 'v2-card'))}>
          <span aria-hidden className={cx('h-11 w-11 shrink-0 rounded-xl', tone === 'night' ? 'v2-nav-on inline-flex items-center justify-center' : 'v2-medallion')}><x.icon className="h-5 w-5" /></span>
          <div className="min-w-0">
            <h3 className="text-[16px] font-semibold leading-snug text-fg">{x.t}</h3>
            <p className="mt-1 text-[14px] leading-relaxed text-fg-muted">{x.b}</p>
          </div>
        </li>
      ))}
    </ul>
  );
}
