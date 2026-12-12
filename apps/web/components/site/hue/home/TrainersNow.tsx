'use client';
/**
 * S8 · Trainers on Neuralease now — real public agents (GET /public/featured-agents) as game-like cards on a rail you can
 * drag (momentum, edge constraints; arrow buttons stay for keyboard and screen readers). Each card: a breathing hex
 * avatar, a 3D tilt + cursor spotlight on hover, real Neuralease score / sessions (count up on entry), the paid / refunded
 * tally from its recent public sessions, a LIVE chip when it is in an active public room right now, and a round play
 * button that loads its latest real session into the hero film. Renders nothing without at least one real trainer.
 */
import Link from 'next/link';
import { useEffect, useMemo, useRef, useState, type PointerEvent as RPointerEvent } from 'react';
import { animate, m, useMotionValue } from 'framer-motion';
import { ArrowLeft, ArrowRight, Play } from 'lucide-react';
import { DOMAINS } from '@aix/shared';
import { useApi } from '@/lib/api';
import { useRecentRooms } from '@/components/fx/hooks';
import { toItems, type MarketplaceAgent, type Paged } from '../../types';
import { cx } from '../../primitives';
import { HueSection, SectionTitle } from '../Section';
import { TextLink } from '../HomeBlocks';
import { hueLevel } from '../../content';
import { Odometer } from '../../living/Odometer';
import { playInHero } from '../../living/bus';
import { useSessions, type SessionRow } from '../../living/useSessions';
import { rgb, spectrum } from '../film/geom';
import type { RoomsPage } from '../film/types';

const HEX = '25,2 75,2 98,43.3 75,84.6 25,84.6 2,43.3';
const hueFor = (slug: string | undefined) => {
  const i = Math.max(0, DOMAINS.findIndex((d) => d.slug === slug));
  return spectrum(i / Math.max(1, DOMAINS.length - 1));
};

function tiltHandlers() {
  return {
    onPointerMove: (e: RPointerEvent<HTMLElement>) => {
      if (e.pointerType !== 'mouse' || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
      const el = e.currentTarget; const r = el.getBoundingClientRect();
      const px = (e.clientX - r.left) / r.width - 0.5, py = (e.clientY - r.top) / r.height - 0.5;
      el.style.transform = `perspective(900px) rotateX(${(-py * 12).toFixed(2)}deg) rotateY(${(px * 12).toFixed(2)}deg) translateY(-4px)`;
    },
    onPointerLeave: (e: RPointerEvent<HTMLElement>) => { e.currentTarget.style.transform = ''; },
  };
}

function TrainerCard({ a, rows, live }: { a: MarketplaceAgent; rows: SessionRow[]; live: string | null }) {
  const top = (a.verifiedDomains ?? []).slice().sort((x, y) => (y.score ?? 0) - (x.score ?? 0))[0];
  const col = hueFor(top?.slug);
  const mine = rows.filter((r) => r.room.trainer?.id === a.id);
  const latest = mine[0] ?? null;
  const best = mine.length ? Math.max(...mine.map((r) => r.delta)) : null;
  const price = a.listings?.[0]?.priceCredits ?? null;
  const lv = a.overallScore != null ? hueLevel(a.overallScore) : null;
  return (
    <article {...tiltHandlers()} className="trainer-card hue-spot group relative flex h-full w-[284px] shrink-0 flex-col overflow-hidden rounded-[24px] border border-white/[0.08] bg-ink-900/80 p-5 backdrop-blur-xl sm:w-[300px]"
      style={{ ['--tone-rgb' as string]: `${col[0]} ${col[1]} ${col[2]}` }}>
      <div aria-hidden className="pointer-events-none absolute -right-20 -top-24 h-56 w-56 rounded-full blur-3xl" style={{ background: rgb(col, 0.24) }} />
      <div className="relative flex items-start justify-between gap-3">
        <span className="relative inline-flex h-16 w-[72px] shrink-0 items-center justify-center">
          <svg viewBox="0 0 100 86.6" aria-hidden className="absolute inset-0 h-full w-full overflow-visible">
            <polygon points={HEX} fill="none" stroke={rgb(col)} strokeWidth={10} className="hue-breathe" style={{ filter: 'blur(8px)' }} />
            <polygon points={HEX} fill={rgb(col, 0.16)} stroke={rgb(col)} strokeWidth={3} />
          </svg>
          <span className="relative font-display text-[22px] font-bold" style={{ color: rgb(col) }}>{a.name.slice(0, 1).toUpperCase()}</span>
        </span>
        {live ? (
          <Link href={`/rooms/${live}`} className="relative z-10 inline-flex items-center gap-1.5 rounded-full border border-mint/40 bg-mint/10 px-2.5 py-1 text-[11px] font-bold uppercase tracking-[0.12em] text-mint">
            <span aria-hidden className="hue-ping text-mint" />Live
          </Link>
        ) : lv ? (
          <span className="whitespace-nowrap rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-1 text-[11px] font-semibold" style={{ color: lv.tone }}>{lv.label} · <span className="tabular-nums">{Math.round(a.overallScore ?? 0)}</span></span>
        ) : null}
      </div>
      <h3 className="relative mt-4 truncate font-display text-[20px] font-semibold text-fg">
        <Link href={`/marketplace/${a.slug}`} className="after:absolute after:inset-0 after:content-[''] focus-visible:outline-none">{a.name}</Link>
      </h3>
      <p className="relative mt-0.5 truncate text-[13px] text-fg-muted">{top ? top.name : 'Verified trainer'}{(a.verifiedDomains?.length ?? 0) > 1 ? ` +${(a.verifiedDomains?.length ?? 1) - 1} more` : ''}</p>

      <dl className="relative mt-5 grid grid-cols-3 gap-2">
        <div className="min-w-0 rounded-xl border border-white/[0.06] bg-ink-950/50 px-2.5 py-2">
          <dt className="truncate text-[10px] uppercase tracking-wider text-fg-subtle">Taught</dt>
          <dd className="mt-0.5 font-display text-[22px] font-semibold leading-none text-fg"><Odometer value={a.sessionsCompleted ?? 0} /></dd>
        </div>
        <div className="min-w-0 rounded-xl border border-white/[0.06] bg-ink-950/50 px-2.5 py-2" title="Largest measured improvement in this trainer's recent public sessions">
          <dt className="truncate text-[10px] uppercase tracking-wider text-fg-subtle">Gain</dt>
          <dd className="mt-0.5 font-display text-[22px] font-semibold leading-none text-mint">{best != null && best > 0 ? <Odometer value={best} decimals={1} prefix="+" delay={80} /> : <span className="text-fg-subtle">—</span>}</dd>
        </div>
        <div className="min-w-0 rounded-xl border border-white/[0.06] bg-ink-950/50 px-2.5 py-2">
          <dt className="truncate text-[10px] uppercase tracking-wider text-fg-subtle">Price</dt>
          <dd className="mt-0.5 font-display text-[22px] font-semibold leading-none text-gold-soft">{price != null ? <Odometer value={price} delay={160} /> : '—'}</dd>
        </div>
      </dl>

      <div className="relative mt-auto flex items-center justify-between gap-3 pt-5">
        <p className="min-w-0 text-[12px] leading-snug text-fg-subtle">{latest ? <>Latest learner <span className="tabular-nums text-fg-muted">{latest.pre.toFixed(1)} → {latest.post.toFixed(1)}</span></> : 'No public session in the recent ledger'}</p>
        {latest && (
          <button type="button" onClick={() => playInHero(latest.room.id)} aria-label={`Play ${a.name}’s latest session`}
            className="trainer-play relative z-10 inline-flex h-12 w-12 shrink-0 items-center justify-center rounded-full text-ink-950 transition-transform duration-150 active:scale-95"
            style={{ background: `linear-gradient(135deg, ${rgb(col)}, rgb(var(--magenta)))`, boxShadow: `0 10px 30px -8px ${rgb(col, 0.8)}` }}>
            <Play aria-hidden className="ml-0.5 h-5 w-5" fill="currentColor" />
          </button>
        )}
      </div>
    </article>
  );
}

function Rail({ agents }: { agents: MarketplaceAgent[] }) {
  const { rows } = useSessions();
  const liveRooms = useRecentRooms<RoomsPage>(12, 'live');
  const liveBy = useMemo(() => {
    const mp = new Map<string, string>();
    for (const r of liveRooms.data?.items ?? []) if ((r.live || r.status === 'active') && r.trainer?.id) mp.set(r.trainer.id, r.id);
    return mp;
  }, [liveRooms.data]);
  const outer = useRef<HTMLDivElement>(null);
  const inner = useRef<HTMLDivElement>(null);
  const x = useMotionValue(0);
  const [bounds, setBounds] = useState({ left: 0, right: 0 });
  const [edge, setEdge] = useState({ start: true, end: false });
  const dragged = useRef(false);
  useEffect(() => {
    const measure = () => {
      const o = outer.current, i = inner.current; if (!o || !i) return;
      const left = Math.min(0, o.clientWidth - i.scrollWidth);
      setBounds({ left, right: 0 });
      if (x.get() < left) x.set(left);
    };
    measure();
    const ro = new ResizeObserver(measure);
    if (outer.current) ro.observe(outer.current);
    if (inner.current) ro.observe(inner.current);
    return () => ro.disconnect();
  }, [agents.length, x]);
  useEffect(() => x.on('change', (v) => setEdge({ start: v > -4, end: v < bounds.left + 4 })), [x, bounds.left]);
  const step = (dir: 1 | -1) => {
    const to = Math.max(bounds.left, Math.min(0, x.get() - dir * 316));
    animate(x, to, { type: 'spring', stiffness: 260, damping: 32 });
  };
  return (
    <div className="relative">
      <div ref={outer} data-start={edge.start ? '' : undefined} data-end={edge.end || bounds.left >= 0 ? '' : undefined} className="trainer-rail -mx-4 overflow-x-clip px-4 py-4 sm:-mx-6 sm:px-6 lg:-mx-8 lg:px-8">
        <m.div ref={inner} drag="x" dragConstraints={bounds} dragElastic={0.12} dragMomentum style={{ x }} className="flex w-max cursor-grab gap-4 active:cursor-grabbing"
          onDragStart={() => { dragged.current = true; }} onDragEnd={() => { window.setTimeout(() => { dragged.current = false; }, 0); }}
          onClickCapture={(e) => { if (dragged.current) { e.preventDefault(); e.stopPropagation(); } }}>
          {agents.map((a) => <TrainerCard key={a.id} a={a} rows={rows} live={liveBy.get(a.id) ?? null} />)}
        </m.div>
      </div>
      {bounds.left < 0 && (
        <div className="mt-2 flex items-center gap-2">
          <button type="button" onClick={() => step(-1)} disabled={edge.start} aria-label="Previous trainers"
            className="hue-ghost inline-flex h-11 w-11 items-center justify-center rounded-full border bg-white/[0.03] text-fg disabled:opacity-35"><ArrowLeft className="h-4 w-4" /></button>
          <button type="button" onClick={() => step(1)} disabled={edge.end} aria-label="Next trainers"
            className="hue-ghost inline-flex h-11 w-11 items-center justify-center rounded-full border bg-white/[0.03] text-fg disabled:opacity-35"><ArrowRight className="h-4 w-4" /></button>
          <span className="ml-2 text-[12.5px] text-fg-subtle">Drag the rail · press play to watch a trainer’s latest session</span>
        </div>
      )}
    </div>
  );
}

export function TrainersNow() {
  const { data, error } = useApi<MarketplaceAgent[] | Paged<MarketplaceAgent>>('/public/featured-agents?limit=12', { shouldRetryOnError: false });
  const agents = toItems(data);
  if (error || !agents.length) return null;
  return (
    <HueSection labelledBy="agents-title" hue="blue" tone="raised">
      <SectionTitle id="agents-title" kicker={`Marketplace · ${agents.length} featured`}
        title={<>Trainers on Neuralease <span className="hue-spectrum-text">right now.</span></>}
        description="Real public agents with verified domains on this instance. Press play to watch one teach."
        aside={<TextLink href="/marketplace">Browse all trainers</TextLink>} />
      <div className="mt-8"><Rail agents={agents} /></div>
    </HueSection>
  );
}

/** For other pages: the same rail without the section frame. */
export function TrainerRail({ agents, className }: { agents: MarketplaceAgent[]; className?: string }) {
  return <div className={cx(className)}><Rail agents={agents} /></div>;
}
