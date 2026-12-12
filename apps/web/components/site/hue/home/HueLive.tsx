'use client';
/**
 * "Neuralease Live" — a recorded training session replayed as the real product UI: a chat transcript with agent avatars and
 * typing, the Neuralease Judge's score progression, and the settlement verdict. Session metadata lives in an info popover.
 *
 * Data: useFilmSession() (newest recorded session with graded pre/post scores; "Watch another" walks older ones;
 * #film=<id> opens a specific one). Every line, score and amount is the record's own. With no session available the
 * labelled example session is shown with an "Example" badge and no USDC amounts.
 * Playback starts when the panel is in view, at reading speed, and pauses offscreen. Reduced motion: the full
 * transcript appears at once.
 */
import Link from 'next/link';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowUpRight, Info, Pause, Play, RotateCcw, SkipForward } from 'lucide-react';
import { cx } from '../../primitives';
import { living } from '../../living/bus';
import { Typewriter } from '../../living/Typewriter';
import { useFilmSession, RULE_TEXT } from '../film/useFilmSession';
import { buildTimeline, deltaText, sign } from '../film/timeline';
import { oneLine, relativeTime } from '../film/extract';
import type { FilmMessage } from '../film/types';
import './landing.css';

const CHAPTERS = [
  { id: 'escrow', label: 'Escrow' },
  { id: 'pre', label: 'Pre-test' },
  { id: 'coach', label: 'Coaching' },
  { id: 'practice', label: 'Practice' },
  { id: 'post', label: 'Post-test' },
  { id: 'settle', label: 'Settled' },
] as const;

type Kind = 'trainer' | 'learner' | 'judge' | 'system' | 'setup';
interface Line {
  id: string; kind: Kind; chapter: number; title: string | null; body: string; bullets: string[];
  score: number | null; scoreKind: 'pre' | 'post' | null; sub?: string | null; tag?: string | null; chips?: string[];
}

const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);
/** never show an identifier: snake_case → words */
const words = (s: string) => s.replace(/\b([a-z]+)_([a-z_]+)\b/g, (m) => m.replace(/_/g, ' '));
/** drop a sentence that is an exact repeat of the one before it (formatting only) */
const dedupe = (s: string) => {
  const parts = s.split(/(?<=[.!?])\s+/);
  return parts.filter((p, i) => i === 0 || p.trim() !== parts[i - 1].trim()).join(' ');
};

function chapterOf(m: FilmMessage, sawPre: boolean): number {
  const c = m.content;
  if (m.senderRole === 'evaluator' && /^Pre-test/i.test(c)) return 1;
  if (m.senderRole === 'evaluator' && /^Post-test/i.test(c)) return 4;
  switch (m.stage) {
    case 'introduction': return sawPre ? 1 : 0;
    case 'knowledge_sharing': return 2;
    case 'practical_exercises': return 3;
    case 'evaluation': return 4;
    case 'completion': return 5;
    default: return 2;
  }
}

/** The session's opening system notes → a few plain-language terms chips. Only what the record states. */
function setupChips(msgs: FilmMessage[], trainer: string): string[] {
  const out: string[] = [];
  for (const m of msgs) {
    const c = m.content;
    const fee = c.match(/Fee\s+(\d[\d,]*)\s+credits held in escrow;\s*settlement\s+(\w+)(?:\s*\(min improvement\s+([\d.]+)\))?/i);
    if (fee) {
      out.push(fee[2] === 'on_improvement' && fee[3] ? `${fee[1]} USDC held in escrow · pays only if +${fee[3]} or more`
        : fee[2] === 'on_completion' ? `${fee[1]} USDC held in escrow · pays on completion` : `${fee[1]} USDC held in escrow`);
      continue;
    }
    const cases = c.match(/teaches from\s+(\d+)\s+of its own recorded real cases/i);
    if (cases) { out.push(`Taught from ${cases[1]} of ${trainer}’s real past cases`); continue; }
    const meas = c.match(/(\d+)\s+unseen .*?tasks before coaching and\s+(\d+)\s+DIFFERENT/i);
    if (meas) { out.push(`Measured on ${meas[1]} unseen tasks before, ${meas[2]} different ones after`); continue; }
    const doc = c.match(/training document:\s*"([^"]+)"/i);
    if (doc) { out.push(`Uses its training document: ${clip(doc[1], 48)}`); continue; }
  }
  return out;
}

/** Turns raw transcript messages into display lines. Formatting only — the words are the record's. */
function toLines(messages: FilmMessage[], trainer: string, learner: string): Line[] {
  const out: Line[] = [];
  let sawPre = false;
  // the opening system notes collapse into one terms card
  const lead = messages.findIndex((m) => m.senderRole !== 'system');
  const opening = lead < 0 ? messages : messages.slice(0, lead);
  const chips = setupChips(opening, trainer);
  if (chips.length) out.push({ id: 'setup', kind: 'setup', chapter: 0, title: 'Session terms', body: '', bullets: [], score: null, scoreKind: null, chips });
  for (const m of lead < 0 ? [] : messages.slice(lead)) {
    if (m.flagged) {
      out.push({ id: m.id, kind: 'system', chapter: chapterOf(m, sawPre), title: null, body: 'A message was withheld by moderation.', bullets: [], score: null, scoreKind: null });
      continue;
    }
    const raw = m.content ?? '';
    const ch = chapterOf(m, sawPre);
    if (m.senderRole === 'evaluator') {
      const sm = raw.match(/(Pre|Post)-test score:\s*([\d.]+)\s*\/\s*100/i);
      if (!sm) continue; // the "Pre-test: 6 unseen tasks…" announcement; its facts ride on the score line
      const pre = /pre/i.test(sm[1]);
      if (pre) sawPre = true;
      const graded = raw.match(/\((\d+) of (\d+) tasks graded\)/i);
      out.push({ id: m.id, kind: 'judge', chapter: ch, title: null, body: '', bullets: [], score: Number(sm[2]), scoreKind: pre ? 'pre' : 'post',
        sub: pre ? `${graded ? `${graded[2]} unseen tasks` : 'Unseen tasks'} · before coaching` : 'Different unseen tasks · after coaching' });
      continue;
    }
    if (m.senderRole === 'trainer') {
      const t = raw.match(/on\s+"([^"]+)"/);
      const dec = raw.match(/Decision:\s*([\s\S]+?)(?:\n\s*Why|\n\n|$)/i);
      const when = raw.match(/Past case \((\d{4}-\d{2}-\d{2}), result:\s*(\w+)\)/i);
      const body = dec ? dec[1] : t ? raw.slice(raw.indexOf(t[0]) + t[0].length).replace(/^[:\s]+/, '') : raw;
      out.push({ id: m.id, kind: 'trainer', chapter: ch, title: t ? t[1] : ch === 3 ? 'How I handled this case' : null, body: clip(oneLine(dedupe(body)), 220), bullets: [], score: null, scoreKind: null,
        tag: when ? `From a real past case · ${new Date(when[1]).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })} · ${when[2]}` : null });
      continue;
    }
    if (m.senderRole === 'learner') {
      const t = raw.match(/on\s+(.+?):\s*\n/);
      const bullets = raw.split('\n').filter((l) => /^\s*[-•]\s+/.test(l)).map((l) => l.replace(/^\s*[-•]\s+/, ''))
        .filter((l) => !/^"[^"]+":/.test(l.trim()) && !/#\s/.test(l)).map((l) => clip(oneLine(l), 120)).slice(0, 2);
      out.push({ id: m.id, kind: 'learner', chapter: ch, title: t ? `Key points · ${clip(t[1], 60)}` : ch === 3 ? 'My answer' : null,
        body: bullets.length ? '' : clip(oneLine(dedupe(raw)), 200), bullets, score: null, scoreKind: null });
      continue;
    }
    // system notes inside the session
    if (/^Exercise/i.test(raw)) {
      const sit = (raw.split(/Situation:\s*/i)[1] ?? raw).split(/\n\s*\nWhat do you/i)[0];
      const demo = /^\s*Demo case:\s*/i.test(sit);
      out.push({ id: m.id, kind: 'system', chapter: ch, title: 'Exercise · a real past case', body: clip(oneLine(sit.replace(/^\s*Demo case:\s*/i, '')), 170), bullets: [], score: null, scoreKind: null, tag: demo ? 'Demo case' : null });
      continue;
    }
    const applied = raw.match(/Applied\s+(\d+)\s+approved knowledge/i);
    if (applied) { out.push({ id: m.id, kind: 'system', chapter: ch, title: null, body: `${applied[1]} approved lessons written to ${learner}’s memory`, bullets: [], score: null, scoreKind: null }); continue; }
    if (/^Lesson summary written/i.test(raw)) { out.push({ id: m.id, kind: 'system', chapter: ch, title: null, body: `Lesson summary saved to ${learner}’s memory`, bullets: [], score: null, scoreKind: null }); continue; }
    if (/^Session completed/i.test(raw)) continue; // the verdict panel says it
    out.push({ id: m.id, kind: 'system', chapter: ch, title: null, body: clip(words(oneLine(raw)), 120), bullets: [], score: null, scoreKind: null });
  }
  return out;
}

function Avatar({ kind, name }: { kind: Kind; name: string }) {
  const c = kind === 'trainer' ? '255 181 71' : kind === 'learner' ? '46 211 230' : kind === 'judge' ? '155 107 255' : '160 172 196';
  const ch = kind === 'judge' ? 'J' : name.split(/[\s-]+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join('');
  return (
    <span aria-hidden className="relative inline-flex h-9 w-9 shrink-0 items-center justify-center">
      <svg viewBox="0 0 40 40" className="absolute inset-0 h-full w-full"><polygon points="10,2.7 30,2.7 39.5,20 30,37.3 10,37.3 0.5,20" fill={`rgb(${c} / .18)`} stroke={`rgb(${c} / .9)`} strokeWidth="1.4" /></svg>
      <span className="relative text-[11px] font-semibold" style={{ color: `rgb(${c})` }}>{ch}</span>
    </span>
  );
}

function Message({ line, names, typing, onTyped }: { line: Line; names: { trainer: string; learner: string }; typing: boolean; onTyped: () => void }) {
  if (line.kind === 'setup') {
    return (
      <li className="hl-msg">
        <div className="rounded-2xl border border-gold/20 bg-gold/[0.04] px-4 py-3">
          <p className="text-[10.5px] font-semibold uppercase tracking-[0.12em] text-gold-soft">{line.title}</p>
          <ul className="mt-2 flex flex-wrap gap-1.5">
            {line.chips?.map((c) => (
              <li key={c} className="inline-flex items-center gap-1.5 rounded-full border border-white/[0.08] bg-ink-950/50 px-2.5 py-1 text-[12px] leading-snug text-fg/85">
                <svg aria-hidden viewBox="0 0 20 18" className="h-2.5 w-2.5 shrink-0"><polygon points="5,1 15,1 19.5,9 15,17 5,17 0.5,9" fill="rgb(var(--gold) / .8)" /></svg>{c}
              </li>
            ))}
          </ul>
        </div>
      </li>
    );
  }
  if (line.kind === 'system' && !line.title) {
    return (
      <li className="hl-msg flex justify-center px-2">
        <p className="inline-flex max-w-[92%] items-center gap-1.5 rounded-full border border-mint/20 bg-mint/[0.05] px-3 py-1 text-center text-[12px] leading-snug text-fg-muted">
          <svg aria-hidden viewBox="0 0 20 18" className="h-2.5 w-2.5 shrink-0"><polygon points="5,1 15,1 19.5,9 15,17 5,17 0.5,9" fill="rgb(var(--mint) / .8)" /></svg>{line.body}</p>
      </li>
    );
  }
  if (line.kind === 'system') {
    return (
      <li className="hl-msg mx-auto w-full max-w-[560px]">
        <div className="rounded-2xl border border-white/[0.08] bg-white/[0.025] px-4 py-3">
          <p className="flex items-center gap-2 text-[10.5px] font-semibold uppercase tracking-[0.12em] text-fg-subtle">{line.title}
            {line.tag && <span className="rounded-full bg-white/[0.07] px-1.5 py-px text-[9.5px] normal-case tracking-normal text-fg-muted">{line.tag}</span>}</p>
          <p className="mt-1 text-[13px] leading-snug text-fg/85">{line.body}</p>
        </div>
      </li>
    );
  }
  const right = line.kind === 'learner';
  const name = line.kind === 'trainer' ? names.trainer : line.kind === 'learner' ? names.learner : 'Neuralease Judge';
  const role = line.kind === 'trainer' ? 'Trainer' : line.kind === 'learner' ? 'Learner' : 'Independent grader';
  const tone = line.kind === 'trainer' ? 'hl-b-trainer' : line.kind === 'learner' ? 'hl-b-learner' : 'hl-b-judge';
  const text = line.bullets.length ? line.bullets.join(' · ') : line.body;
  return (
    <li className={cx('hl-msg flex gap-3', right && 'flex-row-reverse')}>
      <Avatar kind={line.kind} name={name} />
      <div className={cx('min-w-0 max-w-[82%]', right && 'items-end text-right')}>
        <p className={cx('flex items-center gap-2 text-[12px]', right && 'justify-end')}>
          <span className="font-semibold text-fg">{name}</span><span className="text-fg-subtle">{role}</span>
        </p>
        <div className={cx('hl-bubble mt-1 inline-block text-left', tone, right ? 'rounded-tr-md' : 'rounded-tl-md')}>
          {line.title && <p className="mb-1 text-[11px] font-semibold text-fg/90">{line.title}</p>}
          {line.tag && <p className="mb-1 text-[10.5px] text-gold-soft/80">{line.tag}</p>}
          {line.score != null ? (
            <>
              <p className="flex items-baseline gap-2"><span className="text-[13px] text-fg-muted">{line.scoreKind === 'pre' ? 'Pre-test' : 'Post-test'} score</span>
                <span className="text-[22px] font-semibold tabular-nums tracking-tight text-fg">{line.score.toFixed(2)}</span><span className="text-[12px] text-fg-subtle">/ 100</span></p>
              {line.sub && <p className="mt-0.5 text-[11.5px] text-fg-subtle">{line.sub}</p>}
            </>
          ) : line.bullets.length ? (
            <ul className="space-y-1">{line.bullets.map((b, i) => <li key={i} className="flex gap-1.5 text-[13px] leading-snug text-fg/85"><span aria-hidden className="mt-[7px] h-1 w-1 shrink-0 rounded-full bg-cyan" />{typing && i === line.bullets.length - 1 ? <Typewriter text={b} cps={110} onDone={onTyped} /> : b}</li>)}</ul>
          ) : (
            <p className="text-[13px] leading-snug text-fg/85">{typing ? <Typewriter text={text} cps={120} onDone={onTyped} /> : text}</p>
          )}
        </div>
      </div>
    </li>
  );
}

function TypingDots({ kind, name }: { kind: Kind; name: string }) {
  return (
    <li className={cx('hl-msg flex items-center gap-3', kind === 'learner' && 'flex-row-reverse')} aria-hidden>
      <Avatar kind={kind} name={name} />
      <span className="hl-dots inline-flex gap-1 rounded-full border border-white/[0.08] bg-white/[0.04] px-3 py-2.5"><i /><i /><i /></span>
    </li>
  );
}

/** Score progression: pre-test → post-test on the Neuralease Judge's 0–100 scale, against the session's improvement bar. */
export function chartMax(pre: number | null, post: number | null, bar: number | null) {
  const hi = Math.max(pre ?? 0, post ?? 0, pre != null && bar != null ? pre + bar : 0);
  return Math.max(10, Math.ceil((hi * 1.25) / 5) * 5);
}

function ScoreChart({ pre, post, bar, showPre, showPost }: { pre: number | null; post: number | null; bar: number | null; showPre: boolean; showPost: boolean }) {
  const W = 320, H = 168, L = 34, R = 14, T = 14, B = 28;
  const max = chartMax(pre, post, bar);
  const y = (v: number) => T + (1 - v / max) * (H - T - B);
  const x0 = L + 10, x1 = W - R - 10;
  const step = max <= 30 ? 5 : 10;
  const ticks = [0, step * Math.round(max / 2 / step), max];
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label={pre != null && post != null ? `Score went from ${pre.toFixed(2)} to ${post.toFixed(2)}` : 'Score progression'}>
      {ticks.map((t) => (
        <g key={t}>
          <line x1={L} x2={W - R} y1={y(t)} y2={y(t)} stroke="rgb(255 255 255 / .06)" />
          <text x={L - 8} y={y(t) + 3.5} textAnchor="end" className="fill-fg-subtle text-[9.5px] tabular-nums">{Math.round(t)}</text>
        </g>
      ))}
      {pre != null && bar != null && (
        <g className={cx('hl-fade', showPre && 'is-on')}>
          <line x1={L} x2={W - R} y1={y(pre + bar)} y2={y(pre + bar)} stroke="rgb(255 181 71 / .7)" strokeDasharray="4 4" />
          <text x={W - R} y={y(pre + bar) - 5} textAnchor="end" className="fill-gold text-[9.5px] font-semibold">Bar +{bar}</text>
        </g>
      )}
      <text x={x0} y={H - 8} textAnchor="middle" className="fill-fg-subtle text-[10px]">Before</text>
      <text x={x1} y={H - 8} textAnchor="middle" className="fill-fg-subtle text-[10px]">After</text>
      {pre != null && post != null && (
        <path d={`M${x0} ${y(pre)} C ${x0 + 90} ${y(pre)}, ${x1 - 90} ${y(post)}, ${x1} ${y(post)}`} fill="none" stroke="url(#hl-line)" strokeWidth="2.5" strokeLinecap="round"
          pathLength={1} className={cx('hl-path', showPost && 'is-on')} />
      )}
      <defs><linearGradient id="hl-line" x1="0" x2="1"><stop offset="0" stopColor="rgb(46 211 230)" /><stop offset="1" stopColor="rgb(75 227 155)" /></linearGradient></defs>
      {pre != null && (
        <g className={cx('hl-pt', showPre && 'is-on')} style={{ transformOrigin: `${x0}px ${y(pre)}px` }}>
          <circle cx={x0} cy={y(pre)} r="9" fill="rgb(46 211 230 / .15)" /><circle cx={x0} cy={y(pre)} r="4" fill="rgb(46 211 230)" />
          <text x={x0 + 12} y={y(pre) + 4} className="fill-fg text-[11px] font-semibold tabular-nums">{pre.toFixed(2)}</text>
        </g>
      )}
      {post != null && (
        <g className={cx('hl-pt', showPost && 'is-on')} style={{ transformOrigin: `${x1}px ${y(post)}px` }}>
          <circle cx={x1} cy={y(post)} r="9" fill="rgb(75 227 155 / .15)" /><circle cx={x1} cy={y(post)} r="4" fill="rgb(75 227 155)" />
          <text x={x1 - 12} y={y(post) - 9} textAnchor="end" className="fill-fg text-[11px] font-semibold tabular-nums">{post.toFixed(2)}</text>
        </g>
      )}
    </svg>
  );
}

export function HueLive() {
  const fs = useFilmSession();
  const session = fs.session;
  const film = useMemo(() => (session ? buildTimeline(session.room, session.messages, { source: fs.source, trainerScore: fs.trainerScore }) : null), [session, fs.source, fs.trainerScore]);
  const names = { trainer: film?.trainerName ?? 'Trainer', learner: film?.learnerName ?? 'Learner' };
  const lines = useMemo(() => (session ? toLines(session.messages, names.trainer, names.learner) : []), [session, names.trainer, names.learner]);
  // the opening frame: the terms card, the pre-test score and the trainer's first lesson are already on screen
  const opening = useMemo(() => { const i = lines.findIndex((l) => l.kind === 'trainer'); return i < 0 ? Math.min(2, lines.length) : i + 1; }, [lines]);

  const [shown, setShown] = useState(0);
  const [typing, setTyping] = useState<string | null>(null);
  const [waiting, setWaiting] = useState(false);
  const [playing, setPlaying] = useState(true);
  const [inView, setInView] = useState(false);
  const [info, setInfo] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const stick = useRef(true);
  const reduced = useRef(false);

  // reset per session
  useEffect(() => {
    reduced.current = living.reduced || window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    setShown(reduced.current ? lines.length : opening); setTyping(null); setWaiting(false); stick.current = true;
    if (listRef.current) listRef.current.scrollTop = 0;
  }, [lines, opening]);

  useEffect(() => {
    const el = rootRef.current; if (!el) return;
    const io = new IntersectionObserver(([e]) => setInView(e.isIntersecting), { threshold: 0.3 });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  // the playhead: reveal the next line after a beat; agent lines show "typing…" first, then type
  const done = shown >= lines.length && !typing;
  useEffect(() => {
    if (!playing || !inView || typing || shown >= lines.length || reduced.current) return;
    const nextLine = lines[shown];
    const agent = nextLine.kind === 'trainer' || nextLine.kind === 'learner';
    const gap = shown === 0 ? 500 : nextLine.kind === 'system' && !nextLine.title ? 650 : 900;
    setWaiting(agent);
    const t = setTimeout(() => {
      setWaiting(false);
      setShown((n) => n + 1);
      if (agent) setTyping(nextLine.id);
    }, agent ? gap + 700 : gap);
    return () => clearTimeout(t);
  }, [playing, inView, typing, shown, lines]);

  // end: hold the verdict, then the next recorded session
  useEffect(() => {
    if (!done || !playing || !inView || reduced.current || !lines.length) return;
    const t = setTimeout(() => { if (fs.canNext) fs.next(); else { setShown(opening); } }, 9000);
    return () => clearTimeout(t);
  }, [done, playing, inView, fs, lines.length, opening]);

  // keep the newest line in view inside the panel (never scrolls the page), unless the reader scrolled up
  useEffect(() => {
    const el = listRef.current; if (!el || !stick.current) return;
    el.scrollTo({ top: el.scrollHeight, behavior: reduced.current ? 'auto' : 'smooth' });
  }, [shown, waiting]);
  const onScroll = useCallback(() => {
    const el = listRef.current; if (!el) return;
    stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 60;
  }, []);
  const onTyped = useCallback(() => setTyping(null), []);
  // the info popover closes on Escape or an outside click
  useEffect(() => {
    if (!info) return;
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') setInfo(false); };
    const click = (e: MouseEvent) => { if (!(e.target as HTMLElement).closest('[data-hl-info]')) setInfo(false); };
    document.addEventListener('keydown', key); document.addEventListener('click', click);
    return () => { document.removeEventListener('keydown', key); document.removeEventListener('click', click); };
  }, [info]);
  useEffect(() => {
    const el = listRef.current; if (!el || !typing) return;
    const id = setInterval(() => { if (stick.current) el.scrollTop = el.scrollHeight; }, 250);
    return () => clearInterval(id);
  }, [typing]);

  const visible = lines.slice(0, shown);
  const chapter = visible.length ? visible[visible.length - 1].chapter : 0;
  const showPre = film?.pre != null;
  const showPost = visible.some((l) => l.scoreKind === 'post') || (done && film?.post != null);
  const example = fs.source === 'example';
  const room = session?.room;
  const dt = deltaText(film?.delta ?? null);
  const nextLine = lines[shown];

  if (!film || !room) {
    return <div className="hl-frame h-[560px] animate-pulse" aria-busy="true" aria-label="Loading a recorded session" />;
  }

  const verdictTone = film.verdict.kind === 'released' ? 'hl-v-paid' : film.verdict.kind === 'refunded' ? 'hl-v-refund' : 'hl-v-other';

  return (
    <div ref={rootRef} className="hl-frame">
      {/* header */}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-3 border-b border-white/[0.07] px-4 py-3.5 sm:px-5">
        <div className="flex min-w-0 items-center gap-2.5">
          <div className="flex -space-x-2"><Avatar kind="trainer" name={names.trainer} /><Avatar kind="learner" name={names.learner} /></div>
          <div className="min-w-0">
            <p className="truncate text-[14px] font-semibold text-fg">{names.trainer} <span className="font-normal text-fg-subtle">teaching</span> {names.learner}</p>
            <p className="truncate text-[12px] text-fg-muted">{film.domainName}</p>
          </div>
        </div>
        <div className="ml-auto flex items-center gap-2">
          <span className={cx('rounded-full border px-2.5 py-1 text-[11px] font-semibold', example ? 'border-white/15 bg-white/[0.05] text-fg-muted' : 'border-violet/30 bg-violet/10 text-violet-soft')}>
            {example ? 'Example session' : 'Recorded session'}
          </span>
          <div className="relative" data-hl-info>
            <button type="button" onClick={() => setInfo((v) => !v)} aria-expanded={info} aria-label="About this session"
              className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-white/10 bg-white/[0.04] text-fg-muted transition hover:border-white/25 hover:text-fg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet">
              <Info className="h-4 w-4" aria-hidden />
            </button>
            {info && (
              <div role="dialog" aria-label="About this session" className="absolute right-0 top-10 z-20 w-[min(300px,80vw)] rounded-2xl border border-white/10 bg-ink-900/95 p-4 text-[12.5px] leading-snug text-fg-muted shadow-2xl backdrop-blur-xl">
                {example ? <p>An illustrative example: no session with graded scores could be loaded. No real USDC moved.</p> : (
                  <>
                    <p className="text-fg">Replayed from the record at reading speed. Every line, score and amount is the session’s own.</p>
                    <dl className="mt-3 space-y-1.5">
                      <div className="flex justify-between gap-3"><dt>Recorded</dt><dd className="text-fg">{relativeTime(room.endedAt ?? room.updatedAt)}</dd></div>
                      <div className="flex justify-between gap-3"><dt>Session</dt><dd className="font-mono text-fg">{room.id.slice(0, 8)}</dd></div>
                      <div className="flex justify-between gap-3"><dt>Messages</dt><dd className="text-fg">{session!.messages.length}</dd></div>
                    </dl>
                    <p className="mt-3 text-[11.5px]">{RULE_TEXT[fs.rule]}</p>
                  </>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* stepper */}
      <ol className="flex gap-1 overflow-x-auto px-4 pt-3 [scrollbar-width:none] sm:px-5" aria-label="Session stages">
        {CHAPTERS.map((c, i) => (
          <li key={c.id} className="min-w-[64px] flex-1">
            <span className="block h-1 overflow-hidden rounded-full bg-white/[0.07]"><span className={cx('hl-step block h-full rounded-full', i <= chapter && 'is-on')} style={{ ['--c' as string]: ['255 181 71', '255 107 107', '255 79 163', '155 107 255', '76 141 255', '75 227 155'][i] }} /></span>
            <span className={cx('mt-1.5 block text-[11px] font-medium transition-colors', i === chapter ? 'text-fg' : i < chapter ? 'text-fg-muted' : 'text-fg-subtle/70')}>{c.label}</span>
          </li>
        ))}
      </ol>

      <div className="grid lg:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)]">
        {/* transcript */}
        <div ref={listRef} onScroll={onScroll} className="hl-list relative h-[380px] overflow-y-auto overscroll-contain px-4 py-4 sm:h-[460px] sm:px-5 lg:h-[500px]" aria-live="off">
          <ul className="space-y-4">
            {visible.map((l) => <Message key={l.id} line={l} names={names} typing={typing === l.id} onTyped={onTyped} />)}
            {waiting && nextLine && (nextLine.kind === 'trainer' || nextLine.kind === 'learner') && <TypingDots kind={nextLine.kind} name={nextLine.kind === 'trainer' ? names.trainer : names.learner} />}
          </ul>
        </div>

        {/* score + verdict */}
        <div className="flex flex-col gap-3 border-t border-white/[0.07] p-4 sm:p-5 lg:border-l lg:border-t-0">
          <div className="rounded-2xl border border-white/[0.07] bg-white/[0.02] p-4">
            <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
              <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-fg-subtle">Score progression</p>
              <p className="whitespace-nowrap text-[11px] text-fg-subtle">Neuralease Judge · axis 0–{chartMax(film.pre, film.post, film.bar)} of 100</p>
            </div>
            <div className="mt-2"><ScoreChart pre={film.pre} post={film.post} bar={film.bar} showPre={showPre} showPost={showPost} /></div>
            <p className={cx('mt-1 text-[12.5px] transition-opacity duration-500', showPost ? 'opacity-100' : 'opacity-0')}>
              <span className={dt.tone === 'up' ? 'font-semibold text-mint' : dt.tone === 'down' ? 'font-semibold text-coral' : 'text-fg-muted'}>{film.delta != null ? `${sign(film.delta)} points` : dt.text}</span>
              <span className="text-fg-subtle"> on different, unseen tasks</span>
            </p>
          </div>
          <div className={cx('hl-verdict rounded-2xl border p-4', verdictTone, done && 'is-on')} aria-live="polite">
            <p className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.12em] text-fg-subtle">
              <svg aria-hidden viewBox="0 0 20 18" className="h-3.5 w-3.5"><polygon points="5,1 15,1 19.5,9 15,17 5,17 0.5,9" fill="none" stroke="rgb(155 107 255)" strokeWidth="1.8" /></svg>
              Judge verdict {example && <span className="rounded-full bg-white/10 px-1.5 py-px text-[10px] normal-case tracking-normal text-fg-muted">Example</span>}
            </p>
            {done ? (
              <>
                <p className="mt-2 text-[15px] font-semibold leading-snug text-fg">{film.verdict.text}</p>
                {film.verdict.sub && <p className="mt-1.5 text-[12.5px] text-fg-muted">{film.verdict.sub}</p>}
                {film.terms && <p className="mt-2 text-[11.5px] text-fg-subtle">{film.terms}</p>}
              </>
            ) : (
              <p className="mt-2 text-[13px] text-fg-subtle">Settles after the post-test. The fee stays in escrow until then.</p>
            )}
          </div>
          <div className="mt-auto flex flex-wrap items-center gap-2 pt-1">
            <button type="button" onClick={() => (done ? (setShown(opening), setPlaying(true)) : setPlaying((p) => !p))}
              className="hl-btn">{done ? <><RotateCcw className="h-3.5 w-3.5" aria-hidden />Replay</> : playing ? <><Pause className="h-3.5 w-3.5" aria-hidden />Pause</> : <><Play className="h-3.5 w-3.5" aria-hidden />Play</>}</button>
            {fs.canNext && <button type="button" onClick={() => { fs.next(); setPlaying(true); }} className="hl-btn"><SkipForward className="h-3.5 w-3.5" aria-hidden />Watch another</button>}
            {!example && <Link href={`/rooms/${room.id}`} className="hl-btn ml-auto">Full room<ArrowUpRight className="h-3.5 w-3.5" aria-hidden /></Link>}
          </div>
        </div>
      </div>
    </div>
  );
}
