import { useId } from 'react';
import Link from 'next/link';
import { clsx as cn } from 'clsx';

/**
 * Neuralease brand. Palette: honey → magenta → violet → cyan (same stops in scripts/brand-assets.mjs).
 * Mark ("Wide Hive"): the seven hive cells, turned flat, become neurons; a signal runs through five of them in the
 * shape of an N and the two side cells stay quiet. Geometry is on a 48×48 grid and is shared with app/icon.svg,
 * the app icons and the OG image (scripts/brand-assets.mjs).
 */
export const BRAND_STOPS = [[0, '#FFB547'], [0.35, '#FF4FA3'], [0.7, '#9B6BFF'], [1, '#2ED3E6']] as const;

/** Flat-top hexagon centred on (cx, cy) with circumradius r. */
function flatHex(cx: number, cy: number, r: number) {
  return [0, 1, 2, 3, 4, 5].map((k) => {
    const a = (60 * k * Math.PI) / 180;
    return `${Math.round((cx + r * Math.cos(a)) * 100) / 100},${Math.round((cy + r * Math.sin(a)) * 100) / 100}`;
  }).join(' ');
}

/** Cell centres: 0 centre, 1 lower-right, 2 bottom, 3 lower-left, 4 upper-left, 5 top, 6 upper-right. */
export const HIVE_NODES: [number, number][] = [[24, 24], [35.43, 30.6], [24, 37.2], [12.57, 30.6], [12.57, 17.4], [24, 10.8], [35.43, 17.4]];
const SIGNAL = [3, 4, 0, 1, 6];
const QUIET = [2, 5];
const N_PATH = 'M' + SIGNAL.map((i) => HIVE_NODES[i]!.join(' ')).join('L');
/** Each N segment is one hive spacing long; the pulse loop takes PULSE_S seconds. */
const SEG = 13.2, N_LEN = SEG * 4, PULSE_S = 2.6;

export function LogoMark({ size = 36, className, animate = false, tone = 'color' }: {
  size?: number; className?: string;
  /** cells pop in one by one on mount (skipped under prefers-reduced-motion) */
  animate?: boolean;
  /** 'mono' renders a flat single-colour mark using currentColor */
  tone?: 'color' | 'mono';
}) {
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const grad = `nl-grad-${uid}`, cores = `nl-cores-${uid}`;
  const mono = tone === 'mono';
  const paint = mono ? 'currentColor' : `url(#${grad})`;
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" className={cn('shrink-0', animate && 'hm-mark-pop', className)} aria-hidden fill="none">
      <defs>
        {!mono && (
          <linearGradient id={grad} x1="4" y1="4" x2="44" y2="44" gradientUnits="userSpaceOnUse">
            {BRAND_STOPS.map(([o, c]) => <stop key={c} offset={o} stopColor={c} />)}
          </linearGradient>
        )}
        {/* white neuron cores are cut out so the mark works on any background */}
        <mask id={cores} maskUnits="userSpaceOnUse" x="0" y="0" width="48" height="48">
          <rect width="48" height="48" fill="white" />
          {SIGNAL.map((i) => <polygon key={i} points={flatHex(HIVE_NODES[i]![0], HIVE_NODES[i]![1], 2)} fill="black" />)}
        </mask>
      </defs>
      <path d={N_PATH} stroke={paint} strokeWidth="2.8" strokeLinejoin="round" />
      <g mask={`url(#${cores})`}>
        {HIVE_NODES.map(([x, y], i) => (
          <polygon key={i} points={flatHex(x, y, 5.6)} fill={paint} fillOpacity={QUIET.includes(i) ? 0.3 : 1}
            className="hm-cell" style={{ animationDelay: `${0.08 + SIGNAL.indexOf(i) * 0.08}s` }}>
            {/* the two quiet cells breathe, waiting to join */}
            {QUIET.includes(i) && <animate attributeName="fill-opacity" values="0.3;0.6;0.3" dur="3.2s" begin={`${i * 0.4}s`} repeatCount="indefinite" />}
          </polygon>
        ))}
      </g>
      {/* Always-on motion (brand rule: the logo is never static). SMIL, so CSS reduced-motion overrides can't freeze it. */}
      {/* a signal travels the N; each neuron fires (ring) as the signal reaches it */}
      <path d={N_PATH} stroke={mono ? 'currentColor' : '#fff'} strokeOpacity={mono ? 0.55 : 1} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"
        strokeDasharray={`5 ${N_LEN}`}>
        <animate attributeName="stroke-dashoffset" from={N_LEN + 5} to="0" dur={`${PULSE_S}s`} repeatCount="indefinite" />
      </path>
      {SIGNAL.map((n, k) => (
        <polygon key={n} points={flatHex(HIVE_NODES[n]![0], HIVE_NODES[n]![1], 7.2)} stroke={paint} strokeWidth="1.1" strokeOpacity="0">
          <animate attributeName="stroke-opacity" values="0;0.9;0" keyTimes="0;0.12;0.4" dur={`${PULSE_S}s`}
            begin={`${(k * SEG * PULSE_S) / (N_LEN + 5)}s`} repeatCount="indefinite" />
        </polygon>
      ))}
    </svg>
  );
}

/* "Neural Script" wordmark: custom monoline lowercase letters on a 16-unit x-height; the "l" carries a neuron node. */
const LETTERS: Record<string, { w: number; d: string; node?: boolean }> = {
  N: { w: 20, d: 'M2 20V-3L18 20V-3' },
  n: { w: 18, d: 'M2 20V4M2 11a7 7 0 0 1 14 0v9' },
  e: { w: 20, d: 'M2 12h16A8 8 0 1 0 15.66 17.66' },
  u: { w: 18, d: 'M2 4v9a7 7 0 0 0 14 0M16 4v16' },
  r: { w: 13, d: 'M2 4v16M2 13a9 9 0 0 1 9-9' },
  a: { w: 20, d: 'M18 4v16M10 4a8 8 0 1 0 0 16a8 8 0 1 0 0-16' },
  l: { w: 6, d: 'M3 -3V20', node: true },
  s: { w: 18, d: 'M15.5 7C13.5 3.5 2.5 3.5 2.5 8c0 4.5 13.5 3 13.5 8c0 5-12 5-14 1' },
  '.': { w: 6, d: 'M3 18.2h0.01' },
  A: { w: 20, d: 'M2 20L10 -3L18 20M5 12.5H15' },
  I: { w: 6, d: 'M3 -3V20' },
};
const GAP = 3.4;
const GLYPHS = (() => { let x = 0; return [...'Neuralease.AI'].map((ch, i) => { const g = { ch, i, x, ...LETTERS[ch]! }; x += g.w + GAP; return g; }); })();
const WM_W = GLYPHS.reduce((s, g) => s + g.w + GAP, 0) + 2;
const WM_H = 37;
/** Gradient span in wordmark units: covers "neural"; "ease" is drawn in the text colour. */
const GRAD_W = 116;

/**
 * Neuralease wordmark, sized by the surrounding font size (className text-[…]). "neural" is in the brand gradient,
 * "ease" follows the text colour (currentColor). `variant` is kept for older call sites; both render the same word.
 */
export function Wordmark({ className, mono = false }: { className?: string; variant?: 'short' | 'full'; mono?: boolean }) {
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const scale = 1.15; // em per wordmark height
  return (
    <svg viewBox={`-2 -14 ${WM_W} ${WM_H}`} role="img" aria-label="Neuralease.AI" fill="none"
      className={cn('inline-block shrink-0 text-fg', className)} style={{ height: `${scale}em`, width: `${(scale * WM_W) / WM_H}em`, verticalAlign: '-0.2em' }}>
      {!mono && (
        <defs>
          {GLYPHS.filter((g) => g.i < 6).map((g) => (
            <linearGradient key={g.i} id={`nl-wm-${uid}-${g.i}`} x1={-g.x} y1="0" x2={GRAD_W - g.x} y2="0" gradientUnits="userSpaceOnUse">
              {BRAND_STOPS.map(([o, c]) => <stop key={c} offset={o} stopColor={c} />)}
            </linearGradient>
          ))}
        </defs>
      )}
      {GLYPHS.map((g) => {
        const paint = !mono && g.i < 6 ? `url(#nl-wm-${uid}-${g.i})` : 'currentColor';
        return (
          <g key={g.i} transform={`translate(${g.x} 0)`}>
            <path d={g.d} stroke={paint} strokeWidth="3.3" strokeLinecap="round" strokeLinejoin="round" />
            {g.node && <>
              {/* the neuron on the "l" fires continuously: a ring spreads out and the core glows */}
              <circle cx="3" cy="-8" r="3.4" stroke={paint} strokeWidth="1" fill="none">
                <animate attributeName="r" values="3.4;7" dur={`${PULSE_S}s`} repeatCount="indefinite" />
                <animate attributeName="stroke-opacity" values="0.9;0" dur={`${PULSE_S}s`} repeatCount="indefinite" />
              </circle>
              <circle cx="3" cy="-8" r="3.4" fill={paint} />
              <circle cx="3" cy="-8" r="1.3" fill="#fff">
                <animate attributeName="r" values="1.1;1.9;1.1" dur={`${PULSE_S}s`} repeatCount="indefinite" />
              </circle>
            </>}
          </g>
        );
      })}
    </svg>
  );
}

/**
 * Mark + wordmark, linked. Default is the lockup with the tagline; `compact` or `short` drop the tagline.
 * `tag` adds a small chip (e.g. ADMIN).
 */
export function Logo({ href = '/', compact, short, tag, size = 34, className }: {
  href?: string; compact?: boolean; short?: boolean; tag?: string; size?: number; className?: string;
}) {
  return (
    <Link href={href} className={cn('flex items-center gap-2.5', className)} aria-label="Neuralease.AI — Agent Intelligence Exchange, home">
      <LogoMark animate size={size} />
      <span className="flex flex-col leading-none">
        <span className="flex items-center gap-2">
          <Wordmark className="text-[20px] leading-none" />
          {tag && <span className="rounded-md border border-gold/40 bg-gold/10 px-1.5 py-[3px] text-[9.5px] font-bold leading-none tracking-[0.16em] text-gold">{tag}</span>}
        </span>
        {!compact && !short && <span className="mt-[5px] whitespace-nowrap text-[7.6px] font-semibold uppercase leading-none tracking-[0.15em] text-fg-subtle">Agent Intelligence Exchange</span>}
      </span>
    </Link>
  );
}
