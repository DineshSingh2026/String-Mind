/** Geometry + colour helpers for the training film. Pure, no React. Flat-top hexagons everywhere. */
import { HIVE_SPECTRUM } from '@/components/brand/hex';

export type RGB3 = [number, number, number];

/* v2: calm champagne → navy → sage ramp for public-site data (the full spectrum stays in the logo) */
const STOPS: RGB3[] = [
  [201, 167, 105], // champagne
  [176, 128, 62],  // bronze
  [150, 98, 58],   // cognac
  [106, 96, 140],  // dusk
  [62, 88, 148],   // sapphire
  [52, 112, 128],  // deep teal
  [70, 128, 98],   // sage
];
void HIVE_SPECTRUM;

/** Brand spectrum (honey → mint, open ended) sampled at t ∈ [0,1]. */
export function spectrum(t: number): RGB3 {
  const x = Math.max(0, Math.min(1, t)) * (STOPS.length - 1);
  const i = Math.min(STOPS.length - 2, Math.floor(x));
  const f = x - i;
  const a = STOPS[i], b = STOPS[i + 1];
  return [Math.round(a[0] + (b[0] - a[0]) * f), Math.round(a[1] + (b[1] - a[1]) * f), Math.round(a[2] + (b[2] - a[2]) * f)];
}

export const rgb = (c: RGB3, a = 1) => (a >= 1 ? `rgb(${c[0]} ${c[1]} ${c[2]})` : `rgb(${c[0]} ${c[1]} ${c[2]} / ${a})`);

/** Shift a colour's hue by `deg` degrees (for the ±40° ring variation in the cores). */
export function hueShift([r, g, b]: RGB3, deg: number): RGB3 {
  const rn = r / 255, gn = g / 255, bn = b / 255;
  const max = Math.max(rn, gn, bn), min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  let h = 0, s = 0;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    h = max === rn ? (gn - bn) / d + (gn < bn ? 6 : 0) : max === gn ? (bn - rn) / d + 2 : (rn - gn) / d + 4;
    h /= 6;
  }
  h = (((h * 360 + deg) % 360) + 360) % 360 / 360;
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  const k = (tt: number) => {
    let t = tt; if (t < 0) t += 1; if (t > 1) t -= 1;
    if (t < 1 / 6) return p + (q - p) * 6 * t;
    if (t < 1 / 2) return q;
    if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
    return p;
  };
  return s === 0 ? [r, g, b] : [Math.round(k(h + 1 / 3) * 255), Math.round(k(h) * 255), Math.round(k(h - 1 / 3) * 255)];
}

/** Flat-top hexagon points around (cx, cy), circumradius r. */
export function flatHex(cx: number, cy: number, r: number): string {
  let s = '';
  for (let k = 0; k < 6; k++) {
    const a = (Math.PI / 3) * k;
    s += `${(cx + r * Math.cos(a)).toFixed(2)},${(cy + r * Math.sin(a)).toFixed(2)} `;
  }
  return s.trim();
}

export interface CoreCell { i: number; x: number; y: number; ring: number; angle: number }

/** 37 cells (rings 0..3) of a flat-top honeycomb centred on 0,0, ordered centre outward. `r` = cell circumradius. */
export function coreCells(r: number): CoreCell[] {
  const out: CoreCell[] = [];
  const R = 3;
  for (let q = -R; q <= R; q++) {
    for (let s = Math.max(-R, -q - R); s <= Math.min(R, -q + R); s++) {
      const x = r * 1.5 * q;
      const y = r * Math.sqrt(3) * (s + q / 2);
      const ring = Math.max(Math.abs(q), Math.abs(s), Math.abs(q + s));
      out.push({ i: 0, x, y, ring, angle: Math.atan2(y, x) });
    }
  }
  out.sort((a, b) => a.ring - b.ring || a.angle - b.angle);
  return out.map((c, i) => ({ ...c, i }));
}

export const CORE_CELLS = 37;

/* ───────────── stage layouts (viewBox units; the stage box keeps the same aspect) ───────────── */

export type LayoutKind = 'wide' | 'tablet' | 'phone';

export interface StageLayout {
  kind: LayoutKind;
  w: number;
  h: number;
  trainer: { x: number; y: number };
  learner: { x: number; y: number };
  cell: number;
  lens: { x: number; y: number; r: number };
  rail: { x0: number; x1: number; y: number };
  /** label font size (viewBox units) — ≥ 13 CSS px at the stage's rendered size */
  font: number;
  vertical: boolean;
}

export const LAYOUTS: Record<LayoutKind, StageLayout> = {
  wide: { kind: 'wide', w: 1600, h: 900, trainer: { x: 352, y: 372 }, learner: { x: 1248, y: 372 }, cell: 25, lens: { x: 800, y: 150, r: 64 }, rail: { x0: 180, x1: 1420, y: 808 }, font: 22, vertical: false },
  tablet: { kind: 'tablet', w: 1200, h: 900, trainer: { x: 270, y: 400 }, learner: { x: 930, y: 400 }, cell: 25, lens: { x: 600, y: 150, r: 62 }, rail: { x0: 110, x1: 1090, y: 806 }, font: 26, vertical: false },
  phone: { kind: 'phone', w: 900, h: 1250, trainer: { x: 450, y: 285 }, learner: { x: 450, y: 770 }, cell: 32, lens: { x: 772, y: 420, r: 60 }, rail: { x0: 90, x1: 810, y: 1150 }, font: 36, vertical: true },
};

/** Cubic beam from trainer edge to learner edge; control points lifted (or an S curve when vertical). */
export function beamPath(L: StageLayout, lane = 0): { d: string; at: (p: number) => { x: number; y: number } } {
  const span = L.cell * 1.5 * 3 + L.cell; // core half-width
  let p0, p1, p2, p3;
  if (L.vertical) {
    const yOff = L.cell * Math.sqrt(3) * 3.5;
    p0 = { x: L.trainer.x, y: L.trainer.y + yOff };
    p3 = { x: L.learner.x, y: L.learner.y - yOff };
    const dx = 160 + lane * 24;
    p1 = { x: p0.x + dx, y: p0.y + (p3.y - p0.y) * 0.35 };
    p2 = { x: p3.x - dx, y: p0.y + (p3.y - p0.y) * 0.65 };
  } else {
    p0 = { x: L.trainer.x + span, y: L.trainer.y - L.cell };
    p3 = { x: L.learner.x - span, y: L.learner.y - L.cell };
    const lift = L.h * 0.28 + lane * 10;
    p1 = { x: p0.x + (p3.x - p0.x) * 0.3, y: L.trainer.y - lift };
    p2 = { x: p0.x + (p3.x - p0.x) * 0.7, y: L.learner.y - lift };
  }
  const at = (t: number) => {
    const u = 1 - t;
    return {
      x: u * u * u * p0.x + 3 * u * u * t * p1.x + 3 * u * t * t * p2.x + t * t * t * p3.x,
      y: u * u * u * p0.y + 3 * u * u * t * p1.y + 3 * u * t * t * p2.y + t * t * t * p3.y,
    };
  };
  return { d: `M${p0.x},${p0.y} C${p1.x},${p1.y} ${p2.x},${p2.y} ${p3.x},${p3.y}`, at };
}

/** Return stream path (learner → trainer), below the midline. */
export function returnPath(L: StageLayout): { d: string; at: (p: number) => { x: number; y: number } } {
  const span = L.cell * 1.5 * 3 + L.cell;
  let p0, p1, p2, p3;
  if (L.vertical) {
    const yOff = L.cell * Math.sqrt(3) * 3.5;
    p0 = { x: L.learner.x - 40, y: L.learner.y - yOff };
    p3 = { x: L.trainer.x - 40, y: L.trainer.y + yOff };
    p1 = { x: p0.x - 150, y: p0.y - (p0.y - p3.y) * 0.35 };
    p2 = { x: p3.x - 150, y: p0.y - (p0.y - p3.y) * 0.65 };
  } else {
    p0 = { x: L.learner.x - span, y: L.learner.y + L.cell * 1.2 };
    p3 = { x: L.trainer.x + span, y: L.trainer.y + L.cell * 1.2 };
    p1 = { x: p0.x - (p0.x - p3.x) * 0.3, y: L.learner.y + L.h * 0.12 };
    p2 = { x: p0.x - (p0.x - p3.x) * 0.7, y: L.trainer.y + L.h * 0.12 };
  }
  const at = (t: number) => {
    const u = 1 - t;
    return {
      x: u * u * u * p0.x + 3 * u * u * t * p1.x + 3 * u * t * t * p2.x + t * t * t * p3.x,
      y: u * u * u * p0.y + 3 * u * u * t * p1.y + 3 * u * t * t * p2.y + t * t * t * p3.y,
    };
  };
  return { d: `M${p0.x},${p0.y} C${p1.x},${p1.y} ${p2.x},${p2.y} ${p3.x},${p3.y}`, at };
}

/* ───────────── easing / time helpers ───────────── */

/** cubic-bezier(x1,y1,x2,y2) evaluator (Newton + bisection), for the spec's easings. */
export function bezier(x1: number, y1: number, x2: number, y2: number) {
  const cx = 3 * x1, bx = 3 * (x2 - x1) - cx, ax = 1 - cx - bx;
  const cy = 3 * y1, by = 3 * (y2 - y1) - cy, ay = 1 - cy - by;
  const sx = (t: number) => ((ax * t + bx) * t + cx) * t;
  const sy = (t: number) => ((ay * t + by) * t + cy) * t;
  const dx = (t: number) => (3 * ax * t + 2 * bx) * t + cx;
  return (x: number) => {
    if (x <= 0) return 0; if (x >= 1) return 1;
    let t = x;
    for (let i = 0; i < 6; i++) { const e = sx(t) - x; const d = dx(t); if (Math.abs(e) < 1e-4 || Math.abs(d) < 1e-6) break; t -= e / d; }
    return sy(Math.max(0, Math.min(1, t)));
  };
}
export const easeOut = bezier(0.22, 1, 0.36, 1);
export const easeTravel = bezier(0.65, 0, 0.35, 1);
export const easeInOutCubic = (x: number) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);

/** progress of `t` through [a, a+d], clamped 0..1 */
export const prog = (t: number, a: number, d: number) => (d <= 0 ? (t >= a ? 1 : 0) : Math.max(0, Math.min(1, (t - a) / d)));

/** Damped spring step response (unit mass) — deterministic for scrubbing: value at time s after release, 0 → 1. */
export function springAt(s: number, stiffness: number, damping: number) {
  if (s <= 0) return 0;
  const w0 = Math.sqrt(stiffness);
  const zeta = damping / (2 * w0);
  if (zeta < 1) {
    const wd = w0 * Math.sqrt(1 - zeta * zeta);
    return 1 - Math.exp(-zeta * w0 * s) * (Math.cos(wd * s) + (zeta * w0 / wd) * Math.sin(wd * s));
  }
  return 1 - Math.exp(-w0 * s) * (1 + w0 * s);
}

/** Deterministic 0..1 hash of a string (same as fx/hooks hash01, kept here so this module stays server-safe). */
export function hash01(s: string, salt = 0) {
  let h = 2166136261 ^ salt;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return ((h >>> 0) % 100000) / 100000;
}

/** 70-cell flat-top honeycomb filling the stage (DOMAINS order), for the wide-shot cold open. viewBox units. */
export function hiveGrid(L: StageLayout, count: number) {
  const cols = L.vertical ? 7 : 10;
  const rows = Math.ceil(count / cols);
  const r = Math.min((L.w * 0.86) / (1.5 * (cols - 1) + 2), (L.h * 0.8) / (Math.sqrt(3) * (rows + 0.5)));
  const gw = 1.5 * r * (cols - 1) + 2 * r;
  const gh = Math.sqrt(3) * r * (rows + 0.5);
  const x0 = (L.w - gw) / 2 + r;
  const y0 = (L.h - gh) / 2 + (Math.sqrt(3) * r) / 2;
  return {
    r,
    cells: Array.from({ length: count }, (_, i) => {
      const col = i % cols, row = Math.floor(i / cols);
      return { x: x0 + col * 1.5 * r, y: y0 + row * Math.sqrt(3) * r + (col % 2) * (Math.sqrt(3) * r) / 2 };
    }),
  };
}

/** Half extents of a 37-cell core in viewBox units. */
export const coreHalf = (L: StageLayout) => ({ w: L.cell * 1.5 * 3 + L.cell, h: L.cell * Math.sqrt(3) * 3.5 });
