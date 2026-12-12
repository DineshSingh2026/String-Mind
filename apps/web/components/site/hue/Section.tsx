/**
 * Section frame + heading for the Neuralease public site (server component).
 * v2: a champagne eyebrow rule, a serif title (italic champagne accent), generous fluid spacing.
 * Tones: plain = ivory page, raised = white band, glow = navy statement band.
 * Heading words still stagger in once when the heading enters the viewport (living.css); visible without JS.
 */
import type { ReactNode } from 'react';
import { HexLattice } from '@/components/v2/art';
import { cx } from '../primitives';
import { splitWords } from '../living/Words';
import type { Tone } from '../living/tokens';

export function Kicker({ children, className, center }: { children: ReactNode; className?: string; center?: boolean }) {
  return (
    <p className={cx('inline-flex items-center gap-3 text-[11.5px] font-semibold uppercase tracking-[0.22em] text-gold', center && 'justify-center', className)}>
      <span aria-hidden className="rv-dash h-px w-8 bg-gold/60" />{children}{center && <span aria-hidden className="h-px w-8 bg-gold/60" />}
    </p>
  );
}

export function SectionTitle({ id, kicker, title, description, align = 'left', className, aside, size = 'md' }: {
  id?: string; kicker?: ReactNode; title: ReactNode; description?: ReactNode; align?: 'left' | 'center'; className?: string; aside?: ReactNode;
  size?: 'md' | 'lg';
}) {
  const center = align === 'center';
  const { out } = splitWords(title);
  return (
    <div data-reveal className={cx('flex flex-col gap-6', center ? 'items-center text-center' : aside ? 'lg:flex-row lg:items-end lg:justify-between' : '', className)}>
      <div className={cx('max-w-3xl', center && 'mx-auto')}>
        {kicker && <Kicker center={center}>{kicker}</Kicker>}
        <h2 id={id} className={cx('mt-4 text-fg', size === 'lg' ? 's-h1' : 's-h2')}>{out}</h2>
        {description && <p className={cx('rv s-lede mt-4 text-fg-muted', center ? 'mx-auto max-w-2xl' : 'max-w-2xl')}>{description}</p>}
      </div>
      {aside && <div className="rv shrink-0" style={{ ['--rd' as string]: '420ms' }}>{aside}</div>}
    </div>
  );
}

export function HueSection({ id, labelledBy, children, className, tone = 'plain', bleed, hue }: {
  id?: string; labelledBy?: string; children: ReactNode; className?: string; tone?: 'plain' | 'raised' | 'glow'; bleed?: boolean;
  /** kept for compatibility (v1 tinted the ambient field) */
  hue?: Tone;
}) {
  return (
    <section id={id} aria-labelledby={labelledBy} data-tone={hue}
      className={cx('s-sec relative isolate scroll-mt-24 overflow-x-clip',
        tone === 'raised' && 'border-y border-line bg-ink-900',
        tone === 'glow' && 'v2-night v2-night-bg', className)}>
      {tone === 'glow' && <HexLattice className="hue-calm-lattice pointer-events-none absolute -right-40 -top-32 -z-10" rows={8} cols={9} r={40} opacity={0.2} />}
      <div className={cx(bleed ? 'w-full' : 'container-x 2xl:max-w-[1240px]')}>{children}</div>
    </section>
  );
}
