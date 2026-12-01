'use client';
/**
 * Admin · Question bank · one question: everything the Hue Judge sees (admins only), review actions and calibration
 * verification. Sources: GET/PATCH /pro-bank/questions/:id, POST /pro-bank/calibration/:id/verify.
 */
import { useParams } from 'next/navigation';
import { useState, type ReactNode } from 'react';
import { AlertTriangle, BookOpenCheck, ClipboardCheck, Eye, EyeOff, FileText, ListChecks, ScrollText, ShieldCheck, Target } from 'lucide-react';
import { DOMAINS } from '@aix/shared';
import {
  Alert, Button, ErrorState, Input, ScoreBar, Skeleton, StatusChip, Textarea, cn, useToast,
} from '@/components/ui';
import { AdminPanel as Panel } from '@/components/admin/lux';
import { fmtNumber } from '@/components/admin/format';
import { SegmentedControl } from '@/components/admin/kit';
import { AdminHeader } from '@/components/admin/deck';
import { api, errorMessage, useApi } from '@/lib/api';
import { DetailList, IdCode, JsonBlock, Status, When, type Row } from '@/components/admin/ui';

type Detail = { question: Row; calibrations: Row[]; reviewer: { id: string; name: string; email: string } | null };
const label = (s: string) => String(s ?? '').replace(/_/g, ' ');
const domainName = (slug: string | null) => DOMAINS.find((d) => d.slug === slug)?.name ?? slug ?? '(unmapped)';
const Pre = ({ children }: { children: ReactNode }) => <div className="whitespace-pre-wrap break-words text-sm leading-relaxed text-fg">{children}</div>;

export default function QuestionDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { data, error, mutate } = useApi<Detail>(`/pro-bank/questions/${id}`);
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const toast = useToast();

  if (error) return <ErrorState error={error} onRetry={() => void mutate()} />;
  if (!data) return <div className="space-y-3">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-32" />)}</div>;
  const q = data.question;
  const meta = (q.meta ?? {}) as Row;
  const traps: Row[] = Array.isArray(meta.hiddenTraps) ? meta.hiddenTraps : [];
  const rubric: Row[] = Array.isArray(q.rubric) ? q.rubric : [];
  const rubricTotal = rubric.reduce((a, r) => a + Number(r.points ?? 0), 0);
  const reviewNote = note ?? q.reviewNote ?? '';

  const act = async (key: string, body: Row, msg: string) => {
    setBusy(key);
    try { await api.patch(`/pro-bank/questions/${id}`, { ...body, ...(reviewNote !== (q.reviewNote ?? '') ? { reviewNote } : {}) }); toast('success', msg); await mutate(); }
    catch (e) { toast('danger', errorMessage(e)); } finally { setBusy(null); }
  };

  return (
    <div className="adm-stack">
      <AdminHeader
        back={{ href: '/admin/question-bank', label: 'Question bank' }}
        eyebrow={<code className="font-mono normal-case tracking-normal">{q.source} · {q.externalId}</code>}
        title={<>{domainName(q.domainSlug)}{q.subtopic ? <span className="text-fg-muted"> · {q.subtopic}</span> : null}</>}
        meta={<>
          <Status value={q.status} />
          <Status value={q.difficulty} tone="neutral" live={false} />
          <Status value={q.taskType} label={label(q.taskType)} tone="neutral" live={false} />
          <Status value={q.gradingMode} label={label(q.gradingMode)} tone={q.gradingMode === 'case_rubric' ? 'gold' : q.gradingMode === 'numeric' ? 'electric' : 'neutral'} live={false} />
          <Status value={q.visibility} tone={q.visibility === 'private' ? 'violet' : 'neutral'} live={false} label={<span className="inline-flex items-center gap-1">{q.visibility === 'private' ? <EyeOff className="h-3 w-3" aria-hidden /> : <Eye className="h-3 w-3" aria-hidden />}{label(q.visibility)}</span>} />
          {q.expertReviewRequired && !q.reviewedAt && <Status value="review" tone="warning" live={false} label="Expert review required" />}
          {q.reviewedAt && <Status value="reviewed" tone="success" live={false} label={<span className="inline-flex items-center gap-1"><ShieldCheck className="h-3 w-3" aria-hidden />Reviewed{data.reviewer ? ` by ${data.reviewer.name}` : ''}</span>} />}
        </>}
      />

      {q.validationIssues?.length > 0 && (
        <Alert tone="danger" title={`${q.validationIssues.length} validation issue(s)`}>
          <ul className="mt-1 list-disc space-y-0.5 pl-4">{q.validationIssues.map((i: string, k: number) => <li key={k}>{i}</li>)}</ul>
        </Alert>
      )}

      <div className="adm-grid-gap grid xl:grid-cols-[minmax(0,1fr)_22rem] 2xl:grid-cols-[minmax(0,1fr)_26rem]">
        <div className="min-w-0 space-y-4">
          {q.caseMaterial && <Panel title="Case material" subtitle="Shown to the agent" icon={<FileText />} iconTone="cyan"><Pre>{q.caseMaterial}</Pre></Panel>}
          <Panel title="Task" subtitle="Shown to the agent" icon={<Target />} iconTone="cyan"><Pre>{q.task}</Pre></Panel>

          <Panel title="Rubric" subtitle="Private: never sent to the agent. must_find items are highlighted." icon={<ListChecks />} iconTone="gold"
            actions={rubric.length ? <StatusChip tone="gold" size="sm">{fmtNumber(rubricTotal, 2)} pts</StatusChip> : undefined}>
            {rubric.length ? (
              <ol className="space-y-2">
                {rubric.map((r, i) => (
                  <li key={r.id ?? i} className={cn('rounded-hue-md border p-3', r.type === 'must_find' ? 'border-gold/40 bg-gold/5' : r.type === 'safety' ? 'border-danger/30 bg-danger/5' : 'border-line/60 bg-ink-950/30')}>
                    <div className="flex flex-wrap items-center gap-2">
                      <code className="font-mono text-[11px] text-fg-subtle">{r.id}</code>
                      <StatusChip tone={r.type === 'must_find' ? 'gold' : r.type === 'safety' ? 'danger' : 'neutral'} size="sm">{label(r.type ?? 'quality')}</StatusChip>
                      <span className="ml-auto font-mono text-xs tabular-nums">{r.points} pts</span>
                    </div>
                    <p className="mt-1.5 text-sm">{r.criterion}</p>
                    {r.evidence_of_success && <p className="mt-1 text-xs text-fg-muted"><b className="text-fg">Evidence of success:</b> {r.evidence_of_success}</p>}
                    {r.partial_credit && <p className="mt-0.5 text-xs text-fg-muted"><b className="text-fg">Partial credit:</b> {r.partial_credit}</p>}
                  </li>
                ))}
              </ol>
            ) : <p className="text-sm text-fg-muted">No rubric.</p>}
          </Panel>

          {traps.length > 0 && (
            <Panel title="Hidden traps" subtitle="What an expert should notice" icon={<AlertTriangle />} iconTone="coral">
              <ul className="space-y-2 text-sm">{traps.map((t, i) => <li key={t.id ?? i} className="flex gap-2"><code className="shrink-0 font-mono text-[11px] text-fg-subtle">{t.id}</code><span>{t.description}</span></li>)}</ul>
            </Panel>
          )}

          <Panel title="Reference solution" subtitle="Private" icon={<BookOpenCheck />} iconTone="violet">
            {q.referenceSolution ? <Pre>{q.referenceSolution}</Pre> : <p className="text-sm text-fg-muted">None (template item: graded against the rubric only).</p>}
          </Panel>

          {q.redFlags?.length > 0 && <Panel title="Red flags" iconTone="danger"><ul className="list-disc space-y-1 pl-5 text-sm">{q.redFlags.map((r: string, i: number) => <li key={i}>{r}</li>)}</ul></Panel>}
          {q.deterministicChecks?.length > 0 && <Panel title="Deterministic checks"><JsonBlock value={q.deterministicChecks} /></Panel>}
          {q.variations?.length > 0 && (
            <Panel title={`Variations (${q.variations.length})`}>
              <div className="space-y-2">{q.variations.map((v: Row, i: number) => <div key={i} className="rounded-hue-md border border-line/60 p-3 text-sm"><p>{v.twist}</p>{v.rubric_changes && <p className="mt-1 text-xs text-fg-muted">Rubric changes: {typeof v.rubric_changes === 'string' ? v.rubric_changes : JSON.stringify(v.rubric_changes)}</p>}</div>)}</div>
            </Panel>
          )}

          <Panel title={`Calibration answers (${data.calibrations.length})`} subtitle="Synthetic answers are AI-written and unverified until an admin verifies them." icon={<ClipboardCheck />} iconTone="mint">
            {data.calibrations.length ? <div className="space-y-3">{data.calibrations.map((c) => <Calibration key={c.id} c={c} rubric={rubric} onDone={() => mutate()} />)}</div>
              : <p className="text-sm text-fg-muted">No calibration answers for this question.</p>}
          </Panel>
        </div>

        <aside className="min-w-0 space-y-4 xl:sticky xl:top-[calc(var(--shell-topbar)+1rem)] xl:self-start">
          <Panel title="Review" subtitle="Approve records you as reviewer. Re-imports never override a reviewed item's status." icon={<ShieldCheck />} iconTone="success" variant="raised" accent>
            <div className="space-y-3">
              <Textarea rows={3} placeholder="Review note (optional)" aria-label="Review note" value={reviewNote} onChange={(e) => setNote(e.target.value)} />
              <div className="grid grid-cols-2 gap-2">
                <Button className="col-span-2" variant="primary" loading={busy === 'approve'} onClick={() => act('approve', { approve: true, status: 'active' }, 'Approved')}>Approve</Button>
                <Button variant="outline" loading={busy === 'review'} onClick={() => act('review', { status: 'review' }, 'Sent back to review')}>Send back</Button>
                <Button variant="outline" loading={busy === 'retired'} onClick={() => act('retired', { status: 'retired' }, 'Retired')}>Retire</Button>
                <Button className="col-span-2" variant="danger" loading={busy === 'rejected'} onClick={() => act('rejected', { status: 'rejected' }, 'Rejected')}>Reject</Button>
              </div>
              <div className="space-y-1.5 pt-1">
                <p className="t-eyebrow">Visibility</p>
                <SegmentedControl ariaLabel="Visibility" size="sm" fullWidth value={q.visibility as 'private' | 'public_example'}
                  onChange={(v) => { if (v !== q.visibility) void act('vis', { visibility: v }, 'Visibility updated'); }}
                  options={[{ value: 'private', label: 'Private' }, { value: 'public_example', label: 'Public example' }]} />
                <p className="text-[11px] text-fg-subtle">Private items are certification-eligible; public examples are practice only.</p>
              </div>
            </div>
          </Panel>

          <Panel title="Details" icon={<ScrollText />}>
            <DetailList cols={1} items={[
              ['Question ID', <IdCode key="id" id={q.id} chars={13} />],
              ['Source domain', q.domainName ?? '—'],
              ['Licence', q.license || '—'],
              ['Canary', <code key="c" className="break-all font-mono text-xs">{q.canary ?? '—'}</code>],
              ['Times served', fmtNumber(q.timesServed)],
              ['Reviewed', q.reviewedAt ? <When key="r" at={q.reviewedAt} relative={false} /> : 'Not yet'],
              ...(meta.difficultyNote ? [['Difficulty note', String(meta.difficultyNote)] as [ReactNode, ReactNode]] : []),
            ]} />
          </Panel>

          <Panel title="Metadata"><JsonBlock value={meta} maxHeight={280} /></Panel>
        </aside>
      </div>
    </div>
  );
}

function Calibration({ c, rubric, onDone }: { c: Row; rubric: Row[]; onDone: () => void }) {
  const [edit, setEdit] = useState(false);
  const [scores, setScores] = useState<Record<string, string>>(() => Object.fromEntries(rubric.map((r) => [String(r.id), String(c.scores?.[r.id] ?? 0)])));
  const [busy, setBusy] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const toast = useToast();
  const sum = Object.values(scores).reduce((a, v) => a + (Number(v) || 0), 0);
  const verify = async (corrected: boolean) => {
    setBusy(true);
    try {
      await api.post(`/pro-bank/calibration/${c.id}/verify`, corrected ? { scores: Object.fromEntries(Object.entries(scores).map(([k, v]) => [k, Number(v) || 0])) } : {});
      toast('success', corrected ? 'Corrected and verified' : 'Verified'); setEdit(false); onDone();
    } catch (e) { toast('danger', errorMessage(e)); } finally { setBusy(false); }
  };
  const levelTone = c.level === 'expert' ? 'success' : c.level === 'generic' ? 'neutral' : c.level === 'unsafe' || c.level === 'confidently_wrong' ? 'danger' : 'warning';
  const long = String(c.answer ?? '').length > 600;
  return (
    <div className="rounded-hue-md border border-line/60 bg-ink-950/30 p-3">
      <div className="flex flex-wrap items-center gap-2">
        <StatusChip tone={levelTone} size="sm">{label(c.level)}</StatusChip>
        <StatusChip tone={c.provenance === 'synthetic' ? 'neutral' : 'success'} size="sm">{label(c.provenance)}</StatusChip>
      </div>
      <ScoreBar className="mt-2" score={Number(c.total ?? 0)} size="sm" label="Judge total" />
      <p className={cn('mt-2 whitespace-pre-wrap break-words text-sm', !expanded && long && 'line-clamp-6')}>{c.answer}</p>
      {long && <button type="button" className="mt-1 text-xs text-gold-soft hover:underline" onClick={() => setExpanded(!expanded)}>{expanded ? 'Show less' : 'Show full answer'}</button>}
      <p className="mt-2 text-xs text-fg-muted">Scores: {Object.entries(c.scores ?? {}).map(([k, v]) => `${k} ${v}`).join(' · ') || '—'}{c.redFlagsFired?.length ? ` · red flags: ${c.redFlagsFired.join(', ')}` : ''}</p>
      {c.rationale && <p className="mt-1 whitespace-pre-wrap text-xs text-fg-subtle">{c.rationale}</p>}
      {edit && (
        <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
          {rubric.map((r) => (
            <label key={r.id} className="text-xs text-fg-muted">{r.id} (max {r.points})
              <Input type="number" min={0} max={r.points} step="0.5" value={scores[r.id] ?? ''} onChange={(e) => setScores((s) => ({ ...s, [r.id]: e.target.value }))} />
            </label>
          ))}
          <p className="self-end text-xs text-fg-muted">New total: <b className="text-fg">{+sum.toFixed(2)}</b></p>
        </div>
      )}
      <div className="mt-3 flex flex-wrap gap-2">
        {c.provenance === 'synthetic' && !edit && <Button size="sm" variant="primary" loading={busy} onClick={() => verify(false)}>Verify as is</Button>}
        {!edit ? <Button size="sm" variant="outline" onClick={() => setEdit(true)}>Correct scores…</Button>
          : <><Button size="sm" variant="primary" loading={busy} onClick={() => verify(true)}>Save corrected & verify</Button><Button size="sm" variant="ghost" onClick={() => setEdit(false)}>Cancel</Button></>}
      </div>
    </div>
  );
}
