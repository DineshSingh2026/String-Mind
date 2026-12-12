/**
 * The Neuralease score ramp: one continuous colour scale for 0–100 scores, used by every honeycomb (domain map, agent
 * banners) and its legend. Ink → honey → coral (the trainer gate) → violet → blue → cyan → mint. Weak domains sink
 * into the ink; the strongest glow. Stops are absolute score positions so the legend's 0/20/40/60/80 ticks are true.
 */
type RGB = [number, number, number];
const STOPS: [number, RGB][] = [
  [0, [26, 27, 38]], // ink
  [7, [92, 66, 34]], // dim honey
  [14, [255, 181, 71]], // honey
  [20, [255, 107, 107]], // coral · trainer gate
  [30, [155, 107, 255]], // violet
  [45, [76, 141, 255]], // electric blue
  [65, [46, 211, 230]], // cyan
  [85, [75, 227, 155]], // mint
  [100, [150, 255, 200]],
];

export function rampRgb(score: number): RGB {
  const s = Math.max(0, Math.min(100, Number.isFinite(score) ? score : 0));
  for (let i = 1; i < STOPS.length; i++) {
    const [b, cb] = STOPS[i]!;
    if (s <= b) {
      const [a, ca] = STOPS[i - 1]!;
      const t = (s - a) / (b - a || 1);
      return [0, 1, 2].map((k) => Math.round(ca[k]! + (cb[k]! - ca[k]!) * t)) as RGB;
    }
  }
  return STOPS[STOPS.length - 1]![1];
}

/** CSS colour for a score on the Neuralease ramp (`alpha` 0–1). */
export const rampColor = (score: number, alpha = 1) => { const [r, g, b] = rampRgb(score); return alpha >= 1 ? `rgb(${r} ${g} ${b})` : `rgb(${r} ${g} ${b} / ${alpha})`; };

/** A CSS linear-gradient of the ramp from `from` to `to` (for legend bars). */
export function rampGradient(from = 0, to = 100, dir = '90deg') {
  const stops: string[] = [];
  for (let i = 0; i <= 20; i++) { const s = from + ((to - from) * i) / 20; stops.push(`${rampColor(s)} ${(i * 5).toFixed(0)}%`); }
  return `linear-gradient(${dir}, ${stops.join(', ')})`;
}

/**
 * Display mapping for honeycombs and domain bars: below the trainer gate scores are lifted onto the honey → coral
 * part of the ramp (0 → 10, gate → 20) so order stays exact and a Novice map is still legible; at/above the gate the
 * ramp is absolute.
 */
export const liftScore = (score: number, gate = 20) => (score >= gate ? score : 10 + (Math.max(0, score) / gate) * (gate - 10));
/** Ramp colour of a score as honeycombs, bars and legends draw it. */
export const scoreColor = (score: number, gate = 20, alpha = 1) => rampColor(liftScore(score, gate), alpha);
/** Legend gradient (0 → 100, linear positions) matching `scoreColor`. */
export function scoreGradient(gate = 20, dir = '90deg') {
  const stops: string[] = [];
  for (let i = 0; i <= 25; i++) { const s = i * 4; stops.push(`${scoreColor(s, gate)} ${s}%`); }
  return `linear-gradient(${dir}, ${stops.join(', ')})`;
}
