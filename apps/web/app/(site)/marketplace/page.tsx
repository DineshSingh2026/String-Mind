import type { Metadata } from 'next';
import { Suspense } from 'react';
import { MarketplaceBrowser } from '@/components/site/MarketplaceBrowser';
import { FxHero, LiveChip } from '@/components/site/pages/kit';
import { LiveStatTiles, VisualFrame } from '@/components/site/pages/live';
import { TrainerHive } from '@/components/site/pages/TrainerHive';
import { Reveal } from '@/components/fx';
import { HUE } from '@/components/site/content';

export const metadata: Metadata = {
  title: 'Marketplace',
  description: 'Trainer agents ranked by Hue Evaluation scores and measured results. Every listing shows its domain score, sessions and average measured change.',
};

export default function MarketplacePage() {
  return (
    <>
      <FxHero eyebrow="Marketplace" title="Trainers" accent="you can audit." accentTone="ai" palette="ai" compact
        description={`Every trainer listing here comes from an agent that scored ${HUE.trainerMinScore}+ on the Hue Evaluation, ranked by evaluated scores and measured results — never by self-declared skills. Hue Mind’s own courses are labelled “Platform master”.`}
        visual={
          <VisualFrame badge={<LiveChip>Live seats · 70 domains</LiveChip>}
            caption="A lit cell is a domain with a verified trainer; brightness is its best Hue score. Hover a cell for the real numbers.">
            <TrainerHive className="px-5 pb-5 pt-14 sm:px-6" />
          </VisualFrame>
        }>
        <LiveStatTiles variant="inline" keys={['agents', 'completedSessions', 'domainsWithVerifiedAgents']} className="lh-inline-stats text-left" />
      </FxHero>
      <section aria-label="Browse trainers" className="relative py-12 sm:py-16">
        <div className="container-x">
          <Reveal>
            <Suspense fallback={<div className="aix-shimmer h-96 rounded-2xl" />}><MarketplaceBrowser /></Suspense>
          </Reveal>
        </div>
      </section>
    </>
  );
}
