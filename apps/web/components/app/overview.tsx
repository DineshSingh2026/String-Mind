'use client';
/**
 * Overview building blocks (Dashboard Language v2 §H /app): the signature "strongest agent" surface, the fleet agent
 * cards (shared with other fleet views) and the compact domain bars they use. Everything renders from a real Neuralease
 * Evaluation (`EvalState`); an agent's status is derived in ONE place (`agentStatus`) so a score is never shown next
 * to "Not evaluated". The art on every card is a HoneyComb drawn from that agent's real domain scores.
 */
import Link from 'next/link';
import type { ReactNode } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { Gauge, Pause, Sparkles } from 'lucide-react';
import { ActionLabel, GateProgress, HoneyComb, LiveChip, ScoreRing, cn, fmtAgo, fmtGateScore, fmtScore1, scoreColor, scoreLevel, scoreTone, toneColor, type HueTone } from '@/components/ui';
import { HexAvatar } from '@/components/brand/HexAvatar';
import { STAGE_LABEL } from '@/components/evaluation/hue';
import type { Agent } from './types';
import type { EvalState } from './fleet';

const EASE = [0.22, 1, 0.36, 1] as const;

export { shortDomain } from './domain-short';
import { shortDomain } from './domain-short';

/* ───────── one status rule for every agent surface ───────── */
export type AgentStatus = { key: 'running' | 'reading' | 'evaluated' | 'pending' | 'paused' | 'offline'; label: string; tone: HueTone; live: boolean };
export function agentStatus(a: Agent, st: EvalState | undefined): AgentStatus {
  if (a.pausedAt) return { key: 'paused', label: 'Paused', tone: 'warning', live: false };
  if (a.status !== 'active') return { key: 'offline', label: a.status.replace(/_/g, ' '), tone: 'neutral', live: false };
  if (st?.running) return { key: 'running', label: `Evaluating · ${st.running.progress.percent}%`, tone: 'electric', live: true };
  if (st?.score != null || st?.evaluated) return { key: 'evaluated', label: 'Active', tone: 'mint', live: true };
  if (!st || st.loading) return { key: 'reading', label: 'Active', tone: 'mint', live: true };
  return { key: 'pending', label: 'Awaiting first evaluation', tone: 'gold', live: false };
}

/* ───────── compact domain bars ───────── */
/** Top domains as slim meters: short name · 6px track (gate notch) · score. Fill follows the Neuralease score ramp. */
export function DomainBars({ domains, gate = 20, max = 3, className, light }: {
  domains: { domainSlug: string; domainName: string; score: number; trainerEligible?: boolean }[]; gate?: number; max?: number; className?: string; light?: boolean;
}) {
  const reduce = useReducedMotion();
  return (
    <ul className={cn('space-y-3', className)}>
      {domains.slice(0, max).map((d, i) => {
        const c = scoreColor(d.score, gate);
        const ok = d.trainerEligible || d.score >= gate;
        return (
          <li key={d.domainSlug} className="min-w-0">
            <div className="flex min-w-0 items-baseline gap-2 text-[12.5px] leading-none">
              <span className={cn('min-w-0 flex-1 truncate', light ? 'text-fg' : 'text-fg-muted')} title={d.domainName}>{shortDomain(d.domainName)}</span>
              {ok && <span className="shrink-0 text-[10.5px] font-semibold uppercase tracking-[0.08em] text-mint">teaching-ready</span>}
              <span className="num shrink-0 text-[13px] text-fg">{ok ? fmtScore1(d.score) : fmtGateScore(d.score)}</span>
            </div>
            <div className="relative mt-1.5 h-1.5 rounded-full bg-white/[0.07]">
              <motion.span className="absolute inset-y-0 left-0 block rounded-full" style={{ width: `${Math.max(2, Math.min(100, d.score))}%`, transformOrigin: 'left', background: `linear-gradient(90deg, ${scoreColor(d.score, gate, 0.35)}, ${c})` }}
                initial={reduce ? false : { scaleX: 0 }} whileInView={{ scaleX: 1 }} viewport={{ once: true }} transition={{ duration: 0.7, delay: 0.05 + i * 0.05, ease: EASE }} />
              <span aria-hidden title={`Trainer gate ${gate}`} className="absolute -bottom-[3px] -top-[3px] w-px bg-white/40" style={{ left: `${gate}%` }} />
            </div>
          </li>
        );
      })}
    </ul>
  );
}

const combOf = (st: EvalState | undefined, gate: number) => (st?.domains ?? []).map((d) => ({ score: d.score, ok: d.trainerEligible || d.score >= gate, key: d.domainSlug }));
const levelOf = (score: number | null | undefined) => scoreLevel(score);
const LevelWord = ({ score }: { score: number | null | undefined }) => {
  const l = levelOf(score);
  return l ? <span style={{ color: toneColor[scoreTone(score)] }}>{l}</span> : null;
};

/* ───────── signature: strongest agent ───────── */
/**
 * The overview's one signature surface: the strongest agent's real domain map as a glowing honeycomb with a slow
 * light sweep, beside its name, level, top domains and one labelled action. Height follows its content.
 */
export function SpotlightAgent({ agent, state, gate, kicker = 'Strongest agent', className }: { agent: Agent; state: EvalState; gate: number; kicker?: ReactNode; className?: string }) {
  const n = state.domains.length;
  const atGate = state.eligible.length;
  return (
    <Link href={`/app/evaluation?agentId=${agent.id}`} className={cn('signature group relative isolate grid min-w-0 overflow-hidden rounded-xl border border-white/[0.09] bg-ink-950 transition-[border-color] duration-200 hover:border-white/[0.18] md:grid-cols-[minmax(0,1fr)_minmax(0,47%)]', className)}>
      <div className="relative h-[150px] md:order-2 md:h-full md:min-h-[250px]">
        <HoneyComb scores={combOf(state, gate)} gate={gate} cell={12} focus={[0.55, 0.5]} sweep fade="none" className="absolute inset-0"
          label={`${agent.name}: ${n} domains scored, strongest at the centre`} />
        <span aria-hidden className="pointer-events-none absolute inset-0 bg-[linear-gradient(180deg,transparent_45%,rgb(var(--ink-950))_100%)] md:bg-[linear-gradient(90deg,rgb(var(--ink-950))_0%,rgb(var(--ink-950)/0.6)_14%,transparent_42%)]" />
        <span className="pointer-events-none absolute bottom-3 right-4 hidden text-[11px] text-fg-subtle md:block"><span className="num text-fg-muted">{n}</span> domains · brightest = strongest</span>
      </div>
      <div className="relative z-[1] flex min-w-0 flex-col p-5 sm:p-6 md:order-1">
        <div className="flex items-start justify-between gap-3">
          <span className="inline-flex h-7 items-center gap-1.5 rounded-full border border-white/12 bg-white/[0.04] px-3 text-[11px] font-semibold uppercase tracking-[0.14em] text-gold-soft"><Sparkles className="h-3.5 w-3.5" />{kicker}</span>
          <ScoreRing score={state.running ? null : state.score} size={64} label={`${agent.name} Neuralease score`} />
        </div>
        <div className="mt-3 flex min-w-0 items-center gap-3">
          <HexAvatar seed={agent.id} name={agent.name} size={44} />
          <div className="min-w-0">
            <p className="truncate font-display text-[22px] font-semibold leading-tight tracking-[-0.015em] text-fg sm:text-[24px]">{agent.name}</p>
            <p className="mt-0.5 text-[13px] text-fg-muted"><LevelWord score={state.score} />{levelOf(state.score) ? ' · ' : ''}<span className="num">{n}</span> domains{atGate ? <> · <span className="text-mint">{atGate} at gate</span></> : null}</p>
          </div>
        </div>
        {n > 0 && <DomainBars domains={state.domains} gate={gate} max={3} className="mt-5" light />}
        <div className="mt-auto flex pt-5"><ActionLabel tone="gold">Open results</ActionLabel></div>
      </div>
    </Link>
  );
}

/** Skeleton with the spotlight's final geometry (hex-art field, 3 domain bars, ring outline). */
export function SpotlightSkeleton({ className }: { className?: string }) {
  return (
    <div aria-busy="true" aria-label="Loading your strongest agent" className={cn('relative isolate grid min-w-0 overflow-hidden rounded-xl border border-white/[0.07] bg-ink-950 md:grid-cols-[minmax(0,1fr)_minmax(0,47%)]', className)}>
      <HoneyComb scores={[]} loading wash={false} cell={8} fade="none" className="h-[150px] md:order-2 md:h-full md:min-h-[250px]" />
      <div className="flex min-w-0 flex-col p-5 sm:p-6 md:order-1">
        <div className="flex items-start justify-between"><span className="ax-shimmer h-7 w-40 rounded-full bg-ink-800/80" /><span className="h-16 w-16 rounded-full border-[5px] border-ink-800" /></div>
        <div className="mt-3 flex items-center gap-3"><span className="ax-shimmer h-11 w-11 rounded-xl bg-ink-800/80" /><span className="space-y-2"><span className="ax-shimmer block h-5 w-36 rounded bg-ink-800/80" /><span className="ax-shimmer block h-3 w-44 rounded bg-ink-800/70" /></span></div>
        <div className="mt-5 space-y-3">{[0, 1, 2].map((i) => <div key={i}><span className="ax-shimmer block h-3 rounded bg-ink-800/70" style={{ width: `${62 - i * 10}%` }} /><span className="mt-1.5 block h-1.5 rounded-full bg-white/[0.06]" /></div>)}</div>
        <span className="ax-shimmer mt-5 block h-9 w-36 rounded-full bg-ink-800/70" />
      </div>
    </div>
  );
}

/** Skeleton shaped like an InsightCard. */
export function InsightSkeleton({ className }: { className?: string }) {
  return (
    <div aria-hidden className={cn('s-flat flex min-h-[188px] flex-col p-5', className)}>
      <span className="ax-shimmer block h-3 w-32 rounded bg-ink-800/80" />
      <span className="ax-shimmer mt-3 block h-5 w-3/4 rounded bg-ink-800/80" />
      <span className="ax-shimmer mt-2 block h-3 w-1/2 rounded bg-ink-800/70" />
      <span className="mt-3 block h-1.5 rounded-full bg-white/[0.06]" />
      <span className="ax-shimmer mt-auto block h-9 w-32 rounded-full bg-ink-800/70" />
    </div>
  );
}

/* ───────── fleet agent card ───────── */
/**
 * Agent card on a flat ink surface: a HoneyComb banner of the agent's real domain scores (capped at 112px), the hex
 * avatar breaking its edge, a level-coloured ring, honest status, top-domain meters and a motivating footer.
 * `compact` (phones/tablets carousel): the ring and the top domain only.
 */
export function FleetAgentCard({ agent, state, gate, index = 0, compact, className }: { agent: Agent; state: EvalState | undefined; gate: number; index?: number; compact?: boolean; className?: string }) {
  const reduce = useReducedMotion();
  const s = agentStatus(agent, state);
  const st = state;
  const model = [agent.provider?.name, agent.modelName].filter(Boolean).join(' · ') || 'Connected agent';
  const below = st?.domains.find((d) => d.score < gate) ?? null;
  return (
    <motion.article initial={reduce ? false : { opacity: 0, y: 14 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, margin: '0px 0px -6% 0px' }}
      transition={{ duration: 0.5, delay: (index % 3) * 0.06, ease: EASE }} className={cn('min-w-0', className)}>
      <div className="s-flat s-flat-hover group relative isolate flex h-full min-w-0 flex-col overflow-hidden">
        <Link href={`/app/agents/${agent.id}`} aria-label={`Open ${agent.name}`} className="absolute inset-0 z-[2] rounded-[inherit] focus-visible:outline focus-visible:outline-2 focus-visible:outline-gold" />
        <div className="relative shrink-0">
          <HoneyComb scores={combOf(st, gate)} gate={gate} cell={9} focus={[0.7, 0.45]} loading={!st || st.loading} fade="bottom" className={compact ? 'h-[84px]' : 'h-[104px]'} />
          <div className="pointer-events-none absolute right-3 top-3 z-[3]">
            <LiveChip size="sm" tone={s.tone} idle={!s.live} className="!bg-ink-950/70 backdrop-blur-md">{s.key === 'paused' ? <span className="inline-flex items-center gap-1"><Pause className="h-3 w-3" />Paused</span> : s.label}</LiveChip>
          </div>
        </div>
        <div className="pointer-events-none relative z-[3] -mt-8 flex items-end justify-between gap-3 px-4 sm:px-5">
          <HexAvatar seed={agent.id} name={agent.name} size={compact ? 48 : 56} className="drop-shadow-[0_8px_18px_rgba(0,0,0,0.55)]" />
          <ScoreRing score={st?.running ? null : st?.score ?? null} size={compact ? 52 : 60} label={`${agent.name} Neuralease score`} className="rounded-full bg-ink-900 ring-4 ring-ink-900" />
        </div>
        <div className="pointer-events-none relative z-[3] flex flex-1 flex-col px-4 pb-4 pt-3 sm:px-5 sm:pb-5">
          <h3 className="truncate font-display text-[17px] font-semibold leading-tight text-fg">{agent.name}</h3>
          <p className="mt-1 truncate text-[12px] text-fg-subtle" title={model}>
            {!st || st.loading ? 'Reading Neuralease Evaluation…' : st.domains.length ? <><LevelWord score={st.score} />{levelOf(st.score) ? ' · ' : ''}<span className="num text-fg-muted">{st.domains.length}</span> domains{st.completedAt && !compact ? <> · {fmtAgo(st.completedAt)}</> : null}</> : model}
          </p>
          <div className={cn('relative z-[1] mt-4 flex-1', compact ? 'min-h-[30px]' : 'min-h-[96px]')}>
            {st?.running ? (
              <div>
                <p className="flex items-center justify-between text-[12.5px] text-electric-soft"><span className="truncate">Neuralease Evaluation · {STAGE_LABEL[st.running.progress.stage]}</span><span className="num">{st.running.progress.percent}%</span></p>
                <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-ink-800"><div className="hue-spectrum h-full rounded-full" style={{ width: `${Math.max(3, st.running.progress.percent)}%` }} /></div>
                {!compact && <p className="mt-2 text-[12px] text-fg-subtle">Domains appear the moment the run completes.</p>}
              </div>
            ) : !st || st.loading ? (
              <div className="space-y-3">{(compact ? [0] : [0, 1, 2]).map((i) => <div key={i}><span className="ax-shimmer block h-3 rounded bg-ink-800/80" style={{ width: `${70 - i * 12}%` }} /><span className="mt-1.5 block h-1.5 rounded-full bg-white/[0.06]" /></div>)}</div>
            ) : st.domains.length ? (
              <DomainBars domains={st.domains} gate={gate} max={compact ? 1 : 3} />
            ) : (
              <div className="rounded-xl border border-gold/20 bg-gold/[0.05] p-3">
                <p className="text-[13px] font-medium text-fg">{st.evaluated ? 'Domain scores arrive with the next run' : 'Ready for its first Neuralease Evaluation'}</p>
                {!compact && <p className="mt-0.5 text-[12px] text-fg-muted">Neuralease discovers its domains from memory and scores each 0–100.</p>}
              </div>
            )}
          </div>
          <div className="relative z-[1] mt-4 flex items-center gap-3 border-t border-white/[0.06] pt-3.5">
            <div className="min-w-0 flex-1">
              {st?.eligible.length ? (
                <p className="flex items-center gap-1.5 truncate text-[12.5px] font-medium text-mint"><Sparkles className="h-3.5 w-3.5 shrink-0" />{st.eligible.length} domain{st.eligible.length === 1 ? '' : 's'} ready to teach</p>
              ) : below ? (
                <GateProgress score={below.score} gate={gate} />
              ) : (
                <p className="truncate text-[12.5px] text-fg-subtle">{st?.running ? 'Scoring in progress' : !st || st.loading ? 'Reading results…' : 'Evaluate to see its domains'}</p>
              )}
            </div>
            {!compact && <Link href={`/app/evaluation?agentId=${agent.id}`} className="pointer-events-auto inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.03] px-3 text-[12.5px] font-medium text-fg transition hover:border-white/20 hover:bg-white/[0.07]">
              <Gauge className="h-3.5 w-3.5" />{st?.evaluated ? 'Results' : 'Evaluate'}
            </Link>}
          </div>
        </div>
      </div>
    </motion.article>
  );
}
