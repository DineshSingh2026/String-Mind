'use client';
/** Jobs: the durable background queue (evaluations, training orchestration, memory sync, webhooks…). Retry failed jobs. */
import { useState } from 'react';
import { CheckCircle2, Cog, Loader, RotateCcw, ServerCog, XCircle } from 'lucide-react';
import {
  Alert, Button, Drawer, Input,
} from '@/components/ui';
import { SegmentedControl } from '@/components/admin/kit';
import { AdminHeader, AdminKpi, AdminKpiGrid } from '@/components/admin/deck';
import { api } from '@/lib/api';
import { AdminTable, DetailList, IdCode, JsonBlock, Primary, Section, Status, Toolbar, When, useAdminMutation, type Row } from '@/components/admin/ui';
import { useAdminHealth } from '@/components/shell/AdminShell';
import type { Health } from '@/components/admin/data';

export default function JobsPage() {
  const [status, setStatus] = useState('failed');
  const [type, setType] = useState('');
  const [typeInput, setTypeInput] = useState('');
  const [open, setOpen] = useState<Row | null>(null);
  const { busy, run } = useAdminMutation('/admin/jobs', '/admin/system-health');
  const j = (useAdminHealth().data as Health | undefined)?.jobs;
  const retry = async (job: Row) => { if (await run(job.id, () => api.post(`/admin/jobs/${job.id}/retry`), 'Job re-queued')) setOpen((o) => (o?.id === job.id ? { ...o, status: 'queued' } : o)); };
  return (
    <div className="space-y-5">
      <AdminHeader icon={<Cog />} tone="electric" eyebrow="System" title="Jobs" description="Durable background work: Hue Evaluation steps, training orchestration, memory sync, webhooks and health checks. Fix the cause, then retry failed jobs." />
      <AdminKpiGrid cols={4}>
        <AdminKpi label="Running" value={j?.running ?? null} icon={<Loader className="h-4 w-4" />} tone="electric" loading={!j} exact hint="Picked up by a worker" />
        <AdminKpi label="Queued" value={j?.queued ?? null} icon={<ServerCog className="h-4 w-4" />} tone={(j?.oldestQueuedAgeSeconds ?? 0) >= 600 ? 'warning' : 'gold'} loading={!j} exact
          hint={j ? (j.oldestQueuedAgeSeconds == null ? 'All scheduled for later · none due' : `Oldest due waiting ${Math.max(1, Math.round(j.oldestQueuedAgeSeconds / 60))} min`) : undefined} />
        <AdminKpi label="Failed" value={j?.failed ?? null} icon={<XCircle className="h-4 w-4" />} tone={j?.failed ? 'danger' : 'success'} loading={!j} exact hint={j?.failed ? 'Fix the cause, then retry' : 'Nothing to retry'} />
        <AdminKpi label="Completed" value={j?.completed ?? null} icon={<CheckCircle2 className="h-4 w-4" />} tone="success" loading={!j} exact hint="All time" />
      </AdminKpiGrid>
      <AdminTable title="Queue" path={`/admin/jobs?${new URLSearchParams({ ...(status ? { status } : {}), ...(type ? { type } : {}) })}`} onRowClick={setOpen} refreshInterval={15000}
        empty={`No ${status || ''} jobs${type ? ` of type ${type}` : ''}`}
        toolbar={<Toolbar>
          <SegmentedControl ariaLabel="Job status" size="sm" value={status} onChange={setStatus} options={[
            { value: 'failed', label: 'Failed', count: j?.failed || undefined, dot: j?.failed ? 'danger' : undefined }, { value: 'queued', label: 'Queued', count: j?.queued || undefined },
            { value: 'running', label: 'Running', count: j?.running || undefined }, { value: 'completed', label: 'Completed' }, { value: '', label: 'All' },
          ]} />
          <form className="flex gap-2 sm:ml-auto" onSubmit={(e) => { e.preventDefault(); setType(typeInput.trim()); }}>
            <Input aria-label="Job type" placeholder="Exact job type" value={typeInput} onChange={(e) => setTypeInput(e.target.value)} className="h-9 sm:w-56" />
            <Button size="sm" variant="outline" type="submit">Filter</Button>
          </form>
        </Toolbar>}
        columns={[
          { key: 'type', header: 'Job', primary: true, cell: (r) => <Primary title={<code className="font-mono text-xs">{r.type}</code>} sub={String(r.id).slice(0, 8)} /> },
          { key: 'st', header: 'Status', cell: (r) => <Status value={r.status} /> },
          { key: 'att', header: 'Attempts', align: 'right', cell: (r) => <span className="tabular-nums text-sm">{r.attempts ?? 0}/{r.maxAttempts ?? '—'}</span> },
          { key: 'err', header: 'Last error', hideBelow: 'lg', cell: (r) => <p className="max-w-xs truncate text-xs text-danger-soft" title={r.lastError ?? ''}>{r.lastError ?? ''}</p> },
          { key: 'run', header: 'Run at', align: 'right', cell: (r) => <When at={r.runAt} /> },
          { key: 'act', header: '', align: 'right', hideOnCard: false, cell: (r) => r.status === 'failed' ? <Button size="sm" variant="outline" loading={busy === r.id} onClick={(e) => { e.stopPropagation(); void retry(r); }}>Retry</Button> : null },
        ]} />
      <Drawer open={!!open} onClose={() => setOpen(null)} width="lg" title={open?.type} description={open ? `Job ${String(open.id).slice(0, 8)}` : undefined}
        footer={open?.status === 'failed' ? <div className="flex justify-end"><Button variant="primary" icon={<RotateCcw className="h-4 w-4" />} loading={busy === open.id} onClick={() => void retry(open)}>Retry job</Button></div> : undefined}>
        {open && (
          <div className="space-y-5">
            <Status value={open.status} />
            {open.lastError && <Alert tone="danger" title="Last error"><span className="break-words font-mono text-xs">{open.lastError}</span></Alert>}
            <DetailList items={[
              ['Job ID', <IdCode key="i" id={open.id} chars={13} />], ['Attempts', `${open.attempts ?? 0} of ${open.maxAttempts ?? '—'}`],
              ['Run at', <When key="r" at={open.runAt} relative={false} />], ['Created', <When key="c" at={open.createdAt} relative={false} />],
              ['Locked at', <When key="l" at={open.lockedAt} relative={false} />], ['Completed', <When key="d" at={open.completedAt} relative={false} />],
            ]} />
            <Section title="Payload"><JsonBlock value={open.payload} /></Section>
          </div>
        )}
      </Drawer>
    </div>
  );
}
