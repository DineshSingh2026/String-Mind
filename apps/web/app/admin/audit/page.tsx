'use client';
/** Audit log: append-only record of security-relevant and administrative actions (GET /admin/audit). */
import { useState } from 'react';
import { ScrollText } from 'lucide-react';
import {
  Drawer, cn,
} from '@/components/ui';
import { SegmentedControl } from '@/components/admin/kit';
import { AdminHeader } from '@/components/admin/deck';
import { AdminTable, DetailList, IdCode, JsonBlock, Primary, SearchInput, Section, Status, Toolbar, When, humanize, type Row } from '@/components/admin/ui';

const PREFIXES = [{ value: '', label: 'All' }, { value: 'admin.', label: 'Admin' }, { value: 'auth.', label: 'Sign-in' }, { value: 'hue_evaluation', label: 'Evaluation' }, { value: 'training', label: 'Training' }, { value: 'wallet', label: 'Wallet' }];

/** Colour-code an action family so the log scans at a glance. */
const DOT = (a: string) => a.includes('fail') || a.includes('suspend') || a.includes('remove') ? 'bg-danger ring-danger/15'
  : a.startsWith('admin.') ? 'bg-gold ring-gold/15' : a.startsWith('auth.') ? 'bg-cyan ring-cyan/15'
  : a.startsWith('wallet') ? 'bg-mint ring-mint/15' : a.startsWith('training') ? 'bg-magenta ring-magenta/15' : a.startsWith('hue_evaluation') ? 'bg-violet ring-violet/15' : 'bg-fg-subtle ring-ink-700';

export default function AuditPage() {
  const [prefix, setPrefix] = useState('');
  const [action, setAction] = useState('');
  const [actor, setActor] = useState('');
  const [open, setOpen] = useState<Row | null>(null);
  const act = action || prefix;
  return (
    <div className="space-y-5">
      <AdminHeader icon={<ScrollText />} tone="electric" eyebrow="System" title="Audit log" description="Append-only. Every admin mutation, sign-in, evaluation switch and money movement leaves a row here." />
      <AdminTable title="Events" path={`/admin/audit?${new URLSearchParams({ ...(act ? { action: act } : {}), ...(actor ? { actor } : {}) })}`} onRowClick={setOpen} pageSize={30} refreshInterval={30000} dense
        empty="No audit events match"
        toolbar={<Toolbar>
          <SegmentedControl ariaLabel="Action group" size="sm" className="adm-scroll-x" value={prefix} onChange={(v) => { setPrefix(v); setAction(''); }} options={PREFIXES} />
          <SearchInput value={action} onChange={(v) => setAction(v.replace(/\*+$/, ''))} placeholder="Action, e.g. admin.*" className="sm:ml-auto sm:w-56" />
          <SearchInput value={actor} onChange={setActor} placeholder="Actor email or ID" className="sm:w-56" />
        </Toolbar>}
        columns={[
          { key: 'a', header: 'Action', primary: true, cell: (r) => <Primary leading={<span className={cn('h-2 w-2 shrink-0 rounded-full ring-4', DOT(r.action))} aria-hidden />} title={humanize(r.action).replace(/^./, (c) => c.toUpperCase())} sub={<code className="font-mono text-[11px]">{r.action}</code>} /> },
          { key: 'actor', header: 'Actor', cell: (r) => <div className="flex min-w-0 items-center gap-1.5"><Status value={r.actorType} tone={r.actorType === 'admin' ? 'gold' : r.actorType === 'system' ? 'electric' : 'neutral'} /><span className="truncate text-xs text-fg-muted">{r.actorEmail ?? ''}</span></div> },
          { key: 't', header: 'Target', hideBelow: 'lg', cell: (r) => <span className="text-xs text-fg-muted">{r.targetType ? humanize(r.targetType) : '—'} {r.targetId && <IdCode id={r.targetId} />}</span> },
          { key: 'ip', header: 'IP', hideBelow: 'xl', cell: (r) => <code className="font-mono text-xs text-fg-subtle">{r.ip ?? '—'}</code> },
          { key: 'w', header: 'When', align: 'right', cell: (r) => <When at={r.createdAt} /> },
        ]} />
      <Drawer open={!!open} onClose={() => setOpen(null)} width="lg" title={open ? humanize(open.action) : undefined} description={open?.action}>
        {open && (
          <div className="space-y-5">
            <DetailList items={[
              ['Actor', `${open.actorType}${open.actorEmail ? ` · ${open.actorEmail}` : ''}`], ['Actor ID', <IdCode key="a" id={open.actorUserId} chars={13} />],
              ['Target', open.targetType ? humanize(open.targetType) : null], ['Target ID', <IdCode key="t" id={open.targetId} chars={13} />],
              ['Organisation', <IdCode key="o" id={open.orgId} />], ['IP', open.ip],
              ['When', <When key="w" at={open.createdAt} relative={false} />], ['Event ID', <IdCode key="i" id={open.id} />],
            ]} />
            <Section title="Metadata"><JsonBlock value={open.metadata} maxHeight={420} /></Section>
          </div>
        )}
      </Drawer>
    </div>
  );
}
