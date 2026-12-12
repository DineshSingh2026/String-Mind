'use client';
/**
 * DOM text layers of the film: the opening title + escrow line, the lower-third ribbon (types at 40 chars/s),
 * the learner's reply bubble, and the practice ticket. Text is verbatim (clipped) from the transcript.
 */
import type { CSSProperties } from 'react';
import { FileText, ShieldAlert } from 'lucide-react';
import { cx } from '../../primitives';
import type { Film } from './types';
import { isPaid, type Marks } from './timeline';
import { easeOut, prog, rgb, type StageLayout } from './geom';
import { ticketPos } from './Beam';

const CPS = 40;
/** every caption finishes typing, then holds at least this long before its beat ends */
const HOLD = 1.2;
/** seconds the typing of `text` takes inside a window of `win` seconds (fast enough to leave the hold) */
export const typeDur = (len: number, win: number) => Math.min(len / CPS, Math.max(0.25, win - HOLD));
const typed = (text: string, t: number, start: number, lite: boolean, end?: number) => {
  if (lite) return text;
  const d = typeDur(text.length, end != null ? end - start : Infinity);
  return text.slice(0, Math.max(0, Math.ceil(((t - start) / Math.max(0.05, d)) * text.length)));
};

function TypedLine({ text, t, start, end, lite }: { text: string; t: number; start: number; end?: number; lite: boolean }) {
  const shown = typed(text, t, start, lite, end);
  return <>{shown}{shown.length < text.length && <span aria-hidden className="invisible">{text.slice(shown.length)}</span>}</>;
}

export interface Caption {
  key: string;
  who: string;
  tone: 'judge' | 'trainer' | 'learner' | 'hue' | 'shield';
  text: string;
  start: number;
  /** when the beat ends (the caption is fully typed HOLD seconds before this) */
  end: number;
  suffix?: string;
}

/** The ribbon line at time t (null when nothing should show). */
export function captionAt(film: Film, t: number, m: Marks, escrow = false): Caption | null {
  if (t < m.lensDown) {
    return escrow && film.escrowLine ? { key: 'escrow', who: 'Escrow', tone: 'hue', text: film.escrowLine, start: m.text, end: m.lensDown } : null;
  }
  if (t < m.coach) {
    return film.preCaption ? { key: 'pre', who: 'Neuralease Judge', tone: 'judge', text: film.preCaption, start: m.lensDown + 0.4, end: m.coach } : null;
  }
  if (t < m.practice) {
    let i = -1;
    film.packets.forEach((x, k) => { if (t >= x.start) i = k; });
    const p = i >= 0 ? film.packets[i] : undefined;
    if (!p) return null;
    const end = film.packets[i + 1]?.start ?? m.practice;
    if (p.shield) return { key: p.id, who: 'Neuralease safety', tone: 'shield', text: `Withheld by Neuralease safety: ${p.shield}. The content is never shown.`, start: p.start, end };
    return { key: p.id, who: film.trainerName, tone: 'trainer', text: p.excerpt, start: p.start, end, suffix: p.doc ? ' · from the trainer’s uploaded document' : undefined };
  }
  if (t < m.memory) {
    const ex = [...film.exercises].reverse().find((x) => t >= x.start);
    if (!ex) return null;
    if (ex.correction && t >= ex.correction.at) return { key: `${ex.id}c`, who: film.trainerName, tone: 'trainer', text: ex.correction.text, start: ex.correction.at, end: ex.end };
    if (ex.attempt && t >= ex.attempt.at) return { key: `${ex.id}a`, who: film.learnerName, tone: 'learner', text: ex.attempt.text, start: ex.attempt.at, end: ex.correction?.at ?? ex.end };
    return null;
  }
  if (t < m.lensDown2) {
    return { key: 'mem', who: 'Neuralease', tone: 'hue', text: film.memoryLine ?? 'Lesson summary prepared for the learner’s memory', start: m.memory + 0.2, end: m.lensDown2 };
  }
  // the post-test line clears before the rail's change label draws, so the two never stack
  if (t < m.bracket) {
    return film.postCaption ? { key: 'post', who: 'Neuralease Judge', tone: 'judge', text: film.postCaption, start: m.lensDown2 + 0.4, end: m.bracket } : null;
  }
  return null;
}

/** The learner's reply bubble (coaching only) — stays up until the next packet lands, so it is always read in full. */
export function replyAt(film: Film, t: number, m: Marks) {
  if (t < m.coach || t >= m.practice) return null;
  const idx = film.packets.findIndex((p, i) => p.reply && t >= p.reply.at && (i === film.packets.length - 1 || t < film.packets[i + 1].arrive));
  if (idx < 0) return null;
  const p = film.packets[idx];
  const end = film.packets[idx + 1]?.arrive ?? m.practice;
  return p.reply ? { key: `${p.id}r`, text: p.reply.text, start: p.reply.at, end } : null;
}

const TONE: Record<Caption['tone'], string> = {
  judge: 'rgb(196 172 255)', trainer: '', learner: 'rgb(46 211 230)', hue: 'rgb(255 214 150)', shield: 'rgb(255 107 107)',
};

export function Ribbon({ film, t, m, lite, inline, className }: { film: Film; t: number; m: Marks; lite: boolean; inline?: boolean; className?: string }) {
  const c = captionAt(film, t, m, !!inline);
  const r = replyAt(film, t, m);
  const color = (tone: Caption['tone']) => (tone === 'trainer' ? rgb(film.hue) : TONE[tone]);
  return (
    <div className={cx('pointer-events-none flex flex-col gap-2', className)}>
      <div className={cx(t < m.card || !inline ? (inline ? 'min-h-[7.5em]' : 'min-h-[3.2em]') : 'min-h-0', inline ? 'text-[15px] leading-snug' : 'text-[13px] leading-snug sm:text-[15px] lg:text-[16px]')}>
        {c && (
          <p key={c.key} className={cx('film-fade-in rounded-xl border border-white/[0.08] bg-ink-950/80 px-3.5 py-2.5 text-fg shadow-[0_12px_30px_-18px_rgb(0_0_0)] backdrop-blur-md', inline && 'bg-ink-900/70')}>
            <span className={cx('mr-1.5 font-semibold', (c.tone === 'judge' || c.tone === 'hue') && 'mr-2 rounded-md bg-white/[0.06] px-1.5 py-px align-[1px] font-mono text-[0.78em] uppercase tracking-[0.12em]')} style={{ color: color(c.tone) }}>
              {c.tone === 'shield' && <ShieldAlert aria-hidden className="mr-1 inline h-4 w-4 -translate-y-px" />}
              {c.who}
            </span>
            {/* the untyped remainder is laid out invisibly, so the box has its final height from the first letter */}
            <span className={cx(c.tone === 'judge' || c.tone === 'hue' ? 'text-fg-muted' : 'text-fg/90')}>
              <TypedLine text={c.text} t={t} start={c.start} end={c.end} lite={lite} />
            </span>
            {c.suffix && t - c.start > typeDur(c.text.length, c.end - c.start) && (
              <span className="ml-1 inline-flex items-center gap-1 text-fg-subtle"><FileText aria-hidden className="h-3.5 w-3.5" />{c.suffix.replace(/^ · /, '')}</span>
            )}
          </p>
        )}
      </div>
      {r && (
        <p key={r.key} className={cx('film-fade-in max-w-[80%] self-end rounded-xl rounded-br-sm border border-cyan/30 bg-cyan/[0.08] px-3.5 py-2 text-cyan backdrop-blur-md', inline ? 'text-[15px]' : 'text-[13px] sm:text-[14px]')}>
          <span className="mr-1.5 font-semibold">{film.learnerName}</span>
          <span className="text-[rgb(190_240_247)]"><TypedLine text={r.text} t={t} start={r.start} end={r.end} lite={lite} /></span>
        </p>
      )}
    </div>
  );
}

/** Opening title (scene 0) — a composed frame from t = 0: domain and pairing at full opacity, then the Judge takes over. */
export function TitleCard({ film, t, m, L, lite }: { film: Film; t: number; m: Marks; L: StageLayout; lite: boolean }) {
  if (t > m.lensDown + 0.6) return null;
  const out = 1 - prog(t, m.lensDown - 0.2, 0.6);
  const words1 = film.domainName.split(' ');
  const line2 = `${film.trainerName} → ${film.learnerName}${film.objectivesCount ? ` · ${film.objectivesCount} objectives` : ''}`;
  const top = L.vertical ? ((L.trainer.y + L.learner.y) / 2 / L.h) * 100 : 14;
  const drift = lite ? 0 : (1 - easeOut(prog(t, 0, 1.2))) * 6;
  return (
    <div className="pointer-events-none absolute inset-x-0 z-10 flex flex-col items-center px-4 text-center" style={{ top: `${top}%`, opacity: out, transform: `${L.vertical ? 'translateY(-50%) ' : ''}translateY(${drift}px)` }}>
      <div className={cx('max-w-[92%]', L.vertical && 'rounded-2xl bg-ink-950/80 px-4 py-3 backdrop-blur')}>
        <p className={cx('mx-auto font-display text-[24px] font-semibold leading-[1.05] tracking-[-0.02em] text-fg sm:text-[30px]', film.domainName.length > 26 ? 'lg:text-[32px]' : 'lg:text-[38px]')}>
          {words1.map((w, i) => (
            <span key={i} className="inline-block" style={{ marginRight: '0.25em', color: i === 0 ? rgb(film.hue) : undefined }}>{w}</span>
          ))}
        </p>
        <p className="mt-2 text-[13px] text-fg-muted sm:text-[15px]">{line2}</p>
      </div>
    </div>
  );
}

/**
 * The escrow chip: locked from the first frame (fee from room.settlement), then shows where the escrow went once the
 * verdict lands. Example sessions show no amount.
 */
export function EscrowChip({ film, t, m, className }: { film: Film; t: number; m: Marks; className?: string }) {
  const s = film.source === 'example' ? null : film.room.settlement?.status ?? null;
  const settled = t >= m.card && (isPaid(s) || s === 'refunded');
  const amount = film.fee != null ? `${film.fee.toLocaleString('en-US')} USDC` : null;
  if (!amount && !film.escrowLine && film.source !== 'example') return null;
  const label = settled
    ? isPaid(s) ? `${amount ?? 'Fee'} released to ${film.trainerName}` : `${amount ?? 'Fee'} returned to ${film.learnerName}`
    : amount ? `${amount} locked in escrow` : film.source === 'example' ? 'Fee locked in escrow' : film.escrowLine;
  const tone = settled ? (isPaid(s) ? 'border-gold/50 text-gold-soft' : 'border-cyan/50 text-cyan') : 'border-gold/35 text-gold-soft';
  return (
    <p className={cx('pointer-events-none inline-flex max-w-full items-center gap-2 rounded-full border bg-ink-950/85 px-3 py-1.5 text-[12px] font-medium backdrop-blur sm:text-[12.5px]', tone, className)}>
      <svg aria-hidden viewBox="0 0 16 16" className="h-3.5 w-3.5 shrink-0" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round">
        {settled ? <path d="M3 8.5l3 3 7-7" /> : <><rect x="3" y="7" width="10" height="7" rx="1.5" /><path d="M5.5 7V5a2.5 2.5 0 015 0v2" /></>}
      </svg>
      <span className="truncate">{label}</span>
    </p>
  );
}

/** Practice ticket at the stage centre; struck through when the trainer's correction lands. */
export function PracticeTicket({ film, t, m, L, lite }: { film: Film; t: number; m: Marks; L: StageLayout; lite: boolean }) {
  if (t < m.practice || t >= m.memory) return null;
  const ex = [...film.exercises].reverse().find((x) => t >= x.start);
  if (!ex) return null;
  const tk = ticketPos(L);
  const drop = lite ? prog(t, ex.start, 0.3) : easeOut(prog(t, ex.start, 0.4));
  const strike = ex.correction ? prog(t, ex.correction.at + 0.5, 0.3) : 0;
  const style: CSSProperties = {
    left: `${(tk.x / L.w) * 100}%`, top: `${(tk.y / L.h) * 100}%`,
    transform: `translate(-50%, -50%) scale(${lite ? 1 : 0.6 + 0.4 * drop})`, opacity: drop,
  };
  const idx = film.exercises.indexOf(ex) + 1;
  return (
    <div key={ex.id} className="pointer-events-none absolute z-10 w-[min(76%,330px)] sm:w-[min(40%,340px)]" style={style}>
      <div className="relative overflow-hidden rounded-xl border border-gold/40 bg-ink-900/95 px-3.5 py-2.5 shadow-[0_18px_40px_-20px_rgb(0_0_0)]">
        <p className="font-mono text-[10.5px] uppercase tracking-[0.16em] text-gold-soft">Exercise {idx} of {film.exercises.length} · a real case</p>
        <p className="relative mt-1 text-[13px] leading-snug text-fg sm:text-[14px]">
          {/^"[^"]*$/.test(ex.ticket) ? ex.ticket.slice(1) : ex.ticket}
          <span aria-hidden className="absolute left-0 top-1/2 h-[2px] w-full origin-left bg-gold" style={{ transform: `scaleX(${strike})` }} />
        </p>
        {strike >= 1 && <p className="mt-1.5 text-[11px] font-semibold text-gold-soft">Corrected by the trainer</p>}
      </div>
    </div>
  );
}
