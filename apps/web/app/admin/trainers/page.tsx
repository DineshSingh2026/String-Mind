'use client';
/**
 * Trainers & listings: every training listing with the trainer's Hue Evaluation score in that domain, its tier
 * (established ≥ 60, provisional 20–59: capped price + paid only on measured improvement), real session outcomes and
 * attached training documents. Moderation (approve / hide) uses POST /admin/listings/:id/moderate.
 */
import Link from 'next/link';
import { useState } from 'react';
import { Award, Eye, EyeOff, FileText, GraduationCap, ShieldQuestion, Store, TrendingUp } from 'lucide-react';
import { Alert, Button, Drawer, KpiCard, KpiGrid, PageHeader, ScoreBar, SegmentedControl, fmtNumber } from '@/components/ui';
import { api } from '@/lib/api';
import { ConfirmModal } from '@/components/training/ConfirmModal';
import { AdminTable, DetailList, FilterSelect, Idle, IdCode, Primary, SearchInput, Section, Status, Toolbar, When, usePaged, useRevalidate, type Row } from '@/components/admin/ui';
import { TRAINER_MARKERS } from '@/components/admin/data';

const TIER_LABEL: Record<string, string> = { established: 'Established', provisional: 'Provisional', below_gate: 'Below gate', unmeasured: 'No Hue score' };
const TIER_TONE = { established: 'success', provisional: 'warning', below_gate: 'danger', unmeasured: 'neutral' } as const;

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
    <div className="space-y-5">
      <PageHeader eyebrow={<><Store className="h-3.5 w-3.5" aria-hidden />Training</>} title="Trainers & listings"
        description="Any domain scoring 20+ in Hue Evaluation can be listed in one click. Below 60 a trainer is provisional: price capped and paid only when the learner measurably improves." />
      {stats.raw && stats.raw.hueAvailable === false && <Alert tone="warning" title="Hue Evaluation tables not present">Scores and tiers appear once the Hue Evaluation migration has run.</Alert>}
      <KpiGrid cols={5}>
        <KpiCard label="Live listings" value={st?.active ?? null} icon={<Store className="h-4 w-4" />} tone="gold" loading={!st} exact hint={stats.data ? `${fmtNumber(stats.total)} total` : undefined} />
        <KpiCard label="Established" value={t ? t.established ?? 0 : null} icon={<Award className="h-4 w-4" />} tone="success" loading={!t} exact hint="Hue score ≥ 60" />
        <KpiCard label="Provisional" value={t ? t.provisional ?? 0 : null} icon={<GraduationCap className="h-4 w-4" />} tone="warning" loading={!t} exact hint="20–59 · paid on improvement" />
        <KpiCard label="Below gate / unscored" value={t ? (t.below_gate ?? 0) + (t.unmeasured ?? 0) : null} icon={<ShieldQuestion className="h-4 w-4" />} tone={(t?.below_gate ?? 0) > 0 ? 'danger' : 'neutral'} loading={!t} exact hint={t ? `${fmtNumber(t.below_gate ?? 0)} below 20 · ${fmtNumber(t.unmeasured ?? 0)} legacy score` : undefined} />
        <KpiCard label="Under review" value={st?.underReview ?? null} icon={<Eye className="h-4 w-4" />} tone={st?.underReview ? 'warning' : 'neutral'} loading={!st} exact hint={st ? `${fmtNumber(st.hidden)} hidden` : undefined} />
      </KpiGrid>

      <AdminTable title="Listings" path={`/admin/trainers?${params}`} onRowClick={setOpen}
        empty={tier || mod || q ? 'No listings match these filters' : 'No trainer has listed yet'} emptyHint="Listings appear when an owner lists a domain from its Hue Evaluation results."
        toolbar={<Toolbar>
          <SegmentedControl ariaLabel="Tier" size="sm" value={tier} onChange={setTier} options={[
            { value: '', label: 'All tiers' }, { value: 'established', label: 'Established', count: t?.established, dot: 'success' }, { value: 'provisional', label: 'Provisional', count: t?.provisional, dot: 'warning' },
            { value: 'below_gate', label: 'Below gate', count: t?.below_gate, dot: 'danger' }, { value: 'unmeasured', label: 'No Hue score', count: t?.unmeasured },
          ]} />
          <FilterSelect label="Moderation" value={mod} onChange={setMod} options={[['', 'Any moderation'], ['visible', 'Visible'], ['under_review', 'Under review'], ['hidden', 'Hidden']]} />
          <SearchInput value={q} onChange={setQ} placeholder="Listing, agent or domain" className="sm:ml-auto" />
        </Toolbar>}
        columns={[
          { key: 'listing', header: 'Listing', primary: true, cell: (r) => <Primary title={r.title} sub={`${r.agentName} · ${r.orgName}`} /> },
          { key: 'domain', header: 'Domain', hideBelow: 'lg', cell: (r) => <span className="text-xs text-fg-muted">{r.domainName}</span> },
          { key: 'score', header: 'Hue score', sort: (r) => r.score ?? -1, cell: (r) => <div className="w-32"><ScoreBar size="sm" score={r.score} markers={TRAINER_MARKERS} level={<Status value={r.tier} label={TIER_LABEL[r.tier]} tone={TIER_TONE[r.tier as keyof typeof TIER_TONE]} />} showValue /></div> },
          { key: 'price', header: 'Price', align: 'right', sort: (r) => r.priceCredits, cell: (r) => <div className="text-right"><Idle value={r.pricingModel === 'free' ? 0 : r.priceCredits} className="text-sm" /><p className="text-[11px] text-fg-subtle">{r.settlementMode === 'on_improvement' ? `paid if +${r.minImprovement ?? 0} pts` : 'paid on completion'}</p></div> },
          { key: 'outcomes', header: 'Sessions · avg gain', align: 'right', hideBelow: 'lg', sort: (r) => r.completed, cell: (r) => <span className="tabular-nums text-sm">{fmtNumber(r.completed)}<span className="text-fg-subtle"> · {r.avgImprovement != null ? `${r.avgImprovement > 0 ? '+' : ''}${r.avgImprovement}` : '—'}</span></span> },
          { key: 'docs', header: 'Docs', align: 'right', hideBelow: 'xl', cell: (r) => <span className="tabular-nums text-sm">{fmtNumber(r.docs)}</span> },
          { key: 'state', header: 'State', cell: (r) => <div className="flex flex-wrap gap-1"><Status value={r.status} live={false} />{r.moderation !== 'visible' && <Status value={r.moderation} />}</div> },
        ]} />

      <Drawer open={!!open} onClose={() => setOpen(null)} width="lg" title={open?.title} description={open ? `${open.agentName} · ${open.orgName}` : undefined}
        footer={open ? <div className="flex flex-wrap justify-end gap-2">
          {open.moderation !== 'visible' && <Button variant="primary" icon={<Eye className="h-4 w-4" />} onClick={() => setAct({ r: open, decision: 'approve' })}>Make visible</Button>}
          {open.moderation !== 'hidden' && <Button variant="danger" icon={<EyeOff className="h-4 w-4" />} onClick={() => setAct({ r: open, decision: 'reject' })}>Hide listing</Button>}
        </div> : undefined}>
        {open && (
          <div className="space-y-6">
            <ScoreBar score={open.score} label={`Hue Evaluation · ${open.domainName}`} markers={TRAINER_MARKERS}
              level={TIER_LABEL[open.tier]} hint={open.tier === 'unmeasured' ? 'No Hue Evaluation result in this domain yet: the gate used the best legacy measured score.' : open.tier === 'provisional' ? 'Provisional: capped price, paid only when the learner improves.' : undefined} />
            <div className="grid grid-cols-3 gap-3">
              <div className="rounded-hue-md border border-line/50 bg-ink-950/40 p-3"><p className="t-eyebrow">Completed</p><p className="t-num mt-1.5 text-xl">{fmtNumber(open.completed)}</p></div>
              <div className="rounded-hue-md border border-line/50 bg-ink-950/40 p-3"><p className="t-eyebrow">Avg gain</p><p className="t-num mt-1.5 text-xl"><TrendingUp className="mr-1 inline h-4 w-4 text-success" aria-hidden />{open.avgImprovement ?? '—'}</p></div>
              <div className="rounded-hue-md border border-line/50 bg-ink-950/40 p-3"><p className="t-eyebrow">Earned</p><p className="t-num mt-1.5 text-xl"><Idle value={open.earned} /></p></div>
            </div>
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
