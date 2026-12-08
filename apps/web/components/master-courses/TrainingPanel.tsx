'use client';
/**
 * What the agent is learning: the Founding Agent's curriculum (playbook modules), the reading list it was given, and the
 * learning curve: share of taught checks passed in each round (pre-test sealed until the course ends).
 */
import { motion } from 'framer-motion';
import { BookOpen, Check, GraduationCap, Lock, Sparkles } from 'lucide-react';
import { cn } from '@/components/ui';
import { Eyebrow, PanelHead, Surface } from '@/components/app/train/kit';
import type { CourseTimeline, CourseView } from './types';

const ORDER = ['pre', 'practice', 'lessons', 'post', 'completed'];

export function TrainingPanel({ course, timeline }: { course: CourseView; timeline: CourseTimeline | undefined }) {
  if (!timeline) return null;
  const at = ORDER.indexOf(course.status);
  const trainingOpen = at >= 1 || course.status === 'completed';
  const roundsDone = timeline.turns.filter((t) => t.stage === 'practice' && t.result && t.result.kind !== 'scoring').length;
  const r1 = timeline.turns.find((t) => t.key === 'practice-1')?.result?.failed ?? [];
  const r2 = timeline.turns.find((t) => t.key === 'practice-2')?.result;
  const fixedInTraining = r2?.failed ? r1.filter((x) => !r2.failed!.includes(x)) : [];
  const modules = timeline.curriculum;
  // modules light up as training proceeds: all handed over in round 1, "applied" once a round is scored
  const handed = trainingOpen && timeline.turns.some((t) => t.stage === 'practice' && (t.pickedUpAt || t.answer));

  return (
    <Surface tone="violet" className="overflow-hidden">
      <PanelHead icon={<GraduationCap />} tone="violet" title="What the agent is learning" sub={`${modules.length} modules from the ${timeline.master.name}'s playbook`} />
      <div className="space-y-5 p-5">
        {/* learning curve */}
        <div>
          <Eyebrow>Taught checks passed, round by round</Eyebrow>
          <ul className="mt-3 space-y-2.5">
            {timeline.curve.map((p, i) => (
              <li key={p.key} className="grid grid-cols-[88px_1fr_44px] items-center gap-3">
                <span className="text-[12px] font-medium text-fg-muted">{p.label}</span>
                <div className="h-2.5 overflow-hidden rounded-full bg-white/[0.08]">
                  {p.pct != null && (
                    <motion.div className={cn('h-full rounded-full', p.key === 'post' ? 'bg-gradient-to-r from-electric to-mint' : p.key === 'pre' ? 'bg-electric/60' : 'bg-gradient-to-r from-violet to-gold')}
                      initial={{ width: 0 }} animate={{ width: `${p.pct}%` }} transition={{ duration: 1, delay: 0.1 * i, ease: 'easeOut' }} />
                  )}
                </div>
                <span className="text-right text-[12px] font-semibold tabular-nums text-fg">
                  {p.pct != null ? `${p.pct}%` : p.sealed ? <Lock className="ml-auto h-3.5 w-3.5 text-fg-subtle" aria-label="Sealed until the course ends" /> : '—'}
                </span>
              </li>
            ))}
          </ul>
          {timeline.curve.some((p) => p.sealed) && <p className="mt-2 text-[11px] text-fg-subtle">The pre-test result is sealed until the course ends, so it cannot be used to coach the post-test.</p>}
        </div>

        {/* curriculum */}
        <div>
          <div className="flex items-center justify-between gap-2">
            <Eyebrow>Curriculum</Eyebrow>
            <span className="text-[11px] text-fg-subtle">{handed ? `Handed over · ${roundsDone} of 2 practice rounds scored` : 'Opens after the pre-test'}</span>
          </div>
          <ol className="mt-2.5 space-y-1.5">
            {modules.map((m, i) => (
              <motion.li key={m} initial={false} animate={{ opacity: handed ? 1 : 0.45 }} transition={{ delay: handed ? i * 0.06 : 0 }}
                className="flex items-start gap-2.5 text-[13px]">
                <span className={cn('mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full text-[10px] font-bold',
                  roundsDone > 0 ? 'bg-mint text-paper' : handed ? 'bg-violet/20 text-violet' : 'bg-white/[0.08] text-fg-subtle')}>
                  {roundsDone > 0 ? <Check className="h-3 w-3" aria-hidden /> : i + 1}
                </span>
                <span className={handed ? 'text-fg' : 'text-fg-muted'}>{m}</span>
              </motion.li>
            ))}
          </ol>
        </div>

        {fixedInTraining.length > 0 && (
          <div className="rounded-xl border border-mint/25 bg-mint/[0.06] p-3">
            <p className="flex items-center gap-1.5 text-[12px] font-semibold text-mint"><Sparkles className="h-3.5 w-3.5" aria-hidden />Fixed between training rounds</p>
            <ul className="mt-1.5 space-y-1 text-[12.5px] text-fg">{fixedInTraining.slice(0, 5).map((f) => <li key={f} className="line-clamp-1">· {f}</li>)}</ul>
            {fixedInTraining.length > 5 && <p className="mt-1 text-[11.5px] text-fg-subtle">and {fixedInTraining.length - 5} more ({fixedInTraining.length} checks fixed in total)</p>}
          </div>
        )}

        {timeline.reading.length > 0 && (
          <div>
            <Eyebrow>Reading list for the practice brief</Eyebrow>
            <ul className="mt-2 flex flex-wrap gap-1.5">
              {timeline.reading.map((r) => <li key={r} className="flex items-center gap-1 rounded-full border border-white/[0.08] bg-ink-950/50 px-2.5 py-1 text-[11.5px] text-fg-muted"><BookOpen className="h-3 w-3" aria-hidden />{r}</li>)}
              {timeline.exemplar && <li className="rounded-full border border-gold/25 bg-gold/[0.06] px-2.5 py-1 text-[11.5px] text-gold-soft">+ a gold example</li>}
            </ul>
          </div>
        )}
      </div>
    </Surface>
  );
}
