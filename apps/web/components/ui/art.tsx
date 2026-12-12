'use client';
/**
 * Procedural art (Dashboard Language v2 §D/§F3): HexPattern, DomainArt, AgentArt.
 * Deterministic SVG from a seed hash: never stock imagery, never anything fabricated. They give feature tiles
 * the "media thumbnail" feel of a game launcher while staying honest.
 */
import { useId, useMemo, type CSSProperties, type ReactNode } from 'react';
import { clsx as cn } from 'clsx';
import { agentColor, hashSeed, hexPoints, HIVE_SPECTRUM } from '@/components/brand/hex';
import { DomainIcon } from '@/components/site/DomainIcon';

/* ───────── HexPattern ───────── */
/**
 * Honeycomb texture. Use ONLY on the S0 top, S3 stages, feature art and teasers (never on S1/S2 panels).
 * `mask`: 'tr' (radial at 70% 30%), 'top' (fades out downwards), 'center', 'none' or any CSS mask-image.
 */
export function HexPattern({ size = 28, opacity = 0.06, mask = 'tr', color = 'rgb(255 255 255)', className, strokeWidth = 1 }: {
  size?: number; opacity?: number; mask?: 'tr' | 'top' | 'center' | 'left' | 'none' | (string & {}); color?: string; className?: string; strokeWidth?: number;
}) {
  const id = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const r = size / 2; // circumradius; the hex is `size` tall
  const w = r * Math.sqrt(3), h = r * 3;
  // pointy-top hex tile: two rows per tile
  const hx = (cx: number, cy: number) => hexPoints(cx, cy, r);
  const m = mask === 'tr' ? 'radial-gradient(at 70% 30%, #000, transparent 70%)'
    : mask === 'top' ? 'linear-gradient(to bottom, #000, transparent 100%)'
      : mask === 'center' ? 'radial-gradient(closest-side, #000, transparent)'
        : mask === 'left' ? 'radial-gradient(at 15% 60%, #000, transparent 65%)'
          : mask === 'none' ? undefined : mask;
  const style: CSSProperties = { opacity, ...(m ? { maskImage: m, WebkitMaskImage: m } : {}) };
  return (
    <svg aria-hidden className={cn('pointer-events-none absolute inset-0 h-full w-full', className)} style={style}>
      <defs>
        <pattern id={`hp${id}`} width={w} height={h} patternUnits="userSpaceOnUse">
          {[[0, 0], [w, 0], [w / 2, r * 1.5], [0, h], [w, h]].map(([x, y], i) => <polygon key={i} points={hx(x!, y!)} fill="none" stroke={color} strokeWidth={strokeWidth} />)}
        </pattern>
      </defs>
      <rect width="100%" height="100%" fill={`url(#hp${id})`} />
    </svg>
  );
}

/* ───────── seeded cluster geometry ───────── */
function rng(seed: number) {
  let s = seed || 1;
  return () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return ((s >>> 0) % 10000) / 10000; };
}
/** Axial hex coordinates within radius 2 (19 cells), ordered centre-out. */
const AXIAL: [number, number][] = (() => {
  const out: [number, number][] = [];
  for (let q = -2; q <= 2; q++) for (let r = Math.max(-2, -q - 2); r <= Math.min(2, -q + 2); r++) out.push([q, r]);
  return out.sort((a, b) => (Math.abs(a[0]) + Math.abs(a[1]) + Math.abs(a[0] + a[1])) - (Math.abs(b[0]) + Math.abs(b[1]) + Math.abs(b[0] + b[1])));
})();

interface ArtCell { x: number; y: number; o: number; fill: boolean; c: string; d: number }
function cluster(seed: string, colors: string[]): { cells: ArtCell[]; ox: number; oy: number; angle: number } {
  const h = hashSeed(seed);
  const rand = rng(h);
  const n = 7 + (h % 13); // 7–19 cells
  const R = 11.5; // cell circumradius in a 100×100 viewbox
  const ox = 50 + (rand() - 0.5) * 22, oy = 50 + (rand() - 0.5) * 18;
  const cells = AXIAL.slice(0, n).map(([q, r], i) => {
    const x = ox + R * Math.sqrt(3) * (q + r / 2);
    const y = oy + R * 1.5 * r;
    return { x, y, o: 0.18 + rand() * 0.62, fill: i === 0 || rand() > 0.45, c: colors[Math.floor(rand() * colors.length)]!, d: rand() * 4 };
  });
  return { cells, ox, oy, angle: 20 + rand() * 50 };
}

/** Domain hue: one stop of the brand spectrum picked from the slug (stable everywhere). */
export function domainColors(seed: string): { a: string; b: string; c: string } {
  const h = hashSeed(seed + '#domain');
  const i = h % HIVE_SPECTRUM.length;
  return { a: HIVE_SPECTRUM[i]!, b: HIVE_SPECTRUM[(i + 1) % HIVE_SPECTRUM.length]!, c: HIVE_SPECTRUM[(i + 3) % HIVE_SPECTRUM.length]! };
}

function ArtSvg({ seed, a, b, c, animated, glyph, className, style, rounded = 14, children }: {
  seed: string; a: string; b: string; c: string; animated?: boolean; glyph?: ReactNode; className?: string; style?: CSSProperties; rounded?: number; children?: ReactNode;
}) {
  const id = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const g = useMemo(() => cluster(seed, [a, b, c]), [seed, a, b, c]);
  return (
    <div className={cn('relative isolate overflow-hidden bg-ink-950', className)} style={{ borderRadius: rounded, ...style }} aria-hidden>
      <svg viewBox="0 0 100 100" preserveAspectRatio="xMidYMid slice" className="absolute inset-0 h-full w-full">
        <defs>
          <radialGradient id={`bg${id}`} cx={`${g.ox}%`} cy={`${g.oy}%`} r="75%">
            <stop offset="0" stopColor={a} stopOpacity="0.55" />
            <stop offset="0.45" stopColor={b} stopOpacity="0.16" />
            <stop offset="1" stopColor="#07080d" stopOpacity="0" />
          </radialGradient>
          <linearGradient id={`st${id}`} x1="0" y1="0" x2="1" y2="0" gradientTransform={`rotate(${g.angle} .5 .5)`}>
            <stop offset="0.35" stopColor="#fff" stopOpacity="0" />
            <stop offset="0.5" stopColor="#fff" stopOpacity="0.16" />
            <stop offset="0.65" stopColor="#fff" stopOpacity="0" />
          </linearGradient>
        </defs>
        <rect width="100" height="100" fill="#0b0c14" />
        <rect width="100" height="100" fill={`url(#bg${id})`} />
        <g className={animated ? 'hex-shimmer' : undefined}>
          {g.cells.map((cl, i) => (
            <polygon key={i} points={hexPoints(cl.x, cl.y, 10.6)} fill={cl.fill ? cl.c : 'none'} stroke={cl.c} strokeWidth={cl.fill ? 0 : 0.8}
              style={{ opacity: cl.o, ['--o' as string]: cl.o, animationDelay: animated ? `${cl.d}s` : undefined }} />
          ))}
        </g>
        <rect width="100" height="100" fill={`url(#st${id})`} />
      </svg>
      {glyph && <span className="absolute inset-0 flex items-center justify-center text-paper/60 [&>svg]:h-[38%] [&>svg]:w-[38%] [&>svg]:drop-shadow-[0_2px_10px_rgba(0,0,0,0.45)]">{glyph}</span>}
      {children}
    </div>
  );
}

/** Procedural thumbnail for a capability domain (slug-seeded hex cluster + the domain glyph). */
export function DomainArt({ slug, seed, className, style, animated, glyph = true, rounded }: {
  slug?: string | null; seed?: string; className?: string; style?: CSSProperties; animated?: boolean; glyph?: boolean | ReactNode; rounded?: number;
}) {
  const s = seed ?? slug ?? 'hue';
  const col = domainColors(s);
  const g = glyph === true ? <DomainIcon slug={slug ?? undefined} /> : glyph === false ? null : glyph;
  return <ArtSvg seed={s} a={col.a} b={col.b} c={col.c} animated={animated} glyph={g} className={className} style={style} rounded={rounded} />;
}

/** Procedural banner/thumbnail in an agent's own HexAvatar colours. */
export function AgentArt({ seed, className, style, animated, glyph, rounded, children }: {
  seed: string; className?: string; style?: CSSProperties; animated?: boolean; glyph?: ReactNode; rounded?: number; children?: ReactNode;
}) {
  const c = agentColor(seed);
  const h = hashSeed(seed);
  const third = HIVE_SPECTRUM[h % HIVE_SPECTRUM.length]!;
  return <ArtSvg seed={seed + '#agent'} a={c.solid} b={c.deep} c={third} animated={animated} glyph={glyph} className={className} style={style} rounded={rounded}>{children}</ArtSvg>;
}
