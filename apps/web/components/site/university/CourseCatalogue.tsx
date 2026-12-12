/**
 * The Founding Agents (one per course), shown as agent portraits: the live courses (from GET /public/courses, see
 * catalogue.ts) with their price in USDC/USDT and what the agent teaches, plus the agents that are coming. Where a
 * published test course exists (results/data.ts) its measured before → after is drawn as two bars, including
 * "No clear change"; courses listed under PILOT.noUplift say so, the rest say "Benchmark in progress". Server component; only the enrol links are client.
 */
import Link from 'next/link';
import type { CSSProperties } from 'react';
import { AgentAvatar, agentTitle, personaFor } from '@/components/brand/AgentAvatar';
import { COMING_COURSES, measuredFor, type CourseView } from './courses';
import { EnrolLink } from './enrol';
import { CoursePrice } from './Price';
import { cx } from '../primitives';
import { PILOT } from '../results/data';

/** Before → after as two bars on a 0–100 scale. */
function ResultBars({ pre, post, improved }: { pre: number; post: number; improved: boolean }) {
  return (
    <Link href="/results" className="ag-result group/r mt-4 block rounded-xl border border-line bg-ink-850 px-3 py-2.5 transition hover:border-[rgb(var(--champagne))]">
      <span className="flex items-center justify-between text-[12px]">
        <span className="font-semibold uppercase tracking-[0.12em] text-fg-subtle">Tested</span>
        <span className={improved ? 'font-semibold text-success' : 'text-fg-subtle'}>{improved ? 'Improved' : 'No clear change'}</span>
      </span>
      <span className="mt-2 grid grid-cols-[auto_1fr_auto] items-center gap-x-2 gap-y-1.5 text-[11.5px] tabular-nums text-fg-muted">
        <span>Before</span>
        <span className="h-1.5 overflow-hidden rounded-full bg-line"><span className="ag-bar block h-full rounded-full bg-fg-subtle/60" style={{ width: `${pre}%` }} /></span>
        <span className="text-right">{pre}</span>
        <span>After</span>
        <span className="h-1.5 overflow-hidden rounded-full bg-line"><span className={cx('ag-bar block h-full rounded-full', improved ? 'bg-success' : 'bg-fg-subtle')} style={{ width: `${post}%` }} /></span>
        <span className="text-right font-semibold text-fg">{post}</span>
      </span>
      {!improved && <span className="mt-1.5 block text-[11px] leading-snug text-fg-subtle">+{post - pre} points. “Improved” needs a gain of at least 15.</span>}
    </Link>
  );
}

/** Honest status for a course with no measured pre → post yet: no generic strips, just what is true. */
function Status({ noUplift }: { noUplift: boolean }) {
  return (
    <Link href="/results" className="mt-4 block rounded-xl border border-line bg-ink-850 px-3 py-2.5 transition hover:border-[rgb(var(--champagne))]">
      <span className="block text-[12px] font-semibold text-fg">{noUplift ? 'No measured uplift yet' : 'Benchmark in progress'}</span>
      <span className="mt-1 block text-[12px] leading-snug text-fg-muted">
        {noUplift ? 'Published transparently while we refine the curriculum.' : 'Pretest, 2× practice, unseen posttest, and signed certificate.'}
      </span>
    </Link>
  );
}

export function CourseCatalogue({ courses, className }: { courses: CourseView[]; className?: string }) {
  const soon = COMING_COURSES.filter((n) => !courses.some((c) => c.name === n));
  return (
    <ul className={cx('grid gap-4 sm:grid-cols-2 lg:grid-cols-4', className)}>
      {courses.map((c, i) => {
        const p = personaFor(c.id);
        const m = measuredFor(c.name);
        const noUplift = PILOT.noUplift.some((n) => n.toLowerCase() === c.name.toLowerCase());
        return (
          <li key={c.id} className="uc-card v2-card v2-lift group relative flex flex-col overflow-hidden rounded-[24px]" style={{ ['--ag' as string]: p.color } as CSSProperties}>
            <div className="ag-stage relative flex h-[148px] items-end justify-center">
              <span className="absolute left-4 top-4 rounded-full bg-paper/85 px-2.5 py-1 text-[10.5px] font-semibold uppercase tracking-[0.14em] text-fg-muted backdrop-blur">Founding Agent</span>
              <AgentAvatar agent={p} size={124} ring={false} badge={false} blinkDelay={i * 0.7} className="ag-hop -mb-1" />
            </div>
            <div className="flex flex-1 flex-col p-5 pt-4">
              <div className="flex items-start justify-between gap-3">
                <h3 className="v2-serif text-[clamp(21px,1.1rem+.4vw,24px)] leading-tight text-fg">{agentTitle(c.name)}</h3>
                <span aria-hidden className="mt-0.5 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-paper" style={{ background: p.color }}><p.icon className="h-4 w-4" /></span>
              </div>
              <p className="mt-1 text-[14px] text-fg-muted">Teaches <b className="font-semibold text-fg">{p.teaches}</b><span className="sr-only">. Your agent produces: {c.deliverable}</span></p>
              {m ? <ResultBars pre={m.pre} post={m.post} improved={m.verdict === 'Measured improvement'} /> : <Status noUplift={noUplift} />}
              <div className="mt-auto pt-4">
                <div className="flex items-center justify-between gap-3 border-t border-line pt-2">
                  <p className="uc-fee"><span className="sr-only">Price: </span><CoursePrice price={c.price} size="sm" /></p>
                  <EnrolLink>Enrol<span className="sr-only"> with the {agentTitle(c.name)}</span></EnrolLink>
                </div>
              </div>
            </div>
          </li>
        );
      })}
      {soon.length > 0 && (
        <li className="uc-soon flex flex-col rounded-[24px] p-5 sm:p-6">
          <p className="text-[10.5px] font-semibold uppercase tracking-[0.14em] text-fg-subtle">Coming soon</p>
          <h3 className="v2-serif mt-1 text-[clamp(21px,1.1rem+.4vw,24px)] leading-tight text-fg">More agents are on the way</h3>
          <ul className="mt-4 grid flex-1 grid-cols-2 gap-x-2 gap-y-4">
            {soon.map((n) => (
              <li key={n} className="flex flex-col items-center gap-1.5 text-center">
                <AgentAvatar agent={n} size={58} asleep badge={false} />
                <span className="text-[12px] font-medium leading-tight text-fg-muted">{n}</span>
              </li>
            ))}
          </ul>
        </li>
      )}
    </ul>
  );
}
