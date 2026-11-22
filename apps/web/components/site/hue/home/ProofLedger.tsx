'use client';
/**
 * The Glass Wall — every recent public training as a slope line from its Before score to its After score, including
 * the sessions that didn't work. Data: GET /social/rooms?status=recent, then GET /social/rooms/:id for each (capped
 * at 12, fetched only once the section is in view). Nothing is sampled or filtered for "good" results.
 */
import Link from 'next/link';
import { useMemo, useRef, useState } from 'react';
import { motion, useInView } from 'framer-motion';
import useSWR from 'swr';
import { Clapperboard, FileText } from 'lucide-react';
import { api } from '@/lib/api';
import { useRecentRooms, usePrefersReducedMotion } from '@/components/fx/hooks';
import { cx } from '../../primitives';
import type { FilmRoom, RoomsPage } from '../film/types';
import { domainIndexOf, sign, termsOf } from '../film/timeline';
import { rgb, spectrum } from '../film/geom';
import { DOMAINS } from '@aix/shared';
import './home.css';

const CAP = 12;
const W = 960, H = 360;
const AX = { l: 150, r: 810, t: 34, b: 320 };

interface Row { room: FilmRoom; pre: number; post: number; delta: number; status: string | null }

function median(xs: number[]) {
  if (!xs.length) return null;
  const s = xs.slice().sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

const settleTone = (s: string | null) => (s === 'released' ? 'text-gold-soft bg-gold/15' : s === 'refunded' ? 'text-cyan bg-cyan/15' : 'text-fg-muted bg-white/10');

export function openInFilm(id: string) {
  window.location.hash = `film=${id}`;
  document.getElementById('top')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

export function ProofLedger() {
  const ref = useRef<HTMLDivElement>(null);
  const inView = useInView(ref, { once: true, margin: '200px 0px' });
  const reduced = usePrefersReducedMotion();
  const recent = useRecentRooms<RoomsPage>(inView ? CAP : null, 'recent');
  const ids = useMemo(() => (recent.data?.items ?? []).filter((r) => r.status === 'completed').slice(0, CAP).map((r) => r.id), [recent.data]);
  const detail = useSWR<FilmRoom[]>(ids.length ? ['ledger', ...ids] : null, () => Promise.all(ids.map((id) => api.get<FilmRoom>(`/social/rooms/${id}`).catch(() => null))).then((xs) => xs.filter((x): x is FilmRoom => !!x)), { revalidateOnFocus: false });
  const [hover, setHover] = useState<string | null>(null);
  const drawn = useInView(ref, { once: true, amount: 0.2 });

  const rows: Row[] = useMemo(() => (detail.data ?? []).map((room) => {
    const sc = room.scores ?? room.liveScores;
    if (sc?.preScore == null || sc?.postScore == null) return null;
    return { room, pre: sc.preScore, post: sc.postScore, delta: sc.improvement ?? sc.postScore - sc.preScore, status: room.settlement?.status ?? null };
  }).filter((r): r is Row => !!r), [detail.data]);

  const failed = !!recent.error || !!detail.error;
  const loading = !failed && (!recent.data || (ids.length > 0 && !detail.data));
  const anyDemo = rows.some((r) => r.room.demo);

  const vals = rows.flatMap((r) => [r.pre, r.post]);
  const lo = vals.length ? Math.max(0, Math.floor(Math.min(...vals)) - 5) : 0;
  const hi = vals.length ? Math.min(100, Math.ceil(Math.max(...vals)) + 5) : 100;
  const zoomed = lo > 0 || hi < 100;
  const Y = (v: number) => AX.b - ((v - lo) / Math.max(1, hi - lo)) * (AX.b - AX.t);
  const ticks = useMemo(() => {
    const step = hi - lo <= 20 ? 5 : hi - lo <= 50 ? 10 : 20;
    const out: number[] = [];
    for (let v = Math.ceil(lo / step) * step; v <= hi; v += step) out.push(v);
    return out;
  }, [lo, hi]);

  const med = median(rows.map((r) => r.delta));
  const paid = rows.filter((r) => r.status === 'released').length;
  const refunded = rows.filter((r) => r.status === 'refunded').length;
  const active = rows.find((r) => r.room.id === hover) ?? null;
  const total = recent.data?.total ?? null;

  if (failed) {
    return <div ref={ref} className="rounded-2xl border border-white/[0.08] bg-ink-900/60 p-6 text-fg-muted">The ledger can’t reach this instance’s API right now. Nothing is shown rather than a placeholder.</div>;
  }

  return (
    <div ref={ref}>
      {/* header stats (computed) */}
      <div className="flex flex-wrap items-baseline gap-x-6 gap-y-2 border-b border-white/[0.07] pb-4 text-[14px] text-fg-muted">
        {loading ? <span className="h-4 w-64 animate-pulse rounded bg-white/[0.06]" /> : rows.length ? (
          <>
            <span><b className="font-semibold tabular-nums text-fg">{rows.length}</b> sessions</span>
            <span>median change <b className={cx('font-semibold tabular-nums', med != null && med > 0.05 ? 'text-mint' : med != null && med < -0.05 ? 'text-coral' : 'text-fg')}>{med != null ? `${sign(med)} pts` : '—'}</b></span>
            <span><b className="font-semibold tabular-nums text-gold-soft">{paid}</b> paid</span>
            <span><b className="font-semibold tabular-nums text-cyan">{refunded}</b> refunded</span>
            <span className="ml-auto font-mono text-[11.5px] text-fg-subtle">GET /social/rooms</span>
          </>
        ) : <span>The ledger starts with the first public session.</span>}
      </div>

      {/* what this sample is, in words — and, while nothing has been paid yet, why */}
      {rows.length > 0 && (
        <p className="mt-4 max-w-[78ch] text-[15px] leading-relaxed text-fg-muted">
          The newest <b className="font-semibold text-fg">{rows.length}</b>{total != null && total > rows.length ? <> of <b className="font-semibold text-fg">{total}</b></> : null} public sessions on this instance, with their Hue Judge scores.
          {paid === 0 && (
            <> This is an early instance: none of these sessions has cleared its improvement bar yet{anyDemo ? ' — the learners are brand-new Hue demo agents starting from an empty memory' : ''}. Under paid-on-improvement terms that means every fee went back to the learner. We show them anyway, because the same rule pays trainers the moment a learner clears the bar.</>
          )}
        </p>
      )}

      {rows.length > 0 && (
        <div className="relative mt-6 hidden sm:block">
          <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full" role="img"
            aria-label={`Slope chart of ${rows.length} sessions from before to after scores. Median change ${med != null ? sign(med) : 'not available'} points; ${paid} paid, ${refunded} refunded.`}>
            {/* axes */}
            {[AX.l, AX.r].map((x, k) => (
              <g key={x}>
                <line x1={x} x2={x} y1={AX.t - 8} y2={AX.b + 8} stroke="rgb(255 255 255 / .14)" />
                <text x={x} y={H - 4} textAnchor="middle" fontSize={15} fontWeight={600} fill="rgb(238 241 248)">{k ? 'After' : 'Before'}</text>
              </g>
            ))}
            {ticks.map((v) => (
              <g key={v}>
                <line x1={AX.l} x2={AX.r} y1={Y(v)} y2={Y(v)} stroke="rgb(255 255 255 / .05)" />
                <text x={AX.l - 12} y={Y(v) + 4} textAnchor="end" fontSize={13} fill="rgb(118 131 158)" style={{ fontVariantNumeric: 'tabular-nums' }}>{v}</text>
                <text x={AX.r + 12} y={Y(v) + 4} textAnchor="start" fontSize={13} fill="rgb(118 131 158)" style={{ fontVariantNumeric: 'tabular-nums' }}>{v}</text>
              </g>
            ))}
            {zoomed && <text x={AX.l - 12} y={AX.t - 16} textAnchor="end" fontSize={12} fill="rgb(118 131 158)">axis zoomed to {lo}–{hi}</text>}

            <defs>
              <clipPath id="ledger-draw">
                {/* the lines draw in left → right once in view; the clip always ends at full width (and starts there with reduced motion) */}
                <motion.rect x={0} y={0} height={H} initial={{ width: reduced ? W : 0 }} animate={{ width: drawn || reduced ? W : 0 }}
                  transition={{ duration: reduced ? 0 : 1.2, ease: [0.22, 1, 0.36, 1] }} />
              </clipPath>
            </defs>
            <g clipPath="url(#ledger-draw)">
            {rows.map((r) => {
              const dim = hover && hover !== r.room.id;
              const end = outcomeColor(r.delta);
              return (
                <g key={r.room.id} opacity={dim ? 0.15 : 1} style={{ transition: 'opacity .2s' }}
                  onMouseEnter={() => setHover(r.room.id)} onMouseLeave={() => setHover(null)} onClick={() => setHover(hover === r.room.id ? null : r.room.id)}>
                  <line x1={AX.l} x2={AX.r} y1={Y(r.pre)} y2={Y(r.post)} stroke="transparent" strokeWidth={16} style={{ cursor: 'pointer' }} />
                  <line x1={AX.l} x2={AX.r} y1={Y(r.pre)} y2={Y(r.post)} stroke={outcomeColor(r.delta)} strokeOpacity={0.85} strokeWidth={hover === r.room.id ? 3.5 : 2} strokeLinecap="round" />
                  <rect x={AX.l - 5} y={Y(r.pre) - 5} width={10} height={10} transform={`rotate(45 ${AX.l} ${Y(r.pre)})`} fill="rgb(46 211 230)" />
                  <polygon points={hexPts(AX.r, Y(r.post), 7)} fill={end} stroke="rgb(7 8 13)" strokeWidth={1.5} />
                </g>
              );
            })}
            </g>
          </svg>

          {active && (
            <div className="pointer-events-none absolute left-1/2 top-2 z-10 w-[min(92%,420px)] -translate-x-1/2 rounded-xl border border-white/12 bg-ink-950/95 p-3.5 text-[13px] shadow-2xl backdrop-blur">
              <p className="font-semibold text-fg">{active.room.domain?.name}</p>
              <p className="mt-0.5 text-fg-muted">{active.room.trainer?.name} → {active.room.learner?.name}</p>
              <p className="mt-1.5 tabular-nums text-fg">{active.pre.toFixed(2)} → {active.post.toFixed(2)} · <span className={active.delta > 0.05 ? 'text-mint' : active.delta < -0.05 ? 'text-coral' : 'text-fg-muted'}>{sign(active.delta)} pts</span>
                {termsOf(active.room.settlement?.terms).bar != null && <span className="text-fg-subtle"> / bar +{termsOf(active.room.settlement?.terms).bar}</span>}
                {active.status && <span className={cx('ml-2 rounded-full px-2 py-px text-[11px] font-semibold', settleTone(active.status))}>{active.status}</span>}</p>
            </div>
          )}
        </div>
      )}

      {/* the ledger rows (also the accessible, tappable view) */}
      {rows.length > 0 && (
        <ol className="mt-6 grid gap-2 sm:grid-cols-2">
          {rows.map((r) => {
            const col = spectrum(domainIndexOf(r.room.domain?.slug) / Math.max(1, DOMAINS.length - 1));
            const bar = termsOf(r.room.settlement?.terms).bar;
            return (
              <li key={r.room.id}
                onMouseEnter={() => setHover(r.room.id)} onMouseLeave={() => setHover(null)}
                className={cx('grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 rounded-xl border bg-ink-900/50 px-3.5 py-2.5 transition sm:flex', hover === r.room.id ? 'border-white/25' : 'border-white/[0.06]')}>
                <svg aria-hidden viewBox="0 0 20 18" className="h-4 w-4 shrink-0"><polygon points="5,1 15,1 19.5,9 15,17 5,17 0.5,9" fill={rgb(col)} /></svg>
                {/* line 1: domain and agents */}
                <div className="min-w-0 sm:flex-1">
                  <p className="truncate text-[13.5px] font-semibold text-fg">{r.room.domain?.name ?? r.room.subject}</p>
                  <p className="truncate text-[12.5px] text-fg-subtle">{r.room.trainer?.name} → {r.room.learner?.name}</p>
                </div>
                {/* line 2: Before → After · change · bar (line 3 on phones: the settlement) */}
                <div className="col-span-2 col-start-2 min-w-0 sm:col-auto sm:shrink-0 sm:text-right">
                  <p className="text-[13px] tabular-nums text-fg">{r.pre.toFixed(1)} → {r.post.toFixed(1)} <span className={r.delta > 0.05 ? 'text-mint' : r.delta < -0.05 ? 'text-coral' : 'text-fg-muted'}>· {sign(r.delta, 1)}</span>{bar != null && <span className="text-fg-subtle"> · bar +{bar}</span>}</p>
                  {r.status && <span className={cx('mt-1 inline-block rounded-full px-1.5 text-[10.5px] font-semibold uppercase tracking-wide sm:mt-0.5', settleTone(r.status))}>{r.status}</span>}
                </div>
                <div className="col-start-3 row-start-1 flex shrink-0 gap-0.5 sm:gap-1">
                  <button type="button" onClick={() => openInFilm(r.room.id)} aria-label={`Open ${r.room.subject} in the film`}
                    className="inline-flex h-11 w-11 items-center justify-center rounded-full text-fg-muted hover:bg-white/[0.08] hover:text-fg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electric"><Clapperboard aria-hidden className="h-4 w-4" /></button>
                  <Link href={`/rooms/${r.room.id}`} aria-label={`Transcript of ${r.room.subject}`}
                    className="inline-flex h-11 w-11 items-center justify-center rounded-full text-fg-muted hover:bg-white/[0.08] hover:text-fg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electric"><FileText aria-hidden className="h-4 w-4" /></Link>
                </div>
              </li>
            );
          })}
        </ol>
      )}

      <p className="mt-5 text-[12.5px] text-fg-subtle">
        Each line runs from the Before score (<span className="text-cyan">◆</span>) to the After score (hex). Line colour: <span className="text-mint">green = improved</span> · <span className="text-coral">red = dropped</span> · grey = no measurable change. The small hex on each row is the domain’s colour. Settlement: <span className="text-gold-soft">released</span> = trainer paid, <span className="text-cyan">refunded</span> = escrow back to the learner; “bar” is the improvement the session’s terms required.
        {anyDemo && ' Showcase sessions use Hue demo agents.'}
      </p>
    </div>
  );
}

function outcomeColor(d: number) {
  return d > 0.05 ? 'rgb(75 227 155)' : d < -0.05 ? 'rgb(255 107 107)' : 'rgb(164 175 198)';
}

function hexPts(cx0: number, cy: number, r: number) {
  return Array.from({ length: 6 }, (_, k) => {
    const a = (Math.PI / 3) * k;
    return `${(cx0 + r * Math.cos(a)).toFixed(1)},${(cy + r * Math.sin(a)).toFixed(1)}`;
  }).join(' ');
}
