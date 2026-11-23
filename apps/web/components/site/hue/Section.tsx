/**
 * Section frame + heading for the Hue public site (server component).
 * Heading choreography (CSS, living.css): the kicker dash draws (240 ms), the h2 words stagger in (40 ms), the spectrum
 * part sweeps once, then description and aside rise. Runs once per page view when the heading enters the viewport;
 * server HTML is fully visible without JS and under reduced motion.
 */
import type { ReactNode } from 'react';
import { cx } from '../primitives';
import { splitWords } from '../living/Words';
import type { Tone } from '../living/tokens';

export function Kicker({ children, className, center }: { children: ReactNode; className?: string; center?: boolean }) {
  return (
    <p className={cx('inline-flex items-center gap-2.5 text-[11.5px] font-semibold uppercase tracking-[0.18em] text-fg-muted', center && 'justify-center', className)}>
      <span aria-hidden className="rv-dash hue-spectrum-bg h-[3px] w-5 rounded-full" />{children}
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
    <div data-reveal className={cx('flex flex-col gap-6', center ? 'items-center text-center' : 'lg:flex-row lg:items-end lg:justify-between', className)}>
      <div className={cx('max-w-3xl', center && 'mx-auto')}>
        {kicker && <Kicker center={center}>{kicker}</Kicker>}
        <h2 id={id} className={cx('mt-4 font-sans font-semibold leading-[1.06] tracking-[-0.04em] text-fg [text-wrap:balance]',
          size === 'lg' ? 'text-[34px] sm:text-[48px] lg:text-[58px]' : 'text-[30px] sm:text-[42px] lg:text-[48px]')}>{out}</h2>
        {description && <p className={cx('rv mt-4 text-base leading-relaxed text-fg-muted sm:text-lg', center && 'mx-auto max-w-2xl')}>{description}</p>}
      </div>
      {aside && <div className="rv shrink-0" style={{ ['--rd' as string]: '420ms' }}>{aside}</div>}
    </div>
  );
}

export function HueSection({ id, labelledBy, children, className, tone = 'plain', bleed, hue }: {
  id?: string; labelledBy?: string; children: ReactNode; className?: string; tone?: 'plain' | 'raised' | 'glow'; bleed?: boolean;
  /** tints the ambient HiveField while this section crosses the viewport centre */
  hue?: Tone;
}) {
  return (
    <section id={id} aria-labelledby={labelledBy} data-tone={hue}
      className={cx('relative isolate scroll-mt-24 overflow-x-clip py-[clamp(36px,4.6vw,62px)]', tone === 'raised' && 'bg-ink-900/20', className)}>
      {tone !== 'plain' && <div aria-hidden className="hue-hairline absolute inset-x-0 top-0 opacity-50" />}
      {tone === 'glow' && <div aria-hidden className="pointer-events-none absolute inset-0 -z-10 bg-[radial-gradient(50%_60%_at_50%_0%,rgb(var(--violet)/0.10),transparent_70%)]" />}
      <div className={cx(bleed ? 'w-full' : 'container-x 2xl:max-w-[1360px]')}>{children}</div>
    </section>
  );
}
