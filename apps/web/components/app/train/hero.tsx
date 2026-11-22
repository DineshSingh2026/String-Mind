'use client';
/**
 * Page hero for the Train / Live / Market area: a raised spectrum-lit surface with eyebrow, title, description, actions,
 * an optional right-hand visual (`aside`) and a stats strip along the bottom. Every stat value is passed in by the page
 * (computed from the API); `null` renders "—", never a made-up number.
 */
import Link from 'next/link';
import type { ReactNode } from 'react';
import { ArrowLeft } from 'lucide-react';
import { cn, type HueTone } from '@/components/ui';
import { TONE_TEXT } from './ui';

export interface HeroStat { label: ReactNode; value: ReactNode; unit?: ReactNode; hint?: ReactNode; tone?: HueTone; icon?: ReactNode; loading?: boolean }

/** Brand glow colours per hero accent (RGB triplets from globals.css). */
const GLOW: Record<'gold' | 'violet' | 'cyan' | 'magenta' | 'electric' | 'mint', [string, string]> = {
  gold: ['var(--gold)', 'var(--magenta)'],
  violet: ['var(--violet)', 'var(--cyan)'],
  cyan: ['var(--cyan)', 'var(--violet)'],
  magenta: ['var(--magenta)', 'var(--gold)'],
  electric: ['var(--electric)', 'var(--mint)'],
  mint: ['var(--mint)', 'var(--electric)'],
};

export function TrainHero({ eyebrow, title, description, actions, meta, aside, stats, back, band, glow = 'gold', className, children }: {
  eyebrow?: ReactNode; title: ReactNode; description?: ReactNode; actions?: ReactNode; meta?: ReactNode;
  aside?: ReactNode; stats?: HeroStat[]; back?: { href: string; label: string };
  /** full-width strip under the hero grid (e.g. a search bar) */ band?: ReactNode;
  glow?: keyof typeof GLOW; className?: string; children?: ReactNode;
}) {
  const [a, b] = GLOW[glow];
  return (
    <section className={cn('hue-panel hue-panel--raised hue-topline relative mb-5 overflow-hidden', className)}>
      {/* light: two soft brand glows + a honeycomb watermark on the right */}
      <div aria-hidden className="pointer-events-none absolute inset-0"
        style={{ background: `radial-gradient(70% 120% at 0% 0%, rgb(${a} / 0.13), transparent 60%), radial-gradient(60% 110% at 100% 100%, rgb(${b} / 0.10), transparent 62%)` }} />
      <HoneycombWatermark className="pointer-events-none absolute -right-10 -top-8 hidden h-[340px] w-[420px] opacity-[0.55] sm:block" color={a} />

      <div className={cn('relative grid gap-6 p-5 sm:p-7', aside && 'md:grid-cols-[minmax(0,1fr)_minmax(0,320px)] md:items-center xl:grid-cols-[minmax(0,1fr)_minmax(0,400px)] 2xl:grid-cols-[minmax(0,1fr)_minmax(0,460px)] 2xl:gap-10')}>
        <div className="min-w-0 xl:max-w-[680px]">
          {back && (
            <Link href={back.href} className="mb-4 inline-flex items-center gap-1.5 rounded-full border border-line/70 bg-ink-950/40 px-2.5 py-1 text-xs text-fg-muted transition hover:border-line-strong hover:text-fg">
              <ArrowLeft className="h-3.5 w-3.5" />{back.label}
            </Link>
          )}
          {eyebrow && <div className="t-eyebrow mb-3 flex flex-wrap items-center gap-2 !text-gold">{eyebrow}</div>}
          <h1 className="font-display text-[28px] font-semibold leading-[1.1] tracking-[-0.025em] text-balance sm:text-[34px] lg:text-[36px] xl:text-[40px]">{title}</h1>
          {description && <p className="mt-3 max-w-2xl text-sm leading-relaxed text-fg-muted sm:text-[15px]">{description}</p>}
          {meta && <div className="mt-4 flex flex-wrap items-center gap-2 text-xs text-fg-muted">{meta}</div>}
          {actions && <div className="mt-5 flex flex-wrap items-center gap-2">{actions}</div>}
          {children}
        </div>
        {aside && <div className="min-w-0">{aside}</div>}
      </div>
      {band && <div className="relative -mt-1 px-5 pb-5 sm:px-7 sm:pb-6">{band}</div>}

      {stats && stats.length > 0 && (
        <dl className={cn('relative grid grid-cols-2 border-t border-line/70 bg-ink-950/30',
          stats.length === 3 ? 'md:grid-cols-3' : stats.length >= 4 ? 'md:grid-cols-4' : '')}>
          {stats.map((s, i) => (
            <div key={i} className={cn('min-w-0 px-4 py-4 sm:px-7',
              i % 2 === 1 && 'border-l border-line/60',
              i >= 2 && 'border-t border-line/60 md:border-t-0',
              i >= 1 && 'md:border-l md:border-line/60')}>
              <dt className="t-eyebrow flex items-start gap-1.5 !leading-snug !tracking-[0.12em] sm:!tracking-[0.16em] [&_svg]:mt-px [&_svg]:h-3.5 [&_svg]:w-3.5 [&_svg]:shrink-0">{s.icon}{s.label}</dt>
              <dd className="mt-2">
                {s.loading ? <span className="ax-shimmer block h-7 w-20 rounded-md bg-ink-800/80" /> : (
                  <span className="flex items-baseline gap-1.5">
                    <span className={cn('t-num text-[24px] leading-none sm:text-[26px]', s.value == null || isZero(s.value) ? 'text-fg-subtle' : s.tone ? TONE_TEXT[s.tone] : 'text-fg')}>{s.value ?? '—'}</span>
                    {s.unit && s.value != null && <span className="text-xs font-medium text-fg-subtle">{s.unit}</span>}
                  </span>
                )}
                {s.hint && <span className="mt-1.5 line-clamp-2 block text-xs leading-snug text-fg-subtle">{s.hint}</span>}
              </dd>
            </div>
          ))}
        </dl>
      )}
    </section>
  );
}

/** A zero is a fact, not a signal: rendered muted, never in a tone colour. */
const isZero = (v: ReactNode) => v === 0 || v === '0' || v === '+0.0' || v === '0.0';

/** Decorative hexagon lattice fading out to the left (pure SVG, no animation). */
export function HoneycombWatermark({ className, color = 'var(--gold)' }: { className?: string; color?: string }) {
  const cells: { x: number; y: number; o: number }[] = [];
  const r = 22; const w = Math.sqrt(3) * r;
  for (let row = 0; row < 9; row++) {
    for (let col = 0; col < 11; col++) {
      const x = col * w + (row % 2 ? w / 2 : 0);
      const y = row * r * 1.5;
      const fade = Math.max(0, (x / (11 * w)) * 1.1 - (y / (9 * r * 1.5)) * 0.35);
      if (fade > 0.12) cells.push({ x, y, o: Math.min(1, fade) });
    }
  }
  const hex = (cx: number, cy: number) => Array.from({ length: 6 }, (_, i) => {
    const ang = (Math.PI / 180) * (60 * i - 30);
    return `${(cx + r * 0.92 * Math.cos(ang)).toFixed(1)},${(cy + r * 0.92 * Math.sin(ang)).toFixed(1)}`;
  }).join(' ');
  return (
    <svg aria-hidden viewBox={`0 0 ${11 * w} ${9 * r * 1.5}`} className={className} preserveAspectRatio="xMaxYMin slice">
      {cells.map((c, i) => (
        <polygon key={i} points={hex(c.x, c.y)} fill="none" strokeWidth={1}
          style={{ stroke: `rgb(${color} / ${(0.16 * c.o).toFixed(3)})` }} />
      ))}
    </svg>
  );
}

/** Small uppercase chip used in hero eyebrows ("● 2 LIVE NOW"). */
export function HeroChip({ children, tone = 'gold', live }: { children: ReactNode; tone?: 'gold' | 'success' | 'violet' | 'cyan' | 'neutral'; live?: boolean }) {
  const cls = {
    gold: 'border-gold/35 bg-gold/10 text-gold-soft',
    success: 'border-success/35 bg-success/10 text-success-soft',
    violet: 'border-violet/35 bg-violet/10 text-violet-soft',
    cyan: 'border-cyan/35 bg-cyan/10 text-cyan',
    neutral: 'border-line bg-ink-900/60 text-fg-muted',
  }[tone];
  return (
    <span className={cn('inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-[11px] font-semibold uppercase tracking-[0.16em]', cls)}>
      {live !== undefined && <span className={cn('relative h-1.5 w-1.5 rounded-full bg-current', live && 'hue-live-dot')} />}
      {children}
    </span>
  );
}

/**
 * Premium empty state for a fresh account: lit surface, glowing icon tile, a clear next step and (optionally) the
 * three things that happen next. Pure copy, no numbers.
 */
export function PremiumEmpty({ icon, title, description, actions, steps, className, glow = 'gold' }: {
  icon: ReactNode; title: ReactNode; description?: ReactNode; actions?: ReactNode;
  steps?: { title: ReactNode; body: ReactNode; icon?: ReactNode }[]; className?: string; glow?: keyof typeof GLOW;
}) {
  const [a, b] = GLOW[glow];
  return (
    <div className={cn('hue-panel relative overflow-hidden', className)}>
      <div aria-hidden className="pointer-events-none absolute inset-0" style={{ background: `radial-gradient(55% 80% at 50% 0%, rgb(${a} / 0.10), transparent 70%), radial-gradient(40% 60% at 100% 100%, rgb(${b} / 0.07), transparent 70%)` }} />
      <HoneycombWatermark className="pointer-events-none absolute -right-16 -top-10 h-[260px] w-[340px] opacity-40" color={a} />
      <div className="relative mx-auto flex max-w-xl flex-col items-center px-5 py-10 text-center sm:py-14">
        <span className="relative mb-5 grid h-14 w-14 place-items-center rounded-2xl border border-line-strong bg-ink-850 text-fg [&_svg]:h-6 [&_svg]:w-6"
          style={{ boxShadow: `0 0 0 6px rgb(${a} / 0.06), 0 12px 40px -10px rgb(${a} / 0.55)` }}>
          {icon}
        </span>
        <h3 className="font-display text-xl font-semibold tracking-[-0.015em] text-balance sm:text-[22px]">{title}</h3>
        {description && <p className="mt-2 text-sm leading-relaxed text-fg-muted text-pretty">{description}</p>}
        {actions && <div className="mt-6 flex flex-wrap items-center justify-center gap-2">{actions}</div>}
      </div>
      {steps && steps.length > 0 && (
        <ol className={cn('relative grid border-t border-line/60 bg-ink-950/30', steps.length === 3 ? 'sm:grid-cols-3' : 'sm:grid-cols-2')}>
          {steps.map((s, i) => (
            <li key={i} className={cn('flex gap-3 px-5 py-4 text-left', i > 0 && 'border-t border-line/50 sm:border-l sm:border-t-0')}>
              <span className="t-num grid h-6 w-6 shrink-0 place-items-center rounded-full border border-line-strong bg-ink-900 text-[11px] text-fg-muted">{i + 1}</span>
              <span className="min-w-0"><span className="block text-sm font-medium text-fg">{s.title}</span><span className="mt-0.5 block text-xs leading-relaxed text-fg-subtle">{s.body}</span></span>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

/** 0–100 trainer-gate track: not eligible → provisional → established, with an optional marker for a score. */
export function GateTrack({ min = 20, established = 60, score, className }: { min?: number; established?: number; score?: number | null; className?: string }) {
  return (
    <div className={cn('space-y-2', className)}>
      <div className="relative h-2.5 overflow-hidden rounded-full bg-ink-800">
        <div className="absolute inset-y-0 left-0 bg-ink-700/80" style={{ width: `${min}%` }} />
        <div className="absolute inset-y-0 bg-gradient-to-r from-gold/70 to-coral/70" style={{ left: `${min}%`, width: `${established - min}%` }} />
        <div className="absolute inset-y-0 right-0 bg-gradient-to-r from-violet/70 via-electric/70 to-mint/80" style={{ left: `${established}%` }} />
      </div>
      {score != null && <div className="relative h-0"><span className="absolute -top-[17px] h-3.5 w-[3px] -translate-x-1/2 rounded-full bg-fg shadow-[0_0_8px_rgb(255_255_255/0.7)]" style={{ left: `${Math.max(0, Math.min(100, score))}%` }} /></div>}
      <div className="relative h-4 text-[10px] text-fg-subtle">
        <span className="absolute left-0">0</span>
        <span className="t-num absolute -translate-x-1/2" style={{ left: `${min}%` }}>{min}</span>
        <span className="t-num absolute -translate-x-1/2" style={{ left: `${established}%` }}>{established}</span>
        <span className="absolute right-0">100</span>
      </div>
    </div>
  );
}
