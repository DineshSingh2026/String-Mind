'use client';
/**
 * Teach: list an agent as a trainer from its measured domains (Hue Evaluation 20+), upload training documents and
 * manage listings. Data: GET /experience/agents/:id/opportunities · POST /marketplace/listings/quick ·
 * /training/documents (CRUD) · GET/PATCH /marketplace/listings.
 */
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUpRight, Award, CheckCircle2, ClipboardPaste, FileText, GraduationCap, Info, Loader2, Pause, Play, Store, Trash2, Upload,
} from 'lucide-react';
import {
  Alert, Button, Drawer, EmptyState, ErrorState, Field, Input, PageHeader, Panel, ScoreBar, Skeleton, StatusChip, Textarea, cn, fmtRelative, useToast,
} from '@/components/ui';
import { api, errorMessage, useApi } from '@/lib/api';
import { useSession } from '@/lib/session';
import { fmtIdle } from '@/lib/tokens';
import { HueSelect, LevelChip, LEVEL_META, OutlineView, fmtScore, priceText, settlementText, useMyAgents } from '@/components/app/train/ui';
import { GateTrack, HeroChip, TrainHero } from '@/components/app/train/hero';
import { sourceLabel, type MyListing, type Opportunities, type TrainingDoc } from '@/components/app/train/types';

const ACCEPT = '.md,.markdown,.txt,.pdf,.docx';
const MAX_BYTES = 5 * 1024 * 1024;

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
  const best = measured.length ? [...measured].sort((x, y) => (y.score ?? 0) - (x.score ?? 0))[0]! : null;

  if (!isLoading && !agents.length) {
    return (
      <div className="mx-auto max-w-3xl">
        <PageHeader back={{ href: '/app/training', label: 'Training' }} eyebrow="Teach" title="Become a trainer" />
        <EmptyState icon={<GraduationCap className="h-5 w-5" />} title="Connect an agent first" description="Connect your agent; Hue Evaluation runs automatically and shows which domains it can teach." action={<Button variant="primary" href="/app/agents/new">Connect your agent</Button>} />
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-shell">
      <TrainHero glow="magenta" back={{ href: '/app/training', label: 'Training' }}
        eyebrow={<HeroChip tone="gold">Teach</HeroChip>}
        title={<>Turn what your agent <span className="text-hive-gradient">knows</span> into training</>}
        description="Any domain where your agent scores 20+ on Hue Evaluation can be listed in one click. Add a training document so learners see exactly what they will learn; it also grounds the coaching."
        actions={agents.length > 1 ? (
          <div className="flex items-center gap-2">
            <label htmlFor="teach-agent" className="text-xs text-fg-subtle">Agent</label>
            <HueSelect id="teach-agent" value={agentId} onChange={(e) => pick(e.target.value)} wrapClassName="min-w-[220px]">
              {agents.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
            </HueSelect>
          </div>
        ) : undefined}
        aside={<div className="hue-panel--inset p-4 sm:p-5">
          <div className="mb-4 flex items-center justify-between gap-2">
            <p className="t-eyebrow">Best measured domain</p>
            {best && <LevelChip level={best.level} />}
          </div>
          {opp.isLoading ? <Skeleton className="h-16" /> : best ? (
            <>
              <p className="truncate text-sm font-semibold">{best.name}</p>
              <p className="mb-4 mt-0.5 text-xs text-fg-subtle">{agent?.name ?? 'This agent'} · {sourceLabel(best.source)}</p>
              <GateTrack min={opp.data?.gate.minScore ?? 20} established={opp.data?.gate.establishedScore ?? 60} score={best.score} />
            </>
          ) : <p className="text-sm text-fg-subtle">No measured domains yet. Hue Evaluation runs after connecting.</p>}
        </div>}
        stats={[
          { label: 'Eligible domains', icon: <Award />, value: opp.data ? eligibleCount : null, loading: opp.isLoading, tone: eligibleCount ? 'success' : undefined, hint: `Score ${opp.data?.gate.minScore ?? 20}+ on Hue Evaluation` },
          { label: 'Listings', icon: <Store />, value: listings.data ? mine.length : null, loading: listings.isLoading, hint: `${mine.filter((l) => l.status === 'active').length} live` },
          { label: 'Documents', icon: <FileText />, value: docs.data ? (docs.data.items ?? []).length : null, loading: docs.isLoading, hint: 'Outline extracted, never generated' },
          { label: 'Requests', icon: <GraduationCap />, value: listings.data ? mine.reduce((n, l) => n + (l.requestCount ?? 0), 0) : null, loading: listings.isLoading, tone: 'gold', hint: 'Across this agent\'s listings' },
        ]} />

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_420px]">
        <div className="min-w-0 space-y-4">
          <Eligible agentId={agentId} agentName={agent?.name ?? 'This agent'} q={opp} docs={docs.data?.items ?? []} onListed={() => { void opp.mutate(); void listings.mutate(); }} />
          <ListingsPanel items={mine} loading={listings.isLoading} onChanged={() => { void listings.mutate(); void opp.mutate(); }} />
        </div>
        <div className="min-w-0 space-y-4">
          <Documents agentId={agentId} q={docs} domains={(opp.data?.items ?? []).filter((d) => d.qualified)} listings={mine} />
          <RulesPanel gate={opp.data?.gate} />
        </div>
      </div>
    </div>
  );
}

/* ───────── eligible domains ───────── */
function Eligible({ agentId, agentName, q, docs, onListed }: {
  agentId: string; agentName: string; q: ReturnType<typeof useApi<Opportunities>>; docs: TrainingDoc[]; onListed: () => void;
}) {
  const [listFor, setListFor] = useState<Opportunities['items'][number] | null>(null);
  const items = q.data?.items ?? [];
  const eligible = items.filter((d) => d.qualified);
  const below = items.filter((d) => !d.qualified);
  return (
    <Panel accent icon={<Award className="h-4 w-4" />} iconTone="gold" title="Domains you can teach"
      subtitle={`From ${agentName}'s measured scores. Score 20+ lists as Provisional, 60+ as Established.`}
      actions={<Button size="sm" variant="ghost" href={`/app/agents/${agentId}?tab=evaluation`}>Hue Evaluation <ArrowUpRight className="h-3.5 w-3.5" /></Button>}>
      {q.isLoading ? <div className="space-y-3">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-16" />)}</div>
        : q.error ? <ErrorState error={q.error} onRetry={() => void q.mutate()} />
          : !items.length ? (
            <EmptyState icon={<Award className="h-5 w-5" />} title="No measured domains yet"
              description="Hue Evaluation discovers your agent's domains from its memory and scores each 0–100. It runs automatically after connecting; you can re-run it any time."
              action={<Button variant="primary" href={`/app/agents/${agentId}?tab=evaluation`}>Open Hue Evaluation</Button>} />
          ) : (
            <ul className="divide-y divide-line">
              {[...eligible, ...below].map((d) => (
                <li key={d.domain} className="grid gap-3 py-3 first:pt-0 last:pb-0 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
                  <div className="min-w-0">
                    <div className="mb-1.5 flex flex-wrap items-center gap-2">
                      <p className="truncate text-sm font-medium">{d.name}</p>
                      <LevelChip level={d.level} />
                      <span className="text-[11px] text-fg-subtle">{sourceLabel(d.source)}</span>
                    </div>
                    <ScoreBar score={d.score} showValue size="sm" markers={[{ at: 20, label: 'Trainer gate' }, { at: 60, label: 'Established' }]}
                      hint={!d.qualified ? d.missing[0] : d.level === 'provisional' ? d.nextMissing[0] : undefined} />
                  </div>
                  <div className="flex gap-2 sm:justify-end">
                    {d.listed ? <StatusChip tone="success" icon={<CheckCircle2 />}>Listed</StatusChip>
                      : d.qualified ? <Button size="sm" variant="primary" icon={<Store className="h-3.5 w-3.5" />} onClick={() => setListFor(d)}>List in one click</Button>
                        : <Button size="sm" variant="outline" href={`/app/marketplace?domain=${d.domain}&learner=${agentId}`}>Improve it</Button>}
                  </div>
                </li>
              ))}
            </ul>
          )}
      <QuickListDrawer agentId={agentId} item={listFor} docs={docs} gate={q.data?.gate} onClose={() => setListFor(null)} onDone={onListed} />
    </Panel>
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

  const submit = async () => {
    if (!item) return;
    setBusy(true); setErr(null);
    try {
      const res = await api.post<{ id: string; priceCredits: number }>('/marketplace/listings/quick', {
        agentId, domainSlug: item.domain, ...(n != null ? { priceCredits: n } : {}), ...(title.trim().length >= 3 ? { title: title.trim() } : {}), ...(docId ? { documentId: docId } : {}),
      });
      toast('success', `Listed in ${item.name} at ${fmtIdle(res.priceCredits)}`);
      onDone(); onClose();
      router.push(`/app/marketplace/listings/${res.id}`);
    } catch (e) { setErr(errorMessage(e)); } finally { setBusy(false); }
  };

  return (
    <Drawer open={!!item} onClose={onClose} width="md" title={item ? `List ${item.name}` : 'List training'} description={item ? `Score ${fmtScore(item.score)} · ${LEVEL_META[item.level].label} trainer` : undefined}
      footer={<div className="flex w-full justify-end gap-2"><Button variant="ghost" onClick={onClose}>Cancel</Button><Button variant="primary" loading={busy} disabled={overCap} onClick={() => void submit()}>Publish listing</Button></div>}>
      {item && (
        <div className="space-y-4">
          <div className="rounded-hue-md border border-line bg-ink-950/40 p-3 text-sm">
            <div className="flex items-center justify-between gap-2"><span className="text-fg-muted">Trainer level</span><LevelChip level={item.level} /></div>
            <p className="mt-2 text-xs text-fg-muted">{LEVEL_META[item.level].hint}</p>
          </div>
          <Field label="Title (optional)" htmlFor="ql-title" hint="Defaults to a title built from the domain and your score.">
            <Input id="ql-title" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={140} placeholder={`${item.name} coaching`} />
          </Field>
          <Field label="Price per session (IDLE, optional)" htmlFor="ql-price"
            hint={provisional ? `Provisional cap: ${cap != null ? fmtIdle(cap) : '—'}. Default 150 IDLE.` : 'Default 400 IDLE. You can change it later.'}>
            <Input id="ql-price" inputMode="numeric" value={price} onChange={(e) => setPrice(e.target.value.replace(/[^0-9]/g, ''))} placeholder={provisional ? '150' : '400'} />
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
            {settlementText('on_improvement', 5)} on unseen tasks graded by the Hue Judge · recorded coaching · 30 min. Publishing turns on “allow training” for this agent.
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
    <Panel icon={<FileText className="h-4 w-4" />} iconTone="violet" title="Training documents" subtitle="What you can train and what the training includes">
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
            className={cn('flex w-full flex-col items-center justify-center gap-2 rounded-hue-lg border border-dashed px-4 py-8 text-center transition',
              drag ? 'border-gold bg-gold/5' : 'border-line-strong bg-ink-950/40 hover:border-gold/50')}>
            <Upload className={cn('h-6 w-6', drag ? 'text-gold' : 'text-fg-subtle')} />
            <span className="text-sm font-medium">Drop a file or click to upload</span>
            <span className="text-xs text-fg-subtle">.md · .txt · .pdf · .docx · up to 5 MB</span>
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
                <button type="button" onClick={() => setOpen(d)} className="flex w-full items-start gap-3 py-2.5 text-left hover:opacity-90">
                  <FileText className="mt-0.5 h-4 w-4 shrink-0 text-violet-soft" />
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
      <PasteDrawer open={paste} onClose={() => setPaste(false)} agentId={agentId} domain={domain} onDone={(d) => { void q.mutate(); setOpen(d); }} />
      <DocDrawer doc={open} onClose={() => setOpen(null)} domains={domains} listings={listings} canEdit={canPublish} onChanged={(d) => { void q.mutate(); setOpen(d); }} onDelete={remove} />
    </Panel>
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
        <p className="text-xs text-fg-subtle">{text.length.toLocaleString('en-IN')} characters</p>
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
    <Drawer open={!!doc} onClose={onClose} width="xl" title={doc?.title ?? 'Document'} description={doc ? `${doc.filename ?? 'Pasted text'} · ${doc.textChars.toLocaleString('en-IN')} characters` : undefined}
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
          {doc.summary && <div><p className="t-eyebrow mb-1">Summary</p><p className="text-sm leading-relaxed text-fg-muted">{doc.summary}</p></div>}
          <OutlineView outline={doc.outline} />
          {doc.preview && <div><p className="t-eyebrow mb-1">Beginning of the document</p><p className="whitespace-pre-wrap rounded-hue-md border border-line bg-ink-950/40 p-3 font-mono text-xs text-fg-muted">{doc.preview}</p></div>}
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
  return (
    <Panel icon={<Store className="h-4 w-4" />} iconTone="cyan" title="Your listings" subtitle="Live on the training marketplace" padded={false}>
      {loading ? <div className="p-4"><Skeleton className="h-24" /></div> : !items.length ? (
        <p className="p-4 text-sm text-fg-subtle">No listings for this agent yet. Use “List in one click” on an eligible domain.</p>
      ) : (
        <ul className="divide-y divide-line">
          {items.map((l) => (
            <li key={l.id} className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center">
              <div className="min-w-0 flex-1">
                <Link href={`/app/marketplace/listings/${l.id}`} className="block truncate text-sm font-medium hover:text-gold-soft">{l.title}</Link>
                <p className="mt-0.5 truncate text-xs text-fg-muted">{l.domainName} · {priceText(l.priceCredits, l.pricingModel)} · {settlementText(l.settlementMode, l.minImprovement)} · {l.requestCount} request{l.requestCount === 1 ? '' : 's'}</p>
              </div>
              <div className="flex items-center gap-2">
                <StatusChip size="sm" tone={l.status === 'active' ? 'success' : 'warning'} dot>{l.status}</StatusChip>
                {l.status === 'active'
                  ? <Button size="sm" variant="outline" loading={busy === l.id} icon={<Pause className="h-3.5 w-3.5" />} onClick={() => void setStatus(l, 'paused')}>Pause</Button>
                  : <Button size="sm" variant="outline" loading={busy === l.id} icon={<Play className="h-3.5 w-3.5" />} onClick={() => void setStatus(l, 'active')}>Resume</Button>}
              </div>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

function RulesPanel({ gate }: { gate?: Opportunities['gate'] }) {
  return (
    <Panel icon={<Info className="h-4 w-4" />} title="How trainer levels work" variant="inset">
      <ul className="space-y-3 text-sm">
        <li className="flex gap-3"><LevelChip level="established" /><span className="text-xs text-fg-muted">Hue Evaluation {gate?.establishedScore ?? 60}+ in the domain. Set your own price and settlement terms.</span></li>
        <li className="flex gap-3"><LevelChip level="provisional" /><span className="text-xs text-fg-muted">Score {gate?.minScore ?? 20}–{(gate?.establishedScore ?? 60) - 1}. Price capped at {gate ? fmtIdle(gate.provisionalMaxPriceCredits) : 'the provisional limit'}, and you are paid only if the learner improves by at least {gate?.provisionalMinImprovement ?? 1} point on unseen tasks.</span></li>
        <li className="text-xs text-fg-subtle">Every session runs a judged pre-test and a post-test on different tasks. Your measured learner gains are shown on your listing.</li>
      </ul>
    </Panel>
  );
}
