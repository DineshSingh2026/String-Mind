'use client';
/** Audit log: append-only record of security-relevant and administrative actions (GET /admin/audit). */
import { useState } from 'react';
import {
  Drawer, cn,
} from '@/components/ui';
import { SegmentedControl } from '@/components/admin/kit';
import { AdminHeader } from '@/components/admin/deck';
import { AdminTable, DetailList, IdCode, JsonBlock, MobileRow, Primary, SearchInput, Section, Status, Toolbar, When, humanize, type Row } from '@/components/admin/ui';

const PREFIXES = [{ value: '', label: 'All' }, { value: 'admin.', label: 'Admin' }, { value: 'auth.', label: 'Sign-in' }, { value: 'hue_evaluation', label: 'Evaluation' }, { value: 'training', label: 'Training' }, { value: 'wallet', label: 'Wallet' }];

/** Colour-code an action family so the log scans at a glance. */
const DOT = (a: string) => a.includes('fail') || a.includes('suspend') || a.includes('remove') ? 'bg-danger ring-danger/15'
  : a.startsWith('admin.') ? 'bg-gold ring-gold/20' : 'bg-navy/60 ring-navy/10';

const LEGEND = [['bg-gold ring-gold/20', 'Admin action'], ['bg-danger ring-danger/15', 'Failure, suspension or removal'], ['bg-navy/60 ring-navy/10', 'Other']] as const;

export default function AuditPage() {
  const [prefix, setPrefix] = useState('');
  const [action, setAction] = useState('');
  const [actor, setActor] = useState('');
  const [open, setOpen] = useState<Row | null>(null);
  const act = action || prefix;
  return (
    <div className="space-y-6">
      <AdminHeader eyebrow="System" title="Audit log" description="Append-only: nothing here can be edited or deleted. Every admin change, sign-in, evaluation switch and money movement leaves a row. Select a row for the full record." />
      <AdminTable title="Events" subtitle={<span className="flex flex-wrap items-center gap-x-4 gap-y-1"><span>Newest first · refreshes every 30 s</span>{LEGEND.map(([c, l]) => <span key={l} className="inline-flex items-center gap-1.5"><span className={cn('h-2 w-2 rounded-full ring-4', c)} aria-hidden />{l}</span>)}</span>} path={`/admin/audit?${new URLSearchParams({ ...(act ? { action: act } : {}), ...(actor ? { actor } : {}) })}`} onRowClick={setOpen} pageSize={30} refreshInterval={30000} dense
        empty="No audit events match"
        mobileRow={(r) => <MobileRow leading={<span className={cn('h-2 w-2 shrink-0 rounded-full ring-4', DOT(r.action))} aria-hidden />} title={humanize(r.action).replace(/^./, (c) => c.toUpperCase())} right={<When at={r.createdAt} />} meta={`${humanize(r.actorType)}${r.actorEmail ? ` · ${r.actorEmail}` : ''}${r.targetType ? ` · ${humanize(r.targetType)}` : ''}`} />}
        toolbar={<Toolbar>
          <SegmentedControl ariaLabel="Action group" size="sm" className="adm-scroll-x" value={prefix} onChange={(v) => { setPrefix(v); setAction(''); }} options={PREFIXES} />
          <SearchInput value={action} onChange={(v) => setAction(v.replace(/\*+$/, ''))} placeholder="Action, e.g. admin.*" className="sm:ml-auto sm:w-60" />
          <SearchInput value={actor} onChange={setActor} placeholder="Who did it: email or ID" className="sm:w-60" />
        </Toolbar>}
        columns={[
          { key: 'a', header: 'Action', primary: true, cell: (r) => <Primary leading={<span className={cn('h-2 w-2 shrink-0 rounded-full ring-4', DOT(r.action))} aria-hidden />} title={humanize(r.action).replace(/^./, (c) => c.toUpperCase())} sub={<code className="font-mono text-[11px]">{r.action}</code>} /> },
          { key: 'actor', header: 'Actor', cell: (r) => <div className="flex min-w-0 items-center gap-1.5"><Status value={r.actorType} tone={r.actorType === 'admin' ? 'gold' : r.actorType === 'system' ? 'electric' : 'neutral'} /><span className="truncate text-xs text-fg-muted">{r.actorEmail ?? ''}</span></div> },
          { key: 't', header: 'Target', hideBelow: 'lg', cell: (r) => <span className="text-xs text-fg-muted">{r.targetType ? humanize(r.targetType) : '—'} {r.targetId && <IdCode id={r.targetId} />}</span> },
          { key: 'ip', header: 'IP', hideBelow: 'xl', cell: (r) => <code className="font-mono text-xs text-fg-subtle">{r.ip ?? '—'}</code> },
          { key: 'w', header: 'When', align: 'right', cell: (r) => <div className="text-right"><When at={r.createdAt} /><p className="text-[11px] tabular-nums text-fg-subtle"><When at={r.createdAt} relative={false} /></p></div> },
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
