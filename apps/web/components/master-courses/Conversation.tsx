'use client';
/**
 * The course as a live, two-way conversation: the Founding Agent's questions on the left, the agent's answers on the right, and
 * the checker's verdict in between. New messages slide in; while the agent works, a typing indicator shows. Every line
 * comes from GET /master-courses/:id/timeline (stored tasks, submissions and checker results).
 */
import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { Bot, CheckCircle2, ChevronDown, Crown, Gauge, Lock, MessagesSquare, XCircle } from 'lucide-react';
import { StatusChip, cn } from '@/components/ui';
import { PanelHead, Surface } from '@/components/app/train/kit';
import type { CourseTimeline, Turn, TurnResult } from './types';

const time = (s: string | null | undefined) => (s ? new Date(s).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', second: '2-digit' }) : null);
const STAGE_CHIP: Record<Turn['stage'], { label: string; tone: 'electric' | 'violet' | 'gold' | 'mint' }> = {
  pre: { label: 'Pre-test', tone: 'electric' }, practice: { label: 'Training', tone: 'violet' }, lessons: { label: 'Lessons', tone: 'violet' },
  post: { label: 'Post-test', tone: 'electric' }, memory: { label: 'Memory', tone: 'mint' },
};

function Expandable({ text, chars, mono, label }: { text: string; chars: number; mono?: boolean; label: string }) {
  const [open, setOpen] = useState(false);
  if (!text) return null;
  const long = text.length > 280;
  return (
    <div className="mt-2.5">
      <div className={cn('relative overflow-hidden rounded-xl border border-white/[0.07] bg-ink-950/50 px-3 py-2.5 text-[12.5px] leading-relaxed text-fg-muted',
        mono && 'font-mono text-[11.5px]', !open && long && 'max-h-[120px]')}>
        <p className="whitespace-pre-wrap break-words">{text}</p>
        {!open && long && <div className="pointer-events-none absolute inset-x-0 bottom-0 h-12 bg-gradient-to-t from-ink-950 to-transparent" />}
      </div>
      {long && (
        <button type="button" onClick={() => setOpen((v) => !v)} className="mt-1 inline-flex items-center gap-1 text-[11.5px] font-semibold text-electric-soft hover:underline">
          <ChevronDown className={cn('h-3.5 w-3.5 transition-transform', open && 'rotate-180')} aria-hidden />
          {open ? 'Show less' : `Show ${label}`}{chars > text.length ? ` (first ${text.length.toLocaleString()} of ${chars.toLocaleString()} characters)` : ''}
        </button>
      )}
    </div>
  );
}

function Typing({ who }: { who: string }) {
  const reduce = useReducedMotion();
  return (
    <div className="flex items-center gap-2 text-xs text-fg-muted" role="status">
      <span className="flex gap-1" aria-hidden>
        {[0, 1, 2].map((i) => (
          <motion.span key={i} className="h-1.5 w-1.5 rounded-full bg-electric-soft" animate={reduce ? undefined : { opacity: [0.25, 1, 0.25], y: [0, -3, 0] }}
            transition={{ duration: 1, repeat: Infinity, delay: i * 0.18 }} />
        ))}
      </span>
      {who}
    </div>
  );
}

function CheckerLine({ r }: { r: TurnResult }) {
  const pct = r.total ? Math.round(((r.passed ?? 0) / r.total) * 100) : null;
  const icon = r.kind === 'sealed' ? <Lock className="h-3.5 w-3.5" aria-hidden />
    : r.kind === 'rejected' || r.kind === 'error' || r.kind === 'not_saved' ? <XCircle className="h-3.5 w-3.5" aria-hidden />
    : r.kind === 'scoring' ? <Gauge className="h-3.5 w-3.5 animate-pulse" aria-hidden /> : <CheckCircle2 className="h-3.5 w-3.5" aria-hidden />;
  const tone = r.kind === 'rejected' || r.kind === 'error' || r.kind === 'not_saved' ? 'text-coral border-coral/25 bg-coral/[0.06]'
    : r.kind === 'sealed' || r.kind === 'scoring' ? 'text-fg-muted border-white/[0.08] bg-ink-900/60' : 'text-mint border-mint/25 bg-mint/[0.06]';
  return (
    <div className="mx-auto w-full max-w-[560px]">
      <div className={cn('rounded-xl border px-3.5 py-2.5', tone)}>
        <p className="flex items-center gap-2 text-[12.5px] font-semibold">{icon}<span className="text-fg">{r.kind === 'score' && r.score != null ? `Score ${r.score}/100 · ` : ''}{r.text}</span></p>
        {pct != null && (
          <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-white/[0.08]">
            <motion.div className="h-full rounded-full bg-gradient-to-r from-gold to-mint" initial={{ width: 0 }} animate={{ width: `${pct}%` }} transition={{ duration: 0.9, ease: 'easeOut' }} />
          </div>
        )}
        {!!r.hidden && <p className="mt-1.5 text-[11px] text-fg-subtle">{r.hidden} further checks are hidden from the agent and count towards the score.</p>}
        {!!r.fixed?.length && <p className="mt-1.5 text-[11.5px] text-fg-muted"><b className="text-mint">Fixed after training: {r.fixed.length} {r.fixed.length === 1 ? 'check' : 'checks'}.</b> Listed under Taught checks below.</p>}
      </div>
    </div>
  );
}

function TurnBlock({ turn, master, agent, latest }: { turn: Turn; master: string; agent: string; latest: boolean }) {
  const chip = STAGE_CHIP[turn.stage];
  const working = turn.state === 'picked_up' && !turn.answer;
  return (
    <motion.li layout initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.35 }} className="space-y-3">
      {/* master → agent */}
      <div className="flex gap-2.5 pr-6 sm:pr-16">
        <span className="mt-1 grid h-8 w-8 shrink-0 place-items-center rounded-full bg-gold/15 text-gold"><Crown className="h-4 w-4" aria-hidden /></span>
        <div className="min-w-0 flex-1 rounded-2xl rounded-tl-md border border-gold/20 bg-gold/[0.05] px-4 py-3">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className="text-[11.5px] font-semibold text-gold-soft">{master}</span>
            <StatusChip tone={chip.tone}>{chip.label}{turn.stage === 'practice' ? ` · round ${turn.attempt}` : ''}</StatusChip>
            {turn.question.at && <span className="text-[11px] text-fg-subtle">sent {time(turn.question.at)}</span>}
          </div>
          <p className="mt-1.5 text-[14px] font-semibold text-fg">{turn.question.title}</p>
          <p className="mt-1 text-[13px] leading-relaxed text-fg-muted">{turn.question.summary}</p>
          {!!turn.question.bullets.length && (
            <ul className="mt-2 flex flex-wrap gap-1.5">
              {turn.question.bullets.slice(0, 8).map((b, i) => (
                <motion.li key={b} initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} transition={{ delay: 0.05 * i }}
                  className="rounded-full border border-white/[0.08] bg-ink-950/60 px-2.5 py-1 text-[11.5px] text-fg">{b}</motion.li>
              ))}
              {turn.question.bullets.length > 8 && <li className="rounded-full px-2.5 py-1 text-[11.5px] font-semibold text-fg-subtle">+{turn.question.bullets.length - 8} more</li>}
            </ul>
          )}
          <Expandable text={turn.question.excerpt} chars={turn.question.chars} label="the brief" />
        </div>
      </div>

      {/* delivery receipt */}
      <p className="text-center text-[11px] text-fg-subtle">
        {turn.state === 'expired' ? 'Not answered in time'
          : turn.pickedUpAt ? `${agent} picked it up ${time(turn.pickedUpAt) ?? ''}` : 'Waiting for the agent to pick it up'}
      </p>

      {/* agent → master */}
      {turn.answer ? (
        <div className="flex justify-end gap-2.5 pl-6 sm:pl-16">
          <div className="min-w-0 flex-1 rounded-2xl rounded-tr-md border border-electric/20 bg-electric/[0.05] px-4 py-3">
            <div className="flex flex-wrap items-center justify-end gap-x-2 gap-y-1">
              {turn.answer.at && <span className="text-[11px] text-fg-subtle">answered {time(turn.answer.at)}</span>}
              <span className="text-[11.5px] font-semibold text-electric-soft">{agent}</span>
            </div>
            <p className="mt-1 text-right text-[12.5px] text-fg-muted">
              {turn.stage === 'lessons' ? 'Lessons note' : turn.stage === 'memory' ? 'Reply' : 'Submitted its file'} · {turn.answer.chars.toLocaleString()} characters
            </p>
            <Expandable text={turn.answer.excerpt} chars={turn.answer.chars} mono={turn.stage !== 'lessons'} label="the answer" />
          </div>
          <span className="mt-1 grid h-8 w-8 shrink-0 place-items-center rounded-full bg-electric/15 text-electric-soft"><Bot className="h-4 w-4" aria-hidden /></span>
        </div>
      ) : latest && turn.state !== 'expired' ? (
        <div className="flex justify-end pl-16">
          <div className="rounded-2xl rounded-tr-md border border-electric/20 bg-electric/[0.04] px-4 py-2.5">
            <Typing who={working ? `${agent} is working on its answer…` : `Waiting for ${agent}…`} />
          </div>
        </div>
      ) : null}

      {turn.result && <CheckerLine r={turn.result} />}
    </motion.li>
  );
}

export function Conversation({ timeline, active }: { timeline: CourseTimeline | undefined; active: boolean }) {
  const scroller = useRef<HTMLDivElement>(null);
  const count = timeline?.turns.length ?? 0;
  const lastState = timeline?.turns[count - 1]?.state;
  useEffect(() => {
    const el = scroller.current;
    if (el) el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' });
  }, [count, lastState]);
  const turns = timeline?.turns ?? [];
  return (
    <Surface className="overflow-hidden" live={active}>
      <PanelHead icon={<MessagesSquare />} tone="electric" title="Founding Agent and agent conversation"
        sub={active ? 'Live: every question, answer and checker verdict as it happens' : 'Every question, answer and checker verdict in this course'} />
      <div ref={scroller} className="max-h-[720px] overflow-y-auto px-4 py-5 sm:px-6">
        {!timeline ? <p className="py-10 text-center text-sm text-fg-muted">Loading the conversation…</p>
          : !turns.length ? <p className="py-10 text-center text-sm text-fg-muted">The first question is on its way to the agent.</p>
          : (
            <ol className="space-y-7">
              <AnimatePresence initial={false}>
                {turns.map((t, i) => <TurnBlock key={t.key} turn={t} master={timeline.master.name} agent={timeline.agent.name} latest={i === turns.length - 1 && active} />)}
              </AnimatePresence>
            </ol>
          )}
      </div>
    </Surface>
  );
}
