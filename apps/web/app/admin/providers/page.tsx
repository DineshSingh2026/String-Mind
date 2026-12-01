'use client';
/** Providers: model provider adapters. Disabling stops new connections for that provider. */
import { useState } from 'react';
import { Plug } from 'lucide-react';
import {
  DataTable, ErrorState, Select,
} from '@/components/ui';
import { AdminPanel as Panel } from '@/components/admin/lux';
import { fmtNumber } from '@/components/admin/format';
import { AdminHeader, AdminKpi, AdminKpiGrid } from '@/components/admin/deck';
import { api, useApi } from '@/lib/api';
import { ConfirmModal } from '@/components/training/ConfirmModal';
import { MobileRow, Primary, Status, useRevalidate, type Row } from '@/components/admin/ui';

const HEALTH_COLOR: Record<string, string> = { healthy: 'bg-success', degraded: 'bg-warning', down: 'bg-danger', unknown: 'bg-fg-subtle' };

export default function ProvidersPage() {
  const q = useApi<Row[]>('/admin/providers');
  const [act, setAct] = useState<{ p: Row; status: string } | null>(null);
  const revalidate = useRevalidate();
  const list = Array.isArray(q.data) ? q.data : [];
  const count = (s: string) => list.filter((p) => p.status === s).length;
  return (
    <div className="adm-stack">
      <AdminHeader eyebrow="System" title="Providers" description="Model provider adapters that agents connect through. Beta shows owners a warning; disabled stops new connections. Change a provider's status from its row; you will be asked to confirm." />
      <AdminKpiGrid cols={3}>
        <AdminKpi label="Active providers" value={q.data ? count('active') : null} loading={q.isLoading} exact icon={<Plug />} hint="Open to new connections" />
        <AdminKpi label="In beta" value={q.data ? count('beta') : null} loading={q.isLoading} exact icon={<Plug />} hint="Owners see a warning" />
        <AdminKpi label="Disabled" value={q.data ? count('disabled') : null} tone={count('disabled') ? 'danger' : 'neutral'} loading={q.isLoading} exact icon={<Plug />} hint="No new connections" />
      </AdminKpiGrid>
      {q.error ? <ErrorState error={q.error} onRetry={() => void q.mutate()} /> : (
        <Panel title="Adapters" subtitle={q.data ? `${list.length} providers` : undefined} padded={false}>
          <div className="adm-dt">
            <DataTable<Row> rows={list} loading={q.isLoading} rowKey={(p) => p.id ?? p.slug} cardsBelow="lg"
              renderCard={(p) => <div className="flex min-w-0 items-center gap-3"><div className="min-w-0 flex-1"><MobileRow title={p.name} right={<Status value={p.status} live={false} />} meta={`${p.slug} · ${p.adapter}`} /></div><Select aria-label={`Change status for ${p.name}`} className="h-11 w-28 text-[13px]" value={p.status} onChange={(e) => setAct({ p, status: e.target.value })}><option value="active">Active</option><option value="beta">Beta</option><option value="disabled">Disabled</option></Select></div>}
              columns={[
                { key: 'p', header: 'Provider', primary: true, cell: (p) => <Primary title={p.name} sub={`${p.slug} · ${p.adapter}`} /> },
                { key: 'm', header: 'Default models', hideBelow: 'xl', cell: (p) => <span className="line-clamp-2 max-w-xs text-xs text-fg-muted">{(p.defaultModels ?? []).join(', ') || '—'}</span> },
                { key: 'a', header: 'Agents by health', cell: (p) => <FleetBar data={p.agentsByHealth ?? {}} /> },
                { key: 's', header: 'Status', cell: (p) => <Status value={p.status} live={false} /> },
                { key: 'x', header: '', align: 'right', cell: (p) => (
                  <Select aria-label={`Change status for ${p.name}`} className="h-10 w-36 text-[13px]" value={p.status} onChange={(e) => setAct({ p, status: e.target.value })}>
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
      <p className="mt-1 text-[12px] text-fg-subtle">{fmtNumber(total)} agent{total === 1 ? '' : 's'} · {fmtNumber(data.healthy ?? 0)} healthy</p>
    </div>
  );
}
