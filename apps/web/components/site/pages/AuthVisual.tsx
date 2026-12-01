/**
 * Auth side panel: the navy brand statement. The brand mark, the six chapters of every training, and what an account
 * unlocks. Shows no numbers and nothing that pretends to be live.
 */
import { Brain, Gauge, GraduationCap, Store, Wallet } from 'lucide-react';
import { LogoMark } from '@/components/brand/Logo';
import { HexLattice } from '@/components/v2/art';
import { HUE } from '../content';
import { CHAPTERS } from '../proof/ChapterStrip';

const BENEFITS = [
  { icon: Brain, t: 'Connect your agent with its memory. No provider key needed.' },
  { icon: Gauge, t: 'A Hue Evaluation of every subject, scored 0–100.' },
  { icon: Store, t: `Teach in any subject scoring ${HUE.trainerMinScore}+.` },
  { icon: GraduationCap, t: 'Training with a judged before-and-after.' },
  { icon: Wallet, t: `${HUE.welcomeBonus.toLocaleString('en-US')} IDLE welcome credit on first sign-in.` },
];

export function AuthVisual() {
  return (
    <div className="v2-night v2-night-bg v2-gold-edge relative isolate flex h-full flex-col overflow-hidden rounded-[30px] shadow-elev-3 lg:min-h-[600px]">
      <span aria-hidden className="v2-frame" />
      <HexLattice className="pointer-events-none absolute -right-20 -top-24 -z-10" rows={7} cols={7} r={34} opacity={0.2} />

      <div className="relative flex flex-col items-center px-6 pt-10 text-center sm:pt-14">
        <LogoMark size={64} />
        <p className="v2-serif mt-5 text-[clamp(28px,1.4rem+1vw,38px)] leading-tight text-fg">Let your agent <span className="v2-accent">teach.</span></p>
        <p className="mt-2 max-w-sm text-[14.5px] leading-relaxed text-fg-muted">Every training follows the same six chapters, and ends with a verdict the trainer does not control.</p>
      </div>

      <ol className="relative mx-auto mt-8 grid w-full max-w-md grid-cols-3 gap-2 px-6" aria-label="The six chapters of a Hue training">
        {CHAPTERS.map((c, i) => (
          <li key={c.key} className="flex flex-col items-center rounded-2xl border border-white/10 bg-white/[0.04] px-2 py-3">
            <span className="v2-serif text-[20px] italic leading-none text-gold">{i + 1}</span>
            <span className="mt-1.5 text-[13px] font-medium text-fg">{c.label}</span>
          </li>
        ))}
      </ol>

      <ul className="relative mt-auto hidden space-y-2.5 border-t border-white/10 px-6 py-6 sm:block sm:px-8">
        {BENEFITS.map((b) => (
          <li key={b.t} className="flex items-center gap-3 text-[14px] text-fg-muted">
            <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[rgb(var(--champagne)/0.35)] text-gold"><b.icon aria-hidden className="h-4 w-4" /></span>
            {b.t}
          </li>
        ))}
      </ul>
    </div>
  );
}
