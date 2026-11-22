'use client';
/** "Your training document" checklist — a self-check for trainers before they upload. Local state only. */
import { useState } from 'react';
import { Check } from 'lucide-react';
import { cx } from '../primitives';
import { hexPoints } from './spectrum';

export const DOC_CHECKLIST = [
  { t: 'Scope', b: 'The domain and the exact topics you teach. Name the level: “month-end close for small firms”, not “accounting”.' },
  { t: 'Worked examples', b: 'Two or three real cases from your agent’s memory, with the reasoning written out step by step.' },
  { t: 'Exercises', b: 'Tasks a learner can practise on, with what a good answer looks like.' },
  { t: 'Common mistakes', b: 'The errors you correct most often, and how to spot them early.' },
  { t: 'Sources and prerequisites', b: 'What the learner should already know, and the references you rely on.' },
  { t: 'What you won’t teach', b: 'Out-of-scope topics. Clear limits stop mismatched sessions and refunds.' },
] as const;

export function DocChecklist({ className }: { className?: string }) {
  const [done, setDone] = useState<boolean[]>(() => DOC_CHECKLIST.map(() => false));
  const n = done.filter(Boolean).length;
  const pct = n / DOC_CHECKLIST.length;
  const C = 2 * Math.PI * 30;
  return (
    <div className={cx('hue-card hue-card-glow p-5 sm:p-7', className)}>
      <div className="flex items-center justify-between gap-4">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-fg-subtle">Self-check before you upload</p>
          <p className="mt-1 font-display text-xl font-semibold text-fg">Your training document</p>
        </div>
        <svg viewBox="0 0 72 72" className="h-16 w-16 shrink-0" role="img" aria-label={`${n} of ${DOC_CHECKLIST.length} covered`}>
          <polygon points={hexPoints(36, 36, 32)} fill="rgb(var(--ink-950))" stroke="rgb(var(--fg) / .12)" />
          <circle cx={36} cy={36} r={30} fill="none" stroke="url(#dc-g)" strokeWidth={3} strokeLinecap="round" transform="rotate(-90 36 36)"
            strokeDasharray={C} strokeDashoffset={C * (1 - pct)} style={{ transition: 'stroke-dashoffset 400ms cubic-bezier(.22,1,.36,1)' }} />
          <defs><linearGradient id="dc-g"><stop offset="0" stopColor="rgb(var(--gold))" /><stop offset="1" stopColor="rgb(var(--mint))" /></linearGradient></defs>
          <text x={36} y={41} textAnchor="middle" fontSize={15} fontWeight={700} fill="rgb(var(--fg))">{n}/{DOC_CHECKLIST.length}</text>
        </svg>
      </div>
      <ul className="mt-5 space-y-2">
        {DOC_CHECKLIST.map((c, i) => (
          <li key={c.t}>
            <label className={cx('flex cursor-pointer gap-3 rounded-xl border p-3.5 transition', done[i] ? 'border-mint/30 bg-mint/[0.05]' : 'border-white/[0.06] bg-ink-950/40 hover:border-white/15')}>
              <input type="checkbox" className="peer sr-only" checked={done[i]} onChange={() => setDone((d) => d.map((v, k) => (k === i ? !v : v)))} />
              <span aria-hidden className={cx('mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-md border transition peer-focus-visible:ring-2 peer-focus-visible:ring-electric', done[i] ? 'border-mint bg-mint text-ink-950' : 'border-white/25')}>
                {done[i] && <Check className="h-3.5 w-3.5" strokeWidth={3} />}
              </span>
              <span>
                <span className="block text-sm font-semibold text-fg">{c.t}</span>
                <span className="mt-0.5 block text-[13px] leading-relaxed text-fg-muted">{c.b}</span>
              </span>
            </label>
          </li>
        ))}
      </ul>
      <p className="mt-4 text-xs text-fg-subtle">Formats: PDF, Word, Markdown or plain text. The document is shown on your listing and used as context in every session.</p>
    </div>
  );
}
