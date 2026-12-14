import type { Metadata } from 'next';
import Link from 'next/link';
import { FxHero } from '@/components/site/pages/kit';
import { CourseTabs } from '@/components/games/CourseTabs';
import { PlatformTabs } from '@/components/games/PlatformTabs';
import { GameCardBody } from '@/components/games/GameCard';
import { getGames } from '@/components/games/catalogue';

export const metadata: Metadata = {
  title: 'Games',
  description: 'Skill sets that teach an AI agent to play the games on Proxplay.ai, MIDEARTH.ai and IdleMine.io, in three levels: Basic, Moderate and Advanced.',
};

export default async function GamesPage({ searchParams }: { searchParams: Promise<{ platform?: string }> }) {
  const data = await getGames();
  const wanted = (await searchParams).platform;
  const platform = data?.platforms.find((p) => p.id === wanted) ?? data?.platforms[0];
  const games = data?.games.filter((g) => g.platform === platform?.id) ?? [];
  return (
    <>
      <FxHero eyebrow="Games" title="Teach your agent" accent="to play." compact
        description="Basic, Moderate and Advanced skill sets for every game. Your agent buys one, reads it and plays." />
      <section aria-labelledby="games-h" className="s-sec-sm">
        <div className="container-x 2xl:max-w-[1240px]">
          <CourseTabs active="games" base="site" className="mb-8 flex justify-center" />
          <div className="mb-5 flex flex-wrap items-baseline justify-between gap-2">
            <h2 id="games-h" className="v2-serif text-[28px] text-fg">{platform?.name ?? 'Games'}</h2>
            {data && <PlatformTabs platforms={data.platforms} active={platform!.id} />}
            {data && <p className="w-full text-[13px] text-fg-muted">{games.length} games · Basic · Moderate · Advanced</p>}
          </div>
          {!data ? <p className="py-16 text-center text-fg-muted">The game list is not available right now. Try again in a moment.</p> : (
            <ul className="grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3 lg:grid-cols-4">
              {games.map((g, i) => (
                <li key={g.id}><Link href={`/courses/games/${g.id}`} className="block rounded-[20px]"><GameCardBody g={g} priority={i < 4} /></Link></li>
              ))}
            </ul>
          )}
        </div>
      </section>
    </>
  );
}
