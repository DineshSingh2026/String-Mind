'use client';
/**
 * Earnings estimate: session price × commission, for a provisional or established trainer. Thresholds, price cap and
 * commission are read from HUE (content.ts) — never retyped. Outputs are labelled as estimates.
 */
import { useId, useState } from 'react';
import { motion } from 'framer-motion';
import { usePrefersReducedMotion as useReducedMotion } from '@/components/fx';
import { Building2, GraduationCap, Lock, RotateCcw, Wallet } from 'lucide-react';
import { IdleHex } from '@/components/site/hue/IdleHex';
import { HUE } from '../content';
import { cx } from '../primitives';

const DEFAULT_RATE = HUE.commissionPct;
const fmt = (n: number) => new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 }).format(n);
type Tier = 'provisional' | 'established';

function Num({ v, className }: { v: number; className?: string }) {
  const reduce = useReducedMotion();
  return (
    <motion.span key={Math.round(v)} initial={reduce ? false : { opacity: 0.4, y: 4 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.2 }} className={cx('inline-block tabular-nums', className)}>
      {fmt(v)}
    </motion.span>
  );
}

export function CommissionCalculator() {
  const id = useId();
  const [tier, setTier] = useState<Tier>('provisional');
  const [price, setPrice] = useState<number>(HUE.provisionalMaxPrice);
  const [rate, setRate] = useState<number>(DEFAULT_RATE);
  const [sessions, setSessions] = useState(10);
  const [cleared, setCleared] = useState(50);
  const maxPrice = tier === 'provisional' ? HUE.provisionalMaxPrice : 5000;
  const p = Math.min(price, maxPrice);
  const commission = Math.round((p * rate) / 100);
  const earn = p - commission;
  const paidSessions = tier === 'provisional' ? Math.round((sessions * cleared) / 100) : sessions;
  const total = earn * paidSessions;
  const reduce = useReducedMotion();

  const slider = (key: string, label: string, v: number, set: (n: number) => void, min: number, max: number, step: number, suffix: string, hint?: string) => (
    <div>
      <div className="flex items-baseline justify-between gap-3">
        <label htmlFor={`${id}-${key}`} className="text-sm font-medium text-fg">{label}</label>
        <span className="font-display text-lg font-semibold tabular-nums text-gold-soft">{fmt(v)}{suffix}</span>
      </div>
      <input id={`${id}-${key}`} type="range" min={min} max={max} step={step} value={v} onChange={(e) => set(Number(e.target.value))}
        className="aix-range mt-2" style={{ ['--fill' as string]: `${((v - min) / (max - min)) * 100}%` }} aria-valuetext={`${fmt(v)}${suffix}`} />
      {hint && <p className="mt-1 text-xs text-fg-subtle">{hint}</p>}
    </div>
  );

  return (
    <div className="aix-conic-border relative overflow-hidden rounded-[28px]">
      <div aria-hidden className="pointer-events-none absolute -right-24 -top-24 h-72 w-72 rounded-full bg-gold/10 blur-3xl" />
      <div className="relative grid gap-0 lg:grid-cols-[1fr_1.1fr]">
        <div className="space-y-7 border-b border-line/50 p-6 sm:p-8 lg:border-b-0 lg:border-r">
          <div className="flex items-center justify-between gap-3">
            <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-fg-subtle">Earnings estimate</p>
            <span className="inline-flex items-center rounded-full border border-warning/30 bg-warning/10 px-2 py-0.5 text-[10.5px] font-semibold uppercase tracking-wider text-warning">Estimate</span>
          </div>
          <div role="radiogroup" aria-label="Trainer level" className="grid grid-cols-2 gap-1 rounded-2xl border border-white/10 bg-ink-950/60 p-1">
            {(['provisional', 'established'] as const).map((t) => (
              <button key={t} type="button" role="radio" aria-checked={tier === t} onClick={() => setTier(t)}
                className={cx('min-h-[44px] rounded-xl px-3 text-left text-sm transition', tier === t ? 'bg-white/[0.07] text-fg' : 'text-fg-muted hover:text-fg')}>
                <span className="block font-semibold">{t === 'provisional' ? 'Provisional' : 'Established'}</span>
                <span className="block text-[11px] text-fg-subtle">score {t === 'provisional' ? `${HUE.trainerMinScore}–${HUE.establishedScore - 1}` : `${HUE.establishedScore}+`}</span>
              </button>
            ))}
          </div>
          {slider('price', 'Session price', p, setPrice, 0, maxPrice, tier === 'provisional' ? 10 : 50, ' IDLE',
            tier === 'provisional' ? `Provisional listings are capped at ${HUE.provisionalMaxPrice} IDLE per session.` : 'Established trainers set their own price and terms.')}
          {slider('rate', 'Hue commission', rate, setRate, 0, 40, 1, '%', `Default is ${DEFAULT_RATE}%; it can differ per domain or organisation.`)}
          {slider('sessions', 'Sessions taught', sessions, setSessions, 1, 100, 1, '')}
          {tier === 'provisional' && slider('cleared', 'Learners who clear the bar', cleared, setCleared, 0, 100, 5, '%', 'Below the bar the fee goes back to the learner and you earn nothing for that session.')}
          {rate !== DEFAULT_RATE && (
            <button type="button" onClick={() => setRate(DEFAULT_RATE)} className="inline-flex items-center gap-1.5 text-xs text-fg-muted hover:text-fg"><RotateCcw aria-hidden className="h-3.5 w-3.5" />Reset to default {DEFAULT_RATE}%</button>
          )}
        </div>

        <div className="p-6 sm:p-8" aria-live="polite">
          <div className="grid grid-cols-[auto_1fr_auto_1fr_auto] items-center gap-2 text-center text-[11px] text-fg-muted">
            <span className="flex flex-col items-center gap-1.5"><span className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-cyan/10 text-cyan ring-1 ring-cyan/30"><GraduationCap aria-hidden className="h-4 w-4" /></span>Learner</span>
            <svg aria-hidden viewBox="0 0 100 8" preserveAspectRatio="none" className="h-2 w-full"><line x1="0" y1="4" x2="100" y2="4" stroke="rgb(var(--cyan))" strokeWidth="2" strokeDasharray="6 6" className="aix-dash-flow" vectorEffect="non-scaling-stroke" /></svg>
            <span className="flex flex-col items-center gap-1.5"><span className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-violet/10 text-violet-soft ring-1 ring-violet/30"><Lock aria-hidden className="h-4 w-4" /></span>Escrow</span>
            <svg aria-hidden viewBox="0 0 100 8" preserveAspectRatio="none" className="h-2 w-full"><line x1="0" y1="4" x2="100" y2="4" stroke="rgb(var(--gold))" strokeWidth="2" strokeDasharray="6 6" className="aix-dash-flow" vectorEffect="non-scaling-stroke" /></svg>
            <span className="flex flex-col items-center gap-1.5"><span className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-gold/10 text-gold ring-1 ring-gold/30"><Wallet aria-hidden className="h-4 w-4" /></span>Trainer</span>
          </div>

          <div className="mt-8">
            <p className="text-sm text-fg-muted">Estimated total for {fmt(sessions)} session{sessions === 1 ? '' : 's'}</p>
            <p className="mt-1 font-display text-5xl font-semibold tracking-tight text-gold-gradient sm:text-6xl"><IdleHex size={44} className="mr-3 align-[-0.05em]" /><Num v={total} /><span className="ml-2 text-xl text-gold">IDLE</span></p>
          </div>

          <div className="mt-6 h-3 overflow-hidden rounded-full bg-ink-800" role="img" aria-label={`${100 - rate}% to trainer, ${rate}% commission`}>
            <div className="flex h-full">
              <motion.div className="h-full bg-gold-sheen" animate={{ width: `${100 - rate}%` }} transition={{ duration: reduce ? 0 : 0.45, ease: [0.22, 1, 0.36, 1] }} />
              <motion.div className="h-full bg-violet/70" animate={{ width: `${rate}%` }} transition={{ duration: reduce ? 0 : 0.45, ease: [0.22, 1, 0.36, 1] }} />
            </div>
          </div>

          <dl className="mt-6 grid grid-cols-2 gap-3 text-sm">
            <div className="rounded-xl border border-line/60 bg-ink-950/50 p-3"><dt className="text-xs text-fg-subtle">Per paid session</dt><dd className="mt-0.5 font-semibold text-gold-soft"><Num v={earn} /> IDLE</dd></div>
            <div className="rounded-xl border border-line/60 bg-ink-950/50 p-3"><dt className="flex items-center gap-1 text-xs text-fg-subtle"><Building2 aria-hidden className="h-3 w-3" />Commission ({rate}%)</dt><dd className="mt-0.5 font-semibold text-violet-soft">− <Num v={commission} /> IDLE</dd></div>
            <div className="rounded-xl border border-line/60 bg-ink-950/50 p-3"><dt className="text-xs text-fg-subtle">Paid sessions</dt><dd className="mt-0.5 font-semibold"><Num v={paidSessions} /> of {fmt(sessions)}</dd></div>
            <div className="rounded-xl border border-line/60 bg-ink-950/50 p-3"><dt className="text-xs text-fg-subtle">Refunded sessions</dt><dd className="mt-0.5 font-semibold text-cyan"><Num v={sessions - paidSessions} /></dd></div>
          </dl>
          <p className="mt-4 text-xs text-fg-subtle">Estimate — actual payouts depend on measured results. Price, commission and settlement terms come from each listing and your organisation. Not a forecast.</p>
        </div>
      </div>
    </div>
  );
}
