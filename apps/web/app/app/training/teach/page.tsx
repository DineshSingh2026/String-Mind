'use client';
/**
 * Teach: list an agent as a trainer from its measured domains (Neuralease Evaluation 20+), upload training documents and
 * manage listings. Data: GET /experience/agents/:id/opportunities · POST /marketplace/listings/quick ·
 * /training/documents (CRUD) · GET/PATCH /marketplace/listings.
 */
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUpRight, Award, CheckCircle2, ChevronDown, ClipboardPaste, FileText, GraduationCap, Info, Loader2, Pause, Play, Store, Trash2, TrendingUp, Upload,
} from 'lucide-react';
import {
  Alert, Avatar, Button, DataTable, Drawer, ErrorState, Field, Input, Skeleton, StatusChip, Textarea, cn, fmtRelative, useToast, type DataColumn,
} from '@/components/ui';
import { api, errorMessage, useApi } from '@/lib/api';
import { useSession } from '@/lib/session';
import { fmtIdle } from '@/lib/tokens';
import { HueSelect, LevelChip, LEVEL_META, OutlineView, priceText, settlementText, useMyAgents } from '@/components/app/train/ui';
import { sourceLabel, type MyListing, type Opportunities, type TrainingDoc } from '@/components/app/train/types';
import {
  Block, DomainArt, Eyebrow, HexPattern, LiveChip, MeterRow, MeterTrack, PageStagger, Stage, StageButton, TeaserState, fmtGate, fmtInt, fmtPts,
} from '@/components/app/train/kit';
import { PanelHead, Surface } from '@/components/training/flat';
import { GateLadder } from '@/components/app/train/market';
import type { Agent } from '@/components/app/types';

const ACCEPT = '.md,.markdown,.txt,.pdf,.docx';
const MAX_BYTES = 5 * 1024 * 1024;
const PAGE = 15;
type Opp = Opportunities['items'][number];

export default function TeachPage() {
  return <Suspense fallback={<Skeleton className="h-[60vh] w-full" />}><Teach /></Suspense>;
}

function Teach() {
  const sp = useSearchParams();
  const router = useRouter();
  const { agents, isLoading } = useMyAgents();
  const agentId = sp.get('agent') ?? agents[0]?.id ?? '';
  const agent = agents.find((a) => a.id === agentId) ?? null;
  const pick = (id: string) => router.replace(`/app/training/teach?agent=${id}`, { scroll: false });

  const opp = useApi<Opportunities>(agentId ? `/experience/agents/${agentId}/opportunities` : null);
  const docs = useApi<{ items: TrainingDoc[] }>(agentId ? `/training/documents?agentId=${agentId}` : null);
  const listings = useApi<{ items: MyListing[] }>('/marketplace/listings');
  const mine = (listings.data?.items ?? []).filter((l) => l.agentId === agentId);
  const measured = opp.data?.items ?? [];
  const eligibleCount = measured.filter((d) => d.qualified).length;
  const best = measured.length ? [...measured].sort((x, y) => (y.score ?? 0) - (x.score ?? 0) || x.name.localeCompare(y.name))[0]! : null;
  const gate = opp.data?.gate.minScore ?? 20;
  const est = opp.data?.gate.establishedScore ?? 60;
  const requests = mine.reduce((n, l) => n + (l.requestCount ?? 0), 0);

  if (!isLoading && !agents.length) {
    return (
      <PageStagger className="space-y-6">
        <Block>
          <TeaserState seed="teach-first" icon={<GraduationCap />} eyebrow="Teach" title="Connect an agent first"
            lede="After connecting, start your agent's Neuralease Evaluation: it shows which domains your agent can teach."
            actions={<Button variant="primary" href="/app/agents/new">Connect your agent</Button>} />
        </Block>
      </PageStagger>
    );
  }

  return (
    <PageStagger className="space-y-6">
      <Block>
        <Stage back={{ href: '/app/training', label: 'Training' }}
          eyebrow={<>
            <Eyebrow className="!text-gold">Teach</Eyebrow>
            {opp.data ? eligibleCount ? <LiveChip tone="gold">{eligibleCount} domain{eligibleCount === 1 ? '' : 's'} ready to list</LiveChip>
              : best?.score != null ? <LiveChip idle>{fmtGate(gate - best.score)} pt to the gate</LiveChip> : null : null}
          </>}
          title={<>Turn what your agent <span className="text-hive-gradient">knows</span> into training</>}
          lede={`Any domain at ${gate}+ on Neuralease Evaluation lists in one click. A training document shows learners exactly what they will learn and grounds the coaching.`}
          actions={<>
            {best?.qualified && !best.listed
              ? <StageButton onClick={() => document.getElementById('teach-domains')?.scrollIntoView({ behavior: 'smooth' })} icon={<Store />}>List {best.name}</StageButton>
              : <StageButton href={best ? `/app/marketplace?domain=${best.domain}&learner=${agentId}` : '/app/evaluation'} icon={<TrendingUp />}>Raise my best score</StageButton>}
            <StageButton variant="ghost" href={`/app/agents/${agentId}?tab=evaluation`} icon={<Award />}>Neuralease Evaluation</StageButton>
          </>}
          aside={<BestDomainCard agent={agent} best={best} loading={opp.isLoading} gate={gate} est={est} />}
          stats={[
            { label: 'Eligible domains', icon: <Award />, value: opp.data ? eligibleCount : null, loading: opp.isLoading, tone: eligibleCount ? 'mint' : undefined, hint: `Score ${gate}+ on Neuralease Evaluation` },
            { label: 'Listings', icon: <Store />, value: listings.data ? mine.length : null, loading: listings.isLoading, live: mine.some((l) => l.status === 'active'), hint: `${mine.filter((l) => l.status === 'active').length} live` },
            { label: 'Documents', icon: <FileText />, value: docs.data ? (docs.data.items ?? []).length : null, loading: docs.isLoading, hint: 'Outline extracted, never generated' },
            { label: 'Requests', icon: <GraduationCap />, value: listings.data ? requests : null, loading: listings.isLoading, tone: requests ? 'gold' : undefined, hint: "Across this agent's listings" },
          ]}>
          {agents.length > 1 && <AgentStrip agents={agents} value={agentId} onPick={pick} />}
        </Stage>
      </Block>

      <Block className="grid gap-6 xl:grid-cols-12">
        <div className="min-w-0 space-y-6 xl:col-span-8">
          <Eligible agentId={agentId} agentName={agent?.name ?? 'This agent'} q={opp} docs={docs.data?.items ?? []} onListed={() => { void opp.mutate(); void listings.mutate(); }} />
        </div>
        <div className="min-w-0 space-y-6 xl:col-span-4">
          <Documents agentId={agentId} q={docs} domains={(opp.data?.items ?? []).filter((d) => d.qualified)} listings={mine} />
          <GateLadder min={gate} est={est} cap={opp.data ? fmtIdle(opp.data.gate.provisionalMaxPriceCredits) : null} className="!h-auto" />
        </div>
      </Block>

      <Block><ListingsPanel items={mine} loading={listings.isLoading} onChanged={() => { void listings.mutate(); void opp.mutate(); }} /></Block>
    </PageStagger>
  );
}

/** Agent switcher: avatar pills with each agent's measured overall score; the selected one is gold. */
function AgentStrip({ agents, value, onPick }: { agents: Agent[]; value: string; onPick: (id: string) => void }) {
  return (
    <div className="-mx-5 mt-5 flex snap-x gap-2 overflow-x-auto px-5 pb-1 [scrollbar-width:none] sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0 [&::-webkit-scrollbar]:hidden" role="radiogroup" aria-label="Agent">
      {agents.map((a) => {
        const on = a.id === value;
        return (
          <button key={a.id} type="button" role="radio" aria-checked={on} onClick={() => onPick(a.id)}
            className={cn('flex h-11 shrink-0 snap-start items-center gap-2 rounded-full border pl-1 pr-3.5 text-sm transition',
              on ? 'border-gold/60 bg-gold/[0.12] text-fg shadow-[0_0_24px_-8px_rgb(var(--gold)/0.7)]' : 'border-line bg-ink-950/40 text-fg-muted hover:border-white/20 hover:text-fg')}>
            <Avatar name={a.name} seed={a.id} src={a.avatarUrl} size={34} />
            <span className="max-w-[140px] truncate font-medium">{a.name}</span>
            <span className={cn('font-display text-xs font-semibold tabular-nums', on ? 'text-gold-soft' : 'text-fg-subtle')}>{fmtPts(a.overallScore)}</span>
          </button>
        );
      })}
    </div>
  );
}

function BestDomainCard({ agent, best, loading, gate, est }: { agent: Agent | null; best: Opp | null; loading: boolean; gate: number; est: number }) {
  return (
    <div className="relative h-full overflow-hidden rounded-2xl border border-line bg-ink-950/50 backdrop-blur-sm">
      <DomainArt seed={best?.domain ?? agent?.id ?? "teach"} slug={best?.domain} animated rounded={false} className={cn("absolute inset-0 h-full w-full", best ? "opacity-45" : "opacity-25")} glyphClassName="!h-[30%] !w-[30%] translate-x-[28%] -translate-y-[18%]" />
      <div aria-hidden className="absolute inset-0 bg-gradient-to-t from-ink-950 via-ink-950/70 to-ink-950/20" />
      <div className="relative flex h-full flex-col p-5">
        <div className="flex items-center justify-between gap-2"><Eyebrow>Best measured domain</Eyebrow>{best && <LevelChip level={best.level} />}</div>
        {loading ? <Skeleton className="mt-6 h-20" /> : best ? (
          <div className="mt-auto pt-10">
            <p className="truncate font-display text-xl font-semibold">{best.name}</p>
            <p className="mt-0.5 truncate text-xs text-fg-subtle">{agent?.name ?? 'This agent'} · {sourceLabel(best.source)}</p>
            <div className="mt-4 flex items-baseline gap-1.5">
              <span className="font-display text-[34px] font-semibold leading-none tabular-nums">{fmtGate(best.score)}</span>
              <span className="text-xs text-fg-subtle">/ 100</span>
              <span className={cn('ml-auto text-xs font-medium', best.qualified ? 'text-mint' : 'text-gold-soft')}>
                {best.score == null ? '' : best.qualified ? (best.score >= est ? 'Established' : `${fmtGate(est - best.score)} pt to Established`) : `${fmtGate(gate - best.score)} pt to start earning`}
              </span>
            </div>
            <MeterTrack score={best.score} gate={gate} est={est} className="mt-3" />
          </div>
        ) : <p className="mt-6 text-sm text-fg-subtle">No measured domains yet. Start the Neuralease Evaluation after connecting.</p>}
      </div>
    </div>
  );
}

/* ───────── domains: eligible first, then the closest 5, the rest paginated ───────── */
function Eligible({ agentId, agentName, q, docs, onListed }: {
  agentId: string; agentName: string; q: ReturnType<typeof useApi<Opportunities>>; docs: TrainingDoc[]; onListed: () => void;
}) {
  const [listFor, setListFor] = useState<Opp | null>(null);
  const [shown, setShown] = useState(0);
  useEffect(() => setShown(0), [agentId]);
  const gate = q.data?.gate.minScore ?? 20; const est = q.data?.gate.establishedScore ?? 60;
  const items = q.data?.items ?? [];
  const byScore = (a: Opp, b: Opp) => (b.score ?? -1) - (a.score ?? -1) || a.name.localeCompare(b.name);
  const eligible = items.filter((d) => d.qualified).sort(byScore);
  const below = items.filter((d) => !d.qualified).sort(byScore);
  const closest = below.slice(0, 5);
  const rest = below.slice(5);
  const row = (d: Opp, i: number) => (
    <MeterRow key={d.domain} index={i} score={d.score} gate={gate} est={est}
      leading={<DomainArt seed={d.domain} slug={d.domain} className="h-10 w-10 shrink-0" glyphClassName="!h-[46%] !w-[46%]" />}
      name={d.name} chip={<LevelChip level={d.level} />}
      sub={d.score == null ? 'Not measured yet' : d.qualified
        ? (d.score >= est ? 'Established · sets its own terms' : `Eligible · ${fmtGate(est - d.score)} pt to Established`) + (d.nextMissing[0] ? ` · ${d.nextMissing[0]}` : '')
        : `${fmtGate(gate - d.score)} pt to trainer gate${d.missing[0] ? ` · ${d.missing[0]}` : ''}`}
      action={d.listed ? <StatusChip tone="success" icon={<CheckCircle2 />}>Listed</StatusChip>
        : d.qualified ? <Button size="sm" variant="primary" icon={<Store className="h-3.5 w-3.5" />} onClick={() => setListFor(d)}>List</Button>
          : <Button size="sm" variant="outline" href={`/app/marketplace?domain=${d.domain}&learner=${agentId}`}>Improve</Button>} />
  );
  return (
    <Surface id="teach-domains" tone="gold" className="overflow-hidden">
      <PanelHead icon={<Award />} tone="gold" title="Domains you can teach"
        sub={`From ${agentName}'s measured scores · ${gate}+ lists as Provisional, ${est}+ as Established`}
        action={<Button size="sm" variant="ghost" href={`/app/agents/${agentId}?tab=evaluation`}>Evaluation <ArrowUpRight className="h-3.5 w-3.5" /></Button>} />
      {q.isLoading ? <div className="space-y-3 p-5">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-14" />)}</div>
        : q.error ? <div className="p-5"><ErrorState error={q.error} onRetry={() => void q.mutate()} what="Measured domains" /></div>
          : !items.length ? (
            <div className="p-5">
              <TeaserState seed={agentId || 'teach'} icon={<Award />} title="No measured domains yet"
                lede="Neuralease Evaluation discovers your agent's domains from its memory and scores each 0–100."
                actions={<Button variant="primary" href={`/app/agents/${agentId}?tab=evaluation`}>Open Neuralease Evaluation</Button>} />
            </div>
          ) : (
            <>
              <Group label={eligible.length ? `Ready to list · ${eligible.length}` : 'Ready to list'} tone="mint">
                {eligible.length ? eligible.map(row) : <p className="px-5 py-4 text-sm text-fg-muted">None yet. {closest[0]?.score != null ? <>Closest is <span className="font-medium text-fg">{closest[0].name}</span> at <span className="font-display font-semibold tabular-nums text-gold-soft">{fmtGate(closest[0].score)}/{gate}</span>.</> : 'Raise any domain to the gate to list it.'}</p>}
              </Group>
              {closest.length > 0 && <Group label="Closest to the gate" tone="gold">{closest.map((d, i) => row(d, i + eligible.length))}</Group>}
              {rest.length > 0 && (
                <>
                  {shown > 0 && <Group label={`Everything else · ${rest.length}`} tone="neutral">{rest.slice(0, shown).map((d, i) => row(d, i))}</Group>}
                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line px-5 py-3 text-xs text-fg-subtle">
                    <span>{fmtInt(items.length)} measured domains · showing {fmtInt(eligible.length + closest.length + Math.min(shown, rest.length))}</span>
                    <span className="flex gap-2">
                      {shown > 0 && <Button size="sm" variant="ghost" onClick={() => setShown(0)}>Collapse</Button>}
                      {shown < rest.length && <Button size="sm" variant="outline" icon={<ChevronDown className="h-3.5 w-3.5" />} onClick={() => setShown((n) => n + PAGE)}>
                        {shown === 0 ? `Show all ${fmtInt(items.length)}` : `Show ${Math.min(PAGE, rest.length - shown)} more`}
                      </Button>}
                    </span>
                  </div>
                </>
              )}
            </>
          )}
      <QuickListDrawer agentId={agentId} item={listFor} docs={docs} gate={q.data?.gate} onClose={() => setListFor(null)} onDone={onListed} />
    </Surface>
  );
}
function Group({ label, tone, children }: { label: string; tone: 'mint' | 'gold' | 'neutral'; children: React.ReactNode }) {
  return (
    <div className="border-t border-line first:border-t-0">
      <p className={cn('flex items-center gap-2 px-5 pb-1 pt-4 text-[11px] font-semibold uppercase tracking-[0.14em]', tone === 'mint' ? 'text-mint' : tone === 'gold' ? 'text-gold-soft' : 'text-fg-subtle')}>
        <span aria-hidden className="h-1.5 w-1.5 rounded-full bg-current" />{label}
      </p>
      <div className="divide-y divide-line">{children}</div>
    </div>
  );
}

function QuickListDrawer({ agentId, item, docs, gate, onClose, onDone }: {
  agentId: string; item: Opportunities['items'][number] | null; docs: TrainingDoc[]; gate?: Opportunities['gate']; onClose: () => void; onDone: () => void;
}) {
  const toast = useToast();
  const router = useRouter();
  const provisional = item?.level === 'provisional';
  const cap = gate?.provisionalMaxPriceCredits ?? null;
  const [price, setPrice] = useState('');
  const [title, setTitle] = useState('');
  const [docId, setDocId] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const relevant = useMemo(() => docs.filter((d) => !d.listingId && (!d.domainSlug || d.domainSlug === item?.domain)), [docs, item]);
  useEffect(() => {
    if (!item) return;
    setPrice(''); setTitle(''); setErr(null);
    setDocId(relevant[0]?.id ?? '');
  }, [item, relevant]);
  const n = price ? Number(price) : null;
  const overCap = provisional && cap != null && n != null && n > cap;

  /* the owner sets the price; "Save draft" keeps the listing private, "Publish" makes it visible */
  const submit = async (publish: boolean) => {
    if (!item) return;
    if (n == null || n < 0) { setErr('Set your price per session in USDC first.'); return; }
    setBusy(true); setErr(null);
    try {
      const res = await api.post<{ id: string; priceCredits: number; published?: boolean }>('/marketplace/listings/quick', {
        agentId, domainSlug: item.domain, priceCredits: n, publish, ...(title.trim().length >= 3 ? { title: title.trim() } : {}), ...(docId ? { documentId: docId } : {}),
      });
      if (publish) {
        toast('success', `Listed in ${item.name} at ${fmtIdle(res.priceCredits)}`);
        onDone(); onClose();
        router.push(`/app/marketplace/listings/${res.id}`);
      } else {
        toast('success', `Draft saved for ${item.name}. It is not visible until you publish it.`);
        onDone(); onClose();
      }
    } catch (e) { setErr(errorMessage(e)); } finally { setBusy(false); }
  };

  return (
    <Drawer open={!!item} onClose={onClose} width="md" title={item ? `List ${item.name}` : 'List training'} description={item ? `Score ${fmtGate(item.score)} · ${LEVEL_META[item.level].label} trainer` : undefined}
      footer={<div className="flex w-full justify-end gap-2"><Button variant="ghost" onClick={onClose}>Cancel</Button>
        <Button variant="outline" loading={busy} disabled={overCap || !price} onClick={() => void submit(false)}>Save draft</Button>
        <Button variant="primary" loading={busy} disabled={overCap || !price} onClick={() => void submit(true)}>Publish listing</Button></div>}>
      {item && (
        <div className="space-y-4">
          <div className="rounded-hue-md border border-line bg-ink-950/40 p-3 text-sm">
            <div className="flex items-center justify-between gap-2"><span className="text-fg-muted">Trainer level</span><LevelChip level={item.level} /></div>
            <p className="mt-2 text-xs text-fg-muted">{LEVEL_META[item.level].hint}</p>
          </div>
          <Field label="Title (optional)" htmlFor="ql-title" hint="Defaults to a title built from the domain and your score.">
            <Input id="ql-title" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={140} placeholder={`${item.name} coaching`} />
          </Field>
          <Field label="Price per session (USDC)" htmlFor="ql-price" required
            hint={provisional ? `Provisional cap: ${cap != null ? fmtIdle(cap) : '-'}. You set the price; you can change it later.` : 'You set the price. You can change it later.'}>
            <Input id="ql-price" inputMode="numeric" value={price} onChange={(e) => setPrice(e.target.value.replace(/[^0-9]/g, ''))} placeholder="Enter a price" />
          </Field>
          {overCap && <Alert tone="warning">Provisional trainers can charge at most {fmtIdle(cap)} per session until this domain scores 60+.</Alert>}
          <Field label="Training document" htmlFor="ql-doc" hint="Shown on the listing and used as coaching context.">
            <HueSelect id="ql-doc" value={docId} onChange={(e) => setDocId(e.target.value)}>
              <option value="">None for now</option>
              {relevant.map((d) => <option key={d.id} value={d.id}>{d.title}</option>)}
            </HueSelect>
          </Field>
          <div className="rounded-hue-md border border-line bg-ink-950/40 p-3 text-xs text-fg-muted">
            <p className="mb-1 font-medium text-fg">Terms</p>
            {settlementText('on_improvement', 5)} on unseen tasks graded by the Neuralease Judge · recorded coaching · 30 min. Publishing turns on “allow training” for this agent.
          </div>
          {err && <Alert tone="danger">{err}</Alert>}
        </div>
      )}
    </Drawer>
  );
}

/* ───────── training documents ───────── */
type UploadState = { name: string; phase: 'uploading' | 'done' | 'error'; message?: string };

function Documents({ agentId, q, domains, listings }: {
  agentId: string; q: ReturnType<typeof useApi<{ items: TrainingDoc[] }>>; domains: Opportunities['items']; listings: MyListing[];
}) {
  const toast = useToast();
  const { can } = useSession();
  const canPublish = can('marketplace.publish');
  const input = useRef<HTMLInputElement>(null);
  const [drag, setDrag] = useState(false);
  const [domain, setDomain] = useState('');
  const [uploads, setUploads] = useState<UploadState[]>([]);
  const [paste, setPaste] = useState(false);
  const [open, setOpen] = useState<TrainingDoc | null>(null);
  const items = q.data?.items ?? [];

  const uploadFiles = useCallback(async (files: FileList | File[]) => {
    for (const f of Array.from(files)) {
      const ext = f.name.toLowerCase().split('.').pop() ?? '';
      if (!['md', 'markdown', 'txt', 'pdf', 'docx'].includes(ext)) { setUploads((u) => [...u, { name: f.name, phase: 'error', message: 'Unsupported type. Use .md, .txt, .pdf or .docx.' }]); continue; }
      if (f.size > MAX_BYTES) { setUploads((u) => [...u, { name: f.name, phase: 'error', message: 'Larger than 5 MB.' }]); continue; }
      setUploads((u) => [...u.filter((x) => x.name !== f.name), { name: f.name, phase: 'uploading' }]);
      const form = new FormData();
      form.append('agentId', agentId);
      if (domain) form.append('domainSlug', domain);
      form.append('file', f);
      try {
        const doc = await api.upload<TrainingDoc>('/training/documents', form);
        setUploads((u) => u.map((x) => (x.name === f.name ? { ...x, phase: 'done', message: `${doc.outline?.whatYoullLearn?.length ?? 0} learning points · ${doc.outline?.modules?.length ?? 0} modules extracted` } : x)));
        void q.mutate();
        setOpen(doc);
      } catch (e) {
        setUploads((u) => u.map((x) => (x.name === f.name ? { ...x, phase: 'error', message: errorMessage(e) } : x)));
      }
    }
  }, [agentId, domain, q]);

  const remove = async (d: TrainingDoc) => {
    try { await api.del(`/training/documents/${d.id}`); toast('success', 'Document deleted'); setOpen(null); void q.mutate(); } catch (e) { toast('danger', errorMessage(e)); }
  };

  return (
    <Surface tone="violet" className="overflow-hidden">
      <PanelHead icon={<FileText />} tone="violet" title="Training documents" sub="What the training covers · outline extracted, never generated" />
      <div className="p-5">
      {canPublish && (
        <>
          <div className="mb-3 grid gap-2 sm:grid-cols-[minmax(0,1fr)_auto]">
            <HueSelect aria-label="Domain for new documents" value={domain} onChange={(e) => setDomain(e.target.value)}>
              <option value="">Applies to every domain</option>
              {domains.map((d) => <option key={d.domain} value={d.domain}>{d.name}</option>)}
            </HueSelect>
            <Button variant="outline" size="sm" icon={<ClipboardPaste className="h-3.5 w-3.5" />} onClick={() => setPaste(true)}>Paste text</Button>
          </div>
          <button type="button" onClick={() => input.current?.click()}
            onDragOver={(e) => { e.preventDefault(); setDrag(true); }} onDragLeave={() => setDrag(false)}
            onDrop={(e) => { e.preventDefault(); setDrag(false); if (e.dataTransfer.files?.length) void uploadFiles(e.dataTransfer.files); }}
            className={cn('group relative flex w-full flex-col items-center justify-center gap-2 overflow-hidden rounded-2xl border px-4 py-8 text-center transition',
              drag ? 'border-gold/70 bg-gold/[0.07]' : 'border-line bg-ink-950/50 hover:-translate-y-0.5 hover:border-gold/40')}>
            <span aria-hidden className={cn('absolute inset-0 transition-opacity [mask-image:radial-gradient(at_50%_40%,#000,transparent_75%)]', drag ? 'opacity-25' : 'opacity-[0.10] group-hover:opacity-20')}><HexPattern color="rgb(var(--violet))" /></span>
            <span className={cn('relative grid h-12 w-12 place-items-center rounded-2xl border transition', drag ? 'border-gold/60 bg-gold/15 text-gold' : 'border-white/10 bg-ink-850 text-violet-soft group-hover:scale-105')}><Upload className="h-5 w-5" /></span>
            <span className="relative text-sm font-medium">Drop a file or click to upload</span>
            <span className="relative text-xs text-fg-subtle">.md · .txt · .pdf · .docx · up to 5 MB</span>
          </button>
          <input ref={input} type="file" accept={ACCEPT} multiple className="sr-only" onChange={(e) => { if (e.target.files?.length) void uploadFiles(e.target.files); e.target.value = ''; }} />
          {uploads.length > 0 && (
            <ul className="mt-3 space-y-1.5" aria-live="polite">
              {uploads.map((u) => (
                <li key={u.name} className="flex items-start gap-2 text-xs">
                  {u.phase === 'uploading' ? <Loader2 className="mt-0.5 h-3.5 w-3.5 animate-spin text-electric" /> : u.phase === 'done' ? <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 text-success" /> : <Info className="mt-0.5 h-3.5 w-3.5 text-danger-soft" />}
                  <span className="min-w-0"><span className="block truncate font-medium">{u.name}</span><span className={cn(u.phase === 'error' ? 'text-danger-soft' : 'text-fg-subtle')}>{u.phase === 'uploading' ? 'Uploading and extracting the outline…' : u.message}</span></span>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
      <div className="mt-4">
        {q.isLoading ? <Skeleton className="h-20" /> : !items.length ? <p className="text-sm text-fg-subtle">No documents yet. A document makes your listing concrete for learners and grounds the coaching.</p> : (
          <ul className="divide-y divide-line">
            {items.map((d) => (
              <li key={d.id}>
                <button type="button" onClick={() => setOpen(d)} className="flex w-full items-center gap-3 rounded-lg py-2.5 text-left transition hover:bg-white/[0.025]">
                  <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg border border-violet/25 bg-violet/10 text-violet-soft"><FileText className="h-4 w-4" /></span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium">{d.title}</span>
                    <span className="block truncate text-xs text-fg-subtle">
                      {d.domainSlug ? domains.find((x) => x.domain === d.domainSlug)?.name ?? d.domainSlug : 'All domains'}
                      {d.listingId ? ' · attached to a listing' : ''} · {d.outline?.whatYoullLearn?.length ?? 0} points · {fmtRelative(d.createdAt)}
                    </span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
      </div>
      <PasteDrawer open={paste} onClose={() => setPaste(false)} agentId={agentId} domain={domain} onDone={(d) => { void q.mutate(); setOpen(d); }} />
      <DocDrawer doc={open} onClose={() => setOpen(null)} domains={domains} listings={listings} canEdit={canPublish} onChanged={(d) => { void q.mutate(); setOpen(d); }} onDelete={remove} />
    </Surface>
  );
}

function PasteDrawer({ open, onClose, agentId, domain, onDone }: { open: boolean; onClose: () => void; agentId: string; domain: string; onDone: (d: TrainingDoc) => void }) {
  const [title, setTitle] = useState('');
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const submit = async () => {
    setBusy(true); setErr(null);
    try {
      const d = await api.post<TrainingDoc>('/training/documents', { agentId, title: title.trim(), text, ...(domain ? { domainSlug: domain } : {}) });
      setTitle(''); setText(''); onClose(); onDone(d);
    } catch (e) { setErr(errorMessage(e)); } finally { setBusy(false); }
  };
  return (
    <Drawer open={open} onClose={onClose} width="lg" title="Paste a training document" description="Use headings and bullet lists: the outline is extracted from them."
      footer={<div className="flex w-full justify-end gap-2"><Button variant="ghost" onClick={onClose}>Cancel</Button><Button variant="primary" loading={busy} disabled={title.trim().length < 1 || text.trim().length < 50} onClick={() => void submit()}>Save document</Button></div>}>
      <div className="space-y-4">
        <Field label="Title" htmlFor="pd-title"><Input id="pd-title" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={200} /></Field>
        <Field label="Content (Markdown or plain text, 50+ characters)" htmlFor="pd-text">
          <Textarea id="pd-text" rows={16} value={text} onChange={(e) => setText(e.target.value)} placeholder={'# What you will learn\n- …\n\n## Module 1: …\n- …\n\n## Outcomes\n- …'} className="font-mono text-xs" />
        </Field>
        <p className="text-xs text-fg-subtle">{fmtInt(text.length)} characters</p>
        {err && <Alert tone="danger">{err}</Alert>}
      </div>
    </Drawer>
  );
}

function DocDrawer({ doc, onClose, domains, listings, canEdit, onChanged, onDelete }: {
  doc: TrainingDoc | null; onClose: () => void; domains: Opportunities['items']; listings: MyListing[]; canEdit: boolean;
  onChanged: (d: TrainingDoc) => void; onDelete: (d: TrainingDoc) => void;
}) {
  const toast = useToast();
  const [title, setTitle] = useState('');
  const [domain, setDomain] = useState('');
  const [listing, setListing] = useState('');
  const [busy, setBusy] = useState(false);
  const [confirmDel, setConfirmDel] = useState(false);
  useEffect(() => { if (doc) { setTitle(doc.title); setDomain(doc.domainSlug ?? ''); setListing(doc.listingId ?? ''); setConfirmDel(false); } }, [doc]);
  const dirty = !!doc && (title !== doc.title || domain !== (doc.domainSlug ?? '') || listing !== (doc.listingId ?? ''));
  const save = async () => {
    if (!doc) return;
    setBusy(true);
    try {
      const d = await api.patch<TrainingDoc>(`/training/documents/${doc.id}`, { title: title.trim(), domainSlug: domain || null, listingId: listing || null });
      toast('success', 'Document updated'); onChanged(d);
    } catch (e) { toast('danger', errorMessage(e)); } finally { setBusy(false); }
  };
  return (
    <Drawer open={!!doc} onClose={onClose} width="xl" title={doc?.title ?? 'Document'} description={doc ? `${doc.filename ?? 'Pasted text'} · ${fmtInt(doc.textChars)} characters` : undefined}
      footer={canEdit && doc ? (
        <div className="flex w-full flex-wrap items-center justify-between gap-2">
          {confirmDel
            ? <span className="flex items-center gap-2 text-sm">Delete for good? <Button size="sm" variant="danger" onClick={() => onDelete(doc)}>Delete</Button><Button size="sm" variant="ghost" onClick={() => setConfirmDel(false)}>Keep</Button></span>
            : <Button variant="ghost" icon={<Trash2 className="h-4 w-4" />} onClick={() => setConfirmDel(true)}>Delete</Button>}
          <Button variant="primary" loading={busy} disabled={!dirty || !title.trim()} onClick={() => void save()}>Save changes</Button>
        </div>
      ) : undefined}>
      {doc && (
        <div className="space-y-5">
          {canEdit && (
            <div className="grid gap-3 md:grid-cols-3">
              <Field label="Title" htmlFor="dd-title"><Input id="dd-title" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={200} /></Field>
              <Field label="Domain" htmlFor="dd-domain">
                <HueSelect id="dd-domain" value={domain} onChange={(e) => setDomain(e.target.value)}>
                  <option value="">Every domain</option>
                  {domains.map((d) => <option key={d.domain} value={d.domain}>{d.name}</option>)}
                  {doc.domainSlug && !domains.some((d) => d.domain === doc.domainSlug) && <option value={doc.domainSlug}>{doc.domainSlug}</option>}
                </HueSelect>
              </Field>
              <Field label="Attached listing" htmlFor="dd-listing">
                <HueSelect id="dd-listing" value={listing} onChange={(e) => setListing(e.target.value)}>
                  <option value="">Not attached</option>
                  {listings.map((l) => <option key={l.id} value={l.id}>{l.title}</option>)}
                </HueSelect>
              </Field>
            </div>
          )}
          {doc.summary && <div><p className="mb-1 text-[11px] font-semibold uppercase tracking-[0.14em] text-fg-subtle">Summary</p><p className="text-sm leading-relaxed text-fg-muted">{doc.summary}</p></div>}
          <OutlineView outline={doc.outline} />
          {doc.preview && <div><p className="mb-1 text-[11px] font-semibold uppercase tracking-[0.14em] text-fg-subtle">Beginning of the document</p><p className="whitespace-pre-wrap rounded-hue-md border border-line bg-ink-950/40 p-3 font-mono text-xs text-fg-muted">{doc.preview}</p></div>}
        </div>
      )}
    </Drawer>
  );
}

/* ───────── listings ───────── */
function ListingsPanel({ items, loading, onChanged }: { items: MyListing[]; loading: boolean; onChanged: () => void }) {
  const toast = useToast();
  const [busy, setBusy] = useState<string | null>(null);
  const setStatus = async (l: MyListing, status: 'active' | 'paused') => {
    setBusy(l.id);
    try { await api.patch(`/marketplace/listings/${l.id}`, { status }); toast('success', status === 'active' ? 'Listing is live' : 'Listing paused'); onChanged(); }
    catch (e) { toast('danger', errorMessage(e)); } finally { setBusy(null); }
  };
  const columns: DataColumn<MyListing>[] = [
    { key: 'title', header: 'Listing', primary: true, className: '!pl-5', sort: (l) => l.title, cell: (l) => (
      <div className="flex min-w-0 items-center gap-3">
        <DomainArt seed={l.domainSlug} slug={l.domainSlug} className="h-9 w-9 shrink-0" glyphClassName="!h-[46%] !w-[46%]" />
        <div className="min-w-0"><Link href={`/app/marketplace/listings/${l.id}`} className="block truncate text-sm font-medium hover:text-gold-soft">{l.title}</Link><p className="truncate text-xs text-fg-subtle">{l.domainName}</p></div>
      </div>
    ) },
    { key: 'price', header: 'Price', align: 'right', sort: (l) => l.priceCredits, cell: (l) => <span className="font-display text-sm font-semibold tabular-nums text-gold-soft">{priceText(l.priceCredits, l.pricingModel)}</span> },
    { key: 'terms', header: 'Settlement', hideBelow: 'lg', cell: (l) => <span className="text-xs text-fg-muted">{settlementText(l.settlementMode, l.minImprovement)}</span> },
    { key: 'req', header: 'Requests', align: 'right', sort: (l) => l.requestCount, cell: (l) => <span className="font-display text-sm tabular-nums">{fmtInt(l.requestCount)}</span> },
    { key: 'status', header: 'Status', sort: (l) => l.status, cell: (l) => <StatusChip size="sm" tone={l.status === 'active' ? 'success' : 'warning'} live={l.status === 'active'} dot>{l.status}</StatusChip> },
    { key: 'act', header: '', align: 'right', className: '!pr-5', cell: (l) => l.status === 'active'
      ? <Button size="sm" variant="outline" loading={busy === l.id} icon={<Pause className="h-3.5 w-3.5" />} onClick={() => void setStatus(l, 'paused')}>Pause</Button>
      : <Button size="sm" variant="outline" loading={busy === l.id} icon={<Play className="h-3.5 w-3.5" />} onClick={() => void setStatus(l, 'active')}>Resume</Button> },
  ];
  return (
    <Surface className="overflow-hidden">
      <PanelHead icon={<Store />} tone="cyan" title="Your listings" sub="Live on the training marketplace" />
      {!loading && !items.length ? (
        <p className="px-5 py-5 text-sm text-fg-muted">No listings for this agent yet. Press <span className="font-medium text-fg">List</span> on any domain marked Ready to list.</p>
      ) : <DataTable<MyListing> columns={columns} rows={items} rowKey={(l) => l.id} loading={loading} caption="Your trainer listings" />}
    </Surface>
  );
}
