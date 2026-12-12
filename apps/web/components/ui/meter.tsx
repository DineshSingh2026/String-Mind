'use client';
/** Score display (Dashboard Language v2 §F8/§F14): MeterRow, ScoreRing, GateProgress. */
import Link from 'next/link';
import type { ReactNode } from 'react';
import { clsx as cn } from 'clsx';
import { motion, useReducedMotion } from 'framer-motion';
import { scoreLevel, scoreTone, toneColor, type HueTone } from './tokens';
import { fmtGateScore, fmtScore1 } from './format';

const EASE = [0.22, 1, 0.36, 1] as const;

/* ───────── MeterRow ───────── */
/**
 * Domain score row: name · level chip · score (one decimal) on the right; an 8px track with notches at the trainer
 * gate (20, labelled) and 60; the fill grows from 0 (scaleX) once in view, staggered by `index`. Within 2 pts under
 * the gate the tip gets a pulsing gold spark. `sub` should differ per row (distance to gate, basis…).
 */
export function MeterRow({ name, score, gate = 20, established = 60, level, sub, right, href, index = 0, dense, icon, tone, className, onClick, selected, color }: {
  name: ReactNode; score: number | null | undefined; gate?: number; established?: number; level?: string | null; sub?: ReactNode;
  right?: ReactNode; href?: string; index?: number; dense?: boolean; icon?: ReactNode; tone?: HueTone; className?: string;
  onClick?: () => void; selected?: boolean;
  /** explicit fill colour (e.g. the Neuralease score ramp); overrides `tone` */
  color?: string;
}) {
  const reduce = useReducedMotion();
  const has = typeof score === 'number' && Number.isFinite(score);
  const pct = has ? Math.max(0, Math.min(100, score)) : 0;
  const t = tone ?? scoreTone(has ? pct : null);
  const c = color ?? toneColor[t];
  const near = has && pct < gate && gate - pct <= 2;
  const lvl = level ?? (has ? scoreLevel(pct) : null);
  const inner = (
    <>
      {icon && <span className="shrink-0">{icon}</span>}
      <span className="min-w-0 flex-1">
        <span className="flex min-w-0 items-center gap-2">
          <span className="min-w-0 truncate text-[14px] font-medium text-fg">{name}</span>
          {lvl && <span className="hidden shrink-0 rounded-full border px-1.5 py-[3px] text-[10.5px] font-semibold uppercase leading-none tracking-[0.08em] min-[420px]:inline-block" style={{ color: c, borderColor: `color-mix(in srgb, ${c} 35%, transparent)`, background: `color-mix(in srgb, ${c} 8%, transparent)` }}>{lvl}</span>}
          <span className="ml-auto shrink-0 pl-2 num text-[15px] text-fg">{has ? (pct < gate ? fmtGateScore(pct) : fmtScore1(pct)) : <span className="text-[12px] font-normal text-fg-subtle">Not measured</span>}</span>
        </span>
        <span className="relative mt-2 block h-2 rounded-full bg-ink-800" role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={has ? Math.round(pct * 10) / 10 : undefined} aria-label={typeof name === 'string' ? name : 'Score'}>
          {has && (
            <motion.span className="absolute inset-y-0 left-0 block rounded-full" style={{ width: `${Math.max(pct, 1.5)}%`, transformOrigin: 'left', background: `linear-gradient(90deg, color-mix(in srgb, ${c} 45%, transparent), ${c})`, boxShadow: `0 0 12px -2px ${c}` }}
              initial={reduce ? false : { scaleX: 0 }} whileInView={{ scaleX: 1 }} viewport={{ once: true, margin: '0px 0px -5% 0px' }} transition={{ duration: 0.7, delay: index * 0.04, ease: EASE }} />
          )}
          {near && <span className="gate-spark" style={{ left: `${pct}%` }} />}
          <span aria-hidden title={`Trainer gate ${gate}`} className="absolute -bottom-[3px] -top-[3px] w-px bg-white/40" style={{ left: `${gate}%` }} />
          <span aria-hidden title={`Established ${established}`} className="absolute -bottom-[2px] -top-[2px] w-px bg-white/15" style={{ left: `${established}%` }} />
        </span>
        {sub && <span className="mt-1.5 block min-w-0 truncate text-[12px] text-fg-subtle">{sub}</span>}
      </span>
      {right && <span className="shrink-0 pl-1">{right}</span>}
    </>
  );
  const cls = cn('group relative flex min-w-0 items-center gap-3 rounded-xl px-3 transition-colors', dense ? 'py-2' : 'py-2.5', (href || onClick) && 'hover:bg-white/[0.03]', selected && 'bg-gold/[0.06]', className);
  if (href) return <Link href={href} className={cls}>{inner}</Link>;
  if (onClick) return <button type="button" onClick={onClick} className={cn(cls, 'w-full text-left')}>{inner}</button>;
  return <div className={cls}>{inner}</div>;
}

/* ───────── ScoreRing ───────── */
/**
 * 0–100 ring: track white/.06, a stroke in the agent's Neuralease level colour (Novice honey, Emerging violet, Proficient
 * blue, Advanced cyan, Expert mint) up to the score, the trainer gate as a small dot ON the track, the score in the
 * centre with a "/100" scale (≥56px) and, when asked, the level chip. Animates once from 0 when it enters the viewport.
 * `score=null` renders "-".
 */
export function ScoreRing({ score, size = 64, label, verified, gate = 20, level, thickness, tone, children, className, showGate = true, scale }: {
  score: number | null | undefined; size?: number; label?: string; verified?: boolean; gate?: number;
  /** show the level chip under the number (default off; pass true or a label) */
  level?: boolean | string; thickness?: number;
  /** override the level colour */
  tone?: HueTone; children?: ReactNode; className?: string; showGate?: boolean;
  /** show the "/100" micro-label (default: size >= 56) */
  scale?: boolean;
}) {
  const reduce = useReducedMotion();
  const sw = thickness ?? (size >= 110 ? 10 : size >= 64 ? 5 : size >= 44 ? 4 : 3);
  const r = size / 2 - sw / 2 - 1; const c = 2 * Math.PI * r;
  const has = typeof score === 'number' && Number.isFinite(score);
  const pct = has ? Math.max(0, Math.min(100, score)) : 0;
  const a = (gate / 100) * 2 * Math.PI;
  const showLevel = !!level;
  const lvl = typeof level === 'string' ? level : scoreLevel(pct);
  const col = toneColor[tone ?? scoreTone(has ? pct : null)];
  const fs = Math.max(11, Math.round(size * (size >= 110 ? 0.28 : 0.3)));
  const showScale = (scale ?? size >= 56) && has && !children;
  return (
    <div className={cn('relative inline-flex shrink-0 items-center justify-center', className)} style={{ width: size, height: size }} role="img"
      aria-label={has ? `${label ?? 'Score'} ${fmtScore1(pct)} out of 100${lvl ? `, ${lvl}` : ''}${verified ? ', verified' : ''}` : `${label ?? 'Score'}: not assessed`}>
      <svg width={size} height={size} className="-rotate-90 overflow-visible" aria-hidden>
        <circle cx={size / 2} cy={size / 2} r={r} stroke="rgb(255 255 255 / 0.07)" strokeWidth={sw} fill="none" />
        {has && pct > 0 && (
          <motion.circle cx={size / 2} cy={size / 2} r={r} stroke={col} strokeWidth={sw} fill="none" strokeLinecap="round" strokeDasharray={c}
            initial={reduce ? false : { strokeDashoffset: c }} whileInView={{ strokeDashoffset: c - (pct / 100) * c }} viewport={{ once: true }}
            transition={reduce ? { duration: 0 } : { duration: 0.9, ease: EASE }}
            style={size >= 64 ? { filter: `drop-shadow(0 0 ${Math.round(sw * 0.8)}px color-mix(in srgb, ${col} 55%, transparent))` } : undefined} />
        )}
        {showGate && size >= 40 && pct < gate && (
          <circle cx={size / 2 + r * Math.cos(a)} cy={size / 2 + r * Math.sin(a)} r={Math.max(1.4, sw * 0.28)} fill="rgb(var(--fg))" fillOpacity={0.75}>
            <title>Trainer gate {gate}</title>
          </circle>
        )}
      </svg>
      <span className="absolute inset-0 flex flex-col items-center justify-center leading-none">
        {children ?? (
          <>
            <span className="num text-fg" style={{ fontSize: fs }}>{has ? fmtScore1(pct) : '-'}</span>
            {showScale && <span className="mt-[3px] font-mono font-medium tracking-[0.04em] text-fg-subtle" style={{ fontSize: Math.max(8.5, Math.round(size * 0.1)) }}>/100</span>}
            {showLevel && has && lvl && (
              <span className="mt-1.5 rounded-full border px-2 py-[3px] text-[10.5px] font-semibold uppercase tracking-[0.12em]" style={{ color: col, borderColor: `color-mix(in srgb, ${col} 40%, transparent)` }}>{lvl}</span>
            )}
          </>
        )}
      </span>
    </div>
  );
}

/* ───────── GateProgress ───────── */
/**
 * Motivating progress toward the trainer gate: "6.9 pts to start earning" over a bar that ends AT the gate.
 * Above the gate it reads "Trainer-eligible".
 */
export function GateProgress({ score, gate = 20, className, label }: { score: number | null | undefined; gate?: number; className?: string; label?: ReactNode }) {
  const reduce = useReducedMotion();
  const has = typeof score === 'number' && Number.isFinite(score);
  const s = has ? score : 0;
  const done = s >= gate;
  const gap = Math.max(0, gate - s);
  const pct = Math.min(100, (s / gate) * 100);
  return (
    <div className={cn('min-w-0', className)}>
      <div className="flex items-baseline justify-between gap-2 text-[12px]">
        <span className={cn('truncate font-medium', done ? 'text-mint' : 'text-gold-soft')}>
          {!has ? 'Not evaluated yet' : done ? 'Trainer-eligible' : <><span className="num">{fmtGateScore(gap)}</span> pt{gap <= 1 ? '' : 's'} to start earning</>}
        </span>
        <span className="shrink-0 text-fg-subtle">{label ?? <><span className="num text-fg">{has ? fmtGateScore(s) : '-'}</span>/{gate}</>}</span>
      </div>
      <div className="relative mt-1.5 h-1.5 rounded-full bg-ink-800">
        <motion.span className="absolute inset-y-0 left-0 block rounded-full" style={{ width: `${Math.max(pct, has ? 2 : 0)}%`, transformOrigin: 'left', background: done ? 'linear-gradient(90deg, rgb(var(--mint) / .5), rgb(var(--mint)))' : 'linear-gradient(90deg, rgb(var(--gold) / .45), rgb(var(--gold)))' }}
          initial={reduce ? false : { scaleX: 0 }} whileInView={{ scaleX: 1 }} viewport={{ once: true }} transition={{ duration: 0.8, ease: EASE }} />
        {has && !done && gap <= 2 && <span className="gate-spark !h-2 !w-2 !-ml-1 !-mt-1" style={{ left: `${pct}%` }} />}
      </div>
    </div>
  );
}
