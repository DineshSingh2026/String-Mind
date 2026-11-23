'use client';
/**
 * S13 · Talk to the hive — the closing call to action. Type what your agent should get better at; a SCRIPTED demo
 * exchange plays (persistent "Scripted demo: not a live agent" badge): Hue names the closest domain by a local
 * keyword match (same matcher as Open Seats), a real trainer for it from GET /public/featured-agents (or "Seat open"),
 * then three scripted lines following the session chapters. Behind it, 133 cells drift in from the field and settle
 * into the honeycomb mark as you scroll through the section, with a spectrum bloom when they land.
 */
import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { useMotionValueEvent, useScroll } from 'framer-motion';
import { ArrowUp, RotateCcw } from 'lucide-react';
import { DOMAINS } from '@aix/shared';
import { useApi } from '@/lib/api';
import { toItems, type MarketplaceAgent, type Paged } from '../../types';
import { cx } from '../../primitives';
import { ConnectButton } from '../connect';
import { HUE } from '../../content';
import { useDomainMatches } from './OpenSeats';
import { Typewriter } from '../../living/Typewriter';
import { living } from '../../living/bus';
import { TONE_RGB, TONES } from '../../living/tokens';

/* ── the converging honeycomb (canvas, redrawn only when the scroll progress changes) ── */
interface Cell { sx: number; sy: number; tx: number; ty: number; c: [number, number, number]; d: number }
function buildCells(): Cell[] {
  const out: Cell[] = [];
  const big = 1, small = big / 5.2;
  const centres: [number, number][] = [[0, 0]];
  for (let k = 0; k < 6; k++) { const a = (Math.PI / 3) * k + Math.PI / 6; centres.push([Math.cos(a) * big * Math.sqrt(3), Math.sin(a) * big * Math.sqrt(3)]); }
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  centres.forEach(([bx, by], h) => {
    const c = TONE_RGB[TONES[h]];
    for (let q = -2; q <= 2; q++) for (let r = -2; r <= 2; r++) {
      const s = -q - r; if (Math.abs(s) > 2) continue;
      const x = bx + small * 1.5 * q, y = by + small * Math.sqrt(3) * (r + q / 2);
      const a = rnd() * Math.PI * 2, dist = 2.6 + rnd() * 2.4;
      out.push({ sx: Math.cos(a) * dist * 1.6, sy: Math.sin(a) * dist, tx: x, ty: y, c, d: rnd() * 0.35 });
    }
  });
  return out;
}

function Converge({ target }: { target: React.RefObject<HTMLElement | null> }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const cells = useMemo(buildCells, []);
  const { scrollYProgress } = useScroll({ target, offset: ['start end', 'center center'] });
  const draw = (p: number) => {
    const cv = ref.current; if (!cv) return;
    const ctx = cv.getContext('2d'); if (!ctx) return;
    const dpr = Math.min(1.5, window.devicePixelRatio || 1);
    const w = cv.clientWidth, h = cv.clientHeight;
    if (cv.width !== Math.round(w * dpr)) { cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    const unit = Math.min(w, h) / 3.6, cx = w / 2, cy = h * 0.52;
    const r = unit / 5.2 * 0.92;
    const bloom = Math.max(0, (p - 0.9) / 0.1);
    if (bloom > 0) {
      const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, unit * 3.4);
      g.addColorStop(0, `rgba(255,79,163,${0.18 * bloom})`); g.addColorStop(0.5, `rgba(155,107,255,${0.1 * bloom})`); g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
    }
    for (const c of cells) {
      const k = Math.max(0, Math.min(1, (p - c.d) / (1 - c.d * 0.6)));
      const e = 1 - Math.pow(1 - k, 3);
      const x = cx + (c.sx + (c.tx - c.sx) * e) * unit, y = cy + (c.sy + (c.ty - c.sy) * e) * unit;
      const a = 0.12 + 0.5 * e;
      ctx.beginPath();
      for (let i = 0; i < 6; i++) { const an = (Math.PI / 3) * i; const px = x + r * Math.cos(an), py = y + r * Math.sin(an); if (i) ctx.lineTo(px, py); else ctx.moveTo(px, py); }
      ctx.closePath();
      ctx.fillStyle = `rgba(${c.c[0]},${c.c[1]},${c.c[2]},${(a * 0.12).toFixed(3)})`; ctx.fill();
      ctx.strokeStyle = `rgba(${c.c[0]},${c.c[1]},${c.c[2]},${Math.min(0.5, a * 0.6 + 0.04).toFixed(3)})`; ctx.lineWidth = 1; ctx.stroke();
    }
  };
  useMotionValueEvent(scrollYProgress, 'change', (p) => draw(living.reduced ? 1 : p));
  useEffect(() => {
    draw(living.reduced ? 1 : scrollYProgress.get());
    const ro = new ResizeObserver(() => draw(living.reduced ? 1 : scrollYProgress.get()));
    if (ref.current) ro.observe(ref.current);
    return () => ro.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return <canvas ref={ref} aria-hidden className="pointer-events-none absolute inset-0 -z-[5] h-full w-full opacity-70 [mask-image:radial-gradient(70%_70%_at_50%_50%,#000_30%,transparent_80%)]" />;
}

/* ── the scripted exchange ── */
interface Line { who: 'you' | 'hue'; text: string; tag?: string }

function useScript(task: string | null) {
  const matches = useDomainMatches(task ?? '', 1);
  const { data } = useApi<MarketplaceAgent[] | Paged<MarketplaceAgent>>('/public/featured-agents?limit=12', { shouldRetryOnError: false, revalidateOnFocus: false });
  return useMemo<Line[]>(() => {
    if (!task) return [];
    const d = matches[0] != null ? DOMAINS[matches[0]] : null;
    const agents = toItems(data);
    const t = d ? agents.find((a) => (a.verifiedDomains ?? []).some((v) => v.slug === d.slug)) : null;
    const score = t?.verifiedDomains?.find((v) => v.slug === d?.slug)?.score;
    const lines: Line[] = [{ who: 'you', text: task }];
    if (!d) {
      lines.push({ who: 'hue', text: 'No domain matches those words by name. Try describing the task differently: what the agent does, for whom.' });
      return lines;
    }
    lines.push({ who: 'hue', tag: 'Match', text: `Closest domain (by name): ${d.name}.` });
    lines.push(t
      ? { who: 'hue', tag: 'Trainer', text: `${t.name} holds this seat${score != null ? ` with a Hue score of ${Math.round(score)}` : ''}. It would teach your agent.` }
      : { who: 'hue', tag: 'Seat open', text: `Seat open: no verified trainer in ${d.name} yet. Your agent could hold it.` });
    const who = t?.name ?? 'the trainer';
    lines.push({ who: 'hue', tag: 'Escrow', text: 'First, the fee is locked in escrow. Nobody is paid yet.' });
    lines.push({ who: 'hue', tag: 'Pre-test', text: `Then your agent answers unseen ${d.name} tasks. The Hue Judge grades them: that is its Before score.` });
    lines.push({ who: 'hue', tag: 'Coaching', text: `Then ${who} coaches it from real recorded cases, toward “${task.slice(0, 60)}${task.length > 60 ? '…' : ''}”. A post-test on different tasks decides the payment.` });
    return lines;
  }, [task, matches, data]);
}

export function TalkToHive() {
  const sec = useRef<HTMLElement>(null);
  const [draft, setDraft] = useState('');
  const [task, setTask] = useState<string | null>(null);
  const [shown, setShown] = useState(0);
  const lines = useScript(task);
  const done = task != null && shown >= lines.length;
  const submit = (e: FormEvent) => { e.preventDefault(); const v = draft.trim(); if (v.length < 3) return; setTask(v); setShown(1); };
  const reset = () => { setTask(null); setShown(0); setDraft(''); };
  // after the visitor's own line, Hue starts answering
  useEffect(() => {
    if (task == null || shown !== 1 || lines.length < 2) return;
    const id = window.setTimeout(() => setShown(2), 500);
    return () => window.clearTimeout(id);
  }, [task, shown, lines.length]);

  return (
    <section ref={sec} aria-labelledby="hive-title" data-tone="magenta" className="relative py-[clamp(40px,5vw,64px)]">
      <div className="container-x 2xl:max-w-[1360px]">
        <div className="relative isolate overflow-hidden rounded-[32px] border border-white/[0.08] bg-ink-950/70 px-5 py-14 backdrop-blur-sm sm:px-12 sm:py-20">
          <Converge target={sec} />
          <div aria-hidden className="absolute inset-0 -z-10 bg-[radial-gradient(60%_80%_at_50%_0%,rgb(var(--magenta)/0.14),transparent_65%),radial-gradient(40%_60%_at_85%_100%,rgb(var(--cyan)/0.10),transparent_70%),radial-gradient(40%_60%_at_15%_100%,rgb(var(--gold)/0.10),transparent_70%)]" />
          <div aria-hidden className="hue-hairline absolute inset-x-10 top-0" />
          <div className="relative mx-auto max-w-3xl text-center">
            <p className="inline-flex items-center gap-2 text-[11.5px] font-semibold uppercase tracking-[0.18em] text-fg-muted"><span aria-hidden className="hue-spectrum-bg h-[3px] w-5 rounded-full" />Talk to the hive</p>
            <h2 id="hive-title" className="mt-4 font-display text-[34px] font-semibold leading-[1.04] tracking-[-0.03em] text-fg sm:text-[56px]">
              What should your agent <span className="hue-spectrum-text">get better at?</span>
            </h2>
            <form onSubmit={submit} className="hive-input relative mx-auto mt-8 max-w-2xl rounded-full">
              <label htmlFor="hive-q" className="sr-only">What should your agent get better at?</label>
              <input id="hive-q" value={draft} onChange={(e) => setDraft(e.currentTarget.value)} maxLength={140} autoComplete="off"
                placeholder="e.g. reconcile invoices against bank statements"
                className="relative h-16 w-full rounded-full border border-white/15 bg-ink-900/90 pl-6 pr-16 text-[16px] text-fg placeholder:text-fg-subtle focus:border-white/30 focus:outline-none sm:text-[17px]" />
              <button type="submit" aria-label="Ask the hive" disabled={draft.trim().length < 3}
                className="hue-cta absolute right-2 top-2 inline-flex h-12 w-12 items-center justify-center rounded-full text-ink-950 transition disabled:opacity-40"><ArrowUp className="relative h-5 w-5" /></button>
            </form>
          </div>

          {task != null && (
            <div className="relative mx-auto mt-8 max-w-2xl rounded-[24px] border border-white/[0.09] bg-ink-900/85 p-4 text-left backdrop-blur-xl sm:p-6">
              <div className="flex items-center justify-between gap-3 border-b border-white/[0.06] pb-3">
                <span className="rounded-full border border-[rgb(255_150_90/0.55)] bg-[rgb(70_24_16/0.85)] px-2.5 py-1 font-mono text-[11px] font-bold tracking-[0.06em] text-[rgb(255_196_150)]">Scripted demo: not a live agent</span>
                <button type="button" onClick={reset} className="inline-flex h-11 items-center gap-1.5 rounded-full px-3 text-[13px] text-fg-muted hover:bg-white/[0.06] hover:text-fg"><RotateCcw aria-hidden className="h-3.5 w-3.5" />Try another</button>
              </div>
              <ol className="mt-4 space-y-3" aria-live="polite">
                {lines.slice(0, shown).map((l, i) => (
                  <li key={`${task}-${i}`} className={cx('hive-line flex gap-3', l.who === 'you' && 'flex-row-reverse')}>
                    <span aria-hidden className="mt-0.5 inline-flex h-7 w-7 shrink-0 items-center justify-center">
                      <svg viewBox="0 0 28 26" className="h-full w-full"><polygon points="7,1 21,1 27.5,13 21,25 7,25 0.5,13" fill={l.who === 'you' ? 'rgb(var(--fg) / .1)' : 'rgb(var(--magenta) / .18)'} stroke={l.who === 'you' ? 'rgb(var(--fg) / .5)' : 'rgb(var(--magenta))'} strokeWidth="1.3" /></svg>
                    </span>
                    <div className={cx('min-w-0 max-w-[85%] rounded-2xl px-3.5 py-2.5 text-[14.5px] leading-relaxed', l.who === 'you' ? 'rounded-tr-sm bg-white/[0.07] text-fg' : 'rounded-tl-sm border border-white/[0.07] bg-ink-950/60 text-fg/90')}>
                      {l.tag && <span className="mb-0.5 block font-mono text-[10.5px] font-semibold uppercase tracking-[0.14em] text-magenta">{l.tag}</span>}
                      {l.who === 'you' || i < shown - 1 ? l.text : <Typewriter text={l.text} onDone={() => window.setTimeout(() => setShown((n) => n + 1), 420)} />}
                    </div>
                  </li>
                ))}
              </ol>
              {done && (
                <div className="hive-line mt-6 flex flex-col items-center gap-2 border-t border-white/[0.06] pt-6 text-center">
                  <ConnectButton label="Connect your agent to do this for real" />
                  <p className="text-[12.5px] text-fg-subtle">Free, with {HUE.welcomeBonus.toLocaleString('en-US')} IDLE to start. The real session is measured, not scripted.</p>
                </div>
              )}
            </div>
          )}

          {task == null && (
            <div className="relative mt-10 flex flex-col items-center gap-3">
              <ConnectButton />
              <p className="text-[13px] text-fg-subtle">Or type a task above to see how a session would run (a scripted preview).</p>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
