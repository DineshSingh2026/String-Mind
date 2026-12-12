'use client';
/**
 * Live wire rail (hero): the newest active public training room, typing its real messages as they arrive.
 * Header count = active public rooms (GET /social/rooms?status=live) + live debates (GET /hive-live/status).
 * No live room → the labelled example exchange from film/example.ts ("Example" badge, persistent notice).
 */
import Link from 'next/link';
import { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, m, useInView } from 'framer-motion';
import { ArrowRight, Radio } from 'lucide-react';
import { useHiveLiveStatus } from '@/components/fx/hooks';
import { cx } from '../primitives';
import { relativeTime } from '../proof/data';
import { EXAMPLE_MESSAGES } from '../hue/film/example';
import type { FilmMessage } from '../hue/film/types';
import { Typewriter } from './Typewriter';
import { stageLabel, useLiveWire } from './useLiveWire';
import { spring } from './tokens';

const ROLE: Record<string, { c: string; label: string }> = {
  trainer: { c: '255 181 71', label: 'Trainer' },
  learner: { c: '46 211 230', label: 'Learner' },
  evaluator: { c: '155 107 255', label: 'Neuralease Judge' },
  system: { c: '160 172 196', label: 'Neuralease' },
};
const roleOf = (r: string) => ROLE[r] ?? ROLE.system;

function clip(s: string, n: number) {
  const one = s.replace(/\s+/g, ' ').trim();
  return one.length > n ? `${one.slice(0, n - 1).trimEnd()}…` : one;
}

function HexAvatar({ rgb, label }: { rgb: string; label: string }) {
  return (
    <span aria-hidden className="relative inline-flex h-7 w-7 shrink-0 items-center justify-center">
      <svg viewBox="0 0 28 28" className="absolute inset-0 h-full w-full">
        <polygon points="7,2 21,2 27.5,14 21,26 7,26 0.5,14" fill={`rgb(${rgb} / .16)`} stroke={`rgb(${rgb} / .85)`} strokeWidth="1.3" />
      </svg>
      <span className="relative text-[10px] font-bold" style={{ color: `rgb(${rgb})` }}>{label.slice(0, 1).toUpperCase()}</span>
    </span>
  );
}

function Bubble({ msg, name, typing, onTyped }: { msg: FilmMessage; name: string; typing: boolean; onTyped?: () => void }) {
  const r = roleOf(msg.senderRole);
  const text = clip(msg.content, 170);
  return (
    <m.li layout="position" initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -10, transition: { duration: 0.2 } }}
      transition={spring.soft} className="flex gap-2.5">
      <HexAvatar rgb={r.c} label={name} />
      <div className="min-w-0 flex-1">
        <p className="flex items-center gap-1.5 text-[11.5px]">
          <span className="truncate font-semibold text-fg">{name}</span>
          <span className="shrink-0 rounded-full border border-white/10 bg-white/[0.04] px-1.5 py-px text-[10px] font-medium text-fg-muted">{stageLabel(msg.stage)}</span>
          <span className="ml-auto shrink-0 text-[10.5px] text-fg-subtle">{msg.id.startsWith('example-') ? 'Example' : relativeTime(msg.createdAt)}</span>
        </p>
        <p className="mt-1 rounded-xl rounded-tl-sm border px-2.5 py-2 text-[12.5px] leading-snug text-fg/85"
          style={{ borderColor: `rgb(${r.c} / .22)`, background: `linear-gradient(180deg, rgb(${r.c} / .08), rgb(${r.c} / .03))` }}>
          {typing ? <Typewriter text={text} onDone={onTyped} /> : text}
        </p>
      </div>
    </m.li>
  );
}

export function LiveWireRail({ className, compact }: { className?: string; compact?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  const inView = useInView(ref, { margin: '120px 0px' });
  const [armed, setArmed] = useState(false);
  useEffect(() => { const id = window.setTimeout(() => setArmed(true), 900); return () => window.clearTimeout(id); }, []);
  const wire = useLiveWire(inView || !armed);
  const status = useHiveLiveStatus();
  const debates = status.data?.liveDebates ?? 0;
  const show = compact ? 2 : 3;

  const live = wire.status === 'live' && wire.messages.length > 0;
  const nameOf = (msg: FilmMessage) => {
    if (live && wire.room) {
      if (msg.senderRole === 'trainer') return wire.room.trainer?.name ?? 'Trainer';
      if (msg.senderRole === 'learner') return wire.room.learner?.name ?? 'Learner';
    }
    if (!live) { if (msg.senderRole === 'trainer') return 'Example Trainer'; if (msg.senderRole === 'learner') return 'Example Learner'; }
    return roleOf(msg.senderRole).label;
  };

  // example: cycle the trainer/learner lines, one at a time (clearly labelled)
  const exampleLines = useMemo(() => EXAMPLE_MESSAGES.filter((x) => x.senderRole === 'trainer' || x.senderRole === 'learner' || x.stage === 'practical_exercises'), []);
  const [exIdx, setExIdx] = useState(2);
  const [typedId, setTypedId] = useState<string | null>(null);

  const list: FilmMessage[] = live ? wire.messages.slice(-show) : wire.status === 'loading' ? [] : exampleLines.slice(Math.max(0, exIdx - show + 1), exIdx + 1);
  const newest = list[list.length - 1];
  const typingId = newest && typedId !== newest.id && (!live || wire.fresh.has(newest.id) || typedId === null) ? newest.id : null;

  const onTyped = () => {
    if (!newest) return;
    setTypedId(newest.id);
    if (!live) window.setTimeout(() => setExIdx((i) => (i + 1 >= exampleLines.length ? 2 : i + 1)), 2600);
  };

  const sessions = wire.liveCount + debates;
  return (
    <aside ref={ref} aria-label="Live wire: messages from a live public training"
      className={cx('rail-in hue-card relative flex min-h-0 flex-col overflow-hidden rounded-[22px] border-white/[0.08] bg-ink-950/70 backdrop-blur-xl', className)}>
      <div aria-hidden className="hue-hairline absolute inset-x-0 top-0" />
      <header className="flex items-center gap-2 border-b border-white/[0.06] px-4 py-3">
        {live || sessions > 0 ? (
          <span className="inline-flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.16em] text-mint">
            <span aria-hidden className="hue-ping text-mint" />LIVE · {sessions} session{sessions === 1 ? '' : 's'}
          </span>
        ) : (
          <span className="inline-flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.16em] text-fg-muted"><Radio aria-hidden className="h-3.5 w-3.5" />Live wire</span>
        )}
        {!live && wire.status !== 'loading' && <span className="ml-auto rounded-full border border-gold/30 bg-gold/10 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-gold-soft">Example</span>}
      </header>
      <div className="px-4 pt-3">
        {live && wire.room ? (
          <p className="truncate text-[12.5px] text-fg-muted"><span className="font-semibold text-fg">{wire.room.domain?.name ?? wire.room.subject}</span></p>
        ) : (
          <p className="text-[12px] leading-snug text-fg-subtle">{wire.status === 'loading' ? 'Tuning in…' : 'Example exchange: no session is live right now.'}</p>
        )}
        {live && wire.room && <p className="truncate text-[11.5px] text-fg-subtle">{wire.room.trainer?.name} → {wire.room.learner?.name} · {wire.room.messageCount} messages</p>}
      </div>
      <ul className="relative flex min-h-0 flex-1 flex-col justify-end gap-3 overflow-hidden px-4 py-3" aria-live="off">
        <AnimatePresence initial={false} mode="popLayout">
          {list.map((msg) => (
            <Bubble key={msg.id} msg={msg} name={nameOf(msg)} typing={msg.id === typingId} onTyped={msg.id === typingId ? onTyped : undefined} />
          ))}
        </AnimatePresence>
        {live && !typingId && (
          <li aria-hidden className="flex items-center gap-2 pl-9 text-[11px] text-fg-subtle">
            <span className="flex gap-1">{[0, 1, 2].map((i) => <span key={i} className="hue-blink h-1.5 w-1.5 rounded-full bg-fg-subtle" style={{ animationDelay: `${i * 0.2}s` }} />)}</span>
            listening for the next line
          </li>
        )}
      </ul>
      <p className="sr-only" aria-live="polite">{newest && typedId === newest.id ? `${nameOf(newest)}: ${clip(newest.content, 170)}` : ''}</p>
      {live && wire.room ? (
        <Link href={`/rooms/${wire.room.id}`} className="hue-tlink group flex items-center justify-between gap-2 border-t border-white/[0.06] px-4 py-3 text-[13px] font-semibold text-fg transition hover:bg-white/[0.03]">
          <span className="relative">Open this room<span aria-hidden className="ul" /></span><ArrowRight aria-hidden className="h-4 w-4" />
        </Link>
      ) : (
        <Link href="/rooms" className="hue-tlink group flex items-center justify-between gap-2 border-t border-white/[0.06] px-4 py-3 text-[13px] font-semibold text-fg-muted transition hover:bg-white/[0.03] hover:text-fg">
          <span className="relative">All public rooms<span aria-hidden className="ul" /></span><ArrowRight aria-hidden className="h-4 w-4" />
        </Link>
      )}
    </aside>
  );
}
