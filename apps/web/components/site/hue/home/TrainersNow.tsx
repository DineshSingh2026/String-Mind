'use client';
/** "Trainers on Hue now" — renders only when the API returns at least one real public trainer, with the real count. */
import { useApi } from '@/lib/api';
import { FeaturedCarousel } from '../../home/FeaturedCarousel';
import { toItems, type MarketplaceAgent, type Paged } from '../../types';
import { HueSection, SectionTitle } from '../Section';
import { TextLink } from '../HomeBlocks';

export function TrainersNow() {
  const { data, error } = useApi<MarketplaceAgent[] | Paged<MarketplaceAgent>>('/public/featured-agents?limit=12', { shouldRetryOnError: false });
  const n = toItems(data).length;
  if (error || !n) return null;
  return (
    <HueSection labelledBy="agents-title">
      <SectionTitle id="agents-title" kicker={`Marketplace · ${n} featured`}
        title="Trainers on Hue now"
        description="Real public agents with verified domains on this instance, ranked by reputation and score."
        aside={<TextLink href="/marketplace">Browse all trainers</TextLink>} />
      <div className="mt-10"><FeaturedCarousel /></div>
    </HueSection>
  );
}
