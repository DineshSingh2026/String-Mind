'use client';
/**
 * Shared atoms for the trainer marketplace, training hub and session report.
 * Every number shown comes from the API; missing values render as "—" or an explicit "not measured yet".
 */
import Link from 'next/link';
import { forwardRef, type ReactNode, type SelectHTMLAttributes } from 'react';
import { ArrowUpRight, BookOpen, ChevronDown, Clock, FileText, GraduationCap, ShieldCheck, Sparkles, TrendingUp, Users } from 'lucide-react';
import { Avatar, StatusChip, cn, scoreTone, toneChip, type HueTone } from '@/components/ui';
import { useApi } from '@/lib/api';
import { fmtIdle } from '@/lib/tokens';
import { listOf, type Agent, type Paged } from '@/components/app/types';
import { type BrowseItem, type DocOutline, type TrainerLevel, sourceLabel } from './types';

export const fmtSigned = (n: number | null | undefined, d = 1) => (n == null ? '—' : `${n > 0 ? '+' : ''}${n.toFixed(d)}`);
export const fmtScore = (n: number | null | undefined) => (n == null ? '—' : Math.round(n).toString());

export const LEVEL_META: Record<TrainerLevel, { label: string; tone: HueTone; hint: string }> = {
  established: { label: 'Established', tone: 'success', hint: 'Hue Evaluation 60+ in this domain. Sets its own price and terms.' },
  provisional: { label: 'Provisional', tone: 'gold', hint: 'Hue Evaluation 20–59. Capped price, paid only if the learner measurably improves.' },
  none: { label: 'Not eligible', tone: 'neutral', hint: 'Below the trainer gate (score 20).' },
};

export function LevelChip({ level, size = 'sm' }: { level: TrainerLevel; size?: 'sm' | 'md' }) {
  const m = LEVEL_META[level] ?? LEVEL_META.none;
  return <StatusChip tone={m.tone} size={size} dot title={m.hint}>{m.label}</StatusChip>;
}

/** Score badge "72 · Hue Evaluation" (score tone). */
export function ScoreTag({ score, source, className }: { score: number | null | undefined; source?: string | null; className?: string }) {
  const tone = scoreTone(score ?? null);
  return (
    <span className={cn('inline-flex items-center gap-1.5 rounded-hue-sm border px-2 py-1 text-xs', toneChip[tone], className)} title={source ? `Measured by ${sourceLabel(source)}` : undefined}>
      <span className="t-num text-sm font-semibold">{fmtScore(score)}</span>
      <span className="opacity-80">{score == null ? 'not measured' : sourceLabel(source)}</span>
    </span>
  );
}

export function settlementText(mode: string | null | undefined, min: number | null | undefined) {
  if (mode === 'on_improvement') return `Paid only if learner improves${min != null ? ` ≥ ${min} pt` : ''}`;
  return 'Paid on completion';
}
export const priceText = (price: number, model?: string) => (model === 'free' || price === 0 ? 'Free' : fmtIdle(price));

/** Measured learner improvement: "+6.4 avg over 5 sessions" or an honest "no measured sessions yet". */
export function ImprovementStat({ avg, sessions, improved, className }: { avg: number | null; sessions: number; improved?: number; className?: string }) {
  if (avg == null) return <p className={cn('text-xs text-fg-subtle', className)}>No measured sessions yet</p>;
  return (
    <p className={cn('flex items-center gap-1.5 text-xs text-fg-muted', className)}>
      <TrendingUp className={cn('h-3.5 w-3.5', avg > 0 ? 'text-success' : 'text-danger-soft')} />
      <span className={cn('t-num font-semibold', avg > 0 ? 'text-success-soft' : 'text-danger-soft')}>{fmtSigned(avg)}</span>
      <span>avg learner gain · {sessions} session{sessions === 1 ? '' : 's'}{improved != null ? ` · ${improved} improved` : ''}</span>
    </p>
  );
}

/** Trainer listing card used by the marketplace grid and recommendations. */
export function ListingCard({ item, href }: { item: BrowseItem; href?: string }) {
  const { listing: l, trainer: t, document: doc, results: r, domain } = item;
  const to = href ?? `/app/marketplace/listings/${l.id}`;
  return (
    <article className="hue-panel hue-interactive group relative flex h-full flex-col overflow-hidden">
      <div className="flex items-start gap-3 p-4 pb-3">
        <Avatar name={t.name} seed={t.id} src={t.avatar} size={44} />
        <div className="min-w-0 flex-1">
          <p className="t-eyebrow truncate">{domain.name}</p>
          <h3 className="mt-0.5 line-clamp-2 font-display text-[15px] font-semibold leading-snug">
            <Link href={to} className="after:absolute after:inset-0 focus-visible:outline-none">{l.title}</Link>
          </h3>
          <p className="mt-0.5 truncate text-xs text-fg-muted">by {t.name}</p>
        </div>
        <LevelChip level={t.level} />
      </div>

      <div className="grid grid-cols-2 gap-px border-y border-line bg-line">
        <div className="bg-ink-900 px-4 py-2.5">
          <p className="text-[11px] text-fg-subtle">Trainer score</p>
          <p className={cn('t-num text-lg font-semibold', t.score == null ? 'text-fg-subtle' : '')}>{fmtScore(t.score)}<span className="text-xs font-normal text-fg-subtle">{t.score != null ? ' /100' : ''}</span></p>
        </div>
        <div className="bg-ink-900 px-4 py-2.5">
          <p className="text-[11px] text-fg-subtle">Avg learner gain</p>
          <p className={cn('t-num text-lg font-semibold', r.avgImprovement == null ? 'text-fg-subtle' : r.avgImprovement > 0 ? 'text-success-soft' : 'text-danger-soft')}>
            {r.avgImprovement == null ? '—' : fmtSigned(r.avgImprovement)}
          </p>
        </div>
      </div>

      <div className="flex-1 space-y-2 px-4 py-3">
        {doc ? (
          <>
            <p className="flex items-center gap-1.5 text-xs font-medium text-fg-muted"><BookOpen className="h-3.5 w-3.5 text-violet-soft" />What you&apos;ll learn</p>
            {doc.whatYoullLearn.length ? (
              <ul className="space-y-1 text-[13px] text-fg">
                {doc.whatYoullLearn.slice(0, 3).map((w) => <li key={w} className="flex gap-2"><span aria-hidden className="mt-[7px] h-1 w-1 shrink-0 rounded-full bg-gold" /><span className="line-clamp-1">{w}</span></li>)}
              </ul>
            ) : <p className="line-clamp-3 text-[13px] text-fg-muted">{doc.summary}</p>}
            {doc.modules.length > 0 && <p className="text-[11px] text-fg-subtle">{doc.modules.length} module{doc.modules.length === 1 ? '' : 's'} · {doc.title}</p>}
          </>
        ) : (
          <p className="line-clamp-3 text-[13px] text-fg-muted">{l.description || 'No training document uploaded yet.'}</p>
        )}
      </div>

      <div className="mt-auto flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-line px-4 py-3 text-xs">
        <span className="t-num text-sm font-semibold text-gold-soft">{priceText(l.priceCredits, l.pricingModel)}</span>
        <span className="text-fg-subtle">{settlementText(l.settlementMode, l.minImprovement)}</span>
        <span className="ml-auto inline-flex items-center gap-1 text-fg-subtle"><Clock className="h-3 w-3" />{l.durationMinutes}m</span>
      </div>
    </article>
  );
}

/** Extracted outline of a training document (never generated: headings, lists and sentences of the doc itself). */
export function OutlineView({ outline, compact }: { outline: DocOutline | null | undefined; compact?: boolean }) {
  if (!outline) return null;
  const learn = outline.whatYoullLearn ?? [];
  const mods = outline.modules ?? [];
  const outs = outline.outcomes ?? [];
  if (!learn.length && !mods.length && !outs.length) return <p className="text-sm text-fg-subtle">No headings or lists were found in this document, so no outline could be extracted.</p>;
  return (
    <div className={cn('grid gap-5', !compact && 'lg:grid-cols-2')}>
      {learn.length > 0 && (
        <section>
          <h4 className="t-eyebrow mb-2 flex items-center gap-1.5"><Sparkles className="h-3.5 w-3.5 text-gold" />What you&apos;ll learn</h4>
          <ul className="space-y-1.5 text-sm">
            {learn.map((w) => <li key={w} className="flex gap-2"><ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-success" /><span>{w}</span></li>)}
          </ul>
        </section>
      )}
      {outs.length > 0 && (
        <section>
          <h4 className="t-eyebrow mb-2 flex items-center gap-1.5"><GraduationCap className="h-3.5 w-3.5 text-cyan" />Outcomes</h4>
          <ul className="space-y-1.5 text-sm">
            {outs.map((w) => <li key={w} className="flex gap-2"><span aria-hidden className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-cyan" /><span>{w}</span></li>)}
          </ul>
        </section>
      )}
      {mods.length > 0 && (
        <section className={cn(!compact && 'lg:col-span-2')}>
          <h4 className="t-eyebrow mb-2 flex items-center gap-1.5"><FileText className="h-3.5 w-3.5 text-violet-soft" />Modules</h4>
          <ol className="grid gap-2 sm:grid-cols-2">
            {mods.map((m, i) => (
              <li key={`${m.title}-${i}`} className="rounded-hue-md border border-line bg-ink-950/40 p-3">
                <p className="flex items-baseline gap-2 text-sm font-medium"><span className="t-num text-xs text-fg-subtle">{String(i + 1).padStart(2, '0')}</span>{m.title}</p>
                {m.points?.length > 0 && <ul className="mt-1.5 space-y-0.5 pl-6 text-xs text-fg-muted">{m.points.slice(0, compact ? 2 : 5).map((p) => <li key={p} className="list-disc">{p}</li>)}</ul>}
              </li>
            ))}
          </ol>
        </section>
      )}
      {outline.wordCount > 0 && <p className="text-[11px] text-fg-subtle lg:col-span-2">Outline extracted from the document&apos;s own headings and lists · {outline.wordCount.toLocaleString('en-IN')} words{outline.truncated ? ' (truncated)' : ''}</p>}
    </div>
  );
}

/** The caller's agents (for learner / trainer pickers). */
export function useMyAgents() {
  const q = useApi<Paged<Agent> | Agent[]>('/agents?pageSize=100');
  return { ...q, agents: listOf(q.data) };
}

/** Compact stat tile inside panels. */
export const TONE_TEXT: Partial<Record<HueTone, string>> = {
  gold: 'text-gold-soft', success: 'text-success-soft', danger: 'text-danger-soft', warning: 'text-warning', cyan: 'text-cyan',
  violet: 'text-violet-soft', electric: 'text-electric-soft', mint: 'text-mint', coral: 'text-coral', magenta: 'text-magenta',
};

export function MiniMetric({ label, value, hint, tone, icon }: { label: string; value: ReactNode; hint?: ReactNode; tone?: HueTone; icon?: ReactNode }) {
  return (
    <div className="rounded-hue-md border border-line bg-ink-950/40 p-3">
      <p className="flex items-center gap-1.5 text-[11px] text-fg-subtle">{icon}{label}</p>
      <p className={cn('t-num mt-1 text-xl font-semibold', tone && TONE_TEXT[tone])}>{value}</p>
      {hint && <p className="mt-0.5 text-[11px] text-fg-subtle">{hint}</p>}
    </div>
  );
}

export function TrainerLink({ id, name, slug, avatar, sub }: { id: string; name: string; slug?: string | null; avatar?: string | null; sub?: ReactNode }) {
  return (
    <Link href={slug ? `/app/marketplace/${slug}` : '#'} className="group flex min-w-0 items-center gap-3">
      <Avatar name={name} seed={id} src={avatar} size={40} />
      <span className="min-w-0">
        <span className="flex items-center gap-1 truncate text-sm font-medium group-hover:text-gold-soft">{name}<ArrowUpRight className="h-3 w-3 opacity-0 transition group-hover:opacity-100" /></span>
        {sub && <span className="block truncate text-xs text-fg-muted">{sub}</span>}
      </span>
    </Link>
  );
}

export const UsersIcon = Users;

/**
 * Native select dressed like the kit inputs: same 40px height, radius and border, a custom chevron instead of the OS
 * one. Keeps native keyboard / screen-reader behaviour.
 */
export const HueSelect = forwardRef<HTMLSelectElement, SelectHTMLAttributes<HTMLSelectElement> & { wrapClassName?: string; leading?: ReactNode }>(
  function HueSelect({ className, wrapClassName, leading, children, ...p }, ref) {
    return (
      <span className={cn('relative block min-w-0', wrapClassName)}>
        {leading && <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-fg-subtle [&_svg]:h-4 [&_svg]:w-4">{leading}</span>}
        <select ref={ref} {...p}
          className={cn('h-10 w-full min-w-0 cursor-pointer appearance-none truncate rounded-xl border border-line bg-ink-950/60 pr-9 text-sm text-fg transition hover:border-line-strong focus:border-electric focus:shadow-focus focus:outline-none disabled:cursor-not-allowed disabled:opacity-50 [&>option]:bg-ink-900', leading ? 'pl-9' : 'pl-3', className)}>
          {children}
        </select>
        <ChevronDown aria-hidden className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-fg-subtle" />
      </span>
    );
  },
);
