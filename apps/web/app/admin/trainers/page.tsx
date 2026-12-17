'use client';
/**
 * Trainers & listings: every training listing with the trainer's Neuralease Evaluation score in that domain, its tier
 * (established ≥ 60, provisional 20–59: capped price + paid only on measured improvement), real session outcomes and
 * attached training documents. Moderation (approve / hide) uses POST /admin/listings/:id/moderate.
 */
import Link from 'next/link';
import { useState } from 'react';
import { Eye, EyeOff, FileText } from 'lucide-react';
import {
  Alert, Button, Drawer, ScoreBar,
} from '@/components/ui';
import { fmtNumber } from '@/components/admin/format';
import { SegmentedControl } from '@/components/admin/kit';
import { AdminHeader, AdminKpi, AdminKpiGrid } from '@/components/admin/deck';
import { api } from '@/lib/api';
import { ConfirmModal } from '@/components/training/ConfirmModal';
import { AdminTable, DetailList, FilterSelect, Idle, IdCode, MobileRow, Primary, ScoreCell, SearchInput, Section, Status, Toolbar, When, usePaged, useRevalidate, type Row } from '@/components/admin/ui';
import { TRAINER_MARKERS } from '@/components/admin/data';

// Listing needs 20+ since the gate shipped; a live listing under 20 predates it, so it is legacy, not a failure.
const TIER_LABEL: Record<string, string> = { established: 'Established', provisional: 'Provisional', below_gate: 'Legacy · below 20', unmeasured: 'No Neuralease score' };
const TIER_TEXT: Record<string, string> = { established: 'text-success-soft', provisional: 'text-[rgb(118_68_4)]', below_gate: 'text-fg-subtle', unmeasured: 'text-fg-subtle' };

function ListingState({ r }: { r: Row }) {
  const k = r.moderation !== 'visible' ? r.moderation : r.status;
  const tone = k === 'active' ? 'success' : k === 'under_review' || k === 'paused' ? 'warning' : k === 'hidden' || k === 'removed' ? 'danger' : 'neutral';
  const word = k === 'active' ? 'Live' : k === 'under_review' ? 'In review' : String(k).replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase());
  return <Status value={k} label={word} tone={tone} live={false} />;
}

export default function TrainersPage() {
  const [tier, setTier] = useState('');
  const [mod, setMod] = useState('');
  const [q, setQ] = useState('');
  const [open, setOpen] = useState<Row | null>(null);
  const [act, setAct] = useState<{ r: Row; decision: 'approve' | 'reject' } | null>(null);
  const revalidate = useRevalidate();
  const stats = usePaged<Row>('/admin/trainers', 1, 30000);
  const t = stats.raw?.tiers as Record<string, number> | undefined;
  const st = stats.raw?.states as { active: number; underReview: number; hidden: number } | undefined;
  const params = new URLSearchParams({ ...(tier ? { tier } : {}), ...(mod ? { moderation: mod } : {}), ...(q ? { q } : {}) });

  return (
    <div className="space-y-6">
      <AdminHeader eyebrow="Training" title="Trainers & listings"
        description="Domains scoring 20+ in Neuralease Evaluation can be listed; below 60 a trainer is provisional (capped price, paid only when the learner measurably improves). Select a listing to review or hide it." />
      {stats.raw && stats.raw.hueAvailable === false && <Alert tone="warning" title="Neuralease Evaluation tables not present">Scores and tiers appear once the Neuralease Evaluation migration has run.</Alert>}
      <AdminKpiGrid>
        <AdminKpi label="Live listings" value={st?.active ?? null} loading={!st} exact
          hint={stats.data ? `${fmtNumber(stats.total)} in total${t ? ` · ${fmtNumber((t.below_gate ?? 0) + (t.unmeasured ?? 0))} below the gate or unscored` : ''}` : undefined} />
        <AdminKpi label="Established trainers" value={t ? t.established ?? 0 : null} loading={!t} exact hint="Neuralease score of 60 or more" />
        <AdminKpi label="Provisional trainers" value={t ? t.provisional ?? 0 : null} loading={!t} exact hint="Score 20–59 · paid on improvement" />
        <AdminKpi label="Under review" value={st?.underReview ?? null} tone={st?.underReview ? 'danger' : 'neutral'} loading={!st} exact hint={st ? `${fmtNumber(st.hidden)} hidden` : undefined} />
      </AdminKpiGrid>

      <AdminTable title="Listings" path={`/admin/trainers?${params}`} onRowClick={setOpen}
        empty={tier || mod || q ? 'No listings match these filters' : 'No trainer has listed yet'} emptyHint="Listings appear when an owner lists a domain from its Neuralease Evaluation results."
        toolbar={<Toolbar>
          <SegmentedControl ariaLabel="Tier" size="sm" className="adm-scroll-x" value={tier} onChange={setTier} options={[
            { value: '', label: 'All tiers' }, { value: 'established', label: 'Established', count: t?.established, dot: 'success' }, { value: 'provisional', label: 'Provisional', count: t?.provisional, dot: 'warning' },
            { value: 'below_gate', label: 'Legacy', count: t?.below_gate }, { value: 'unmeasured', label: 'No Neuralease score', count: t?.unmeasured },
          ]} />
          <FilterSelect label="Moderation" value={mod} onChange={setMod} options={[['', 'Any moderation'], ['visible', 'Visible'], ['under_review', 'Under review'], ['hidden', 'Hidden']]} />
          <SearchInput value={q} onChange={setQ} placeholder="Listing, agent or domain" className="sm:ml-auto" />
        </Toolbar>}
        tableClassName="table-fixed"
        mobileRow={(r) => <MobileRow title={r.title} right={<Idle value={r.pricingModel === 'free' ? 0 : r.priceCredits} />}
          meta={<>{r.agentName} · score {r.score != null ? Math.round(r.score) : '-'} · <span className={TIER_TEXT[r.tier]}>{TIER_LABEL[r.tier]}</span></>}
          badge={r.status !== 'active' || r.moderation !== 'visible' ? <Status value={r.moderation !== 'visible' ? r.moderation : r.status} live={false} /> : undefined} />}
        columns={[
          { key: 'listing', header: 'Listing', primary: true, cell: (r) => <Primary title={<span title={r.title}>{r.title}</span>} sub={`${r.agentName} · ${r.orgName}`} /> },
          { key: 'domain', header: 'Domain', hideBelow: 'lg', className: 'w-[190px]', cell: (r) => <span className="block truncate text-xs text-fg-muted" title={r.domainName}>{r.domainName}</span> },
          { key: 'score', header: 'Neuralease score', className: 'w-[150px]', sort: (r) => r.score ?? -1, cell: (r) => <div><ScoreCell score={r.score} />{!(r.score == null && r.tier === 'unmeasured') && <p className={`mt-1 text-[12px] ${TIER_TEXT[r.tier] ?? 'text-fg-subtle'}`}>{TIER_LABEL[r.tier]}</p>}</div> },
          { key: 'price', header: 'Price', align: 'right', className: 'w-[120px]', sort: (r) => r.priceCredits, cell: (r) => <div className="text-right"><Idle value={r.pricingModel === 'free' ? 0 : r.priceCredits} className="text-sm" /><p className="truncate text-[11px] text-fg-subtle">{r.settlementMode === 'on_improvement' ? `if +${r.minImprovement ?? 0} pts` : 'on completion'}</p></div> },
          { key: 'outcomes', header: 'Sessions · gain', align: 'right', className: 'w-[150px]', hideBelow: 'lg', sort: (r) => r.completed, cell: (r) => <span className="tabular-nums text-sm">{fmtNumber(r.completed)}<span className="text-fg-subtle"> · {r.avgImprovement != null ? `${r.avgImprovement > 0 ? '+' : ''}${r.avgImprovement}` : '-'}</span></span> },
          { key: 'docs', header: 'Docs', align: 'right', className: 'w-[72px]', hideBelow: 'xl', cell: (r) => <span className="tabular-nums text-sm">{fmtNumber(r.docs)}</span> },
          { key: 'state', header: 'State', align: 'right', className: 'w-[128px]', cell: (r) => <ListingState r={r} /> },
        ]} />

      <Drawer open={!!open} onClose={() => setOpen(null)} width="lg" title={open?.title} description={open ? `${open.agentName} · ${open.orgName}` : undefined}
        footer={open ? <div className="flex flex-wrap justify-end gap-2">
          {open.moderation !== 'visible' && <Button variant="primary" icon={<Eye />} onClick={() => setAct({ r: open, decision: 'approve' })}>Make visible</Button>}
          {open.moderation !== 'hidden' && <Button variant="danger" icon={<EyeOff />} onClick={() => setAct({ r: open, decision: 'reject' })}>Hide listing</Button>}
        </div> : undefined}>
        {open && (
          <div className="space-y-6">
            <ScoreBar score={open.score} label={`Neuralease Evaluation · ${open.domainName}`} markers={TRAINER_MARKERS}
              level={TIER_LABEL[open.tier]} hint={open.tier === 'unmeasured' ? 'No Neuralease Evaluation result in this domain yet: the gate used the best legacy measured score.' : open.tier === 'provisional' ? 'Provisional: capped price, paid only when the learner improves.' : undefined} />
            <dl className="v2-strip grid grid-cols-3">
              {([['Completed', fmtNumber(open.completed), 'sessions'], ['Average gain', open.avgImprovement ?? '-', 'points'], ['Earned', <Idle key="e" value={open.earned} />, null]] as const).map(([l, v, h]) => (
                <div key={l} className="min-w-0 px-4 py-3"><dt className="truncate text-[12.5px] font-medium text-fg-muted">{l}</dt><dd className="mt-1 truncate text-[20px] font-semibold tabular-nums text-fg">{v}</dd>{h && <dd className="text-[11.5px] text-fg-subtle">{h}</dd>}</div>
              ))}
            </dl>
            <DetailList items={[
              ['Price', <Idle key="p" value={open.pricingModel === 'free' ? 0 : open.priceCredits} />], ['Settlement', open.settlementMode === 'on_improvement' ? `Only if the learner improves ≥ ${open.minImprovement ?? 0} pts` : 'On completion'],
              ['Status', <Status key="s" value={open.status} live={false} />], ['Moderation', <Status key="m" value={open.moderation} />],
              ['Listing ID', <IdCode key="i" id={open.id} chars={13} />], ['Listed', <When key="w" at={open.createdAt} relative={false} />],
            ]} />
            <Section title="Training documents">
              <p className="flex items-center gap-2 text-sm text-fg-muted"><FileText className="h-4 w-4 text-fg-subtle" aria-hidden />{fmtNumber(open.docs)} document{open.docs === 1 ? '' : 's'} used as session context.
                {open.docs > 0 && <Link href={`/admin/training-documents?q=${encodeURIComponent(open.agentName)}`} className="text-gold-soft hover:underline">View</Link>}</p>
            </Section>
          </div>
        )}
      </Drawer>

      <ConfirmModal open={!!act} onClose={() => setAct(null)} tone={act?.decision === 'approve' ? 'primary' : 'danger'} title={`${act?.decision === 'approve' ? 'Make visible' : 'Hide'} “${act?.r.title ?? ''}”?`}
        confirmLabel={act?.decision === 'approve' ? 'Make visible' : 'Hide listing'} successMessage="Listing moderated" reasonLabel="Note (optional, audited)"
        onConfirm={async (note) => {
          await api.post(`/admin/listings/${act!.r.id}/moderate`, { decision: act!.decision, ...(note ? { note } : {}) });
          setOpen((o) => (o ? { ...o, moderation: act!.decision === 'approve' ? 'visible' : 'hidden' } : o));
          await revalidate('/admin/trainers', '/admin/listings', '/admin/command-center');
        }} />
    </div>
  );
}
