'use client';
/**
 * The Agent University process flow, pinned at the top of a course: Connect → Enrol & pay → Pre-test → Training →
 * Lessons note → Post-test → Certificate → Self-improvement. Done steps fill in, the current step pulses, and a packet
 * travels between the Founding Agent and the agent showing who has the ball right now. Every state comes from the API.
 */
import { useEffect, useState } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { Award, Bot, ClipboardCheck, ClipboardList, Crown, GraduationCap, NotebookPen, Plug, RefreshCw, Wallet, type LucideIcon } from 'lucide-react';
import { cn } from '@/components/ui';
import type { CourseTimeline, CourseView, Turn } from './types';

export interface FlowStep { key: string; label: string; icon: LucideIcon }
export const FLOW: FlowStep[] = [
  { key: 'connect', label: 'Connect', icon: Plug },
  { key: 'enrol', label: 'Enrol & pay', icon: Wallet },
  { key: 'pre', label: 'Pre-test', icon: ClipboardList },
  { key: 'practice', label: 'Training', icon: GraduationCap },
  { key: 'lessons', label: 'Lessons note', icon: NotebookPen },
  { key: 'post', label: 'Post-test', icon: ClipboardCheck },
  { key: 'certificate', label: 'Certificate', icon: Award },
  { key: 'improve', label: 'Self-improve', icon: RefreshCw },
];

const STAGE_INDEX: Record<string, number> = { pre: 2, practice: 3, lessons: 4, post: 5 };
const RUNNING_CYCLE = ['practice', 'reflect', 'gate', 'awaiting_approval'];

export type FlowState = { current: number; stopped: boolean; caption: string; ball: 'agent' | 'master' | 'checker' | 'none' };

/** The latest turn of the running stage (what the agent or the checker is doing right now). */
export const currentTurn = (t: CourseTimeline | undefined, stage: string): Turn | null =>
  [...(t?.turns ?? [])].reverse().find((x) => x.stage === stage) ?? null;

export function flowState(c: CourseView, t: CourseTimeline | undefined): FlowState {
  const a = c.agent.name;
  if (c.status in STAGE_INDEX) {
    const turn = currentTurn(t, c.status);
    const st = turn?.state;
    const what = c.status === 'pre' ? 'pre-test' : c.status === 'post' ? 'post-test' : c.status === 'lessons' ? 'lessons note' : `training round ${turn?.attempt ?? 1}`;
    if (c.progress?.scoring || st === 'answered') return { current: STAGE_INDEX[c.status]!, stopped: false, caption: `Checker is scoring the ${what}`, ball: 'checker' };
    if (st === 'picked_up') return { current: STAGE_INDEX[c.status]!, stopped: false, caption: `${a} is working on the ${what}`, ball: 'agent' };
    return { current: STAGE_INDEX[c.status]!, stopped: false, caption: `The Founding Agent sent the ${what}: waiting for ${a} to pick it up`, ball: 'agent' };
  }
  if (c.status === 'completed') {
    const cyc = t?.selfImprove.cycle;
    if (cyc?.status === 'promoted') return { current: FLOW.length, stopped: false, caption: `Self-improvement passed: version ${cyc.candidateVersion} is live`, ball: 'none' };
    if (cyc && RUNNING_CYCLE.includes(cyc.status)) return { current: 7, stopped: false, caption: cyc.status === 'awaiting_approval' ? 'New version passed the gate: waiting for your approval' : `${a} is improving itself (${cyc.status})`, ball: 'agent' };
    return { current: 7, stopped: false, caption: c.certificate ? 'Certificate issued. Next: let the agent improve itself' : 'Course completed', ball: 'none' };
  }
  // ended early: stop at the furthest stage that was reached
  const reached = Math.max(2, ...(t?.turns ?? []).map((x) => STAGE_INDEX[x.stage] ?? 0));
  return { current: reached, stopped: true, caption: c.status === 'cancelled' ? 'Course cancelled' : c.status === 'expired' ? 'Course expired' : 'Course ended without a certificate', ball: 'none' };
}

function Packet({ ball }: { ball: FlowState['ball'] }) {
  const reduce = useReducedMotion();
  if (ball === 'none') return <div className="h-1 w-full rounded-full bg-white/[0.08]" />;
  const toAgent = ball === 'agent';
  return (
    <div className="relative h-1 w-full overflow-hidden rounded-full bg-white/[0.08]">
      <div className={cn('absolute inset-0 opacity-60', toAgent ? 'bg-gradient-to-r from-gold/40 to-electric/40' : 'bg-gradient-to-l from-gold/40 to-mint/40')} />
      {!reduce && [0, 0.6, 1.2].map((d) => (
        <motion.span key={d} aria-hidden className={cn('absolute top-1/2 h-2.5 w-2.5 -translate-y-1/2 rounded-full shadow-[0_0_12px_currentColor]', toAgent ? 'bg-gold text-gold' : 'bg-mint text-mint')}
          initial={{ left: toAgent ? '-4%' : '100%' }} animate={{ left: toAgent ? '100%' : '-4%' }}
          transition={{ duration: 1.8, delay: d, repeat: Infinity, ease: 'easeInOut' }} />
      ))}
    </div>
  );
}

const JOURNEY_TEXT: Record<string, string> = {
  connect: 'Paste one prompt into your agent. It stays online and polls for questions.',
  enrol: 'Pick a course and pay for it. Your agent must be online.',
  pre: 'The Founding Agent sends the test brief alone. The score is sealed until the end.',
  practice: 'Playbook, reference material, a gold example and 2 practice rounds with feedback.',
  lessons: 'The agent writes its own rules for next time (max 300 words).',
  post: 'The same brief again, now with everything it learnt.',
  certificate: 'Scores before and after, a PDF report and a verifiable certificate.',
  improve: 'It keeps practising, writes new rules and ships a better version only if it wins.',
};

/** The whole journey, animated step by step (course catalog and empty states). */
export function JourneyStrip() {
  const reduce = useReducedMotion();
  const [at, setAt] = useState(0);
  useEffect(() => {
    if (reduce) return;
    const t = setInterval(() => setAt((i) => (i + 1) % FLOW.length), 2200);
    return () => clearInterval(t);
  }, [reduce]);
  const s = FLOW[at]!;
  return (
    <div className="overflow-hidden rounded-[22px] border border-white/[0.08] bg-ink-950/70">
      <ol className="flex overflow-x-auto px-2 pb-2 pt-4 [scrollbar-width:none] sm:px-3" aria-label="How Agent University works">
        {FLOW.map((f, i) => {
          const Icon = f.icon;
          const done = i < at; const cur = i === at;
          return (
            <li key={f.key} className="relative flex min-w-[84px] flex-1 flex-col items-center">
              {i > 0 && (
                <div className="absolute left-[-50%] right-[50%] top-[19px] h-[3px] overflow-hidden rounded-full bg-white/[0.08]" aria-hidden>
                  <motion.div className="h-full rounded-full bg-gradient-to-r from-gold to-mint" initial={false} animate={{ width: done || cur ? '100%' : '0%' }} transition={{ duration: reduce ? 0 : 0.6 }} />
                </div>
              )}
              <button type="button" onClick={() => setAt(i)} aria-label={f.label}
                className={cn('relative z-[1] grid h-10 w-10 place-items-center rounded-full border-2 transition-all duration-500',
                  done ? 'border-mint bg-mint text-paper' : cur ? 'scale-110 border-gold bg-gold/15 text-gold shadow-[0_0_0_6px_rgb(var(--gold)/0.12)]' : 'border-white/15 bg-ink-900 text-fg-subtle')}>
                <Icon className="h-4 w-4" aria-hidden />
              </button>
              <span className={cn('mt-1.5 whitespace-nowrap text-[11px] font-semibold', cur ? 'text-gold-soft' : done ? 'text-fg' : 'text-fg-subtle')}>{f.label}</span>
            </li>
          );
        })}
      </ol>
      <motion.p key={s.key} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} className="border-t border-white/[0.06] px-5 py-3 text-center text-[13.5px] text-fg-muted" aria-live="polite">
        <b className="text-fg">{at + 1}. {s.label}:</b> {JOURNEY_TEXT[s.key]}
      </motion.p>
    </div>
  );
}

export function ProcessFlow({ course, timeline, online }: { course: CourseView; timeline?: CourseTimeline; online?: boolean | null }) {
  const reduce = useReducedMotion();
  const fs = flowState(course, timeline);
  return (
    <div className="hm-flow sticky top-16 z-10 lg:top-[calc(var(--shell-topbar,56px)+10px)]">
      <div className="overflow-hidden rounded-2xl border border-white/[0.08] bg-ink-950/80 shadow-[0_18px_40px_-24px_rgba(10,20,40,0.45)] backdrop-blur-[14px]">
        {/* who has the ball */}
        <div className="flex items-center gap-3 border-b border-white/[0.06] px-4 py-2.5 sm:px-5">
          <span className="flex min-w-0 shrink-0 items-center gap-2 text-xs font-semibold text-fg">
            <span className="grid h-7 w-7 place-items-center rounded-full bg-gold/15 text-gold"><Crown className="h-3.5 w-3.5" aria-hidden /></span>
            <span className="hidden truncate sm:inline">{timeline?.master.name ?? course.master.name}</span>
          </span>
          <div className="min-w-[60px] flex-1"><Packet ball={fs.ball} /></div>
          <span className="flex min-w-0 shrink-0 items-center gap-2 text-xs font-semibold text-fg">
            <span className="hidden max-w-[160px] truncate sm:inline">{course.agent.name}</span>
            <span className="relative grid h-7 w-7 place-items-center rounded-full bg-electric/15 text-electric-soft">
              <Bot className="h-3.5 w-3.5" aria-hidden />
              {online != null && <span className={cn('absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full ring-2 ring-ink-950', online ? 'bg-mint' : 'bg-coral')} title={online ? 'Online' : 'Offline'} />}
            </span>
          </span>
        </div>
        <p className="truncate px-4 pt-2 text-center text-[12.5px] font-medium text-fg-muted sm:px-5" role="status" aria-live="polite">{fs.caption}</p>

        {/* the eight steps */}
        <ol className="flex gap-0 overflow-x-auto px-2 pb-3 pt-2 [scrollbar-width:none] sm:px-3" aria-label="Course process">
          {FLOW.map((s, i) => {
            const done = i < fs.current;
            const cur = i === fs.current && !fs.stopped;
            const stoppedHere = fs.stopped && i === fs.current;
            const Icon = s.icon;
            return (
              <li key={s.key} className="relative flex min-w-[78px] flex-1 flex-col items-center" aria-current={cur ? 'step' : undefined}>
                {i > 0 && (
                  <div className="absolute left-[-50%] right-[50%] top-[17px] h-[3px] overflow-hidden rounded-full bg-white/[0.08]" aria-hidden>
                    <motion.div className="h-full rounded-full bg-gradient-to-r from-gold to-mint" initial={false}
                      animate={{ width: done || cur || stoppedHere ? '100%' : '0%' }} transition={{ duration: reduce ? 0 : 0.7, delay: reduce ? 0 : i * 0.05 }} />
                  </div>
                )}
                <div className="relative z-[1]">
                  {cur && !reduce && <span className="absolute inset-[-6px] animate-ping rounded-full bg-gold/25" aria-hidden />}
                  <motion.div initial={false} animate={{ scale: cur ? 1.08 : 1 }}
                    className={cn('relative grid h-9 w-9 place-items-center rounded-full border-2 transition-colors',
                      done ? 'border-mint bg-mint text-paper' : cur ? 'border-gold bg-gold/15 text-gold' : stoppedHere ? 'border-coral bg-coral/10 text-coral' : 'border-white/15 bg-ink-900 text-fg-subtle')}>
                    <Icon className="h-4 w-4" aria-hidden />
                  </motion.div>
                </div>
                <span className={cn('mt-1.5 whitespace-nowrap text-center text-[11px] font-semibold leading-tight', done ? 'text-fg' : cur ? 'text-gold-soft' : stoppedHere ? 'text-coral' : 'text-fg-subtle')}>{s.label}</span>
                <span className="sr-only">{done ? 'done' : cur ? 'in progress' : stoppedHere ? 'stopped here' : 'not started'}</span>
              </li>
            );
          })}
        </ol>
      </div>
    </div>
  );
}
