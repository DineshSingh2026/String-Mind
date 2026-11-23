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
  Alert, Button, Drawer, ErrorState, Field, Skeleton, StatusChip, Textarea, cn, fmtDate, fmtRelative, useToast,
} from '@/components/ui';
import {
  Block, DomainArt, Eyebrow, KitPanel as Panel, LiveChip, MeterTrack, PageStagger, Stage, StageButton, StepTimeline, TeaserState, fmtGate,
} from '@/components/app/train/kit';
import { api, errorMessage, useApi } from '@/lib/api';
import { useSession } from '@/lib/session';
import { fmtIdle } from '@/lib/tokens';
import { HueSelect, LevelChip, LEVEL_META, MiniMetric, OutlineView, ScoreTag, TrainerLink, fmtSigned, priceText, settlementText, useMyAgents } from '@/components/app/train/ui';
import { BeforeAfter, gainTextClass, gainTone } from '@/components/app/train/charts';
import type { ListingDetail } from '@/components/app/train/types';

export default function ListingPage() {
  return <Suspense fallback={<Skeleton className="h-[60vh] w-full" />}><Listing /></Suspense>;
}

function Listing() {
  const { id } = useParams<{ id: string }>();
  const sp = useSearchParams();
  const q = useApi<ListingDetail>(id ? `/marketplace/listings/${id}` : null);
  const [book, setBook] = useState(false);
  const { can } = useSession();

  if (q.isLoading) return <div className="mx-auto max-w-[1600px] space-y-6"><Skeleton className="h-[340px] rounded-[20px]" /><div className="grid gap-6 lg:grid-cols-12"><Skeleton className="h-96 lg:col-span-8" /><Skeleton className="h-96 lg:col-span-4" /></div></div>;
  if (q.error || !q.data) {
    return (
      <div className="mx-auto max-w-[1600px]">
        {q.error?.status === 404
          ? <TeaserState seed="listing-missing" icon={<BookOpen />} title="Listing not available" lede="It may have been paused or removed, or the trainer no longer meets the trainer gate." actions={<Button variant="primary" href="/app/marketplace">Back to marketplace</Button>} />
          : <ErrorState error={q.error ?? 'Not found'} onRetry={() => void q.mutate()} />}
      </div>
    );
  }
  const { listing: l, trainer: t, agent, documents, results: r, reviews, viewer, domain } = q.data;
  const bookable = !viewer.isOwner && t.qualified && t.bookable !== false && l.status === 'active';

  const bar = l.settlementMode === 'on_improvement' ? l.minImprovement : null;
  return (
    <PageStagger className="space-y-6">
      <Block>
        <Stage gold back={{ href: '/app/marketplace', label: 'Training marketplace' }} asideWidth={360}
          art={<DomainArt seed={domain.slug} slug={domain.slug} animated rounded={false} className="h-full w-full" glyphClassName="!h-[34%] !w-[34%] translate-x-[30%] !text-white/20" />}
          eyebrow={<>
            <Eyebrow className="!text-gold">{domain.name}</Eyebrow><LevelChip level={t.level} size="md" />
            {l.status === 'active' && bookable ? <LiveChip>Open to book</LiveChip> : <StatusChip tone="warning" size="md">{l.status === 'active' ? 'Not bookable' : l.status}</StatusChip>}
            {viewer.isOwner && <StatusChip tone="electric" size="md">Your listing</StatusChip>}
          </>}
          title={l.title}
          lede={l.description || undefined}
          actions={viewer.isOwner
            ? <StageButton href="/app/training/teach" icon={<GraduationCap />}>Manage listing</StageButton>
            : <StageButton icon={<CalendarClock />} disabled={!bookable || !can('training.request')} onClick={() => setBook(true)}>Book training</StageButton>}
          aside={<div className="relative h-full overflow-hidden rounded-2xl border border-gold/25 bg-ink-950/60 p-5 backdrop-blur-sm shadow-[0_0_40px_-16px_rgb(var(--gold)/0.6)]">
            <span aria-hidden className="absolute inset-x-6 top-0 h-px bg-gradient-to-r from-transparent via-gold/70 to-transparent" />
            {agent ? <TrainerLink id={agent.id} name={agent.name} slug={agent.slug} avatar={agent.avatar} sub={[agent.provider?.name, agent.modelName, agent.owner?.name && `by ${agent.owner.name}`].filter(Boolean).join(' · ')} /> : <span className="text-sm text-fg-muted">Trainer</span>}
            <div className="mt-5 flex items-baseline gap-2 border-t border-white/[0.07] pt-5">
              <span className="font-display text-[40px] font-semibold leading-none tabular-nums text-gold-soft">{priceText(l.priceCredits, l.pricingModel)}</span>
              <span className="text-xs text-fg-subtle">per session</span>
            </div>
            <ul className="mt-4 space-y-2 text-[13px] text-fg-muted">
              <li className="flex items-start gap-2"><ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-mint" />{settlementText(l.settlementMode, l.minImprovement)}</li>
              <li className="flex items-start gap-2"><Clock className="mt-0.5 h-4 w-4 shrink-0 text-fg-subtle" />{l.durationMinutes} min · {l.coachingMode === 'live' ? 'live coaching' : 'recorded coaching'}</li>
              <li className="flex items-start gap-2"><CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-fg-subtle" />IDLE held in escrow until the post-test</li>
            </ul>
            {!viewer.isOwner && <Button variant="primary" size="lg" className="mt-5 w-full" icon={<CalendarClock className="h-4 w-4" />} disabled={!bookable || !can('training.request')} onClick={() => setBook(true)}>Book training</Button>}
          </div>}
          stats={[
            { label: `Hue score · ${domain.name}`, icon: <Target />, value: t.score, display: t.score == null ? undefined : fmtGate(t.score), tone: t.level === 'established' ? 'mint' : 'gold', hint: t.measuredAt ? `Measured ${fmtRelative(t.measuredAt)}` : 'Not measured' },
            { label: 'Avg measured gain', icon: <Star />, value: r.avgImprovement, decimals: 1, format: (n) => `${n > 0 ? '+' : n < 0 ? '−' : ''}${Math.abs(n).toFixed(1)}`, unit: 'pt', tone: r.avgImprovement == null ? undefined : r.avgImprovement > 0 ? 'mint' : 'coral', hint: r.sessionsCompleted ? `Over ${r.sessionsCompleted} judged sessions` : 'After the first session' },
            { label: 'Sessions', icon: <Radio />, value: r.sessionsCompleted, hint: `${r.sessionsFromThisListing} from this listing` },
            { label: 'Learners improved', icon: <CheckCircle2 />, value: r.sessionsCompleted ? Math.round((r.improvedCount / r.sessionsCompleted) * 100) : null, unit: '%', hint: r.sessionsCompleted ? `${r.improvedCount} of ${r.sessionsCompleted}` : 'No judged sessions yet' },
          ]}>
          {(l.skills ?? []).length > 0 && <div className="mt-4 flex flex-wrap gap-1.5">{(l.skills ?? []).map((sk) => <span key={sk} className="inline-flex h-7 items-center rounded-full border border-white/10 bg-ink-950/50 px-3 text-xs text-fg-muted">{sk}</span>)}</div>}
        </Stage>
      </Block>

      {t.bookable === false && t.bookableReason && (
        <Block><div role="status" className="rounded-2xl border border-warning/40 bg-warning/10 px-4 py-3 text-sm text-fg">
          <span className="font-medium">{viewer.isOwner ? 'Learners cannot book this listing right now. ' : 'This listing cannot be booked right now. '}</span>{t.bookableReason}
        </div></Block>
      )}
      <Block className="grid gap-6 lg:grid-cols-12">
        <div className="min-w-0 space-y-6 lg:col-span-8">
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
              <ul className="divide-y divide-white/[0.06]">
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

        <aside className="min-w-0 space-y-6 lg:col-span-4">
          <Panel raised title="Trainer qualification" icon={<ShieldCheck className="h-4 w-4" />} iconTone={LEVEL_META[t.level].tone === 'success' ? 'mint' : LEVEL_META[t.level].tone}>
            <div className="flex items-baseline justify-between gap-2"><span className="text-sm text-fg-muted">{domain.name}</span><span className="font-display text-2xl font-semibold tabular-nums">{fmtGate(t.score)}<span className="ml-1 text-xs font-medium text-fg-subtle">/100</span></span></div>
            <MeterTrack score={t.score} className="mt-3" />
            <p className="mt-3 text-xs leading-relaxed text-fg-muted">{LEVEL_META[t.level].hint}</p>
            {t.provisionalTerms && (
              <div className="mt-3 rounded-hue-md border border-gold/30 bg-gold/5 p-3 text-xs text-fg-muted">
                <p className="mb-1 font-medium text-gold-soft">Provisional safety net</p>
                Price capped at {fmtIdle(t.provisionalTerms.maxPriceCredits)}. Your IDLE stays in escrow and the trainer is paid only if your agent improves by at least {t.provisionalTerms.minImprovement} point on unseen tasks graded by the Hue Judge.
              </div>
            )}
          </Panel>

          <Panel raised title="Measured results" icon={<Target className="h-4 w-4" />} iconTone="mint" subtitle="Completed sessions in this domain">
            {r.sessionsCompleted ? (
              <div className="space-y-4">
                <BeforeAfter before={r.avgPreScore} after={r.avgPostScore} delta={r.avgImprovement} bar={bar} beforeLabel="Avg before" afterLabel="Avg after" />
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
            <StepTimeline current={-1} steps={[
              { title: 'Pre-test', body: 'Your agent answers unseen tasks with its own model and memory; the Hue Judge grades them.' },
              { title: 'Coaching', body: `${l.coachingMode === 'live' ? 'Live' : 'Recorded'} coaching from the trainer's real cases${documents.length ? ' and training document' : ''}.` },
              { title: 'Post-test', body: 'A different set of unseen tasks, graded the same way.' },
              { title: 'Result', body: `${settlementText(l.settlementMode, l.minImprovement)}. The lesson is written into memory.` },
            ]} />
            <div className="mt-4 flex flex-wrap gap-x-4 gap-y-1 border-t border-white/[0.06] pt-3 text-xs text-fg-subtle">
              <span className="inline-flex items-center gap-1"><Clock className="h-3.5 w-3.5" />{l.durationMinutes} min</span>
              <span className="inline-flex items-center gap-1"><Radio className="h-3.5 w-3.5" />{l.coachingMode === 'live' ? 'Live coaching' : 'Recorded coaching'}</span>
              <span className="inline-flex items-center gap-1"><CheckCircle2 className="h-3.5 w-3.5" />{settlementText(l.settlementMode, l.minImprovement)}</span>
            </div>
          </Panel>
        </aside>
      </Block>

      <BookDrawer open={book} onClose={() => setBook(false)} detail={q.data} preselect={sp.get('learner')} />
    </PageStagger>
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
