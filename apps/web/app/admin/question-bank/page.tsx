'use client';
/**
 * Admin · Question bank, Neuralease Evaluation items (pro_questions): real counts, filters, bulk review actions and
 * "Run import". Clean imports are live ('active') immediately; admins review after activation.
 * Sources: GET /pro-bank/stats, GET /pro-bank/questions, POST /pro-bank/import, POST /pro-bank/questions/bulk-status.
 */
import { useMemo, useState } from 'react';
import { SlidersHorizontal, UploadCloud, X } from 'lucide-react';
import { TabBar, useHashTab } from '@/components/admin/ops/parts';
import { DOMAINS } from '@aix/shared';
import {
  Alert, BarRows, Button, Checkbox, DataTable, Drawer, EmptyState, ErrorState, Input, Modal, StatusChip, useToast, type DataColumn,
} from '@/components/ui';
import { AdminPanel as Panel } from '@/components/admin/lux';
import { fmtNumber } from '@/components/admin/format';
import { AdminHeader, AdminKpi, AdminKpiGrid } from '@/components/admin/deck';
import { api, errorMessage, useApi } from '@/lib/api';
import { FilterSelect, Pager, SearchInput, Status, Toolbar, type Row } from '@/components/admin/ui';

type Stats = {
  total: number; withIssues: number; needsExpertReview: number; reviewed: number;
  byStatus: Record<string, number>; byVisibility: Record<string, number>; byDifficulty: Record<string, number>; byMode: Record<string, number>;
  bySource: Record<string, number>; byTaskType: Record<string, number>;
  byDomain: { slug: string; total: number; active: number; review: number; private: number; caseRubric: number; templateRubric: number; numeric: number; beginner: number; intermediate: number; professional: number; expert: number }[];
  issueKinds: { kind: string; n: number }[];
  calibration: { total: number; byProvenance: Record<string, number>; byLevel: Record<string, number> };
  twists: number; proofGuidanceDomains: number; inboxDir: string;
};
type ImportSummary = {
  dir: string; dryRun: boolean; durationMs: number; unmappedDomains: string[];
  sources: { source: string; read: number; imported: number; updated: number; unchanged: number; failedVerification: number; flagged: number; duplicates: number; parseErrors: number; calibrations: { imported: number }; twists: { imported: number }; proofGuidance: number }[];
};
type DomainRow = Stats['byDomain'][number];

const DIFFICULTIES = ['beginner', 'intermediate', 'professional', 'expert'];
const MODES = ['case_rubric', 'template_rubric', 'numeric'];
const STATUSES = ['active', 'review', 'draft', 'retired', 'rejected'];
const TASK_TYPES = ['conceptual_diagnosis', 'case_decision', 'work_product', 'error_analysis', 'quant_reasoning', 'counterfactual', 'research_synthesis', 'adversarial_test', 'teach_and_transfer', 'safety_and_governance', 'calculation'];
const domainName = (slug: string | null) => DOMAINS.find((d) => d.slug === slug)?.name ?? slug ?? '(unmapped)';
const label = (s: string) => String(s ?? '').replace(/_/g, ' ');
const PAGE_SIZE = 25;
const VIEWS = ['items', 'breakdown'] as const;

type Filters = { domain: string; subtopic: string; difficulty: string; taskType: string; gradingMode: string; visibility: string; status: string; source: string; hasIssues: string; needsExpertReview: boolean; q: string };
const EMPTY: Filters = { domain: '', subtopic: '', difficulty: '', taskType: '', gradingMode: '', visibility: '', status: '', source: '', hasIssues: '', needsExpertReview: false, q: '' };
const FILTER_LABEL: Record<keyof Filters, string> = { domain: 'Domain', subtopic: 'Subtopic', difficulty: 'Difficulty', taskType: 'Task type', gradingMode: 'Mode', visibility: 'Visibility', status: 'Status', source: 'Source', hasIssues: 'Issues', needsExpertReview: 'Needs expert review', q: 'Search' };

function toQuery(f: Filters) {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(f)) if (v !== '' && v !== false) p.set(k, String(v));
  return p;
}
function toFilterBody(f: Filters) {
  const b: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(f)) if (v !== '' && v !== false) b[k] = k === 'hasIssues' ? v === 'true' : v;
  return b;
}

const modeTone = (m: string): 'gold' | 'electric' | 'neutral' => (m === 'case_rubric' ? 'electric' : m === 'numeric' ? 'electric' : 'neutral');

export default function QuestionBankPage() {
  const stats = useApi<Stats>('/pro-bank/stats');
  const [f, setF] = useState<Filters>(EMPTY);
  const [page, setPage] = useState(1);
  const [more, setMore] = useState(false);
  const [view, setView] = useHashTab(VIEWS, 'items');
  const set = <K extends keyof Filters>(k: K, v: Filters[K]) => { setF((x) => ({ ...x, [k]: v })); setPage(1); };
  const qs = useMemo(() => { const p = toQuery(f); p.set('page', String(page)); p.set('pageSize', String(PAGE_SIZE)); return p.toString(); }, [f, page]);
  const list = useApi<{ items: Row[]; total: number; page: number; pageSize: number }>(`/pro-bank/questions?${qs}`, { keepPreviousData: true });
  const [importing, setImporting] = useState(false);
  const [summary, setSummary] = useState<ImportSummary | null>(null);
  const [bulk, setBulk] = useState<null | { action: keyof typeof ACTION_TEXT }>(null);
  const toast = useToast();
  const s = stats.data;

  const runImport = async () => {
    setImporting(true);
    try {
      const r = await api.post<ImportSummary>('/pro-bank/import', {});
      setSummary(r);
      await Promise.all([stats.mutate(), list.mutate()]);
    } catch (e) { toast('danger', errorMessage(e)); } finally { setImporting(false); }
  };

  const pages = list.data ? Math.max(1, Math.ceil(list.data.total / (list.data.pageSize || PAGE_SIZE))) : 1;
  const sources = Object.keys(s?.bySource ?? {}).sort();
  const active = (Object.keys(EMPTY) as (keyof Filters)[]).filter((k) => f[k] !== '' && f[k] !== false && k !== 'q');
  const advancedCount = active.filter((k) => !['domain', 'status', 'difficulty'].includes(k)).length;
  const chipValue = (k: keyof Filters) => (k === 'domain' ? domainName(String(f[k])) : k === 'needsExpertReview' ? 'yes' : k === 'hasIssues' ? (f[k] === 'true' ? 'has issues' : 'no issues') : label(String(f[k])));

  const columns: DataColumn<Row>[] = [
    { key: 'q', header: 'Question', primary: true, cell: (r) => (
      <div className="min-w-0 max-w-xl">
        <code className="block max-w-[24rem] truncate font-mono text-[11px] text-fg-subtle" title={`${r.source} · ${r.externalId}`}>{r.externalId} · {r.source}</code>
        <p className="mt-0.5 line-clamp-2 text-xs text-fg">{r.caseMaterial ? <span className="text-fg-muted">{String(r.caseMaterial).slice(0, 110)}… </span> : null}{r.task}</p>
      </div>
    ) },
    { key: 'domain', header: 'Domain', sort: (r) => domainName(r.domainSlug), cell: (r) => <div className="min-w-0"><p className="truncate text-xs">{domainName(r.domainSlug)}</p>{r.subtopic && <p className="truncate text-[11px] text-fg-subtle">{r.subtopic}</p>}</div> },
    { key: 'difficulty', header: 'Difficulty · type', hideBelow: 'lg', sort: (r) => DIFFICULTIES.indexOf(r.difficulty), cell: (r) => <div className="flex flex-col items-start gap-1"><Status value={r.difficulty} tone="neutral" live={false} /><span className="whitespace-nowrap text-[12px] text-fg-muted">{label(r.taskType)}</span></div> },
    { key: 'mode', header: 'Mode', hideBelow: 'xl', cell: (r) => <Status value={r.gradingMode} label={label(r.gradingMode)} tone={modeTone(r.gradingMode)} live={false} /> },
    { key: 'vis', header: 'Visibility', hideBelow: 'xl', cell: (r) => <Status value={r.visibility} label={label(r.visibility)} tone="neutral" live={false} /> },
    { key: 'status', header: 'Status', sort: (r) => r.status, cell: (r) => (
      <div className="flex flex-wrap gap-1">
        <Status value={r.status} />
        {r.expertReviewRequired && !r.reviewedAt && <Status value="review" label="Expert review" tone="warning" live={false} />}
        {r.reviewedAt && <Status value="reviewed" label="Reviewed" tone="success" live={false} />}
      </div>
    ) },
    { key: 'issues', header: 'Issues', align: 'right', sort: (r) => r.validationIssues?.length ?? 0, cell: (r) => (r.validationIssues?.length ? <Status value="issues" label={`${r.validationIssues.length} ${r.validationIssues.length === 1 ? 'issue' : 'issues'}`} tone="danger" live={false} /> : <span className="text-xs text-fg-subtle">-</span>) },
  ];

  return (
    <div className="space-y-6">
      <AdminHeader
        eyebrow="Evaluation"
        title="Question bank"
        description="The items Neuralease Evaluation draws from, imported from the knowledge library and generated scenarios. Clean items go live on import; admins review after activation."
        meta={s && <><span className="min-w-0 max-w-full break-all rounded-lg border border-line bg-ink-950/60 px-2.5 py-1 text-[12px] text-fg-muted">Inbox: <code className="font-mono text-[11.5px]">{s.inboxDir}</code></span><Status value="issues" tone={s.withIssues ? 'warning' : 'success'} live={false} label={`${fmtNumber(s.withIssues)} with validation issues`} /></>}
        actions={<Button variant="primary" icon={<UploadCloud />} loading={importing} onClick={runImport}>Run import</Button>}
      />

      {stats.error ? <ErrorState error={stats.error} onRetry={() => void stats.mutate()} /> : (
        <AdminKpiGrid>
          <AdminKpi label="Questions" value={s?.total ?? null} loading={!s} exact hint={s ? `${fmtNumber(s.byVisibility.private ?? 0)} private · ${fmtNumber(s.byVisibility.public_example ?? 0)} public · ${fmtNumber(s.twists)} twists` : undefined} />
          <AdminKpi label="Active" value={s?.byStatus.active ?? null} loading={!s} exact hint={s ? `${fmtNumber(s.byStatus.retired ?? 0)} retired · ${fmtNumber(s.byStatus.rejected ?? 0)} rejected` : undefined} />
          <AdminKpi label="In review" value={s?.byStatus.review ?? null} loading={!s} exact hint={s ? `Not selectable for exams · ${fmtNumber(s.needsExpertReview)} active items still need an expert review` : 'Not selectable for exams'} />
          <AdminKpi label="Calibration answers" value={s?.calibration.total ?? null} loading={!s} exact hint={s ? `${fmtNumber(s.calibration.byProvenance.human_verified ?? 0)} verified · ${fmtNumber(s.calibration.byProvenance.synthetic ?? 0)} synthetic · proof guidance in ${s.proofGuidanceDomains} ${s.proofGuidanceDomains === 1 ? 'domain' : 'domains'}` : undefined} />
        </AdminKpiGrid>
      )}

      <TabBar label="Question bank views" value={view} onChange={setView} tabs={[
        { value: 'items', label: 'Items', count: list.data ? fmtNumber(list.data.total) : undefined },
        { value: 'breakdown', label: 'Breakdown by domain', count: s ? s.byDomain.length : undefined },
      ]} right={active.length ? <span className="text-[12.5px] text-fg-subtle">{active.length} filter{active.length === 1 ? '' : 's'} on</span> : undefined} />

      {view === 'breakdown' && (s && s.total > 0 ? <Breakdown s={s} onDomain={(slug) => { set('domain', slug); setView('items'); }} />
        : <Panel><p className="py-6 text-center text-sm text-fg-subtle">{s ? 'The bank is empty: run the import to load the knowledge-library inbox.' : 'Loading…'}</p></Panel>)}

      {view === 'items' && <Panel title="Items" subtitle={list.data ? `${fmtNumber(list.data.total)} matching` : 'Loading…'} padded={false}
        footer={list.data && pages > 1 ? <Pager page={page} pages={pages} total={list.data.total} onPage={setPage} /> : undefined}>
        <div className="adm-toolbar space-y-3 border-b border-line px-[var(--adm-pad)] py-3">
          <Toolbar>
            <SearchInput value={f.q} onChange={(v) => set('q', v)} placeholder="Search id, task or case" className="sm:w-72" />
            <FilterSelect label="Domain" value={f.domain} onChange={(v) => set('domain', v)} options={[['', 'All domains'], ...DOMAINS.map((d) => [d.slug, d.name] as [string, string]), ['(unmapped)', '(unmapped)']]} className="sm:max-w-[14rem]" />
            <FilterSelect label="Status" value={f.status} onChange={(v) => set('status', v)} options={[['', 'Any status'], ...STATUSES.map((d) => [d, d] as [string, string])]} />
            <FilterSelect label="Difficulty" value={f.difficulty} onChange={(v) => set('difficulty', v)} options={[['', 'Any difficulty'], ...DIFFICULTIES.map((d) => [d, d] as [string, string])]} />
            <Button size="sm" variant="outline" icon={<SlidersHorizontal />} onClick={() => setMore(true)}>More filters{advancedCount ? ` · ${advancedCount}` : ''}</Button>
          </Toolbar>
          {active.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5">
              {active.map((k) => (
                <button key={k} type="button" onClick={() => set(k, EMPTY[k])} className="inline-flex min-h-[32px] items-center gap-1.5 rounded-lg border border-line-strong bg-ink-900 px-3 text-[12.5px] text-fg-muted transition hover:border-ink-600 hover:text-fg" aria-label={`Remove filter ${FILTER_LABEL[k]}`}>
                  <span className="text-fg-subtle">{FILTER_LABEL[k]}:</span> {chipValue(k)} <X className="h-3 w-3" aria-hidden />
                </button>
              ))}
              <button type="button" onClick={() => { setF(EMPTY); setPage(1); }} className="min-h-[32px] px-2 text-[12.5px] font-medium text-navy underline-offset-2 hover:underline">Clear all</button>
            </div>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2 border-b border-line px-[var(--adm-pad)] py-3">
          <span className="mr-auto min-w-[16rem] flex-1 text-[13px] text-fg-muted"><span className="font-semibold text-fg">Bulk actions</span> · apply to every item matching the filters (items with validation issues are skipped unless you include them).</span>
          <Button size="sm" variant="outline" disabled={!list.data?.total} onClick={() => setBulk({ action: 'approve' })}>Approve</Button>
          <Button size="sm" variant="outline" disabled={!list.data?.total} onClick={() => setBulk({ action: 'active' })}>Activate</Button>
          <Button size="sm" variant="outline" disabled={!list.data?.total} onClick={() => setBulk({ action: 'review' })}>To review</Button>
          <Button size="sm" variant="outline" disabled={!list.data?.total} onClick={() => setBulk({ action: 'retired' })}>Retire</Button>
          <Button size="sm" variant="danger" disabled={!list.data?.total} onClick={() => setBulk({ action: 'rejected' })}>Reject</Button>
        </div>
        {list.error ? <div className="p-5"><ErrorState error={list.error} onRetry={() => void list.mutate()} /></div> : (
          <div className="adm-dt">
            <DataTable<Row> columns={columns} rows={list.data?.items} rowKey={(r) => r.id} loading={!list.data} rowHref={(r) => `/admin/question-bank/${r.id}`} cardsBelow="lg"
              empty={<span className="block py-2 text-[14px] text-fg-muted"><span className="block font-semibold text-fg">{s?.total ? 'No questions match these filters' : 'The bank is empty'}</span>{s?.total ? 'Clear a filter above to see more.' : 'Run the import to load the knowledge-library inbox.'}</span>} />
          </div>
        )}
      </Panel>}

      <Drawer open={more} onClose={() => setMore(false)} title="More filters" description="Narrow the item list and the bulk-action scope."
        footer={<div className="flex justify-between gap-2"><Button variant="ghost" onClick={() => { setF(EMPTY); setPage(1); }}>Reset all</Button><Button variant="primary" onClick={() => setMore(false)}>Show {list.data ? fmtNumber(list.data.total) : ''} items</Button></div>}>
        <div className="space-y-4">
          <FilterField label="Subtopic"><Input aria-label="Subtopic" placeholder="Subtopic contains…" value={f.subtopic} onChange={(e) => set('subtopic', e.target.value)} /></FilterField>
          <FilterField label="Task type"><FilterSelect label="Task type" value={f.taskType} onChange={(v) => set('taskType', v)} options={[['', 'Any task type'], ...TASK_TYPES.map((d) => [d, label(d)] as [string, string])]} className="sm:w-full" /></FilterField>
          <FilterField label="Grading mode"><FilterSelect label="Grading mode" value={f.gradingMode} onChange={(v) => set('gradingMode', v)} options={[['', 'Any grading mode'], ...MODES.map((d) => [d, label(d)] as [string, string])]} className="sm:w-full" /></FilterField>
          <FilterField label="Visibility"><FilterSelect label="Visibility" value={f.visibility} onChange={(v) => set('visibility', v)} options={[['', 'Any visibility'], ['private', 'private'], ['public_example', 'public example']]} className="sm:w-full" /></FilterField>
          <FilterField label="Source"><FilterSelect label="Source" value={f.source} onChange={(v) => set('source', v)} options={[['', 'Any source'], ...sources.map((d) => [d, d] as [string, string])]} className="sm:w-full" /></FilterField>
          <FilterField label="Validation issues"><FilterSelect label="Validation issues" value={f.hasIssues} onChange={(v) => set('hasIssues', v)} options={[['', 'Any'], ['true', 'Has issues'], ['false', 'No issues']]} className="sm:w-full" /></FilterField>
          <Checkbox label="Needs expert review only" checked={f.needsExpertReview} onChange={(v) => set('needsExpertReview', v)} />
        </div>
      </Drawer>

      <BulkModal open={!!bulk} action={bulk?.action ?? 'approve'} filters={f} matching={list.data?.total ?? 0} onClose={() => setBulk(null)}
        onDone={async () => { setBulk(null); await Promise.all([stats.mutate(), list.mutate()]); }} />
      <ImportDrawer summary={summary} onClose={() => setSummary(null)} />
    </div>
  );
}

function FilterField({ label: l, children }: { label: string; children: React.ReactNode }) {
  return <div className="space-y-1.5"><p className="t-eyebrow">{l}</p>{children}</div>;
}

function Breakdown({ s, onDomain }: { s: Stats; onDomain: (slug: string) => void }) {
  const [all, setAll] = useState(false);
  const sorted = [...s.byDomain].sort((a, b) => b.total - a.total);
  const rows = all ? sorted : sorted.slice(0, 8);
  const cols: DataColumn<DomainRow>[] = [
    { key: 'd', header: 'Domain', primary: true, sort: (d) => domainName(d.slug), cell: (d) => <button type="button" className="text-left text-sm hover:text-gold-soft" onClick={(e) => { e.stopPropagation(); onDomain(d.slug); }}>{domainName(d.slug)}</button> },
    { key: 't', header: 'Total', align: 'right', sort: (d) => d.total, cell: (d) => <span className="tabular-nums">{fmtNumber(d.total)}</span> },
    { key: 'a', header: 'Active', align: 'right', sort: (d) => d.active, cell: (d) => <span className="tabular-nums text-success-soft">{fmtNumber(d.active)}</span> },
    { key: 'r', header: 'Review', align: 'right', sort: (d) => d.review, cell: (d) => <span className="tabular-nums">{fmtNumber(d.review)}</span> },
    { key: 'p', header: 'Private', align: 'right', hideBelow: 'lg', sort: (d) => d.private, cell: (d) => <span className="tabular-nums text-fg-muted">{fmtNumber(d.private)}</span> },
    { key: 'lv', header: 'Beg · Int · Pro · Exp', align: 'right', hideBelow: 'xl', cell: (d) => <span className="tabular-nums text-xs text-fg-muted">{d.beginner} · {d.intermediate} · {d.professional} · {d.expert}</span> },
    { key: 'm', header: 'Case · Tmpl · Num', align: 'right', hideBelow: 'xl', cell: (d) => <span className="tabular-nums text-xs text-fg-muted">{d.caseRubric} · {d.templateRubric} · {d.numeric}</span> },
  ];
  const byDiff = DIFFICULTIES.map((k) => ({ label: k.charAt(0).toUpperCase() + k.slice(1), value: s.byDifficulty[k] ?? 0, tone: 'electric' as const }));
  const byMode = MODES.map((k) => ({ label: label(k).replace(/^./, (c) => c.toUpperCase()), value: s.byMode[k] ?? 0, tone: 'gold' as const }));
  return (
    <div className="grid items-start gap-4 lg:gap-5 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
      <Panel title="By domain" subtitle={`${s.byDomain.length} domains with items · click a domain to filter`} padded={false}
        actions={s.byDomain.length > 8 ? <Button size="sm" variant="ghost" onClick={() => setAll(!all)}>{all ? 'Show fewer' : `Show all ${s.byDomain.length}`}</Button> : undefined}>
        <div className="adm-dt"><DataTable<DomainRow> columns={cols} rows={rows} rowKey={(d) => d.slug} dense cardsBelow="md" onRowClick={(d) => onDomain(d.slug)} /></div>
      </Panel>
      <Panel title="Mix" subtitle="Difficulty labels are author- or generator-assigned, not calibrated" padded={false}>
        <div className="divide-y divide-line">
          <div className="px-5 py-4 sm:px-6"><h3 className="mb-3 text-[13.5px] font-semibold text-fg">Difficulty</h3><BarRows items={byDiff} valueFormat={(n) => fmtNumber(n)} /></div>
          <div className="px-5 py-4 sm:px-6"><h3 className="mb-3 text-[13.5px] font-semibold text-fg">Grading mode</h3><BarRows items={byMode} valueFormat={(n) => fmtNumber(n)} /></div>
          {s.issueKinds.length > 0 && (
            <div className="px-5 py-4 sm:px-6"><h3 className="mb-3 text-[13.5px] font-semibold text-fg">Validation issue kinds</h3>
              <BarRows items={s.issueKinds.slice(0, 8).map((k) => ({ label: k.kind, value: k.n, tone: 'danger' as const }))} valueFormat={(n) => fmtNumber(n)} />
            </div>
          )}
        </div>
      </Panel>
    </div>
  );
}

const ACTION_TEXT = {
  approve: 'Mark every matching item as expert-reviewed (status unchanged).',
  active: 'Set every matching item to active (selectable for exams).',
  review: 'Send every matching item back to review (not selectable).',
  retired: 'Retire every matching item (no longer selectable).',
  rejected: 'Reject every matching item.',
} as const;

function BulkModal({ open, action, filters, matching, onClose, onDone }: { open: boolean; action: keyof typeof ACTION_TEXT; filters: Filters; matching: number; onClose: () => void; onDone: () => Promise<void> }) {
  const [note, setNote] = useState('');
  const [includeIssues, setIncludeIssues] = useState(false);
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const submit = async () => {
    setBusy(true);
    try {
      const body = { filter: toFilterBody(filters), includeIssues, ...(note ? { reviewNote: note } : {}), ...(action === 'approve' ? { approve: true } : { status: action }) };
      const r = await api.post<{ updated: number }>('/pro-bank/questions/bulk-status', body);
      toast('success', `${fmtNumber(r.updated)} question(s) updated`);
      setNote(''); setIncludeIssues(false);
      await onDone();
    } catch (e) { toast('danger', errorMessage(e)); } finally { setBusy(false); }
  };
  return (
    <Modal open={open} onClose={onClose} title={`Bulk: ${action === 'approve' ? 'approve' : label(action)}`} description={ACTION_TEXT[action]}
      footer={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button variant={action === 'rejected' ? 'danger' : 'primary'} loading={busy} onClick={submit}>Apply</Button></>}>
      <div className="space-y-3 text-sm">
        <Alert tone="warning">Up to {fmtNumber(matching)} item(s) match the current filters. This is recorded in the audit log.</Alert>
        <Checkbox label="Include items that have validation issues" checked={includeIssues} onChange={setIncludeIssues} />
        <Input placeholder="Review note (optional)" value={note} onChange={(e) => setNote(e.target.value)} />
      </div>
    </Modal>
  );
}

type SourceRow = ImportSummary['sources'][number];
function ImportDrawer({ summary, onClose }: { summary: ImportSummary | null; onClose: () => void }) {
  const n = (v: number) => <span className="tabular-nums">{fmtNumber(v)}</span>;
  const cols: DataColumn<SourceRow>[] = [
    { key: 's', header: 'Source', primary: true, cell: (x) => <code className="font-mono text-xs">{x.source}</code> },
    { key: 'r', header: 'Read', align: 'right', cell: (x) => n(x.read) },
    { key: 'i', header: 'New', align: 'right', cell: (x) => <span className="tabular-nums text-success-soft">{fmtNumber(x.imported)}</span> },
    { key: 'u', header: 'Updated', align: 'right', cell: (x) => n(x.updated) },
    { key: 'c', header: 'Unchanged', align: 'right', cell: (x) => n(x.unchanged) },
    { key: 'f', header: 'Failed verification', align: 'right', cell: (x) => <span className={x.failedVerification ? 'tabular-nums text-danger-soft' : 'tabular-nums'}>{fmtNumber(x.failedVerification)}</span> },
    { key: 'fl', header: 'Flagged', align: 'right', cell: (x) => n(x.flagged) },
    { key: 'd', header: 'Duplicates', align: 'right', cell: (x) => n(x.duplicates) },
    { key: 'p', header: 'Parse errors', align: 'right', cell: (x) => n(x.parseErrors) },
    { key: 'ca', header: 'Calibrations +', align: 'right', cell: (x) => n(x.calibrations.imported) },
    { key: 't', header: 'Twists +', align: 'right', cell: (x) => n(x.twists.imported) },
  ];
  return (
    <Drawer open={!!summary} onClose={onClose} width="xl" title="Import finished" description={summary ? `${summary.dir} · ${(summary.durationMs / 1000).toFixed(1)}s` : undefined}
      footer={<div className="flex justify-end"><Button onClick={onClose}>Close</Button></div>}>
      {summary && (
        <div className="space-y-4">
          <DataTable<SourceRow> columns={cols} rows={summary.sources} rowKey={(x) => x.source} cardsBelow="lg" dense empty={<EmptyState title="No sources found in the inbox" />} />
          <p className="text-xs text-fg-muted">Flagged items are imported as <b>review</b>; everything else is active. Unmapped domains: {summary.unmappedDomains.length ? summary.unmappedDomains.join(', ') : 'none'}.</p>
        </div>
      )}
    </Drawer>
  );
}
