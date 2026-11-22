'use client';
/** Users: member accounts. Suspend / reactivate; super admins can change platform roles. Every change is audited. */
import { useState } from 'react';
import { KeyRound, ShieldCheck, UserCheck, UserPlus, Users, UserX } from 'lucide-react';
import { Avatar, Button, Drawer, KpiCard, KpiGrid, PageHeader, SegmentedControl, Select, fmtNumber } from '@/components/ui';
import { api } from '@/lib/api';
import { useSession } from '@/lib/session';
import { ConfirmModal } from '@/components/training/ConfirmModal';
import { AdminTable, DetailList, Primary, SearchInput, Status, Toolbar, When, IdCode, pctChange, useRevalidate, type Row } from '@/components/admin/ui';
import { useCommandCenter } from '@/components/admin/data';

export default function AdminUsersPage() {
  const { me } = useSession();
  const superAdmin = me?.user.platformRole === 'super_admin';
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('');
  const [open, setOpen] = useState<Row | null>(null);
  const [target, setTarget] = useState<{ u: Row; patch: Record<string, string>; label: string } | null>(null);
  const revalidate = useRevalidate();
  const cc = useCommandCenter();
  const m = cc.data?.members;

  return (
    <div className="space-y-5">
      <PageHeader eyebrow={<><Users className="h-3.5 w-3.5" aria-hidden />People</>} title="Users" description="Member accounts across every organisation. Suspending revokes all sessions immediately. Only super admins can change platform roles." />
      <KpiGrid cols={5}>
        <KpiCard label="Members" value={m?.total ?? null} icon={<Users className="h-4 w-4" />} tone="electric" loading={!m} exact hint={m ? `${fmtNumber(m.orgs)} organisations` : undefined} />
        <KpiCard label="New · 7 days" value={m?.new7 ?? null} icon={<UserPlus className="h-4 w-4" />} tone="gold" loading={!m} exact delta={m ? pctChange(m.new7, m.prev7) : null} hint={m ? `prior 7 days ${fmtNumber(m.prev7)}` : undefined} />
        <KpiCard label="Signed in · 24h" value={m?.signedIn24h ?? null} icon={<UserCheck className="h-4 w-4" />} tone="success" loading={!m} exact />
        <KpiCard label="Suspended" value={m?.suspended ?? null} icon={<UserX className="h-4 w-4" />} tone={m?.suspended ? 'danger' : 'neutral'} loading={!m} exact />
        <KpiCard label="Administrators" value={m?.admins ?? null} icon={<ShieldCheck className="h-4 w-4" />} tone="violet" loading={!m} exact hint={cc.data ? `${fmtNumber(cc.data.ops.adminMfa.enabled)} with 2FA` : undefined} />
      </KpiGrid>

      <AdminTable title="All accounts" path={`/admin/users?${new URLSearchParams({ ...(q ? { q } : {}), ...(status ? { status } : {}) })}`} onRowClick={setOpen}
        empty={q || status ? 'No users match' : 'No users yet'}
        toolbar={<Toolbar>
          <SegmentedControl ariaLabel="Status" size="sm" value={status} onChange={setStatus} options={[{ value: '', label: 'All' }, { value: 'active', label: 'Active' }, { value: 'suspended', label: 'Suspended', count: m?.suspended || undefined }]} />
          <SearchInput value={q} onChange={setQ} placeholder="Name or email" className="sm:ml-auto" />
        </Toolbar>}
        columns={[
          { key: 'user', header: 'User', primary: true, cell: (u) => <Primary leading={<Avatar name={u.name ?? u.email} size={32} className="rounded-full" />} title={u.name} sub={u.email} /> },
          { key: 'status', header: 'Status', cell: (u) => <Status value={u.status} /> },
          { key: 'role', header: 'Role', cell: (u) => <Status value={u.platformRole} live={false} /> },
          { key: 'mfa', header: '2FA', hideBelow: 'lg', cell: (u) => <Status value={u.mfaEnabled ? 'enabled' : 'off'} tone={u.mfaEnabled ? 'success' : u.platformRole !== 'user' ? 'danger' : 'neutral'} /> },
          { key: 'last', header: 'Last sign-in', sort: (u) => u.lastLoginAt ?? '', cell: (u) => <When at={u.lastLoginAt} /> },
          { key: 'joined', header: 'Joined', align: 'right', hideBelow: 'xl', sort: (u) => u.createdAt, cell: (u) => <When at={u.createdAt} /> },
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
