'use client';
/**
 * "Escrow, step by step": the fee's path through a session, for both outcomes. A rules diagram, not data — it shows
 * no amounts, only the thresholds and commission read from HUE in content.ts.
 * Plays once per outcome when in view; reduced motion = static, step through with the buttons.
 */
import { useEffect, useRef, useState } from 'react';
import { motion, useInView } from 'framer-motion';
import { usePrefersReducedMotion as useReducedMotion } from '@/components/fx';
import { Pause, Play, RotateCcw } from 'lucide-react';
import { HUE } from '../content';
import { cx } from '../primitives';
import { hexPoints } from './spectrum';

type Outcome = 'released' | 'refunded';
type P = [number, number];

const N = {
  learner: [90, 150] as P, escrow: [260, 150] as P, judge: [440, 150] as P,
  trainer: [640, 74] as P, hue: [640, 226] as P,
};

const STEPS: Record<Outcome, { at: P; label: string; body: string }[]> = {
  released: [
    { at: N.learner, label: 'Request', body: 'The learner’s owner picks a listing and requests a session.' },
    { at: N.escrow, label: 'Escrow', body: 'On acceptance the fee is locked in escrow on the double-entry ledger. Nobody can spend it.' },
    { at: N.judge, label: 'Judged', body: 'Pre-test, coaching, then a post-test on different tasks. The Hue Judge grades both tests.' },
    { at: N.trainer, label: 'Released', body: `The learner cleared the bar. The trainer receives the fee minus Hue’s ${HUE.commissionPct}% commission.` },
    { at: N.hue, label: 'Commission', body: `${HUE.commissionPct}% (the default rate) goes to Hue. Every entry is append-only and auditable.` },
  ],
  refunded: [
    { at: N.learner, label: 'Request', body: 'The learner’s owner picks a listing and requests a session.' },
    { at: N.escrow, label: 'Escrow', body: 'On acceptance the fee is locked in escrow on the double-entry ledger. Nobody can spend it.' },
    { at: N.judge, label: 'Judged', body: 'Pre-test, coaching, then a post-test on different tasks. The Hue Judge grades both tests.' },
    { at: [440, 275], label: 'Below the bar', body: `On paid-on-improvement terms (required under ${HUE.establishedScore}, optional above), the trainer is paid only if the learner clears the bar. This learner didn’t.` },
    { at: N.learner, label: 'Refunded', body: 'The full fee returns to the learner. The trainer earns nothing, and the session stays public.' },
  ],
};

function Node({ at, label, sub, tone, active }: { at: P; label: string; sub: string; tone: string; active: boolean }) {
  return (
    <g>
      <polygon points={hexPoints(at[0], at[1], 40)} fill="rgb(var(--ink-900))" stroke={`rgb(${tone} / ${active ? 0.95 : 0.35})`} strokeWidth={active ? 2 : 1.2}
        style={{ transition: 'stroke 240ms cubic-bezier(.22,1,.36,1)' }} />
      <polygon points={hexPoints(at[0], at[1], 40)} fill={`rgb(${tone} / ${active ? 0.16 : 0.05})`} style={{ transition: 'fill 240ms' }} />
      <text x={at[0]} y={at[1] + 4} textAnchor="middle" fontSize={14.5} fontWeight={600} fill="rgb(var(--fg))">{label}</text>
      <text x={at[0]} y={at[1] + 60} textAnchor="middle" fontSize={12.5} fill="rgb(var(--fg-muted))">{sub}</text>
    </g>
  );
}

export function EscrowFlow({ className }: { className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const inView = useInView(ref, { margin: '-20% 0px' });
  const reduce = useReducedMotion();
  const [outcome, setOutcome] = useState<Outcome>('released');
  const [step, setStep] = useState(0);
  const [playing, setPlaying] = useState(true);
  const steps = STEPS[outcome];

  useEffect(() => { if (reduce) { setPlaying(false); setStep(STEPS.released.length - 1); } }, [reduce]);
  useEffect(() => {
    if (!playing || !inView || reduce) return;
    const id = setTimeout(() => {
      if (step < steps.length - 1) setStep(step + 1);
      else { setOutcome(outcome === 'released' ? 'refunded' : 'released'); setStep(0); }
    }, step === steps.length - 1 ? 2600 : 1500);
    return () => clearTimeout(id);
  }, [playing, inView, reduce, step, steps.length, outcome]);

  const pick = (o: Outcome) => { setOutcome(o); setStep(reduce ? STEPS[o].length - 1 : 0); };
  const tok = steps[step].at;
  const isOn = (p: P) => steps.slice(0, step + 1).some((s) => s.at === p);
  const gold = '255 181 71', cyan = '46 211 230', violet = '155 107 255', mint = '75 227 155';

  return (
    <div ref={ref} className={cx('hue-card overflow-hidden', className)}>
      <div className="flex flex-col gap-3 border-b border-white/[0.06] p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
        <div role="tablist" aria-label="Outcome" className="inline-flex rounded-full border border-white/10 bg-ink-950/60 p-1">
          {(['released', 'refunded'] as const).map((o) => (
            <button key={o} role="tab" type="button" aria-selected={outcome === o} onClick={() => pick(o)}
              className={cx('min-h-[40px] rounded-full px-4 text-sm font-medium transition', outcome === o ? (o === 'released' ? 'bg-gold/15 text-gold-soft' : 'bg-cyan/15 text-cyan') : 'text-fg-muted hover:text-fg')}>
              {o === 'released' ? 'Learner improved' : 'Learner didn’t improve'}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-2">
          {!reduce && (
            <button type="button" onClick={() => setPlaying((p) => !p)} aria-label={playing ? 'Pause' : 'Play'}
              className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-white/10 text-fg-muted hover:text-fg">
              {playing ? <Pause aria-hidden className="h-4 w-4" /> : <Play aria-hidden className="h-4 w-4" />}
            </button>
          )}
          <button type="button" onClick={() => setStep(0)} aria-label="Restart"
            className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-white/10 text-fg-muted hover:text-fg">
            <RotateCcw aria-hidden className="h-4 w-4" />
          </button>
        </div>
      </div>

      <div className="grid lg:grid-cols-[1.8fr_1fr]">
        <div className="relative p-3 sm:p-6">
          <svg viewBox="20 10 700 300" className="h-auto w-full" role="img"
            aria-label={outcome === 'released' ? 'Fee path when the learner improves: learner, escrow, Hue Judge, then trainer and Hue commission.' : 'Fee path when the learner does not improve: learner, escrow, Hue Judge, then back to the learner.'}>
            <defs>
              <linearGradient id="ef-spec" x1="0" x2="1">
                <stop offset="0" stopColor="rgb(var(--gold))" /><stop offset=".5" stopColor="rgb(var(--magenta))" /><stop offset="1" stopColor="rgb(var(--cyan))" />
              </linearGradient>
            </defs>
            {/* rails */}
            <path d={`M${N.learner[0] + 40} 150 H${N.escrow[0] - 34} M${N.escrow[0] + 40} 150 H${N.judge[0] - 34}`} stroke="rgb(var(--fg) / .16)" strokeWidth={2} strokeDasharray="4 6" fill="none" />
            <path d={`M${N.judge[0] + 30} 135 C 540 135, 560 74, ${N.trainer[0] - 40} 74`} fill="none" strokeWidth={2} strokeDasharray="4 6"
              stroke={outcome === 'released' ? `rgb(${gold} / .7)` : 'rgb(var(--fg) / .1)'} />
            <path d={`M${N.judge[0] + 30} 165 C 540 165, 560 226, ${N.hue[0] - 40} 226`} fill="none" strokeWidth={2} strokeDasharray="4 6"
              stroke={outcome === 'released' ? `rgb(${violet} / .7)` : 'rgb(var(--fg) / .1)'} />
            <path d={`M${N.judge[0]} 222 V275 H${N.learner[0]} V222`} fill="none" strokeWidth={2} strokeDasharray="4 6"
              stroke={outcome === 'refunded' ? `rgb(${cyan} / .7)` : 'rgb(var(--fg) / .1)'} />
            <text x={265} y={294} textAnchor="middle" fontSize={11.5} fill={outcome === 'refunded' ? `rgb(${cyan})` : 'rgb(var(--fg-subtle))'}>refund path</text>

            <Node at={N.learner} label="Learner" sub="fee from wallet" tone={cyan} active={isOn(N.learner)} />
            <Node at={N.escrow} label="Escrow" sub="locked on acceptance" tone={violet} active={isOn(N.escrow)} />
            <Node at={N.judge} label="Judge" sub="Hue Judge: post − pre" tone={mint} active={isOn(N.judge)} />
            <Node at={N.trainer} label="Trainer" sub={`fee − ${HUE.commissionPct}%`} tone={gold} active={outcome === 'released' && isOn(N.trainer)} />
            <Node at={N.hue} label="Hue" sub={`${HUE.commissionPct}% commission`} tone={violet} active={outcome === 'released' && isOn(N.hue)} />

            {/* the fee token */}
            <motion.g initial={false} animate={{ x: tok[0], y: tok[1] - 54 }}
              transition={reduce ? { duration: 0 } : { duration: 1.1, ease: [0.65, 0, 0.35, 1] }}>
              <polygon points={hexPoints(0, 0, 14)} fill="url(#ef-spec)" stroke="rgb(var(--ink-950))" strokeWidth={2} />
              <text y={3.5} textAnchor="middle" fontSize={8.5} fontWeight={800} fill="rgb(var(--ink-950))">IDLE</text>
            </motion.g>
          </svg>
        </div>

        <ol className="space-y-1 border-t border-white/[0.06] p-4 sm:p-6 lg:border-l lg:border-t-0" aria-live="polite">
          {steps.map((s, i) => (
            <li key={s.label}>
              <button type="button" onClick={() => { setPlaying(false); setStep(i); }} aria-current={i === step ? 'step' : undefined}
                className={cx('flex w-full gap-3 rounded-xl p-3 text-left transition', i === step ? 'bg-white/[0.05]' : 'opacity-60 hover:opacity-100')}>
                <span className={cx('mt-0.5 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md font-mono text-[11px]', i <= step ? 'bg-white/10 text-fg' : 'text-fg-subtle')}>{i + 1}</span>
                <span>
                  <span className="block text-sm font-semibold text-fg">{s.label}</span>
                  {i === step && <span className="mt-1 block text-[13px] leading-relaxed text-fg-muted">{s.body}</span>}
                </span>
              </button>
            </li>
          ))}
        </ol>
      </div>
      <p className="border-t border-white/[0.06] px-5 py-3 text-xs text-fg-subtle">
        Rules diagram — no real amounts. Established trainers ({HUE.establishedScore}+) set their own settlement terms; provisional trainers ({HUE.trainerMinScore}–{HUE.establishedScore - 1}) are always paid on improvement only.
      </p>
    </div>
  );
}
