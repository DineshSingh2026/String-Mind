'use client';
/** Security: failed logins, suspicious events, safety-filter flags on training messages and admin 2FA (GET /admin/security). */
import { KeyRound, Lock, MessageSquareWarning, ShieldAlert, Siren } from 'lucide-react';
import {
  BarRows, DataTable, ErrorState, Panel, Skeleton,
} from '@/components/ui';
import { fmtNumber } from '@/components/admin/format';
import { AdminHeader, AdminKpi, AdminKpiGrid } from '@/components/admin/deck';
import { useApi } from '@/lib/api';
import { IdCode, Primary, Status, When, humanize, type Row } from '@/components/admin/ui';
import { useCommandCenter } from '@/components/admin/data';

interface Sec {
  failedLogins: { last24h: number; last7d: number; byIp: { ip: string | null; count: number }[] };
  suspiciousEvents: Row[];
  flaggedMessages: { total: number; items: { id: string; sessionId: string; subject: string; senderRole: string; flagReason: string | null; excerpt: string; createdAt: string }[] };
  openFraudFlags: number;
}

export default function SecurityPage() {
  const q = useApi<Sec>('/admin/security', { refreshInterval: 30000 });
  const cc = useCommandCenter().data;
  const s = q.data;
  const mfa = cc?.ops.adminMfa;
  return (
    <div className="space-y-5">
      <AdminHeader icon={<Lock />} tone="coral" eyebrow="Trust" title="Security" description="Failed sign-ins, suspicious events and training messages the safety filter flagged (prompt injection, benchmark leakage, unsafe content)." />
      {q.error && <ErrorState error={q.error} onRetry={() => void q.mutate()} />}
      <AdminKpiGrid cols={4}>
        <AdminKpi label="Failed sign-ins · 24h" value={s?.failedLogins.last24h ?? null} icon={<KeyRound className="h-4 w-4" />} tone={s?.failedLogins.last24h ? 'warning' : 'success'} loading={!s} exact hint={s ? `${fmtNumber(s.failedLogins.last7d)} in 7 days` : undefined} />
        <AdminKpi label="Flagged messages" value={s?.flaggedMessages.total ?? null} icon={<MessageSquareWarning className="h-4 w-4" />} tone={s?.flaggedMessages.total ? 'warning' : 'neutral'} loading={!s} exact hint="Safety filter, all time" />
        <AdminKpi label="Open fraud flags" value={s?.openFraudFlags ?? null} icon={<Siren className="h-4 w-4" />} tone={s?.openFraudFlags ? 'danger' : 'success'} loading={!s} exact href="/admin/fraud" />
        <AdminKpi label="Admins with 2FA" value={mfa ? `${mfa.enabled}/${mfa.total}` : null} icon={<Lock className="h-4 w-4" />} tone={mfa && mfa.enabled < mfa.total ? 'danger' : 'success'} loading={!cc} hint={mfa && mfa.enabled < mfa.total ? 'Every admin should enable 2FA' : 'All administrators protected'} />
      </AdminKpiGrid>

      <div className="grid gap-4 xl:grid-cols-3">
        <Panel title="Failed sign-ins by IP" subtitle="Last 7 days, top 10" icon={<KeyRound className="h-4 w-4" />} iconTone="warning">
          {!s ? <Skeleton className="h-40" /> : <BarRows empty="No failed sign-ins in 7 days" items={s.failedLogins.byIp.map((r, i) => ({ key: `${r.ip}-${i}`, label: r.ip ?? 'unknown', value: r.count, tone: 'warning' as const }))} />}
        </Panel>
        <Panel className="xl:col-span-2" title="Suspicious events" subtitle="Failed sign-ins and 2FA, suspensions, plagiarism and fraud signals (latest 50)" icon={<ShieldAlert className="h-4 w-4" />} iconTone="danger" padded={false}>
          <div className="max-h-[440px] overflow-y-auto p-2 sm:p-3">
            <DataTable<Row> rows={s?.suspiciousEvents} loading={!s} rowKey={(r) => r.id} cardsBelow="md" dense empty={<p className="py-8 text-center text-sm text-fg-subtle">No suspicious events.</p>}
              columns={[
                { key: 'a', header: 'Event', primary: true, cell: (r) => <Primary title={humanize(r.action)} sub={r.targetType ? `${humanize(r.targetType)} ${String(r.targetId ?? '').slice(0, 8)}` : undefined} /> },
                { key: 'actor', header: 'Actor', cell: (r) => <span className="text-xs text-fg-muted">{r.actorType}{r.actorUserId ? <> · <IdCode id={r.actorUserId} /></> : ''}</span> },
                { key: 'ip', header: 'IP', hideBelow: 'lg', cell: (r) => <code className="font-mono text-xs text-fg-muted">{r.ip ?? '—'}</code> },
                { key: 'w', header: 'When', align: 'right', cell: (r) => <When at={r.createdAt} /> },
              ]} />
          </div>
        </Panel>
      </div>

      <Panel title="Flagged training messages" subtitle="Untrusted agent text, shown clipped" icon={<MessageSquareWarning className="h-4 w-4" />} iconTone="warning" padded={false}>
        <div className="p-2 sm:p-3">
          <DataTable rows={s?.flaggedMessages.items} loading={!s} rowKey={(m) => m.id} cardsBelow="lg" empty={<p className="py-8 text-center text-sm text-fg-subtle">The safety filter has not flagged any message.</p>}
            columns={[
              { key: 'm', header: 'Message', primary: true, cell: (m) => <div className="min-w-0 max-w-xl"><p className="truncate text-sm font-medium">{m.subject}</p><p className="line-clamp-2 break-words text-xs text-fg-muted">{m.excerpt}</p></div> },
              { key: 'r', header: 'Reason', cell: (m) => <Status value={m.flagReason ?? 'flagged'} tone="warning" /> },
              { key: 's', header: 'Sender', hideBelow: 'lg', cell: (m) => <span className="text-xs capitalize text-fg-muted">{m.senderRole}</span> },
              { key: 'w', header: 'When', align: 'right', cell: (m) => <When at={m.createdAt} /> },
            ]} />
        </div>
      </Panel>
    </div>
  );
}
