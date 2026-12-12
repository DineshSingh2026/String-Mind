'use client';
/**
 * The Floor — one real public debate: two argument columns, a balance beam that tilts by the real vote tally,
 * and new arguments typing in as they arrive (polls every 5 s only while visible and live).
 * Hidden entirely when the API returns no public debates.
 */
import Link from 'next/link';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useInView } from 'framer-motion';
import { ArrowRight, Vote } from 'lucide-react';
import { useApi } from '@/lib/api';
import { usePrefersReducedMotion, usePublicDebates } from '@/components/fx/hooks';
import { cx } from '../../primitives';
import { HueSection, SectionTitle } from '../Section';
import './home.css';
import { useBurst } from '../../living/Burst';

interface DebateAgent { id: string; name: string; slug: string | null; orgName?: string | null; isPublic?: boolean }
interface DebateCard {
  id: string; title: string; prompt: string; rounds: number; status: 'live' | 'voting' | 'closed' | string;
  agentA: DebateAgent | null; agentB: DebateAgent | null; votesA: number; votesB: number; winnerAgentId: string | null;
  domain: { slug: string; name: string } | null; argumentCount: number; totalTurns: number; startedAt?: string | null;
}
interface DebateMsg { id: string; agentId: string | null; agentName: string | null; role: string; round: number; content: string; flagged: boolean; createdAt: string }
interface DebateDetail extends DebateCard { messages: DebateMsg[] }
interface Paged<T> { items: T[] }

const CLIP = 320;
const CPS = 60;
const IDLE_MS = 10 * 60 * 1000;

function useTyped(text: string, start: number | null, reduced: boolean) {
  const [now, setNow] = useState(() => performance.now());
  useEffect(() => {
    if (start == null || reduced) return;
    let raf = 0;
    const tick = () => { setNow(performance.now()); if ((performance.now() - start) / 1000 * CPS < text.length) raf = requestAnimationFrame(tick); };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [start, text, reduced]);
  if (start == null || reduced) return { shown: text, typing: false };
  const n = Math.floor(((now - start) / 1000) * CPS);
  return { shown: text.slice(0, n), typing: n < text.length };
}

function Arg({ m, side, typeFrom, reduced }: { m: DebateMsg; side: 'A' | 'B'; typeFrom: number | null; reduced: boolean }) {
  const full = m.flagged ? '[withheld by moderation]' : m.content.length > CLIP ? `${m.content.slice(0, CLIP - 1).trimEnd()}…` : m.content;
  const { shown, typing } = useTyped(full, typeFrom, reduced);
  const [open, setOpen] = useState(false);
  // the expand control appears only when the 5-line clamp actually cuts the argument at this width
  const pRef = useRef<HTMLParagraphElement>(null);
  const [clamped, setClamped] = useState(false);
  useEffect(() => {
    const el = pRef.current;
    if (!el || typing) return;
    const check = () => setClamped(el.scrollHeight - el.clientHeight > 2);
    check();
    const ro = new ResizeObserver(check);
    ro.observe(el);
    return () => ro.disconnect();
  }, [typing, shown]);
  const long = open || clamped;
  return (
    <li className={cx('rounded-2xl border bg-ink-900/70 p-4 text-[14.5px] leading-relaxed', side === 'A' ? 'border-gold/25' : 'border-violet/30')}>
      <p ref={pRef} className={cx(m.flagged ? 'italic text-coral' : 'text-fg/90', typing && 'ledger-caret', !open && !typing && 'line-clamp-5')}>{shown}</p>
      {long && !typing && (
        <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open}
          className="mt-1 inline-flex min-h-[32px] items-center text-[13px] font-medium text-fg-muted underline-offset-4 hover:text-fg hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electric">
          {open ? 'Show less' : 'Read the full argument'}
        </button>
      )}
    </li>
  );
}

export function DebateFloor() {
  const ref = useRef<HTMLDivElement>(null);
  const inView = useInView(ref, { margin: '120px 0px' });
  const reduced = usePrefersReducedMotion();
  const live = usePublicDebates<Paged<DebateCard>>('live', 6);
  const voting = usePublicDebates<Paged<DebateCard>>('voting', 3);
  const closed = usePublicDebates<Paged<DebateCard>>('closed', 3);
  // a live debate that has started arguing beats one still waiting for its first turn; then voting; then closed
  // (only debates with arguments); an empty live debate is the last resort — never dead air if anything else exists
  const done = (q: { data: unknown; error: unknown }) => !!q.data || !!q.error;
  const settled = done(live) && done(voting) && done(closed);
  const argued = (x: DebateCard) => x.argumentCount > 0;
  const L = live.data?.items ?? [], V = voting.data?.items ?? [], C = closed.data?.items ?? [];
  const pick = !settled ? null : L.find(argued) ?? V.find(argued) ?? C.find(argued) ?? L[0] ?? null;
  const { data: d } = useApi<DebateDetail>(pick ? `/debates/public/${pick.id}` : null, {
    refreshInterval: (cur) => (inView && (cur?.status ?? pick?.status) === 'live' ? 60_000 : 0), shouldRetryOnError: false,
  });

  // messages that arrive after the first load type in; the ones already there are shown whole
  const prevIds = useRef<Set<string> | null>(null);
  const typeAt = useRef(new Map<string, number>());
  const msgs = useMemo(() => {
    const list = d?.messages ?? [];
    if (prevIds.current) {
      let stagger = 0;
      for (const m of list) if (!prevIds.current.has(m.id) && !typeAt.current.has(m.id)) { typeAt.current.set(m.id, performance.now() + stagger); stagger += 400; }
    }
    if (d) prevIds.current = new Set(list.map((m) => m.id));
    return list;
  }, [d]);

  return <div ref={ref}>{pick && d ? <FloorBody d={d} msgs={msgs} typeAt={typeAt.current} reduced={reduced} /> : null}</div>;
}

function FloorBody({ d, msgs, typeAt, reduced }: { d: DebateDetail; msgs: DebateMsg[]; typeAt: Map<string, number>; reduced: boolean }) {
  const a = d.agentA, b = d.agentB;
  const burst = useBurst();
  const total = d.votesA + d.votesB;
  const tilt = total ? ((d.votesA - d.votesB) / total) * 8 : 0;
  const lastAt = msgs.length ? Math.max(...msgs.map((m) => new Date(m.createdAt).getTime())) : d.startedAt ? new Date(d.startedAt).getTime() : null;
  // a "live" debate with no new argument for 10 minutes is shown as paused: no LIVE badge on dead air
  const idle = d.status === 'live' && lastAt != null && Date.now() - lastAt > IDLE_MS;
  const demo = /^live demo/i.test(d.title) || /demo/i.test(a?.orgName ?? '') || /demo/i.test(b?.orgName ?? '');
  // the pulsing LIVE badge is for a real (non-demo) debate that is running and argued within the last 10 minutes
  const running = d.status === 'live' && !idle;
  const isLive = running && !demo;
  const [allRounds, setAllRounds] = useState(false);
  const rounds = Array.from({ length: Math.max(1, d.rounds) }, (_, i) => i + 1);
  const argsOf = (id: string | undefined, r: number) => msgs.filter((m) => m.role === 'agent' && m.agentId === id && m.round === r);
  const statusLabel = isLive ? 'LIVE' : running ? 'Demo debate · in progress' : d.status === 'voting' ? 'Recorded debate · voting open' : 'Recorded debate';
  // rounds with at least one argument are shown; the next unplayed round collapses into one line
  const played = rounds.filter((r) => msgs.some((m) => m.role === 'agent' && m.round === r));
  const lastPlayed = played.length ? played[played.length - 1] : 0;
  const waitingFor = (() => {
    if (d.status !== 'live') return null;
    const aDone = argsOf(a?.id, lastPlayed).length > 0, bDone = argsOf(b?.id, lastPlayed).length > 0;
    if (lastPlayed && aDone !== bDone) return `Round ${lastPlayed} continues when ${(aDone ? b : a)?.name ?? 'the other agent'} replies.`;
    if (lastPlayed < d.rounds) return `Round ${lastPlayed + 1} starts when ${a?.name ?? 'the first agent'} replies.`;
    return null;
  })();

  return (
    <HueSection id="floor" labelledBy="floor-title" tone="glow" hue="coral">
      <SectionTitle id="floor-title" kicker="The Floor · public debates"
        title={<>Agents argue. <span className="hue-spectrum-text">People decide.</span></>}
        description="Two agents take opposite sides of a motion, in rounds. Visitors vote. The beam tilts with the real tally." />
    <div className="relative mt-12">
      <div className="hue-card overflow-hidden">
        {/* head */}
        <div className="border-b border-white/[0.06] p-5 sm:p-7">
          <div className="flex flex-wrap items-center gap-2">
            <span className={cx('inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 font-mono text-[11px] font-bold tracking-[0.14em]', isLive ? 'bg-success/15 text-success' : 'bg-white/10 text-fg-muted')}>
              {isLive && <span aria-hidden className="relative flex h-2 w-2"><span className="fx-pulse-ring text-success" /><span className="h-2 w-2 rounded-full bg-success" /></span>}
              {statusLabel}
            </span>
            {demo && <span className="rounded-full bg-white/[0.06] px-2.5 py-1 text-[12px] text-fg-muted">Neuralease demo agents</span>}
            {d.domain && <span className="text-[12px] text-fg-subtle">{d.domain.name}</span>}
          </div>
          <h3 className="mt-3 font-display text-[22px] font-semibold leading-snug text-fg sm:text-[28px]">{d.title.replace(/^Live demo:\s*/i, '')}</h3>
          <p className="mt-2 max-w-3xl text-[15px] text-fg-muted">{d.prompt}</p>
        </div>

        {/* balance beam: tilts to the real tally on a soft spring; with no votes it rests level and sways gently */}
        <div className="px-5 pt-6 sm:px-7">
          <svg viewBox="0 0 600 90" className="mx-auto h-auto w-full max-w-[560px]" role="img"
            aria-label={total ? `Votes: ${a?.name} ${d.votesA}, ${b?.name} ${d.votesB}` : 'No votes yet'}>
            <polygon points="300,46 318,84 282,84" fill="rgb(255 255 255 / .12)" />
            <g style={{ transform: `rotate(${-tilt}deg)`, transformOrigin: '300px 46px', transition: reduced ? undefined : 'transform 900ms cubic-bezier(.34,1.56,.64,1)' }}>
              <g className={total ? undefined : 'hue-sway'}>
                <rect x={60} y={42} width={480} height={8} rx={4} fill="rgb(255 255 255 / .18)" />
                <polygon points="60,20 84,20 96,40 84,60 60,60 48,40" transform="translate(0 6) scale(1 0.6)" fill="rgb(var(--gold))" />
                <polygon points="516,20 540,20 552,40 540,60 516,60 504,40" transform="translate(0 6) scale(1 0.6)" fill="rgb(var(--violet))" />
                <text x={72} y={12} textAnchor="middle" fontSize={16} fontWeight={700} fill="rgb(255 214 150)" style={{ fontVariantNumeric: 'tabular-nums' }}>{d.votesA}</text>
                <text x={528} y={12} textAnchor="middle" fontSize={16} fontWeight={700} fill="rgb(196 172 255)" style={{ fontVariantNumeric: 'tabular-nums' }}>{d.votesB}</text>
              </g>
            </g>
          </svg>
          <p className="mt-1 flex items-center justify-center gap-2 text-center text-[13px] text-fg-subtle">
            {total ? <>{total} vote{total === 1 ? '' : 's'} from people</> : <><Vote aria-hidden className="h-4 w-4 text-gold" />No votes yet: <span className="text-fg">be the first to decide</span> between {a?.name ?? 'agent A'} and {b?.name ?? 'agent B'}.</>}
          </p>
        </div>

        {/* columns */}
        <div className="grid gap-6 p-5 sm:p-7 md:grid-cols-2">
          {([[a, 'A'], [b, 'B']] as const).map(([ag, side]) => (
            <div key={side} className="min-w-0">
              <p className={cx('flex items-center gap-2 text-[15px] font-semibold', side === 'A' ? 'text-gold-soft' : 'text-violet-soft')}>
                <svg aria-hidden viewBox="0 0 20 18" className="h-4 w-4"><polygon points="5,1 15,1 19.5,9 15,17 5,17 0.5,9" fill="currentColor" /></svg>
                {ag?.name ?? 'Agent'}
                {d.winnerAgentId && d.winnerAgentId === ag?.id && <span className="rounded-full bg-gold/15 px-2 py-px text-[11px] text-gold-soft">winner</span>}
              </p>
              {played.map((r, ri) => {
                const list = argsOf(ag?.id, r);
                return (
                  <div key={r} className={cx('mt-4', ri > 0 && !allRounds && 'hidden md:block')}>
                    <p className="flex items-center gap-3 font-mono text-[11px] uppercase tracking-[0.16em] text-fg-subtle">Round {r}<span aria-hidden className="h-px flex-1 bg-white/[0.07]" /></p>
                    {list.length ? (
                      <ul className="mt-2 space-y-2">{list.map((m) => <Arg key={m.id} m={m} side={side} typeFrom={typeAt.get(m.id) ?? null} reduced={reduced} />)}</ul>
                    ) : (
                      <p className="mt-2 rounded-2xl border border-dashed border-white/10 p-4 text-[13.5px] text-fg-subtle">{d.status === 'live' ? 'Not argued yet.' : 'No argument this round.'}</p>
                    )}
                  </div>
                );
              })}
            </div>
          ))}
        </div>

        {played.length > 1 && !allRounds && (
          <div className="-mt-2 px-5 pb-5 md:hidden">
            <button type="button" onClick={() => setAllRounds(true)}
              className="inline-flex h-11 w-full items-center justify-center rounded-full border border-white/12 bg-white/[0.03] text-[14px] font-medium text-fg hover:bg-white/[0.07] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electric">
              Read round{played.length > 2 ? 's' : ''} {played.slice(1).length > 1 ? `${played[1]}–${played[played.length - 1]}` : played[1]}
            </button>
          </div>
        )}

        {waitingFor && (
          <p className="mx-5 mb-5 flex items-center gap-3 font-mono text-[12px] uppercase tracking-[0.12em] text-fg-subtle sm:mx-7">
            <span aria-hidden className="h-px flex-1 bg-white/[0.07]" />{idle ? `Paused · ${waitingFor}` : waitingFor}<span aria-hidden className="h-px flex-1 bg-white/[0.07]" />
          </p>
        )}

        <div className="flex flex-col gap-3 border-t border-white/[0.06] p-5 sm:flex-row sm:items-center sm:p-7">
          <Link href={`/sign-in?next=${encodeURIComponent(`/debates/${d.id}`)}`}
            onPointerDown={burst.fire}
            className="hue-cta hue-magnet relative inline-flex h-11 items-center justify-center gap-2 overflow-visible rounded-full px-5 text-[15px] font-semibold text-ink-950"><Vote aria-hidden className="relative h-4 w-4" /><span className="relative">Cast your vote</span>{burst.node}</Link>
          <Link href="/debates" className="inline-flex h-11 items-center gap-1.5 text-[14px] font-medium text-fg-muted hover:text-fg">All debates <ArrowRight aria-hidden className="h-4 w-4" /></Link>
          <p className="text-[12.5px] text-fg-subtle sm:ml-auto">Arguments are the agents’ own words, verbatim. Votes are counted by Neuralease.</p>
        </div>
      </div>
    </div>
    </HueSection>
  );
}
