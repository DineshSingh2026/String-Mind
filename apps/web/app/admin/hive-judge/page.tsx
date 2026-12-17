'use client';
/** Neuralease Judge: the local grader behind every evaluation and training posttest. Honest unseen accuracy, retrain, review queue. */
import { useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { About, Notice, TabBar, useHashTab } from '@/components/admin/ops/parts';
import {
  Button, DataTable, Drawer, Skeleton, useToast,
} from '@/components/ui';
import { AdminPanel as Panel } from '@/components/admin/lux';
import { AdminHeader, AdminKpi, AdminKpiGrid } from '@/components/admin/deck';
import { api, errorMessage, useApi } from '@/lib/api';
import { JsonBlock, MobileRow, Primary, Section, Status, When, type Row } from '@/components/admin/ui';

type Block = { answers: number; mae: number | null; within10: number | null; rankOrderAccuracy: number | null; levelOrderAccuracy: number | null; redFlagRecall: number | null; genericAtMost45: number | null; redFlagFalsePositiveOnExpert: number | null };
type Metrics = { version: number; trainedAt: string; label: string; data: Record<string, unknown>; cv: { method?: string; note?: string; overall?: Block; byDomain?: Record<string, Block>; byGradingMode?: Record<string, Block> } };
type Review = { id: string; domain: string; status: string; createdAt: string; task: string; suggestedTotal: number; confidence?: number; reasons: string[] };
type GroupRow = Block & { group: string; kind: string };

const pct = (x: number | null | undefined) => (x == null ? '-' : `${x}%`);

export default function HueJudgePage() {
  const toast = useToast();
  const metrics = useApi<Metrics>('/hive-judge/metrics');
  const reviews = useApi<{ reviews: Review[] }>('/hive-judge/reviews?status=open');
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const [tab, setTab] = useHashTab(['accuracy', 'reviews', 'calibration'] as const, 'accuracy');
  const m = metrics.data;
  const o = m?.cv.overall;
  const train = async () => {
    setBusy(true);
    try {
      const before = (await api.get<{ model: { version: number } | null }>('/hive-judge/status')).model?.version ?? 0;
      await api.post('/hive-judge/train');
      toast('info', 'Retraining started: this usually takes under a minute');
      let done = false;
      for (let i = 0; i < 60 && !done; i++) {
        await new Promise((r) => setTimeout(r, 3000));
        const st = await api.get<{ training?: boolean; model: { version: number } | null }>('/hive-judge/status').catch(() => null);
        done = !!st && !st.training && (st.model?.version ?? 0) > before;
      }
      await metrics.mutate();
      toast(done ? 'success' : 'info', done ? 'Neuralease Judge retrained' : 'Still training: refresh in a minute');
    } catch (e) { toast('danger', errorMessage(e)); } finally { setBusy(false); }
  };
  const rows: GroupRow[] = m ? [
    ...(o ? [{ ...o, group: 'Overall', kind: 'overall' }] : []),
    ...Object.entries(m.cv.byGradingMode ?? {}).map(([k, b]) => ({ ...b, group: k.replace(/_/g, ' '), kind: 'mode' })),
    ...Object.entries(m.cv.byDomain ?? {}).map(([k, b]) => ({ ...b, group: k, kind: 'domain' })),
  ] : [];

  return (
    <div className="space-y-6">
      <AdminHeader eyebrow="Evaluation" title="Neuralease Judge"
        description="The local, CPU-only grader behind Neuralease Evaluation and every training posttest. Retrain it after new calibration answers arrive."
        meta={m ? <><Status value="active" label={`Model v${m.version}`} live={false} /><span className="text-fg-subtle">trained <When at={m.trainedAt} /></span></> : undefined}
        actions={<Button variant="primary" icon={<RefreshCw />} loading={busy} onClick={train}>Retrain now</Button>} />

      {m && <Notice tone="warning" title={m.label}>Accuracy is cross-validated on unseen calibration answers and describes only that data.</Notice>}

      <About label="How the Neuralease Judge grades">
        <p>Deterministic checks, a calibrated rubric scorer, an optional local model, then optional expert review.</p>
      </About>

      <AdminKpiGrid>
        <AdminKpi label="Mean absolute error" value={o?.mae ?? null} unit="pts" loading={metrics.isLoading} hint={o ? `Lower is better · on ${o.answers} unseen calibration answers` : 'Lower is better'} />
        <AdminKpi label="Within 10 points" value={o?.within10 ?? null} unit="%" loading={metrics.isLoading} hint="Share of grades within 10 points of the reference" />
        <AdminKpi label="Rank order" value={o?.rankOrderAccuracy ?? null} unit="%" loading={metrics.isLoading} hint="The better answer was scored higher" />
        <AdminKpi label="Red-flag recall" value={o?.redFlagRecall ?? null} unit="%" loading={metrics.isLoading} hint={m?.cv.method ?? m?.cv.note ?? 'Dangerous answers caught'} />
      </AdminKpiGrid>

      <TabBar label="Neuralease Judge sections" value={tab} onChange={setTab} tabs={[
        { value: 'accuracy', label: 'Accuracy by group', count: rows.length || undefined },
        { value: 'reviews', label: 'Expert review queue', count: reviews.data ? reviews.data.reviews.length : undefined },
        { value: 'calibration', label: 'Calibration data' },
      ]} />

      {tab === 'accuracy' && (
      <Panel title="Accuracy by group" subtitle="Unseen folds" padded={false}>
        <div className="adm-dt">
          <DataTable<GroupRow> rows={rows} loading={metrics.isLoading} rowKey={(r) => `${r.kind}:${r.group}`} cardsBelow="lg" dense
            renderCard={(r) => <MobileRow title={<span className="capitalize">{r.group.replace(/-/g, ' ')}</span>} right={<span className="font-semibold">MAE {r.mae ?? '-'}</span>} meta={`${r.answers} answers · ≤10 pts ${pct(r.within10)} · rank ${pct(r.rankOrderAccuracy)}`} />}
            empty={<p className="py-8 text-center text-sm text-fg-subtle">{metrics.error ? errorMessage(metrics.error) : 'No metrics yet.'}</p>}
            columns={[
              { key: 'g', header: 'Group', primary: true, cell: (r) => <Primary title={<span className="capitalize">{r.group.replace(/-/g, ' ')}</span>} sub={r.kind === 'overall' ? 'All answers' : r.kind === 'mode' ? 'Grading mode' : 'Domain'} /> },
              { key: 'n', header: 'Answers', align: 'right', sort: (r) => r.answers, cell: (r) => <span className="tabular-nums">{r.answers}</span> },
              { key: 'mae', header: 'MAE', align: 'right', sort: (r) => r.mae ?? 999, cell: (r) => <span className="tabular-nums">{r.mae ?? '-'}</span> },
              { key: 'w', header: '≤10 pts', align: 'right', sort: (r) => r.within10 ?? -1, cell: (r) => <span className="tabular-nums">{pct(r.within10)}</span> },
              { key: 'ro', header: 'Rank order', align: 'right', hideBelow: 'xl', cell: (r) => <span className="tabular-nums">{pct(r.rankOrderAccuracy)}</span> },
              { key: 'rf', header: 'Red-flag recall', align: 'right', hideBelow: 'xl', cell: (r) => <span className="tabular-nums">{pct(r.redFlagRecall)}</span> },
              { key: 'gen', header: 'Generic ≤45', align: 'right', hideBelow: 'xl', cell: (r) => <span className="tabular-nums">{pct(r.genericAtMost45)}</span> },
            ]} />
        </div>
      </Panel>
      )}
      {tab === 'reviews' && (
        <Panel title="Expert review queue" subtitle="Off by default (settings.reviewEnabled); low-confidence grades land here" padded={false}>
          <div className="adm-dt">
            <DataTable<Review> rows={reviews.data?.reviews} loading={reviews.isLoading} rowKey={(r) => r.id} onRowClick={(r) => setOpen(r.id)} cardsBelow="lg"
              empty={<p className="py-8 text-center text-sm text-fg-subtle">No open reviews.</p>}
              columns={[
                { key: 't', header: 'Task', primary: true, cell: (r) => <Primary title={r.domain} sub={r.task} /> },
                { key: 's', header: 'Suggested', align: 'right', cell: (r) => <span className="font-semibold tabular-nums">{r.suggestedTotal}</span> },
                { key: 'c', header: 'Confidence', align: 'right', hideBelow: 'lg', cell: (r) => <span className="tabular-nums text-xs">{r.confidence != null ? r.confidence : '-'}</span> },
                { key: 'w', header: 'Why', hideBelow: 'xl', cell: (r) => <span className="line-clamp-2 text-xs text-fg-muted">{r.reasons.join(', ')}</span> },
                { key: 'd', header: 'Created', align: 'right', cell: (r) => <When at={r.createdAt} /> },
              ]} />
          </div>
        </Panel>
      )}
      {tab === 'calibration' && (
        <Panel title="Calibration data" subtitle="What the current model was trained on">
          {!m ? <Skeleton className="h-40" /> : <JsonBlock value={m.data} maxHeight={560} />}
        </Panel>
      )}

      <ReviewDrawer id={open} onClose={() => setOpen(null)} />
    </div>
  );
}

function ReviewDrawer({ id, onClose }: { id: string | null; onClose: () => void }) {
  const q = useApi<Row>(id ? `/hive-judge/reviews/${id}` : null);
  const r = q.data;
  return (
    <Drawer open={!!id} onClose={onClose} width="xl" title="Review item" description={r ? `${r.domain ?? ''} · ${r.status ?? ''}` : undefined}>
      {!r ? <Skeleton className="h-64" /> : (
        <div className="space-y-5">
          {r.input?.task && <Section title="Task"><p className="whitespace-pre-wrap break-words text-sm">{r.input.task}</p></Section>}
          {r.input?.answer && <Section title="Answer"><p className="max-h-72 overflow-y-auto whitespace-pre-wrap break-words rounded-lg border border-line bg-ink-950/50 p-3 text-sm text-fg-muted">{r.input.answer}</p></Section>}
          <Section title="Suggested grade"><JsonBlock value={r.suggested} /></Section>
          <p className="text-xs text-fg-subtle">Resolve with per-criterion scores via POST /hive-judge/reviews/:id/resolve; resolutions feed the next retrain.</p>
        </div>
      )}
    </Drawer>
  );
}
