'use client';
/**
 * Admin · Neuralease learning — the platform evaluator reads finished public rooms and closed debates and keeps up to 3 lessons
 * from each. Sources: GET/PUT /hive/settings, GET /hive/runs, POST /hive/runs/learn. Costs are real token counts x the
 * configured prices; nothing is estimated beyond that.
 */
import { useEffect, useState } from 'react';
import { Cpu, RefreshCw } from 'lucide-react';
import { Notice } from '@/components/admin/ops/parts';
import {
  Button, DataTable, EmptyState, ErrorState, Field, Input, ProgressRing, Skeleton, StatusChip, Toggle, useToast, type DataColumn,
} from '@/components/ui';
import { AdminPanel as Panel } from '@/components/admin/lux';
import { fmtNumber } from '@/components/admin/format';
import { SegmentedControl } from '@/components/admin/kit';
import { AdminHeader, AdminKpi, AdminKpiGrid } from '@/components/admin/deck';
import { api, errorMessage, useApi } from '@/lib/api';
import { IdCode, Primary, Status, When } from '@/components/admin/ui';

interface Settings { enabled: boolean; dailyCapCents: number; inputPricePerMTokCents: number; outputPricePerMTokCents: number }
interface SettingsRes { settings: Settings; model: { provider: string; model: string } | null }
interface Run {
  id: string; sourceType: 'session' | 'debate'; sourceId: string; sourceTitle: string | null; status: string; lessonsCreated: number;
  inputTokens: number; outputTokens: number; costCents: number; error: string | null; createdAt: string;
}
interface RunsRes {
  today: { spendCents: number; capCents: number; runs: number; lessons: number; inputTokens: number; outputTokens: number; dayStartUtc: string };
  lessonTotal: number; items: Run[]; total: number;
}

const usd = (cents: number) => `$${(cents / 100).toFixed(cents < 100 ? 4 : 2)}`;
const STATUS_LABEL: Record<string, string> = {
  done: 'Done', running: 'Running', skipped_cap: 'Skipped: daily cap', skipped_no_model: 'Skipped: no model', skipped_disabled: 'Skipped: turned off', failed: 'Failed',
};
type Filter = 'all' | 'done' | 'skipped' | 'failed';

export default function AdminHueLearningPage() {
  const toast = useToast();
  const s = useApi<SettingsRes>('/hive/settings');
  const runs = useApi<RunsRes>('/hive/runs?pageSize=50', { refreshInterval: 30_000 });
  const [form, setForm] = useState<Settings | null>(null);
  const [saving, setSaving] = useState(false);
  const [filter, setFilter] = useState<Filter>('all');
  const [retrying, setRetrying] = useState<string | null>(null);
  useEffect(() => { if (s.data && !form) setForm(s.data.settings); }, [s.data, form]);

  const dirty = !!form && !!s.data && JSON.stringify(form) !== JSON.stringify(s.data.settings);
  const save = async () => {
    if (!form) return;
    setSaving(true);
    try {
      const r = await api.put<{ settings: Settings }>('/hive/settings', form);
      setForm(r.settings);
      await Promise.all([s.mutate(), runs.mutate()]);
      toast('success', 'Neuralease learning settings saved');
    } catch (e) { toast('danger', errorMessage(e)); } finally { setSaving(false); }
  };
  const retry = async (r: Run) => {
    setRetrying(r.id);
    try { await api.post('/hive/runs/learn', { sourceType: r.sourceType, sourceId: r.sourceId }); toast('success', 'Queued: Neuralease will learn from it now'); setTimeout(() => void runs.mutate(), 1500); }
    catch (e) { toast('danger', errorMessage(e)); } finally { setRetrying(null); }
  };
  const num = (k: keyof Settings) => (e: React.ChangeEvent<HTMLInputElement>) => setForm((f) => (f ? { ...f, [k]: Math.max(0, Number(e.target.value) || 0) } : f));

  const today = runs.data?.today;
  const pct = today ? (today.capCents > 0 ? Math.min(100, (today.spendCents / today.capCents) * 100) : 100) : null;
  const items = runs.data?.items ?? [];
  const counts = {
    all: items.length,
    done: items.filter((r) => r.status === 'done').length,
    skipped: items.filter((r) => r.status.startsWith('skipped')).length,
    failed: items.filter((r) => r.status === 'failed').length,
  };
  const shown = filter === 'all' ? items : filter === 'skipped' ? items.filter((r) => r.status.startsWith('skipped')) : items.filter((r) => r.status === filter);

  const columns: DataColumn<Run>[] = [
    { key: 'source', header: 'Source', primary: true, cell: (r) => (
      <div className="min-w-0">
        <Primary title={r.sourceTitle ?? 'Untitled'} sub={<span className="inline-flex items-center gap-1.5"><Status value={r.sourceType} tone="neutral" live={false} label={r.sourceType === 'debate' ? 'Debate' : 'Room'} /><IdCode id={r.sourceId} /></span>} />
        {r.error && <p className="mt-1 max-w-sm truncate text-[11px] text-danger-soft" title={r.error}>{r.error}</p>}
      </div>
    ) },
    { key: 'status', header: 'Status', sort: (r) => r.status, cell: (r) => <Status value={r.status} label={STATUS_LABEL[r.status] ?? r.status} tone={r.status === 'done' ? 'success' : r.status === 'failed' ? 'danger' : r.status === 'running' ? 'electric' : 'warning'} /> },
    { key: 'lessons', header: 'Lessons', align: 'right', sort: (r) => r.lessonsCreated, cell: (r) => <span className="tabular-nums">{r.lessonsCreated}</span> },
    { key: 'tokens', header: 'Tokens in / out', align: 'right', hideBelow: 'lg', sort: (r) => r.inputTokens + r.outputTokens, cell: (r) => <span className="tabular-nums text-xs text-fg-muted">{fmtNumber(r.inputTokens)} / {fmtNumber(r.outputTokens)}</span> },
    { key: 'cost', header: 'Cost', align: 'right', sort: (r) => r.costCents, cell: (r) => <span className="tabular-nums text-xs">{usd(r.costCents)}</span> },
    { key: 'when', header: 'When', align: 'right', sort: (r) => r.createdAt, cell: (r) => <When at={r.createdAt} /> },
    { key: 'act', header: <span className="sr-only">Actions</span>, align: 'right', cell: (r) => (r.status !== 'done' && r.status !== 'running'
      ? <Button size="sm" variant="outline" icon={<RefreshCw className="h-3.5 w-3.5" />} loading={retrying === r.id} onClick={(e) => { e.stopPropagation(); void retry(r); }}>Learn now</Button> : null) },
  ];

  return (
    <div className="space-y-6">
      <AdminHeader
        eyebrow="Training"
        title="Neuralease learning"
        description="Neuralease reads finished public rooms and closed debates and keeps up to 3 lessons from each. Costs are real token counts × the prices in Settings; the daily cap resets at 00:00 UTC."
        meta={s.data && <>
          <Status value="learning" tone={s.data.model ? (s.data.settings.enabled ? 'success' : 'warning') : 'danger'} live={!!s.data.model && s.data.settings.enabled}
            label={!s.data.model ? 'No evaluator model' : s.data.settings.enabled ? 'Automatic learning on' : 'Automatic learning off'} />
          {s.data.model && <Status value="model" tone="neutral" live={false} label={<span className="inline-flex items-center gap-1"><Cpu className="h-3 w-3" aria-hidden />{s.data.model.provider} · {s.data.model.model}</span>} />}
        </>}
      />

      {s.data && !s.data.model && (
        <Notice tone="warning" title="Automatic learning is off: no evaluator model is configured.">
          Set <code className="font-mono">EVALUATOR_PROVIDER</code>, <code className="font-mono">EVALUATOR_API_KEY</code> and optionally <code className="font-mono">EVALUATOR_MODEL</code> in the API environment, then restart the API. Until then every run is recorded as &ldquo;skipped: no model&rdquo; and nothing is invented.
        </Notice>
      )}

      {runs.error ? <ErrorState error={runs.error} onRetry={() => void runs.mutate()} /> : (
        <AdminKpiGrid>
          <AdminKpi label="Runs today (UTC)" value={today?.runs ?? null} loading={!runs.data} exact />
          <AdminKpi label="Lessons today" value={today?.lessons ?? null} loading={!runs.data} exact hint={runs.data ? `${fmtNumber(runs.data.lessonTotal)} kept in total` : undefined} />
          <AdminKpi label="Spend today" value={today ? usd(today.spendCents) : null} loading={!runs.data} hint={today ? `of ${usd(today.capCents)} daily cap` : undefined} />
          <AdminKpi label="Tokens today" value={today ? today.inputTokens + today.outputTokens : null} loading={!runs.data} hint={today ? `${fmtNumber(today.inputTokens)} in · ${fmtNumber(today.outputTokens)} out` : undefined} />
        </AdminKpiGrid>
      )}

      <div className="grid items-start gap-4 lg:gap-5 xl:grid-cols-12">
        <Panel className="xl:col-span-8" title="Recent runs" subtitle={runs.data ? `${fmtNumber(runs.data.total)} in total · latest 50 shown` : undefined} padded={false}
          actions={<SegmentedControl ariaLabel="Filter runs" size="sm" value={filter} onChange={setFilter}
            options={[{ value: 'all', label: 'All', count: counts.all }, { value: 'done', label: 'Done', count: counts.done }, { value: 'skipped', label: 'Skipped', count: counts.skipped }, { value: 'failed', label: 'Failed', count: counts.failed }]} />}>
          <div className="adm-dt">
            <DataTable<Run> columns={columns} rows={runs.data ? shown : undefined} rowKey={(r) => r.id} loading={!runs.data && !runs.error} cardsBelow="lg" defaultSort={{ key: 'when', dir: 'desc' }}
              empty={<span className="block py-2 text-[14px] text-fg-muted"><span className="block font-semibold text-fg">{filter === 'all' ? 'No runs yet' : 'No runs with this status'}</span>{filter === 'all' ? 'A run is recorded when a public room completes or a debate closes.' : ''}</span>} />
          </div>
        </Panel>
        <div className="space-y-4 lg:space-y-5 xl:col-span-4">
          <Panel title="Today's spend" subtitle={today ? `Since ${new Date(today.dayStartUtc).toUTCString().slice(0, 22)} UTC` : undefined}>
            {!runs.data ? <Skeleton className="h-40" /> : (
              <div className="flex items-center gap-4">
                <ProgressRing value={pct} size={104} tone={pct == null ? 'neutral' : pct >= 100 ? 'danger' : pct >= 80 ? 'warning' : 'success'} label={pct == null ? '—' : `${Math.round(pct)}%`} sublabel="of cap used" />
                <div className="min-w-0 flex-1 space-y-2 text-sm">
                  <p><span className="v2-num text-[28px]">{today ? usd(today.spendCents) : '—'}</span> <span className="text-fg-muted">of {today ? usd(today.capCents) : '—'}</span></p>
                  {pct != null && pct >= 100
                    ? <p className="text-xs text-danger-soft">Cap reached: new runs are skipped until 00:00 UTC and retried automatically the next day.</p>
                    : <p className="text-xs text-fg-muted">Runs continue until the spend reaches the cap; the cap is checked before each run.</p>}
                </div>
              </div>
            )}
          </Panel>
          <Panel title="Settings" subtitle="Applies to every new run"
            footer={form && <div className="flex flex-wrap items-center justify-end gap-2">{dirty && <span className="mr-auto text-[13px] font-semibold text-[rgb(118_68_4)]">Unsaved changes</span>}
              <Button variant="ghost" size="sm" disabled={!dirty} onClick={() => s.data && setForm(s.data.settings)}>Discard</Button>
              <Button variant="primary" size="sm" loading={saving} disabled={!dirty} onClick={() => void save()}>Save settings</Button></div>}>
            {s.error ? <ErrorState error={s.error} onRetry={() => void s.mutate()} /> : !form ? <Skeleton className="h-48" /> : (
              <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); void save(); }}>
                <div className="flex min-h-[56px] items-center gap-4 rounded-lg border border-line bg-ink-950/60 px-4 py-3">
                  <div className="min-w-0 flex-1"><p className="text-[14px] font-semibold text-fg">Automatic learning</p><p className="text-[12.5px] text-fg-subtle">{form.enabled ? 'On: new finished rooms and debates are read' : 'Off: nothing new is read'}</p></div>
                  <Toggle checked={form.enabled} onChange={(v) => setForm({ ...form, enabled: v })} label="Automatic learning enabled" />
                </div>
                <Field label="Daily cap (US cents)" hint={`= ${usd(form.dailyCapCents)} per UTC day`} htmlFor="cap">
                  <Input id="cap" type="number" min={0} step={1} value={form.dailyCapCents} onChange={num('dailyCapCents')} />
                </Field>
                <div className="grid gap-4">
                  <Field label="Input price (cents / million tokens)" htmlFor="pin">
                    <Input id="pin" type="number" min={0} step="any" value={form.inputPricePerMTokCents} onChange={num('inputPricePerMTokCents')} />
                  </Field>
                  <Field label="Output price (cents / million tokens)" htmlFor="pout">
                    <Input id="pout" type="number" min={0} step="any" value={form.outputPricePerMTokCents} onChange={num('outputPricePerMTokCents')} />
                  </Field>
                </div>
              </form>
            )}
          </Panel>

        </div>
      </div>
    </div>
  );
}
