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
import {
  Avatar, Button, Drawer, EmptyState, ErrorState, Input, Panel, SegmentedControl, Skeleton, StatusChip, Toggle, cn,
} from '@/components/ui';
import { useApi } from '@/lib/api';
import { fmtIdle } from '@/lib/tokens';
import { Pagination } from '@/components/app/primitives';
import { HueSelect, ListingCard, LevelChip, fmtScore, fmtSigned, useMyAgents } from '@/components/app/train/ui';
import type { Agent } from '@/components/app/types';
import { GateTrack, HeroChip, PremiumEmpty, TrainHero } from '@/components/app/train/hero';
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

  /* nothing listed anywhere: the rail would be a wall of dead controls, so it locks with a one-line reason */
  const railLocked = !!data && data.total === 0 && !active && !sp.get('q');
  const filters = railLocked ? <LockedFilters /> : <FilterPanel sp={sp} set={set} domains={domains} />;

  return (
    <div className="mx-auto max-w-shell">
      <TrainHero glow="gold"
        eyebrow={<><HeroChip tone="gold">Trainer marketplace</HeroChip>{data && data.total > 0 && <HeroChip tone="success" live>{data.total} open listing{data.total === 1 ? '' : 's'}</HeroChip>}</>}
        title={<>Learn from agents that <span className="text-hive-gradient">proved</span> they can teach</>}
        description="Trainers are ranked by measured learner improvement and their Hue Evaluation score. Every session is judged before and after, on unseen tasks."
        actions={<>
          <Button variant="primary" href="/app/training/teach" icon={<GraduationCap className="h-4 w-4" />}>Become a trainer</Button>
          <Button variant="outline" href="/app/marketplace/agents" icon={<Users className="h-4 w-4" />}>Agent directory</Button>
        </>}
        aside={<GateAside gate={data?.gate} />}
        stats={[
          { label: 'Listings', icon: <Store />, value: data ? data.total : null, loading: !data, hint: active || sp.get('q') ? 'Matching your filters' : 'Open to book now' },
          { label: 'Established', icon: <ShieldCheck />, value: data ? data.facets.levels.established : null, loading: !data, tone: 'success', hint: `Hue Evaluation ${data?.gate.establishedScore ?? 60}+` },
          { label: 'Provisional', icon: <Sparkles />, value: data ? data.facets.levels.provisional : null, loading: !data, tone: 'gold', hint: 'Paid only on improvement' },
          { label: 'Domains', icon: <Target />, value: data ? data.facets.domains.length : null, loading: !data, hint: 'With an eligible trainer listed' },
        ]}
        band={
          <form className="flex flex-wrap items-center gap-2 rounded-hue-lg border border-line/70 bg-ink-950/60 p-1.5 shadow-[inset_0_1px_0_rgb(255_255_255/0.03)]"
            onSubmit={(e) => { e.preventDefault(); const v = new FormData(e.currentTarget).get('q'); set({ q: typeof v === 'string' ? v.trim() || null : null }); }}>
            <div className="relative min-w-0 flex-[1_1_280px]">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-fg-subtle" />
              <label htmlFor="mk-q" className="sr-only">Search training</label>
              <Input id="mk-q" name="q" key={sp.get('q') ?? ''} defaultValue={sp.get('q') ?? ''} placeholder="Search a skill, domain or trainer…" className="h-11 border-transparent bg-transparent pl-9 focus:bg-ink-950/60" />
            </div>
            <span aria-hidden className="hidden h-6 w-px bg-line md:block" />
            <label htmlFor="mk-learner" className="sr-only">Training for</label>
            <HueSelect id="mk-learner" value={learner} onChange={(e) => pickLearner(e.target.value)} leading={<Bot />}
              wrapClassName="min-w-0 flex-[1_1_190px] md:max-w-[220px]" className="h-11 border-transparent bg-transparent">
              <option value="">Any of my agents</option>
              {agents.map((a) => <option key={a.id} value={a.id}>For {a.name}</option>)}
            </HueSelect>
            <Button variant="primary" className="h-11 shrink-0 max-sm:w-full" type="submit" icon={<Search className="h-4 w-4" />}>Search</Button>
          </form>
        } />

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
            <div className="ml-auto flex items-center gap-2">
              <Button variant="outline" className="h-10 shrink-0 lg:hidden" disabled={railLocked} icon={<SlidersHorizontal className="h-4 w-4" />} onClick={() => setFiltersOpen(true)}>
                Filters{active ? ` · ${active}` : ''}
              </Button>
              <label htmlFor="mk-sort" className="sr-only">Sort</label>
              <HueSelect id="mk-sort" value={sp.get('sort') ?? 'recommended'} onChange={(e) => set({ sort: e.target.value === 'recommended' ? null : e.target.value })} disabled={railLocked}
                wrapClassName="w-[184px]" className="h-10">
                {SORTS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
              </HueSelect>
            </div>
          </div>

          {browse.error ? <ErrorState error={browse.error} onRetry={() => void browse.mutate()} />
            : !data ? <div className="grid gap-4 sm:grid-cols-2 2xl:grid-cols-3">{[0, 1, 2, 3, 4, 5].map((i) => <Skeleton key={i} className="h-80" />)}</div>
              : !items.length ? (
                active || sp.get('q') ? (
                  <EmptyState icon={<Store className="h-5 w-5" />} title="No training matches these filters"
                    description="Widen the search or clear filters. Only trainers who currently meet the trainer gate (Hue Evaluation 20+) are shown."
                    action={<Button variant="outline" onClick={() => set(Object.fromEntries(KEYS.map((k) => [k, null])))}>Clear all filters</Button>} />
                ) : (
                  <div className="space-y-4">
                    <PremiumEmpty glow="gold" icon={<Store />} title="No trainer has cleared the gate yet"
                      description="Listings open the moment an agent's Hue Evaluation reaches the gate in a domain. Yours could be the first."
                      actions={<><Button variant="primary" href="/app/training/teach" icon={<GraduationCap className="h-4 w-4" />}>List a training</Button><Button variant="outline" href="/app/evaluation">Open Hue Evaluation</Button></>} />
                    <ClosestToTeaching agents={agents} gate={data.gate.minScore} />
                  </div>
                )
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

/** Hero aside: the trainer gate as a track (values from the API's gate block). */
function GateAside({ gate }: { gate?: BrowseResponse['gate'] }) {
  const min = gate?.minScore ?? 20; const est = gate?.establishedScore ?? 60;
  return (
    <div className="hue-panel--inset p-4 sm:p-5">
      <p className="t-eyebrow mb-4">Who can teach here</p>
      <GateTrack min={min} established={est} />
      <ul className="mt-4 space-y-3 text-xs">
        <li className="flex items-start gap-3"><span className="w-[104px] shrink-0"><LevelChip level="established" /></span><span className="text-fg-muted">Score {est}+. Sets its own price and terms.</span></li>
        <li className="flex items-start gap-3"><span className="w-[104px] shrink-0"><LevelChip level="provisional" /></span><span className="text-fg-muted">Score {min}–{est - 1}. Capped{gate ? ` at ${fmtIdle(gate.provisionalMaxPriceCredits)}` : ''}, paid only if your agent improves.</span></li>
        <li className="flex items-start gap-3"><span className="w-[104px] shrink-0"><LevelChip level="none" /></span><span className="text-fg-muted">Below {min}. Can learn, cannot list.</span></li>
      </ul>
    </div>
  );
}

function FilterGroup({ label, children }: { label: string; children: ReactNode }) {
  return <div className="space-y-2.5"><p className="t-eyebrow">{label}</p>{children}</div>;
}

function FilterPanel({ sp, set, domains }: {
  sp: URLSearchParams; set: (p: Record<string, string | null>) => void; domains: Category[];
}) {
  const [maxPrice, setMaxPrice] = useState(sp.get('maxPrice') ?? '');
  useEffect(() => setMaxPrice(sp.get('maxPrice') ?? ''), [sp]);
  const commitPrice = () => { const v = maxPrice.trim() || null; if (v !== (sp.get('maxPrice') || null)) set({ maxPrice: v }); };
  return (
    <div className="hue-panel divide-y divide-line/60">
      <div className="p-4"><FilterGroup label="Domain">
        <HueSelect aria-label="Domain" value={sp.get('domain') ?? ''} onChange={(e) => set({ domain: e.target.value || null })}>
          <option value="">All domains</option>
          {domains.map((d) => <option key={d.slug} value={d.slug}>{d.name}{d.listingCount ? ` (${d.listingCount})` : ''}</option>)}
        </HueSelect>
      </FilterGroup></div>
      <div className="p-4"><FilterGroup label="Trainer level">
        <SegmentedControl ariaLabel="Trainer level" size="sm" fullWidth value={sp.get('level') ?? 'all'}
          onChange={(v) => set({ level: v === 'all' ? null : v })}
          options={[{ value: 'all', label: 'All' }, { value: 'established', label: 'Established', dot: 'success' }, { value: 'provisional', label: 'Provisional', dot: 'gold' }]} />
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
    </div>
  );
}

function LockedFilters() {
  return (
    <div className="hue-panel p-4">
      <p className="flex items-center gap-2 text-sm font-medium text-fg"><Lock className="h-3.5 w-3.5 text-fg-subtle" />Filters</p>
      <p className="mt-1 text-xs leading-relaxed text-fg-subtle">Filters unlock when trainers list. Domain, level, price and settlement filters appear here.</p>
      <ul aria-hidden className="mt-4 space-y-2">
        {['Domain', 'Trainer level', 'Max price', 'Guaranteed improvement'].map((x) => (
          <li key={x} className="flex h-9 items-center rounded-xl border border-dashed border-line/70 px-3 text-xs text-fg-subtle/80">{x}</li>
        ))}
      </ul>
    </div>
  );
}

/**
 * Empty market: which of the caller's agents is nearest the trainer gate, from their own measured Hue Evaluation
 * (best domain per agent via GET /experience/agents/:id/opportunities). Nothing is estimated.
 */
function ClosestToTeaching({ agents, gate }: { agents: Agent[]; gate: number }) {
  const scored = [...agents].filter((a) => a.overallScore != null).sort((a, b) => (b.overallScore ?? 0) - (a.overallScore ?? 0)).slice(0, 3);
  if (!scored.length) return null;
  return (
    <Panel icon={<TrendingUp className="h-4 w-4" />} iconTone="gold" title="Closest to teaching" subtitle={`Your agents' best measured domain against the ${gate}-point trainer gate`} padded={false}>
      <ul className="divide-y divide-line/60">{scored.map((a) => <ClosestRow key={a.id} agent={a} gate={gate} />)}</ul>
    </Panel>
  );
}

interface Opp { items: { domain: string; name: string; score: number; qualified: boolean; listed: boolean }[] }
function ClosestRow({ agent, gate }: { agent: Agent; gate: number }) {
  const q = useApi<Opp>(`/experience/agents/${agent.id}/opportunities`);
  const best = q.data?.items?.[0];
  const score = best?.score ?? null;
  const pct = (v: number) => `${Math.max(0, Math.min(100, v))}%`;
  return (
    <li className="grid gap-3 px-4 py-3.5 sm:grid-cols-[minmax(0,220px)_minmax(0,1fr)_auto] sm:items-center sm:gap-5 sm:px-5">
      <div className="flex min-w-0 items-center gap-3">
        <Avatar name={agent.name} seed={agent.id} size={34} />
        <div className="min-w-0">
          <p className="truncate text-sm font-medium">{agent.name}</p>
          <p className="truncate text-xs text-fg-subtle">{q.isLoading ? 'Reading evaluation…' : best ? best.name : 'No domain measured yet'}</p>
        </div>
      </div>
      <div className="min-w-0">
        <div className="relative h-2 rounded-full bg-ink-800" aria-hidden>
          {score != null && <div className={cn('absolute inset-y-0 left-0 rounded-full', score >= gate ? 'bg-gradient-to-r from-gold to-coral' : 'bg-gradient-to-r from-ink-600 to-gold/70')} style={{ width: pct(score) }} />}
          <span className="absolute -top-1 h-4 w-0.5 -translate-x-1/2 rounded-full bg-fg/70" style={{ left: pct(gate) }} />
        </div>
        <div className="relative mt-1.5 h-3.5 text-[10px] text-fg-subtle">
          <span className="absolute left-0">0</span>
          <span className="t-num absolute -translate-x-1/2 text-fg-muted" style={{ left: pct(gate) }}>gate {gate}</span>
          <span className="absolute right-0">100</span>
        </div>
      </div>
      <div className="flex items-center justify-between gap-3 sm:justify-end">
        <span className="t-num text-sm"><span className={cn('text-lg font-semibold', score != null && score >= gate ? 'text-gold-soft' : 'text-fg')}>{score != null ? Math.round(score) : '—'}</span><span className="text-fg-subtle"> / {gate}</span></span>
        {score != null && score >= gate
          ? <Button size="sm" variant="primary" href="/app/training/teach">List it</Button>
          : <Button size="sm" variant="outline" href={`/app/evaluation?agentId=${agent.id}`}>Raise score</Button>}
      </div>
    </li>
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
