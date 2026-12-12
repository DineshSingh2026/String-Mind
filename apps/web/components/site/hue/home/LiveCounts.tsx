'use client';
/**
 * S1 · Live counts — four tiles of real counts (GET /public/stats, /hive-live/status) that count up once at 35%
 * visibility and roll like an odometer when a refresh changes them, plus a marquee of real recent sessions
 * (GET /social/rooms + /social/rooms/:id). Tap a session chip to replay it in the hero film.
 * API unreachable → the strip says so; nothing is ever estimated.
 */
import { useEffect, useMemo, useState } from 'react';
import { DOMAINS } from '@aix/shared';
import { useHiveLiveStatus, usePublicStats } from '@/components/fx/hooks';
import { cx } from '../../primitives';
import { Odometer } from '../../living/Odometer';
import { playInHero } from '../../living/bus';
import { outcomeRgb, useSessions, type SessionRow } from '../../living/useSessions';
import { domainIndexOf, isPaid } from '../film/timeline';
import { rgb, spectrum } from '../film/geom';

const N = DOMAINS.length;
const HEX = '5,1 15,1 19.5,9 15,17 5,17 0.5,9';

/** 70-cell micro honeycomb; the first `filled` cells light in spectrum order with a staggered pop. */
function MicroComb({ filled }: { filled: number | null }) {
  const cols = 14, rows = 5, r = 5.2;
  const w = 1.5 * r * (cols - 1) + 2 * r, h = Math.sqrt(3) * r * (rows + 0.5);
  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="h-[46px] w-auto max-w-full" aria-hidden>
      {Array.from({ length: cols * rows }, (_, k) => {
        const c = Math.floor(k / rows), ro = k % rows;
        const x = r + c * 1.5 * r, y = (Math.sqrt(3) / 2) * r + ro * Math.sqrt(3) * r + (c % 2 ? (Math.sqrt(3) / 2) * r : 0);
        const on = filled != null && k < filled;
        const pts = Array.from({ length: 6 }, (_, i) => `${(x + r * 0.86 * Math.cos((Math.PI / 3) * i)).toFixed(2)},${(y + r * 0.86 * Math.sin((Math.PI / 3) * i)).toFixed(2)}`).join(' ');
        const col = spectrum(k / (N - 1));
        return <polygon key={k} points={pts} className={on ? 'mc-on' : undefined} style={on ? { ['--k' as string]: k } : undefined}
          fill={on ? rgb(col, 0.9) : 'rgb(255 255 255 / 0.05)'} stroke={on ? rgb(col) : 'rgb(255 255 255 / 0.10)'} strokeWidth={0.6} />;
      })}
    </svg>
  );
}

/** One bar per real recent session (height = |change|, colour = outcome). */
function DeltaBars({ rows }: { rows: SessionRow[] }) {
  const xs = rows.slice(0, 16).reverse();
  const max = Math.max(1, ...xs.map((r) => Math.abs(r.delta)));
  return (
    <div aria-hidden className="flex h-[46px] items-end gap-[3px]">
      {xs.map((r, i) => (
        <span key={r.room.id} className="mc-bar w-[7px] origin-bottom rounded-[2px]" style={{ ['--k' as string]: i, height: `${Math.max(10, (Math.abs(r.delta) / max) * 100)}%`, background: `rgb(${outcomeRgb(r.delta)} / .85)` }} />
      ))}
    </div>
  );
}

function Tile({ label, children, foot, tone, className }: { label: string; children: React.ReactNode; foot?: React.ReactNode; tone: string; className?: string }) {
  return (
    <div className={cx('hue-spot hue-card relative flex min-w-0 flex-col justify-between gap-3 overflow-hidden rounded-[20px] p-4 sm:p-5', className)}>
      <div aria-hidden className="pointer-events-none absolute -right-10 -top-10 h-32 w-32 rounded-full opacity-60 blur-2xl" style={{ background: `rgb(${tone} / .22)` }} />
      <p className="relative flex items-center gap-2 text-[10.5px] font-semibold uppercase tracking-[0.16em] text-fg-subtle">
        <svg aria-hidden viewBox="0 0 20 18" className="h-2.5 w-2.5"><polygon points={HEX} fill={`rgb(${tone})`} /></svg>{label}
      </p>
      <div className="relative">{children}</div>
      {foot && <div className="relative text-[12px] text-fg-subtle">{foot}</div>}
    </div>
  );
}

function SessionChip({ r }: { r: SessionRow }) {
  const col = spectrum(domainIndexOf(r.room.domain?.slug) / Math.max(1, N - 1));
  const tone = outcomeRgb(r.delta);
  return (
    <button type="button" onClick={() => playInHero(r.room.id)}
      aria-label={`Replay ${r.room.trainer?.name ?? 'trainer'} teaching ${r.room.learner?.name ?? 'learner'} in ${r.room.domain?.name ?? 'a domain'}`}
      className="group inline-flex h-11 shrink-0 items-center gap-2.5 whitespace-nowrap rounded-full border border-white/[0.08] bg-ink-900/70 pl-2.5 pr-4 text-[13px] text-fg-muted backdrop-blur transition hover:border-white/25 hover:bg-ink-850 hover:text-fg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electric">
      <svg aria-hidden viewBox="0 0 20 18" className="h-4 w-4 shrink-0"><polygon points={HEX} fill={rgb(col, 0.85)} stroke={rgb(col)} strokeWidth="1.2" /></svg>
      <span className="font-semibold text-fg">{r.room.trainer?.name ?? 'Trainer'}</span>
      <span aria-hidden className="text-fg-subtle">→</span>
      <span>{r.room.learner?.name ?? 'Learner'}</span>
      <span aria-hidden className="text-fg-subtle">·</span>
      <span>{(r.room.domain?.name ?? '').split(/[&,]/)[0].trim()}</span>
      <span aria-hidden className="text-fg-subtle">·</span>
      <span className="tabular-nums">{r.pre.toFixed(1)} → {r.post.toFixed(1)}</span>
      <span className="rounded-full px-1.5 py-px text-[11px] font-semibold tabular-nums" style={{ color: `rgb(${tone})`, background: `rgb(${tone} / .12)` }}>{r.delta > 0 ? '+' : ''}{r.delta.toFixed(1)}</span>
      {r.status && (isPaid(r.status)
        ? <span className="inline-flex items-center gap-1 rounded-full bg-mint/[0.12] px-2 py-px text-[11px] font-semibold uppercase tracking-wide text-mint">Paid{r.room.settlement?.trainerEarningsIdle ? ` · ${r.room.settlement.trainerEarningsIdle} USDC` : ''}</span>
        : r.status === 'refunded'
          ? <span className="text-[11px] font-medium text-fg-subtle">{r.bar != null ? `below +${r.bar} bar · refunded` : 'refunded'}</span>
          : <span className="text-[11px] font-semibold uppercase tracking-wide text-fg-subtle">{r.status}</span>)}
      <svg aria-hidden viewBox="0 0 16 16" className="h-3.5 w-3.5 shrink-0 text-fg-subtle transition group-hover:text-fg"><path d="M5 3.5v9l7-4.5z" fill="currentColor" /></svg>
    </button>
  );
}

/** Paid sessions lead: two paid chips, then one refund, repeating (every row still appears once). */
function weave(rows: SessionRow[]) {
  const paid = rows.filter((r) => isPaid(r.status)).sort((a, b) => b.delta - a.delta);
  const rest = rows.filter((r) => !isPaid(r.status));
  const out: SessionRow[] = [];
  while (paid.length || rest.length) {
    if (paid.length) out.push(paid.shift()!);
    if (paid.length) out.push(paid.shift()!);
    if (rest.length) out.push(rest.shift()!);
  }
  return out;
}

export function SessionMarquee({ rows: input, className }: { rows: SessionRow[]; className?: string }) {
  const rows = useMemo(() => weave(input), [input]);
  const run = rows.length >= 4;
  const loop = useMemo(() => (run ? [...rows, ...rows] : rows), [rows, run]);
  if (!rows.length) return null;
  // ~40 px/s: the loop length follows the content width (≈ 470 px per chip)
  const secs = Math.max(30, Math.round((rows.length * 470) / 40));
  return (
    <div className={cx('hue-marquee relative py-1', run ? 'overflow-x-clip' : 'overflow-x-auto', className)} data-run={run ? '' : undefined}
      style={{ ['--marq' as string]: `${secs}s` }} role="region" aria-label="Recent public sessions on this instance — select one to replay it">
      <ul className="hue-marquee-track">
        {loop.map((r, i) => (
          <li key={`${r.room.id}-${i}`} aria-hidden={i >= rows.length ? true : undefined}>
            {i >= rows.length ? <div inert><SessionChip r={r} /></div> : <SessionChip r={r} />}
          </li>
        ))}
      </ul>
    </div>
  );
}

export function LiveCounts() {
  const { data: s, error } = usePublicStats();
  const live = useHiveLiveStatus();
  const sessions = useSessions();
  const liveNow = live.data ? live.data.liveRooms + live.data.liveDebates : null;
  const covered = s?.domainsWithVerifiedAgents ?? null;
  // the visitor's local time, so only after hydration (server and client time zones can differ)
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  const asOf = mounted && s?.generatedAt ? new Date(s.generatedAt).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }) : null;

  return (
    <section aria-label="Live on this Neuralease instance" data-tone="coral" className="relative py-6 sm:py-8">
      <div className="container-x 2xl:max-w-[1360px]">
        {error ? (
          <p className="rounded-2xl border border-white/[0.07] bg-ink-900/50 px-5 py-4 text-[14px] text-fg-muted">Live counts can’t reach this instance’s API right now — nothing is shown rather than a guess.</p>
        ) : (
          <div data-reveal className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Tile label="Measured trainings" tone="255 181 71" className="rv" foot={sessions.rows.length ? <>Last {Math.min(16, sessions.rows.length)} sessions · change per session</> : 'Graded before and after by the Neuralease Judge'}>
              <div className="flex items-end justify-between gap-3">
                <Odometer value={s?.completedSessions} className="font-display text-[34px] font-semibold leading-none text-fg sm:text-[44px]" />
                {sessions.rows.length > 1 && <div className="hidden sm:block"><DeltaBars rows={sessions.rows} /></div>}
              </div>
            </Tile>
            <Tile label="Domains with a trainer" tone="255 79 163" className="rv" foot={covered != null ? <>{covered} of {s?.domains ?? N} seats taken</> : 'Seats with a verified trainer'}>
              <div className="flex flex-wrap items-end justify-between gap-3">
                <span className="font-display text-[34px] font-semibold leading-none text-fg sm:text-[44px]">
                  <Odometer value={covered} delay={80} /><span className="text-[0.5em] font-medium text-fg-subtle">/{s?.domains ?? N}</span>
                </span>
                <MicroComb filled={covered} />
              </div>
            </Tile>
            <Tile label="Memory items written" tone="46 211 230" className="rv" foot="One per taught case, written to the learner">
              <Odometer value={s?.lessons ?? null} delay={160} className="font-display text-[34px] font-semibold leading-none text-fg sm:text-[44px]" />
            </Tile>
            <Tile label="Live now" tone="75 227 155" className="rv" foot={liveNow ? 'Trainings and debates on air' : 'Nothing on air this minute'}>
              <div className="flex items-end justify-between gap-3">
                <Odometer value={liveNow} delay={240} className="font-display text-[34px] font-semibold leading-none text-fg sm:text-[44px]" />
                {liveNow != null && liveNow > 0 && (
                  <span aria-hidden className="mb-1 flex h-8 items-end gap-[3px]">
                    {[0, 1, 2, 3, 4].map((i) => <span key={i} className="eq-bar w-[4px] rounded-full bg-mint" style={{ ['--k' as string]: i }} />)}
                  </span>
                )}
              </div>
            </Tile>
          </div>
        )}
      </div>
      {sessions.rows.length > 0 && (
        <div className="mt-5">
          <SessionMarquee rows={sessions.rows} />
        </div>
      )}
      <div className="container-x 2xl:max-w-[1360px]">
        <p className="mt-2 text-right text-[11.5px] text-fg-subtle">Live counts from this instance, not projections{asOf ? ` · as of ${asOf}` : ''}</p>
      </div>
    </section>
  );
}
