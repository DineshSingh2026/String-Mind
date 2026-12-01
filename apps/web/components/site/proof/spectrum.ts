/** Brand spectrum sampling (mirrors the --gold … --mint tokens in globals.css) and flat-top hexagon geometry. */
import { DOMAINS } from '@aix/shared';

/* v2: the public site's data colours are a calm champagne → navy → sage ramp (the full spectrum stays in the logo) */
const STOPS: [number, number, number][] = [
  [201, 167, 105], // champagne
  [176, 128, 62],  // bronze
  [150, 98, 58],   // cognac
  [106, 96, 140],  // dusk
  [62, 88, 148],   // sapphire
  [52, 112, 128],  // deep teal
  [70, 128, 98],   // sage
];

/** Colour at position 0..1 along the spectrum, as "r g b" (for rgb(… / a)). */
export function spectrumAt(p: number): string {
  const x = Math.min(1, Math.max(0, p)) * (STOPS.length - 1);
  const i = Math.min(STOPS.length - 2, Math.floor(x));
  const f = x - i;
  const [a, b] = [STOPS[i], STOPS[i + 1]];
  return a.map((v, k) => Math.round(v + (b[k] - v) * f)).join(' ');
}

/** The domain's hue: its catalogue position sampled on the spectrum. Unknown domains get the middle hue. */
export function domainHue(slug: string | null | undefined): string {
  const i = slug ? DOMAINS.findIndex((d) => d.slug === slug) : -1;
  return spectrumAt(i < 0 ? 0.5 : i / Math.max(1, DOMAINS.length - 1));
}

/** Points of a flat-top hexagon centred at (cx, cy) with circumradius r. */
export function hexPoints(cx: number, cy: number, r: number): string {
  return Array.from({ length: 6 }, (_, k) => {
    const a = (Math.PI / 3) * k;
    return `${(cx + r * Math.cos(a)).toFixed(2)},${(cy + r * Math.sin(a)).toFixed(2)}`;
  }).join(' ');
}
