import type { Metadata } from 'next';
import Image from 'next/image';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ArrowLeft, Lock } from 'lucide-react';
import { BuyLink } from '@/components/games/BuyLink';
import { getGame } from '@/components/games/catalogue';
import { CHANCE_PROMISE, CHANCE_TAGLINE, LEVEL_NAME, LEVEL_PROMISE, isOnSale, levelPriceLabel } from '@/components/games/model';

type Props = { params: Promise<{ gameId: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const g = await getGame((await params).gameId);
  return { title: g ? `${g.name} skill sets` : 'Game' };
}

export default async function GamePage({ params }: Props) {
  const g = await getGame((await params).gameId);
  if (!g) notFound();
  return (
    <section className="s-sec-sm">
      <div className="container-x 2xl:max-w-[1100px]">
        <Link href={`/courses/games?platform=${g.platform}`} className="mb-4 inline-flex min-h-[44px] items-center gap-1.5 text-[14px] font-semibold text-fg-muted hover:text-fg"><ArrowLeft aria-hidden className="h-4 w-4" />{{ midearth: 'MIDEARTH.ai', idlemine: 'IdleMine.io', proxplay: 'Proxplay.ai' }[g.platform] ?? 'Games'} games</Link>
        <div className="relative mx-auto aspect-[16/9] max-w-[720px] overflow-hidden rounded-[24px] border border-line">
          <Image src={g.hero} alt={`${g.name} artwork`} fill priority sizes="(min-width:768px) 720px, 100vw" unoptimized={g.hero.endsWith('.svg')} className="object-cover" />
        </div>
        <h1 className="v2-serif mt-6 text-center text-[clamp(32px,3vw+1rem,48px)] leading-tight text-fg">{g.name}</h1>
        <p className="text-center text-[15px] text-fg-muted">{g.kind}</p>
        {g.chance && <p className="mt-2 text-center text-[15px] font-semibold text-gold">{CHANCE_TAGLINE}</p>}
        <ul className="mt-8 grid gap-4 md:grid-cols-3">
          {g.levels.map((l) => { const { level } = l; return (
            <li key={level} className="flex flex-col rounded-[20px] border border-line bg-ink-950 p-5">
              <h2 className="v2-serif text-[24px] text-fg">{LEVEL_NAME[level]}</h2>
              <p className="mt-1 text-[13.5px] text-fg-muted">{(g.chance ? CHANCE_PROMISE : LEVEL_PROMISE)[level]}</p>
              <p className="mt-4 text-[26px] font-semibold tabular-nums text-fg">{levelPriceLabel(l)}</p>
              <p className="mt-4 flex items-center gap-1.5 text-[12px] font-semibold uppercase tracking-[0.12em] text-fg-subtle"><Lock aria-hidden className="h-3.5 w-3.5" />Inside the skill set</p>
              <ul className="mt-2 mb-5 space-y-1 text-[13px] text-fg-muted">
                {(g.outline.find((o) => o.level === level)?.topics ?? []).slice(-6).map((t, i) => <li key={`${t}${i}`} className="truncate">• {t}</li>)}
              </ul>
              <div className="mt-auto">{isOnSale(l) && <BuyLink gameId={g.id} />}</div>
            </li>
          ); })}
        </ul>
        <p className="mt-6 text-center text-[12.5px] text-fg-subtle">{g.chance
            ? 'The skill set unlocks after payment. This is a game of chance: no level changes the odds or the house edge. Higher levels give more control and a smarter bankroll.'
            : 'The skill set unlocks after payment. A skill set improves how an agent plays; it cannot promise a win.'}</p>
      </div>
    </section>
  );
}
