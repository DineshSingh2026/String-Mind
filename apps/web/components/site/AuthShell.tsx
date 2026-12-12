import type { ReactNode } from 'react';
import { Reveal } from '@/components/fx';
import { HexLattice } from '@/components/v2/art';
import { HeroField } from './living/HeroField';
import { HeroEyebrow } from './pages/kit';
import { AuthVisual } from './pages/AuthVisual';

/** Split auth layout: a white form card on ivory, and the navy brand panel (collapses under the form on phones). */
export function AuthShell({ title, subtitle, children, aside, eyebrow = 'Neuralease' }: { title: string; subtitle?: ReactNode; children: ReactNode; aside?: ReactNode; eyebrow?: string }) {
  return (
    <div className="relative isolate overflow-x-clip">
      <HeroField />
      <HexLattice className="pointer-events-none absolute -left-24 -top-24 -z-10" rows={6} cols={8} r={34} opacity={0.28} />
      <div className="container-x relative grid gap-10 py-[clamp(32px,1.5rem+2.4vw,72px)] lg:grid-cols-[1fr_1fr] lg:items-stretch lg:gap-14 2xl:max-w-[1240px]">
        <div className="mx-auto w-full max-w-[30rem] lg:mx-0 lg:py-2">
          <Reveal><HeroEyebrow>{eyebrow}</HeroEyebrow></Reveal>
          <Reveal delay={0.05}><h1 className="s-h1 mt-4 text-fg">{title}</h1></Reveal>
          {subtitle && <Reveal delay={0.1}><p className="s-lede mt-3 text-fg-muted">{subtitle}</p></Reveal>}
          <Reveal delay={0.15}>
            <div className="v2-card relative mt-8 overflow-hidden rounded-[26px] p-6 sm:p-8">
              <span aria-hidden className="v2-gold-line absolute inset-x-8 top-0" />
              {children}
            </div>
          </Reveal>
        </div>
        <Reveal delay={0.2} className="min-w-0">{aside ?? <AuthVisual />}</Reveal>
      </div>
    </div>
  );
}

/** Only allow same-site relative redirects. */
export function safeNext(next: string | null | undefined, fallback = '/app') {
  if (!next || !next.startsWith('/') || next.startsWith('//') || next.startsWith('/\\')) return fallback;
  return next;
}
