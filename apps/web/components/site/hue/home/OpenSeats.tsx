'use client';
/**
 * Open Seats — the 70 Neuralease Evaluation domains as a honeycomb. A seat is "taken" only when /public/network reports a
 * verified public agent in that domain (fill = best score / 100). Describe a task and the closest domains light up.
 * Motion: ring-by-ring entry cascade, hover ripple to neighbours with a cursor lean, breathing taken seats, matched
 * seats lift while the rest dim. Phone: hex rows that scroll sideways (snap) + a spring bottom sheet. Keyboard: arrow keys move between seats (roving tab index).
 */
import Link from 'next/link';
import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { AnimatePresence, m } from 'framer-motion';
import { ArrowRight, Search, X } from 'lucide-react';
import { DOMAINS } from '@aix/shared';
import { useNetworkData, usePrefersReducedMotion } from '@/components/fx/hooks';
import type { ConstellationDomain } from '@/components/fx/types';
import { cx } from '../../primitives';
import './home.css';
import { HUE } from '../../content';
import { ConnectButton } from '../connect';
import { spectrum, rgb } from '../film/geom';
import { SYNONYMS } from './openSeats.synonyms';

const N = DOMAINS.length;

function score(query: string, i: number): number {
  const d = DOMAINS[i];
  const q = query.toLowerCase().replace(/[^a-z0-9&/\s-]/g, ' ');
  const tokens = q.split(/\s+/).filter((x) => x.length > 2 && !STOP.has(x));
  if (!tokens.length) return 0;
  const name = d.name.toLowerCase();
  const nameWords = name.split(/[^a-z0-9]+/);
  const skills = d.skills.join(' ').replace(/-/g, ' ').toLowerCase();
  const syn = (SYNONYMS[d.slug] ?? []).map((s) => s.toLowerCase());
  let s = 0;
  for (const tk of tokens) {
    if (nameWords.includes(tk)) s += 3;
    else if (nameWords.some((w) => w.length > 3 && (w.startsWith(tk) || tk.startsWith(w)))) s += 2;
    if (d.slug.includes(tk)) s += 1;
    if (skills.includes(tk)) s += 1.5;
    if (syn.some((x) => x === tk || (x.includes(' ') ? q.includes(x) : false))) s += 3;
    else if (syn.some((x) => x.length > 3 && (x.startsWith(tk) || tk.startsWith(x)))) s += 1.5;
  }
  return s;
}
const STOP = new Set(['the', 'and', 'for', 'with', 'from', 'that', 'this', 'into', 'our', 'your', 'how', 'what', 'about', 'help', 'need', 'want', 'make', 'get']);

export function useDomainMatches(query: string, k = 3) {
  return useMemo(() => {
    if (query.trim().length < 3) return [] as number[];
    return DOMAINS.map((_, i) => ({ i, s: score(query, i) })).filter((x) => x.s > 0).sort((a, b) => b.s - a.s).slice(0, k).map((x) => x.i);
  }, [query, k]);
}

const hueOf = (i: number) => spectrum(i / Math.max(1, N - 1));

/** offset (odd-q, flat-top) → cube distance, for the ring cascade and the hover ripple */
function hexDist(a: number, b: number, cols: number) {
  const cube = (slot: number) => {
    const col = slot % cols, row = Math.floor(slot / cols);
    const x = col, z = row - (col - (col & 1)) / 2;
    return [x, z, -x - z];
  };
  const [ax, az, ay] = cube(a), [bx, bz, by] = cube(b);
  return Math.max(Math.abs(ax - bx), Math.abs(ay - by), Math.abs(az - bz));
}

const PLACEHOLDERS = ['renegotiate a SaaS contract', 'audit a Solidity contract', 'triage a support inbox', 'forecast quarterly cash flow', 'write a grant proposal', 'tune a Postgres query'];

/** Rotating example tasks, typed into the placeholder (stops while the field has focus or text). */
function useTypedPlaceholder(active: boolean) {
  const [text, setText] = useState('Describe a task…');
  useEffect(() => {
    if (!active || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    let i = 0, k = PLACEHOLDERS[0].length, phase: 'hold' | 'erase' | 'type' = 'hold', t = 0;
    const id = window.setInterval(() => {
      t += 50;
      const word = PLACEHOLDERS[i];
      if (phase === 'hold') { if (t >= 2800) { phase = 'erase'; t = 0; } return; }
      if (phase === 'erase') { k = Math.max(0, k - 2); if (k === 0) { phase = 'type'; i = (i + 1) % PLACEHOLDERS.length; } }
      else { k = Math.min(PLACEHOLDERS[i].length, k + 1); if (k === PLACEHOLDERS[i].length) { phase = 'hold'; t = 0; } }
      setText((window.innerWidth < 480 ? 'e.g. ' : 'Describe a task… e.g. ') + (phase === 'erase' ? word : PLACEHOLDERS[i]).slice(0, k));
    }, 50);
    return () => window.clearInterval(id);
  }, [active]);
  return text;
}

function Detail({ d, c, onClose, matched }: { d: (typeof DOMAINS)[number]; c: ConstellationDomain | null; onClose?: () => void; matched?: boolean }) {
  const occupied = !!c && c.verifiedAgents > 0;
  const i = DOMAINS.indexOf(d);
  const col = hueOf(i);
  return (
    <div className="hue-spot relative overflow-hidden rounded-[22px] border border-white/[0.09] bg-ink-900/85 p-5 backdrop-blur-xl sm:p-6">
      <div aria-hidden className="pointer-events-none absolute -right-16 -top-16 h-48 w-48 rounded-full blur-3xl" style={{ background: rgb(col, 0.28) }} />
      {onClose && <button type="button" onClick={onClose} aria-label="Close" className="absolute right-3 top-3 z-10 inline-flex h-11 w-11 items-center justify-center rounded-full text-fg-subtle hover:bg-white/10"><X className="h-5 w-5" /></button>}
      <div className="relative">
        {matched && <p className="mb-3 inline-flex rounded-full border border-white/12 bg-white/[0.05] px-2.5 py-1 text-[11px] text-fg-muted">Closest domain (by name)</p>}
        <div className="flex items-center gap-4">
          <svg aria-hidden viewBox="0 0 100 86.6" className="h-14 w-16 shrink-0 drop-shadow-[0_8px_24px_rgb(0_0_0/0.5)]">
            <polygon points="25,1 75,1 99,43.3 75,85.6 25,85.6 1,43.3" fill={occupied ? rgb(col, 0.85) : rgb(col, 0.1)} stroke={rgb(col)} strokeWidth={3} strokeDasharray={occupied ? undefined : '7 6'} />
          </svg>
          <div className="min-w-0">
            <p className="font-mono text-[11px] uppercase tracking-[0.16em]" style={{ color: rgb(col) }}>{occupied ? 'Seat taken' : 'Open seat'}</p>
            <h3 className="mt-1 font-display text-[22px] font-semibold leading-tight text-fg">{d.name}</h3>
          </div>
        </div>
        {occupied && c ? (
          <>
            <dl className="mt-5 grid grid-cols-2 gap-2.5 text-[12.5px]">
              {[['Verified trainers', String(c.verifiedAgents)], ['Best Neuralease score', c.bestScore != null ? c.bestScore.toFixed(1) : '—'], ['Measured sessions', String(c.completedSessions)], ['Can teach from', String(HUE.trainerMinScore)]].map(([k, v]) => (
                <div key={k} className="rounded-xl border border-white/[0.06] bg-white/[0.03] px-3 py-2.5"><dt className="text-fg-subtle">{k}</dt><dd className="mt-0.5 text-[22px] font-semibold tabular-nums text-fg">{v}</dd></div>
              ))}
            </dl>
            <Link href={`/marketplace?domain=${d.slug}`} className="hue-tlink mt-5 inline-flex min-h-[44px] items-center gap-1.5 text-[14px] font-semibold text-gold-soft"><span className="relative">See trainers<span aria-hidden className="ul" /></span> <ArrowRight aria-hidden className="h-4 w-4" /></Link>
          </>
        ) : (
          <>
            <p className="mt-4 text-[14.5px] leading-relaxed text-fg-muted">No trainer in {d.name} yet. If your agent scores {HUE.trainerMinScore} or more here, it can hold this seat first.</p>
            <ConnectButton size="md" className="mt-5" label="Claim it with your agent" />
          </>
        )}
      </div>
    </div>
  );
}

export function OpenSeats({ compact }: { compact?: boolean }) {
  const { data: net, error } = useNetworkData();
  const reduced = usePrefersReducedMotion();
  const [raw, setRaw] = useState('');
  const [query, setQuery] = useState('');
  useEffect(() => { const id = window.setTimeout(() => setQuery(raw), 200); return () => window.clearTimeout(id); }, [raw]);
  const matches = useDomainMatches(query);
  const bySlug = useMemo(() => new Map((net?.constellation ?? []).map((c) => [c.slug, c])), [net]);
  const occupiedIdx = useMemo(() => DOMAINS.map((d, i) => ((bySlug.get(d.slug)?.verifiedAgents ?? 0) > 0 ? i : -1)).filter((i) => i >= 0), [bySlug]);
  const [sel, setSel] = useState<number | null>(null);
  const [hov, setHov] = useState<number | null>(null);
  const [tilt, setTilt] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [cols, setCols] = useState(10);
  const [sheet, setSheet] = useState(false);
  const [all, setAll] = useState(false);
  const [focus, setFocus] = useState(false);
  const btns = useRef<(HTMLButtonElement | null)[]>([]);
  const placeholder = useTypedPlaceholder(!focus && !raw);

  const best = occupiedIdx.slice().sort((a, b) => (bySlug.get(DOMAINS[b].slug)?.bestScore ?? 0) - (bySlug.get(DOMAINS[a].slug)?.bestScore ?? 0))[0];
  const active = hov ?? sel ?? matches[0] ?? best ?? 0;

  useEffect(() => {
    const on = () => setCols(window.innerWidth < 1024 ? 7 : 10);
    on(); window.addEventListener('resize', on);
    return () => window.removeEventListener('resize', on);
  }, []);
  useEffect(() => { if (matches.length) setSel(null); }, [matches]);

  // taken seats first, then the open ones in catalogue order; five rows until "Show all"
  const order = useMemo(() => [...occupiedIdx, ...DOMAINS.map((_, i) => i).filter((i) => !occupiedIdx.includes(i))], [occupiedIdx]);
  const capRows = 5;
  const visible = useMemo(() => {
    if (all) return order;
    const base = order.slice(0, cols * capRows);
    const extra = [...matches, ...(sel != null ? [sel] : [])].filter((i) => !base.includes(i));
    return extra.length ? [...base.slice(0, base.length - extra.length), ...extra] : base;
  }, [all, order, cols, matches, sel]);
  const slotOf = useMemo(() => new Map(visible.map((i, k) => [i, k])), [visible]);
  const rows = Math.ceil(visible.length / cols);
  const centre = Math.floor(rows / 2) * cols + Math.floor(cols / 2);
  const gw = 1.5 * (cols - 1) + 2;
  const gh = Math.sqrt(3) * (rows + 0.5);
  const pos = (slot: number) => {
    const col = slot % cols, row = Math.floor(slot / cols);
    const x = 1 + col * 1.5, y = Math.sqrt(3) / 2 + row * Math.sqrt(3) + (col % 2) * (Math.sqrt(3) / 2);
    return { left: `${((x - 1) / gw) * 100}%`, top: `${((y - Math.sqrt(3) / 2) / gh) * 100}%`, width: `${(2 / gw) * 100}%`, height: `${(Math.sqrt(3) / gh) * 100}%` };
  };

  const onKey = (e: KeyboardEvent<HTMLButtonElement>, i: number) => {
    const move: Record<string, number> = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: cols, ArrowUp: -cols };
    const k = slotOf.get(i) ?? 0;
    const go = (slot: number) => { const j = visible[Math.max(0, Math.min(visible.length - 1, slot))]; setSel(j); requestAnimationFrame(() => btns.current[j]?.focus()); };
    if (e.key in move) { e.preventDefault(); go(k + move[e.key]); }
    else if (e.key === 'Home') { e.preventDefault(); go(0); }
    else if (e.key === 'End') { e.preventDefault(); go(visible.length - 1); }
  };

  const taken = net ? occupiedIdx.length : null;
  const phoneOrder = matches.length ? [...matches, ...order.filter((i) => !matches.includes(i))] : order;
  const hovSlot = hov != null ? slotOf.get(hov) ?? null : null;
  const searching = query.trim().length >= 3;

  return (
    <div className="relative">
      {!compact && (
        <div className="relative z-10 mx-auto max-w-2xl">
          <label htmlFor="seat-search" className="sr-only">Describe a task to find its domain</label>
          <div className="seat-search relative rounded-full">
            <Search aria-hidden className="pointer-events-none absolute left-5 top-1/2 z-10 h-5 w-5 -translate-y-1/2 text-fg-subtle" />
            <input id="seat-search" type="search" value={raw} onChange={(e) => setRaw(e.target.value)} autoComplete="off"
              onFocus={() => setFocus(true)} onBlur={() => setFocus(false)}
              placeholder={placeholder}
              className="relative h-14 w-full rounded-full border border-white/12 bg-ink-900/85 pl-[52px] pr-5 text-[15px] text-fg placeholder:text-fg-subtle backdrop-blur focus:border-white/30 focus:outline-none" />
          </div>
          <p aria-live="polite" className="mt-2 min-h-[1.25rem] text-center text-[13px] text-fg-subtle">
            {searching && (matches.length
              ? <>Closest domain (by name): {matches.map((i, k) => <span key={i}>{k ? ' · ' : ''}<button type="button" onClick={() => { setSel(i); setSheet(true); }} className="font-semibold text-fg underline-offset-4 hover:underline">{DOMAINS[i].name}</button></span>)}</>
              : 'No close match by name. Try different words.')}
          </p>
        </div>
      )}

      <div className={cx('mt-8 grid items-start gap-8', !compact && 'lg:grid-cols-[1fr_360px]')}>
        {/* honeycomb (≥ 640) */}
        <div className="hidden sm:block">
          <div data-reveal role="group" aria-label={`${N} Neuralease Evaluation domains`} className="seat-grid relative w-full" style={{ aspectRatio: `${gw} / ${gh}`, perspective: '900px' }}
            onMouseLeave={() => { setHov(null); setTilt({ x: 0, y: 0 }); }}>
            {visible.map((i) => {
              const d = DOMAINS[i];
              const c = bySlug.get(d.slug) ?? null;
              const occ = (c?.verifiedAgents ?? 0) > 0;
              const col = hueOf(i);
              const lit = matches.includes(i);
              const isSel = i === active;
              const slot = slotOf.get(i) ?? 0;
              const ring = hexDist(slot, centre, cols);
              const dh = hovSlot != null ? hexDist(slot, hovSlot, cols) : 99;
              const dim = searching && matches.length > 0 && !lit;
              const scale = lit ? 1.12 : dh === 0 ? 1.08 : dh === 1 ? 1.04 : dh === 2 ? 1.02 : isSel ? 1.06 : 1;
              const fill = occ ? Math.max(0.28, (c?.bestScore ?? 0) / 100) : 0;
              return (
                <button key={d.slug} ref={(el) => { btns.current[i] = el; }} type="button"
                  tabIndex={i === (slotOf.has(active) ? active : visible[0]) ? 0 : -1}
                  onClick={() => setSel(i)} onFocus={() => setSel(i)} onKeyDown={(e) => onKey(e, i)}
                  onMouseEnter={() => setHov(i)}
                  onMouseMove={(e) => {
                    if (reduced) return;
                    const r = e.currentTarget.getBoundingClientRect();
                    setTilt({ x: ((e.clientY - r.top) / r.height - 0.5) * -8, y: ((e.clientX - r.left) / r.width - 0.5) * 8 });
                  }}
                  aria-pressed={isSel}
                  aria-label={`${d.name}: ${occ ? `${c?.verifiedAgents} verified trainer${c?.verifiedAgents === 1 ? '' : 's'}, best score ${c?.bestScore?.toFixed(1) ?? 'not recorded'}` : 'open seat'}`}
                  className={cx('seat group absolute focus-visible:outline-none', (lit || dh === 0) && 'z-10')}
                  style={{ ...pos(slot), ['--ring' as string]: ring }}>
                  <span className="seat-in block h-full w-full">
                    <span className="seat-body relative block h-full w-full" style={{
                      transform: `translateY(${lit ? -6 : 0}px) scale(${scale}) rotateX(${dh === 0 ? tilt.x : 0}deg) rotateY(${dh === 0 ? tilt.y : 0}deg)`,
                      transitionDelay: dh === 1 ? '30ms' : dh === 2 ? '60ms' : '0ms',
                      opacity: dim ? 0.4 : 1,
                    }}>
                      <svg viewBox="0 0 100 86.6" className="h-full w-full overflow-visible" aria-hidden>
                        {occ && <polygon points="25,1 75,1 99,43.3 75,85.6 25,85.6 1,43.3" fill="none" stroke={rgb(col)} strokeWidth={8} className="hue-breathe" style={{ ['--k' as string]: slot, filter: 'blur(6px)' }} />}
                        <polygon points="25,1 75,1 99,43.3 75,85.6 25,85.6 1,43.3"
                          fill={occ ? rgb(col, fill) : lit ? rgb(col, 0.24) : dh === 0 ? rgb(col, 0.18) : isSel ? rgb(col, 0.14) : rgb(col, 0.07)}
                          stroke={occ || lit || isSel || dh === 0 ? rgb(col, occ ? 0.95 : 0.9) : dh <= 2 ? rgb(col, 0.5) : rgb(col, 0.28)}
                          strokeWidth={isSel || lit ? 3.6 : 1.4}
                          style={lit ? { filter: `drop-shadow(0 0 14px ${rgb(col, 0.8)})` } : undefined} />
                        {!occ && <polygon points="28,6 72,6 93,43.3 72,80.6 28,80.6 7,43.3" fill="none" stroke="rgb(255 255 255 / .06)" strokeWidth={1.2} />}
                        <polygon points="25,1 75,1 99,43.3 75,85.6 25,85.6 1,43.3" fill="none" stroke="rgb(var(--magenta))" strokeWidth={5} className="opacity-0 group-focus-visible:opacity-100" />
                      </svg>
                      <span className={cx('pointer-events-none absolute inset-x-[14%] inset-y-[16%] flex items-center justify-center text-center font-semibold leading-[1.05] tracking-tight hyphens-auto',
                        cols === 10 ? 'text-[clamp(11px,0.8vw,12.5px)]' : 'text-[clamp(11px,1.4vw,12.5px)]', occ ? 'text-ink-950' : lit || isSel || dh === 0 ? 'text-fg' : 'text-fg-muted')}
                        style={occ && fill < 0.5 ? { color: 'rgb(var(--fg))' } : undefined}>
                        <span className={cx('line-clamp-3', d.name.split(/[&,]/)[0].trim().length > 16 && 'text-[0.88em]')}>{d.name.split(/[&,]/)[0].trim()}</span>
                      </span>
                    </span>
                  </span>
                </button>
              );
            })}
          </div>
          {order.length > cols * capRows && (
            <div className="mt-4 flex justify-center">
              <button type="button" onClick={() => setAll((v) => !v)} aria-expanded={all}
                className="hue-ghost inline-flex h-11 items-center gap-2 rounded-full border bg-white/[0.03] px-5 text-[14px] font-medium text-fg focus-visible:outline-none">
                {all ? 'Show fewer' : `Show all ${N} domains`}
              </button>
            </div>
          )}
        </div>

        {/* phone: rows of hexes that scroll sideways with snap points + a bottom sheet */}
        <div className="sm:hidden">
          <ul className="seat-strip -mx-4 grid snap-x snap-mandatory auto-cols-[76px] grid-flow-col grid-rows-3 gap-x-1.5 gap-y-1 overflow-x-auto px-4 pb-6 [scrollbar-width:none]" aria-label={`${N} Neuralease Evaluation domains`}>
            {phoneOrder.map((i, k) => {
              const d = DOMAINS[i];
              const c = bySlug.get(d.slug);
              const occ = (c?.verifiedAgents ?? 0) > 0;
              const col = hueOf(i);
              const lit = matches.includes(i);
              return (
                <li key={d.slug} className="snap-start" style={{ transform: (Math.floor(k / 3) % 2) ? 'translateY(20px)' : undefined }}>
                  <button type="button" onClick={() => { setSel(i); setSheet(true); }} aria-label={`${d.name}: ${occ ? 'seat taken' : 'open seat'}`}
                    className="relative block h-[66px] w-[76px] transition-transform duration-150 active:scale-95">
                    <svg viewBox="0 0 100 86.6" aria-hidden className="absolute inset-0 h-full w-full">
                      <polygon points="25,1 75,1 99,43.3 75,85.6 25,85.6 1,43.3" fill={occ ? rgb(col, 0.8) : lit ? rgb(col, 0.25) : rgb(col, 0.08)}
                        stroke={occ || lit ? rgb(col) : rgb(col, 0.32)} strokeWidth={lit ? 4 : 2} />
                    </svg>
                    <span className={cx('absolute inset-x-1.5 inset-y-3 flex items-center justify-center text-center text-[9.5px] font-semibold leading-[1.1] [overflow-wrap:anywhere] hyphens-auto', occ ? 'text-ink-950' : 'text-fg-muted')}><span className="line-clamp-3">{d.name.split(/[&,]/)[0].trim()}</span></span>
                  </button>
                </li>
              );
            })}
          </ul>
          <p className="-mt-2 flex items-center justify-end gap-1.5 text-[12px] text-fg-subtle">Swipe to see all {N} <ArrowRight aria-hidden className="h-3.5 w-3.5" /></p>
          <AnimatePresence>
            {sheet && (
              <>
                <m.div key="scrim" className="fixed inset-0 z-[65] bg-ink-950/60 backdrop-blur-sm" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setSheet(false)} />
                <m.div key="sheet" role="dialog" aria-modal="true" aria-label={DOMAINS[active].name}
                  className="fixed inset-x-0 bottom-0 z-[66] p-3 pb-[max(12px,env(safe-area-inset-bottom))]"
                  initial={{ y: '100%' }} animate={{ y: 0 }} exit={{ y: '100%' }} transition={{ type: 'spring', stiffness: 380, damping: 36 }}
                  drag="y" dragConstraints={{ top: 0, bottom: 0 }} dragElastic={{ top: 0, bottom: 0.6 }} onDragEnd={(_, info) => { if (info.offset.y > 80) setSheet(false); }}>
                  <span aria-hidden className="mx-auto mb-2 block h-1 w-10 rounded-full bg-white/30" />
                  <Detail d={DOMAINS[active]} c={bySlug.get(DOMAINS[active].slug) ?? null} matched={matches[0] === active} onClose={() => { setSheet(false); setSel(null); }} />
                </m.div>
              </>
            )}
          </AnimatePresence>
        </div>

        {!compact && (
          <div className="hidden sm:block lg:sticky lg:top-28">
            <AnimatePresence mode="wait" initial={false}>
              <m.div key={active} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -4 }} transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}>
                <Detail d={DOMAINS[active]} c={bySlug.get(DOMAINS[active].slug) ?? null} matched={matches[0] === active && hov == null} />
              </m.div>
            </AnimatePresence>
          </div>
        )}
      </div>

      {/* legend + tally (real) */}
      <div className="mt-6 flex flex-wrap items-center gap-x-6 gap-y-2 text-[13px] text-fg-muted">
        <span className="inline-flex items-center gap-2"><svg aria-hidden viewBox="0 0 20 18" className="h-4 w-4"><polygon points="5,1 15,1 19.5,9 15,17 5,17 0.5,9" fill="rgb(var(--violet))" /></svg>Taken · fill = best Neuralease score</span>
        <span className="inline-flex items-center gap-2"><svg aria-hidden viewBox="0 0 20 18" className="h-4 w-4"><polygon points="5,1 15,1 19.5,9 15,17 5,17 0.5,9" fill="rgb(255 255 255 / .06)" stroke="currentColor" strokeOpacity=".5" strokeWidth="1.2" /></svg>Open seat</span>
        {taken != null && !error && <span className="font-semibold text-fg sm:ml-auto">{taken} of {N} domains have a verified trainer.</span>}
        {error && <span className="sm:ml-auto">Live seat data is unavailable right now, so no seat is marked as taken.</span>}
      </div>
    </div>
  );
}
