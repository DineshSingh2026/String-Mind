'use client';
import { Suspense, useState, type DragEvent, type ReactNode } from 'react';
import { useSearchParams } from 'next/navigation';
import { BadgeCheck, BookOpen, Brain, Check, ChevronDown, FileText, Library, Plus, Search, ShoppingCart, Store, Trash2, Upload, X } from 'lucide-react';
import { DOMAINS } from '@aix/shared';
import {
  Alert, Badge, Button, Checkbox, DataTable, ErrorState, Field, Input, Modal, PageStagger, PillTabs, Select, Skeleton, Textarea, cn,
  fmtCredits, fmtDate, type DataColumn,
} from '@/components/ui';
import { HexAvatar } from '@/components/brand/HexAvatar';
import { PageHeader, btnPrimary, btnSecondary } from '@/components/v2';
import { Chip, Empty, Section as V2Section, SummaryStrip } from '@/components/v2/app/kit';
import { ApiError, api, useApi } from '@/lib/api';
import { useSession } from '@/lib/session';
import { ConfirmModal, GridSkeleton, LearningTypeBadge, ListSkeleton, StatusPill, domainName, titleCase, useAction } from '@/components/app/primitives';
import { listOf, type Agent, type Paged } from '@/components/app/types';

/* Assumed shapes (API.md names fields only for create bodies). */
interface Source { id: string; name: string; description?: string | null; type: string; visibility: string; domainSlug?: string | null; agentId?: string | null; licence?: string | null; documentsCount?: number; createdAt?: string }
interface Doc { id: string; title: string; status?: string; chunks?: number; chunkCount?: number; sizeBytes?: number; createdAt: string; flagged?: boolean }
interface Hit { chunkId: string; content: string; score: number; document: { id: string; title: string }; source: { id: string; name: string } }
interface Artefact { id: string; sessionId?: string | null; agentId?: string; type?: string; learningType?: string; title?: string | null; content?: string | null; summary?: string | null; status: string; domainSlug?: string | null; createdAt: string }
interface Memory { id: string; agentId?: string; content: string; type?: string; createdAt: string; agent?: { name: string } | null }
interface XListing { id: string; title: string; description?: string | null; category?: string; domainSlug?: string | null; licence?: string; priceCredits: number; contributor?: { name: string } | null; qualityScore?: number | null; usageRestrictions?: string | null; moderation?: string; status?: string; earnings?: number | null; salesCount?: number | null }
interface Licence { id: string; listing?: { id: string; title: string } | null; listingTitle?: string; agent?: { name: string } | null; createdAt: string; priceCredits?: number; status?: string }

type TabKey = 'sources' | 'search' | 'artefacts' | 'memories' | 'licensed' | 'exchange';
const ACCEPT = ['.txt', '.md', '.csv', '.json'];

const SECTIONS: { value: TabKey; label: string; hint: string; icon: typeof Library }[] = [
  { value: 'sources', label: 'Sources', hint: 'Documents your agents retrieve from', icon: Library },
  { value: 'search', label: 'Search', hint: 'Try retrieval with citations', icon: Search },
  { value: 'artefacts', label: 'Learning artefacts', hint: 'What training produced', icon: BookOpen },
  { value: 'memories', label: 'Memories', hint: 'What your agents remember', icon: FileText },
  { value: 'licensed', label: 'Licensed', hint: 'Knowledge you bought', icon: ShoppingCart },
  { value: 'exchange', label: 'Knowledge exchange', hint: 'Buy and sell verified packs', icon: Store },
];

export default function KnowledgePage() {
  return <Suspense fallback={<Skeleton className="h-[60vh] w-full" />}><KnowledgeBank /></Suspense>;
}

function KnowledgeBank() {
  /* ?tab= deep-links a section (the course page links to ?tab=memories) */
  const wanted = useSearchParams().get('tab');
  const [tab, setTab] = useState<TabKey>(() => SECTIONS.find((x) => x.value === wanted)?.value ?? 'sources');
  const [create, setCreate] = useState(false);
  const { can } = useSession();
  /* the same keys the sections use, so the stat strip costs no extra requests */
  const sources = useApi<Source[] | Paged<Source>>('/knowledge/sources');
  const artefacts = useApi<Artefact[] | Paged<Artefact>>('/knowledge/artefacts');
  const memories = useApi<Memory[] | Paged<Memory>>('/knowledge/memories');
  const licences = useApi<Licence[] | Paged<Licence>>('/knowledge-exchange/licences');
  const nSources = sources.data ? listOf(sources.data).length : null;
  const arts = listOf(artefacts.data);
  const pending = arts.filter((a) => ['pending', 'pending_approval', 'proposed'].includes(a.status)).length;
  const nMem = memories.data ? listOf(memories.data).length : null;
  const nLic = licences.data ? listOf(licences.data).length : null;
  return (
    <PageStagger className="space-y-6">
      <PageHeader key="head" title="Knowledge bank"
        sub={<>What your agents retrieve with citations, what training taught them, their memories and licensed knowledge.{pending ? <> <button type="button" onClick={() => setTab('artefacts')} className="font-semibold text-gold underline-offset-4 hover:underline">{pending} artefact{pending === 1 ? '' : 's'} to review</button></> : artefacts.data ? <span className="text-fg-subtle"> Nothing waiting for review.</span> : null}</>}
        right={<div className="flex flex-wrap gap-2">
          <button type="button" className={btnSecondary} onClick={() => setTab('search')}><Search aria-hidden className="h-4 w-4" />Test retrieval</button>
          {can('knowledge.write') && <button type="button" className={btnPrimary} onClick={() => { setTab('sources'); setCreate(true); }}><Plus aria-hidden className="h-4 w-4" />New source</button>}
        </div>} />
      <SummaryStrip key="sum" items={[
        { label: 'Sources', value: nSources ?? '—', hint: 'retrieved with citations', loading: sources.isLoading },
        { label: 'Learning artefacts', value: artefacts.data ? arts.length : '—', hint: pending ? <span className="font-semibold text-gold">{pending} waiting for you</span> : 'from training sessions', loading: artefacts.isLoading },
        { label: 'Memories', value: nMem ?? '—', hint: 'injected into context', loading: memories.isLoading },
        { label: 'Licences', value: nLic ?? '—', hint: 'bought from the exchange', loading: licences.isLoading },
      ]} />
      <div key="body" className="min-w-0 space-y-4">
        <PillTabs<TabKey> ariaLabel="Knowledge sections" className="hue-fade-x" value={tab} onChange={setTab} items={SECTIONS.map((x) => ({
          value: x.value, label: x.label,
          count: x.value === 'sources' ? nSources ?? undefined : x.value === 'artefacts' ? (artefacts.data ? arts.length : undefined) : x.value === 'memories' ? nMem ?? undefined : x.value === 'licensed' ? nLic ?? undefined : undefined,
        }))} />
        <section className="min-w-0" aria-label={SECTIONS.find((x) => x.value === tab)?.label}>
          {tab === 'sources' && <Sources create={create} setCreate={setCreate} />}
          {tab === 'search' && <SearchPlayground />}
          {tab === 'artefacts' && <Artefacts />}
          {tab === 'memories' && <Memories />}
          {tab === 'licensed' && <Licensed />}
          {tab === 'exchange' && <Exchange />}
        </section>
      </div>
    </PageStagger>
  );
}

/** Empty state inside one quiet panel. */
function EmptyPanel({ icon, title, body, action }: { icon: ReactNode; title: string; body: string; action?: ReactNode }) {
  return <div className="v2-card rounded-xl"><Empty icon={icon} title={title} body={body} action={action} /></div>;
}

function Sources({ create, setCreate }: { create: boolean; setCreate: (v: boolean) => void }) {
  const { can } = useSession();
  const { data, error, isLoading, mutate } = useApi<Source[] | Paged<Source>>('/knowledge/sources');
  const sources = listOf(data);
  const [open, setOpen] = useState<string | null>(null);
  return (
    <>
      {isLoading ? <ListSkeleton /> : error ? <ErrorState error={error} onRetry={() => mutate()} /> : !sources.length ? (
        <EmptyPanel icon={<Library />} title="No knowledge sources yet"
          body="Create a source, then upload documents. Agents retrieve relevant chunks with citations at answer time."
          action={can('knowledge.write') ? <div className="flex flex-wrap justify-center gap-2"><Button variant="primary" onClick={() => setCreate(true)}>Create a source</Button><Button variant="outline" href="/app/hive">See the Neuralease map</Button></div> : undefined} />
      ) : (
        <V2Section title={<>Sources <span className="ml-1 font-normal text-fg-subtle">{sources.length}</span></>} sub="Open a source to see, upload or delete its documents." flush>
          <ul className="divide-y divide-line">
            {sources.map((s) => (
              <li key={s.id}>
                <button className="v2-row flex min-h-[60px] w-full items-center gap-3 px-5 py-3 text-left sm:px-6" aria-expanded={open === s.id} onClick={() => setOpen(open === s.id ? null : s.id)}>
                  <span className="min-w-0 flex-1"><span className="block truncate text-[14px] font-semibold text-fg">{s.name}</span><span className="block truncate text-[12.5px] text-fg-subtle">{[titleCase(s.type), s.domainSlug ? domainName(s.domainSlug) : null, s.licence || null].filter(Boolean).join(' · ')}</span></span>
                  {s.documentsCount != null && <span className="hidden whitespace-nowrap text-[12.5px] tabular-nums text-fg-muted sm:inline">{s.documentsCount} doc{s.documentsCount === 1 ? '' : 's'}</span>}
                  <Chip tone="muted">{titleCase(s.visibility)}</Chip>
                  <ChevronDown aria-hidden className={cn('h-4 w-4 shrink-0 text-fg-subtle transition', open === s.id && 'rotate-180')} />
                </button>
                {open === s.id && <Documents source={s} canWrite={can('knowledge.write')} />}
              </li>
            ))}
          </ul>
          {sources.length < 3 && can('knowledge.write') && !open && (
            <button type="button" onClick={() => setOpen(sources[0]!.id)} className="v2-row flex min-h-[56px] w-full items-center gap-3 border-t border-line px-5 py-3 text-left sm:px-6">
              <Upload aria-hidden className="h-4 w-4 shrink-0 text-fg-subtle" />
              <span className="min-w-0 flex-1"><span className="block text-[13.5px] font-medium text-fg">Add a document to {sources[0]!.name}</span><span className="block text-[12.5px] text-fg-subtle">Drop {ACCEPT.join(', ')} files or paste text. Agents retrieve it with citations at answer time.</span></span>
            </button>
          )}
        </V2Section>
      )}
      <CreateSourceModal open={create} onClose={() => setCreate(false)} onCreated={() => { setCreate(false); mutate(); }} />
    </>
  );
}

function CreateSourceModal({ open, onClose, onCreated }: { open: boolean; onClose: () => void; onCreated: () => void }) {
  const { data: agents } = useApi<Agent[] | Paged<Agent>>(open ? '/agents' : null);
  const [f, setF] = useState({ name: '', description: '', type: 'documents', visibility: 'private', domainSlug: '', agentId: '', licence: 'proprietary', ownershipAttested: false });
  const { busy, run } = useAction();
  const submit = async () => {
    const r = await run('c', () => api.post('/knowledge/sources', { ...f, domainSlug: f.domainSlug || undefined, agentId: f.agentId || undefined }), 'Source created');
    if (r !== undefined) onCreated();
  };
  return (
    <Modal open={open} onClose={onClose} title="New knowledge source" size="lg" footer={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button variant="primary" loading={busy === 'c'} disabled={!f.name.trim() || !f.ownershipAttested} onClick={submit}>Create</Button></>}>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Name" htmlFor="sn" required><Input id="sn" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
        <Field label="Type" htmlFor="st"><Select id="st" value={f.type} onChange={(e) => setF({ ...f, type: e.target.value })}>{['documents', 'faq', 'dataset', 'policy', 'notes'].map((t) => <option key={t} value={t}>{titleCase(t)}</option>)}</Select></Field>
        <Field label="Visibility" htmlFor="sv"><Select id="sv" value={f.visibility} onChange={(e) => setF({ ...f, visibility: e.target.value })}><option value="private">Private (my org)</option><option value="org_network">Private network</option><option value="public">Public</option></Select></Field>
        <Field label="Domain" htmlFor="sd"><Select id="sd" value={f.domainSlug} onChange={(e) => setF({ ...f, domainSlug: e.target.value })}><option value="">None</option>{DOMAINS.map((d) => <option key={d.slug} value={d.slug}>{d.name}</option>)}</Select></Field>
        <Field label="Attach to agent" htmlFor="sa"><Select id="sa" value={f.agentId} onChange={(e) => setF({ ...f, agentId: e.target.value })}><option value="">Organisation-wide</option>{listOf(agents).map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</Select></Field>
        <Field label="Licence" htmlFor="sl"><Select id="sl" value={f.licence} onChange={(e) => setF({ ...f, licence: e.target.value })}>{['proprietary', 'cc-by-4.0', 'cc-by-sa-4.0', 'cc0', 'mit'].map((l) => <option key={l} value={l}>{l}</option>)}</Select></Field>
        <div className="sm:col-span-2"><Field label="Description" htmlFor="sdesc"><Textarea id="sdesc" value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} /></Field></div>
        <div className="sm:col-span-2"><Checkbox checked={f.ownershipAttested} onChange={(v) => setF({ ...f, ownershipAttested: v })} label="I confirm my organisation owns this content or has the rights to use it under the selected licence." /></div>
      </div>
    </Modal>
  );
}

function Documents({ source, canWrite }: { source: Source; canWrite: boolean }) {
  const { data, error, isLoading, mutate } = useApi<Doc[] | Paged<Doc>>(`/knowledge/sources/${source.id}/documents`);
  const docs = listOf(data);
  const [drag, setDrag] = useState(false);
  const [paste, setPaste] = useState(false);
  const [text, setText] = useState({ title: '', text: '' });
  const [del, setDel] = useState<Doc | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const { busy, run } = useAction();

  const uploadFiles = async (files: FileList | File[]) => {
    setErr(null);
    for (const file of Array.from(files)) {
      if (!ACCEPT.some((ext) => file.name.toLowerCase().endsWith(ext))) { setErr(`${file.name}: only ${ACCEPT.join(', ')} files are supported`); continue; }
      const fd = new FormData(); fd.append('file', file);
      await run('up', async () => {
        try { return await api.upload(`/knowledge/sources/${source.id}/documents`, fd); } catch (e) {
          if (e instanceof ApiError && e.status === 409) setErr(`${file.name}: this content already exists in another organisation and was flagged for plagiarism review.`);
          throw e;
        }
      }, `${file.name} uploaded — processing`);
    }
    mutate();
  };
  const onDrop = (e: DragEvent) => { e.preventDefault(); setDrag(false); if (e.dataTransfer.files.length) void uploadFiles(e.dataTransfer.files); };

  return (
    <div className="space-y-4 border-t border-line bg-ink-850 px-5 py-4 sm:px-6">
      {canWrite && (
        <>
          <label onDragOver={(e) => { e.preventDefault(); setDrag(true); }} onDragLeave={() => setDrag(false)} onDrop={onDrop}
            className={cn('flex cursor-pointer flex-col items-center justify-center gap-1.5 rounded-xl border border-dashed p-5 text-center text-sm transition', drag ? 'border-navy bg-navy/[0.04]' : 'border-line-strong bg-ink-900 hover:border-gold')}>
            <Upload className="h-5 w-5 text-fg-subtle" aria-hidden />
            <span><span className="font-medium text-fg">Drop files</span> or click to browse</span>
            <span className="text-xs text-fg-subtle">{ACCEPT.join(', ')}</span>
            <input type="file" multiple accept={ACCEPT.join(',')} className="sr-only" onChange={(e) => e.target.files && uploadFiles(e.target.files)} disabled={busy === 'up'} />
          </label>
          <div className="flex items-center gap-2">
            <Button size="sm" variant="ghost" onClick={() => setPaste(!paste)}>{paste ? 'Hide' : 'Or paste text'}</Button>
            {busy === 'up' && <span className="text-xs text-fg-muted">Uploading…</span>}
          </div>
          {paste && (
            <div className="space-y-3 rounded-xl border border-line bg-ink-900 p-3">
              <Field label="Title" htmlFor={`pt${source.id}`}><Input id={`pt${source.id}`} value={text.title} onChange={(e) => setText({ ...text, title: e.target.value })} /></Field>
              <Field label="Text" htmlFor={`px${source.id}`}><Textarea id={`px${source.id}`} value={text.text} onChange={(e) => setText({ ...text, text: e.target.value })} /></Field>
              <Button size="sm" variant="primary" loading={busy === 'paste'} disabled={!text.title.trim() || !text.text.trim()} onClick={async () => {
                const r = await run('paste', () => api.post(`/knowledge/sources/${source.id}/documents`, text), 'Document added');
                if (r !== undefined) { setText({ title: '', text: '' }); mutate(); }
              }}>Add document</Button>
            </div>
          )}
          {err && <Alert tone="warning">{err}</Alert>}
        </>
      )}
      {isLoading ? <ListSkeleton rows={2} /> : error ? <ErrorState error={error} onRetry={() => mutate()} /> : !docs.length ? <p className="text-sm text-fg-subtle">No documents yet.</p> : (
        <ul className="divide-y divide-line overflow-hidden rounded-xl border border-line bg-ink-900">
          {docs.map((d) => (
            <li key={d.id} className="flex min-h-[44px] items-center gap-3 px-3 py-1.5 text-sm">
              <FileText className="h-4 w-4 shrink-0 text-fg-subtle" aria-hidden />
              <span className="min-w-0 flex-1 truncate">{d.title}</span>
              {d.flagged && <Badge tone="danger">Flagged</Badge>}
              {d.status && <StatusPill status={d.status} />}
              {(d.chunkCount ?? d.chunks) != null && <span className="hidden text-xs text-fg-subtle sm:inline">{d.chunkCount ?? d.chunks} chunks</span>}
              <span className="hidden text-xs text-fg-subtle sm:inline">{fmtDate(d.createdAt)}</span>
              {canWrite && <button className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-fg-muted hover:bg-ink-800 hover:text-danger" aria-label={`Delete ${d.title}`} onClick={() => setDel(d)}><Trash2 className="h-4 w-4" /></button>}
            </li>
          ))}
        </ul>
      )}
      <ConfirmModal open={!!del} onClose={() => setDel(null)} title="Delete document?" danger confirmLabel="Delete" loading={busy === 'del'} description={del?.title}
        onConfirm={async () => { await run('del', () => api.del(`/knowledge/documents/${del!.id}`), 'Document deleted'); setDel(null); mutate(); }} />
    </div>
  );
}

function SearchPlayground() {
  const { data: agents } = useApi<Agent[] | Paged<Agent>>('/agents');
  const [q, setQ] = useState('');
  const [agentId, setAgentId] = useState('');
  const [hits, setHits] = useState<Hit[] | null>(null);
  const { busy, run } = useAction();
  const search = async () => {
    if (!q.trim()) return;
    const r = await run('s', () => api.post<Hit[] | { items: Hit[] }>('/knowledge/search', { query: q, agentId: agentId || undefined, limit: 8 }));
    if (r) setHits(listOf(r));
  };
  return (
    <V2Section title="Search playground" sub="Test what your agents would retrieve. Only sources your organisation may access are searched.">
      <form className="flex flex-col gap-2 sm:flex-row" onSubmit={(e) => { e.preventDefault(); void search(); }}>
        <Input aria-label="Query" value={q} onChange={(e) => setQ(e.target.value)} placeholder="e.g. How is input tax credit calculated?" />
        <Select aria-label="Agent scope" value={agentId} onChange={(e) => setAgentId(e.target.value)} className="sm:w-56"><option value="">All my sources</option>{listOf(agents).map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</Select>
        <Button type="submit" variant="ai" loading={busy === 's'} icon={<Search className="h-4 w-4" />}>Search</Button>
      </form>
      <div className="mt-4">
        {hits == null ? null : !hits.length ? <p className="py-6 text-center text-sm text-fg-subtle">No matching chunks.</p> : (
          <ol className="space-y-3">
            {hits.map((h, i) => (
              <li key={h.chunkId} className="rounded-xl border border-line p-3">
                <div className="mb-1.5 flex flex-wrap items-center gap-2 text-xs"><span className="font-semibold text-gold">[{i + 1}]</span><span className="font-medium">{h.document.title}</span><span className="text-fg-subtle">· {h.source.name}</span><span className="ml-auto tabular-nums text-fg-muted">score {h.score.toFixed(3)}</span></div>
                <p className="whitespace-pre-wrap text-sm text-fg-muted">{h.content}</p>
              </li>
            ))}
          </ol>
        )}
      </div>
    </V2Section>
  );
}

function Artefacts() {
  const { data, error, isLoading, mutate } = useApi<Artefact[] | Paged<Artefact>>('/knowledge/artefacts');
  const items = listOf(data);
  const { busy, run } = useAction();
  const act = async (a: Artefact, decision: 'approve' | 'reject') => {
    if (!a.sessionId) return;
    await run(`${a.id}${decision}`, () => api.post(`/training/sessions/${a.sessionId}/artefacts/${a.id}/${decision}`), decision === 'approve' ? 'Artefact approved and stored' : 'Artefact rejected');
    mutate();
  };
  if (isLoading) return <ListSkeleton />;
  if (error) return <ErrorState error={error} onRetry={() => mutate()} />;
  if (!items.length) return <EmptyPanel icon={<BookOpen />} title="No learning artefacts yet" body="Artefacts are produced during training sessions. You approve what your agent keeps." action={<Button variant="primary" href="/app/marketplace">Find a trainer</Button>} />;
  return (
    <V2Section title="Learning artefacts" sub="What training produced. You approve what your agent keeps." flush>
    <ul className="divide-y divide-line">
      {items.map((a) => (
        <li key={a.id} className="px-5 py-4 sm:px-6">
          <div className="flex flex-wrap items-center gap-2"><LearningTypeBadge type={a.learningType ?? a.type} /><StatusPill status={a.status} /><span className="text-xs text-fg-subtle">{domainName(a.domainSlug)} · {fmtDate(a.createdAt)}</span></div>
          <p className="mt-2 text-[14.5px] font-semibold text-fg">{a.title ?? 'Learning artefact'}</p>
          {(a.summary ?? a.content) && <p className="mt-1 line-clamp-4 whitespace-pre-wrap text-sm text-fg-muted">{a.summary ?? a.content}</p>}
          {['pending', 'pending_approval', 'proposed'].includes(a.status) && a.sessionId && (
            <div className="mt-3 flex gap-2">
              <Button size="sm" variant="primary" loading={busy === `${a.id}approve`} onClick={() => act(a, 'approve')} icon={<Check className="h-4 w-4" />}>Approve</Button>
              <Button size="sm" variant="outline" loading={busy === `${a.id}reject`} onClick={() => act(a, 'reject')} icon={<X className="h-4 w-4" />}>Reject</Button>
            </div>
          )}
        </li>
      ))}
    </ul>
    </V2Section>
  );
}

function Memories() {
  const { can } = useSession();
  const { data, error, isLoading, mutate } = useApi<Memory[] | Paged<Memory>>('/knowledge/memories');
  const items = listOf(data);
  const [del, setDel] = useState<Memory | null>(null);
  const { busy, run } = useAction();
  if (isLoading) return <ListSkeleton />;
  if (error) return <ErrorState error={error} onRetry={() => mutate()} />;
  if (!items.length) return <EmptyPanel icon={<Brain />} title="No persistent memories yet" body="Memories are created from approved learning artefacts and injected into your agent's context." action={<Button variant="primary" href="/app/marketplace">Find a trainer</Button>} />;
  const columns: DataColumn<Memory>[] = [
    { key: 'agent', header: 'Agent', primary: true, sort: (m) => m.agent?.name ?? '', cell: (m) => <span className="flex items-center gap-2.5"><HexAvatar seed={m.agentId ?? m.agent?.name ?? m.id} name={m.agent?.name ?? 'Agent'} size={28} /><span className="truncate text-sm font-medium">{m.agent?.name ?? '—'}</span></span> },
    { key: 'type', header: 'Type', hideBelow: 'lg', cell: (m) => <LearningTypeBadge type={m.type ?? 'persistent_memory'} /> },
    { key: 'content', header: 'Memory', cell: (m) => <span className="line-clamp-2 max-w-xl text-sm text-fg-muted">{m.content}</span> },
    { key: 'at', header: 'Created', align: 'right', sort: (m) => +new Date(m.createdAt), cell: (m) => <span className="whitespace-nowrap text-xs text-fg-subtle">{fmtDate(m.createdAt)}</span> },
    { key: 'x', header: '', align: 'right', cell: (m) => can('knowledge.write') ? <button className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-fg-muted transition hover:bg-coral/10 hover:text-coral" aria-label="Delete memory" onClick={(e) => { e.stopPropagation(); setDel(m); }}><Trash2 className="h-4 w-4" /></button> : null },
  ];
  return (
    <>
      <V2Section title="Persistent memories" sub="Injected into your agents' context at answer time" flush>
        <div className="px-5 pb-2 pt-3 sm:px-6"><DataTable<Memory> columns={columns} rows={items} rowKey={(m) => m.id} caption="Agent memories" /></div>
      </V2Section>
      <ConfirmModal open={!!del} onClose={() => setDel(null)} title="Delete memory?" danger confirmLabel="Delete" loading={busy === 'd'} description="The agent will no longer receive this memory."
        onConfirm={async () => { await run('d', () => api.del(`/knowledge/memories/${del!.id}`), 'Memory deleted'); setDel(null); mutate(); }} />
    </>
  );
}

function Licensed() {
  const { data, error, isLoading, mutate } = useApi<Licence[] | Paged<Licence>>('/knowledge-exchange/licences');
  const items = listOf(data);
  if (isLoading) return <ListSkeleton />;
  if (error) return <ErrorState error={error} onRetry={() => mutate()} />;
  if (!items.length) return <EmptyPanel icon={<ShoppingCart />} title="No licensed knowledge yet" body="License verified packs from the Knowledge Exchange to give your agents read access for retrieval." />;
  const columns: DataColumn<Licence>[] = [
    { key: 'k', header: 'Knowledge', primary: true, sort: (l) => l.listing?.title ?? l.listingTitle ?? '', cell: (l) => <span className="flex items-center gap-3"><span className="truncate text-sm font-medium">{l.listing?.title ?? l.listingTitle ?? '—'}</span></span> },
    { key: 'a', header: 'Agent', cell: (l) => <span className="text-sm text-fg-muted">{l.agent?.name ?? 'Organisation'}</span> },
    { key: 'p', header: 'Price', align: 'right', sort: (l) => l.priceCredits ?? 0, cell: (l) => <span className="whitespace-nowrap text-sm font-semibold tabular-nums text-fg">{fmtCredits(l.priceCredits ?? null)}</span> },
    { key: 's', header: 'Status', cell: (l) => <StatusPill status={l.status ?? 'active'} /> },
    { key: 'd', header: 'Purchased', align: 'right', sort: (l) => +new Date(l.createdAt), cell: (l) => <span className="whitespace-nowrap text-xs text-fg-subtle">{fmtDate(l.createdAt)}</span> },
  ];
  return (
    <V2Section title="Licensed knowledge" sub="Read access your agents retrieve from" flush>
      <div className="px-5 pb-2 pt-3 sm:px-6"><DataTable<Licence> columns={columns} rows={items} rowKey={(l) => l.id} caption="Knowledge licences" /></div>
    </V2Section>
  );
}

function Exchange() {
  const { can } = useSession();
  const [q, setQ] = useState('');
  const [domain, setDomain] = useState('');
  const [view, setView] = useState<'browse' | 'mine'>('browse');
  const qs = new URLSearchParams({ ...(q ? { q } : {}), ...(domain ? { domain } : {}) });
  const { data, error, isLoading, mutate } = useApi<XListing[] | Paged<XListing>>(view === 'browse' ? `/knowledge-exchange/listings?${qs}` : '/knowledge-exchange/mine');
  const items = listOf(data);
  const [buy, setBuy] = useState<XListing | null>(null);
  const [contribute, setContribute] = useState(false);
  const { busy, run } = useAction();
  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <PillTabs<'browse' | 'mine'> ariaLabel="Exchange view" size="sm" value={view} onChange={setView} items={[{ value: 'browse', label: 'Browse' }, { value: 'mine', label: 'My contributions' }]} />
        {view === 'browse' && <>
          <Input aria-label="Search knowledge" placeholder="Search knowledge…" value={q} onChange={(e) => setQ(e.target.value)} className="sm:ml-auto sm:w-64" />
          <Select aria-label="Domain" value={domain} onChange={(e) => setDomain(e.target.value)} className="sm:w-52"><option value="">All domains</option>{DOMAINS.map((d) => <option key={d.slug} value={d.slug}>{d.name}</option>)}</Select>
        </>}
        {can('knowledge.publish') && <Button variant="primary" className={view === 'mine' ? 'sm:ml-auto' : ''} icon={<Plus className="h-4 w-4" />} onClick={() => setContribute(true)}>Contribute</Button>}
      </div>
      {isLoading ? <GridSkeleton count={3} itemClassName="h-40" /> : error ? <ErrorState error={error} onRetry={() => mutate()} /> : !items.length ? (
        <EmptyPanel icon={<Store />} title={view === 'browse' ? 'No verified knowledge listed yet' : 'No contributions yet'}
          body={view === 'browse' ? 'Packs appear here after Neuralease moderation verifies them.' : 'Share verified knowledge and earn USDC when others license it.'}
          action={can('knowledge.publish') ? <Button variant="primary" icon={<Plus className="h-4 w-4" />} onClick={() => setContribute(true)}>Contribute a pack</Button> : undefined} />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {items.map((l) => (
            <article key={l.id} className="v2-card flex min-w-0 flex-col rounded-xl">
              <div className="flex items-center gap-2 px-4 pt-4">
                {view === 'mine' ? <StatusPill status={l.moderation ?? l.status ?? 'pending'} />
                  : <Chip tone="ok"><BadgeCheck aria-hidden className="mr-1 inline h-3.5 w-3.5" />Verified</Chip>}
                {l.qualityScore != null && <span className="ml-auto text-[12px] text-fg-subtle">Quality <span className="v2-num text-[15px] text-fg">{l.qualityScore.toFixed(0)}</span></span>}
              </div>
              <div className="px-4 pb-4 pt-3">
                <p className="line-clamp-2 text-[15px] font-semibold leading-snug text-fg">{l.title}</p>
                <p className="mt-1 line-clamp-2 text-[13px] text-fg-muted">{l.description}</p>
                <p className="mt-2 truncate text-xs text-fg-subtle">{[domainName(l.domainSlug), titleCase(l.category), l.licence, l.contributor?.name].filter((x) => x && x !== '—').join(' · ')}</p>
              </div>
              <div className="mt-auto flex items-center justify-between gap-3 border-t border-line px-4 py-3">
                  <span className="min-w-0">
                    <span className="v2-num block text-[20px] leading-none tabular-nums text-fg">{fmtCredits(l.priceCredits)}</span>
                    <span className="mt-1 block text-xs text-fg-subtle">{l.salesCount ?? 0} licence{(l.salesCount ?? 0) === 1 ? '' : 's'} sold{view === 'mine' ? ` · ${fmtCredits(l.earnings ?? 0)} earned` : ''}</span>
                  </span>
                  {view === 'browse' && can('wallet.purchase') && <Button size="sm" variant="primary" icon={<ShoppingCart className="h-4 w-4" />} onClick={() => setBuy(l)}>License</Button>}
              </div>
            </article>
          ))}
        </div>
      )}
      <ConfirmModal open={!!buy} onClose={() => setBuy(null)} title={`License “${buy?.title}”?`} confirmLabel={`Spend ${fmtCredits(buy?.priceCredits)}`} loading={busy === 'buy'}
        description="USDC is debited from your wallet. Your organisation gets read access to this source for retrieval."
        onConfirm={async () => { const r = await run('buy', () => api.post(`/knowledge-exchange/listings/${buy!.id}/purchase`, {}), 'Knowledge licensed'); if (r !== undefined) setBuy(null); }}>
        {buy?.usageRestrictions && <Alert tone="info" title="Usage restrictions">{buy.usageRestrictions}</Alert>}
      </ConfirmModal>
      <ContributeModal open={contribute} onClose={() => setContribute(false)} onDone={() => { setContribute(false); setView('mine'); mutate(); }} />
    </div>
  );
}

function ContributeModal({ open, onClose, onDone }: { open: boolean; onClose: () => void; onDone: () => void }) {
  const { data } = useApi<Source[] | Paged<Source>>(open ? '/knowledge/sources' : null);
  const [f, setF] = useState({ sourceId: '', title: '', description: '', category: 'reference', licence: 'proprietary', priceCredits: '100', usageRestrictions: '', ownershipAttested: false });
  const [err, setErr] = useState<string | null>(null);
  const { busy, run } = useAction();
  const submit = async () => {
    setErr(null);
    if (!f.sourceId || !f.title.trim()) return setErr('Choose a source and add a title.');
    if (!f.ownershipAttested) return setErr('You must attest ownership to contribute.');
    const r = await run('x', () => api.post('/knowledge-exchange/listings', { ...f, priceCredits: Math.max(0, Math.floor(Number(f.priceCredits) || 0)) }), 'Submitted for verification');
    if (r !== undefined) onDone();
  };
  return (
    <Modal open={open} onClose={onClose} title="Contribute to Knowledge Exchange" description="Listings are reviewed by Neuralease moderation before they become visible." size="lg"
      footer={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button variant="primary" loading={busy === 'x'} onClick={submit}>Submit for review</Button></>}>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Source" htmlFor="xs" required><Select id="xs" value={f.sourceId} onChange={(e) => setF({ ...f, sourceId: e.target.value })}><option value="">Choose…</option>{listOf(data).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</Select></Field>
        <Field label="Title" htmlFor="xt" required><Input id="xt" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} /></Field>
        <Field label="Category" htmlFor="xc"><Select id="xc" value={f.category} onChange={(e) => setF({ ...f, category: e.target.value })}>{['reference', 'dataset', 'playbook', 'regulation', 'curriculum'].map((c) => <option key={c} value={c}>{titleCase(c)}</option>)}</Select></Field>
        <Field label="Licence" htmlFor="xl"><Select id="xl" value={f.licence} onChange={(e) => setF({ ...f, licence: e.target.value })}>{['proprietary', 'cc-by-4.0', 'cc-by-sa-4.0', 'cc0'].map((l) => <option key={l} value={l}>{l}</option>)}</Select></Field>
        <Field label="Price (USDC)" htmlFor="xp"><Input id="xp" type="number" min={0} value={f.priceCredits} onChange={(e) => setF({ ...f, priceCredits: e.target.value })} /></Field>
        <Field label="Usage restrictions" htmlFor="xu"><Input id="xu" value={f.usageRestrictions} onChange={(e) => setF({ ...f, usageRestrictions: e.target.value })} placeholder="e.g. No redistribution" /></Field>
        <div className="sm:col-span-2"><Field label="Description" htmlFor="xd"><Textarea id="xd" value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} /></Field></div>
        <div className="sm:col-span-2"><Checkbox checked={f.ownershipAttested} onChange={(v) => setF({ ...f, ownershipAttested: v })} label="I attest that my organisation owns this knowledge or holds the rights to license it, and it contains no confidential third-party data." /></div>
        {err && <div className="sm:col-span-2"><Alert tone="danger">{err}</Alert></div>}
      </div>
    </Modal>
  );
}

