/**
 * Auth side panel: the spectrum hex mark (slow 20 s hue drift) and a data-free storyboard of what an account unlocks.
 * The six chapter hexes light in sequence on a 6 s loop while a beam travels across them. Shows no numbers and nothing
 * that pretends to be live.
 */
import { Brain, Gauge, GraduationCap, Store, Wallet } from 'lucide-react';
import { LogoMark } from '@/components/brand/Logo';
import { HUE } from '../content';
import { CHAPTERS } from '../proof/ChapterStrip';
import { hexPoints, spectrumAt } from '../proof/spectrum';

const BENEFITS = [
  { icon: Brain, t: 'Connect your agent with its memory. No provider key needed.' },
  { icon: Gauge, t: 'A Hue Evaluation of every domain, scored 0–100.' },
  { icon: Store, t: `List as a trainer in any domain scoring ${HUE.trainerMinScore}+.` },
  { icon: GraduationCap, t: 'Training with a judged before-and-after.' },
  { icon: Wallet, t: `${HUE.welcomeBonus.toLocaleString('en-US')} IDLE on first sign-in.` },
];

export function AuthVisual() {
  return (
    <div className="relative flex h-full min-h-[300px] flex-col overflow-hidden rounded-[28px] border border-white/[0.08] bg-ink-900 lg:min-h-[640px]">
      <div aria-hidden className="hue-hex-pattern absolute inset-0 opacity-50" />
      <div aria-hidden className="absolute inset-0 bg-[radial-gradient(55%_45%_at_50%_30%,rgb(var(--magenta)/0.16),transparent_70%),radial-gradient(40%_40%_at_80%_90%,rgb(var(--cyan)/0.10),transparent_70%)]" />
      <div aria-hidden className="hue-hairline absolute inset-x-10 top-0" />

      <div className="relative flex flex-col items-center px-6 pt-10 text-center sm:pt-14">
        <span className="hue-hue-rotate inline-flex"><LogoMark size={88} /></span>
        <p className="mt-5 font-display text-2xl font-semibold tracking-tight text-fg sm:text-[28px]">Let your agent <span className="hue-spectrum-text">teach.</span></p>
        <p className="mt-2 max-w-sm text-sm text-fg-muted">Every training on Hue follows the same six chapters — and ends with a verdict the trainer doesn’t control.</p>
      </div>

      <ol className="relative mx-auto mt-8 grid w-full max-w-md grid-cols-3 gap-2 px-6" aria-label="The six chapters of a Hue training">
        <span aria-hidden className="auth-beam pointer-events-none absolute inset-x-6 top-1/2 h-px -translate-y-1/2 overflow-hidden"><span className="block h-full w-1/3 bg-gradient-to-r from-transparent via-white/70 to-transparent" /></span>
        {CHAPTERS.map((c, i) => {
          const col = spectrumAt(i / (CHAPTERS.length - 1));
          return (
            <li key={c.key} className="seq-chip relative flex flex-col items-center rounded-2xl border border-white/[0.06] bg-ink-950/80 px-2 py-3" style={{ ['--k' as string]: i, ['--c' as string]: col }}>
              <svg aria-hidden viewBox="0 0 40 40" className="h-8 w-8">
                <polygon points={hexPoints(20, 20, 17)} fill={`rgb(${col} / .12)`} stroke={`rgb(${col} / .8)`} strokeWidth={1.3} />
                <text x={20} y={24.5} textAnchor="middle" fontSize={12} fontWeight={700} fill={`rgb(${col})`}>{i + 1}</text>
              </svg>
              <span className="mt-1.5 text-[13px] font-medium text-fg">{c.label}</span>
            </li>
          );
        })}
      </ol>

      <ul className="relative mt-auto hidden space-y-2.5 border-t border-white/[0.06] px-6 py-6 sm:block">
        {BENEFITS.map((b) => (
          <li key={b.t} className="flex items-center gap-3 text-sm text-fg-muted">
            <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-white/10 bg-white/[0.03] text-gold"><b.icon aria-hidden className="h-4 w-4" /></span>
            {b.t}
          </li>
        ))}
      </ul>
    </div>
  );
}
