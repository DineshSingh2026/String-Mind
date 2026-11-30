'use client';
/** Result surfaces for one course: score board and verdict, taught-check comparison, held-out aggregate, lessons. */
import Link from 'next/link';
import type { ReactNode } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { ArrowRight, Brain, Check, CheckCircle2, ClipboardList, EyeOff, Minus, NotebookPen, Wrench, X } from 'lucide-react';
import { ScoreRing, StatusChip, cn } from '@/components/ui';
import { Eyebrow, PanelHead, Surface } from '@/components/app/train/kit';
import { CHANGE_META, REPEAT_ATTEMPT_NOTE, checkChange, isActive, signed, verdictCopy } from './model';
import type { CourseView, TaughtCheckRow } from './types';

const TONE_TEXT: Record<string, string> = { mint: 'text-mint', coral: 'text-coral', gold: 'text-gold-soft', neutral: 'text-fg' };

function ScoreFigure({ label, score, caption }: { label: string; score: number | null; caption: string }) {
  return (
    <div className="flex min-w-0 flex-col items-center text-center">
      <Eyebrow>{label}</Eyebrow>
      <ScoreRing score={score} size={104} showGate={false} tone="electric" label={`${label} score`} className="mt-3" />
      <p className="mt-2 text-xs text-fg-subtle">{caption}</p>
    </div>
  );
}

/** While a course runs, the API holds back the pre-test result (it is already scored once training starts). */
export const preWithheld = (c: Pick<CourseView, 'status'>) => c.status === 'practice' || c.status === 'lessons' || c.status === 'post';
const WITHHELD = 'Scores are shown when the course finishes';

export function ScoreBoard({ course }: { course: CourseView }) {
  const { preScore: pre, postScore: post } = course;
  const v = course.status === 'completed' ? verdictCopy(pre, post, course.verdict) : null;
  const live = isActive(course.status);
  // a refunded enrolment's scores are hidden by the API, which is not the same as "not measured"
  const refunded = course.paymentStatus === 'refunded';
  const d = pre != null && post != null ? post - pre : null;
  const caption = (n: number | null, k: 'pre' | 'post') => (course.progress?.checkerError[k] ? 'Checker error' : n != null ? 'Automated checks' : refunded ? 'Refunded: not shown'
    : k === 'pre' && preWithheld(course) ? WITHHELD : live ? 'Not scored yet' : 'Not measured');
  return (
    <Surface raised tone={v?.tone ?? 'electric'} className="overflow-hidden">
      <div className="grid grid-cols-2 items-start gap-4 p-5 sm:grid-cols-3 sm:p-7">
        <ScoreFigure label="Before training" score={pre} caption={caption(pre, 'pre')} />
        <ScoreFigure label="After training" score={post} caption={caption(post, 'post')} />
        <div className="col-span-2 flex min-w-0 flex-col items-center justify-center border-t border-white/[0.07] pt-4 text-center sm:col-span-1 sm:h-full sm:border-l sm:border-t-0 sm:pt-0">
          <Eyebrow>Change</Eyebrow>
          <p className={cn('mt-2 font-display text-[44px] font-semibold leading-none tabular-nums', d == null ? 'text-fg-subtle' : TONE_TEXT[v?.tone ?? 'neutral'])}>{d == null ? '—' : signed(d)}</p>
          <p className="mt-2 text-xs text-fg-subtle">{d != null ? 'points out of 100' : refunded ? 'Refunded: not shown' : live ? 'Shown when the course finishes' : 'Needs both scores'}</p>
        </div>
      </div>
      <div className="border-t border-white/[0.07] bg-ink-950/35 px-5 py-4 sm:px-7">
        {v && (
          <>
            <div className="flex flex-wrap items-center gap-2">
              <StatusChip tone={v.tone} dot>{v.label}</StatusChip>
              {v.low && <StatusChip tone="warning">Post-training score below 40/100</StatusChip>}
            </div>
            <p className="mb-1 mt-2 text-sm leading-relaxed text-fg">{v.sentence}</p>
          </>
        )}
        <p className="text-xs text-fg-subtle">{REPEAT_ATTEMPT_NOTE}</p>
      </div>
    </Surface>
  );
}

function Mark({ value, when, hidden }: { value: boolean | null; when: string; hidden?: boolean }) {
  const text = value == null ? (hidden ? 'shown when the course finishes' : 'not scored') : value ? 'passed' : 'failed';
  return (
    <span role="img" aria-label={`${when}: ${text}`} title={`${when}: ${text}`}
      className={cn('inline-grid h-6 w-6 shrink-0 place-items-center rounded-full border', value == null ? 'border-line text-fg-subtle' : value ? 'border-mint/35 bg-mint/10 text-mint' : 'border-coral/35 bg-coral/10 text-coral')}>
      {value == null ? <Minus className="h-3 w-3" aria-hidden /> : value ? <Check className="h-3.5 w-3.5" aria-hidden /> : <X className="h-3.5 w-3.5" aria-hidden />}
    </span>
  );
}

export function TaughtChecks({ rows, active, withheld, refunded }: { rows: TaughtCheckRow[]; active: boolean; withheld?: boolean; refunded?: boolean }) {
  const passed = (k: 'pre' | 'post') => (rows.some((r) => r[k] != null) ? `${rows.filter((r) => r[k] === true).length}/${rows.length}` : '—');
  return (
    <Surface className="overflow-hidden">
      <PanelHead icon={<ClipboardList />} tone="electric" title="Taught checks" sub={rows.length ? (withheld && rows.every((r) => r.pre == null && r.post == null) ? WITHHELD : `Passed before ${passed('pre')} · after ${passed('post')}`) : 'What the master teaches, checked both times'} />
      {!rows.length ? (
        <p className="px-5 py-8 text-center text-sm text-fg-muted">{refunded ? 'Check results are not shown for a refunded enrolment.' : active ? 'Check results are shown when the course finishes.' : 'No check results were recorded for this course.'}</p>
      ) : (
        <table className="w-full table-fixed text-left text-sm">
          <caption className="sr-only">Taught checks before and after training</caption>
          <thead>
            <tr className="border-b border-white/[0.06] text-[10.5px] uppercase tracking-[0.12em] text-fg-subtle">
              <th scope="col" className="px-4 py-2.5 font-semibold sm:px-5">Check</th>
              <th scope="col" className="w-12 py-2.5 text-center font-semibold">Pre</th>
              <th scope="col" className="w-14 py-2.5 pr-2 text-center font-semibold sm:w-12 sm:pr-0">Post</th>
              <th scope="col" className="hidden w-40 px-5 py-2.5 text-right font-semibold sm:table-cell">Result</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-white/[0.05]">
            {rows.map((r, i) => {
              const ch = checkChange(r); const m = CHANGE_META[ch];
              return (
                <tr key={`${r.label}-${i}`} className={cn(ch === 'fixed' && 'bg-mint/[0.04]', ch === 'broke' && 'bg-coral/[0.04]')}>
                  <th scope="row" className="break-words px-4 py-3 font-normal leading-snug text-fg sm:px-5">
                    {r.label}
                    {ch !== 'pending' && <span className="mt-1.5 block sm:hidden"><StatusChip size="sm" tone={m.tone}>{m.label}</StatusChip></span>}
                  </th>
                  <td className="py-3 text-center"><Mark value={r.pre} when="Before training" hidden={withheld} /></td>
                  <td className="py-3 pr-2 text-center sm:pr-0"><Mark value={r.post} when="After training" /></td>
                  <td className="hidden px-5 py-3 text-right sm:table-cell">{ch === 'pending' ? <span className="text-xs text-fg-subtle">—</span> : <StatusChip size="sm" tone={m.tone}>{m.label}</StatusChip>}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
    </Surface>
  );
}

export function HeldOutPanel({ heldOut, hiddenNote }: { heldOut: CourseView['heldOut']; hiddenNote?: string }) {
  const reduce = useReducedMotion();
  const bar = (label: string, n: number | null, color: string) => (
    <div>
      <div className="flex items-baseline justify-between gap-2 text-sm">
        <span className="text-fg-muted">{label}</span>
        <span className="font-display font-semibold tabular-nums">{n == null ? '—' : `${Math.round(n)}%`}</span>
      </div>
      <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-ink-800" role="img" aria-label={`${label}: ${n == null ? 'not scored' : `${Math.round(n)} percent passed`}`}>
        {n != null && <motion.div className="h-full origin-left rounded-full" style={{ width: `${Math.max(0, Math.min(100, n))}%`, background: color }} initial={reduce ? false : { scaleX: 0 }} animate={{ scaleX: 1 }} transition={{ duration: 0.8 }} />}
      </div>
    </div>
  );
  return (
    <Surface className="overflow-hidden">
      <PanelHead icon={<EyeOff />} tone="violet" title="Held-out checks" sub="Never shown during training" />
      <div className="space-y-4 p-5">
        {bar('Before training', heldOut.pre, 'rgb(var(--violet) / 0.55)')}
        {bar('After training', heldOut.post, 'rgb(var(--violet))')}
        {hiddenNote && <p className="text-xs font-medium text-fg-muted">{hiddenNote}</p>}
        <p className="text-xs leading-relaxed text-fg-subtle">Only the share passed is shown. Individual held-out checks stay private so the test stays meaningful.</p>
      </div>
    </Surface>
  );
}

function LessonList({ title, icon, items, empty, tone }: { title: string; icon: ReactNode; items: string[]; empty: string; tone: string }) {
  return (
    <div className="min-w-0">
      <p className={cn('flex items-center gap-2 text-[13px] font-semibold [&_svg]:h-4 [&_svg]:w-4', tone)}>{icon}{title}</p>
      {items.length ? (
        <ul className="mt-2 space-y-1.5">{items.map((t, i) => <li key={`${t}-${i}`} className="flex gap-2 text-sm leading-snug text-fg-muted"><span aria-hidden className="mt-[7px] h-1.5 w-1.5 shrink-0 rounded-full bg-white/25" /><span className="min-w-0 break-words">{t}</span></li>)}</ul>
      ) : <p className="mt-2 text-sm text-fg-subtle">{empty}</p>}
    </div>
  );
}

export function LessonsPanel({ course }: { course: CourseView }) {
  const active = isActive(course.status);
  const compared = course.taughtChecks.some((r) => r.pre != null && r.post != null);
  const learnable = course.taughtChecks.filter((r) => !r.gate);
  const fixed = learnable.filter((r) => checkChange(r) === 'fixed').map((r) => r.label);
  const remaining = learnable.filter((r) => r.post === false).map((r) => r.label);
  const note = course.lessons?.note;
  const saved = !!course.lessons?.savedToMemory;
  const reason = course.lessons?.memoryReason;
  return (
    <Surface className="overflow-hidden">
      <PanelHead icon={<NotebookPen />} tone="gold" title="Lessons learnt" sub={<span className="whitespace-normal">From the check results and the agent’s own note</span>} />
      <div className="space-y-5 p-5">
        {compared ? (
          <div className="grid gap-5 md:grid-cols-2">
            <LessonList title="Fixed after training" tone="text-mint" icon={<CheckCircle2 />} items={fixed} empty="No taught check went from failing to passing." />
            <LessonList title="Still to work on" tone="text-warning" icon={<Wrench />} items={remaining} empty="No taught check was failing in the post-test." />
          </div>
        ) : <p className="text-sm text-fg-muted">{course.paymentStatus === 'refunded' ? 'A refunded enrolment shows no before-and-after comparison.' : active ? 'What was fixed and what still needs work is filled in after the post-test.' : 'There is no before-and-after comparison for this course.'}</p>}

        <div className="rounded-2xl border border-white/[0.07] bg-ink-950/50 p-4">
          <Eyebrow>The agent’s own notes</Eyebrow>
          {note ? <p className="mt-2 whitespace-pre-wrap break-words text-sm leading-relaxed text-fg">{note}</p>
            : <p className="mt-2 text-sm text-fg-subtle">{course.paymentStatus === 'refunded' ? 'Not shown for a refunded enrolment.' : course.status === 'pre' || course.status === 'practice' || course.status === 'lessons' ? 'The agent writes this note after practice.' : 'No lessons note was accepted for this course.'}</p>}
        </div>

        <p className="flex items-start gap-2.5 text-sm text-fg-muted">
          {saved ? <Brain className="mt-0.5 h-4 w-4 shrink-0 text-mint" aria-hidden /> : <ArrowRight className="mt-0.5 h-4 w-4 shrink-0 text-fg-subtle" aria-hidden />}
          <span>{saved ? <>The lessons were saved to this agent’s platform memory. <Link href="/app/knowledge?tab=memories" className="font-medium text-electric-soft underline-offset-2 hover:underline">See it in Knowledge bank, under Memories</Link>.</>
            : reason ? reason
              : course.paymentStatus === 'refunded' ? 'Lessons are not shown for a refunded enrolment.'
              : active ? 'Nothing has been written to memory yet. That happens when the course completes, if you allowed it.'
              : 'Nothing was written to this agent’s platform memory.'}</span>
        </p>
      </div>
    </Surface>
  );
}
