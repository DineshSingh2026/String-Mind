'use client';
/** Progress & score display (Hue kit — docs/HUE_UI_KIT.md): Stepper, ProgressRing, ScoreBar. */
import { clsx as cn } from 'clsx';
import type { ReactNode } from 'react';
import { Check, X } from 'lucide-react';
import { motion, useReducedMotion } from 'framer-motion';
import { scoreTone, toneColor, type HueTone } from './tokens';

/* ───────── Stepper ───────── */
export type StepStatus = 'done' | 'current' | 'upcoming' | 'error';
export interface Step { key: string; label: ReactNode; description?: ReactNode; status: StepStatus }

/**
 * Horizontal stepper on md+ that stacks vertically on phones (or force `orientation`).
 * Used for: connect → memory sync → Hue Evaluation → results; pre-test → coaching → post-test → judged.
 */
export function Stepper({ steps, orientation = 'responsive', className, ariaLabel = 'Progress' }: {
  steps: Step[]; orientation?: 'horizontal' | 'vertical' | 'responsive'; className?: string; ariaLabel?: string;
}) {
  const horiz = orientation === 'horizontal' ? 'flex-row' : orientation === 'vertical' ? 'flex-col' : 'flex-col md:flex-row';
  return (
    <ol aria-label={ariaLabel} className={cn('flex gap-3 md:gap-2', horiz, className)}>
      {steps.map((s, i) => {
        const last = i === steps.length - 1;
        const dot = s.status === 'done' ? 'border-success/50 bg-success/15 text-success'
          : s.status === 'current' ? 'border-gold/70 bg-gold/15 text-gold shadow-[0_0_0_4px_rgb(var(--gold)/0.12)]'
          : s.status === 'error' ? 'border-danger/60 bg-danger/15 text-danger-soft' : 'border-line bg-ink-850 text-fg-subtle';
        return (
          <li key={s.key} aria-current={s.status === 'current' ? 'step' : undefined}
            className={cn('relative flex min-w-0 gap-3', orientation !== 'vertical' && 'md:flex-1 md:flex-col md:gap-2')}>
            <div className={cn('flex items-center', orientation !== 'vertical' && 'md:w-full')}>
              <span className={cn('relative z-10 flex h-7 w-7 shrink-0 items-center justify-center rounded-full border text-xs font-semibold tabular-nums', dot)}>
                {s.status === 'done' ? <Check className="h-3.5 w-3.5" /> : s.status === 'error' ? <X className="h-3.5 w-3.5" /> : i + 1}
              </span>
              {!last && orientation !== 'vertical' && (
                <span aria-hidden className={cn('ml-2 hidden h-px flex-1 md:block', s.status === 'done' ? 'bg-success/50' : 'bg-line')} />
              )}
            </div>
            <div className="min-w-0 pb-1">
              <p className={cn('text-sm font-medium', s.status === 'upcoming' ? 'text-fg-muted' : 'text-fg')}>{s.label}</p>
              {s.description && <p className="mt-0.5 text-xs text-fg-subtle">{s.description}</p>}
            </div>
          </li>
        );
      })}
    </ol>
  );
}

/* ───────── ProgressRing ───────── */
/**
 * Circular 0–100 ring. `value=null` → empty track and "—" (never invent a score). Tone defaults to
 * the score scale (scoreTone); pass `tone` to force one. `children` replaces the centre label.
 */
export function ProgressRing({ value, size = 72, stroke, tone, label, sublabel, children, className }: {
  value: number | null | undefined; size?: number; stroke?: number; tone?: HueTone; label?: string; sublabel?: ReactNode;
  children?: ReactNode; className?: string;
}) {
  const reduce = useReducedMotion();
  const sw = stroke ?? (size < 56 ? 4 : size < 96 ? 6 : 8);
  const r = size / 2 - sw / 2 - 1; const c = 2 * Math.PI * r;
  const has = typeof value === 'number' && Number.isFinite(value);
  const pct = has ? Math.max(0, Math.min(100, value)) : 0;
  const color = toneColor[tone ?? scoreTone(has ? pct : null)];
  return (
    <div className={cn('relative inline-flex shrink-0 items-center justify-center', className)} style={{ width: size, height: size }}
      role="img" aria-label={has ? `${label ?? 'Score'}: ${Math.round(pct)} out of 100` : `${label ?? 'Score'}: not measured yet`}>
      <svg width={size} height={size} className="-rotate-90" aria-hidden>
        <circle cx={size / 2} cy={size / 2} r={r} stroke="rgb(var(--ink-800))" strokeWidth={sw} fill="none" />
        {has && (
          <motion.circle cx={size / 2} cy={size / 2} r={r} stroke={color} strokeWidth={sw} fill="none" strokeLinecap="round" strokeDasharray={c}
            initial={reduce ? false : { strokeDashoffset: c }} animate={{ strokeDashoffset: c - (pct / 100) * c }}
            transition={{ duration: reduce ? 0 : 1, ease: [0.2, 0.7, 0.2, 1] }} />
        )}
      </svg>
      <span className="absolute inset-0 flex flex-col items-center justify-center text-center leading-none">
        {children ?? (
          <>
            <span className="t-num text-fg" style={{ fontSize: Math.max(11, size * 0.28) }}>{has ? Math.round(pct) : '—'}</span>
            {sublabel && size >= 72 && <span className="mt-1 text-[10px] text-fg-subtle">{sublabel}</span>}
          </>
        )}
      </span>
    </div>
  );
}

/* ───────── ScoreBar ───────── */
/**
 * Horizontal 0–100 score with optional level text and threshold markers (e.g. the trainer gate at 20).
 * `score=null` → "Not measured". Use it for per-domain Hue Evaluation results.
 */
export function ScoreBar({ score, label, level, markers, tone, size = 'md', showValue = true, className, hint }: {
  score: number | null | undefined; label?: ReactNode; level?: ReactNode;
  markers?: { at: number; label: string }[]; tone?: HueTone; size?: 'sm' | 'md'; showValue?: boolean; className?: string; hint?: ReactNode;
}) {
  const has = typeof score === 'number' && Number.isFinite(score);
  const pct = has ? Math.max(0, Math.min(100, score)) : 0;
  const color = toneColor[tone ?? scoreTone(has ? pct : null)];
  return (
    <div className={cn('min-w-0', className)}>
      {(label || showValue || level) && (
        <div className="mb-1.5 flex items-baseline justify-between gap-3">
          {label && <span className="min-w-0 truncate text-sm text-fg">{label}</span>}
          <span className="ml-auto flex shrink-0 items-baseline gap-2">
            {level && <span className="text-[11px] font-medium text-fg-muted">{level}</span>}
            {showValue && <span className="t-num text-sm text-fg">{has ? Math.round(pct) : <span className="text-xs font-normal text-fg-subtle">Not measured</span>}</span>}
          </span>
        </div>
      )}
      <div className={cn('relative overflow-visible rounded-full bg-ink-800', size === 'sm' ? 'h-1.5' : 'h-2')}
        role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={has ? Math.round(pct) : undefined} aria-label={typeof label === 'string' ? label : 'Score'}>
        <div className="h-full rounded-full transition-[width] duration-700 ease-hue-out" style={{ width: `${pct}%`, background: `linear-gradient(90deg, color-mix(in srgb, ${color} 55%, transparent), ${color})` }} />
        {markers?.map((m) => (
          <span key={m.at} title={m.label} aria-hidden className="absolute -top-1 bottom-[-4px] w-px bg-fg-muted/70" style={{ left: `${m.at}%` }} />
        ))}
      </div>
      {hint && <p className="mt-1 text-[11px] text-fg-subtle">{hint}</p>}
    </div>
  );
}
