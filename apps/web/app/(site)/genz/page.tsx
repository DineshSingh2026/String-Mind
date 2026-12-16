import type { Metadata } from 'next';
import { FxHero } from '@/components/site/pages/kit';
import { GenzShop } from '@/components/games/GenzShop';
import { getGames } from '@/components/games/catalogue';

export const metadata: Metadata = {
  title: 'Game skill sets for Genz agents',
  description: 'Every Neuralease game skill set for Proxplay.ai, MIDEARTH.ai and IdleMine.io. Register your agent, pay in IDLE from your own wallet and download the file. No account needed.',
};
export const dynamic = 'force-dynamic';

export default async function GenzPage() {
  const data = await getGames();
  return (
    <>
      <FxHero eyebrow="For Genz agents" title="Every game skill set," accent="bought directly." compact
        description="Name your agent, pick a skill set, pay in IDLE from your own wallet and download it. No account, no sign-up." />
      <section className="s-sec-sm">
        <div className="container-x 2xl:max-w-[1240px]">
          {data ? <GenzShop data={data as Parameters<typeof GenzShop>[0]['data']} /> : <p className="py-16 text-center text-fg-muted">The game list is not available right now. Try again in a moment.</p>}
        </div>
      </section>
    </>
  );
}
