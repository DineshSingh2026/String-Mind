/**
 * Shared building blocks for public inner pages (server-safe; composes client FX from '@/components/fx').
 * Every page hero = HiveField tone + grid backdrop, CSS word-stagger headline, Reveal-staggered copy, optional data visual.
 */
import './pages.css';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { ArrowRight } from 'lucide-react';
import { AuroraBackground, GridBackground, GlowDivider, MagneticButton, Reveal, SpotlightCard, WordReveal } from '@/components/fx';
import { splitWords } from '../living/Words';
import type { Tone as LivingTone } from '../living/tokens';
import { cx } from '../primitives';

type Glow = 'gold' | 'electric' | 'violet';
type Tone = 'gold' | 'electric' | 'violet' | 'success';

export function HeroEyebrow({ children, tone = 'gold' }: { children: ReactNode; tone?: 'gold' | 'electric' }) {
  return (
    <span className={cx('inline-flex items-center gap-2 rounded-full border px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.18em] backdrop-blur',
      tone === 'gold' ? 'border-gold/30 bg-gold/[0.07] text-gold-soft' : 'border-electric/30 bg-electric/[0.07] text-electric-soft')}>
      {/* static hex glyph — the pulsing dot is reserved for things that are actually live */}
      <svg aria-hidden viewBox="0 0 10 10" className="h-2.5 w-2.5"><polygon points="10,5 7.5,9.33 2.5,9.33 0,5 2.5,0.67 7.5,0.67" fill="currentColor" /></svg>
      {children}
    </span>
  );
}

/**
 * Cinematic page hero (server component). The h1 words stagger in from CSS on first paint (html[data-anim]; the server
 * HTML is fully readable without JS), the accent line gets a spectrum sweep, and the section tints the ambient HiveField
 * (`hue`). Every hero should pass a moving `visual`.
 */
export function FxHero({ eyebrow, title, accent, accentTone = 'gold', description, actions, visual, palette = 'mixed', align = 'left', className, children, compact, hue }: {
  eyebrow?: ReactNode; title: string; accent?: string; accentTone?: 'gold' | 'ai'; description?: ReactNode; actions?: ReactNode; visual?: ReactNode;
  palette?: 'gold' | 'ai' | 'mixed'; align?: 'left' | 'center'; className?: string; children?: ReactNode; compact?: boolean; hue?: LivingTone;
}) {
  const center = align === 'center' || !visual;
  const tone: LivingTone = hue ?? (palette === 'gold' ? 'honey' : palette === 'ai' ? 'violet' : 'magenta');
  const { out } = splitWords(<>{title}{accent ? <>{' '}<span className="hue-spectrum-text hue-sweep block pb-1">{accent}</span></> : null}</>);
  return (
    <header data-tone={tone} className={cx('relative isolate overflow-x-clip border-b border-white/[0.06]', className)}>
      <GridBackground fade className="-z-10 opacity-40" />
      <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-[80%] bg-[radial-gradient(55%_70%_at_30%_0%,rgb(var(--tone-rgb)/0.10),transparent_70%)] transition-[background] duration-700" />
      <div className={cx('container-x relative 2xl:max-w-[1360px]', compact ? 'py-12 sm:py-16' : 'py-14 sm:py-20 lg:py-24', visual && !center && 'grid items-center gap-12 lg:grid-cols-[1fr_1fr] lg:gap-14')}>
        <div className={cx(center ? 'mx-auto max-w-3xl text-center' : 'max-w-2xl')}>
          {eyebrow && <div className="hue-fade-in" style={{ ['--d0' as string]: '-260ms' }}><HeroEyebrow tone={accentTone === 'ai' ? 'electric' : 'gold'}>{eyebrow}</HeroEyebrow></div>}
          <h1 className="hue-words mt-6 font-display text-[40px] font-semibold leading-[1.04] tracking-[-0.03em] text-fg sm:text-6xl lg:text-[64px]">{out}</h1>
          {description && <p className={cx('hue-fade-in mt-6 text-base leading-relaxed text-fg-muted sm:text-lg', center && 'mx-auto max-w-2xl')} style={{ ['--d0' as string]: '80ms' }}>{description}</p>}
          {actions && <div className={cx('hue-fade-in mt-9 flex flex-col gap-3 sm:flex-row sm:flex-wrap', center ? 'items-center sm:justify-center' : 'items-start')} style={{ ['--d0' as string]: '200ms' }}>{actions}</div>}
          {children && <div className="hue-fade-in mt-10" style={{ ['--d0' as string]: '300ms' }}>{children}</div>}
        </div>
        {visual && !center && <div className="hue-fade-in relative min-w-0" style={{ ['--d0' as string]: '120ms' }}>{visual}</div>}
        {visual && center && <div className="hue-fade-in relative mx-auto mt-14 max-w-5xl" style={{ ['--d0' as string]: '300ms' }}>{visual}</div>}
      </div>
    </header>
  );
}

/** CTA pill with magnetic hover. */
export function FxLink({ href, children, variant = 'gold', className, magnetic = true }: { href: string; children: ReactNode; variant?: 'gold' | 'outline' | 'ai'; className?: string; magnetic?: boolean }) {
  const v = {
    gold: 'bg-gold-sheen text-ink-950 font-semibold shadow-gold hover:brightness-110',
    outline: 'border border-line/80 bg-ink-900/40 text-fg font-medium backdrop-blur hover:bg-ink-800 hover:border-ink-600',
    ai: 'bg-ai-sheen text-white font-semibold shadow-[0_8px_24px_-10px_rgb(var(--violet)/0.7)] hover:brightness-110',
  }[variant];
  const link = <Link href={href} className={cx('group inline-flex h-12 items-center justify-center gap-2 rounded-full px-6 text-[15px] transition', v, className)}>{children}</Link>;
  return magnetic ? <MagneticButton strength={0.25}>{link}</MagneticButton> : link;
}
export const Arrow = () => <ArrowRight aria-hidden className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />;

const TILE: Record<Tone, string> = {
  gold: 'from-gold/25 to-gold/5 text-gold ring-gold/30',
  electric: 'from-electric/25 to-electric/5 text-electric-soft ring-electric/30',
  violet: 'from-violet/25 to-violet/5 text-violet-soft ring-violet/30',
  success: 'from-success/25 to-success/5 text-success ring-success/30',
};
export function GlowTile({ children, tone = 'gold', size = 'md', className }: { children: ReactNode; tone?: Tone; size?: 'sm' | 'md' | 'lg'; className?: string }) {
  const s = { sm: 'h-9 w-9 rounded-lg', md: 'h-11 w-11 rounded-xl', lg: 'h-14 w-14 rounded-2xl' }[size];
  return <span aria-hidden className={cx('inline-flex shrink-0 items-center justify-center bg-gradient-to-br ring-1 shadow-[inset_0_1px_0_rgb(255_255_255/0.08)]', s, TILE[tone], className)}>{children}</span>;
}

const toneGlow = (t: Tone): Glow => (t === 'success' ? 'electric' : t);

/** Feature card on a SpotlightCard surface. */
export function FxCard({ icon, title, children, tone = 'gold', href, cta, className, kicker }: {
  icon?: ReactNode; title: ReactNode; children?: ReactNode; tone?: Tone; href?: string; cta?: string; className?: string; kicker?: ReactNode;
}) {
  return (
    <SpotlightCard glow={toneGlow(tone)} className={cx('group h-full', className)}>
      <div className="flex h-full flex-col p-6">
        <div className="flex items-start justify-between gap-3">
          {icon && <GlowTile tone={tone}>{icon}</GlowTile>}
          {kicker && <span className="font-mono text-[11px] text-fg-subtle">{kicker}</span>}
        </div>
        <h3 className="mt-5 text-lg font-semibold text-fg">{title}</h3>
        {children && <div className="mt-2 flex-1 text-sm leading-relaxed text-fg-muted">{children}</div>}
        {href && (
          <Link href={href} className="mt-5 inline-flex items-center gap-1.5 text-sm font-medium text-gold-soft hover:text-gold">
            {cta ?? 'Learn more'} <ArrowRight aria-hidden className="h-4 w-4 transition group-hover:translate-x-0.5" />
          </Link>
        )}
      </div>
    </SpotlightCard>
  );
}

/** Section with optional animated heading. */
export function FxSection({ id, eyebrow, title, description, align = 'left', children, className, tone = 'plain', headingId, aside }: {
  id?: string; eyebrow?: ReactNode; title?: ReactNode; description?: ReactNode; align?: 'left' | 'center'; children?: ReactNode; className?: string;
  tone?: 'plain' | 'raised' | 'deep'; headingId?: string; aside?: ReactNode;
}) {
  return (
    <section id={id} aria-labelledby={title ? headingId : undefined} className={cx('relative scroll-mt-24 py-20 sm:py-28',
      tone === 'raised' && 'border-y border-line/40 bg-ink-900/40', tone === 'deep' && 'overflow-hidden border-y border-line/40 bg-[radial-gradient(60%_80%_at_50%_0%,rgb(var(--electric)/0.08),transparent_70%)]', className)}>
      <div className="container-x">
        {title && (
          <Reveal>
            <div className={cx('flex flex-col gap-6', align === 'center' ? 'items-center text-center' : 'lg:flex-row lg:items-end lg:justify-between')}>
              <div className={cx('max-w-3xl', align === 'center' && 'mx-auto')}>
                {eyebrow && (
                  <p className={cx('inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.18em] text-gold', align === 'center' && 'justify-center')}>
                    <span aria-hidden className="h-px w-6 bg-gradient-to-r from-transparent to-gold/70" />{eyebrow}
                    {align === 'center' && <span aria-hidden className="h-px w-6 bg-gradient-to-l from-transparent to-gold/70" />}
                  </p>
                )}
                <h2 id={headingId} className="mt-3 text-[30px] font-semibold leading-[1.1] tracking-[-0.02em] text-fg sm:text-[44px]">{title}</h2>
                {description && <p className="mt-4 text-base leading-relaxed text-fg-muted sm:text-lg">{description}</p>}
              </div>
              {aside}
            </div>
          </Reveal>
        )}
        {children}
      </div>
    </section>
  );
}

/** Closing CTA with aurora + gold conic border. */
export function FxCta({ title, description, primary, secondary, eyebrow }: {
  title: string; description?: ReactNode; primary: { href: string; label: string }; secondary?: { href: string; label: string }; eyebrow?: ReactNode;
}) {
  return (
    <section aria-label="Get started" className="py-20 sm:py-28">
      <div className="container-x">
        <Reveal>
          <div className="aix-conic-border aix-grain relative isolate overflow-hidden rounded-[28px] px-6 py-14 text-center sm:px-12 sm:py-20">
            <AuroraBackground palette="gold" intensity="subtle" className="-z-10 opacity-80" />
            <div aria-hidden className="pointer-events-none absolute inset-0 -z-10 bg-[radial-gradient(50%_80%_at_50%_0%,rgb(var(--gold)/0.16),transparent_70%)]" />
            <div className="relative mx-auto max-w-2xl">
              {eyebrow && <div className="mb-5 flex justify-center"><HeroEyebrow>{eyebrow}</HeroEyebrow></div>}
              <h2 className="text-3xl font-semibold leading-tight tracking-[-0.02em] text-fg sm:text-5xl"><WordReveal text={title} /></h2>
              {description && <p className="mt-5 text-base text-fg-muted sm:text-lg">{description}</p>}
              <div className="mt-9 flex flex-col items-center justify-center gap-3 sm:flex-row">
                <FxLink href={primary.href}>{primary.label} <Arrow /></FxLink>
                {secondary && <FxLink href={secondary.href} variant="outline">{secondary.label}</FxLink>}
              </div>
            </div>
          </div>
        </Reveal>
      </div>
    </section>
  );
}

export { GlowDivider };

/** Small "live" chip. */
/** "Real data" chip for sections fed by the public API. Static dot: the pulsing LIVE dot means something is on air. */
export function LiveChip({ children = 'Real data from this instance', className }: { children?: ReactNode; className?: string }) {
  return (
    <span className={cx('inline-flex items-center gap-1.5 rounded-full border border-success/30 bg-success/10 px-2.5 py-0.5 text-[11px] font-medium text-success-soft', className)}>
      <span aria-hidden className="h-1.5 w-1.5 rounded-full bg-success" />
      {children}
    </span>
  );
}

export function IllustrativeTag({ children = 'Illustrative', className }: { children?: ReactNode; className?: string }) {
  return <span className={cx('inline-flex items-center rounded-full border border-warning/30 bg-warning/10 px-2 py-0.5 text-[10.5px] font-semibold uppercase tracking-wider text-warning', className)}>{children}</span>;
}
