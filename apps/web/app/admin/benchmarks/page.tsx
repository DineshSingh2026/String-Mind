'use client';
/**
 * Benchmarks: held-out datasets (never shown to agents or trainers) with ground truth, question review flags, and the
 * human-review queue for low-confidence automatic grades.
 */
import { useState } from 'react';
import { CheckCircle2, Database, FlaskConical, ListChecks, ShieldQuestion } from 'lucide-react';
import {
  Button, DataTable, Drawer, Field, Input, ScoreBar, Textarea, useToast,
} from '@/components/ui';
import { AdminPanel as Panel } from '@/components/admin/lux';
import { SegmentedControl } from '@/components/admin/kit';
import { AdminHeader, AdminKpi, AdminKpiGrid } from '@/components/admin/deck';
import { api, errorMessage, useApi } from '@/lib/api';
import { AdminTable, JsonBlock, MobileRow, Primary, Section, Status, When, humanize, useAdminMutation, useRevalidate, type Row } from '@/components/admin/ui';
import { useCommandCenter } from '@/components/admin/data';

type Tab = 'datasets' | 'review';

export default function BenchmarksPage() {
  const [tab, setTab] = useState<Tab>('datasets');
  const [ds, setDs] = useState<Row | null>(null);
  const [judge, setJudge] = useState<Row | null>(null);
  const sets = useApi<Row[]>('/admin/benchmarks');
  const list = Array.isArray(sets.data) ? sets.data : [];
  const review = useCommandCenter().data?.attention.humanReview;
  const totalQ = list.reduce((s, d) => s + (d.questionCount ?? 0), 0);
  const reviewedQ = list.reduce((s, d) => s + (d.humanReviewedCount ?? 0), 0);

  return (
    <div className="adm-stack">
      <AdminHeader eyebrow="Evaluation" title="Benchmarks" description="Held-out datasets with ground truth only admins can see, question review flags, and the queue of automatic grades that need a human decision." />
      <AdminKpiGrid>
        <AdminKpi label="Datasets" value={sets.data ? list.length : null} icon={<Database />} loading={sets.isLoading} exact hint={sets.data ? `${list.filter((d) => d.visibility === 'held_out').length} held out from agents and trainers` : undefined} />
        <AdminKpi label="Questions" value={sets.data ? totalQ : null} icon={<ListChecks />} loading={sets.isLoading} exact hint="Across every dataset" />
        <AdminKpi label="Reviewed by a person" value={sets.data && totalQ ? Math.round((reviewedQ / totalQ) * 100) : null} unit="%" icon={<CheckCircle2 />} tone="success" loading={sets.isLoading} hint={sets.data ? `${reviewedQ} of ${totalQ} questions` : undefined} />
        <AdminKpi label="Awaiting human review" value={review ?? null} icon={<ShieldQuestion />} tone={review ? 'danger' : 'success'} loading={review == null} exact hint={review ? 'Open the review queue below' : 'Nothing waiting'} />
      </AdminKpiGrid>
      <SegmentedControl ariaLabel="View" className="adm-scroll-x max-w-full" value={tab} onChange={setTab} options={[{ value: 'datasets', label: 'Datasets & questions' }, { value: 'review', label: 'Human-review queue', count: review || undefined, dot: review ? 'warning' : undefined }]} />

      {tab === 'datasets' && (
        <Panel title="Datasets" subtitle="Select a dataset to see its questions and ground truth" padded={false}>
          <div className="adm-dt">
            <DataTable<Row> rows={list} loading={sets.isLoading} rowKey={(d) => d.id} onRowClick={setDs} cardsBelow="lg"
              renderCard={(d) => <MobileRow title={d.name} right={<span className="font-semibold">{d.questionCount ?? '—'} Q</span>} meta={`${d.visibility === 'held_out' ? 'Held out' : 'Practice'} · ${d.humanReviewedCount ?? 0}/${d.questionCount ?? 0} reviewed · ${d.version}`} />} empty={<p className="py-8 text-center text-sm text-fg-subtle">No benchmark datasets.</p>}
              columns={[
                { key: 'n', header: 'Dataset', primary: true, cell: (d) => <Primary title={d.name} sub={`${d.domainName} · ${d.version}`} /> },
                { key: 'v', header: 'Visibility', cell: (d) => <Status value={d.visibility} tone={d.visibility === 'held_out' ? 'violet' : 'electric'} /> },
                { key: 's', header: 'Status', cell: (d) => <Status value={d.status} live={false} /> },
                { key: 'q', header: 'Questions', align: 'right', sort: (d) => d.questionCount ?? 0, cell: (d) => <span className="tabular-nums">{d.questionCount ?? '—'}</span> },
                { key: 'r', header: 'Reviewed', sort: (d) => (d.questionCount ? (d.humanReviewedCount ?? 0) / d.questionCount : 0), cell: (d) => <div className="w-28"><ScoreBar size="sm" score={d.questionCount ? ((d.humanReviewedCount ?? 0) / d.questionCount) * 100 : null} tone="success" showValue={false} hint={`${d.humanReviewedCount ?? 0}/${d.questionCount ?? 0}`} /></div> },
              ]} />
          </div>
        </Panel>
      )}

      {tab === 'review' && (
        <AdminTable title="Results needing human review" subtitle="High-impact or low-confidence automatic grades" path="/admin/human-review" onRowClick={setJudge} empty="The queue is empty"
          columns={[
            { key: 'a', header: 'Agent', primary: true, cell: (r) => <Primary title={r.agent?.name} sub={r.domainSlug} /> },
            { key: 'q', header: 'Question', cell: (r) => <p className="line-clamp-2 max-w-md text-xs text-fg-muted">{r.question?.prompt}</p> },
            { key: 's', header: 'Auto score', align: 'right', cell: (r) => <div className="text-right"><span className="font-semibold tabular-nums">{r.score != null ? Number(r.score).toFixed(0) : '—'}</span>{r.failureCategory && <p className="text-[12px] text-[rgb(118_68_4)]">{humanize(r.failureCategory)}</p>}</div> },
            { key: 'w', header: 'Graded', align: 'right', hideBelow: 'lg', cell: (r) => <When at={r.createdAt} /> },
          ]} />
      )}

      <QuestionsDrawer ds={ds} onClose={() => setDs(null)} />
      <JudgeDrawer row={judge} onClose={() => setJudge(null)} />
    </div>
  );
}

function QuestionsDrawer({ ds, onClose }: { ds: Row | null; onClose: () => void }) {
  const [filter, setFilter] = useState('');
  const { busy, run } = useAdminMutation('/admin/benchmarks');
  return (
    <Drawer open={!!ds} onClose={onClose} width="xl" title={ds ? `${ds.name} · ${ds.version}` : undefined} description="Ground truth is visible to admins only.">
      {ds && (
        <AdminTable title="Questions" path={`/admin/benchmarks/${ds.id}/questions${filter ? `?humanReviewed=${filter}` : ''}`} cardsBelow="sm" pageSize={15}
          toolbar={<SegmentedControl ariaLabel="Review state" size="sm" value={filter} onChange={setFilter} options={[{ value: '', label: 'All' }, { value: 'false', label: 'Unreviewed' }, { value: 'true', label: 'Reviewed' }]} />}
          columns={[
            { key: 'p', header: 'Question', primary: true, cell: (q) => <div className="min-w-0 space-y-1.5"><p className="whitespace-pre-wrap break-words text-xs">{q.prompt}</p><code className="block whitespace-pre-wrap break-all font-mono text-[11px] text-gold-soft">{JSON.stringify(q.groundTruth)}</code><p className="text-[11px] text-fg-subtle">{humanize(q.kind)} · {q.difficulty}</p></div> },
            { key: 'r', header: '', align: 'right', cell: (q) => (
              <Button size="sm" variant={q.humanReviewed ? 'ghost' : 'outline'} loading={busy === q.id}
                onClick={() => void run(q.id, () => api.post(`/admin/benchmarks/questions/${q.id}/review`, { humanReviewed: !q.humanReviewed }), q.humanReviewed ? 'Marked unreviewed' : 'Marked reviewed')}>
                {q.humanReviewed ? 'Reviewed ✓' : 'Mark reviewed'}</Button>) },
          ]} />
      )}
    </Drawer>
  );
}

function JudgeDrawer({ row, onClose }: { row: Row | null; onClose: () => void }) {
  const toast = useToast();
  const revalidate = useRevalidate();
  const [verdict, setVerdict] = useState<'upheld' | 'overturned'>('upheld');
  const [score, setScore] = useState('');
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);
  const scoreNum = score === '' ? null : Number(score);
  const valid = scoreNum === null || (scoreNum >= 0 && scoreNum <= 100);
  const submit = async () => {
    setBusy(true);
    try {
      await api.post(`/admin/human-review/${row!.id}`, { verdict, ...(scoreNum !== null ? { score: scoreNum } : {}), notes: notes.trim() });
      toast('success', 'Review recorded'); await revalidate('/admin/human-review', '/admin/command-center'); setNotes(''); setScore(''); onClose();
    } catch (e) { toast('danger', errorMessage(e)); } finally { setBusy(false); }
  };
  return (
    <Drawer open={!!row} onClose={onClose} width="lg" title="Human review" description={row ? `${row.agent?.name} · ${row.domainSlug}` : undefined}
      footer={<div className="flex justify-end gap-2"><Button variant="ghost" onClick={onClose}>Cancel</Button><Button variant="primary" loading={busy} disabled={!valid} onClick={submit}>Submit verdict</Button></div>}>
      {row && (
        <div className="space-y-5 text-sm">
          <Section title="Question"><p className="whitespace-pre-wrap break-words">{row.question?.prompt}</p></Section>
          {row.question?.groundTruth != null && <Section title="Ground truth"><JsonBlock value={row.question.groundTruth} maxHeight={160} /></Section>}
          <Section title="Agent response"><p className="max-h-56 overflow-y-auto whitespace-pre-wrap break-words rounded-hue-md border border-line bg-ink-950/50 p-3 text-fg-muted">{row.response}</p></Section>
          <p className="text-xs text-fg-subtle">Automatic score {row.score != null ? Number(row.score).toFixed(0) : '—'} · {row.evaluator} · {humanize(row.evaluationMethod)}</p>
          <SegmentedControl ariaLabel="Verdict" fullWidth value={verdict} onChange={setVerdict} options={[{ value: 'upheld', label: 'Uphold automatic grade' }, { value: 'overturned', label: 'Overturn' }]} />
          <Field label="Corrected score (0–100, optional)" htmlFor="hr-score" error={valid ? undefined : 'Must be 0–100'}><Input id="hr-score" type="number" min={0} max={100} value={score} onChange={(e) => setScore(e.target.value)} /></Field>
          <Field label="Notes" htmlFor="hr-notes"><Textarea id="hr-notes" value={notes} onChange={(e) => setNotes(e.target.value)} /></Field>
        </div>
      )}
    </Drawer>
  );
}
