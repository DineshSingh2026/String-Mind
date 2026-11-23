'use client';
/** Disputes: refund the learner, release to the trainer or split. Escrow stays frozen until resolved. */
import { useState } from 'react';
import { CheckCircle2, Gavel, Percent, Scale } from 'lucide-react';
import {
  Alert, Button, Drawer, Field, Input, Textarea, useToast,
} from '@/components/ui';
import { SegmentedControl } from '@/components/admin/kit';
import { AdminHeader, AdminKpi, AdminKpiGrid } from '@/components/admin/deck';
import { api, errorMessage } from '@/lib/api';
import { fmtIdle } from '@/lib/tokens';
import { AdminTable, DetailList, IdCode, Idle, Primary, Section, Status, Toolbar, When, humanize, useRevalidate, type Row } from '@/components/admin/ui';
import { useCommandCenter } from '@/components/admin/data';

export default function DisputesPage() {
  const [status, setStatus] = useState('open');
  const [open, setOpen] = useState<Row | null>(null);
  const cc = useCommandCenter();
  return (
    <div className="space-y-5">
      <AdminHeader icon={<Gavel />} tone="coral" eyebrow="Trust" title="Disputes" description="A learner or trainer contested a training outcome. Review the measured result, then refund, release or split. The resolution is shared with both parties." />
      <AdminKpiGrid cols={4}>
        <AdminKpi label="Open disputes" value={cc.data?.attention.disputes ?? null} icon={<Gavel className="h-4 w-4" />} tone={cc.data?.attention.disputes ? 'danger' : 'success'} loading={!cc.data} exact hint="Open or under review" />
        <AdminKpi label="Disputed sessions" value={cc.data?.training.disputed ?? null} icon={<Scale className="h-4 w-4" />} tone="neutral" loading={!cc.data} exact hint="Session status disputed" />
        <AdminKpi label="Dispute rate" value={cc.data ? (cc.data.training.completed + cc.data.training.disputed ? Math.round((cc.data.training.disputed / (cc.data.training.completed + cc.data.training.disputed)) * 1000) / 10 : 0) : null} unit="%" icon={<Percent className="h-4 w-4" />} tone={cc.data?.training.disputed ? 'coral' : 'mint'} loading={!cc.data} exact hint="Disputed of finished trainings" />
        <AdminKpi label="Settled cleanly" value={cc.data?.training.completed ?? null} icon={<CheckCircle2 className="h-4 w-4" />} tone="mint" loading={!cc.data} exact hint="Completed without a dispute" />
      </AdminKpiGrid>
      <AdminTable title="Disputes" path={`/admin/disputes${status ? `?status=${status}` : ''}`} onRowClick={setOpen} empty={status === 'open' ? 'No open disputes' : 'No disputes'}
        toolbar={<Toolbar><SegmentedControl ariaLabel="Status" size="sm" value={status} onChange={setStatus} options={[{ value: 'open', label: 'Open' }, { value: 'under_review', label: 'Under review' }, { value: 'resolved_refund', label: 'Refunded' }, { value: 'resolved_release', label: 'Released' }, { value: 'resolved_partial', label: 'Split' }, { value: '', label: 'All' }]} /></Toolbar>}
        columns={[
          { key: 's', header: 'Session', primary: true, cell: (d) => <Primary title={d.session?.subject ?? 'Training session'} sub={humanize(d.reason)} /> },
          { key: 'gain', header: 'Measured gain', align: 'right', cell: (d) => <span className="tabular-nums text-sm">{d.session?.improvement != null ? `${d.session.improvement > 0 ? '+' : ''}${Number(d.session.improvement).toFixed(1)} pts` : '—'}</span> },
          { key: 'fee', header: 'Fee', align: 'right', cell: (d) => <Idle value={d.session?.feeCredits} /> },
          { key: 'st', header: 'Status', cell: (d) => <Status value={d.status} /> },
          { key: 'w', header: 'Opened', align: 'right', hideBelow: 'lg', cell: (d) => <When at={d.createdAt} /> },
        ]} />
      <DisputeDrawer d={open} onClose={() => setOpen(null)} />
    </div>
  );
}

function DisputeDrawer({ d, onClose }: { d: Row | null; onClose: () => void }) {
  const toast = useToast();
  const revalidate = useRevalidate();
  const [outcome, setOutcome] = useState<'refund' | 'release' | 'partial'>('refund');
  const [amount, setAmount] = useState('');
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const fee: number | undefined = d?.session?.feeCredits;
  const amt = Number(amount);
  const amtOk = outcome !== 'partial' || (Number.isInteger(amt) && amt > 0 && (fee == null || amt < fee));
  const valid = amtOk && text.trim().length >= 10;
  const openState = d && (d.status === 'open' || d.status === 'under_review');
  const submit = async () => {
    setBusy(true);
    try {
      await api.post(`/admin/disputes/${d!.id}/resolve`, { outcome, ...(outcome === 'partial' ? { refundCredits: amt } : {}), resolution: text.trim() });
      toast('success', 'Dispute resolved and settlement posted'); await revalidate('/admin/disputes', '/admin/command-center'); setText(''); setAmount(''); onClose();
    } catch (e) { toast('danger', errorMessage(e)); } finally { setBusy(false); }
  };
  return (
    <Drawer open={!!d} onClose={onClose} width="lg" title={d?.session?.subject ?? 'Dispute'} description={d ? `${humanize(d.reason)} · fee ${fmtIdle(fee)}` : undefined}
      footer={openState ? <div className="flex justify-end gap-2"><Button variant="ghost" onClick={onClose}>Cancel</Button><Button variant="primary" loading={busy} disabled={!valid} onClick={submit}>Resolve dispute</Button></div> : undefined}>
      {d && (
        <div className="space-y-6">
          {d.details && <div><p className="t-eyebrow mb-1.5">Statement</p><p className="whitespace-pre-wrap break-words text-sm text-fg-muted">{d.details}</p></div>}
          <DetailList items={[
            ['Dispute', <Status key="s" value={d.status} />], ['Session status', <Status key="ss" value={d.session?.status} live={false} />],
            ['Settlement', humanize(d.session?.settlementStatus)], ['Measured gain', d.session?.improvement != null ? `${Number(d.session.improvement).toFixed(1)} pts` : 'Not measured'],
            ['Session', <IdCode key="i" id={d.sessionId} chars={13} />], ['Opened', <When key="w" at={d.createdAt} relative={false} />],
          ]} />
          {!openState ? (d.resolution && <Alert tone="success" title="Resolution">{d.resolution}</Alert>) : (
            <Section title="Decision">
              <div className="space-y-4">
                <SegmentedControl ariaLabel="Outcome" fullWidth value={outcome} onChange={setOutcome} options={[{ value: 'refund', label: 'Refund learner' }, { value: 'release', label: 'Release to trainer' }, { value: 'partial', label: 'Split' }]} />
                {outcome === 'partial' && (
                  <Field label="IDLE refunded to the learner" htmlFor="d-amt" required hint={fee != null ? `Between 1 and ${fee - 1}; the rest goes to the trainer (minus commission).` : undefined} error={amount && !amtOk ? 'Enter a whole number below the session fee' : undefined}>
                    <Input id="d-amt" type="number" min={1} step={1} value={amount} onChange={(e) => setAmount(e.target.value)} />
                  </Field>
                )}
                <Field label="Resolution (shared with both parties)" htmlFor="d-res" required hint="At least 10 characters."><Textarea id="d-res" value={text} onChange={(e) => setText(e.target.value)} maxLength={4000} /></Field>
              </div>
            </Section>
          )}
        </div>
      )}
    </Drawer>
  );
}
