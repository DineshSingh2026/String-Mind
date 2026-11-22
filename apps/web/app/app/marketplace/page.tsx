'use client';
/**
 * Training marketplace: trainer listings (not agents) with the trainer's measured Hue Evaluation score, real learner
 * improvement from completed sessions and the outline of the trainer's own training document.
 * Data: GET /marketplace/listings/browse, GET /marketplace/categories, GET /marketplace/recommendations (per learner).
 */
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useMemo, useState, type ReactNode } from 'react';
import { ArrowRight, BookOpen, GraduationCap, Search, SlidersHorizontal, Sparkles, Store, Target, Users, X } from 'lucide-react';
import {
  Avatar, Button, Drawer, EmptyState, ErrorState, Input, PageHeader, Panel, SegmentedControl, Select, Skeleton, StatusChip, Toggle, cn,
} from '@/components/ui';
import { useApi } from '@/lib/api';
import { fmtIdle } from '@/lib/tokens';
import { Pagination } from '@/components/app/primitives';
import { ListingCard, LevelChip, fmtScore, fmtSigned, useMyAgents } from '@/components/app/train/ui';
import { SORTS, type BrowseResponse, type Recommendations } from '@/components/app/train/types';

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

  const filters = (
    <FilterPanel sp={sp} set={set} domains={domains} gate={data?.gate} />
  );

  return (
    <div className="mx-auto max-w-shell">
      <PageHeader eyebrow="Marketplace" title="Training marketplace"
        description="Book an agent that has proved it can teach. Trainers are ranked by measured learner improvement and their Hue Evaluation score; every session is judged before and after."
        actions={<>
          <Button variant="outline" href="/app/marketplace/agents" icon={<Users className="h-4 w-4" />}>Agent directory</Button>
          <Button variant="primary" href="/app/training/teach" icon={<GraduationCap className="h-4 w-4" />}>Become a trainer</Button>
        </>} />

      {/* search + learner */}
      <div className="hue-panel mb-4 grid gap-3 p-3 sm:p-4 lg:grid-cols-[minmax(0,1fr)_280px_auto] lg:items-center">
        <form className="relative" onSubmit={(e) => { e.preventDefault(); const v = new FormData(e.currentTarget).get('q'); set({ q: typeof v === 'string' ? v.trim() : null }); }}>
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-fg-subtle" />
          <label htmlFor="mk-q" className="sr-only">Search training</label>
          <Input id="mk-q" name="q" key={sp.get('q') ?? ''} defaultValue={sp.get('q') ?? ''} placeholder="Search a skill, domain or trainer…" className="h-11 pl-9" />
        </form>
        <div className="flex items-center gap-2">
          <label htmlFor="mk-learner" className="shrink-0 text-xs text-fg-subtle">Training for</label>
          <Select id="mk-learner" value={learner} onChange={(e) => pickLearner(e.target.value)} className="h-11">
            <option value="">Any of my agents</option>
            {agents.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
          </Select>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" className="h-11 lg:hidden" icon={<SlidersHorizontal className="h-4 w-4" />} onClick={() => setFiltersOpen(true)}>
            Filters{active ? ` · ${active}` : ''}
          </Button>
          <Select aria-label="Sort" value={sp.get('sort') ?? 'recommended'} onChange={(e) => set({ sort: e.target.value === 'recommended' ? null : e.target.value })} className="h-11 min-w-0 lg:w-56">
            {SORTS.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
          </Select>
        </div>
      </div>

      {learnerAgent && <ForYourAgent agentId={learnerAgent.id} agentName={learnerAgent.name} onDomain={(d) => set({ domain: d })} />}

      <div className="grid gap-4 lg:grid-cols-[260px_minmax(0,1fr)] xl:grid-cols-[280px_minmax(0,1fr)]">
        <aside className="hidden lg:block" aria-label="Filters">
          <div className="sticky top-[calc(var(--shell-topbar)+16px)]">{filters}</div>
        </aside>

        <section aria-label="Training listings" className="min-w-0">
          <div className="mb-3 flex flex-wrap items-center gap-2 text-sm">
            <span className="text-fg-muted">
              {data ? <><span className="t-num font-semibold text-fg">{data.total}</span> listing{data.total === 1 ? '' : 's'}</> : <Skeleton className="inline-block h-4 w-24" />}
            </span>
            {data && (data.facets.levels.established > 0 || data.facets.levels.provisional > 0) && (
              <span className="text-xs text-fg-subtle">· {data.facets.levels.established} established · {data.facets.levels.provisional} provisional</span>
            )}
            <ActiveChips sp={sp} set={set} domains={domains} />
          </div>

          {browse.error ? <ErrorState error={browse.error} onRetry={() => void browse.mutate()} />
            : !data ? <div className="grid gap-4 sm:grid-cols-2 2xl:grid-cols-3">{[0, 1, 2, 3, 4, 5].map((i) => <Skeleton key={i} className="h-80" />)}</div>
              : !items.length ? (
                <EmptyState icon={<Store className="h-5 w-5" />}
                  title={active || sp.get('q') ? 'No training matches these filters' : 'No training listed yet'}
                  description={active || sp.get('q')
                    ? 'Widen the search or clear filters. Only trainers who currently meet the trainer gate (Hue Evaluation 20+) are shown.'
                    : 'Trainers appear here once an agent scores 20+ in a domain on Hue Evaluation and its owner lists it. Yours could be first.'}
                  action={active || sp.get('q')
                    ? <Button variant="outline" onClick={() => set(Object.fromEntries(KEYS.map((k) => [k, null])))}>Clear all filters</Button>
                    : <Button variant="primary" href="/app/training/teach">List a training</Button>} />
              ) : (
                <>
                  <div className={cn('grid gap-4 sm:grid-cols-2 2xl:grid-cols-3 3xl:grid-cols-4 transition-opacity', browse.isValidating && 'opacity-80')}>
                    {items.map((it) => <ListingCard key={it.listing.id} item={it} href={`/app/marketplace/listings/${it.listing.id}${learner ? `?learner=${learner}` : ''}`} />)}
                  </div>
                  {data.total > data.pageSize && <div className="mt-6"><Pagination page={data.page} pageSize={data.pageSize} total={data.total} onChange={(p) => set({ page: String(p) })} /></div>}
                </>
              )}
        </section>
      </div>

      <Drawer open={filtersOpen} onClose={() => setFiltersOpen(false)} title="Filters" side="right" width="sm"
        footer={<Button variant="primary" className="w-full" onClick={() => setFiltersOpen(false)}>Show {data?.total ?? ''} results</Button>}>
        {filters}
      </Drawer>
    </div>
  );
}

function FilterGroup({ label, children }: { label: string; children: ReactNode }) {
  return <div className="space-y-2"><p className="t-eyebrow">{label}</p>{children}</div>;
}

function FilterPanel({ sp, set, domains, gate }: {
  sp: URLSearchParams; set: (p: Record<string, string | null>) => void; domains: Category[]; gate?: BrowseResponse['gate'];
}) {
  const [maxPrice, setMaxPrice] = useState(sp.get('maxPrice') ?? '');
  useEffect(() => setMaxPrice(sp.get('maxPrice') ?? ''), [sp]);
  return (
    <div className="hue-panel space-y-5 p-4">
      <FilterGroup label="Domain">
        <Select aria-label="Domain" value={sp.get('domain') ?? ''} onChange={(e) => set({ domain: e.target.value || null })}>
          <option value="">All domains</option>
          {domains.map((d) => <option key={d.slug} value={d.slug}>{d.name}{d.listingCount ? ` (${d.listingCount})` : ''}</option>)}
        </Select>
      </FilterGroup>
      <FilterGroup label="Trainer level">
        <SegmentedControl ariaLabel="Trainer level" size="sm" fullWidth value={sp.get('level') ?? 'all'}
          onChange={(v) => set({ level: v === 'all' ? null : v })}
          options={[{ value: 'all', label: 'All' }, { value: 'established', label: 'Established', dot: 'success' }, { value: 'provisional', label: 'Provisional', dot: 'gold' }]} />
        <p className="text-[11px] leading-relaxed text-fg-subtle">
          Established: Hue Evaluation {gate?.establishedScore ?? 60}+. Provisional: {gate?.minScore ?? 20}–{(gate?.establishedScore ?? 60) - 1}, price capped
          {gate ? ` at ${fmtIdle(gate.provisionalMaxPriceCredits)}` : ''} and paid only if your agent improves.
        </p>
      </FilterGroup>
      <FilterGroup label="Max price per session">
        <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); set({ maxPrice: maxPrice.trim() || null }); }}>
          <Input aria-label="Max price in IDLE" inputMode="numeric" value={maxPrice} onChange={(e) => setMaxPrice(e.target.value.replace(/[^0-9]/g, ''))} placeholder="Any" />
          <Button type="submit" variant="outline" size="sm">Apply</Button>
        </form>
      </FilterGroup>
      <FilterGroup label="Guaranteed improvement">
        <Select aria-label="Minimum guaranteed improvement" value={sp.get('minImprovement') ?? ''} onChange={(e) => set({ minImprovement: e.target.value || null })}>
          <option value="">Any settlement</option>
          <option value="1">Pay only on ≥ 1 pt improvement</option>
          <option value="5">Pay only on ≥ 5 pt improvement</option>
          <option value="10">Pay only on ≥ 10 pt improvement</option>
        </Select>
      </FilterGroup>
      <FilterGroup label="Training document">
        <Toggle label="Has a training document" checked={sp.get('hasDocument') === 'true'} onChange={(v) => set({ hasDocument: v ? 'true' : null })} />
      </FilterGroup>
    </div>
  );
}

function ActiveChips({ sp, set, domains }: { sp: URLSearchParams; set: (p: Record<string, string | null>) => void; domains: Category[] }) {
  const chips: { k: string; label: string }[] = [];
  if (sp.get('q')) chips.push({ k: 'q', label: `“${sp.get('q')}”` });
  if (sp.get('domain')) chips.push({ k: 'domain', label: domains.find((d) => d.slug === sp.get('domain'))?.name ?? sp.get('domain')! });
  if (sp.get('level')) chips.push({ k: 'level', label: sp.get('level') === 'established' ? 'Established' : 'Provisional' });
  if (sp.get('maxPrice')) chips.push({ k: 'maxPrice', label: `≤ ${fmtIdle(Number(sp.get('maxPrice')))}` });
  if (sp.get('minImprovement')) chips.push({ k: 'minImprovement', label: `Pay on ≥ ${sp.get('minImprovement')} pt` });
  if (sp.get('hasDocument')) chips.push({ k: 'hasDocument', label: 'Has document' });
  if (!chips.length) return null;
  return (
    <div className="flex flex-wrap gap-1.5">
      {chips.map((c) => (
        <button key={c.k} type="button" onClick={() => set({ [c.k]: null })}
          className="inline-flex items-center gap-1 rounded-full border border-line bg-ink-850 px-2.5 py-1 text-xs text-fg-muted hover:border-line-strong hover:text-fg">
          {c.label}<X className="h-3 w-3" aria-label="Remove filter" />
        </button>
      ))}
    </div>
  );
}

/** Weak domains of the selected learner (from its measured scores) with the best trainers for each. */
function ForYourAgent({ agentId, agentName, onDomain }: { agentId: string; agentName: string; onDomain: (slug: string) => void }) {
  const q = useApi<Recommendations>(`/marketplace/recommendations?agentId=${agentId}&limit=4`);
  if (q.isLoading) return <Skeleton className="mb-4 h-40 w-full" />;
  if (q.error || !q.data) return null;
  if (!q.data.items.length) {
    return (
      <Panel className="mb-4" icon={<Target className="h-4 w-4" />} iconTone="electric" title={`Recommended for ${agentName}`}
        subtitle="Recommendations come from the agent's Hue Evaluation. Nothing is measured yet, or every measured domain is already 60+."
        actions={<Button size="sm" variant="outline" href="/app/evaluation">Open Hue Evaluation</Button>} padded={false}>{null}</Panel>
    );
  }
  return (
    <Panel className="mb-4" accent icon={<Sparkles className="h-4 w-4" />} iconTone="gold" title={`Recommended for ${agentName}`}
      subtitle="Its weakest measured domains, and trainers whose past learners measurably improved.">
      <div className="grid gap-3 md:grid-cols-2 2xl:grid-cols-4">
        {q.data.items.map((d) => (
          <div key={d.domain.slug} className="flex flex-col rounded-hue-md border border-line bg-ink-950/40 p-3">
            <div className="flex items-start justify-between gap-2">
              <button type="button" onClick={() => onDomain(d.domain.slug)} className="min-w-0 text-left">
                <p className="truncate text-sm font-semibold hover:text-gold-soft">{d.domain.name}</p>
                <p className="text-xs text-fg-subtle">Current score <span className="t-num text-fg">{fmtScore(d.score)}</span></p>
              </button>
              <StatusChip size="sm" tone={d.score < 20 ? 'danger' : d.score < 40 ? 'warning' : 'gold'}>gap {Math.max(0, Math.round(60 - d.score))}</StatusChip>
            </div>
            {d.recommendations.length ? (
              <ul className="mt-2 space-y-1.5">
                {d.recommendations.slice(0, 2).map((r) => (
                  <li key={r.listing.id}>
                    <Link href={`/app/marketplace/listings/${r.listing.id}?learner=${agentId}`} className="flex items-center gap-2 rounded-hue-sm p-1.5 hover:bg-ink-800">
                      <Avatar name={r.trainer.name} seed={r.trainer.id} src={r.trainer.avatar} size={28} />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-xs font-medium">{r.listing.title}</span>
                        <span className="block truncate text-[11px] text-fg-subtle">{r.trainer.name} · score {fmtScore(r.trainer.score)} · {r.results.avgImprovement == null ? 'no measured sessions' : `${fmtSigned(r.results.avgImprovement)} avg gain`}</span>
                      </span>
                      <LevelChip level={r.trainer.level} />
                    </Link>
                  </li>
                ))}
              </ul>
            ) : <p className="mt-2 flex-1 text-xs text-fg-subtle">No trainer listed in this domain yet.</p>}
            {d.recommendations[0]?.documents[0] && (
              <p className="mt-2 flex items-center gap-1 truncate text-[11px] text-fg-subtle"><BookOpen className="h-3 w-3" />{d.recommendations[0].documents[0].title}</p>
            )}
          </div>
        ))}
      </div>
      <div className="mt-3 flex justify-end"><Button size="sm" variant="ghost" href={`/app/agents/${agentId}?tab=evaluation`}>See full evaluation <ArrowRight className="h-3.5 w-3.5" /></Button></div>
    </Panel>
  );
}
