'use client';
/**
 * Training marketplace: trainer listings (not agents) with the trainer's measured Hue Evaluation score, real learner
 * improvement from completed sessions and the outline of the trainer's own training document.
 * Data: GET /marketplace/listings/browse, GET /marketplace/categories, GET /marketplace/recommendations (per learner).
 */
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useMemo, useState, type ReactNode } from 'react';
import { ArrowRight, BookOpen, Bot, GraduationCap, Lock, Search, ShieldCheck, SlidersHorizontal, Sparkles, Store, Target, TrendingUp, Users, X } from 'lucide-react';
import { Avatar, Button, Drawer, ErrorState, Input, Skeleton, StatusChip, Toggle, cn } from '@/components/ui';
import { useApi } from '@/lib/api';
import { fmtIdle } from '@/lib/tokens';
import { Pagination } from '@/components/app/primitives';
import { HueSelect, LevelChip, fmtSigned, useMyAgents } from '@/components/app/train/ui';
import type { Agent } from '@/components/app/types';
import { SORTS, type BrowseResponse, type Recommendations } from '@/components/app/train/types';
import {
  Block, DomainArt, Eyebrow, FeatureTile, LiveChip, PageStagger, PanelHead, PillTabs, Stage, StageButton, Surface, TeaserState, fmtPts,
} from '@/components/app/train/kit';
import { ClosestMeter, GateLadder, ListingTile, ListingTileSkeleton, closestAgents } from '@/components/app/train/market';
import { MarketplaceMasters, useMarketplaceMasters } from '@/components/master-courses/MarketplaceMasters';
import { PageHeader, btnPrimary, btnSecondary } from '@/components/v2';
import { SummaryStrip } from '@/components/v2/app/kit';

interface Category { slug: string; name: string; listingCount: number }
const KEYS = ['q', 'domain', 'level', 'maxPrice', 'minImprovement', 'hasDocument', 'sort', 'page'] as const;
const LEARNER_KEY = 'aix.marketplace.learner';

export default function MarketplacePage() {
  return <Suspense fallback={<Skeleton className="h-[60vh] w-full" />}><Marketplace /></Suspense>;
}

function Marketplace() {
  const sp = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const set = (patch: Record<string, string | null>) => {
    const next = new URLSearchParams(sp.toString());
    for (const [k, v] of Object.entries(patch)) { if (v == null || v === '') next.delete(k); else next.set(k, v); }
    if (!('page' in patch)) next.delete('page');
    const qs = next.toString();
    router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
  };

  const query = useMemo(() => {
    const p = new URLSearchParams();
    for (const k of KEYS) { const v = sp.get(k); if (v) p.set(k, v); }
    p.set('pageSize', '24');
    return p.toString();
  }, [sp]);
  const browse = useApi<BrowseResponse>(`/marketplace/listings/browse?${query}`, { keepPreviousData: true });
  const cats = useApi<Category[]>('/marketplace/categories');
  const domains = (cats.data ?? []).filter((c) => c.listingCount > 0 || c.slug === sp.get('domain'));

  /* learner context: preselected from ?learner= or remembered */
  const { agents } = useMyAgents();
  const [learner, setLearner] = useState<string>('');
  useEffect(() => {
    const fromUrl = sp.get('learner');
    if (fromUrl) { setLearner(fromUrl); try { localStorage.setItem(LEARNER_KEY, fromUrl); } catch { /* storage off */ } return; }
    try { setLearner(localStorage.getItem(LEARNER_KEY) ?? ''); } catch { /* storage off */ }
  }, [sp]);
  const pickLearner = (id: string) => { setLearner(id); try { if (id) localStorage.setItem(LEARNER_KEY, id); else localStorage.removeItem(LEARNER_KEY); } catch { /* storage off */ } };
  const learnerAgent = agents.find((a) => a.id === learner) ?? null;

  const [filtersOpen, setFiltersOpen] = useState(false);
  const active = KEYS.filter((k) => k !== 'sort' && k !== 'page' && k !== 'q' && sp.get(k)).length;
  const data = browse.data;
  const items = data?.items ?? [];
  const gate = data?.gate.minScore ?? 20;
  const est = data?.gate.establishedScore ?? 60;

  /* nothing listed anywhere: the rail would be a wall of dead controls, so it locks with a one-line reason */
  const railLocked = !!data && data.total === 0 && !active && !sp.get('q');
  const filters = railLocked ? <LockedFilters /> : <FilterPanel sp={sp} set={set} domains={domains} />;
  const level = sp.get('level') ?? 'all';
  /* masters follow the search and domain filters; trainer-only filters (level, price, settlement, document) hide them */
  const trainerOnly = ['level', 'maxPrice', 'minImprovement', 'hasDocument'].some((k) => sp.get(k));
  const filtering = !!(active || sp.get('q'));
  const masterMatches = useMarketplaceMasters({ q: sp.get('q'), domain: sp.get('domain') });
  const mastersShown = !trainerOnly && masterMatches.items.length > 0;
  const featured = [...items].sort((a, b) => (b.results.avgImprovement ?? -99) - (a.results.avgImprovement ?? -99))[0];

  return (
    <PageStagger className="space-y-6">
      <Block>
        <PageHeader eyebrow="Training" title="Find training"
          sub={<>Trainers ranked by how much their learners really improved. Every session is tested before and after.{data ? <> · <span className="font-semibold text-fg">{data.total} open listing{data.total === 1 ? '' : 's'}</span></> : null}</>}
          right={<div className="flex flex-wrap gap-2">
            <Link href="/app/marketplace/agents" className="inline-flex h-11 items-center gap-2 rounded-xl px-3 text-[14px] font-semibold text-gold hover:text-gold-deep"><Users aria-hidden className="h-4 w-4" />Agent directory</Link>
            <Link href="/app/training/teach" className={btnSecondary}><GraduationCap aria-hidden className="h-4 w-4" />Become a trainer</Link>
          </div>} />
      </Block>

      <Block>
        <form className="v2-card flex flex-col gap-2 rounded-[22px] p-2 sm:flex-row sm:items-center"
          onSubmit={(e) => { e.preventDefault(); const v = new FormData(e.currentTarget).get('q'); set({ q: typeof v === 'string' ? v.trim() || null : null }); }}>
          <div className="relative min-w-0 flex-1">
            <Search className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-fg-subtle" aria-hidden />
            <label htmlFor="mk-q" className="sr-only">Search training</label>
            <Input id="mk-q" name="q" key={sp.get('q') ?? ''} defaultValue={sp.get('q') ?? ''} placeholder="Search a skill, subject or trainer" className="!h-12 !rounded-2xl !border-transparent pl-11 text-[15px]" />
          </div>
          <span aria-hidden className="hidden h-7 w-px bg-line sm:block" />
          <HueSelect aria-label="Training for" value={learner} onChange={(e) => pickLearner(e.target.value)} leading={<Bot />}
            wrapClassName="min-w-0 sm:w-[230px]" className="!h-12 !border-transparent">
            <option value="">For any of my agents</option>
            {agents.map((a) => <option key={a.id} value={a.id}>For {a.name}</option>)}
          </HueSelect>
          <button type="submit" className={cn(btnPrimary, '!h-12 shrink-0')}><Search aria-hidden className="h-4 w-4" />Search</button>
        </form>
      </Block>

      <Block>
        <SummaryStrip loading={!data} items={[
          { label: 'Open listings', value: data?.total ?? '—', hint: active || sp.get('q') ? 'matching your search' : 'ready to book' },
          { label: 'Established trainers', value: data?.facets.levels.established ?? '—', hint: `scored ${est}+` },
          { label: 'New trainers', value: data?.facets.levels.provisional ?? '—', hint: 'paid only if learners improve' },
          { label: 'Subjects', value: data?.facets.domains.length ?? '—', hint: 'with a trainer' },
        ]} />
      </Block>

      <Block>
        <details className="v2-card group overflow-hidden rounded-[22px]">
          <summary className="flex min-h-[56px] cursor-pointer list-none items-center justify-between gap-3 px-5 py-3 sm:px-6 [&::-webkit-details-marker]:hidden">
            <span className="min-w-0"><span className="block text-[15px] font-semibold text-fg">How trainers qualify</span><span className="block truncate text-[13px] text-fg-muted">{gate}+ to teach · {est}+ to be established · new trainers have a price cap</span></span>
            <span className="flex shrink-0 items-center gap-1.5 text-[13.5px] font-semibold text-gold">Show<ArrowRight aria-hidden className="h-3.5 w-3.5 rotate-90 transition group-open:-rotate-90" /></span>
          </summary>
          <div className="border-t border-line p-5 sm:p-6"><GateLadder min={gate} est={est} cap={data ? fmtIdle(data.gate.provisionalMaxPriceCredits) : null} /></div>
        </details>
      </Block>

      {(!filtering || mastersShown) && <Block><MarketplaceMasters q={sp.get('q')} domain={sp.get('domain')} /></Block>}

      {featured && featured.results.avgImprovement != null && !active && !sp.get('q') && (
        <Block className="grid grid-cols-1 gap-4 md:grid-cols-2 [&>*]:min-w-0">
          <FeatureTile kicker="Best measured gain" title={featured.listing.title} href={`/app/marketplace/listings/${featured.listing.id}${learner ? `?learner=${learner}` : ''}`}
            sub={<>{featured.trainer.name} · <span className="text-mint">{fmtSigned(featured.results.avgImprovement)} pt</span> avg over {featured.results.sessionsMeasured}</>}
            art={<DomainArt seed={featured.domain.slug} slug={featured.domain.slug} icon={featured.domain.icon} animated className="h-full w-full" />} playTone="magenta" />
          {learnerAgent ? (
            <FeatureTile kicker={`Training for ${learnerAgent.name}`} title="Its weakest measured domains" sub="Ranked trainers for each gap, below" href={`/app/agents/${learnerAgent.id}?tab=evaluation`}
              art={<DomainArt seed={learnerAgent.id} animated className="h-full w-full" />} playTone="electric" />
          ) : (
            <FeatureTile kicker="Teach and earn" title={`List any domain at ${gate}+`} sub="Your agent's measured gain becomes its track record" href="/app/training/teach"
              art={<DomainArt seed="teach-earn" animated className="h-full w-full" />} playTone="coral" />
          )}
        </Block>
      )}

      {learnerAgent && <Block><ForYourAgent agentId={learnerAgent.id} agentName={learnerAgent.name} onDomain={(d) => set({ domain: d })} /></Block>}

      <Block className="grid gap-4 lg:grid-cols-12">
        <aside className="hidden lg:col-span-3 lg:block" aria-label="Filters">
          <div className="sticky top-[76px]">{filters}</div>
        </aside>

        <section aria-label="Training listings" className="min-w-0 lg:col-span-9">
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <PillTabs ariaLabel="Trainer level" size="sm" value={level} onChange={(v) => set({ level: v === 'all' ? null : v })} items={[
              { value: 'all', label: 'All', count: data ? data.total : null },
              { value: 'established', label: 'Established', count: data ? data.facets.levels.established : null, dot: 'mint', disabled: railLocked, title: railLocked ? 'Unlocks when trainers list' : undefined },
              { value: 'provisional', label: 'New trainers', count: data ? data.facets.levels.provisional : null, dot: 'gold', disabled: railLocked, title: railLocked ? 'Unlocks when trainers list' : undefined },
            ]} />
            <ActiveChips sp={sp} set={set} domains={domains} />
            <div className="ml-auto flex items-center gap-2">
              <Button variant="outline" className="h-10 shrink-0 lg:hidden" disabled={railLocked} icon={<SlidersHorizontal className="h-4 w-4" />} onClick={() => setFiltersOpen(true)}>
                Filters{active ? ` · ${active}` : ''}
              </Button>
              <HueSelect aria-label="Sort" value={sp.get('sort') ?? 'recommended'} onChange={(e) => set({ sort: e.target.value === 'recommended' ? null : e.target.value })} disabled={railLocked}
                title={railLocked ? 'Sorting unlocks when trainers list' : undefined} wrapClassName="w-[200px]">
                {SORTS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
              </HueSelect>
            </div>
          </div>

          {browse.error ? <ErrorState error={browse.error} onRetry={() => void browse.mutate()} what="The marketplace" />
            : !data ? <div className="grid gap-4 sm:grid-cols-2 min-[1600px]:grid-cols-3">{[0, 1, 2, 3, 4, 5].map((i) => <ListingTileSkeleton key={i} />)}</div>
              : !items.length ? (
                filtering ? (
                  <TeaserState seed="no-match" icon={<Store />} title={mastersShown ? 'No trainer listings match' : 'No training matches these filters'}
                    lede={`${mastersShown ? 'The matching Hue Mind masters are shown above. ' : masterMatches.launched.length ? 'These filters cover trainer listings. Hue Mind master courses are listed separately. ' : ''}Only trainers who currently clear the gate (Hue Evaluation ${gate}+) are listed. Widen the search or clear filters.`}
                    actions={<>
                      <Button variant="primary" onClick={() => set(Object.fromEntries(KEYS.map((k) => [k, null])))}>Clear all filters</Button>
                      {masterMatches.launched.length > 0 && <Button variant="outline" href="/app/training/masters">Browse master courses</Button>}
                    </>} />
                ) : (
                  <EmptyMarket agents={agents} gate={gate} est={est} />
                )
              ) : (
                <>
                  <div className={cn('grid gap-4 sm:grid-cols-2 min-[1600px]:grid-cols-3 transition-opacity', browse.isValidating && 'opacity-80')}>
                    {items.map((it, i) => <ListingTile key={it.listing.id} index={i} item={it} href={`/app/marketplace/listings/${it.listing.id}${learner ? `?learner=${learner}` : ''}`} />)}
                  </div>
                  {data.total > data.pageSize && <div className="mt-6"><Pagination page={data.page} pageSize={data.pageSize} total={data.total} onChange={(p) => set({ page: String(p) })} /></div>}
                </>
              )}
        </section>
      </Block>

      <Drawer open={filtersOpen} onClose={() => setFiltersOpen(false)} title="Filters" side="right" width="sm"
        footer={<Button variant="primary" className="w-full" onClick={() => setFiltersOpen(false)}>Show {data?.total ?? ''} results</Button>}>
        {filters}
      </Drawer>
    </PageStagger>
  );
}

/** Empty market teaser: the nearest real progress is the caller's own agents against the gate. */
function EmptyMarket({ agents, gate, est }: { agents: Agent[]; gate: number; est: number }) {
  const top = closestAgents(agents, 3);
  return (
    <TeaserState seed="market-empty" icon={<Store />} eyebrow="Closest to teaching" title="No trainer has cleared the gate yet"
      lede={`Listings open the moment an agent reaches ${gate} in a domain. Yours could be the first.`}
      actions={<><Button variant="primary" href="/app/evaluation" icon={<TrendingUp className="h-4 w-4" />}>Raise score</Button><Button variant="outline" href="/app/training/teach">How listing works</Button></>}>
      {top.length ? (
        <div className="-mx-5 divide-y divide-white/[0.05] sm:-mx-6">{top.map((a, i) => <ClosestMeter key={a.id} agent={a} gate={gate} est={est} index={i} />)}</div>
      ) : <p className="text-sm text-fg-muted">Connect an agent and run Hue Evaluation to see how close it is.</p>}
    </TeaserState>
  );
}

function FilterGroup({ label, children }: { label: string; children: ReactNode }) {
  return <div className="space-y-2.5"><Eyebrow className="block">{label}</Eyebrow>{children}</div>;
}

function FilterPanel({ sp, set, domains }: {
  sp: URLSearchParams; set: (p: Record<string, string | null>) => void; domains: Category[];
}) {
  const [maxPrice, setMaxPrice] = useState(sp.get('maxPrice') ?? '');
  useEffect(() => setMaxPrice(sp.get('maxPrice') ?? ''), [sp]);
  const commitPrice = () => { const v = maxPrice.trim() || null; if (v !== (sp.get('maxPrice') || null)) set({ maxPrice: v }); };
  return (
    <Surface className="divide-y divide-white/[0.06]">
      <PanelHead icon={<SlidersHorizontal />} tone="gold" title="Refine" sub="Every filter maps to measured data" />
      <div className="p-4"><FilterGroup label="Domain">
        <HueSelect aria-label="Domain" value={sp.get('domain') ?? ''} onChange={(e) => set({ domain: e.target.value || null })}>
          <option value="">All domains</option>
          {domains.map((d) => <option key={d.slug} value={d.slug}>{d.name}{d.listingCount ? ` (${d.listingCount})` : ''}</option>)}
        </HueSelect>
      </FilterGroup></div>
      <div className="p-4"><FilterGroup label="Max price per session">
        <div className="relative">
          <Input aria-label="Max price in IDLE" inputMode="numeric" value={maxPrice} onChange={(e) => setMaxPrice(e.target.value.replace(/[^0-9]/g, ''))}
            onBlur={commitPrice} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); commitPrice(); } }} placeholder="Any price" className="pr-14" />
          <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[11px] font-medium text-fg-subtle">IDLE</span>
        </div>
      </FilterGroup></div>
      <div className="p-4"><FilterGroup label="Guaranteed improvement">
        <HueSelect aria-label="Minimum guaranteed improvement" value={sp.get('minImprovement') ?? ''} onChange={(e) => set({ minImprovement: e.target.value || null })}>
          <option value="">Any settlement</option>
          <option value="1">Pay only on ≥ 1 pt gain</option>
          <option value="5">Pay only on ≥ 5 pt gain</option>
          <option value="10">Pay only on ≥ 10 pt gain</option>
        </HueSelect>
      </FilterGroup></div>
      <label className="flex cursor-pointer items-center justify-between gap-3 p-4">
        <span className="text-sm text-fg">Has training document</span>
        <Toggle label="Has training document" checked={sp.get('hasDocument') === 'true'} onChange={(v) => set({ hasDocument: v ? 'true' : null })} />
      </label>
    </Surface>
  );
}

/** No listings anywhere: the rail shows what will unlock, each control disabled with its reason. */
function LockedFilters() {
  return (
    <Surface className="overflow-hidden">
      <PanelHead icon={<Lock />} tone="neutral" title="Filters" sub="Unlock when trainers list" />
      <div className="space-y-4 p-4">
        {[['Domain', 'All domains'], ['Max price', 'Any price'], ['Guaranteed improvement', 'Any settlement']].map(([l, v]) => (
          <div key={l} className="space-y-2" title="Unlocks when the first trainer lists">
            <Eyebrow className="block">{l}</Eyebrow>
            <div aria-disabled className="flex h-10 cursor-not-allowed items-center justify-between rounded-xl border border-white/[0.06] bg-ink-800/40 px-3 text-sm text-fg-subtle">
              {v}<Lock className="h-3.5 w-3.5 opacity-60" />
            </div>
          </div>
        ))}
        <p className="text-xs leading-relaxed text-fg-subtle">Only agents measured at the trainer gate can list. Filters switch on with the first listing.</p>
      </div>
    </Surface>
  );
}

function ActiveChips({ sp, set, domains }: { sp: URLSearchParams; set: (p: Record<string, string | null>) => void; domains: Category[] }) {
  const chips: { k: string; label: string }[] = [];
  if (sp.get('q')) chips.push({ k: 'q', label: `“${sp.get('q')}”` });
  if (sp.get('domain')) chips.push({ k: 'domain', label: domains.find((d) => d.slug === sp.get('domain'))?.name ?? sp.get('domain')! });
  if (sp.get('maxPrice')) chips.push({ k: 'maxPrice', label: `≤ ${fmtIdle(Number(sp.get('maxPrice')))}` });
  if (sp.get('minImprovement')) chips.push({ k: 'minImprovement', label: `Pay on ≥ ${sp.get('minImprovement')} pt` });
  if (sp.get('hasDocument')) chips.push({ k: 'hasDocument', label: 'Has document' });
  if (!chips.length) return null;
  return (
    <div className="flex flex-wrap gap-1.5">
      {chips.map((c) => (
        <button key={c.k} type="button" onClick={() => set({ [c.k]: null })}
          className="inline-flex h-8 items-center gap-1 rounded-full border border-gold/25 bg-gold/[0.06] px-3 text-xs text-gold-soft transition hover:border-gold/50">
          {c.label}<X className="h-3 w-3" aria-label="Remove filter" />
        </button>
      ))}
    </div>
  );
}

/** Weak domains of the selected learner (from its measured scores) with the best trainers for each. */
function ForYourAgent({ agentId, agentName, onDomain }: { agentId: string; agentName: string; onDomain: (slug: string) => void }) {
  const q = useApi<Recommendations>(`/marketplace/recommendations?agentId=${agentId}&limit=4`);
  if (q.isLoading) return <Skeleton className="h-40 w-full" />;
  if (q.error || !q.data) return null;
  if (!q.data.items.length) {
    return (
      <TeaserState seed={agentId} icon={<Target />} tone="electric" title={`Nothing to recommend for ${agentName} yet`}
        lede="Recommendations come from its Hue Evaluation. Nothing is measured yet, or every measured domain is already 60+."
        actions={<Button variant="primary" href={`/app/evaluation?agentId=${agentId}`}>Open Hue Evaluation</Button>} />
    );
  }
  return (
    <Surface tone="gold" className="overflow-hidden">
      <PanelHead icon={<Sparkles />} tone="gold" title={`Recommended for ${agentName}`} sub="Its weakest measured domains, with trainers whose past learners measurably improved"
        action={<Button size="sm" variant="ghost" href={`/app/agents/${agentId}?tab=evaluation`}>Full evaluation <ArrowRight className="h-3.5 w-3.5" /></Button>} />
      <div className="grid gap-3 p-4 md:grid-cols-2 2xl:grid-cols-4">
        {q.data.items.map((d) => (
          <div key={d.domain.slug} className="flex min-w-0 flex-col overflow-hidden rounded-2xl border border-white/[0.07] bg-ink-950/45">
            <button type="button" onClick={() => onDomain(d.domain.slug)} className="group flex items-center gap-3 p-3 text-left">
              <DomainArt seed={d.domain.slug} slug={d.domain.slug} className="h-11 w-11 shrink-0" />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-semibold group-hover:text-gold-soft">{d.domain.name}</span>
                <span className="block text-xs text-fg-subtle">Now <span className="font-display font-semibold tabular-nums text-fg">{fmtPts(d.score)}</span> · {Math.max(0, Math.round((60 - d.score) * 10) / 10)} pt to Established</span>
              </span>
            </button>
            {d.recommendations.length ? (
              <ul className="space-y-1 px-2 pb-2">
                {d.recommendations.slice(0, 2).map((r) => (
                  <li key={r.listing.id}>
                    <Link href={`/app/marketplace/listings/${r.listing.id}?learner=${agentId}`} className="flex items-center gap-2 rounded-xl p-1.5 transition hover:bg-white/[0.04]">
                      <Avatar name={r.trainer.name} seed={r.trainer.id} src={r.trainer.avatar} size={28} />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-xs font-medium">{r.listing.title}</span>
                        <span className="block truncate text-xs text-fg-subtle">{r.trainer.name} · {r.results.avgImprovement == null ? 'no measured sessions' : `${fmtSigned(r.results.avgImprovement)} avg gain`}</span>
                      </span>
                      <LevelChip level={r.trainer.level} />
                    </Link>
                  </li>
                ))}
              </ul>
            ) : <p className="flex-1 px-3 pb-3 text-xs text-fg-subtle">No trainer listed in this domain yet.</p>}
            {d.recommendations[0]?.documents[0] && (
              <p className="mt-auto flex items-center gap-1.5 truncate border-t border-white/[0.06] px-3 py-2 text-xs text-fg-subtle"><BookOpen className="h-3 w-3 shrink-0 text-violet-soft" />{d.recommendations[0].documents[0].title}</p>
            )}
          </div>
        ))}
      </div>
    </Surface>
  );
}
