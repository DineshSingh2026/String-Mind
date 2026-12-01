/**
 * Shared building blocks for public inner pages (server-safe).
 * v2 "Ivory & Navy": serif page titles, a champagne eyebrow rule, white cards with a layered shadow,
 * one navy statement panel per page (the closing call to action). Signatures are unchanged from v1.
 */
import './pages.css';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { ArrowRight } from 'lucide-react';
import { MagneticButton, Reveal } from '@/components/fx';
import { HexLattice } from '@/components/v2/art';
import { LogoMark } from '@/components/brand/Logo';
import { splitWords } from '../living/Words';
import type { Tone as LivingTone } from '../living/tokens';
import { cx } from '../primitives';
import { HeroField } from '../living/HeroField';

type Tone = 'gold' | 'electric' | 'violet' | 'success';

/** Champagne eyebrow: a fine rule and small caps. `tone` is kept for call-site compatibility. */
export function HeroEyebrow({ children, center }: { children: ReactNode; tone?: 'gold' | 'electric'; center?: boolean }) {
  return (
    <span className={cx('inline-flex items-center gap-3 text-[11.5px] font-semibold uppercase tracking-[0.22em] text-gold', center && 'justify-center')}>
      <span aria-hidden className="h-px w-8 bg-gold/60" />
      {children}
      {center && <span aria-hidden className="h-px w-8 bg-gold/60" />}
    </span>
  );
}

/**
 * Page hero (server component): ivory light, a quiet honeycomb, serif title with an italic champagne accent line.
 * The h1 words still stagger in from CSS on first paint (server HTML is readable without JS).
 */
export function FxHero({ eyebrow, title, accent, description, actions, visual, align = 'left', className, children, compact, hue }: {
  eyebrow?: ReactNode; title: string; accent?: string; accentTone?: 'gold' | 'ai'; description?: ReactNode; actions?: ReactNode; visual?: ReactNode;
  palette?: 'gold' | 'ai' | 'mixed'; align?: 'left' | 'center'; className?: string; children?: ReactNode; compact?: boolean; hue?: LivingTone;
}) {
  const center = align === 'center' || !visual;
  const { out } = splitWords(<>{title}{accent ? <>{' '}<span className="v2-accent block pb-1">{accent}</span></> : null}</>);
  return (
    <header data-tone={hue} className={cx('relative isolate overflow-x-clip border-b border-line', className)}>
      <HeroField />
      <HexLattice className={cx('pointer-events-none absolute -z-10', center ? 'left-1/2 top-0 -translate-x-1/2 -translate-y-1/3' : '-right-24 -top-24')} rows={7} cols={center ? 16 : 9} r={34} opacity={0.32} />
      <div className={cx('container-x relative 2xl:max-w-[1240px]', compact ? 'py-[clamp(44px,2.4rem+2.6vw,88px)]' : 'py-[clamp(52px,2.6rem+3.4vw,112px)]',
        visual && !center && 'grid items-center gap-12 lg:grid-cols-[1.02fr_1fr] lg:gap-16')}>
        <div className={cx(center ? 'mx-auto max-w-3xl text-center' : 'max-w-2xl')}>
          {eyebrow && <div className="hue-fade-in" style={{ ['--d0' as string]: '-260ms' }}><HeroEyebrow center={center}>{eyebrow}</HeroEyebrow></div>}
          <h1 className="hue-words s-h1 mt-5 text-fg">{out}</h1>
          {description && <p className={cx('hue-fade-in s-lede mt-5 text-fg-muted', center ? 'mx-auto max-w-2xl' : 'max-w-xl')} style={{ ['--d0' as string]: '80ms' }}>{description}</p>}
          {actions && <div className={cx('hue-fade-in mt-8 flex flex-col gap-3 sm:flex-row sm:flex-wrap', center ? 'items-stretch sm:items-center sm:justify-center' : 'items-stretch sm:items-center')} style={{ ['--d0' as string]: '200ms' }}>{actions}</div>}
          {children && <div className="hue-fade-in mt-10" style={{ ['--d0' as string]: '300ms' }}>{children}</div>}
        </div>
        {visual && !center && <div className="hue-fade-in fx-hero-visual relative min-w-0" style={{ ['--d0' as string]: '120ms' }}><div className="fx-hero-tilt">{visual}</div></div>}
        {visual && center && <div className="hue-fade-in fx-hero-visual relative mx-auto mt-14 max-w-5xl" style={{ ['--d0' as string]: '300ms' }}>{visual}</div>}
      </div>
    </header>
  );
}

/** Pill link: navy primary, white outline secondary. */
export function FxLink({ href, children, variant = 'gold', className, magnetic = true }: { href: string; children: ReactNode; variant?: 'gold' | 'outline' | 'ai'; className?: string; magnetic?: boolean }) {
  const v = {
    gold: 'hue-cta font-semibold',
    outline: 'hue-ghost border text-fg font-semibold',
    ai: 'hue-cta font-semibold',
  }[variant];
  const link = <Link href={href} className={cx('group inline-flex h-12 min-h-[44px] items-center justify-center gap-2 rounded-full px-6 text-[15px] transition', v, className)}>{children}</Link>;
  return magnetic ? <MagneticButton strength={0.25}>{link}</MagneticButton> : link;
}
export const Arrow = () => <ArrowRight aria-hidden className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />;

/** Icon medallion (ivory and champagne). `tone` is kept for call-site compatibility. */
export function GlowTile({ children, size = 'md', className }: { children: ReactNode; tone?: Tone; size?: 'sm' | 'md' | 'lg'; className?: string }) {
  const s = { sm: 'h-9 w-9 rounded-lg [&>svg]:h-4 [&>svg]:w-4', md: 'h-11 w-11 rounded-xl', lg: 'h-14 w-14 rounded-2xl' }[size];
  return <span aria-hidden className={cx('v2-medallion shrink-0', s, className)}>{children}</span>;
}

/** Feature card: white, layered shadow, champagne edge on hover. */
export function FxCard({ icon, title, children, href, cta, className, kicker }: {
  icon?: ReactNode; title: ReactNode; children?: ReactNode; tone?: Tone; href?: string; cta?: string; className?: string; kicker?: ReactNode;
}) {
  return (
    <div className={cx('v2-card v2-lift group h-full rounded-[22px]', className)}>
      <div className="flex h-full flex-col p-6 sm:p-7">
        <div className="flex items-start justify-between gap-3">
          {icon && <GlowTile>{icon}</GlowTile>}
          {kicker && <span className="text-[11.5px] font-semibold uppercase tracking-[0.14em] text-fg-subtle">{kicker}</span>}
        </div>
        <h3 className="v2-serif mt-5 text-[24px] leading-tight text-fg">{title}</h3>
        {children && <div className="mt-2 flex-1 text-[14.5px] leading-relaxed text-fg-muted">{children}</div>}
        {href && (
          <Link href={href} className="mt-5 inline-flex min-h-[44px] items-center gap-1.5 text-[14px] font-semibold text-gold hover:text-gold-deep">
            {cta ?? 'Learn more'} <ArrowRight aria-hidden className="h-4 w-4 transition group-hover:translate-x-0.5" />
          </Link>
        )}
      </div>
    </div>
  );
}

/** Section with optional heading. `raised` = white band, `deep` = navy statement band. */
export function FxSection({ id, eyebrow, title, description, align = 'left', children, className, tone = 'plain', headingId, aside }: {
  id?: string; eyebrow?: ReactNode; title?: ReactNode; description?: ReactNode; align?: 'left' | 'center'; children?: ReactNode; className?: string;
  tone?: 'plain' | 'raised' | 'deep'; headingId?: string; aside?: ReactNode;
}) {
  return (
    <section id={id} aria-labelledby={title ? headingId : undefined} className={cx('s-sec relative isolate scroll-mt-24 overflow-x-clip',
      tone === 'raised' && 'border-y border-line bg-ink-900', tone === 'deep' && 'v2-night v2-night-bg', className)}>
      {tone === 'deep' && <HexLattice className="pointer-events-none absolute -right-40 -top-32 -z-10" rows={8} cols={9} r={40} opacity={0.22} />}
      <div className="container-x 2xl:max-w-[1240px]">
        {title && (
          <Reveal>
            <div className={cx('flex flex-col gap-6', align === 'center' ? 'items-center text-center' : 'lg:flex-row lg:items-end lg:justify-between')}>
              <div className={cx('max-w-3xl', align === 'center' && 'mx-auto')}>
                {eyebrow && <HeroEyebrow center={align === 'center'}>{eyebrow}</HeroEyebrow>}
                <h2 id={headingId} className="s-h2 mt-4 text-fg">{title}</h2>
                {description && <p className="s-lede mt-4 text-fg-muted">{description}</p>}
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

/** Closing call to action: the navy statement panel with a champagne frame. */
export function FxCta({ title, description, primary, secondary, eyebrow }: {
  title: string; description?: ReactNode; primary: { href: string; label: string }; secondary?: { href: string; label: string }; eyebrow?: ReactNode;
}) {
  return (
    <section aria-label="Get started" className="s-sec">
      <div className="container-x 2xl:max-w-[1240px]">
        <Reveal>
          <div className="v2-night v2-night-bg v2-gold-edge relative isolate overflow-hidden rounded-[32px] px-6 py-[clamp(56px,3rem+3vw,96px)] text-center sm:px-12">
            <span aria-hidden className="v2-frame" />
            <HexLattice className="pointer-events-none absolute left-1/2 top-1/2 -z-10 max-w-none -translate-x-1/2 -translate-y-1/2" rows={8} cols={16} r={36} opacity={0.22} />
            <div className="relative mx-auto max-w-2xl">
              {eyebrow && <div className="mb-5 flex justify-center"><HeroEyebrow center>{eyebrow}</HeroEyebrow></div>}
              <h2 className="s-h2 text-fg">{title}</h2>
              {description && <p className="s-lede mx-auto mt-4 max-w-xl text-fg-muted">{description}</p>}
              <div className="mt-9 flex flex-col items-stretch justify-center gap-3 sm:flex-row sm:items-center">
                <Link href={primary.href} className="v2-btn-gold group inline-flex h-12 items-center justify-center gap-2 rounded-full px-7 text-[15px] font-semibold">{primary.label}<Arrow /></Link>
                {secondary && <Link href={secondary.href} className="inline-flex h-12 items-center justify-center rounded-full border border-white/25 px-7 text-[15px] font-semibold text-fg transition hover:border-gold">{secondary.label}</Link>}
              </div>
            </div>
          </div>
        </Reveal>
      </div>
    </section>
  );
}

/** Thin champagne divider (kept for pages that still import it). */
export function GlowDivider({ className }: { className?: string }) {
  return <div aria-hidden className={cx('v2-gold-line mx-auto max-w-5xl opacity-70', className)} />;
}

/** "Real data" chip for sections fed by the public API. Static dot: the pulsing LIVE dot means something is on air. */
export function LiveChip({ children = 'Real data from this instance', className }: { children?: ReactNode; className?: string }) {
  return (
    <span className={cx('inline-flex items-center gap-1.5 rounded-full border border-success/30 bg-success/10 px-2.5 py-0.5 text-[11.5px] font-semibold text-success', className)}>
      <span aria-hidden className="h-1.5 w-1.5 rounded-full bg-success" />
      {children}
    </span>
  );
}

export function IllustrativeTag({ children = 'Illustrative', className }: { children?: ReactNode; className?: string }) {
  return <span className={cx('inline-flex items-center rounded-full border border-line-strong bg-ink-800 px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-[0.08em] text-fg-muted', className)}>{children}</span>;
}

export { LogoMark };
