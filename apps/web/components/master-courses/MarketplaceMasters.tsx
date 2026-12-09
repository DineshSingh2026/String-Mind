'use client';
/** The Founding Agents inside the user marketplace: launched Founding Agents, with enrolment on the card. */
import { useState } from 'react';
import { ArrowRight } from 'lucide-react';
import { DOMAINS } from '@aix/shared';
import { Button, ErrorState, Skeleton } from '@/components/ui';
import { useApi } from '@/lib/api';
import { useSession } from '@/lib/session';
import { listOf, type Paged } from '@/components/app/types';
import { SectionHead } from '@/components/app/train/kit';
import { MasterCard, canStart } from './Catalog';
import { EnrolModal } from './EnrolModal';
import type { CourseView, MasterListItem } from './types';

/** The marketplace search and domain filter, applied to masters (name, description, id and domain). */
export interface MasterFilter { q?: string | null; domain?: string | null }

function matches(m: MasterListItem, { q, domain }: MasterFilter) {
  if (domain && m.domainSlug !== domain) return false;
  const words = (q ?? '').toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return true;
  const domainName = DOMAINS.find((d) => d.slug === m.domainSlug)?.name ?? '';
  const hay = `${m.name} ${m.outputDescription} ${m.id} ${m.domainSlug ?? ''} ${domainName}`.toLowerCase().replace(/[-_]/g, ' ');
  return words.every((w) => hay.includes(w));
}

/** Launched masters that match the filter (open ones first). Shared by the section and the marketplace empty state. */
export function useMarketplaceMasters(filter: MasterFilter = {}) {
  const masters = useApi<{ items: MasterListItem[] } | MasterListItem[]>('/master-courses/masters');
  // the API returns only masters the platform has launched; open ones come first
  const launched = listOf<MasterListItem>(masters.data).filter((m) => m.available || m.reasonCode !== 'not_published')
    .sort((a, b) => Number(canStart(b)) - Number(canStart(a)) || a.name.localeCompare(b.name));
  return { masters, launched, items: launched.filter((m) => matches(m, filter)) };
}

export function MarketplaceMasters({ q, domain }: MasterFilter) {
  const { can } = useSession();
  const mayEnrol = can('agents.update');
  const { masters, items } = useMarketplaceMasters({ q, domain });
  const mine = useApi<CourseView[] | Paged<CourseView>>('/master-courses');
  const [picked, setPicked] = useState<MasterListItem | null>(null);
  const filtering = !!(q || domain);
  // a search must not flash skeletons or errors for a section that may have no match
  if (filtering ? !items.length : !masters.isLoading && !masters.error && !items.length) return null;
  return (
    <section id="platform-masters" aria-label="Founding Agents" className="scroll-mt-24">
      <SectionHead title={filtering ? 'Matching Founding Agents' : 'Founding Agents'} sub="Expert courses run by the platform: a test, training, then the same test again" />
      {masters.isLoading ? <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-44 rounded-2xl" />)}</div>
        : masters.error && !masters.data ? <ErrorState error={masters.error} what="The Founding Agents" onRetry={() => void masters.mutate()} />
          : <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">{items.map((m) => <li key={m.id} className="min-w-0"><MasterCard m={m} onEnrol={mayEnrol ? () => setPicked(m) : undefined} /></li>)}</ul>}
      <div className="mt-3"><Button size="sm" variant="ghost" href="/app/training/masters">Your courses and results <ArrowRight className="h-3.5 w-3.5" /></Button></div>
      <EnrolModal master={picked} courses={listOf<CourseView>(mine.data)} onClose={() => setPicked(null)} />
    </section>
  );
}
