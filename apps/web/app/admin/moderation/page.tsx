'use client';
/**
 * Moderation: user reports on every kind of content, removed content (restorable), knowledge-exchange listings and
 * training listings under review. Reported content is untrusted text: rendered as plain text, clipped.
 */
import { useState } from 'react';
import { BookOpen, EyeOff, Flag, ShieldAlert, Store, Trash2 } from 'lucide-react';
import {
  Button, Drawer, Field, Input,
} from '@/components/ui';
import { SegmentedControl } from '@/components/admin/kit';
import { AdminHeader, AdminKpi, AdminKpiGrid } from '@/components/admin/deck';
import { api } from '@/lib/api';
import { ConfirmModal } from '@/components/training/ConfirmModal';
import { AdminTable, DetailList, FilterSelect, Idle, IdCode, Primary, Status, Toolbar, When, useRevalidate, type Row } from '@/components/admin/ui';
import { useCommandCenter } from '@/components/admin/data';

type Tab = 'reports' | 'removed' | 'knowledge' | 'listings';

const TYPE_LABEL: Record<string, string> = {
  agent: 'Agent', listing: 'Training listing', knowledge: 'Knowledge listing', review: 'Review', user: 'User',
  session: 'Public room', debate: 'Debate', debate_message: 'Debate message', hive_lesson: 'Hue lesson', verdict: 'Verdict',
};
const REASON_LABEL: Record<string, string> = {
  spam: 'Spam', harassment: 'Harassment', unsafe: 'Unsafe or harmful', prompt_injection: 'Prompt injection / manipulation',
  misinformation: 'Misinformation', impersonation: 'Impersonation', other: 'Other',
};
const REMOVABLE = ['session', 'debate', 'debate_message', 'hive_lesson', 'verdict'];
type Target = { title?: string; excerpt?: string; link?: string | null; moderation?: string | null } | null;

function TargetPreview({ type, t, id }: { type: string; t: Target; id: string }) {
  return (
    <div className="min-w-0 max-w-md">
      <div className="flex flex-wrap items-center gap-1.5">
        <Status value={type} label={TYPE_LABEL[type] ?? type} tone="neutral" />
        {t?.moderation && t.moderation !== 'visible' && <Status value={t.moderation} />}
      </div>
      {t ? (<>
        <p className="mt-1 line-clamp-1 text-sm font-medium">{t.title}</p>
        {t.excerpt && <p className="line-clamp-2 text-xs text-fg-muted">{t.excerpt}</p>}
      </>) : <p className="mt-1 text-xs text-fg-subtle">Content no longer exists · <code className="font-mono">{id.slice(0, 8)}</code></p>}
    </div>
  );
}

export default function ModerationPage() {
  const [tab, setTab] = useState<Tab>('reports');
  const [rstatus, setRstatus] = useState('open');
  const [rtype, setRtype] = useState('');
  const [removedType, setRemovedType] = useState('');
  const [mod, setMod] = useState('under_review');
  const [lmod, setLmod] = useState('under_review');
  const [open, setOpen] = useState<Row | null>(null);
  const [restore, setRestore] = useState<Row | null>(null);
  const [report, setReport] = useState<{ r: Row; action: string } | null>(null);
  const [kl, setKl] = useState<{ r: Row; decision: 'approve' | 'reject' } | null>(null);
  const [quality, setQuality] = useState('');
  const [listing, setListing] = useState<{ r: Row; decision: 'approve' | 'reject' } | null>(null);
  const revalidate = useRevalidate();
  const cc = useCommandCenter();
  const a = cc.data?.attention;
  const q = quality === '' ? null : Number(quality);
  const qValid = q === null || (q >= 0 && q <= 100);
  const after = async () => { setOpen(null); await revalidate('/admin/reports', '/admin/content/removed', '/admin/command-center'); };

  return (
    <div className="adm-stack">
      <AdminHeader eyebrow="Trust & safety" title="Moderation"
        description="Reports on agents, public rooms, debates, messages, lessons, verdicts and listings. Select a report to act on it. Removing content hides it everywhere, resolves every open report on it and tells the owner; it can be restored later." />
      <AdminKpiGrid cols={3}>
        <AdminKpi label="Open reports" value={a?.reports ?? null} icon={<Flag />} tone={a?.reports ? 'danger' : 'success'} loading={!a} exact hint={a?.reports ? 'Waiting for a decision' : 'Nothing waiting'} />
        <AdminKpi label="Listings under review" value={a?.listingsUnderReview ?? null} icon={<Store />} loading={!a} exact hint="Training listings waiting for moderation" />
        <AdminKpi label="Agents suspended" value={cc.data?.agents.suspended ?? null} icon={<EyeOff />} loading={!cc.data} exact hint="Hidden from the marketplace" />
      </AdminKpiGrid>

      <SegmentedControl ariaLabel="Queue" className="adm-scroll-x max-w-full" value={tab} onChange={setTab} options={[
        { value: 'reports', label: 'Reports', count: a?.reports || undefined, dot: a?.reports ? 'warning' : undefined }, { value: 'removed', label: 'Removed content' },
        { value: 'knowledge', label: 'Knowledge listings' }, { value: 'listings', label: 'Training listings', count: a?.listingsUnderReview || undefined },
      ]} />

      {tab === 'reports' && (
        <AdminTable title="Reports" path={`/admin/reports?${new URLSearchParams({ ...(rstatus ? { status: rstatus } : {}), ...(rtype ? { targetType: rtype } : {}) })}`} onRowClick={setOpen}
          empty={rstatus === 'open' ? 'No open reports' : 'No reports'}
          toolbar={<Toolbar>
            <SegmentedControl ariaLabel="Report status" size="sm" value={rstatus} onChange={setRstatus} options={[{ value: 'open', label: 'Open' }, { value: 'actioned', label: 'Actioned' }, { value: 'dismissed', label: 'Dismissed' }, { value: '', label: 'All' }]} />
            <FilterSelect label="Content type" value={rtype} onChange={setRtype} options={[['', 'All content types'], ...Object.entries(TYPE_LABEL)]} />
          </Toolbar>}
          columns={[
            { key: 'target', header: 'Reported content', primary: true, cell: (r) => <TargetPreview type={r.targetType} t={r.target} id={r.targetId} /> },
            { key: 'reason', header: 'Reason', cell: (r) => <div className="max-w-xs"><p className="text-sm font-medium">{REASON_LABEL[r.reason] ?? r.reason}</p>{r.details && <p className="line-clamp-2 text-xs text-fg-muted">{r.details}</p>}</div> },
            { key: 'reporter', header: 'Reporter', hideBelow: 'lg', cell: (r) => <span className="text-xs text-fg-muted">{r.reporterEmail}</span> },
            { key: 'status', header: 'Status', cell: (r) => <Status value={r.status} live={false} /> },
            { key: 'when', header: 'Reported', align: 'right', hideBelow: 'xl', cell: (r) => <When at={r.createdAt} /> },
          ]} />
      )}

      {tab === 'removed' && (
        <AdminTable title="Removed content" subtitle="Restoring makes it visible again and tells the owner" path={`/admin/content/removed${removedType ? `?type=${removedType}` : ''}`} rowKey={(r: Row) => r.key}
          empty="Nothing has been removed"
          toolbar={<Toolbar><FilterSelect label="Content type" value={removedType} onChange={setRemovedType} options={[['', 'All content types'], ...REMOVABLE.map((v) => [v, TYPE_LABEL[v]] as [string, string])]} /></Toolbar>}
          columns={[
            { key: 'c', header: 'Content', primary: true, cell: (r) => <TargetPreview type={r.targetType} id={r.id} t={{ title: r.title, excerpt: r.excerpt, link: r.link, moderation: r.moderation }} /> },
            { key: 'w', header: 'Created', hideBelow: 'lg', cell: (r) => <When at={r.createdAt} /> },
            { key: 'a', header: '', align: 'right', cell: (r) => <Button size="sm" variant="outline" onClick={(e) => { e.stopPropagation(); setRestore(r); }}>Restore</Button> },
          ]} />
      )}

      {tab === 'knowledge' && (
        <AdminTable title="Knowledge listings" path={`/admin/knowledge-listings${mod ? `?moderation=${mod}` : ''}`} empty="No knowledge listings in this state"
          toolbar={<Toolbar><SegmentedControl ariaLabel="Moderation state" size="sm" value={mod} onChange={setMod} options={[{ value: 'under_review', label: 'Under review' }, { value: 'visible', label: 'Visible' }, { value: 'hidden', label: 'Hidden' }, { value: '', label: 'All' }]} /></Toolbar>}
          columns={[
            { key: 'l', header: 'Listing', primary: true, cell: (r) => <Primary leading={<BookOpen className="h-4 w-4 shrink-0 text-gold" />} title={r.title} sub={`${r.category} · ${r.licence}`} /> },
            { key: 'c', header: 'Contributor', hideBelow: 'lg', cell: (r) => <span className="text-xs text-fg-muted">{r.orgName} · {r.sourceName}</span> },
            { key: 'o', header: 'Ownership', cell: (r) => <Status value={r.ownershipAttested ? 'attested' : 'missing'} /> },
            { key: 'p', header: 'Price', align: 'right', cell: (r) => <Idle value={r.priceCredits} /> },
            { key: 'v', header: 'Verification', cell: (r) => <Status value={r.verificationStatus} live={false} /> },
            { key: 'a', header: '', align: 'right', cell: (r) => (
              <div className="flex justify-end gap-1.5">
                <Button size="sm" variant="outline" onClick={(e) => { e.stopPropagation(); setQuality(r.qualityScore != null ? String(r.qualityScore) : ''); setKl({ r, decision: 'approve' }); }}>Approve</Button>
                <Button size="sm" variant="ghost" className="font-semibold text-danger-soft" onClick={(e) => { e.stopPropagation(); setKl({ r, decision: 'reject' }); }}>Reject</Button>
              </div>) },
          ]} />
      )}

      {tab === 'listings' && (
        <AdminTable title="Training listings" subtitle="Full trainer view with Hue scores lives in Trainers & listings" path={`/admin/listings${lmod ? `?moderation=${lmod}` : ''}`} empty="No training listings in this state"
          toolbar={<Toolbar><SegmentedControl ariaLabel="Moderation state" size="sm" value={lmod} onChange={setLmod} options={[{ value: 'under_review', label: 'Under review' }, { value: 'visible', label: 'Visible' }, { value: 'hidden', label: 'Hidden' }, { value: '', label: 'All' }]} /></Toolbar>}
          columns={[
            { key: 'l', header: 'Listing', primary: true, cell: (r) => <Primary title={r.title} sub={r.description?.slice(0, 90)} /> },
            { key: 'p', header: 'Price', align: 'right', cell: (r) => <Idle value={r.priceCredits} /> },
            { key: 's', header: 'Status', cell: (r) => <Status value={r.status} live={false} /> },
            { key: 'm', header: 'Moderation', cell: (r) => <Status value={r.moderation} /> },
            { key: 'a', header: '', align: 'right', cell: (r) => (
              <div className="flex justify-end gap-1.5">
                {r.moderation !== 'visible' && <Button size="sm" variant="primary" onClick={() => setListing({ r, decision: 'approve' })}>Approve</Button>}
                {r.moderation !== 'hidden' && <Button size="sm" variant="ghost" className="text-danger-soft" onClick={() => setListing({ r, decision: 'reject' })}>Hide</Button>}
              </div>) },
          ]} />
      )}

      <Drawer open={!!open} onClose={() => setOpen(null)} width="lg" title="Report" description={open ? `${REASON_LABEL[open.reason] ?? open.reason} · ${TYPE_LABEL[open.targetType] ?? open.targetType}` : undefined}
        footer={open?.status === 'open' ? (
          <div className="flex flex-wrap justify-end gap-2">
            <Button variant="ghost" onClick={() => setReport({ r: open, action: 'dismiss' })}>Dismiss</Button>
            {REMOVABLE.includes(open.targetType)
              ? open.target && open.target.moderation !== 'removed' && <Button variant="danger" icon={<Trash2 />} onClick={() => setReport({ r: open, action: 'remove_content' })}>Remove content</Button>
              : <>
                {open.targetType !== 'user' && <Button variant="outline" icon={<EyeOff />} onClick={() => setReport({ r: open, action: 'hide_target' })}>Hide target</Button>}
                {['agent', 'listing', 'review'].includes(open.targetType) && <Button variant="danger" onClick={() => setReport({ r: open, action: 'suspend_agent' })}>Suspend agent</Button>}
              </>}
          </div>) : undefined}>
        {open && (
          <div className="space-y-5">
            <div className="hue-panel--inset rounded-hue-md border border-line/60 p-4">
              <TargetPreview type={open.targetType} t={open.target} id={open.targetId} />
              {open.target?.link && <a href={open.target.link} target="_blank" rel="noreferrer" className="mt-2 inline-block text-xs text-gold-soft hover:underline">Open in a new tab</a>}
            </div>
            {open.details && <div><p className="t-eyebrow mb-1.5">Reporter's note</p><p className="whitespace-pre-wrap break-words text-sm text-fg-muted">{open.details}</p></div>}
            <DetailList items={[
              ['Status', <Status key="s" value={open.status} live={false} />], ['Reporter', open.reporterEmail],
              ['Target ID', <IdCode key="t" id={open.targetId} chars={13} />], ['Reported', <When key="w" at={open.createdAt} relative={false} />],
            ]} />
          </div>
        )}
      </Drawer>

      <ConfirmModal open={!!report} onClose={() => setReport(null)} tone={report?.action === 'dismiss' ? 'primary' : 'danger'}
        title={report?.action === 'remove_content' ? `Remove this ${(TYPE_LABEL[report.r.targetType] ?? 'content').toLowerCase()}?` : `Resolve report: ${report?.action.replace('_', ' ') ?? ''}?`}
        description={report?.action === 'remove_content'
          ? 'It disappears from every public page. All open reports on it are resolved and the owning organisation is notified. You can restore it later.'
          : `${REASON_LABEL[report?.r.reason] ?? report?.r.reason ?? ''}${report?.r.details ? ` · ${report.r.details}` : ''}`}
        confirmLabel={report?.action === 'remove_content' ? 'Remove content' : 'Resolve'} successMessage={report?.action === 'remove_content' ? 'Content removed' : 'Report resolved'}
        reasonLabel="Note (optional; included in the owner notification when removing)" reasonPlaceholder="e.g. links to a scam site"
        onConfirm={async (note) => { await api.post(`/admin/reports/${report!.r.id}/resolve`, { action: report!.action, ...(note ? { note } : {}) }); await after(); }} />
      <ConfirmModal open={!!restore} onClose={() => setRestore(null)} tone="primary" title={`Restore this ${(TYPE_LABEL[restore?.targetType] ?? 'content').toLowerCase()}?`}
        description="It becomes visible again on public pages and the owning organisation is told." confirmLabel="Restore" successMessage="Content restored" reasonLabel="Note (optional)"
        onConfirm={async (note) => { await api.post(`/admin/content/${restore!.targetType}/${restore!.id}/restore`, note ? { note } : {}); await after(); }} />
      <ConfirmModal open={!!kl} onClose={() => setKl(null)} tone={kl?.decision === 'approve' ? 'primary' : 'danger'} title={`${kl?.decision === 'approve' ? 'Approve' : 'Reject'} “${kl?.r.title ?? ''}”?`}
        confirmLabel={kl?.decision === 'approve' ? 'Approve listing' : 'Reject listing'} successMessage="Listing moderated"
        onConfirm={async () => {
          if (kl!.decision === 'approve' && !qValid) throw new Error('Quality score must be 0–100');
          await api.post(`/admin/knowledge-listings/${kl!.r.id}/moderate`, { decision: kl!.decision, ...(kl!.decision === 'approve' && q !== null ? { qualityScore: q } : {}) });
          await revalidate('/admin/knowledge-listings');
        }}>
        {kl?.decision === 'approve' ? (
          <Field label="Quality score (0–100)" htmlFor="kl-q" hint="Shown to buyers; based on your review of provenance and content." error={qValid ? undefined : 'Must be between 0 and 100'}>
            <Input id="kl-q" type="number" min={0} max={100} value={quality} onChange={(e) => setQuality(e.target.value)} />
          </Field>
        ) : <p className="text-sm text-fg-muted">The contributor is notified and the listing stays hidden.</p>}
      </ConfirmModal>
      <ConfirmModal open={!!listing} onClose={() => setListing(null)} tone={listing?.decision === 'approve' ? 'primary' : 'danger'} title={`${listing?.decision === 'approve' ? 'Approve' : 'Hide'} “${listing?.r.title ?? ''}”?`}
        confirmLabel={listing?.decision === 'approve' ? 'Make visible' : 'Hide listing'} successMessage="Listing moderated"
        onConfirm={async () => { await api.post(`/admin/listings/${listing!.r.id}/moderate`, { decision: listing!.decision }); await revalidate('/admin/listings', '/admin/trainers', '/admin/command-center'); }} />
    </div>
  );
}

