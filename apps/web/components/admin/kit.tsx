'use client';
/**
 * Admin dashboard language v2 (docs/HUE_UI_KIT.md, "Hue dashboard language v2").
 *   NumberTween   — counts up on first view, tweens + flashes on change, final under reduced motion
 *   HexPattern    — honeycomb texture (Stage, feature art, teasers only)
 *   Stage         — S3 glass surface: orbiting mesh, honeycomb, spectrum edge light
 *   StageStat     — label/value cell for a Stage's bottom strip
 *   LiveChip      — pulsing pill: "LIVE · 2 SESSIONS" or a grey "QUIET · last 4m ago"
 *   FeatureTile   — game-like media tile with procedural art and a round play button
 *   HexArt        — deterministic honeycomb art from a seed (never stock, never invented data)
 *   MicroChart    — KPI bottom chart; never draws a run of zero buckets
 *   SegmentedControl — pill segmented control (gold sliding pill), same API as the kit's
 *   Select        — listbox (S4 popover, keyboard nav) replacing native <select>
 *   MeterRow      — score row with gate notches at 20 and 60
 *   Ticker        — marquee of real events; static list under reduced motion
 *   TeaserState   — premium empty state with the nearest real progress
 *   LiveEdge      — animated border sweep for cards holding live items
 *   CountdownRing — refresh countdown ring
 */
import Link from 'next/link';
import {
  Children, useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState,
  type CSSProperties, type KeyboardEvent as ReactKeyboardEvent, type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';
import { animate, motion, useReducedMotion } from 'framer-motion';
import { Check, ChevronDown, Play } from 'lucide-react';
import { clsx as cn } from 'clsx';
import { hashSeed, hexPoints } from '@/components/brand/hex';
import type { HueTone } from '@/components/ui/tokens';
import './admin-v2.css';

export const toneRGB = (t: HueTone) => (t === 'neutral' ? 'var(--fg-subtle)' : `var(--${t})`);
export const toneVars = (t: HueTone): CSSProperties => ({ ['--adm-tone' as string]: toneRGB(t), ['--tone' as string]: toneRGB(t) });

/* ───────────── reduced motion / visibility helpers ───────────── */

function useInViewOnce<T extends Element>(margin = '0px 0px -10% 0px') {
  const ref = useRef<T>(null);
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el || seen) return;
    if (typeof IntersectionObserver === 'undefined') { setSeen(true); return; }
    const io = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) { setSeen(true); io.disconnect(); } }, { rootMargin: margin });
    io.observe(el);
    return () => io.disconnect();
  }, [seen, margin]);
  return [ref, seen] as const;
}

/** Pauses CSS animations inside an element while it is off screen or the tab is hidden. */
export function usePauseOffscreen<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    let visible = true;
    const apply = () => { el.dataset.paused = !visible || document.hidden ? 'true' : 'false'; };
    const io = new IntersectionObserver((es) => { visible = es.some((e) => e.isIntersecting); apply(); });
    io.observe(el);
    document.addEventListener('visibilitychange', apply);
    return () => { io.disconnect(); document.removeEventListener('visibilitychange', apply); };
  }, []);
  return ref;
}

/* ───────────── NumberTween ───────────── */

const NUM_RE = /^([+\-−]?)([\d,]*\.?\d+)([kKMB%]?)$/;
/** Parse a preformatted numeric string ("180,100", "+0.8", "1.6M") so it can be tweened in the same shape. */
export function parseNumeric(s: string): { sign: string; n: number; decimals: number; suffix: string } | null {
  const m = NUM_RE.exec(s.trim());
  if (!m) return null;
  const raw = m[2]!.replace(/,/g, '');
  const n = Number(raw);
  if (!Number.isFinite(n)) return null;
  const decimals = raw.includes('.') ? raw.split('.')[1]!.length : 0;
  return { sign: m[1] ?? '', n, decimals, suffix: m[3] ?? '' };
}

const grouped = (n: number, d: number) => new Intl.NumberFormat('en-US', { minimumFractionDigits: d, maximumFractionDigits: d }).format(n);

/**
 * Animated number. Counts up from 0 the first time it scrolls into view (800–1200 ms, easeOutExpo), then tweens from
 * the old value on change and flashes mint (up) or coral (down). `value` may be a number or a numeric string.
 */
export function NumberTween({ value, format, decimals, className, flash = true }: {
  value: number | string | null | undefined; format?: (n: number) => string; decimals?: number; className?: string; flash?: boolean;
}) {
  const reduce = useReducedMotion();
  const [ref, seen] = useInViewOnce<HTMLSpanElement>();
  const parsed = typeof value === 'string' ? parseNumeric(value) : null;
  const target = typeof value === 'number' ? value : parsed ? parsed.n : null;
  const d = decimals ?? (parsed ? parsed.decimals : typeof value === 'number' && !Number.isInteger(value) ? 1 : 0);
  const fmt = useCallback((n: number) => {
    if (parsed) return `${parsed.sign}${grouped(n, parsed.decimals)}${parsed.suffix}`;
    return format ? format(n) : grouped(n, d);
  }, [parsed?.sign, parsed?.decimals, parsed?.suffix, format, d]); // eslint-disable-line react-hooks/exhaustive-deps
  const [shown, setShown] = useState<number>(reduce ? target ?? 0 : 0);
  const [dir, setDir] = useState<'up' | 'down' | null>(null);
  const last = useRef<number | null>(null);
  useEffect(() => {
    if (target == null) return;
    if (reduce) { setShown(target); last.current = target; return; }
    if (!seen) return;
    const from = last.current ?? 0;
    const first = last.current == null;
    if (from === target) { setShown(target); last.current = target; return; }
    const mag = Math.abs(target - from);
    const duration = first ? Math.min(1.2, 0.8 + Math.log10(mag + 1) * 0.08) : 0.6;
    const ctl = animate(from, target, { duration, ease: [0.16, 1, 0.3, 1], onUpdate: (v) => setShown(v) });
    if (!first && flash) {
      setDir(target > from ? 'up' : 'down');
      const t = setTimeout(() => setDir(null), 700);
      last.current = target;
      return () => { ctl.stop(); clearTimeout(t); };
    }
    last.current = target;
    return () => ctl.stop();
  }, [target, seen, reduce, flash]);
  if (value == null || (typeof value === 'string' && !parsed)) return <span className={className}>{value ?? '—'}</span>;
  return (
    <span ref={ref} className={cn('adm-tween', dir === 'up' && 'adm-flash-up', dir === 'down' && 'adm-flash-down', className)}>
      {fmt(reduce && target != null ? target : shown)}
    </span>
  );
}

/* ───────────── HexPattern ───────────── */

/** Honeycomb texture. Use only on Stage, feature art and teasers (never on plain panels). */
export function HexPattern({ className, opacity = 0.08, size = 28, mask }: { className?: string; opacity?: number; size?: number; mask?: string }) {
  const id = useId().replace(/[^a-zA-Z0-9]/g, '');
  const w = size * Math.sqrt(3);
  const h = size * 3;
  const r = size;
  const pts = (cx: number, cy: number) => hexPoints(cx, cy, r - 1.2);
  return (
    <svg aria-hidden className={cn('pointer-events-none absolute inset-0 h-full w-full', className)} style={mask ? { WebkitMaskImage: mask, maskImage: mask } : undefined}>
      <defs>
        <pattern id={`hx${id}`} width={w} height={h} patternUnits="userSpaceOnUse">
          <polygon points={pts(w / 2, r)} fill="none" stroke="white" strokeOpacity={opacity} strokeWidth="1" />
          <polygon points={pts(0, r * 2.5)} fill="none" stroke="white" strokeOpacity={opacity} strokeWidth="1" />
          <polygon points={pts(w, r * 2.5)} fill="none" stroke="white" strokeOpacity={opacity} strokeWidth="1" />
        </pattern>
      </defs>
      <rect width="100%" height="100%" fill={`url(#hx${id})`} />
    </svg>
  );
}

/* ───────────── Stage (S3) ───────────── */

/**
 * The page's single dominant surface. `lite` is the compact list-page header variant.
 * Mesh glow orbits slowly (transform only), honeycomb fades from the top-right, spectrum edge light on the border.
 */
export function Stage({ children, className, lite, tone = 'gold', as: As = 'section', label }: {
  children: ReactNode; className?: string; lite?: boolean; tone?: HueTone; as?: 'section' | 'header' | 'div'; label?: string;
}) {
  const ref = usePauseOffscreen<HTMLElement>();
  return (
    <As ref={ref as never} aria-label={label} className={cn('adm-stage', lite && 'adm-stage--lite', className)} style={toneVars(tone)}>
      <div className="adm-stage__mesh" aria-hidden><i /><i /><i /></div>
      <HexPattern className="adm-stage__hex" opacity={0.09} size={24} />
      <div className="relative z-[1] min-w-0">{children}</div>
    </As>
  );
}

export function StageStat({ label, value, unit, sub, tone, live, href }: { label: ReactNode; value: ReactNode; unit?: ReactNode; sub?: ReactNode; tone?: HueTone; live?: boolean; href?: string }) {
  const body = (
    <>
      <p className="t-eyebrow flex min-w-0 items-center gap-1.5 !text-[11px] !tracking-[0.14em]"><span className="truncate">{label}</span>{live && <PulseDot tone={tone ?? 'mint'} />}</p>
      <p className="mt-2 flex items-baseline gap-1 leading-none">
        <span className="adm-num text-[22px] text-fg sm:text-[24px]" style={tone ? { textShadow: `0 0 24px rgb(${toneRGB(tone)} / .35)` } : undefined}>{value}</span>
        {unit && <span className="adm-unit">{unit}</span>}
      </p>
      {sub && <p className="mt-1.5 truncate text-xs text-fg-subtle">{sub}</p>}
    </>
  );
  return href
    ? <Link href={href} className="adm-stage-stat group block min-w-0 adm-focus rounded-lg">{body}</Link>
    : <div className="adm-stage-stat min-w-0">{body}</div>;
}

export function StageStats({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn('adm-stage-stats grid grid-cols-2 gap-x-4 gap-y-4 sm:grid-cols-4', className)}>{children}</div>;
}

/* ───────────── live ───────────── */

export function PulseDot({ tone = 'mint', quiet, className }: { tone?: HueTone; quiet?: boolean; className?: string }) {
  return (
    <span aria-hidden className={cn('adm-pulse relative inline-flex h-2 w-2 shrink-0', quiet && 'adm-pulse--quiet', className)} style={toneVars(quiet ? 'neutral' : tone)}>
      <span className="adm-pulse__ring" /><span className="relative h-2 w-2 rounded-full" style={{ background: `rgb(var(--tone))` }} />
    </span>
  );
}

export function LiveChip({ label, quiet, tone = 'mint', className, href }: { label: ReactNode; quiet?: boolean; tone?: HueTone; className?: string; href?: string }) {
  const body = <><PulseDot tone={tone} quiet={quiet} /><span className="truncate">{label}</span></>;
  const cls = cn('adm-livechip', quiet && 'adm-livechip--quiet', className);
  return href ? <Link href={href} className={cn(cls, 'adm-focus')} style={toneVars(quiet ? 'neutral' : tone)}>{body}</Link>
    : <span className={cls} style={toneVars(quiet ? 'neutral' : tone)}>{body}</span>;
}

/** Wrap a card that holds a live item: a 1px conic border sweep (6s). Static border under reduced motion. */
export function LiveEdge({ children, className, tone = 'mint', on = true }: { children: ReactNode; className?: string; tone?: HueTone; on?: boolean }) {
  const ref = usePauseOffscreen<HTMLDivElement>();
  return <div ref={ref} className={cn('adm-live-edge', on && 'adm-live-edge--on', className)} style={toneVars(tone)}>{children}</div>;
}

/* ───────────── HexArt / FeatureTile ───────────── */

const SPECTRUM_TONES: HueTone[] = ['gold', 'coral', 'magenta', 'violet', 'electric', 'cyan', 'mint'];
export const seedTone = (seed: string): HueTone => SPECTRUM_TONES[hashSeed(seed) % SPECTRUM_TONES.length]!;

/** Axial hex coordinates for a compact cluster of n cells (spiral from the centre). */
function cluster(n: number): [number, number][] {
  const out: [number, number][] = [[0, 0]];
  const dirs: [number, number][] = [[1, 0], [1, -1], [0, -1], [-1, 0], [-1, 1], [0, 1]];
  for (let ring = 1; out.length < n; ring++) {
    let q = -ring, r = ring;
    for (let side = 0; side < 6 && out.length < n; side++) {
      for (let step = 0; step < ring && out.length < n; step++) { out.push([q, r]); q += dirs[side]![0]; r += dirs[side]![1]; }
    }
  }
  return out;
}

/**
 * Procedural honeycomb art, deterministic from `seed`: 7–19 cells at varying opacity, a radial glow in `tone`,
 * an optional centred glyph and a diagonal light streak. Cells shimmer one by one (opacity only).
 */
export function HexArt({ seed, tone, glyph, className, rounded = 14, still }: { seed: string; tone?: HueTone; glyph?: ReactNode; className?: string; rounded?: number; still?: boolean }) {
  const id = useId().replace(/[^a-zA-Z0-9]/g, '');
  const t = tone ?? seedTone(seed);
  const h = hashSeed(seed);
  const n = 7 + (h % 13);
  const cells = useMemo(() => cluster(n).map(([q, r], i) => {
    const s = 9.2;
    const x = 50 + s * Math.sqrt(3) * (q + r / 2);
    const y = 50 + s * 1.5 * r;
    const o = 0.18 + (((h >> (i % 24)) & 7) / 7) * 0.62;
    return { x, y, o, d: ((h >> (i % 20)) % 40) / 10 };
  }), [n, h]);
  const c = `rgb(${toneRGB(t)})`;
  const c2 = `rgb(${toneRGB(SPECTRUM_TONES[(SPECTRUM_TONES.indexOf(t) + 2) % SPECTRUM_TONES.length]!)})`;
  return (
    <span className={cn('adm-art relative block overflow-hidden', className)} style={{ borderRadius: rounded }} aria-hidden>
      <svg viewBox="0 0 100 100" preserveAspectRatio="xMidYMid slice" className="absolute inset-0 h-full w-full">
        <defs>
          <radialGradient id={`g${id}`} cx="50%" cy="45%" r="70%"><stop offset="0" stopColor={c} stopOpacity="0.55" /><stop offset="0.55" stopColor={c2} stopOpacity="0.16" /><stop offset="1" stopColor="#07080d" stopOpacity="0" /></radialGradient>
          <linearGradient id={`s${id}`} x1="0" y1="0" x2="1" y2="1"><stop offset="0.35" stopColor="white" stopOpacity="0" /><stop offset="0.5" stopColor="white" stopOpacity="0.16" /><stop offset="0.65" stopColor="white" stopOpacity="0" /></linearGradient>
          <linearGradient id={`c${id}`} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor={c} /><stop offset="1" stopColor={c2} /></linearGradient>
        </defs>
        <rect width="100" height="100" fill="#0b0c14" />
        <rect width="100" height="100" fill={`url(#g${id})`} />
        {cells.map((p, i) => (
          <polygon key={i} className={still ? undefined : 'adm-art__cell'} style={still ? undefined : { animationDelay: `${p.d}s` }}
            points={hexPoints(p.x, p.y, 8.2)} fill={`url(#c${id})`} fillOpacity={p.o} stroke="white" strokeOpacity={0.12} strokeWidth="0.5" />
        ))}
        <rect width="100" height="100" fill={`url(#s${id})`} />
      </svg>
      {glyph && <span className="absolute inset-0 flex items-center justify-center text-white/80 [&>svg]:h-[38%] [&>svg]:w-[38%] [&>svg]:drop-shadow-[0_2px_8px_rgb(0_0_0/.5)]">{glyph}</span>}
    </span>
  );
}

/** Game-like feature tile: art thumb, kicker/title/sub, round play button. `tall` puts the art full-bleed behind. */
export function FeatureTile({ kicker, title, sub, art, href, onPlay, playTone = 'magenta', badge, tall, className, live, playLabel = 'Open' }: {
  kicker: ReactNode; title: ReactNode; sub?: ReactNode; art: ReactNode; href?: string; onPlay?: () => void; playTone?: HueTone;
  badge?: ReactNode; tall?: boolean; className?: string; live?: boolean; playLabel?: string;
}) {
  const inner = (
    <>
      {tall ? <span className="absolute inset-0 -z-[1] [&>.adm-art]:h-full [&>.adm-art]:w-full">{art}</span> : <span className="h-16 w-16 shrink-0 [&>.adm-art]:h-full [&>.adm-art]:w-full">{art}</span>}
      {tall && <span className="adm-feature__scrim" aria-hidden />}
      <span className={cn('min-w-0 flex-1', tall && 'self-end')}>
        <span className="t-eyebrow flex min-w-0 items-center gap-1.5 !text-[11px] !tracking-[0.14em]">{live && <PulseDot tone="mint" />}<span className="truncate">{kicker}</span></span>
        <span className="mt-1.5 block truncate text-[16px] font-semibold leading-tight text-fg">{title}</span>
        {sub && <span className="mt-1 block truncate text-[13px] text-fg-muted">{sub}</span>}
      </span>
      {badge && <span className="absolute right-3 top-3">{badge}</span>}
      <span className={cn('adm-play', tall && 'self-end')} style={toneVars(playTone)} aria-hidden><Play className="h-[18px] w-[18px] translate-x-[1px] fill-current" /></span>
    </>
  );
  const cls = cn('adm-feature ax-spot group adm-focus', tall && 'adm-feature--tall', className);
  if (href) return <Link href={href} className={cls} aria-label={`${playLabel}: ${typeof title === 'string' ? title : ''}`}>{inner}</Link>;
  return <button type="button" onClick={onPlay} className={cn(cls, 'text-left')}>{inner}</button>;
}

/* ───────────── MicroChart ───────────── */

/**
 * KPI micro-chart (44px, flush to the card bottom). Rule: with fewer than 4 non-zero buckets it shows bars only for
 * the buckets since first activity (left-aligned, max 12) plus a "since …" caption; never a run of zero buckets.
 */
export function MicroChart({ values, labels, labelFormat = (l) => l, kind = 'area', tone = 'electric', live, height = 44, className }: {
  values: (number | null)[]; labels?: string[]; labelFormat?: (l: string) => string; kind?: 'area' | 'bars' | 'posneg'; tone?: HueTone; live?: boolean; height?: number; className?: string;
}) {
  const id = useId().replace(/[^a-zA-Z0-9]/g, '');
  const reduce = useReducedMotion();
  const [ref, seen] = useInViewOnce<HTMLDivElement>();
  const v = values.map((x) => x ?? 0);
  const nz = v.filter((x) => x !== 0).length;
  const first = v.findIndex((x) => x !== 0);
  const style = toneVars(tone);
  if (!v.length) return null;
  if (nz === 0) {
    return (
      <div ref={ref} className={cn('adm-micro relative', className)} style={{ ...style, height }} aria-hidden>
        <span className="absolute inset-x-5 bottom-4 h-px" style={{ background: 'linear-gradient(90deg, rgb(var(--tone) / .05), rgb(var(--tone) / .35), rgb(var(--tone) / .05))' }} />
        <span className="absolute bottom-[22px] left-5 text-[11px] leading-none text-fg-subtle">No activity in this period</span>
      </div>
    );
  }
  const sparse = nz < 4 || kind === 'bars' || kind === 'posneg';
  if (sparse) {
    const from = kind === 'posneg' || kind === 'bars' ? (nz < 4 ? first : Math.max(0, v.length - 24)) : first;
    const slice = v.slice(from).slice(-(nz < 4 ? 12 : 24));
    const max = Math.max(...slice.map(Math.abs), 1);
    const caption = nz < 4 && labels?.[first] ? `since ${labelFormat(labels[first]!)}` : null;
    const neg = kind === 'posneg' && slice.some((x) => x < 0);
    return (
      <div ref={ref} className={cn('adm-micro relative px-5', className)} style={{ ...style, height }} role="img" aria-label={`${nz} active buckets${caption ? ` ${caption}` : ''}`}>
        <div className={cn('absolute bottom-3 left-5 top-2 flex gap-[3px]', caption ? 'right-24' : 'right-5')}>
          {slice.map((x, i) => {
            const pct = Math.max(4, (Math.abs(x) / max) * 100);
            const pos = x >= 0;
            const color = kind === 'posneg' ? (pos ? 'mint' : 'coral') : 'tone';
            const bar = (
              <span className={cn('adm-micro__bar block w-full rounded-[3px]', x === 0 && 'opacity-30')}
                style={{
                  height: x === 0 ? 2 : `${pct}%`,
                  transformOrigin: pos ? 'bottom' : 'top',
                  transform: reduce || seen ? 'scaleY(1)' : 'scaleY(0)',
                  transitionDelay: `${i * 30}ms`,
                  background: pos ? `linear-gradient(180deg, rgb(var(--${color})), rgb(var(--${color}) / .3))` : `linear-gradient(0deg, rgb(var(--${color})), rgb(var(--${color}) / .3))`,
                  boxShadow: x !== 0 ? `0 0 10px rgb(var(--${color}) / .45)` : undefined,
                }} />
            );
            return neg ? (
              <span key={i} className="flex h-full flex-1 flex-col" style={{ maxWidth: nz < 4 ? 14 : undefined }}>
                <span className="flex h-1/2 items-end">{pos && bar}</span>
                <span className="flex h-1/2 items-start">{!pos && bar}</span>
              </span>
            ) : (
              <span key={i} className="flex h-full flex-1 items-end" style={{ maxWidth: nz < 4 ? 14 : undefined }}>{bar}</span>
            );
          })}
        </div>
        {neg && <span className="absolute inset-x-5 top-[calc(50%-2px)] h-px bg-white/10" aria-hidden />}
        {caption && <span className="absolute bottom-3 right-5 text-[11px] leading-none text-fg-subtle">{caption}</span>}
      </div>
    );
  }
  // area
  const W = 200, H = 44, pad = 4;
  const slice = v.slice(Math.max(0, first - 1));
  const max = Math.max(...slice, 1);
  const min = Math.min(0, ...slice);
  const pts = slice.map((x, i) => [slice.length === 1 ? W / 2 : (i / (slice.length - 1)) * W, H - pad - ((x - min) / (max - min || 1)) * (H - pad * 2 - 4)] as const);
  const d = pts.map((p, i) => `${i ? 'L' : 'M'}${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(' ');
  const last = pts[pts.length - 1]!;
  return (
    <div ref={ref} className={cn('adm-micro relative', className)} style={{ ...style, height }} role="img" aria-label={`Trend over ${slice.length} buckets`}>
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="absolute inset-0 h-full w-full overflow-visible">
        <defs><linearGradient id={`a${id}`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="rgb(var(--tone))" stopOpacity="0.35" /><stop offset="1" stopColor="rgb(var(--tone))" stopOpacity="0" /></linearGradient></defs>
        <path d={`${d} L${W},${H} L0,${H} Z`} fill={`url(#a${id})`} className="adm-micro__fill" style={{ opacity: reduce || seen ? 1 : 0 }} />
        <path d={d} fill="none" stroke="rgb(var(--tone))" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke"
          pathLength={1} strokeDasharray="1" strokeDashoffset={reduce || seen ? 0 : 1} className="adm-micro__line" />
      </svg>
      <span className={cn('adm-micro__dot', live && 'adm-micro__dot--live')} style={{ left: `${(last[0] / W) * 100}%`, top: `${(last[1] / H) * 100}%` }} aria-hidden />
    </div>
  );
}

/* ───────────── SegmentedControl (pill) ───────────── */

/** Pill segmented control (PillNav style, gold sliding pill). Same API as the kit's SegmentedControl. */
export function SegmentedControl<T extends string>({ options, value, onChange, size = 'md', ariaLabel, className, fullWidth }: {
  options: { value: T; label: ReactNode; count?: number; dot?: HueTone; disabled?: boolean; title?: string }[];
  value: T; onChange: (v: T) => void; size?: 'sm' | 'md'; ariaLabel: string; className?: string; fullWidth?: boolean;
}) {
  const id = useId();
  const reduce = useReducedMotion();
  const onKey = (e: ReactKeyboardEvent) => {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
    const enabled = options.filter((o) => !o.disabled);
    const i = enabled.findIndex((o) => o.value === value);
    const next = enabled[(i + (e.key === 'ArrowRight' ? 1 : enabled.length - 1)) % enabled.length];
    if (next) { e.preventDefault(); onChange(next.value); }
  };
  return (
    <div role="radiogroup" aria-label={ariaLabel} onKeyDown={onKey}
      className={cn('adm-pills', size === 'sm' && 'adm-pills--sm', fullWidth ? 'flex w-full' : 'inline-flex', className)}>
      {options.map((o) => {
        const on = o.value === value;
        return (
          <button key={o.value} type="button" role="radio" aria-checked={on} disabled={o.disabled} title={o.title} tabIndex={on ? 0 : -1} onClick={() => onChange(o.value)}
            className={cn('adm-pill', on && 'adm-pill--on', fullWidth && 'flex-1')}>
            {on && <motion.span layoutId={`admpill-${id}`} aria-hidden transition={reduce ? { duration: 0 } : { type: 'spring', stiffness: 500, damping: 40 }} className="adm-pill__bg" />}
            {o.dot && <span className="relative h-1.5 w-1.5 rounded-full" style={{ background: `rgb(${toneRGB(o.dot)})` }} aria-hidden />}
            <span className="relative">{o.label}</span>
            {o.count != null && <span className="adm-pill__count relative">{o.count}</span>}
          </button>
        );
      })}
    </div>
  );
}

/* ───────────── Select (listbox) ───────────── */

/** Listbox select (S4 popover in a portal; Arrow keys, Home/End, Enter, Escape, type-ahead). Replaces native <select>. */
export function Select({ value, onChange, options, label, className, disabled, title }: {
  value: string; onChange: (v: string) => void; options: [string, string][]; label: string; className?: string; disabled?: boolean; title?: string;
}) {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [rect, setRect] = useState<DOMRect | null>(null);
  const btn = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const lid = useId();
  const cur = options.find(([v]) => v === value) ?? options[0];
  const place = () => { if (btn.current) setRect(btn.current.getBoundingClientRect()); };
  const openList = () => { if (disabled) return; place(); setActive(Math.max(0, options.findIndex(([v]) => v === value))); setOpen(true); };
  const choose = (i: number) => { const o = options[i]; if (o) onChange(o[0]); setOpen(false); btn.current?.focus(); };
  useLayoutEffect(() => { if (open) list.current?.focus(); }, [open]);
  useEffect(() => {
    if (!open) return;
    const close = (e: Event) => { if (e.type === 'resize' || !(e.target instanceof Node) || (!list.current?.contains(e.target) && !btn.current?.contains(e.target))) setOpen(false); };
    const onScroll = (e: Event) => { if (!(e.target instanceof Node) || !list.current?.contains(e.target)) setOpen(false); };
    document.addEventListener('pointerdown', close);
    window.addEventListener('resize', close);
    window.addEventListener('scroll', onScroll, true);
    return () => { document.removeEventListener('pointerdown', close); window.removeEventListener('resize', close); window.removeEventListener('scroll', onScroll, true); };
  }, [open]);
  const typed = useRef({ s: '', t: 0 });
  const onKey = (e: ReactKeyboardEvent) => {
    if (e.key === 'Escape') { e.preventDefault(); setOpen(false); btn.current?.focus(); return; }
    if (e.key === 'ArrowDown') { e.preventDefault(); setActive((a) => Math.min(options.length - 1, a + 1)); return; }
    if (e.key === 'ArrowUp') { e.preventDefault(); setActive((a) => Math.max(0, a - 1)); return; }
    if (e.key === 'Home') { e.preventDefault(); setActive(0); return; }
    if (e.key === 'End') { e.preventDefault(); setActive(options.length - 1); return; }
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); choose(active); return; }
    if (e.key === 'Tab') { setOpen(false); return; }
    if (e.key.length === 1) {
      const now = Date.now();
      typed.current = { s: now - typed.current.t > 700 ? e.key.toLowerCase() : typed.current.s + e.key.toLowerCase(), t: now };
      const i = options.findIndex(([, l]) => l.toLowerCase().startsWith(typed.current.s));
      if (i >= 0) setActive(i);
    }
  };
  useEffect(() => { if (open) list.current?.querySelector<HTMLElement>(`[data-i="${active}"]`)?.scrollIntoView({ block: 'nearest' }); }, [active, open]);
  const below = rect ? window.innerHeight - rect.bottom > 260 || rect.top < 260 : true;
  return (
    <>
      <button ref={btn} type="button" aria-haspopup="listbox" aria-expanded={open} aria-controls={open ? lid : undefined} aria-label={`${label}: ${cur?.[1] ?? ''}`} disabled={disabled} title={title}
        onClick={() => (open ? setOpen(false) : openList())}
        onKeyDown={(e) => { if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); openList(); } }}
        className={cn('adm-select', className)}>
        <span className="min-w-0 truncate">{cur?.[1] ?? label}</span>
        <ChevronDown className={cn('h-4 w-4 shrink-0 text-fg-subtle transition-transform', open && 'rotate-180')} aria-hidden />
      </button>
      {open && rect && typeof document !== 'undefined' && createPortal(
        <ul ref={list} id={lid} role="listbox" tabIndex={-1} aria-label={label} aria-activedescendant={`${lid}-${active}`} onKeyDown={onKey}
          className="adm-listbox"
          style={{ position: 'fixed', left: Math.min(rect.left, window.innerWidth - Math.max(rect.width, 200) - 8), width: Math.max(rect.width, 200), ...(below ? { top: rect.bottom + 6 } : { bottom: window.innerHeight - rect.top + 6 }) }}>
          {options.map(([v, l], i) => (
            <li key={v} id={`${lid}-${i}`} data-i={i} role="option" aria-selected={v === value}
              onPointerEnter={() => setActive(i)} onClick={() => choose(i)}
              className={cn('adm-option', i === active && 'adm-option--active')}>
              <span className="min-w-0 flex-1 truncate">{l}</span>{v === value && <Check className="h-4 w-4 shrink-0 text-gold" aria-hidden />}
            </li>
          ))}
        </ul>, document.body)}
    </>
  );
}

/* ───────────── MeterRow ───────────── */

const LEVELS: [number, string, HueTone][] = [[80, 'Expert', 'gold'], [60, 'Advanced', 'mint'], [40, 'Proficient', 'electric'], [20, 'Emerging', 'violet'], [0, 'Novice', 'neutral']];
export const levelOf = (s: number) => LEVELS.find(([at]) => s >= at)!;

/** Score row: name · level chip · score, an 8px track with gate notches at 20 and 60; gold spark within 2 pts of the gate. */
export function MeterRow({ name, score, sub, href, index = 0, right, dense, leading }: {
  name: ReactNode; score: number | null | undefined; sub?: ReactNode; href?: string; index?: number; right?: ReactNode; dense?: boolean; leading?: ReactNode;
}) {
  const reduce = useReducedMotion();
  const has = score != null && Number.isFinite(score);
  const s = has ? Math.max(0, Math.min(100, Number(score))) : 0;
  const [, level, tone] = levelOf(s);
  const near = has && s < 20 && s >= 18;
  const body = (
    <>
      <div className="flex min-w-0 items-center gap-2.5">
        {leading}
        <div className="min-w-0 flex-1">
          <div className="flex min-w-0 items-center gap-2">
            <span className="min-w-0 truncate text-sm font-medium text-fg">{name}</span>
            {has && <span className="adm-level shrink-0" style={toneVars(tone)}>{level}</span>}
            <span className="ml-auto flex shrink-0 items-baseline gap-1">
              {has ? <><span className="adm-num text-[15px] text-fg">{Number.isInteger(s) ? s : s.toFixed(1)}</span><span className="adm-unit">/100</span></>
                : <span className="text-xs text-fg-subtle">Not evaluated</span>}
            </span>
            {right}
          </div>
          <div className={cn('adm-meter', dense ? 'mt-1.5' : 'mt-2')} role="img" aria-label={has ? `${s.toFixed(1)} of 100; trainer gate 20` : 'Not evaluated'}>
            <motion.span className="adm-meter__fill" style={{ ...toneVars(s >= 20 ? 'mint' : near ? 'gold' : tone === 'neutral' ? 'violet' : tone), width: `${s}%`, originX: 0 }}
              initial={reduce ? false : { scaleX: 0 }} whileInView={{ scaleX: 1 }} viewport={{ once: true }} transition={{ duration: 0.7, delay: index * 0.04, ease: [0.22, 1, 0.36, 1] }}>
              {near && <span className="adm-meter__spark" aria-hidden />}
            </motion.span>
            <span className="adm-meter__notch" style={{ left: '20%' }} aria-hidden><i>20</i></span>
            <span className="adm-meter__notch adm-meter__notch--soft" style={{ left: '60%' }} aria-hidden />
          </div>
          {sub && <p className="mt-1.5 truncate text-xs text-fg-subtle">{sub}</p>}
        </div>
      </div>
    </>
  );
  return href ? <Link href={href} className={cn('adm-meter-row adm-focus block', dense && 'adm-meter-row--dense')}>{body}</Link> : <div className={cn('adm-meter-row', dense && 'adm-meter-row--dense')}>{body}</div>;
}

/* ───────────── Ticker ───────────── */

export interface TickerItem { id: string; icon?: ReactNode; text: ReactNode; chip?: ReactNode; amount?: ReactNode; at?: string | null; tone?: HueTone }

/** 36px marquee of real events; pauses on hover/offscreen; static scroller under reduced motion. */
export function Ticker({ items, label = 'Live events', empty, className }: { items: TickerItem[]; label?: string; empty?: ReactNode; className?: string }) {
  const ref = usePauseOffscreen<HTMLDivElement>();
  const reduce = useReducedMotion();
  const dur = Math.max(24, items.length * 6);
  if (!items.length) return <div className={cn('adm-ticker adm-ticker--empty', className)}><LiveChip quiet label="Quiet" /><span className="truncate text-xs text-fg-subtle">{empty ?? 'No events yet. They stream here as they happen.'}</span></div>;
  const row = (dup: boolean) => items.map((it) => (
    <span key={`${dup ? 'd' : 'o'}-${it.id}`} className="adm-ticker__item" aria-hidden={dup || undefined}>
      {it.icon && <span className="adm-ticker__icon" style={toneVars(it.tone ?? 'violet')}>{it.icon}</span>}
      <span className="text-fg">{it.text}</span>
      {it.chip && <span className="adm-ticker__chip">{it.chip}</span>}
      {it.amount && <span className="adm-num text-gold-soft">{it.amount}</span>}
      {it.at && <span className="font-mono text-[11px] text-fg-subtle" suppressHydrationWarning>{agoShort(it.at)}</span>}
      <span className="adm-ticker__sep" aria-hidden>⬡</span>
    </span>
  ));
  return (
    <div ref={ref} className={cn('adm-ticker', className)} role="region" aria-label={label}>
      <span className="adm-ticker__label"><PulseDot tone="mint" /><span>LIVE</span></span>
      <div className="adm-ticker__viewport">
        {reduce ? <div className="adm-ticker__track adm-ticker__track--static">{row(false)}</div>
          : <div className="adm-ticker__track" style={{ animationDuration: `${dur}s` }}>{row(false)}{row(true)}</div>}
      </div>
    </div>
  );
}
function agoShort(at: string) {
  const s = (Date.now() - new Date(at).getTime()) / 1000;
  if (!Number.isFinite(s)) return '';
  return s < 45 ? 'now' : s < 3600 ? `${Math.round(s / 60)}m` : s < 86400 ? `${Math.floor(s / 3600)}h` : `${Math.floor(s / 86400)}d`;
}

/* ───────────── TeaserState ───────────── */

/** Premium empty state (≤320px): S2 surface, hex art on the right, title, one-line lede, the nearest real progress, actions. */
export function TeaserState({ title, lede, icon, children, actions, seed = 'teaser', tone = 'violet', className, compact }: {
  title: ReactNode; lede?: ReactNode; icon?: ReactNode; children?: ReactNode; actions?: ReactNode; seed?: string; tone?: HueTone; className?: string; compact?: boolean;
}) {
  return (
    <div className={cn('adm-teaser', compact && 'adm-teaser--compact', className)} style={toneVars(tone)}>
      <div className="adm-teaser__art" aria-hidden>
        <HexPattern opacity={0.1} size={18} mask="linear-gradient(90deg, transparent, #000 45%)" />
        <HexArt seed={seed} tone={tone} glyph={icon} className="adm-teaser__glyph" rounded={22} />
      </div>
      <div className="relative z-[1] min-w-0 max-w-[60ch]">
        <p className="text-[18px] font-semibold leading-snug text-fg">{title}</p>
        {lede && <p className="mt-1.5 text-sm text-fg-muted">{lede}</p>}
        {children && <div className="mt-4">{children}</div>}
        {actions && <div className="mt-4 flex flex-wrap gap-2">{actions}</div>}
      </div>
    </div>
  );
}

/* ───────────── CountdownRing ───────────── */

/** Small ring that empties over `every` seconds and restarts (refresh cadence indicator). */
export function CountdownRing({ every, stamp, size = 18 }: { every: number; stamp?: string | number; size?: number }) {
  const reduce = useReducedMotion();
  const r = size / 2 - 2;
  const c = 2 * Math.PI * r;
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden className="-rotate-90">
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="rgb(255 255 255 / .1)" strokeWidth="2" />
      <circle key={String(stamp)} cx={size / 2} cy={size / 2} r={r} fill="none" stroke="rgb(var(--mint))" strokeWidth="2" strokeLinecap="round"
        strokeDasharray={c} className={reduce ? undefined : 'adm-countdown'} style={{ animationDuration: `${every}s`, ['--c' as string]: c }} />
    </svg>
  );
}

/* ───────────── helpers ───────────── */

/** Section header row: title (18/600), optional sub, right slot. */
export function SectionHead({ title, sub, right, className, id }: { title: ReactNode; sub?: ReactNode; right?: ReactNode; className?: string; id?: string }) {
  return (
    <div className={cn('flex min-w-0 flex-wrap items-end justify-between gap-x-4 gap-y-2', className)}>
      <div className="min-w-0"><h2 id={id} className="font-display text-[18px] font-semibold leading-tight text-fg">{title}</h2>{sub && <p className="mt-0.5 truncate text-xs text-fg-subtle">{sub}</p>}</div>
      {right && <div className="flex min-w-0 max-w-full items-center gap-2">{right}</div>}
    </div>
  );
}

/** Stagger the direct children's entrance (opacity + translateY, transform cleared afterwards). */
export function Stagger({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn('adm-stagger', className)}>{Children.toArray(children)}</div>;
}
