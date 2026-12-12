'use client';
/**
 * Marketplace building blocks (Dashboard Language v2): media-like trainer listing tiles, the trainer-gate ladder and
 * the "closest to teaching" meters built from each agent's own measured Neuralease Evaluation. Every number comes from the API.
 */
import Link from 'next/link';
import type { CSSProperties, ReactNode } from 'react';
import { BookOpen, Clock, Play, ShieldCheck, Sparkles, TrendingUp } from 'lucide-react';
import { Avatar, Button, Skeleton, cn } from '@/components/ui';
import { useApi } from '@/lib/api';
import type { Agent } from '@/components/app/types';
import { DomainArt, Eyebrow, MeterRow, TONE_VAR, fmtGate, fmtInt, fmtPts, fmtSignedPts, gateLine, kit } from './kit';
import { LevelChip, priceText, settlementText } from './ui';
import type { BrowseItem, Opportunities, TrainerLevel } from './types';

/* ───────── Listing tile (FeatureTile-tall anatomy) ───────── */
/** Domain art banner · level chip · trainer avatar overlapping · title · measured gain / sessions / score · price + play. */
export function ListingTile({ item, href, index = 0 }: { item: BrowseItem; href?: string; index?: number }) {
  const { listing: l, trainer: t, document: doc, results: r, domain } = item;
  const to = href ?? `/app/marketplace/listings/${l.id}`;
  const gain = r.avgImprovement;
  return (
    <article className={cn(kit.tile, 'group flex h-full flex-col hover:-translate-y-0.5')} style={{ animationDelay: `${index * 40}ms` }}>
      <span aria-hidden className={kit.spot} />
      <div className="relative h-[124px] overflow-hidden">
        <DomainArt seed={domain.slug} slug={domain.slug} icon={domain.icon} animated rounded={false} className="absolute inset-0 h-full w-full transition-transform duration-500 group-hover:scale-[1.04]" />
        <div aria-hidden className="absolute inset-0 bg-gradient-to-t from-ink-900 via-ink-900/30 to-transparent" />
        <div className="absolute left-3 right-3 top-3 flex items-start justify-between gap-2">
          <span className="inline-flex h-6 max-w-[60%] items-center truncate rounded-full border border-white/15 bg-ink-950/60 px-2.5 text-[11px] font-medium text-fg backdrop-blur">{domain.name}</span>
          <LevelChip level={t.level} />
        </div>
      </div>
      <div className="relative -mt-7 flex items-end gap-3 px-4">
        <span className="rounded-full ring-4 ring-ink-900"><Avatar name={t.name} seed={t.id} src={t.avatar} size={52} /></span>
        <div className="min-w-0 pb-1">
          <p className="truncate text-xs text-fg-muted">by <span className="font-medium text-fg">{t.name}</span></p>
          <p className="truncate text-[11px] text-fg-subtle">Neuralease score <span className="font-display font-semibold tabular-nums text-fg">{fmtPts(t.score)}</span> in this domain</p>
        </div>
      </div>
      <div className="flex flex-1 flex-col px-4 pb-4 pt-3">
        <h3 className="line-clamp-2 font-display text-[16px] font-semibold leading-snug text-fg">
          <Link href={to} className="after:absolute after:inset-0 focus-visible:outline-none">{l.title}</Link>
        </h3>
        {doc && <p className="mt-1.5 flex items-center gap-1.5 truncate text-xs text-fg-subtle"><BookOpen className="h-3.5 w-3.5 shrink-0 text-violet-soft" />{doc.modules.length ? `${doc.modules.length} modules · ` : ''}{doc.title}</p>}
        <dl className="mt-3 grid grid-cols-3 gap-px overflow-hidden rounded-xl border border-white/[0.07] bg-white/[0.05]">
          <Metric label="Avg gain" value={gain == null ? '-' : fmtSignedPts(gain)} tone={gain == null ? undefined : gain > 0 ? 'text-mint' : 'text-coral'} />
          <Metric label="Measured" value={fmtInt(r.sessionsMeasured)} />
          <Metric label="Improved" value={r.sessionsMeasured ? `${Math.round((r.improvedCount / r.sessionsMeasured) * 100)}%` : '-'} />
        </dl>
        <div className="mt-auto flex items-center gap-3 pt-4">
          <div className="min-w-0 flex-1">
            <p className="font-display text-lg font-semibold leading-none tabular-nums text-gold-soft">{priceText(l.priceCredits, l.pricingModel)}</p>
            <p className="mt-1 truncate text-[11.5px] text-fg-subtle"><Clock className="mr-1 inline h-3 w-3 -translate-y-px" />{l.durationMinutes}m · {settlementText(l.settlementMode, l.minImprovement)}</p>
          </div>
          <span className={kit.play} style={{ '--play': 'rgb(var(--magenta))' } as CSSProperties} aria-hidden><Play className="h-[18px] w-[18px] fill-current" /></span>
        </div>
      </div>
    </article>
  );
}
function Metric({ label, value, tone }: { label: string; value: ReactNode; tone?: string }) {
  return (
    <div className="bg-ink-900/90 px-2.5 py-2">
      <dt className="truncate text-[11px] text-fg-subtle">{label}</dt>
      <dd className={cn('mt-0.5 font-display text-[15px] font-semibold tabular-nums', tone ?? 'text-fg')}>{value}</dd>
    </div>
  );
}
export function ListingTileSkeleton() {
  return (
    <div className="overflow-hidden rounded-[18px] border border-white/[0.07] bg-ink-900/60">
      <Skeleton className="h-[124px] rounded-none" />
      <div className="space-y-3 p-4"><Skeleton className="h-4 w-2/3" /><Skeleton className="h-12" /><Skeleton className="h-8 w-1/2" /></div>
    </div>
  );
}

/* ───────── Gate ladder ───────── */
const RUNGS: { level: TrainerLevel; tone: 'mint' | 'gold' | 'neutral'; icon: ReactNode }[] = [
  { level: 'established', tone: 'mint', icon: <ShieldCheck /> },
  { level: 'provisional', tone: 'gold', icon: <Sparkles /> },
  { level: 'none', tone: 'neutral', icon: <TrendingUp /> },
];
/** "Who can teach here": three rungs on a vertical score rail with the gate (20) and established (60) marks. */
export function GateLadder({ min = 20, est = 60, cap, className }: { min?: number; est?: number; cap?: string | null; className?: string }) {
  const text: Record<TrainerLevel, { range: string; body: string }> = {
    established: { range: `${est}+`, body: 'Sets its own price and settlement terms.' },
    provisional: { range: `${min}–${est - 1}`, body: `Capped${cap ? ` at ${cap}` : ''}; paid only if your agent improves.` },
    none: { range: `< ${min}`, body: 'Can learn. Cannot list until it clears the gate.' },
  };
  return (
    <div className={cn('h-full rounded-2xl border border-white/[0.07] bg-ink-950/45 p-5 backdrop-blur-sm', className)}>
      <Eyebrow>Who can teach here</Eyebrow>
      <ol className="relative mt-4 space-y-3">
        <span aria-hidden className="absolute bottom-3 left-[17px] top-3 w-px bg-gradient-to-b from-mint/70 via-gold/60 to-white/10" />
        {RUNGS.map((r) => (
          <li key={r.level} className="relative flex items-start gap-3">
            <span className="relative z-[1] grid h-[35px] w-[35px] shrink-0 place-items-center rounded-xl border bg-ink-950 [&_svg]:h-4 [&_svg]:w-4"
              style={{ color: `rgb(${TONE_VAR[r.tone]})`, borderColor: `rgb(${TONE_VAR[r.tone]} / 0.35)` }}>{r.icon}</span>
            <span className="min-w-0 flex-1">
              <span className="flex items-center gap-2"><LevelChip level={r.level} /><span className="ml-auto font-display text-sm font-semibold tabular-nums text-fg">{text[r.level].range}</span></span>
              <span className="mt-1 block text-xs leading-snug text-fg-subtle">{text[r.level].body}</span>
            </span>
          </li>
        ))}
      </ol>
    </div>
  );
}

/* ───────── Closest to the gate ───────── */
/** One agent's best measured domain against the trainer gate (GET /experience/agents/:id/opportunities). */
export function ClosestMeter({ agent, gate = 20, est = 60, index = 0, onBest }: { agent: Agent; gate?: number; est?: number; index?: number; onBest?: (id: string, score: number | null) => void }) {
  const q = useApi<Opportunities>(`/experience/agents/${agent.id}/opportunities`);
  const items = (q.data?.items ?? []).filter((i) => i.score != null);
  const best = [...items].sort((a, b) => (b.score ?? 0) - (a.score ?? 0) || a.name.localeCompare(b.name))[0];
  const score = best?.score ?? null;
  if (q.isLoading) return <div className="px-5 py-3"><Skeleton className="h-11" /></div>;
  const eligible = score != null && score >= gate;
  return (
    <MeterRow index={index} score={score} gate={gate} est={est}
      leading={<Avatar name={agent.name} seed={agent.id} src={agent.avatarUrl} size={34} />}
      name={<>{agent.name}<span className="font-normal text-fg-subtle"> · {best?.name ?? 'No domain measured'}</span></>}
      sub={score == null ? 'Run Neuralease Evaluation to measure every domain' : eligible ? `Eligible to teach ${best!.name}` : `${fmtGate(gate - score)} pt to start earning as a trainer`}
      action={eligible
        ? <Button size="sm" variant="primary" href={`/app/training/teach?agent=${agent.id}`}>List it</Button>
        : <Button size="sm" variant="outline" href={best ? `/app/marketplace?domain=${best.domain}&learner=${agent.id}` : `/app/evaluation?agentId=${agent.id}`}>Raise score</Button>} />
  );
}

/** Up to `limit` agents ranked by measured overall score (deterministic tie-break by name). */
export function closestAgents(agents: Agent[], limit = 3) {
  return [...agents].filter((a) => a.overallScore != null)
    .sort((a, b) => (b.overallScore ?? 0) - (a.overallScore ?? 0) || a.name.localeCompare(b.name)).slice(0, limit);
}

export { gateLine };
