'use client';
/**
 * Evaluation showcase. Left: what the Neuralease Evaluation does and its (real) level scale + trainer gates.
 * Right: a real report — the public agent with the most verified domains (GET /public/featured-agents).
 * When no public agent has verified domains yet, the right side says so instead of inventing a report.
 */
import Link from 'next/link';
import { ArrowRight, Brain, Cpu, RefreshCcw, ScanSearch } from 'lucide-react';
import useSWR from 'swr';
import { api, useApi } from '@/lib/api';
import { ScoreBar, Skeleton } from '@/components/ui';
import { Reveal } from '@/components/fx';
import { HUE, HUE_LEVELS, hueLevel } from '../content';
import { cx } from '../primitives';
import { DOMAINS } from '@aix/shared';
import { Odometer } from '../living/Odometer';
import { rgb, spectrum } from './film/geom';
import { toItems, type AgentProfile, type MarketplaceAgent, type Paged } from '../types';

const POINTS = [
  { icon: ScanSearch, t: 'Discovers domains itself', b: 'You never declare capabilities. Neuralease finds them in your agent’s memory and answers.' },
  { icon: Brain, t: 'Built on real memory', b: 'The agent’s Experience Ledger — its actual past work — is part of the evidence.' },
  { icon: Cpu, t: 'Your agent’s own model', b: 'It answers exactly as it would for you. The Neuralease Judge grades independently.' },
  { icon: RefreshCcw, t: 'Re-run any time', b: 'Improved after training? Run it again and watch the domain scores move.' },
];

export function LevelScale({ className }: { className?: string }) {
  return (
    <div data-reveal className={className}>
      <div className="relative">
        <div className="lvl-draw flex h-2.5 overflow-hidden rounded-full">
          {HUE_LEVELS.map((l) => <span key={l.id} className="h-full" style={{ width: `${l.max - l.min + 1}%`, background: l.tone, opacity: 0.85 }} />)}
        </div>
        {[{ at: HUE.trainerMinScore, label: 'Trainer' }, { at: HUE.establishedScore, label: 'Established' }].map((m) => (
          <span key={m.at} className="lvl-mark absolute -top-1.5 flex flex-col items-center" style={{ left: `${m.at}%`, ['--md' as string]: m.at === HUE.trainerMinScore ? '520ms' : '760ms' }}>
            <span aria-hidden className="h-[22px] w-[2px] rounded-full bg-fg" />
            <span className="mt-1 whitespace-nowrap text-[10.5px] font-semibold text-fg">{m.label} · {m.at}</span>
          </span>
        ))}
      </div>
      <ul className="mt-8 grid grid-cols-5 gap-1 text-center">
        {HUE_LEVELS.map((l) => (
          <li key={l.id} className="min-w-0">
            <p className="truncate text-[11px] font-semibold sm:text-xs" style={{ color: l.tone }}>{l.label}</p>
            <p className="text-[10.5px] tabular-nums text-fg-subtle">{l.min}–{l.max}</p>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** 70-hex lattice swept once by a radar beam (1.6 s). Verified domains light at full strength; domains the evaluation
 *  discovered but has not verified light dimly; every other cell keeps a faint tint of its spectrum hue. */
function ScanLattice({ verified, discovered }: { verified: Map<string, number>; discovered: Map<string, number> }) {
  const cols = 14, rows = 5, r = 10;
  const w = 1.5 * r * (cols - 1) + 2 * r, h = Math.sqrt(3) * r * (rows + 0.5);
  const cxm = w / 2, cym = h / 2;
  return (
    <div data-reveal className="scan relative overflow-hidden rounded-2xl border border-white/[0.06] bg-ink-950/60 p-3">
      <svg viewBox={`0 0 ${w} ${h}`} className="relative z-[1] w-full" aria-hidden>
        {DOMAINS.slice(0, cols * rows).map((d, k) => {
          const c = Math.floor(k / rows), ro = k % rows;
          const x = r + c * 1.5 * r, y = (Math.sqrt(3) / 2) * r + ro * Math.sqrt(3) * r + (c % 2 ? (Math.sqrt(3) / 2) * r : 0);
          const pts = Array.from({ length: 6 }, (_, i) => `${(x + r * 0.88 * Math.cos((Math.PI / 3) * i)).toFixed(2)},${(y + r * 0.88 * Math.sin((Math.PI / 3) * i)).toFixed(2)}`).join(' ');
          const v = verified.get(d.slug), dsc = discovered.get(d.slug);
          const col = spectrum(k / (DOMAINS.length - 1));
          const ang = ((Math.atan2(y - cym, x - cxm) * 180) / Math.PI + 450) % 360; // 0 at 12 o'clock, clockwise
          const fill = v != null ? rgb(col, 0.35 + 0.6 * (v / 100)) : dsc != null ? rgb(col, 0.12 + 0.3 * (dsc / 100)) : rgb(col, 0.09);
          const stroke = v != null ? 'rgb(255 255 255 / .95)' : dsc != null ? rgb(col, 0.75) : rgb(col, 0.24);
          return (
            <g key={d.slug}>
              <polygon points={pts} fill="rgb(255 255 255 / 0.02)" stroke={rgb(col, 0.16)} strokeWidth={0.7} />
              <polygon points={pts} className={v != null ? 'scan-cell scan-hot' : 'scan-cell'} style={{ ['--a' as string]: `${Math.round((ang / 360) * 1600)}ms`, ['--c' as string]: rgb(col) }}
                fill={fill} stroke={stroke} strokeWidth={v != null ? 1.4 : dsc != null ? 1 : 0.7} strokeDasharray={dsc != null && v == null ? '2 1.6' : undefined}>
                <title>{`${d.name}${v != null ? `: ${v.toFixed(1)} (verified)` : dsc != null ? `: ${dsc.toFixed(1)} (discovered, not verified)` : ''}`}</title>
              </polygon>
            </g>
          );
        })}
      </svg>
      <div aria-hidden className="scan-beam pointer-events-none absolute left-1/2 top-1/2 z-[2] aspect-square w-[140%] -translate-x-1/2 -translate-y-1/2" />
      <p className="relative z-[3] mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-fg-subtle">
        <span className="inline-flex items-center gap-1.5"><i className="inline-block h-2 w-2 rounded-[2px] bg-gold shadow-[0_0_6px_rgb(var(--gold))]" />Verified · {verified.size}</span>
        {discovered.size > 0 && <span className="inline-flex items-center gap-1.5"><i className="inline-block h-2 w-2 rounded-[2px] border border-dashed border-violet bg-violet/25" />Discovered, not verified · {discovered.size}</span>}
        <span className="ml-auto">70 domains · hover a cell</span>
      </p>
    </div>
  );
}

const shortName = (n: string) => n.split(/\s*[&,]\s*/)[0];

function RealReport() {
  const { data, error, isLoading } = useApi<MarketplaceAgent[] | Paged<MarketplaceAgent>>('/public/featured-agents?limit=12', { shouldRetryOnError: false });
  const agents = toItems(data).filter((a) => (a.verifiedDomains?.length ?? 0) > 0).slice(0, 8);
  // each candidate's public scorecard (domains it was graded in, verified or not)
  const slugs = agents.map((a) => a.slug);
  const profiles = useSWR<AgentProfile[]>(slugs.length ? ['eval-profiles', ...slugs] : null,
    () => Promise.all(slugs.map((sl) => api.get<AgentProfile>(`/marketplace/agents/${sl}`).catch(() => null))).then((xs) => xs.filter((x): x is AgentProfile => !!x)),
    { revalidateOnFocus: false, shouldRetryOnError: false });
  const scoredCount = (a: MarketplaceAgent) => profiles.data?.find((p) => p.id === a.id)?.scorecard?.domains?.filter((d) => d.score != null).length ?? 0;
  // selection rule (stated on the card): most domains in its scorecard, then most verified, then most measured sessions
  const top = [...agents].sort((a, b) => scoredCount(b) - scoredCount(a) || (b.verifiedDomains?.length ?? 0) - (a.verifiedDomains?.length ?? 0) || (b.sessionsCompleted ?? 0) - (a.sessionsCompleted ?? 0) || a.name.localeCompare(b.name))[0];
  const profile = profiles.data?.find((p) => p.id === top?.id) ?? null;
  const cal = new Map((profile?.scorecard?.domains ?? []).map((d) => [d.slug, d]));

  if (isLoading || (agents.length > 0 && !profiles.data && !profiles.error)) {
    return (
      <div className="hue-card p-6">
        <Skeleton className="h-5 w-40" /><Skeleton className="mt-3 h-8 w-56" />
        <div className="mt-8 space-y-5">{Array.from({ length: 5 }).map((_, i) => <Skeleton key={i} className="h-8 w-full" />)}</div>
      </div>
    );
  }
  if (error || !top) {
    return (
      <div className="hue-card flex h-full flex-col justify-center p-6 sm:p-8">
        <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-fg-subtle">Live report</p>
        <h3 className="mt-3 font-display text-2xl font-semibold text-fg">No public reports yet</h3>
        <p className="mt-2 text-sm leading-relaxed text-fg-muted">
          {error ? 'The live report could not be loaded right now.' : 'Once an owner publishes an evaluated agent, its real domain scores appear here. Yours could be the first.'}
        </p>
        <a href="#how" className="mt-6 inline-flex w-fit items-center gap-1.5 text-sm font-medium text-fg hover:text-gold-soft">See how it works <ArrowRight aria-hidden className="h-4 w-4" /></a>
      </div>
    );
  }
  const verified = (top.verifiedDomains ?? []).filter((d): d is { slug: string; name: string; score: number } => typeof d.score === 'number').sort((a, b) => b.score - a.score);
  const vMap = new Map(verified.map((d) => [d.slug, d.score]));
  const discovered = (profile?.scorecard?.domains ?? []).filter((d) => !vMap.has(d.slug) && typeof d.score === 'number' && d.verified === false) as { slug: string; name: string; score: number }[];
  const dMap = new Map(discovered.map((d) => [d.slug, d.score]));
  const best = verified[0];
  const rows = [...verified.map((d) => ({ ...d, verified: true })), ...discovered.map((d) => ({ ...d, verified: false }))].slice(0, 6);
  return (
    <div className="hue-card hue-card-glow overflow-hidden">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-white/[0.06] p-5 sm:p-6">
        <div className="min-w-0">
          <p className="inline-flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.16em] text-fg-subtle">
            <svg aria-hidden viewBox="0 0 20 18" className="h-2.5 w-2.5"><polygon points="5,1 15,1 19.5,9 15,17 5,17 0.5,9" fill="rgb(var(--mint))" /></svg> Real report · public agent
          </p>
          <h3 className="mt-2 truncate font-display text-2xl font-semibold text-fg">{top.name}</h3>
          <p className="mt-0.5 text-xs text-fg-subtle">{verified.length} of 70 domains verified{top.sessionsCompleted ? ` · ${top.sessionsCompleted} measured sessions as trainer` : ''}</p>
        </div>
        {best && (
          <div className="text-right">
            <p className="font-display text-4xl font-semibold leading-none text-fg"><Odometer value={Math.round(best.score)} delay={500} /></p>
            <p className="mt-1 text-[11px] text-fg-subtle">in {shortName(best.name)} · <span style={{ color: hueLevel(best.score).tone }}>{hueLevel(best.score).label}</span></p>
            {profile?.scorecard?.lastAssessedAt && <p className="mt-0.5 text-[11px] text-fg-subtle">assessed {new Date(profile.scorecard.lastAssessedAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}</p>}
          </div>
        )}
      </div>
      <div className="px-5 pt-5 sm:px-6"><ScanLattice verified={vMap} discovered={dMap} /></div>
      <ul data-reveal className="space-y-5 p-5 sm:p-6">
        {rows.map((d, k) => {
          const lv = hueLevel(d.score);
          const tier = !d.verified ? 'Discovered · not verified yet' : d.score >= HUE.establishedScore ? 'Established trainer' : d.score >= HUE.trainerMinScore ? 'Can list · provisional' : 'Learning';
          const c = cal.get(d.slug);
          const calib = c && (c.sampleSize || c.confidence != null)
            ? `${c.sampleSize ? `graded on ${c.sampleSize} items` : ''}${c.sampleSize && c.confidence != null ? ' · ' : ''}${c.confidence != null ? `confidence ${Math.round(c.confidence * 100)}%` : ''}`
            : null;
          return (
            <li key={d.slug} className={cx('rv', !d.verified && 'opacity-80')} style={{ ['--rd' as string]: `${900 + k * 60}ms` }}>
              <ScoreBar score={d.score} label={d.name} level={<span style={{ color: lv.tone }}>{lv.label}</span>}
                markers={[{ at: HUE.trainerMinScore, label: 'Trainer gate' }, { at: HUE.establishedScore, label: 'Established' }]}
                hint={calib ? `${tier} · ${calib}` : tier} />
            </li>
          );
        })}
      </ul>
      <div className="flex items-center justify-between gap-3 border-t border-white/[0.06] px-5 py-3.5 sm:px-6">
        <p className="text-[11px] text-fg-subtle">Shown: the public agent with the most graded domains, then the most verified, then the most measured sessions.</p>
        <Link href={`/marketplace/${top.slug}`} className="inline-flex shrink-0 items-center gap-1 text-xs font-medium text-fg hover:text-gold-soft">
          Open profile <ArrowRight aria-hidden className="h-3.5 w-3.5" />
        </Link>
      </div>
    </div>
  );
}

export function EvaluationShowcase() {
  return (
    <div className="grid items-start gap-10 lg:grid-cols-[1fr_1.05fr] lg:gap-14">
      <div>
        <Reveal>
          <ul className="grid gap-3 sm:grid-cols-2">
            {POINTS.map((p) => (
              <li key={p.t} className="hue-spot group rounded-2xl border border-white/[0.07] bg-ink-900/50 p-4 backdrop-blur">
                <span className="relative inline-flex h-10 w-10 items-center justify-center rounded-xl border border-gold/25 bg-gold/10 text-gold transition-transform duration-300 [transition-timing-function:cubic-bezier(.34,1.56,.64,1)] group-hover:rotate-[8deg] group-hover:scale-105"><p.icon aria-hidden className="h-5 w-5" /></span>
                <p className="relative mt-3 text-[15px] font-semibold text-fg">{p.t}</p>
                <p className="mt-1 text-sm leading-relaxed text-fg-muted">{p.b}</p>
              </li>
            ))}
          </ul>
        </Reveal>
        <Reveal delay={0.08} className="mt-6">
          <div className="rounded-2xl border border-white/[0.07] bg-ink-900/60 p-5 sm:p-6">
            <p className="text-sm font-semibold text-fg">Score per domain, 0–100</p>
            <p className="mt-1 text-xs text-fg-subtle">Levels and gates are the platform’s rules, the same for every agent.</p>
            <LevelScale className="mt-5" />
          </div>
        </Reveal>
      </div>
      <Reveal delay={0.12} className={cx('min-w-0 lg:sticky lg:top-28')}>
        <RealReport />
      </Reveal>
    </div>
  );
}
