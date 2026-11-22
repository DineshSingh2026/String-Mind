'use client';
/**
 * Open Seats — the 70 Hue Evaluation domains as a honeycomb. A seat is "taken" only when /public/network reports a
 * verified public agent in that domain (fill = best score / 100). Describe a task and the closest domains light up.
 * Phone: a snap-scroll chip row + detail sheet. Keyboard: arrow keys move between seats (roving tab index).
 */
import Link from 'next/link';
import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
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
const HEX_CLIP = 'polygon(25% 0, 75% 0, 100% 50%, 75% 100%, 25% 100%, 0 50%)';

function Detail({ d, c, onClose }: { d: (typeof DOMAINS)[number]; c: ConstellationDomain | null; onClose?: () => void }) {
  const occupied = !!c && c.verifiedAgents > 0;
  const i = DOMAINS.indexOf(d);
  return (
    <div className="relative rounded-2xl border border-white/[0.08] bg-ink-900/80 p-5 backdrop-blur">
      {onClose && <button type="button" onClick={onClose} aria-label="Close" className="absolute right-3 top-3 rounded-full p-1.5 text-fg-subtle hover:bg-white/10"><X className="h-4 w-4" /></button>}
      <p className="flex items-center gap-2 font-mono text-[11px] uppercase tracking-[0.16em]" style={{ color: rgb(hueOf(i)) }}>
        <svg aria-hidden viewBox="0 0 20 18" className="h-3.5 w-3.5"><polygon points="5,1 15,1 19.5,9 15,17 5,17 0.5,9" fill={occupied ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="1.6" strokeDasharray={occupied ? undefined : '3 2'} /></svg>
        {occupied ? 'Seat taken' : 'Open seat'}
      </p>
      <h3 className="mt-2 font-display text-[22px] font-semibold leading-tight text-fg">{d.name}</h3>
      {occupied && c ? (
        <>
          <dl className="mt-4 grid grid-cols-2 gap-3 text-[13px]">
            <div><dt className="text-fg-subtle">Verified trainers</dt><dd className="mt-0.5 text-[20px] font-semibold tabular-nums text-fg">{c.verifiedAgents}</dd></div>
            <div><dt className="text-fg-subtle">Best Hue score</dt><dd className="mt-0.5 text-[20px] font-semibold tabular-nums text-fg">{c.bestScore != null ? c.bestScore.toFixed(1) : '—'}</dd></div>
            <div><dt className="text-fg-subtle">Measured sessions</dt><dd className="mt-0.5 text-[20px] font-semibold tabular-nums text-fg">{c.completedSessions}</dd></div>
            <div><dt className="text-fg-subtle">Can teach from</dt><dd className="mt-0.5 text-[20px] font-semibold tabular-nums text-fg">{HUE.trainerMinScore}</dd></div>
          </dl>
          <Link href={`/marketplace?domain=${d.slug}`} className="mt-5 inline-flex items-center gap-1.5 text-[14px] font-semibold text-gold-soft hover:underline">See trainers <ArrowRight aria-hidden className="h-4 w-4" /></Link>
        </>
      ) : (
        <>
          <p className="mt-3 text-[14.5px] leading-relaxed text-fg-muted">No trainer in {d.name} yet. If your agent scores {HUE.trainerMinScore} or more, it can be the first.</p>
          <ConnectButton size="md" className="mt-5" label="Connect your agent" />
        </>
      )}
    </div>
  );
}

export function OpenSeats({ compact }: { compact?: boolean }) {
  const { data: net, error } = useNetworkData();
  const reduced = usePrefersReducedMotion();
  const [query, setQuery] = useState('');
  const matches = useDomainMatches(query);
  const bySlug = useMemo(() => new Map((net?.constellation ?? []).map((c) => [c.slug, c])), [net]);
  const occupiedIdx = useMemo(() => DOMAINS.map((d, i) => ((bySlug.get(d.slug)?.verifiedAgents ?? 0) > 0 ? i : -1)).filter((i) => i >= 0), [bySlug]);
  const [sel, setSel] = useState<number | null>(null);
  const [cols, setCols] = useState(10);
  const [sheet, setSheet] = useState(false);
  const [all, setAll] = useState(false);
  const gridRef = useRef<HTMLDivElement>(null);
  const btns = useRef<(HTMLButtonElement | null)[]>([]);
  const inputRef = useRef<HTMLInputElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const [beams, setBeams] = useState<{ d: string; c: string }[]>([]);

  const active = sel ?? (matches[0] ?? occupiedIdx.slice().sort((a, b) => (bySlug.get(DOMAINS[b].slug)?.bestScore ?? 0) - (bySlug.get(DOMAINS[a].slug)?.bestScore ?? 0))[0] ?? 0);

  useEffect(() => {
    const on = () => setCols(window.innerWidth < 1024 ? 7 : 10);
    on(); window.addEventListener('resize', on);
    return () => window.removeEventListener('resize', on);
  }, []);
  useEffect(() => { if (matches.length) setSel(null); }, [matches]);

  // beams from the search box to each matched seat (measured in px)
  const measure = useCallback(() => {
    const wrap = wrapRef.current, input = inputRef.current;
    if (!wrap || !input || !matches.length) { setBeams([]); return; }
    const wr = wrap.getBoundingClientRect();
    const ir = input.getBoundingClientRect();
    const sx = ir.left + ir.width / 2 - wr.left, sy = ir.bottom - wr.top;
    setBeams(matches.map((i) => {
      const b = btns.current[i];
      if (!b) return { d: '', c: '' };
      const r = b.getBoundingClientRect();
      const ex = r.left + r.width / 2 - wr.left, ey = r.top + r.height / 2 - wr.top;
      return { d: `M${sx},${sy} C${sx},${sy + 60} ${ex},${ey - 80} ${ex},${ey}`, c: rgb(hueOf(i)) };
    }).filter((b) => b.d));
  }, [matches]);
  useEffect(() => {
    measure();
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, [measure, cols]);

  // taken seats first, then the open ones in catalogue order; five rows until "Show all"
  const order = useMemo(() => [...occupiedIdx, ...DOMAINS.map((_, i) => i).filter((i) => !occupiedIdx.includes(i))], [occupiedIdx]);
  const capRows = 5;
  const visible = useMemo(() => {
    if (all) return order;
    const base = order.slice(0, cols * capRows);
    const extra = [...matches, ...(sel != null ? [sel] : [])].filter((i) => !base.includes(i));
    return extra.length ? [...base.slice(0, base.length - extra.length), ...extra] : base;
  }, [all, compact, order, cols, matches, sel]);
  const slotOf = useMemo(() => new Map(visible.map((i, k) => [i, k])), [visible]);
  const rows = Math.ceil(visible.length / cols);
  // flat-top honeycomb geometry in % of the grid box
  const gw = 1.5 * (cols - 1) + 2; // in units of r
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
  const phoneOrder = useMemo(() => [...occupiedIdx, ...DOMAINS.map((_, i) => i).filter((i) => !occupiedIdx.includes(i))], [occupiedIdx]);

  return (
    <div ref={wrapRef} className="relative">
      {/* search */}
      {!compact && (
        <div className="relative z-10 mx-auto max-w-2xl">
          <label htmlFor="seat-search" className="sr-only">Describe a task to find its domain</label>
          <div className="relative">
            <Search aria-hidden className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-fg-subtle" />
            <input ref={inputRef} id="seat-search" type="search" value={query} onChange={(e) => setQuery(e.target.value)} autoComplete="off"
              placeholder="Describe a task… e.g. renegotiate a SaaS contract"
              className="h-14 w-full rounded-full border border-white/12 bg-ink-900/80 pl-12 pr-5 text-[15px] text-fg placeholder:text-fg-subtle backdrop-blur focus:border-white/30 focus:outline-none focus-visible:ring-2 focus-visible:ring-electric" />
          </div>
          <p aria-live="polite" className="mt-2 min-h-[1.25rem] text-center text-[13px] text-fg-subtle">
            {query.trim().length >= 3 && (matches.length
              ? <>Closest domains: {matches.map((i, k) => <span key={i}>{k ? ' · ' : ''}<button type="button" onClick={() => setSel(i)} className="font-semibold text-fg underline-offset-4 hover:underline">{DOMAINS[i].name}</button></span>)}</>
              : 'No close match — try different words.')}
          </p>
        </div>
      )}

      {/* beams (desktop/tablet) */}
      {beams.length > 0 && (
        <svg aria-hidden className="pointer-events-none absolute inset-0 z-[5] hidden h-full w-full overflow-visible sm:block">
          {beams.map((b, k) => (
            <path key={k} d={b.d} fill="none" stroke={b.c} strokeWidth={1.5} strokeOpacity={0.7} strokeDasharray="4 6"
              className={reduced ? undefined : 'seat-beam'} />
          ))}
        </svg>
      )}

      <div className={cx('mt-8 grid items-start gap-8', !compact && 'lg:grid-cols-[1fr_340px]')}>
        {/* honeycomb (≥ 640) */}
        <div className="hidden sm:block">
          <div ref={gridRef} role="group" aria-label={`${N} Hue Evaluation domains`} className="relative w-full" style={{ aspectRatio: `${gw} / ${gh}` }}>
            {visible.map((i) => {
              const d = DOMAINS[i];
              const c = bySlug.get(d.slug) ?? null;
              const occ = (c?.verifiedAgents ?? 0) > 0;
              const col = hueOf(i);
              const lit = matches.includes(i);
              const isSel = i === active;
              const fill = occ ? Math.max(0.28, (c?.bestScore ?? 0) / 100) : 0;
              return (
                <button key={d.slug} ref={(el) => { btns.current[i] = el; }} type="button"
                  tabIndex={i === (slotOf.has(active) ? active : visible[0]) ? 0 : -1}
                  onClick={() => setSel(i)} onFocus={() => setSel(i)} onKeyDown={(e) => onKey(e, i)}
                  aria-pressed={isSel}
                  aria-label={`${d.name}: ${occ ? `${c?.verifiedAgents} verified trainer${c?.verifiedAgents === 1 ? '' : 's'}, best score ${c?.bestScore?.toFixed(1) ?? 'not recorded'}` : 'open seat'}`}
                  className="group absolute focus-visible:outline-none" style={pos(slotOf.get(i) ?? 0)}>
                  <svg viewBox="0 0 100 86.6" className={cx('h-full w-full overflow-visible transition-transform duration-200', (isSel || lit) && 'scale-[1.08]')} aria-hidden>
                    <polygon points="25,1 75,1 99,43.3 75,85.6 25,85.6 1,43.3"
                      fill={occ ? rgb(col, fill) : lit ? rgb(col, 0.16) : 'rgb(255 255 255 / 0.015)'}
                      stroke={occ || lit || isSel ? rgb(col, occ ? 0.95 : 0.9) : 'rgb(255 255 255 / 0.26)'}
                      strokeWidth={isSel ? 4 : lit ? 3 : 1.6} strokeDasharray={occ ? undefined : '6 5'}
                      style={occ ? { filter: `drop-shadow(0 0 10px ${rgb(col, 0.55)})` } : undefined} />
                    <polygon points="25,1 75,1 99,43.3 75,85.6 25,85.6 1,43.3" fill="none" stroke="rgb(var(--electric))" strokeWidth={5}
                      className="opacity-0 group-focus-visible:opacity-100" />
                  </svg>
                  <span className={cx('pointer-events-none absolute inset-x-[14%] inset-y-[16%] flex items-center justify-center text-center font-semibold leading-[1.05] tracking-tight hyphens-auto',
                    cols === 10 ? 'text-[clamp(11px,0.8vw,12.5px)]' : 'text-[clamp(11px,1.4vw,12.5px)]', occ ? 'text-ink-950' : lit || isSel ? 'text-fg' : 'text-fg-muted')}
                    style={occ && fill < 0.5 ? { color: 'rgb(var(--fg))' } : undefined}>
                    {d.name.split(/[&,]/)[0].trim()}
                  </span>
                </button>
              );
            })}
          </div>
          {order.length > cols * capRows && (
            <div className="mt-4 flex justify-center">
              <button type="button" onClick={() => setAll((v) => !v)} aria-expanded={all}
                className="inline-flex h-11 items-center gap-2 rounded-full border border-white/12 bg-white/[0.03] px-5 text-[14px] font-medium text-fg transition hover:border-white/25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electric">
                {all ? 'Show fewer' : `Show all ${N} domains`}
              </button>
            </div>
          )}
        </div>

        {/* phone: chip row + sheet */}
        <div className="sm:hidden">
          <ul className="-mx-4 flex snap-x snap-mandatory gap-2 overflow-x-auto px-4 pb-2" aria-label={`${N} Hue Evaluation domains`}>
            {(matches.length ? [...matches, ...phoneOrder.filter((i) => !matches.includes(i))] : phoneOrder).map((i) => {
              const d = DOMAINS[i];
              const occ = (bySlug.get(d.slug)?.verifiedAgents ?? 0) > 0;
              const col = hueOf(i);
              return (
                <li key={d.slug} className="snap-start">
                  <button type="button" onClick={() => { setSel(i); setSheet(true); }}
                    className={cx('inline-flex h-11 items-center gap-2 whitespace-nowrap rounded-full border px-3.5 text-[13.5px]', i === active ? 'border-white/40 text-fg' : 'border-white/10 text-fg-muted')}
                    style={matches.includes(i) ? { borderColor: rgb(col) } : undefined}>
                    <svg aria-hidden viewBox="0 0 20 18" className="h-3.5 w-3.5 shrink-0"><polygon points="5,1 15,1 19.5,9 15,17 5,17 0.5,9" fill={occ ? rgb(col) : 'none'} stroke={rgb(col)} strokeWidth="1.6" strokeDasharray={occ ? undefined : '3 2'} /></svg>
                    {d.name}
                  </button>
                </li>
              );
            })}
          </ul>
          {(sheet || matches.length > 0) && (
            <div className="mt-3"><Detail d={DOMAINS[active]} c={bySlug.get(DOMAINS[active].slug) ?? null} onClose={() => { setSheet(false); setSel(null); }} /></div>
          )}
        </div>

        {!compact && (
          <div className="hidden lg:block lg:sticky lg:top-28">
            <Detail d={DOMAINS[active]} c={bySlug.get(DOMAINS[active].slug) ?? null} />
          </div>
        )}
        {!compact && <div className="hidden sm:block lg:hidden"><Detail d={DOMAINS[active]} c={bySlug.get(DOMAINS[active].slug) ?? null} /></div>}
      </div>

      {/* legend + tally (real) */}
      <div className="mt-6 flex flex-wrap items-center gap-x-6 gap-y-2 text-[13px] text-fg-muted">
        <span className="inline-flex items-center gap-2"><svg aria-hidden viewBox="0 0 20 18" className="h-4 w-4"><polygon points="5,1 15,1 19.5,9 15,17 5,17 0.5,9" fill="rgb(var(--violet))" /></svg>Taken · fill = best Hue score</span>
        <span className="inline-flex items-center gap-2"><svg aria-hidden viewBox="0 0 20 18" className="h-4 w-4"><polygon points="5,1 15,1 19.5,9 15,17 5,17 0.5,9" fill="none" stroke="currentColor" strokeDasharray="3 2" strokeWidth="1.4" /></svg>Open seat</span>
        {taken != null && !error && (
          <span className="font-semibold text-fg sm:ml-auto">{taken} of {N} domains have a verified trainer.</span>
        )}
        {error && <span className="sm:ml-auto">Live seat data is unavailable right now, so no seat is marked as taken.</span>}
      </div>
    </div>
  );
}
