'use client';
/**
 * The living layer's tiny shared runtime: ONE requestAnimationFrame loop for every ambient animation on the site,
 * paused while the tab is hidden, plus a few module-level signals (active section tone, real live-message pulses,
 * ripples from clicks/route changes, low-power flag). No React state: consumers read refs on their own frame.
 */
import type { Tone } from './tokens';

type TickFn = (now: number, dt: number) => void;
const subs = new Set<TickFn>();
let raf = 0;
let last = 0;

function loop(now: number) {
  raf = 0;
  const dt = last ? Math.min(0.1, (now - last) / 1000) : 1 / 60;
  last = now;
  subs.forEach((fn) => fn(now, dt));
  if (subs.size && typeof document !== 'undefined' && document.visibilityState === 'visible') raf = requestAnimationFrame(loop);
}
function kick() { if (!raf && subs.size && document.visibilityState === 'visible') { last = 0; raf = requestAnimationFrame(loop); } }
if (typeof document !== 'undefined') document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') kick(); else if (raf) { cancelAnimationFrame(raf); raf = 0; } });

/** Subscribe to the shared ticker. Returns the unsubscribe function. */
export function onTick(fn: TickFn): () => void {
  subs.add(fn); kick();
  return () => { subs.delete(fn); if (!subs.size && raf) { cancelAnimationFrame(raf); raf = 0; } };
}

/* ── signals ── */
export const living = {
  tone: 'honey' as Tone,
  lowPower: false,
  reduced: false,
};

type Ripple = { x: number; y: number; at: number; tone?: Tone };
const rippleSubs = new Set<(r: Ripple) => void>();
export function emitRipple(x: number, y: number, tone?: Tone) { const r = { x, y, at: performance.now(), tone }; rippleSubs.forEach((f) => f(r)); }
export function onRipple(fn: (r: Ripple) => void) { rippleSubs.add(fn); return () => { rippleSubs.delete(fn); }; }

const pulseSubs = new Set<() => void>();
/** Fired only when a REAL new message arrives from a live room (useLiveWire). */
export function emitLivePulse() { pulseSubs.forEach((f) => f()); }
export function onLivePulse(fn: () => void) { pulseSubs.add(fn); return () => { pulseSubs.delete(fn); }; }

const toneSubs = new Set<(t: Tone) => void>();
export function setTone(t: Tone) { if (living.tone === t) return; living.tone = t; toneSubs.forEach((f) => f(t)); }
export function onTone(fn: (t: Tone) => void) { toneSubs.add(fn); return () => { toneSubs.delete(fn); }; }

/** Film loader requests from the marquee / ledger / trainer cards ("play this session in the hero"). */
export function playInHero(roomId: string) {
  if (typeof window === 'undefined') return;
  window.location.hash = `film=${roomId}`;
  (document.getElementById('live') ?? document.getElementById('top'))?.scrollIntoView({ behavior: living.reduced ? 'auto' : 'smooth', block: 'start' });
}
