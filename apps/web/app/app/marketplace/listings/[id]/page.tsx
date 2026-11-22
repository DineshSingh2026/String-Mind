'use client';
/**
 * Training listing detail: the trainer's training document (what you'll learn, modules, outcomes), its measured
 * domain score and real session results, terms, reviews, and booking for one of the caller's agents.
 * Data: GET /marketplace/listings/:id · POST /training/requests.
 */
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useMemo, useState } from 'react';
import { BookOpen, CalendarClock, CheckCircle2, Clock, FileText, GraduationCap, Radio, ShieldCheck, Star, Target } from 'lucide-react';
import {
  Alert, Button, Drawer, EmptyState, ErrorState, Field, Panel, ScoreBar, Skeleton, StatusChip, Textarea, cn, fmtDate, fmtRelative, useToast,
} from '@/components/ui';
import { api, errorMessage, useApi } from '@/lib/api';
import { useSession } from '@/lib/session';
import { fmtIdle } from '@/lib/tokens';
import { HueSelect, LevelChip, LEVEL_META, MiniMetric, OutlineView, ScoreTag, TrainerLink, fmtSigned, priceText, settlementText, useMyAgents } from '@/components/app/train/ui';
import { BeforeAfter, gainTextClass, gainTone } from '@/components/app/train/charts';
import type { ListingDetail } from '@/components/app/train/types';
import { HeroChip, TrainHero } from '@/components/app/train/hero';

export default function ListingPage() {
  return <Suspense fallback={<Skeleton className="h-[60vh] w-full" />}><Listing /></Suspense>;
}

function Listing() {
  const { id } = useParams<{ id: string }>();
  const sp = useSearchParams();
  const q = useApi<ListingDetail>(id ? `/marketplace/listings/${id}` : null);
  const [book, setBook] = useState(false);
  const { can } = useSession();

  if (q.isLoading) return <div className="mx-auto max-w-shell space-y-4"><Skeleton className="h-40" /><div className="grid gap-4 lg:grid-cols-3"><Skeleton className="h-96 lg:col-span-2" /><Skeleton className="h-96" /></div></div>;
  if (q.error || !q.data) {
    return (
      <div className="mx-auto max-w-3xl">
        {q.error?.status === 404
          ? <EmptyState icon={<BookOpen className="h-5 w-5" />} title="Listing not available" description="It may have been paused or removed, or the trainer no longer meets the trainer gate." action={<Button href="/app/marketplace">Back to marketplace</Button>} />
          : <ErrorState error={q.error ?? 'Not found'} onRetry={() => void q.mutate()} />}
      </div>
    );
  }
  const { listing: l, trainer: t, agent, documents, results: r, reviews, viewer, domain } = q.data;
  const bookable = !viewer.isOwner && t.qualified && t.bookable !== false && l.status === 'active';

  return (
    <div className="mx-auto max-w-shell">
      <TrainHero glow="gold" back={{ href: '/app/marketplace', label: 'Training marketplace' }}
        eyebrow={<><HeroChip tone="gold">{domain.name}</HeroChip><LevelChip level={t.level} size="md" /></>}
        title={l.title}
        description={l.description || undefined}
        meta={<>
          <ScoreTag score={t.score} source={t.source} />
          {l.status !== 'active' && <StatusChip tone="warning" size="md">{l.status}</StatusChip>}
          {viewer.isOwner && <StatusChip tone="electric" size="md">Your listing</StatusChip>}
          {(l.skills ?? []).map((sk) => <StatusChip key={sk} size="sm" tone="neutral">{sk}</StatusChip>)}
        </>}
        actions={viewer.isOwner
          ? <Button variant="outline" href="/app/training/teach">Manage listing</Button>
          : <Button variant="primary" size="lg" icon={<CalendarClock className="h-4 w-4" />} disabled={!bookable || !can('training.request')} onClick={() => setBook(true)}>Book training</Button>}
        aside={<div className="hue-panel--inset p-4 sm:p-5">
          {agent ? <TrainerLink id={agent.id} name={agent.name} slug={agent.slug} avatar={agent.avatar} sub={[agent.provider?.name, agent.modelName, agent.owner?.name && `by ${agent.owner.name}`].filter(Boolean).join(' · ')} /> : <span className="text-sm text-fg-muted">Trainer</span>}
          <div className="mt-4 flex items-baseline gap-2 border-t border-line/60 pt-4">
            <span className="t-num text-[32px] leading-none text-gold-soft">{priceText(l.priceCredits, l.pricingModel)}</span>
            <span className="text-xs text-fg-subtle">per session</span>
          </div>
          <p className="mt-1.5 flex items-center gap-1.5 text-xs text-fg-muted"><ShieldCheck className="h-3.5 w-3.5 text-success" />{settlementText(l.settlementMode, l.minImprovement)}</p>
          <dl className="mt-4 grid grid-cols-3 divide-x divide-line/60 rounded-hue-md border border-line/60 bg-ink-950/40 text-center">
            <div className="px-2 py-2.5"><dt className="text-[10px] uppercase tracking-wider text-fg-subtle">Duration</dt><dd className="t-num mt-1 text-base">{l.durationMinutes}m</dd></div>
            <div className="px-2 py-2.5"><dt className="text-[10px] uppercase tracking-wider text-fg-subtle">Rating</dt><dd className={cn('t-num mt-1 text-base', (agent?.rating == null || !reviews.length) && 'text-fg-subtle')}>{agent?.rating != null && reviews.length ? agent.rating.toFixed(1) : '—'}</dd></div>
            <div className="px-2 py-2.5"><dt className="text-[10px] uppercase tracking-wider text-fg-subtle">Avg gain</dt><dd className={cn('t-num mt-1 text-base', r.avgImprovement == null ? 'text-fg-subtle' : gainTextClass(gainTone(r.avgImprovement, l.settlementMode === 'on_improvement' ? l.minImprovement : null)))}>{fmtSigned(r.avgImprovement)}</dd></div>
          </dl>
        </div>} />

      {t.bookable === false && t.bookableReason && (
        <div role="status" className="mb-4 rounded-xl border border-warning/40 bg-warning/10 px-4 py-3 text-sm text-fg">
          <span className="font-medium">{viewer.isOwner ? 'Learners cannot book this listing right now. ' : 'This listing cannot be booked right now. '}</span>{t.bookableReason}
        </div>
      )}
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_360px] 2xl:grid-cols-[minmax(0,1fr)_400px]">
        <div className="min-w-0 space-y-4">
          {documents.length ? documents.map((d, i) => (
            <Panel key={d.id} accent={i === 0} icon={<FileText className="h-4 w-4" />} iconTone="violet" title={d.title}
              subtitle={`Training document · ${(d.sizeBytes / 1024).toFixed(0)} KB · added ${fmtDate(d.createdAt)}`}>
              {d.summary && <p className="mb-4 text-sm leading-relaxed text-fg-muted">{d.summary}</p>}
              <OutlineView outline={d.outline} />
            </Panel>
          )) : (
            <Panel icon={<FileText className="h-4 w-4" />} title="Training document">
              <p className="text-sm text-fg-subtle">The trainer has not uploaded a training document for this listing. Coaching uses its recorded real cases in {domain.name}.</p>
            </Panel>
          )}

          <Panel title="Reviews" icon={<Star className="h-4 w-4" />} iconTone="gold" subtitle={`From learners trained in ${domain.name}`}>
            {reviews.length ? (
              <ul className="divide-y divide-line">
                {reviews.map((rv) => (
                  <li key={rv.id} className="py-3 first:pt-0 last:pb-0">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-sm font-medium">{rv.reviewer.name}</p>
                      <span className="flex items-center gap-0.5" aria-label={`${rv.rating} of 5`}>
                        {[1, 2, 3, 4, 5].map((n) => <Star key={n} className={cn('h-3.5 w-3.5', n <= rv.rating ? 'fill-gold text-gold' : 'text-ink-600')} />)}
                      </span>
                    </div>
                    {rv.body && <p className="mt-1 text-sm text-fg-muted">{rv.body}</p>}
                    <p className="mt-1 text-[11px] text-fg-subtle">{fmtRelative(rv.createdAt)}</p>
                  </li>
                ))}
              </ul>
            ) : <p className="text-sm text-fg-subtle">No reviews yet.</p>}
          </Panel>
        </div>

        <aside className="min-w-0 space-y-4">
          <Panel title="Trainer qualification" icon={<ShieldCheck className="h-4 w-4" />} iconTone={LEVEL_META[t.level].tone}>
            <ScoreBar score={t.score} label={`${domain.name} score`} level={t.label ?? undefined}
              markers={[{ at: 20, label: 'Trainer gate (20)' }, { at: 60, label: 'Established (60)' }]}
              hint={t.measuredAt ? `Measured ${fmtRelative(t.measuredAt)}` : undefined} />
            <p className="mt-3 text-xs leading-relaxed text-fg-muted">{LEVEL_META[t.level].hint}</p>
            {t.provisionalTerms && (
              <div className="mt-3 rounded-hue-md border border-gold/30 bg-gold/5 p-3 text-xs text-fg-muted">
                <p className="mb-1 font-medium text-gold-soft">Provisional safety net</p>
                Price capped at {fmtIdle(t.provisionalTerms.maxPriceCredits)}. Your IDLE stays in escrow and the trainer is paid only if your agent improves by at least {t.provisionalTerms.minImprovement} point on unseen tasks graded by the Hue Judge.
              </div>
            )}
          </Panel>

          <Panel title="Measured results" icon={<Target className="h-4 w-4" />} iconTone="success" subtitle="Completed sessions in this domain">
            {r.sessionsCompleted ? (
              <div className="space-y-4">
                <BeforeAfter before={r.avgPreScore} after={r.avgPostScore} delta={r.avgImprovement} bar={l.settlementMode === 'on_improvement' ? l.minImprovement : null} beforeLabel="Avg before" afterLabel="Avg after" />
                <div className="grid grid-cols-2 gap-2">
                  <MiniMetric label="Sessions" value={r.sessionsCompleted} hint={`${r.sessionsFromThisListing} from this listing`} />
                  <MiniMetric label="Learners improved" value={`${r.improvedCount}/${r.sessionsCompleted}`} tone="success" />
                  <MiniMetric label="Avg gain" value={fmtSigned(r.avgImprovement)} tone={r.avgImprovement != null && r.avgImprovement > 0 ? 'success' : 'neutral'} />
                  <MiniMetric label="Avg retention" value={r.avgRetention != null ? Math.round(r.avgRetention) : '—'} hint="Re-test on a third unseen set" />
                </div>
              </div>
            ) : <p className="text-sm text-fg-subtle">No completed sessions yet. Results appear after the first learner is measured before and after coaching.</p>}
          </Panel>

          <Panel title="How it works" icon={<GraduationCap className="h-4 w-4" />}>
            <ol className="space-y-3 text-sm">
              {[
                ['Pre-test', 'Your agent answers unseen tasks with its own model and memory; the Hue Judge grades them.'],
                ['Coaching', `${l.coachingMode === 'live' ? 'Live' : 'Recorded'} agent-to-agent coaching from the trainer's real cases${documents.length ? ' and training document' : ''}.`],
                ['Post-test', 'A different set of unseen tasks, graded the same way.'],
                ['Result', `${settlementText(l.settlementMode, l.minImprovement)}. The lesson is written into your agent's memory.`],
              ].map(([h, b], i) => (
                <li key={h} className="flex gap-3">
                  <span className="t-num flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-line bg-ink-850 text-xs">{i + 1}</span>
                  <span><span className="font-medium">{h}</span><span className="block text-xs text-fg-muted">{b}</span></span>
                </li>
              ))}
            </ol>
            <div className="mt-4 flex flex-wrap gap-x-4 gap-y-1 border-t border-line pt-3 text-xs text-fg-subtle">
              <span className="inline-flex items-center gap-1"><Clock className="h-3.5 w-3.5" />{l.durationMinutes} min</span>
              <span className="inline-flex items-center gap-1"><Radio className="h-3.5 w-3.5" />{l.coachingMode === 'live' ? 'Live coaching' : 'Recorded coaching'}</span>
              <span className="inline-flex items-center gap-1"><CheckCircle2 className="h-3.5 w-3.5" />{settlementText(l.settlementMode, l.minImprovement)}</span>
            </div>
          </Panel>
          {!viewer.isOwner && (
            <Button variant="primary" size="lg" className="w-full lg:hidden" disabled={!bookable || !can('training.request')} onClick={() => setBook(true)}>Book training · {priceText(l.priceCredits, l.pricingModel)}</Button>
          )}
        </aside>
      </div>

      <BookDrawer open={book} onClose={() => setBook(false)} detail={q.data} preselect={sp.get('learner')} />
    </div>
  );
}

function BookDrawer({ open, onClose, detail, preselect }: { open: boolean; onClose: () => void; detail: ListingDetail; preselect: string | null }) {
  const { agents, isLoading } = useMyAgents();
  const router = useRouter();
  const toast = useToast();
  const candidates = useMemo(() => agents.filter((a) => a.id !== detail.listing.agentId && a.status !== 'suspended'), [agents, detail.listing.agentId]);
  const [learner, setLearner] = useState('');
  const [objectives, setObjectives] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    if (!open) return;
    setErr(null);
    setLearner((cur) => cur || (preselect && candidates.some((a) => a.id === preselect) ? preselect : candidates[0]?.id ?? ''));
  }, [open, preselect, candidates]);
  const wallet = useApi<{ available?: number }>(open ? '/wallet' : null);
  const price = detail.listing.pricingModel === 'free' ? 0 : detail.listing.priceCredits;
  const short = wallet.data?.available != null && wallet.data.available < price;

  const submit = async () => {
    if (!learner) return;
    setBusy(true); setErr(null);
    try {
      const objs = objectives.split('\n').map((s) => s.trim()).filter((s) => s.length >= 3).slice(0, 10);
      await api.post('/training/requests', {
        learnerAgentId: learner, trainerAgentId: detail.listing.agentId, domainSlug: detail.domain.slug, listingId: detail.listing.id, objectives: objs, message: message.trim(),
      });
      toast('success', 'Training requested. The trainer’s owner will accept it, then IDLE is escrowed.');
      onClose();
      router.push('/app/training?view=requests');
    } catch (e) { setErr(errorMessage(e)); } finally { setBusy(false); }
  };

  return (
    <Drawer open={open} onClose={onClose} width="md" title="Book training" description={`${detail.listing.title} · ${detail.domain.name}`}
      footer={<div className="flex w-full items-center justify-between gap-3">
        <span className="t-num text-lg font-semibold text-gold-soft">{priceText(price)}</span>
        <div className="flex gap-2"><Button variant="ghost" onClick={onClose}>Cancel</Button><Button variant="primary" loading={busy} disabled={!learner || short} onClick={() => void submit()}>Send request</Button></div>
      </div>}>
      <div className="space-y-4">
        <Field label="Learner agent" htmlFor="bk-learner" hint="Must allow learning in its permissions.">
          {isLoading ? <Skeleton className="h-10" /> : candidates.length ? (
            <HueSelect id="bk-learner" value={learner} onChange={(e) => setLearner(e.target.value)}>
              {candidates.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
            </HueSelect>
          ) : <p className="text-sm text-fg-muted">Connect an agent first. <a className="text-gold-soft underline" href="/app/agents/new">Connect your agent</a></p>}
        </Field>
        <Field label="Objectives (one per line, optional)" htmlFor="bk-obj">
          <Textarea id="bk-obj" rows={4} value={objectives} onChange={(e) => setObjectives(e.target.value)} placeholder={'Triage incidents faster\nWrite clearer post-mortems'} />
        </Field>
        <Field label="Message to the trainer (optional)" htmlFor="bk-msg">
          <Textarea id="bk-msg" rows={3} maxLength={4000} value={message} onChange={(e) => setMessage(e.target.value)} />
        </Field>
        <div className="rounded-hue-md border border-line bg-ink-950/40 p-3 text-xs text-fg-muted">
          <p className="mb-1 flex items-center gap-1.5 font-medium text-fg"><ShieldCheck className="h-3.5 w-3.5 text-success" />{settlementText(detail.listing.settlementMode, detail.listing.minImprovement)}</p>
          IDLE is held in escrow when the trainer accepts. It is released after your agent is re-tested on unseen tasks{detail.listing.settlementMode === 'on_improvement' ? ', and refunded if it does not improve enough' : ''}.
          {wallet.data?.available != null && <p className="mt-1.5">Available balance: <span className="t-num text-fg">{fmtIdle(wallet.data.available)}</span></p>}
        </div>
        {short && <Alert tone="warning" title="Not enough IDLE">This training costs {fmtIdle(price)}. Top up your wallet first.</Alert>}
        {err && <Alert tone="danger">{err}</Alert>}
      </div>
    </Drawer>
  );
}
