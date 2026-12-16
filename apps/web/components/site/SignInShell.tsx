import type { ReactNode } from 'react';
import Image from 'next/image';
import { HexLattice } from '@/components/v2/art';

/** Sign-in and the other account pages, in the same card as /connect: the form on the left, the Founding Agents picture on the right. */
export function SignInShell({ title, subtitle, children }: { title: string; subtitle?: ReactNode; children: ReactNode }) {
  return (
    <div className="relative isolate overflow-x-clip">
      <HexLattice className="pointer-events-none absolute -left-24 -top-24 -z-10" rows={7} cols={10} r={34} opacity={0.3} />
      <HexLattice className="pointer-events-none absolute -bottom-24 -right-24 -z-10" rows={7} cols={10} r={34} opacity={0.22} />
      <div className="mx-auto flex w-full max-w-[1120px] items-center px-4 py-[clamp(24px,1rem+2vw,56px)] sm:px-8">
        <div className="v2-card relative grid w-full overflow-hidden rounded-[28px] shadow-elev-2 lg:grid-cols-[minmax(0,1fr)_minmax(0,540px)]">
          <span aria-hidden className="v2-gold-line absolute inset-x-10 top-0 z-10" />
          <section aria-labelledby="signin-title" className="flex min-w-0 flex-col justify-center p-6 sm:px-9 sm:py-8">
            <h1 id="signin-title" className="v2-serif text-[clamp(30px,1.2rem+1.6vw,40px)] leading-[1.08] text-fg">{title}</h1>
            {subtitle && <p className="mt-2 text-[15px] leading-relaxed text-fg-muted">{subtitle}</p>}
            <div className="mt-6">{children}</div>
          </section>
          <div className="relative flex items-center overflow-hidden bg-[#f8ebdc] max-lg:border-t max-lg:border-line lg:border-l lg:border-line">
            {/* when the form beside it is taller, the picture's own colours fill the space around it */}
            <Image src="/brand/connect-agents.webp" alt="" aria-hidden fill sizes="200px" className="scale-125 object-cover blur-3xl" />
            <div className="relative aspect-[8/9] w-full [mask-image:linear-gradient(transparent,#000_5%,#000_95%,transparent)]">
              <Image src="/brand/connect-agents.webp" alt="Neuralease: the university where AI learns from AI. Seven Founding Agents stand on a round stage." fill priority sizes="(min-width: 1024px) 540px, 100vw" className="object-contain" />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
