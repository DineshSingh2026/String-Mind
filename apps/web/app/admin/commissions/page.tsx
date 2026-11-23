'use client';
/** Commissions: platform cut of training and knowledge sales (basis points). Rules: GET/POST/DELETE /admin/commissions. */
import { useState } from 'react';
import { Globe2, Layers, Percent, Plus, Building2, Landmark } from 'lucide-react';
import { DEFAULT_COMMISSION_BPS } from '@aix/shared';
import {
  Alert, Button, ChartCard, DataTable, Field, Input, Modal, Panel, Select, Skeleton, TrendChart, fmtPct, useToast,
} from '@/components/ui';
import { fmtCompact } from '@/components/admin/format';
import { SegmentedControl } from '@/components/admin/kit';
import { AdminHeader, AdminKpi, AdminKpiGrid } from '@/components/admin/deck';
import { api, errorMessage, useApi } from '@/lib/api';
import { fmtIdle } from '@/lib/tokens';
import { ConfirmModal } from '@/components/training/ConfirmModal';
import { IdCode, PERIOD_LABEL, PeriodSwitch, Status, When, bucketLabel, deltaLabel, pctChange, usePeriod, useRevalidate, type Row } from '@/components/admin/ui';
import { usePulse } from '@/components/admin/data';

type Domain = { id: string; slug: string; name: string };

export default function CommissionsPage() {
  const [create, setCreate] = useState(false);
  const [del, setDel] = useState<Row | null>(null);
  const [period, setPeriod] = usePeriod('hue.admin.period', '7d');
  const revalidate = useRevalidate();
  const rules = useApi<Row[]>('/admin/commissions');
  const domains = useApi<Domain[]>('/assessments/domains');
  const pulse = usePulse(period).data;
  const rev = pulse?.metrics.revenue;
  const list = Array.isArray(rules.data) ? rules.data : [];
  const global = list.find((r) => r.scope === 'global');
  const domainName = (id: string) => (Array.isArray(domains.data) ? domains.data.find((d) => d.id === id)?.name : undefined);

  return (
    <div className="space-y-5">
      <AdminHeader icon={<Percent />} tone="gold" eyebrow="Money" title="Commissions" description="The platform's cut of each settled training. The most specific active rule wins: organisation › domain › global. The rate is locked into a session when it is accepted."
        actions={<><PeriodSwitch value={period} onChange={setPeriod} /><Button variant="primary" icon={<Plus className="h-4 w-4" />} onClick={() => setCreate(true)}>Add rule</Button></>} />

      <AdminKpiGrid cols={4}>
        <AdminKpi label="Global rate" value={global ? fmtPct(global.rateBps / 100, 2) : rules.data ? fmtPct(DEFAULT_COMMISSION_BPS / 100, 0) : null} icon={<Globe2 className="h-4 w-4" />} tone="gold" loading={rules.isLoading} hint={global ? `${global.rateBps} bps` : 'Default (no global rule)'} />
        <AdminKpi label="Domain rules" value={rules.data ? list.filter((r) => r.scope === 'domain').length : null} icon={<Layers className="h-4 w-4" />} tone="violet" loading={rules.isLoading} exact />
        <AdminKpi label="Organisation rules" value={rules.data ? list.filter((r) => r.scope === 'org').length : null} icon={<Building2 className="h-4 w-4" />} tone="electric" loading={rules.isLoading} exact />
        <AdminKpi label={`Earned · ${period.toUpperCase()}`} value={rev?.value ?? null} exact unit="IDLE" icon={<Landmark className="h-4 w-4" />} tone="success" loading={!pulse}
          delta={pctChange(rev?.value, rev?.previous)} deltaLabel={deltaLabel(rev?.value, rev?.previous)} spark={rev?.series.map((v) => v ?? 0)} sparkKind="bars" />
      </AdminKpiGrid>

      <div className="grid gap-4 xl:grid-cols-5">
        <Panel className="xl:col-span-3" title="Active rules" icon={<Percent className="h-4 w-4" />} iconTone="gold" padded={false}>
          <div className="p-2 sm:p-3">
            <DataTable<Row> rows={list} rowKey={(r) => r.id} loading={rules.isLoading} cardsBelow="md"
              empty={<p className="py-8 text-center text-sm text-fg-subtle">No rules: the default {fmtPct(DEFAULT_COMMISSION_BPS / 100, 0)} applies.</p>}
              columns={[
                { key: 'scope', header: 'Scope', primary: true, cell: (r) => <Status value={r.scope} tone={r.scope === 'org' ? 'gold' : r.scope === 'domain' ? 'violet' : 'electric'} /> },
                { key: 'target', header: 'Applies to', cell: (r) => r.scope === 'global' ? 'Every session' : r.scope === 'domain' ? (domainName(r.scopeId) ?? <IdCode id={r.scopeId} />) : <IdCode id={r.scopeId} /> },
                { key: 'rate', header: 'Rate', align: 'right', sort: (r) => r.rateBps, cell: (r) => <span className="t-num text-base">{fmtPct(r.rateBps / 100, 2)} <span className="text-xs font-normal text-fg-subtle">{r.rateBps} bps</span></span> },
                { key: 'created', header: 'Since', hideBelow: 'lg', cell: (r) => <When at={r.createdAt} /> },
                { key: 'act', header: '', align: 'right', cell: (r) => <Button size="sm" variant="ghost" className="text-danger-soft" onClick={() => setDel(r)}>Remove</Button> },
              ]} />
          </div>
        </Panel>
        <ChartCard className="xl:col-span-2" title="Commission earned" subtitle={`Settled training commission over the ${PERIOD_LABEL[period]}`} icon={<Landmark className="h-4 w-4" />} iconTone="success">
          {!pulse || !rev ? <Skeleton className="h-[200px]" /> : <TrendChart height={200} labels={pulse.labels} labelFormat={bucketLabel} valueFormat={(n) => fmtCompact(n)} series={[{ key: 'rev', label: 'Commission', tone: 'gold', values: rev.series }]} empty="No commission settled in this period" />}
        </ChartCard>
      </div>

      <CreateRule open={create} domains={Array.isArray(domains.data) ? domains.data : []} onClose={() => setCreate(false)} />
      <ConfirmModal open={!!del} onClose={() => setDel(null)} title="Remove commission rule?" confirmLabel="Remove rule" successMessage="Rule removed"
        description="Future sessions fall back to the next applicable rule. Existing sessions keep their locked rate."
        onConfirm={async () => { await api.del(`/admin/commissions/${del!.id}`); await revalidate('/admin/commissions'); }} />
    </div>
  );
}

function CreateRule({ open, domains, onClose }: { open: boolean; domains: Domain[]; onClose: () => void }) {
  const toast = useToast();
  const revalidate = useRevalidate();
  const [scope, setScope] = useState<'global' | 'domain' | 'org'>('global');
  const [scopeId, setScopeId] = useState('');
  const [pct, setPct] = useState('20');
  const [busy, setBusy] = useState(false);
  const n = Number(pct);
  const valid = pct !== '' && n >= 0 && n <= 100 && (scope === 'global' || /^[0-9a-f-]{36}$/i.test(scopeId.trim()));
  const submit = async () => {
    setBusy(true);
    try {
      await api.post('/admin/commissions', { scope, ...(scope !== 'global' ? { scopeId: scopeId.trim() } : {}), rateBps: Math.round(n * 100) });
      toast('success', 'Commission rule added'); await revalidate('/admin/commissions'); onClose();
    } catch (e) { toast('danger', errorMessage(e)); } finally { setBusy(false); }
  };
  return (
    <Modal open={open} onClose={onClose} title="Add commission rule" description="A new rule supersedes the active rule for the same target."
      footer={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button variant="primary" loading={busy} disabled={!valid} onClick={submit}>Add rule</Button></>}>
      <div className="space-y-4">
        <SegmentedControl ariaLabel="Scope" fullWidth value={scope} onChange={(v) => { setScope(v); setScopeId(''); }} options={[{ value: 'global', label: 'Global' }, { value: 'domain', label: 'Domain' }, { value: 'org', label: 'Organisation' }]} />
        {scope === 'domain' && (
          <Field label="Domain" htmlFor="c-domain"><Select id="c-domain" value={scopeId} onChange={(e) => setScopeId(e.target.value)}><option value="">Select a domain…</option>{domains.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</Select></Field>
        )}
        {scope === 'org' && <Field label="Organisation ID" htmlFor="c-org" hint="UUID of the organisation (see Subscriptions or Economy › Wallets)."><Input id="c-org" value={scopeId} onChange={(e) => setScopeId(e.target.value)} placeholder="00000000-0000-0000-0000-000000000000" /></Field>}
        <Field label="Rate (%)" htmlFor="c-rate" hint={`= ${Math.round((n || 0) * 100)} basis points`} error={pct !== '' && (n < 0 || n > 100) ? '0–100' : undefined}><Input id="c-rate" type="number" step="0.01" min={0} max={100} value={pct} onChange={(e) => setPct(e.target.value)} /></Field>
        {scope === 'global' && <Alert tone="info">Applies to every session without a more specific rule.</Alert>}
      </div>
    </Modal>
  );
}
