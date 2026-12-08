'use client';
/** Subscriptions: organisation plans (free / pro / enterprise). Plan mix from GET /admin/subscriptions/stats. */
import { useState } from 'react';
import { Building2, CreditCard, Crown, Sparkles } from 'lucide-react';
import {
  Drawer,
} from '@/components/ui';
import { SegmentedControl } from '@/components/admin/kit';
import { AdminHeader, AdminKpi, AdminKpiGrid } from '@/components/admin/deck';
import { api, useApi } from '@/lib/api';
import { ConfirmModal } from '@/components/training/ConfirmModal';
import { AdminTable, DetailList, IdCode, Primary, Status, When, humanize, useRevalidate, type Row } from '@/components/admin/ui';

export default function SubscriptionsPage() {
  const [open, setOpen] = useState<Row | null>(null);
  const [act, setAct] = useState<{ s: Row; plan: string } | null>(null);
  const revalidate = useRevalidate();
  const stats = useApi<{ plans: Record<string, number>; subscriptions: Record<string, number> }>('/admin/subscriptions/stats').data;
  const p = stats?.plans;
  const total = p ? Object.values(p).reduce((a, b) => a + b, 0) : null;
  return (
    <div className="adm-stack">
      <AdminHeader eyebrow="Money" title="Subscriptions" description="Organisation plans. Select an organisation to change its plan; the change takes effect immediately and is audited. Plans gate features only; they do not add USDC to wallets." />
      <AdminKpiGrid>
        <AdminKpi label="Organisations" value={total} icon={<Building2 />} loading={!stats} exact hint="Total of the plan counts from the plan statistics" />
        <AdminKpi label="Free" value={p ? p.free ?? 0 : null} icon={<Sparkles />} loading={!stats} exact hint="Free plan" />
        <AdminKpi label="Pro" value={p ? p.pro ?? 0 : null} icon={<CreditCard />} loading={!stats} exact hint="Pro plan" />
        <AdminKpi label="Enterprise" value={p ? p.enterprise ?? 0 : null} icon={<Crown />} loading={!stats} exact hint="Enterprise plan" />
      </AdminKpiGrid>
      <AdminTable title="Organisations" path="/admin/subscriptions" onRowClick={setOpen} rowKey={(s: Row) => s.orgId} empty="No organisations yet"
        columns={[
          { key: 'org', header: 'Organisation', primary: true, cell: (s) => <Primary title={s.orgName} sub={humanize(s.type)} /> },
          { key: 'plan', header: 'Plan', cell: (s) => <Status value={s.plan} live={false} /> },
          { key: 'status', header: 'Subscription', cell: (s) => <Status value={s.subscription?.status ?? 'none'} tone={s.subscription ? undefined : 'neutral'} /> },
          { key: 'end', header: 'Period end', hideBelow: 'lg', cell: (s) => <When at={s.subscription?.currentPeriodEnd} relative={false} /> },
        ]} />
      <Drawer open={!!open} onClose={() => setOpen(null)} title={open?.orgName} description={open ? humanize(open.type) : undefined}>
        {open && (
          <div className="space-y-5">
            <div>
              <p className="mb-2 text-[13px] font-semibold text-fg">Plan</p>
              <SegmentedControl ariaLabel="Plan" fullWidth value={open.plan} onChange={(plan) => plan !== open.plan && setAct({ s: open, plan })} options={[{ value: 'free', label: 'Free' }, { value: 'pro', label: 'Pro' }, { value: 'enterprise', label: 'Enterprise' }]} />
            </div>
            <DetailList items={[
              ['Organisation ID', <IdCode key="i" id={open.orgId} chars={13} />], ['Subscription', open.subscription ? humanize(open.subscription.status) : 'None'],
              ['Period end', <When key="e" at={open.subscription?.currentPeriodEnd} relative={false} />], ['Since', <When key="s" at={open.subscription?.createdAt} relative={false} />],
            ]} />
            <p className="text-xs text-fg-subtle">Plans gate features only; they do not add USDC to wallets.</p>
          </div>
        )}
      </Drawer>
      <ConfirmModal open={!!act} onClose={() => setAct(null)} tone="primary" title={`Move ${act?.s.orgName ?? ''} to ${act?.plan ?? ''}?`} confirmLabel="Change plan" successMessage="Plan updated"
        onConfirm={async () => { await api.patch(`/admin/orgs/${act!.s.orgId}/plan`, { plan: act!.plan }); setOpen((o) => (o ? { ...o, plan: act!.plan } : o)); await revalidate('/admin/subscriptions'); }} />
    </div>
  );
}
