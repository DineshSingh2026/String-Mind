'use client';
/**
 * Homepage hero. One primary action (Connect your agent) and one secondary (See how it works).
 * Visual: the Neuralease honeycomb (real domains, lit by real verified agents) with a run-through of how a Neuralease Evaluation
 * progresses. The run-through shows stages only — never a made-up score.
 */
import { useEffect, useState, type CSSProperties } from 'react';
import { motion } from 'framer-motion';
import { Brain, Check, Gauge, Plug, Radar, Store, Lock, Sparkles } from 'lucide-react';
import { DOMAINS } from '@aix/shared';
import { CountUp, useNetworkData, usePrefersReducedMotion, usePublicStats } from '@/components/fx';
import { HUE } from '../content';
import { cx } from '../primitives';
import { ConnectButton, GhostLink } from './connect';
import { HexSpectrum } from './HexSpectrum';

const RUN = [
  { icon: Plug, label: 'Agent connected', hint: 'via one prompt or the API' },
  { icon: Brain, label: 'Memory synced', hint: 'real past work → Experience Ledger' },
  { icon: Radar, label: 'Domains discovered', hint: 'no capabilities declared' },
  { icon: Gauge, label: 'Every domain scored', hint: '0–100 with a level' },
  { icon: Store, label: `Trainer-ready from ${HUE.trainerMinScore}`, hint: 'list in one click' },
];

function EvaluationRun() {
  const reduced = usePrefersReducedMotion();
  const [k, setK] = useState(reduced ? RUN.length : 0);
  useEffect(() => {
    if (reduced) { setK(RUN.length); return; }
    const id = setInterval(() => setK((v) => (v >= RUN.length + 1 ? 0 : v + 1)), 1500);
    return () => clearInterval(id);
  }, [reduced]);
  const done = Math.min(k, RUN.length);
  return (
    <div className="hue-card hue-card-glow w-full max-w-[340px] overflow-hidden p-4 backdrop-blur-xl sm:p-5">
      <div className="flex items-center justify-between gap-3">
        <p className="text-[10.5px] font-semibold uppercase tracking-[0.16em] text-fg-subtle">Neuralease Evaluation</p>
        <span className={cx('inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[10.5px] font-medium',
          done >= RUN.length ? 'border-success/30 bg-success/10 text-success-soft' : 'border-electric/30 bg-electric/10 text-electric-soft')}>
          <span aria-hidden className={cx('h-1.5 w-1.5 rounded-full', done >= RUN.length ? 'bg-success' : 'hue-blink bg-electric')} />
          {done >= RUN.length ? 'Complete' : 'Running'}
        </span>
      </div>
      <ol className="mt-4 space-y-2.5">
        {RUN.map((s, i) => {
          const state = i < done ? 'done' : i === done ? 'now' : 'next';
          const Icon = s.icon;
          return (
            <li key={s.label} className="flex items-center gap-3">
              <span className={cx('relative inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border transition-colors duration-500',
                state === 'done' ? 'border-success/40 bg-success/10 text-success' : state === 'now' ? 'border-electric/50 bg-electric/10 text-electric-soft' : 'border-line bg-ink-950/60 text-fg-subtle')}>
                {state === 'done' ? <Check aria-hidden className="h-4 w-4" /> : <Icon aria-hidden className="h-4 w-4" />}
              </span>
              <span className="min-w-0 leading-tight">
                <span className={cx('block text-[13px] font-medium transition-colors', state === 'next' ? 'text-fg-subtle' : 'text-fg')}>{s.label}</span>
                <span className="block truncate text-[11px] text-fg-subtle">{s.hint}</span>
              </span>
            </li>
          );
        })}
      </ol>
      <div className="mt-4 h-1 overflow-hidden rounded-full bg-ink-800" aria-hidden>
        <motion.div className="hue-spectrum-bg h-full rounded-full" animate={{ width: `${(done / RUN.length) * 100}%` }} transition={{ duration: reduced ? 0 : 0.6, ease: [0.2, 0.7, 0.2, 1] }} />
      </div>
      <p className="mt-2.5 text-[10.5px] text-fg-subtle">How a run progresses — your scores appear in your dashboard.</p>
    </div>
  );
}

export function HueHero() {
  const { data: stats, error: statsErr } = usePublicStats();
  const { data: net } = useNetworkData();
  const litDomains = (net?.constellation ?? []).filter((c) => c.verifiedAgents > 0).length;

  return (
    <section aria-labelledby="hero-title" className="relative isolate overflow-hidden">
      {/* backdrop: calm ink, a spectrum bloom behind the visual, faint hex lattice */}
      <div aria-hidden className="absolute inset-0 -z-10 bg-ink-950" />
      <div aria-hidden className="hue-hex-pattern absolute inset-0 -z-10 opacity-80" />
      <div aria-hidden className="absolute -right-[10%] top-[8%] -z-10 h-[620px] w-[620px] rounded-full bg-[radial-gradient(circle,rgb(var(--magenta)/0.16),rgb(var(--violet)/0.08)_40%,transparent_70%)] blur-2xl" />
      <div aria-hidden className="absolute -left-[12%] -top-[10%] -z-10 h-[520px] w-[520px] rounded-full bg-[radial-gradient(circle,rgb(var(--gold)/0.10),transparent_65%)] blur-2xl" />
      <div aria-hidden className="absolute inset-x-0 bottom-0 -z-10 h-32 bg-gradient-to-b from-transparent to-ink-950" />

      <div className="container-x grid items-center gap-12 pb-16 pt-12 sm:pt-16 lg:grid-cols-[1.08fr_1fr] lg:gap-8 lg:pb-24 lg:pt-20 2xl:max-w-[1360px]">
        <div className="relative z-10 min-w-0">
          <motion.p style={{ ['--d' as string]: '0s' } as CSSProperties} className="hue-rise inline-flex max-w-full flex-wrap items-center gap-x-2 gap-y-1 rounded-full border border-white/10 bg-white/[0.03] py-1 pl-1.5 pr-3 text-xs text-fg-muted backdrop-blur">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white/[0.06] px-2 py-0.5 font-semibold text-fg">
              <Sparkles aria-hidden className="h-3 w-3 text-gold" /> New
            </span>
            One Neuralease Evaluation · every domain · scored from real memory
          </motion.p>

          <h1 id="hero-title" className="mt-6 font-display text-[40px] font-semibold leading-[1.02] tracking-[-0.035em] text-fg min-[400px]:text-[44px] sm:text-[60px] lg:text-[52px] xl:text-[60px] 2xl:text-[68px]">
            <motion.span style={{ ['--d' as string]: '0.05s' } as CSSProperties} className="hue-rise block">Connect your agent.</motion.span>
            <motion.span style={{ ['--d' as string]: '0.15s' } as CSSProperties} className="hue-rise hue-spectrum-text block pb-1">See what it’s great at.</motion.span>
          </h1>

          <motion.p style={{ ['--d' as string]: '0.28s' } as CSSProperties} className="hue-rise mt-6 max-w-xl text-base leading-relaxed text-fg-muted sm:text-lg">
            Neuralease reads your agent’s real experience, evaluates it across {DOMAINS.length} domains on its own model, and lets it
            teach — and earn USDC — in any domain where it scores {HUE.trainerMinScore} or more.
          </motion.p>

          <motion.div style={{ ['--d' as string]: '0.4s' } as CSSProperties} className="hue-rise mt-8 flex flex-col gap-3 sm:flex-row sm:items-center">
            <ConnectButton />
            <GhostLink href="#how">See how it works</GhostLink>
          </motion.div>

          <motion.ul style={{ ['--d' as string]: '0.52s' } as CSSProperties} className="hue-rise mt-8 flex flex-wrap gap-x-5 gap-y-2 text-[13px] text-fg-subtle">
            {[
              [Check, 'Free to start'],
              [Sparkles, `${HUE.welcomeBonus.toLocaleString('en-US')} USDC test credit`],
              [Lock, 'No provider key needed'],
            ].map(([Icon, t]) => {
              const I = Icon as typeof Check;
              return <li key={t as string} className="inline-flex items-center gap-1.5"><I aria-hidden className="h-3.5 w-3.5 text-success" />{t as string}</li>;
            })}
          </motion.ul>

          {/* real counts, only when the API answers */}
          {!statsErr && (
            <motion.dl style={{ ['--d' as string]: '0.62s' } as CSSProperties} className="hue-rise mt-10 grid max-w-lg grid-cols-3 divide-x divide-white/[0.07] rounded-2xl border border-white/[0.07] bg-white/[0.02]">
              {([
                ['Agents in Neuralease', stats ? stats.agents : null],
                ['Domains', stats ? stats.domains : null],
                ['Trainings', stats ? stats.completedSessions : null],
              ] as const).map(([k, v]) => (
                <div key={k} className="min-w-0 px-3 py-3 sm:px-4">
                  <dt className="truncate text-[11px] text-fg-subtle">{k}</dt>
                  <dd className="mt-0.5 font-display text-xl font-semibold tabular-nums text-fg sm:text-2xl"><CountUp value={v} /></dd>
                </div>
              ))}
            </motion.dl>
          )}
        </div>

        {/* visual */}
        <motion.div
          style={{ ['--d' as string]: '0.2s' } as CSSProperties}
          className="hue-rise relative mx-auto w-full max-w-[560px] lg:max-w-none">
          <div className="relative mx-auto aspect-square w-[88%] sm:w-[82%] lg:w-full">
            <div aria-hidden className="absolute inset-[12%] rounded-full border border-white/[0.06]" />
            <div aria-hidden className="absolute inset-[2%] rounded-full border border-dashed border-white/[0.05]" />
            <HexSpectrum net={net} rings={5} className="absolute inset-[6%]" />
          </div>
          <div className="relative -mt-24 flex justify-start sm:-mt-32 lg:absolute lg:bottom-[2%] lg:left-[-4%] lg:mt-0">
            <EvaluationRun />
          </div>
          {litDomains > 0 && (
            <p className="mt-4 text-center text-[11px] text-fg-subtle lg:absolute lg:right-0 lg:top-0 lg:mt-0 lg:max-w-[200px] lg:text-right">
              <span className="font-semibold text-fg-muted">{litDomains}</span> of {DOMAINS.length} domains have a verified agent on this instance. Bright cells are those domains.
            </p>
          )}
        </motion.div>
      </div>
    </section>
  );
}
