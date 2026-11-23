'use client';
/**
 * TeaserState (Dashboard Language v2 §F11): the premium empty state. Never a dashed box: an S2 surface with
 * procedural art on the right, a title, a one-line lede, the NEAREST REAL PROGRESS and 1–2 actions. ≤ 320px tall.
 */
import type { CSSProperties, ReactNode } from 'react';
import { clsx as cn } from 'clsx';
import { DomainArt, HexPattern } from './art';
import { toneVar } from './kpi';
import type { HueTone } from './tokens';

export function TeaserState({ title, lede, progress, primary, secondary, art, seed, icon, tone = 'gold', className, compact }: {
  title: ReactNode; lede?: ReactNode;
  /** nearest real progress: closest-to-gate meters, a live count elsewhere… */
  progress?: ReactNode;
  primary?: ReactNode; secondary?: ReactNode;
  /** custom art for the right 40%; defaults to a seeded DomainArt */
  art?: ReactNode; seed?: string; icon?: ReactNode; tone?: HueTone; className?: string; compact?: boolean;
}) {
  return (
    <div className={cn('s2 relative grid min-w-0 overflow-hidden md:grid-cols-[minmax(0,1fr)_40%]', compact ? 'max-h-[260px]' : 'max-h-[320px]', className)} style={{ ['--tone' as string]: toneVar(tone) } as CSSProperties}>
      <div className={cn('relative z-[1] flex min-w-0 flex-col justify-center', compact ? 'p-4 sm:p-5' : 'p-5 sm:p-6')}>
        <div className="flex items-center gap-3">
          {icon && <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-white/10 bg-ink-800/80 text-gold [&>svg]:h-[18px] [&>svg]:w-[18px]">{icon}</span>}
          <p className="text-[18px] font-semibold leading-snug text-fg">{title}</p>
        </div>
        {lede && <p className="mt-1.5 max-w-[56ch] truncate text-[14px] text-fg-muted max-sm:whitespace-normal">{lede}</p>}
        {progress && <div className="mt-4 min-w-0">{progress}</div>}
        {(primary || secondary) && <div className="mt-4 flex flex-wrap items-center gap-2">{primary}{secondary}</div>}
      </div>
      <div aria-hidden className="relative hidden min-h-[160px] md:block">
        {art ?? <DomainArt seed={seed ?? 'teaser'} glyph={false} animated rounded={0} className="absolute inset-0 h-full w-full opacity-80" />}
        <HexPattern opacity={0.12} mask="left" />
        <div className="absolute inset-0 bg-[linear-gradient(90deg,rgb(var(--ink-900))_0%,rgb(var(--ink-900)/0.4)_40%,transparent_100%)]" />
      </div>
    </div>
  );
}
