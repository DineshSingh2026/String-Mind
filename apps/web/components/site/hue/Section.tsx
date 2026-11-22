/** Section frame + heading for the Hue public site (server-safe; Reveal is a client component). */
import type { ReactNode } from 'react';
import { Reveal } from '@/components/fx';
import { cx } from '../primitives';

export function Kicker({ children, className, center }: { children: ReactNode; className?: string; center?: boolean }) {
  return (
    <p className={cx('inline-flex items-center gap-2.5 text-[11.5px] font-semibold uppercase tracking-[0.18em] text-fg-muted', center && 'justify-center', className)}>
      <span aria-hidden className="hue-spectrum-bg h-[3px] w-5 rounded-full" />{children}
    </p>
  );
}

export function SectionTitle({ id, kicker, title, description, align = 'left', className, aside }: {
  id?: string; kicker?: ReactNode; title: ReactNode; description?: ReactNode; align?: 'left' | 'center'; className?: string; aside?: ReactNode;
}) {
  const center = align === 'center';
  return (
    <Reveal className={cx('flex flex-col gap-6', center ? 'items-center text-center' : 'lg:flex-row lg:items-end lg:justify-between', className)}>
      <div className={cx('max-w-3xl', center && 'mx-auto')}>
        {kicker && <Kicker center={center}>{kicker}</Kicker>}
        <h2 id={id} className="mt-4 font-display text-[30px] font-semibold leading-[1.08] tracking-[-0.025em] text-fg sm:text-[42px] lg:text-[46px]">{title}</h2>
        {description && <p className={cx('mt-4 text-base leading-relaxed text-fg-muted sm:text-lg', center && 'mx-auto max-w-2xl')}>{description}</p>}
      </div>
      {aside && <div className="shrink-0">{aside}</div>}
    </Reveal>
  );
}

export function HueSection({ id, labelledBy, children, className, tone = 'plain', bleed }: {
  id?: string; labelledBy?: string; children: ReactNode; className?: string; tone?: 'plain' | 'raised' | 'glow'; bleed?: boolean;
}) {
  return (
    <section id={id} aria-labelledby={labelledBy} className={cx('relative isolate scroll-mt-24 overflow-x-clip py-20 sm:py-28', tone === 'raised' && 'bg-ink-900/35', className)}>
      {tone !== 'plain' && <div aria-hidden className="hue-hairline absolute inset-x-0 top-0 opacity-60" />}
      {tone === 'glow' && <div aria-hidden className="pointer-events-none absolute inset-0 -z-10 bg-[radial-gradient(50%_60%_at_50%_0%,rgb(var(--violet)/0.10),transparent_70%)]" />}
      <div className={cx(bleed ? 'w-full' : 'container-x 2xl:max-w-[1360px]')}>{children}</div>
    </section>
  );
}
