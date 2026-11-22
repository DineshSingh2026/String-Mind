'use client';
/** Fraud flags raised by automated rules (self-dealing training, wash reviews, IDLE farming…). Confirm or dismiss. */
import { useState } from 'react';
import { ShieldAlert, Siren } from 'lucide-react';
import { Button, Drawer, KpiCard, KpiGrid, PageHeader, SegmentedControl } from '@/components/ui';
import { api } from '@/lib/api';
import { ConfirmModal } from '@/components/training/ConfirmModal';
import { AdminTable, DetailList, IdCode, JsonBlock, Primary, Section, Status, Toolbar, When, humanize, useRevalidate, type Row } from '@/components/admin/ui';
import { useCommandCenter } from '@/components/admin/data';

export default function FraudPage() {
  const [status, setStatus] = useState('open');
  const [open, setOpen] = useState<Row | null>(null);
  const [act, setAct] = useState<{ f: Row; status: 'confirmed' | 'dismissed' | 'open' } | null>(null);
  const revalidate = useRevalidate();
  const a = useCommandCenter().data?.attention;
  return (
    <div className="space-y-5">
      <PageHeader eyebrow={<><Siren className="h-3.5 w-3.5" aria-hidden />Trust</>} title="Fraud" description="Automated rules flag self-dealing training, wash reviews and IDLE farming. Investigate, then confirm or dismiss. Every decision is audited." />
      <KpiGrid cols={2}>
        <KpiCard label="Open flags" value={a?.fraudFlags ?? null} icon={<Siren className="h-4 w-4" />} tone={a?.fraudFlags ? 'warning' : 'success'} loading={!a} exact />
        <KpiCard label="High severity" value={a?.highSeverityFraud ?? null} icon={<ShieldAlert className="h-4 w-4" />} tone={a?.highSeverityFraud ? 'danger' : 'neutral'} loading={!a} exact />
      </KpiGrid>
      <AdminTable title="Flags" path={`/admin/fraud-flags${status ? `?status=${status}` : ''}`} onRowClick={setOpen} empty={status === 'open' ? 'No open flags' : 'No flags'}
        toolbar={<Toolbar><SegmentedControl ariaLabel="Status" size="sm" value={status} onChange={setStatus} options={[{ value: 'open', label: 'Open', count: a?.fraudFlags || undefined }, { value: 'confirmed', label: 'Confirmed' }, { value: 'dismissed', label: 'Dismissed' }, { value: '', label: 'All' }]} /></Toolbar>}
        columns={[
          { key: 'rule', header: 'Rule', primary: true, cell: (f) => <Primary title={humanize(f.rule)} sub={`${humanize(f.targetType)} · ${String(f.targetId).slice(0, 8)}`} /> },
          { key: 'sev', header: 'Severity', cell: (f) => <Status value={f.severity} live={false} /> },
          { key: 'st', header: 'Status', cell: (f) => <Status value={f.status === 'confirmed' ? 'confirmed' : f.status} live={false} /> },
          { key: 'w', header: 'Raised', align: 'right', cell: (f) => <When at={f.createdAt} /> },
        ]} />
      <Drawer open={!!open} onClose={() => setOpen(null)} title={open ? humanize(open.rule) : undefined} description={open ? `${humanize(open.targetType)} flag` : undefined}
        footer={open ? <div className="flex justify-end gap-2">
          {open.status === 'open' ? <>
            <Button variant="outline" onClick={() => setAct({ f: open, status: 'dismissed' })}>Dismiss</Button>
            <Button variant="danger" onClick={() => setAct({ f: open, status: 'confirmed' })}>Confirm fraud</Button>
          </> : <Button variant="ghost" onClick={() => setAct({ f: open, status: 'open' })}>Reopen</Button>}
        </div> : undefined}>
        {open && (
          <div className="space-y-5">
            <div className="flex gap-1.5"><Status value={open.severity} live={false} /><Status value={open.status} live={false} /></div>
            <DetailList items={[['Target', humanize(open.targetType)], ['Target ID', <IdCode key="t" id={open.targetId} chars={13} />], ['Raised', <When key="w" at={open.createdAt} relative={false} />], ['Reviewed by', open.reviewedBy ? <IdCode key="r" id={open.reviewedBy} /> : 'Not reviewed']]} />
            <Section title="Evidence"><JsonBlock value={open.details} /></Section>
          </div>
        )}
      </Drawer>
      <ConfirmModal open={!!act} onClose={() => setAct(null)} tone={act?.status === 'confirmed' ? 'danger' : 'primary'} title={`Mark flag as ${act?.status ?? ''}?`} description={act ? humanize(act.f.rule) : undefined}
        confirmLabel="Update flag" successMessage="Flag updated"
        onConfirm={async () => { await api.post(`/admin/fraud-flags/${act!.f.id}`, { status: act!.status }); setOpen(null); await revalidate('/admin/fraud-flags', '/admin/command-center'); }} />
    </div>
  );
}
