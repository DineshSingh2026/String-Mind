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
    <div className="space-y-5">
      <AdminHeader icon={<CreditCard />} tone="gold" eyebrow="Money" title="Subscriptions" description="Organisation plans. Changing a plan takes effect immediately and is audited." />
      <AdminKpiGrid cols={4}>
        <AdminKpi label="Organisations" value={total} icon={<Building2 className="h-4 w-4" />} tone="electric" loading={!stats} exact />
        <AdminKpi label="Free" value={p ? p.free ?? 0 : null} icon={<Sparkles className="h-4 w-4" />} tone="neutral" loading={!stats} exact />
        <AdminKpi label="Pro" value={p ? p.pro ?? 0 : null} icon={<CreditCard className="h-4 w-4" />} tone="violet" loading={!stats} exact />
        <AdminKpi label="Enterprise" value={p ? p.enterprise ?? 0 : null} icon={<Crown className="h-4 w-4" />} tone="gold" loading={!stats} exact />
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
              <p className="t-eyebrow mb-2">Plan</p>
              <SegmentedControl ariaLabel="Plan" fullWidth value={open.plan} onChange={(plan) => plan !== open.plan && setAct({ s: open, plan })} options={[{ value: 'free', label: 'Free' }, { value: 'pro', label: 'Pro' }, { value: 'enterprise', label: 'Enterprise' }]} />
            </div>
            <DetailList items={[
              ['Organisation ID', <IdCode key="i" id={open.orgId} chars={13} />], ['Subscription', open.subscription ? humanize(open.subscription.status) : 'None'],
              ['Period end', <When key="e" at={open.subscription?.currentPeriodEnd} relative={false} />], ['Since', <When key="s" at={open.subscription?.createdAt} relative={false} />],
            ]} />
            <p className="text-xs text-fg-subtle">Plans gate features only; IDLE is never bought with fiat.</p>
          </div>
        )}
      </Drawer>
      <ConfirmModal open={!!act} onClose={() => setAct(null)} tone="primary" title={`Move ${act?.s.orgName ?? ''} to ${act?.plan ?? ''}?`} confirmLabel="Change plan" successMessage="Plan updated"
        onConfirm={async () => { await api.patch(`/admin/orgs/${act!.s.orgId}/plan`, { plan: act!.plan }); setOpen((o) => (o ? { ...o, plan: act!.plan } : o)); await revalidate('/admin/subscriptions'); }} />
    </div>
  );
}
