'use client';
/** Users: member accounts. Suspend / reactivate; super admins can change platform roles. Every change is audited. */
import { useState, useEffect } from 'react';
import { KeyRound, Settings2, ShieldCheck, UserCheck, UserPlus, Users, UserX } from 'lucide-react';
import {
  Avatar, Button, Drawer, Select,
} from '@/components/ui';
import { fmtNumber } from '@/components/admin/format';
import { SegmentedControl } from '@/components/admin/kit';
import { AdminHeader, AdminKpi, AdminKpiGrid } from '@/components/admin/deck';
import { api } from '@/lib/api';
import { useSession } from '@/lib/session';
import { ConfirmModal } from '@/components/training/ConfirmModal';
import { AgentGlyph, bucketLabel, AdminTable, DetailList, MobileRow, Primary, SearchInput, Status, Toolbar, When, IdCode, pctChange, useRevalidate, type Row } from '@/components/admin/ui';
import { useCommandCenter } from '@/components/admin/data';

export default function AdminUsersPage() {
  const { me } = useSession();
  const superAdmin = me?.user.platformRole === 'super_admin';
  const [q, setQ] = useState('');
  useEffect(() => { try { const v = new URLSearchParams(window.location.search).get('q'); if (v) setQ(v); } catch { /* no URL */ } }, []);
  const [status, setStatus] = useState('');
  const [open, setOpen] = useState<Row | null>(null);
  const [target, setTarget] = useState<{ u: Row; patch: Record<string, string>; label: string } | null>(null);
  const revalidate = useRevalidate();
  const cc = useCommandCenter();
  const m = cc.data?.members;
  const mfaGap = !!cc.data && cc.data.ops.adminMfa.enabled < cc.data.ops.adminMfa.total;

  return (
    <div className="space-y-5">
      <AdminHeader icon={<Users />} tone="cyan" eyebrow="People" title="Users" description="Member accounts across every organisation. Suspending revokes all sessions immediately. Only super admins can change platform roles." />
      <AdminKpiGrid cols={5}>
        <AdminKpi label="Members" value={m?.total ?? null} icon={<Users className="h-4 w-4" />} tone="electric" loading={!m} exact hint={m ? `Excl. staff · ${fmtNumber(m.orgs)} orgs` : undefined} />
        <AdminKpi label="New · 7 days" value={m?.new7 ?? null} icon={<UserPlus className="h-4 w-4" />} tone="gold" loading={!m} exact delta={m ? pctChange(m.new7, m.prev7) : null} hint={m ? `prior 7 days ${fmtNumber(m.prev7)}` : undefined}
          spark={cc.data?.series.signups.map((x) => x.value)} sparkLabels={cc.data?.series.signups.map((x) => x.date)} sparkLabelFormat={bucketLabel} sparkKind="bars" />
        <AdminKpi label="Signed in · 24h" value={m?.signedIn24h ?? null} icon={<UserCheck className="h-4 w-4" />} tone="success" loading={!m} exact />
        <AdminKpi label="Suspended" value={m?.suspended ?? null} icon={<UserX className="h-4 w-4" />} tone={m?.suspended ? 'danger' : 'neutral'} loading={!m} exact />
        <AdminKpi label="Admin 2FA coverage" value={cc.data ? (cc.data.ops.adminMfa.total ? Math.round((cc.data.ops.adminMfa.enabled / cc.data.ops.adminMfa.total) * 100) : 100) : null} unit="%" icon={<ShieldCheck className="h-4 w-4" />} tone={mfaGap ? 'coral' : 'mint'} loading={!m} exact href={mfaGap ? '/admin/security' : undefined} live={mfaGap}
          hint={cc.data ? (mfaGap ? <span className="text-coral">{fmtNumber(cc.data.ops.adminMfa.enabled)} of {fmtNumber(cc.data.ops.adminMfa.total)} admins protected · fix →</span> : `all ${fmtNumber(cc.data.ops.adminMfa.total)} admins protected`) : undefined} />
      </AdminKpiGrid>

      <AdminTable title="All accounts" path={`/admin/users?${new URLSearchParams({ ...(q ? { q } : {}), ...(status ? { status } : {}) })}`} onRowClick={setOpen}
        empty={q || status ? 'No users match' : 'No users yet'}
        toolbar={<Toolbar>
          <SegmentedControl ariaLabel="Status" size="sm" className="adm-scroll-x" value={status} onChange={setStatus} options={[{ value: '', label: 'All' }, { value: 'active', label: 'Active' }, { value: 'suspended', label: 'Suspended', count: m?.suspended || undefined }]} />
          <SearchInput value={q} onChange={setQ} placeholder="Name or email" className="sm:ml-auto" />
        </Toolbar>}
        mobileRow={(u) => <MobileRow leading={<AgentGlyph name={u.name ?? u.email} seed={u.id} size={34} />} title={u.name} right={u.platformRole !== 'user' ? <Status value={u.platformRole} live={false} label={u.platformRole.replace('_', ' ')} /> : undefined}
          meta={<>{u.email} · <When at={u.lastLoginAt} /></>} badge={u.status !== 'active' ? <Status value={u.status} /> : !u.mfaEnabled && u.platformRole !== 'user' ? <Status value="off" label="no 2FA" /> : undefined} />}
        columns={[
          { key: 'user', header: 'User', primary: true, cell: (u) => <Primary leading={<AgentGlyph name={u.name ?? u.email} seed={u.id} size={34} />} title={u.name} sub={u.email} /> },
          { key: 'status', header: 'Status', cell: (u) => <Status value={u.status} /> },
          { key: 'role', header: 'Role', cell: (u) => <Status value={u.platformRole} live={false} /> },
          { key: 'mfa', header: '2FA', hideBelow: 'lg', cell: (u) => <Status value={u.mfaEnabled ? 'enabled' : 'off'} tone={u.mfaEnabled ? 'success' : u.platformRole !== 'user' ? 'danger' : 'neutral'} /> },
          { key: 'last', header: 'Last sign-in', sort: (u) => u.lastLoginAt ?? '', cell: (u) => <When at={u.lastLoginAt} /> },
          { key: 'joined', header: 'Joined', align: 'right', hideBelow: 'xl', sort: (u) => u.createdAt, cell: (u) => <When at={u.createdAt} /> },
          { key: 'act', header: <span className="sr-only">Actions</span>, align: 'right', className: 'w-24', cell: (u) => (
            <span className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-line/70 px-2.5 text-xs font-medium text-fg-muted transition group-hover:border-line-strong group-hover:text-fg"><Settings2 className="h-3.5 w-3.5" aria-hidden />Manage</span>) },
        ]} />

      <Drawer open={!!open} onClose={() => setOpen(null)} title={open?.name} description={open?.email}
        footer={open && open.id !== me?.user.id ? (
          <div className="flex justify-end gap-2">
            {open.status === 'suspended'
              ? <Button variant="primary" onClick={() => setTarget({ u: open, patch: { status: 'active' }, label: 'Reactivate user' })}>Reactivate</Button>
              : <Button variant="danger" onClick={() => setTarget({ u: open, patch: { status: 'suspended' }, label: 'Suspend user' })}>Suspend</Button>}
          </div>) : undefined}>
        {open && (
          <div className="space-y-5">
            <div className="flex items-center gap-3"><Avatar name={open.name ?? open.email} size={48} className="rounded-full" /><div className="space-x-1.5"><Status value={open.status} /><Status value={open.platformRole} live={false} /></div></div>
            <DetailList items={[
              ['User ID', <IdCode key="i" id={open.id} chars={13} />], ['Persona', String(open.persona ?? '—').replace(/_/g, ' ')],
              ['Two-factor', open.mfaEnabled ? 'Enabled' : 'Not enabled'], ['Default organisation', <IdCode key="o" id={open.defaultOrgId} />],
              ['Last sign-in', <When key="l" at={open.lastLoginAt} relative={false} />], ['Joined', <When key="j" at={open.createdAt} relative={false} />],
            ]} />
            {superAdmin && open.id !== me?.user.id && (
              <div className="hue-panel--inset rounded-hue-md border border-line/60 p-4">
                <p className="mb-2 flex items-center gap-2 text-sm font-medium"><KeyRound className="h-4 w-4 text-gold" aria-hidden />Platform role</p>
                <Select aria-label="Platform role" value={open.platformRole} onChange={(e) => setTarget({ u: open, patch: { platformRole: e.target.value }, label: `Change role to ${e.target.value.replace('_', ' ')}` })}>
                  <option value="user">User</option><option value="admin">Admin</option><option value="super_admin">Super admin</option>
                </Select>
              </div>
            )}
          </div>
        )}
      </Drawer>

      <ConfirmModal open={!!target} onClose={() => setTarget(null)} title={`${target?.label ?? ''}?`} description={target?.u.email} confirmLabel={target?.label ?? 'Confirm'}
        tone={target?.patch.status === 'suspended' ? 'danger' : 'primary'} successMessage="User updated"
        onConfirm={async () => { const r = await api.patch<Row>(`/admin/users/${target!.u.id}`, target!.patch); setOpen((o) => (o && o.id === r.id ? { ...o, ...r } : o)); await revalidate('/admin/users', '/admin/command-center'); }} />
    </div>
  );
}
