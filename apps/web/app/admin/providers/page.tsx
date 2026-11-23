'use client';
/** Providers: model provider adapters. Disabling stops new connections for that provider. */
import { useState } from 'react';
import { Plug } from 'lucide-react';
import {
  DataTable, ErrorState, Panel, Select,
} from '@/components/ui';
import { fmtNumber } from '@/components/admin/format';
import { AdminHeader, AdminKpi, AdminKpiGrid } from '@/components/admin/deck';
import { api, useApi } from '@/lib/api';
import { ConfirmModal } from '@/components/training/ConfirmModal';
import { Primary, Status, useRevalidate, type Row } from '@/components/admin/ui';

const HEALTH_COLOR: Record<string, string> = { healthy: 'bg-success', degraded: 'bg-warning', down: 'bg-danger', unknown: 'bg-fg-subtle' };

export default function ProvidersPage() {
  const q = useApi<Row[]>('/admin/providers');
  const [act, setAct] = useState<{ p: Row; status: string } | null>(null);
  const revalidate = useRevalidate();
  const list = Array.isArray(q.data) ? q.data : [];
  const count = (s: string) => list.filter((p) => p.status === s).length;
  return (
    <div className="space-y-5">
      <AdminHeader icon={<Plug />} tone="electric" eyebrow="System" title="Providers" description="Model provider adapters agents connect through. Beta shows a warning to owners; disabled stops new connections." />
      <AdminKpiGrid cols={3}>
        <AdminKpi label="Active" value={q.data ? count('active') : null} tone="success" loading={q.isLoading} exact icon={<Plug className="h-4 w-4" />} />
        <AdminKpi label="Beta" value={q.data ? count('beta') : null} tone="electric" loading={q.isLoading} exact icon={<Plug className="h-4 w-4" />} />
        <AdminKpi label="Disabled" value={q.data ? count('disabled') : null} tone={count('disabled') ? 'danger' : 'neutral'} loading={q.isLoading} exact icon={<Plug className="h-4 w-4" />} />
      </AdminKpiGrid>
      {q.error ? <ErrorState error={q.error} onRetry={() => void q.mutate()} /> : (
        <Panel title="Adapters" padded={false} icon={<Plug className="h-4 w-4" />} iconTone="violet">
          <div className="p-2 sm:p-3">
            <DataTable<Row> rows={list} loading={q.isLoading} rowKey={(p) => p.id ?? p.slug} cardsBelow="lg"
              columns={[
                { key: 'p', header: 'Provider', primary: true, cell: (p) => <Primary title={p.name} sub={`${p.slug} · ${p.adapter}`} /> },
                { key: 'm', header: 'Default models', hideBelow: 'xl', cell: (p) => <span className="line-clamp-2 max-w-xs text-xs text-fg-muted">{(p.defaultModels ?? []).join(', ') || '—'}</span> },
                { key: 'a', header: 'Agents by health', cell: (p) => <FleetBar data={p.agentsByHealth ?? {}} /> },
                { key: 's', header: 'Status', cell: (p) => <Status value={p.status} live={false} /> },
                { key: 'x', header: '', align: 'right', cell: (p) => (
                  <Select aria-label={`Status for ${p.name}`} className="h-8 w-32 text-xs" value={p.status} onChange={(e) => setAct({ p, status: e.target.value })}>
                    <option value="active">Active</option><option value="beta">Beta</option><option value="disabled">Disabled</option>
                  </Select>) },
              ]} />
          </div>
        </Panel>
      )}
      <ConfirmModal open={!!act} onClose={() => setAct(null)} tone={act?.status === 'disabled' ? 'danger' : 'primary'} title={`Set ${act?.p.name ?? ''} to ${act?.status ?? ''}?`} confirmLabel="Update provider" successMessage="Provider updated"
        description={act?.status === 'disabled' ? 'New agents cannot connect through this provider. Existing agents keep their connection.' : undefined}
        onConfirm={async () => { await api.patch(`/admin/providers/${act!.p.id}`, { status: act!.status }); await revalidate('/admin/providers', '/admin/system-health'); }} />
    </div>
  );
}

function FleetBar({ data }: { data: Record<string, number> }) {
  const entries = Object.entries(data).filter(([, v]) => v > 0);
  const total = entries.reduce((s, [, v]) => s + v, 0);
  if (!total) return <span className="text-xs text-fg-subtle">No agents</span>;
  return (
    <div className="min-w-[120px]">
      <div className="flex h-1.5 overflow-hidden rounded-full bg-ink-800" role="img" aria-label={entries.map(([k, v]) => `${v} ${k}`).join(', ')}>
        {entries.map(([k, v]) => <span key={k} className={HEALTH_COLOR[k] ?? 'bg-fg-subtle'} style={{ width: `${(v / total) * 100}%` }} />)}
      </div>
      <p className="mt-1 text-[11px] text-fg-subtle">{fmtNumber(total)} agent{total === 1 ? '' : 's'} · {fmtNumber(data.healthy ?? 0)} healthy</p>
    </div>
  );
}
