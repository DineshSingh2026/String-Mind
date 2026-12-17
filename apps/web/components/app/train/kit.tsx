'use client';
/**
 * Neuralease Dashboard Language v2, area kit for Train / Live / Market (/app/training, marketplace, Neuralease Live, knowledge).
 * Stage (S3), FeatureTile, DomainArt / AgentArt, StatStrip, NumberTween, LiveChip, PillTabs, MeterRow, TeaserState,
 * Listbox (replaces native <select>), ActivityTicker, PageStagger. Every number shown is passed in from the API;
 * null renders "-". Motion is transform/opacity only and respects prefers-reduced-motion.
 */
import Link from 'next/link';
import {
  Children, createContext, isValidElement, useCallback, useContext, useEffect, useId, useLayoutEffect, useMemo, useRef, useState,
  type CSSProperties, type KeyboardEvent as ReactKeyboardEvent, type PointerEvent as ReactPointerEvent, type ReactNode,
} from 'react';
import { motion, useInView, useReducedMotion, type Variants } from 'framer-motion';
import { ArrowLeft, Check, ChevronDown, Play } from 'lucide-react';
import { cn, type HueTone } from '@/components/ui';
import { HIVE_SPECTRUM, agentColor, hashSeed, hexPoints } from '@/components/brand/hex';
import { DomainIcon } from '@/components/site/DomainIcon';
import { Marquee } from '@/components/fx';
import s from './kit.module.css';

export const kit = s;

/* ═════════════════════ formatting (en-US only) ═════════════════════ */
const INT = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 });
export const fmtInt = (n: number | null | undefined) => (n == null || Number.isNaN(n) ? '-' : INT.format(n));
/** Scores: one decimal unless whole (19.9, 13, 20). */
export function fmtPts(n: number | null | undefined) {
  if (n == null || Number.isNaN(n)) return '-';
  const v = Math.floor(n * 10 + 1e-9) / 10;
  return Number.isInteger(v) ? String(v) : v.toFixed(1);
}
/** Gate UI always shows one decimal and never rounds up across the gate (19.96 → 19.9). */
export const fmtGate = (n: number | null | undefined) => (n == null || Number.isNaN(n) ? '-' : (Math.floor(n * 10) / 10).toFixed(1));
export const fmtSignedPts = (n: number | null | undefined) => (n == null ? '-' : `${n > 0 ? '+' : n < 0 ? '−' : ''}${Math.abs(n).toFixed(1)}`);
export function fmtAgo(at: string | Date | null | undefined) {
  if (!at) return '-';
  const sec = Math.max(0, (Date.now() - new Date(at).getTime()) / 1000);
  if (sec < 45) return 'just now';
  if (sec < 3600) return `${Math.max(1, Math.round(sec / 60))}m ago`;
  if (sec < 86400) return `${Math.round(sec / 3600)}h ago`;
  if (sec < 86400 * 30) return `${Math.round(sec / 86400)}d ago`;
  return new Date(at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
}
export const fmtDay = (at: string | Date | null | undefined) => (at ? new Date(at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) : '-');

/** Tone → CSS RGB triplet variable (for --tone / glows). */
export const TONE_VAR: Record<HueTone, string> = {
  neutral: 'var(--fg-subtle)', gold: 'var(--gold)', coral: 'var(--coral)', magenta: 'var(--magenta)', violet: 'var(--violet)',
  electric: 'var(--electric)', cyan: 'var(--cyan)', mint: 'var(--mint)', success: 'var(--success)', warning: 'var(--warning)', danger: 'var(--danger)',
};
const TONE_TXT: Record<HueTone, string> = {
  neutral: 'text-fg', gold: 'text-gold-soft', coral: 'text-coral', magenta: 'text-magenta', violet: 'text-violet-soft', electric: 'text-electric-soft',
  cyan: 'text-cyan', mint: 'text-mint', success: 'text-success-soft', warning: 'text-warning', danger: 'text-danger-soft',
};

/* ═════════════════════ hooks ═════════════════════ */
function useFinePointer() {
  const [fine, setFine] = useState(false);
  useEffect(() => {
    const m = window.matchMedia('(pointer: fine) and (prefers-reduced-motion: no-preference)');
    const on = () => setFine(m.matches); on();
    m.addEventListener?.('change', on); return () => m.removeEventListener?.('change', on);
  }, []);
  return fine;
}
/** Marks the element data-paused when offscreen so its infinite CSS animations stop. */
export function useOffscreenPause<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  useEffect(() => {
    const el = ref.current; if (!el || typeof IntersectionObserver === 'undefined') return;
    const io = new IntersectionObserver(([e]) => { el.dataset.paused = e?.isIntersecting ? 'false' : 'true'; }, { rootMargin: '80px' });
    io.observe(el); return () => io.disconnect();
  }, []);
  return ref;
}
/** Pauses ambient animation while the tab is hidden (html.hk-hidden). Mount once per page. */
export function useHiddenPause() {
  useEffect(() => {
    const on = () => document.documentElement.classList.toggle('hk-hidden', document.hidden);
    document.addEventListener('visibilitychange', on); return () => { document.removeEventListener('visibilitychange', on); document.documentElement.classList.remove('hk-hidden'); };
  }, []);
}

/* ═════════════════════ page entrance ═════════════════════ */
const EASE = [0.22, 1, 0.36, 1] as const;
const pageV: Variants = { hidden: {}, show: { transition: { staggerChildren: 0.05, delayChildren: 0.04 } } };
const blockV: Variants = { hidden: { opacity: 0, y: 12 }, show: { opacity: 1, y: 0, transition: { duration: 0.45, ease: EASE } } };
const blockReduced: Variants = { hidden: { opacity: 0 }, show: { opacity: 1, transition: { duration: 0.15 } } };

/** Wrap a page: direct <Block> children fade-up in sequence. */
export function PageStagger({ children, className }: { children: ReactNode; className?: string }) {
  useHiddenPause();
  return <motion.div className={cn('mx-auto w-full max-w-[1600px]', className)} variants={pageV} initial="hidden" animate="show">{children}</motion.div>;
}
export function Block({ children, className, as = 'div', id }: { children: ReactNode; className?: string; as?: 'div' | 'section'; id?: string }) {
  const reduce = useReducedMotion();
  const M = as === 'section' ? motion.section : motion.div;
  return <M id={id} className={className} variants={reduce ? blockReduced : blockV}>{children}</M>;
}

/* ═════════════════════ NumberTween ═════════════════════ */
/** Counts up from 0 on first view (easeOutExpo), tweens from the old value on change and flashes mint/coral. */
export function NumberTween({ value, decimals = 0, format, className }: {
  value: number | null | undefined; decimals?: number; format?: (n: number) => string; className?: string;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  const inView = useInView(ref, { once: true, margin: '0px 0px -8% 0px' });
  const reduce = useReducedMotion();
  const shown = useRef<number | null>(null);
  const fmt = useCallback((n: number) => (format ? format(n) : new Intl.NumberFormat('en-US', { minimumFractionDigits: decimals, maximumFractionDigits: decimals }).format(n)), [format, decimals]);
  useEffect(() => {
    const el = ref.current; if (!el || value == null) return;
    if (!inView) { el.textContent = fmt(0); return; }
    const from = shown.current; const to = value;
    if (reduce || from === to) { el.textContent = fmt(to); shown.current = to; return; }
    const first = from == null;
    const a = first ? 0 : from; const mag = Math.abs(to - a);
    const dur = first ? Math.min(1200, 800 + Math.log10(mag + 1) * 100) : 600;
    const t0 = performance.now(); let raf = 0;
    const tick = (now: number) => {
      const p = Math.min(1, (now - t0) / dur);
      const e = p === 1 ? 1 : 1 - Math.pow(2, -10 * p);
      el.textContent = fmt(a + (to - a) * e);
      if (p < 1) raf = requestAnimationFrame(tick);
      else {
        shown.current = to;
        if (!first) { const c = to > a ? s.flashUp : s.flashDown; el.classList.add(c!); window.setTimeout(() => el.classList.remove(c!), 600); }
      }
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value, inView, reduce, fmt]);
  if (value == null) return <span className={className}>-</span>;
  return <span ref={ref} className={cn('t-num tabular-nums', s.num, className)}>{fmt(reduce ? value : 0)}</span>;
}

/* ═════════════════════ LiveChip ═════════════════════ */
export function LiveDot({ tone = 'mint', live = true, className }: { tone?: HueTone; live?: boolean; className?: string }) {
  return <span aria-hidden className={cn(s.dot, live && s.live, className)} style={{ color: live ? `rgb(${TONE_VAR[tone]})` : 'rgb(var(--fg-subtle))' }} />;
}
/** "● LIVE · 2 SESSIONS" or the honest idle state "● QUIET · last 4m ago". */
export function LiveChip({ children, idle, tone = 'mint', className, title }: { children: ReactNode; idle?: boolean; tone?: HueTone; className?: string; title?: string }) {
  return (
    <span title={title} className={cn('inline-flex h-7 items-center gap-2 whitespace-nowrap rounded-full border px-3 text-[11px] font-semibold uppercase tracking-[0.14em]',
      idle ? 'border-line bg-ink-900/60 text-fg-subtle' : 'border-mint/30 bg-mint/10 text-mint', className)}
      style={!idle && tone !== 'mint' ? { color: `rgb(${TONE_VAR[tone]})`, borderColor: `rgb(${TONE_VAR[tone]} / 0.3)`, background: `rgb(${TONE_VAR[tone]} / 0.1)` } : undefined}>
      <LiveDot tone={tone} live={!idle} />{children}
    </span>
  );
}
export function Eyebrow({ children, className }: { children: ReactNode; className?: string }) {
  return <span className={cn('text-[11px] font-semibold uppercase tracking-[0.14em] text-fg-subtle', className)}>{children}</span>;
}

/* ═════════════════════ HexPattern ═════════════════════ */
export function HexPattern({ className, size = 28, color = 'rgb(255 255 255)', strokeOpacity = 1 }: { className?: string; size?: number; color?: string; strokeOpacity?: number }) {
  const id = useId().replace(/[^a-zA-Z0-9]/g, '');
  const r = size / 2; const w = Math.sqrt(3) * r; const h = r * 3;
  return (
    <svg aria-hidden className={cn('h-full w-full', className)}>
      <defs>
        <pattern id={`hp${id}`} width={w} height={h} patternUnits="userSpaceOnUse">
          <polygon points={hexPoints(w / 2, r, r * 0.94)} fill="none" stroke={color} strokeOpacity={strokeOpacity} strokeWidth={1} />
          <polygon points={hexPoints(0, r * 2.5, r * 0.94)} fill="none" stroke={color} strokeOpacity={strokeOpacity} strokeWidth={1} />
          <polygon points={hexPoints(w, r * 2.5, r * 0.94)} fill="none" stroke={color} strokeOpacity={strokeOpacity} strokeWidth={1} />
        </pattern>
      </defs>
      <rect width="100%" height="100%" fill={`url(#hp${id})`} />
    </svg>
  );
}

/* ═════════════════════ DomainArt / AgentArt ═════════════════════ */
/** Two brand colours for a seed (stable): adjacent stops of the hive spectrum. */
export function seedColors(seed: string): [string, string] {
  const h = hashSeed(seed);
  const i = h % HIVE_SPECTRUM.length;
  return [HIVE_SPECTRUM[i]!, HIVE_SPECTRUM[(i + 1 + ((h >> 5) % 2)) % HIVE_SPECTRUM.length]!];
}
/**
 * Procedural art: a deterministic cluster of 7–19 hexagons, a glow in the seed's hue, a light streak and the domain
 * glyph. Never a stock image; the same seed always draws the same art.
 */
export function DomainArt({ seed, slug, icon, colors, className, glyph = true, animated, rounded = true, glyphClassName }: {
  seed: string; slug?: string | null; icon?: string | null; colors?: [string, string]; className?: string; glyph?: boolean; animated?: boolean;
  rounded?: boolean; glyphClassName?: string;
}) {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '');
  const [c1, c2] = colors ?? seedColors(seed);
  const cells = useMemo(() => {
    const h = hashSeed(seed + '#art'); const h2 = hashSeed(seed + '#op');
    const r = 9; const w = Math.sqrt(3) * r;
    const pts: { x: number; y: number; d: number }[] = [];
    for (let row = -4; row <= 4; row++) for (let col = -4; col <= 4; col++) {
      const x = 50 + col * w + (row & 1 ? w / 2 : 0); const y = 50 + row * r * 1.5;
      pts.push({ x, y, d: Math.hypot(x - 50, y - 50) });
    }
    pts.sort((a, b) => a.d - b.d);
    const n = 7 + (h % 13);
    const offX = ((h >> 8) % 21) - 10; const offY = ((h >> 13) % 17) - 8;
    return pts.slice(0, n + 6).filter((_, i) => i < 7 || ((h2 >> (i % 31)) & 1)).slice(0, n).map((p, i) => ({
      x: p.x + offX * 0.6, y: p.y + offY * 0.6, r: r * 0.9, o: 0.12 + (((h2 >> (i % 29)) & 7) / 7) * 0.5, fill: (i + (h & 3)) % 3 === 0, delay: (i * 0.29) % 4,
    }));
  }, [seed]);
  const pref = useOffscreenPause<HTMLDivElement>();
  return (
    <div ref={pref} className={cn('dash-art relative overflow-hidden bg-ink-950', rounded && 'rounded-[14px]', animated && s.shimmer, className)}>
      <svg aria-hidden viewBox="0 0 100 100" preserveAspectRatio="xMidYMid slice" className="absolute inset-0 h-full w-full">
        <defs>
          <radialGradient id={`g${uid}`} cx="60%" cy="35%" r="75%">
            <stop offset="0" stopColor={c1} stopOpacity="0.55" /><stop offset="0.55" stopColor={c2} stopOpacity="0.18" /><stop offset="1" stopColor="#05060c" stopOpacity="0" />
          </radialGradient>
          <linearGradient id={`l${uid}`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor={c1} /><stop offset="1" stopColor={c2} />
          </linearGradient>
          <linearGradient id={`k${uid}`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0.35" stopColor="#fff" stopOpacity="0" /><stop offset="0.5" stopColor="#fff" stopOpacity="0.10" /><stop offset="0.62" stopColor="#fff" stopOpacity="0" />
          </linearGradient>
        </defs>
        <rect width="100" height="100" fill={`url(#g${uid})`} />
        {cells.map((c, i) => (
          <polygon key={i} className={s.cell} points={hexPoints(c.x, c.y, c.r)}
            fill={c.fill ? `url(#l${uid})` : 'none'} stroke={`url(#l${uid})`} strokeWidth={0.8}
            style={{ opacity: c.o, '--o': c.o, animationDelay: `${c.delay}s` } as CSSProperties} />
        ))}
        <rect width="100" height="100" fill={`url(#k${uid})`} />
      </svg>
      {glyph && (slug || icon) && (
        <span className="absolute inset-0 grid place-items-center">
          <DomainIcon slug={slug ?? undefined} icon={icon ?? undefined} className={cn('h-[38%] w-[38%] text-paper/60 drop-shadow-[0_2px_10px_rgb(0_0_0/0.6)]', glyphClassName)} />
        </span>
      )}
    </div>
  );
}
export function AgentArt({ seed, className, animated, children }: { seed: string; className?: string; animated?: boolean; children?: ReactNode }) {
  const c = agentColor(seed);
  return (
    <div className={cn('relative', className)}>
      <DomainArt seed={seed} colors={[c.solid, c.deep]} glyph={false} animated={animated} className="absolute inset-0 h-full w-full" />
      {children}
    </div>
  );
}

/* ═════════════════════ Stage (S3) ═════════════════════ */
export interface StageStat {
  label: ReactNode; value?: number | null; decimals?: number; format?: (n: number) => string; display?: ReactNode;
  unit?: ReactNode; hint?: ReactNode; tone?: HueTone; icon?: ReactNode; loading?: boolean; live?: boolean;
}

export function StatStrip({ stats, className }: { stats: StageStat[]; className?: string }) {
  return (
    <dl className={cn('grid grid-cols-2 border-t border-white/[0.07] bg-ink-950/25', stats.length >= 4 ? 'md:grid-cols-4' : stats.length === 3 ? 'md:grid-cols-3' : '', className)}>
      {stats.map((x, i) => {
        const zero = x.value === 0;
        return (
          <div key={i} className={cn('min-w-0 px-5 py-4 lg:px-7', i % 2 === 1 && 'border-l border-white/[0.06]', i >= 2 && 'border-t border-white/[0.06] md:border-t-0', i >= 1 && 'md:border-l md:border-white/[0.06]')}>
            <dt className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.14em] text-fg-subtle [&_svg]:h-3.5 [&_svg]:w-3.5 [&_svg]:shrink-0">
              {x.live ? <LiveDot tone="mint" /> : x.icon}<span className="truncate">{x.label}</span>
            </dt>
            <dd className="mt-2">
              {x.loading ? <span className="ax-shimmer block h-7 w-20 rounded-md bg-ink-800/80" /> : (
                <span className="flex items-baseline gap-1">
                  <span className={cn('font-display text-[24px] font-semibold leading-none tracking-[-0.01em] tabular-nums lg:text-[26px]', x.value == null && x.display == null ? 'text-fg-subtle' : zero ? 'text-fg-muted' : x.tone ? TONE_TXT[x.tone] : 'text-fg')}>
                    {x.display ?? <NumberTween value={x.value} decimals={x.decimals} format={x.format} />}
                  </span>
                  {x.unit && (x.value != null || x.display != null) && <span className="text-[0.75rem] font-medium text-fg-subtle">{x.unit}</span>}
                </span>
              )}
              {x.hint && <span className="mt-1.5 block truncate text-xs text-fg-subtle">{x.hint}</span>}
            </dd>
          </div>
        );
      })}
    </dl>
  );
}

/**
 * The page's single dominant surface: eyebrow row (LiveChip + date), title, lede, actions, optional featured row,
 * optional aside on the right, stat strip along the bottom.
 */
export function Stage({ eyebrow, title, lede, actions, aside, featured, stats, back, children, className, gold, compact, art, asideWidth = 380 }: {
  eyebrow?: ReactNode; title: ReactNode; lede?: ReactNode; actions?: ReactNode; aside?: ReactNode; featured?: ReactNode;
  stats?: StageStat[]; back?: { href: string; label: string }; children?: ReactNode; className?: string; gold?: boolean; compact?: boolean;
  /** full-bleed background art layer (e.g. <DomainArt/>) under the mesh */ art?: ReactNode; asideWidth?: number;
}) {
  const pref = useOffscreenPause<HTMLElement>();
  return (
    <section ref={pref} className={cn(s.stage, gold && s.stageGold, className)}>
      {art && <div aria-hidden className="pointer-events-none absolute inset-0 -z-[1] opacity-40 [mask-image:linear-gradient(90deg,transparent,#000_55%)]">{art}</div>}
      <div aria-hidden className={s.mesh}>
        <span className={cn(s.blob, s.blobA)} /><span className={cn(s.blob, s.blobB)} /><span className={cn(s.blob, s.blobC)} />
      </div>
      <div aria-hidden className={s.hexLayer}><HexPattern /></div>
      <div className={cn('relative grid gap-6', compact ? 'p-5 lg:p-6' : 'p-5 sm:p-6 lg:p-7', aside && 'lg:items-stretch')}
        style={aside ? ({ '--aside': `${asideWidth}px` } as CSSProperties) : undefined}>
        <div className={cn('grid gap-6', aside && 'lg:grid-cols-[minmax(0,1fr)_minmax(0,var(--aside))]')}>
          <div className="min-w-0">
            {back && (
              <Link href={back.href} className="mb-4 inline-flex h-8 items-center gap-1.5 rounded-full border border-white/10 bg-ink-950/40 px-3 text-xs text-fg-muted transition hover:border-white/20 hover:text-fg">
                <ArrowLeft className="h-3.5 w-3.5" />{back.label}
              </Link>
            )}
            {eyebrow && <div className="mb-3 flex flex-wrap items-center gap-2.5">{eyebrow}</div>}
            <h1 className={cn('font-display font-semibold tracking-[-0.02em] text-balance', compact ? 'text-[24px] leading-[1.15] lg:text-[30px]' : 'text-[30px] leading-[1.08] sm:text-[36px] xl:text-[40px]')}>{title}</h1>
            {lede && <p className="mt-3 max-w-[62ch] text-sm leading-relaxed text-fg-muted sm:text-[15px]">{lede}</p>}
            {actions && <div className="mt-5 grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center [&>*:first-child]:col-span-2 sm:[&>*:first-child]:col-auto">{actions}</div>}
            {children}
            {featured && <FeaturedRow className="mt-5">{featured}</FeaturedRow>}
          </div>
          {aside && <div className="min-w-0">{aside}</div>}
        </div>
      </div>
      {stats && stats.length > 0 && <StatStrip stats={stats} />}
    </section>
  );
}

/** 2-up featured tiles; on phones a horizontal snap carousel (86vw tiles, inner scroll only). */
export function FeaturedRow({ children, className }: { children: ReactNode; className?: string }) {
  const items = Children.toArray(children).filter(isValidElement);
  return (
    <div className={cn('-mx-5 flex snap-x snap-mandatory gap-3 overflow-x-auto px-5 pb-1 [scrollbar-width:none] sm:mx-0 sm:grid sm:overflow-visible sm:px-0 sm:pb-0 [&::-webkit-scrollbar]:hidden',
      items.length >= 2 ? 'sm:grid-cols-2' : '', className)}>
      {items.map((c, i) => <div key={i} className="w-[86vw] max-w-[420px] shrink-0 snap-start sm:w-auto sm:max-w-none">{c}</div>)}
    </div>
  );
}

/* ═════════════════════ Buttons ═════════════════════ */
/** 48px stage buttons: primary gold sheen (uppercase, tracked) and ghost. */
export function StageButton({ href, onClick, icon, children, variant = 'primary', className, disabled, type = 'button' }: {
  href?: string; onClick?: () => void; icon?: ReactNode; children: ReactNode; variant?: 'primary' | 'ghost'; className?: string; disabled?: boolean; type?: 'button' | 'submit';
}) {
  const cls = cn('ax-btn inline-flex h-12 select-none items-center justify-center gap-2 whitespace-nowrap rounded-xl px-5 transition duration-200 hover:-translate-y-px active:scale-[0.98] disabled:pointer-events-none disabled:opacity-50 [&_svg]:h-4 [&_svg]:w-4',
    variant === 'primary' ? 'ax-btn--shine bg-gold-sheen text-[13px] font-semibold uppercase tracking-[0.08em] text-ink-950 shadow-gold hover:brightness-[1.08]'
      : 'border border-white/10 bg-ink-800/80 text-sm font-medium text-fg hover:border-white/20 hover:bg-ink-700', className);
  if (href) return <Link href={href} className={cls}>{icon}{children}</Link>;
  return <button type={type} onClick={onClick} disabled={disabled} className={cls}>{icon}{children}</button>;
}

/* ═════════════════════ FeatureTile ═════════════════════ */
const PLAY: Record<string, string> = { magenta: 'rgb(var(--magenta))', coral: 'rgb(var(--coral))', electric: 'rgb(var(--electric))', violet: 'rgb(var(--violet))', mint: 'rgb(var(--mint))', gold: 'rgb(var(--gold))', cyan: 'rgb(var(--cyan))' };

/** Game-like media card: art thumb (or full-bleed art when tall), kicker, title, sub and a round play button. */
export function FeatureTile({ kicker, title, sub, art, href, onPlay, playTone = 'magenta', badge, tall, live, footer, className, playLabel = 'Open', children, height }: {
  kicker?: ReactNode; title: ReactNode; sub?: ReactNode; art?: ReactNode; href?: string; onPlay?: () => void; playTone?: keyof typeof PLAY;
  badge?: ReactNode; tall?: boolean; live?: boolean; footer?: ReactNode; className?: string; playLabel?: string; children?: ReactNode; height?: number;
}) {
  const fine = useFinePointer();
  const ref = useRef<HTMLDivElement>(null);
  const pref = useOffscreenPause<HTMLDivElement>();
  const raf = useRef(0);
  const onMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!fine || !ref.current) return;
    const el = ref.current; const r = el.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width; const y = (e.clientY - r.top) / r.height;
    cancelAnimationFrame(raf.current);
    raf.current = requestAnimationFrame(() => {
      el.style.setProperty('--mx', `${x * 100}%`); el.style.setProperty('--my', `${y * 100}%`);
      el.style.transform = `perspective(900px) rotateX(${((0.5 - y) * 4).toFixed(2)}deg) rotateY(${((x - 0.5) * 4).toFixed(2)}deg) translateY(-2px)`;
    });
  };
  const onLeave = () => { cancelAnimationFrame(raf.current); if (ref.current) ref.current.style.transform = ''; };
  const play = (
    <span className={s.play} style={{ '--play': PLAY[playTone] } as CSSProperties} aria-hidden>
      <Play className="h-[18px] w-[18px] fill-current" />
    </span>
  );
  const body = tall ? (
    <div className="relative flex h-full flex-col justify-end" style={{ minHeight: height ?? 168 }}>
      {art && <div aria-hidden className="absolute inset-0 -z-[1]">{art}</div>}
      <div aria-hidden className="absolute inset-0 -z-[1] bg-gradient-to-t from-ink-950 via-ink-950/70 to-ink-950/5" />
      {badge && <div className="absolute left-4 right-4 top-4 flex items-start justify-between gap-2">{badge}</div>}
      <div className="flex items-end gap-3 p-4 pt-10">
        <div className="min-w-0 flex-1">
          {kicker && <Eyebrow className="block truncate !text-fg-muted">{kicker}</Eyebrow>}
          <p className="mt-1 truncate font-display text-[17px] font-semibold leading-tight text-fg">{title}</p>
          {sub && <div className="mt-1 truncate text-[13px] text-fg-muted">{sub}</div>}
        </div>
        {(href || onPlay) && play}
      </div>
      {children}
      {footer && <div className="border-t border-white/[0.07] bg-ink-950/50 px-4 py-2.5 text-xs text-fg-muted">{footer}</div>}
    </div>
  ) : (
    <div className="relative">
      <div className="flex h-[96px] items-center gap-3.5 px-3.5" style={height ? { height } : undefined}>
        {art && <div className="h-16 w-16 shrink-0 overflow-hidden rounded-[14px] ring-1 ring-white/10">{art}</div>}
        <div className="min-w-0 flex-1">
          {kicker && <Eyebrow className="block truncate">{kicker}</Eyebrow>}
          <p className="mt-0.5 truncate text-base font-semibold leading-snug text-fg">{title}</p>
          {sub && <div className="truncate text-[13px] text-fg-muted">{sub}</div>}
        </div>
        {badge}
        {(href || onPlay) && play}
      </div>
      {children}
      {footer && <div className="border-t border-white/[0.07] px-3.5 py-2 text-xs text-fg-muted">{footer}</div>}
    </div>
  );
  const inner = (
    <div ref={(el) => { (ref as React.MutableRefObject<HTMLDivElement | null>).current = el; (pref as React.MutableRefObject<HTMLDivElement | null>).current = el; }}
      onPointerMove={onMove} onPointerLeave={onLeave}
      className={cn(s.tile, live && s.liveEdge, 'h-full', className)}>
      <span aria-hidden className={s.spot} />
      {body}
    </div>
  );
  if (href) return <Link href={href} aria-label={typeof title === 'string' ? `${playLabel}: ${title}` : undefined} className="block h-full rounded-[18px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold/60">{inner}</Link>;
  if (onPlay) return <button type="button" onClick={onPlay} className="block h-full w-full rounded-[18px] text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold/60">{inner}</button>;
  return inner;
}

/* ═════════════════════ Panel (S1/S2) ═════════════════════ */
export function Surface({ children, className, tone, raised, interactive, as = 'div', live, id }: {
  children: ReactNode; className?: string; tone?: HueTone; raised?: boolean; interactive?: boolean; as?: 'div' | 'section' | 'article' | 'aside'; live?: boolean; id?: string;
}) {
  const As = as;
  return (
    <As id={id} className={cn(raised || tone ? s.s2 : s.s1, interactive && s.hover, live && s.liveEdge, className)}
      style={tone ? ({ '--tone': TONE_VAR[tone] } as CSSProperties) : undefined}>{children}</As>
  );
}
export function SectionHead({ title, sub, action, icon, className, eyebrow }: { title: ReactNode; sub?: ReactNode; action?: ReactNode; icon?: ReactNode; className?: string; eyebrow?: ReactNode }) {
  return (
    <div className={cn('mb-3 flex flex-wrap items-end justify-between gap-x-4 gap-y-2', className)}>
      <div className="min-w-0">
        {eyebrow && <Eyebrow className="mb-1 block">{eyebrow}</Eyebrow>}
        <h2 className="flex items-center gap-2 font-display text-lg font-semibold leading-tight [&_svg]:h-4 [&_svg]:w-4">{icon}{title}</h2>
        {sub && <p className="mt-0.5 text-xs text-fg-subtle">{sub}</p>}
      </div>
      {action && <div className="flex shrink-0 flex-wrap items-center gap-2">{action}</div>}
    </div>
  );
}
export function PanelHead({ title, sub, action, icon, tone = 'gold' }: { title: ReactNode; sub?: ReactNode; action?: ReactNode; icon?: ReactNode; tone?: HueTone }) {
  return (
    <div className="flex items-start justify-between gap-3 border-b border-white/[0.06] px-5 py-4">
      <div className="flex min-w-0 items-center gap-3">
        {icon && <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg border [&_svg]:h-4 [&_svg]:w-4" style={{ color: `rgb(${TONE_VAR[tone]})`, borderColor: `rgb(${TONE_VAR[tone]} / 0.25)`, background: `rgb(${TONE_VAR[tone]} / 0.08)` }}>{icon}</span>}
        <div className="min-w-0">
          <h3 className="truncate text-[15px] font-semibold leading-tight">{title}</h3>
          {sub && <p className="mt-0.5 truncate text-xs text-fg-subtle">{sub}</p>}
        </div>
      </div>
      {action && <div className="flex shrink-0 items-center gap-2">{action}</div>}
    </div>
  );
}

/* ═════════════════════ PillTabs (F7, button-driven) ═════════════════════ */
export function PillTabs<T extends string>({ items, value, onChange, ariaLabel, size = 'md', className }: {
  items: { value: T; label: ReactNode; count?: number | null; dot?: HueTone; disabled?: boolean; title?: string }[];
  value: T; onChange: (v: T) => void; ariaLabel: string; size?: 'sm' | 'md'; className?: string;
}) {
  const id = useId();
  const reduce = useReducedMotion();
  return (
    <div role="tablist" aria-label={ariaLabel}
      className={cn('flex max-w-full items-center gap-1 overflow-x-auto rounded-full border border-white/[0.07] bg-ink-900/70 p-1 backdrop-blur [scrollbar-width:none] [&::-webkit-scrollbar]:hidden', 'w-fit', className)}>
      {items.map((it) => {
        const on = it.value === value;
        return (
          <button key={it.value} type="button" role="tab" aria-selected={on} disabled={it.disabled} title={it.title} onClick={() => onChange(it.value)}
            className={cn('relative inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-40',
              size === 'sm' ? 'h-8 px-3 text-[13px]' : 'h-9 px-3.5 text-sm', on ? 'text-ink-950' : 'text-fg-muted hover:text-fg')}>
            {on && <motion.span layoutId={`pt-${id}`} aria-hidden transition={reduce ? { duration: 0 } : { type: 'spring', stiffness: 500, damping: 40 }}
              className="absolute inset-0 rounded-full bg-gold-sheen shadow-gold" />}
            {it.dot && <span aria-hidden className="relative h-1.5 w-1.5 rounded-full" style={{ background: `rgb(${TONE_VAR[it.dot]})` }} />}
            <span className="relative">{it.label}</span>
            {it.count != null && <span className={cn('relative min-w-5 rounded-full px-1.5 text-center text-[11px] font-semibold tabular-nums', on ? 'bg-ink-950/20 text-ink-950' : 'bg-ink-800 text-fg-muted')}>{it.count}</span>}
          </button>
        );
      })}
    </div>
  );
}

/* ═════════════════════ MeterRow (F8) ═════════════════════ */
export function meterTone(score: number | null | undefined, gate = 20, est = 60): { from: string; to: string } {
  if (score == null) return { from: 'rgb(var(--ink-600))', to: 'rgb(var(--ink-600))' };
  if (score >= est) return { from: 'rgb(var(--violet))', to: 'rgb(var(--mint))' };
  if (score >= gate) return { from: 'rgb(var(--gold))', to: 'rgb(var(--coral))' };
  return { from: 'rgb(var(--gold) / 0.35)', to: 'rgb(var(--gold))' };
}
/** 0–100 track with notches at the gate (20) and established (60); fill grows once in view; gold spark near the gate. */
export function MeterTrack({ score, gate = 20, est = 60, index = 0, labels = true, className }: { score: number | null | undefined; gate?: number; est?: number; index?: number; labels?: boolean; className?: string }) {
  const reduce = useReducedMotion();
  const pct = score == null ? 0 : Math.max(0, Math.min(100, score)) / 100;
  const t = meterTone(score, gate, est);
  const near = score != null && score < gate && gate - score <= 2;
  return (
    <div className={cn('relative', labels && 'pb-3.5', className)}>
      <div className="relative h-2 rounded-full bg-ink-800">
        <motion.div className={cn('absolute inset-0 rounded-full', s.meterFill)} style={{ background: `linear-gradient(90deg, ${t.from}, ${t.to})`, scaleX: reduce ? pct : undefined }}
          initial={reduce ? false : { scaleX: 0 }} whileInView={reduce ? undefined : { scaleX: pct }} viewport={{ once: true, margin: '0px 0px -5% 0px' }}
          transition={{ duration: 0.7, ease: EASE, delay: index * 0.04 }} />
        {near && <span aria-hidden className={s.spark} style={{ left: `${pct * 100}%` }} />}
        <span aria-hidden className="absolute -top-0.5 h-3 w-px bg-white/40" style={{ left: `${gate}%` }} />
        <span aria-hidden className="absolute -top-0.5 h-3 w-px bg-white/20" style={{ left: `${est}%` }} />
      </div>
      {labels && <>
        <span aria-hidden className="absolute bottom-0 -translate-x-1/2 text-[10px] leading-none text-fg-subtle tabular-nums" style={{ left: `${gate}%` }}>{gate}</span>
        <span aria-hidden className="absolute bottom-0 -translate-x-1/2 text-[10px] leading-none text-fg-subtle/70 tabular-nums" style={{ left: `${est}%` }}>{est}</span>
      </>}
    </div>
  );
}
export function MeterRow({ name, score, gate = 20, est = 60, chip, sub, action, index = 0, leading, href, className, dense }: {
  name: ReactNode; score: number | null | undefined; gate?: number; est?: number; chip?: ReactNode; sub?: ReactNode; action?: ReactNode;
  index?: number; leading?: ReactNode; href?: string; className?: string; dense?: boolean;
}) {
  const nm = href ? <Link href={href} className="truncate hover:text-gold-soft">{name}</Link> : <span className="truncate">{name}</span>;
  return (
    <div className={cn('flex items-center gap-3 px-5', dense ? 'py-2.5' : 'py-3', className)}>
      {leading}
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <span className="flex min-w-0 items-center gap-2 text-sm font-medium text-fg">{nm}</span>
          {chip}
          <span className="ml-auto shrink-0 font-display text-[15px] font-semibold tabular-nums text-fg">{fmtGate(score)}<span className="ml-0.5 text-[11px] font-medium text-fg-subtle">/100</span></span>
        </div>
        <MeterTrack score={score} gate={gate} est={est} index={index} className="mt-2" />
        {sub && <p className="mt-0.5 truncate text-xs text-fg-subtle">{sub}</p>}
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
}
/** "0.1 pt to trainer gate" / "Eligible · +12.3 over gate" */
export function gateLine(score: number | null | undefined, gate = 20, est = 60) {
  if (score == null) return 'Not measured yet';
  if (score >= est) return 'Established trainer level';
  if (score >= gate) return `Eligible to teach · ${fmtGate(est - score)} pt to Established`;
  return `${fmtGate(gate - score)} pt to trainer gate`;
}

/* ═════════════════════ TeaserState (F11) ═════════════════════ */
export function TeaserState({ title, lede, seed = 'hue', icon, art, children, actions, className, tone = 'gold', eyebrow }: {
  title: ReactNode; lede?: ReactNode; seed?: string; icon?: ReactNode; art?: ReactNode; children?: ReactNode; actions?: ReactNode; className?: string; tone?: HueTone; eyebrow?: ReactNode;
}) {
  return (
    <Surface tone={tone} className={cn('grid max-h-none md:min-h-[220px] md:grid-cols-[minmax(0,1fr)_40%]', className)}>
      <div className="relative z-[1] flex min-w-0 flex-col p-5 sm:p-6">
        {eyebrow && <Eyebrow className="mb-2 block">{eyebrow}</Eyebrow>}
        <div className="flex items-start gap-3">
          {icon && <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl border border-white/10 bg-ink-850 [&_svg]:h-[18px] [&_svg]:w-[18px]" style={{ color: `rgb(${TONE_VAR[tone]})` }}>{icon}</span>}
          <div className="min-w-0">
            <h3 className="font-display text-lg font-semibold leading-snug text-balance">{title}</h3>
            {lede && <p className="mt-1 text-sm leading-relaxed text-fg-muted">{lede}</p>}
          </div>
        </div>
        {children && <div className="mt-4 min-w-0">{children}</div>}
        {actions && <div className="mt-auto flex flex-wrap gap-2 pt-4">{actions}</div>}
      </div>
      <div aria-hidden className="relative hidden min-h-[160px] overflow-hidden md:block">
        {art ?? <DomainArt seed={seed} animated rounded={false} glyph={false} className="absolute inset-0 h-full w-full" />}
        <div className="absolute inset-0 opacity-[0.12]"><HexPattern /></div>
        <div className="absolute inset-0 bg-gradient-to-r from-ink-900 via-ink-900/40 to-transparent" />
      </div>
    </Surface>
  );
}

/* ═════════════════════ Listbox (F13, replaces native select) ═════════════════════ */
export interface ListOption<T extends string> { value: T; label: ReactNode; hint?: ReactNode; text?: string }
export function Listbox<T extends string>({ value, onChange, options, ariaLabel, leading, className, disabled, title, align = 'left', size = 'md', buttonClassName, renderValue }: {
  value: T; onChange: (v: T) => void; options: ListOption<T>[]; ariaLabel: string; leading?: ReactNode; className?: string; disabled?: boolean;
  title?: string; align?: 'left' | 'right'; size?: 'sm' | 'md' | 'lg'; buttonClassName?: string; renderValue?: (o: ListOption<T> | undefined) => ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const [hi, setHi] = useState(0);
  const btn = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const wrap = useRef<HTMLDivElement>(null);
  const id = useId();
  const cur = options.find((o) => o.value === value);
  const typed = useRef({ s: '', t: 0 });
  useEffect(() => {
    if (!open) return;
    setHi(Math.max(0, options.findIndex((o) => o.value === value)));
    const away = (e: MouseEvent) => { if (!wrap.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener('mousedown', away);
    requestAnimationFrame(() => list.current?.focus());
    return () => document.removeEventListener('mousedown', away);
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  useLayoutEffect(() => { if (open) list.current?.querySelector<HTMLElement>(`[data-i="${hi}"]`)?.scrollIntoView({ block: 'nearest' }); }, [hi, open]);
  const pick = (i: number) => { const o = options[i]; if (o) onChange(o.value); setOpen(false); btn.current?.focus(); };
  const onKey = (e: ReactKeyboardEvent) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setHi((h) => Math.min(options.length - 1, h + 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setHi((h) => Math.max(0, h - 1)); }
    else if (e.key === 'Home') { e.preventDefault(); setHi(0); }
    else if (e.key === 'End') { e.preventDefault(); setHi(options.length - 1); }
    else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(hi); }
    else if (e.key === 'Escape' || e.key === 'Tab') { setOpen(false); if (e.key === 'Escape') btn.current?.focus(); }
    else if (e.key.length === 1) {
      const now = Date.now(); typed.current = { s: (now - typed.current.t < 600 ? typed.current.s : '') + e.key.toLowerCase(), t: now };
      const i = options.findIndex((o) => (o.text ?? (typeof o.label === 'string' ? o.label : '')).toLowerCase().startsWith(typed.current.s));
      if (i >= 0) setHi(i);
    }
  };
  return (
    <div ref={wrap} className={cn('relative min-w-0', className)} title={title}>
      <button ref={btn} type="button" disabled={disabled} aria-haspopup="listbox" aria-expanded={open} aria-label={ariaLabel} aria-controls={open ? `${id}-l` : undefined}
        onClick={() => setOpen((o) => !o)}
        onKeyDown={(e) => { if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); setOpen(true); } }}
        className={cn('flex w-full min-w-0 items-center gap-2 rounded-xl border border-white/[0.08] bg-ink-800/80 px-3 text-left text-sm text-fg transition hover:border-white/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold/50 disabled:cursor-not-allowed disabled:opacity-50 [&_svg]:shrink-0',
          size === 'sm' ? 'h-9' : size === 'lg' ? 'h-12' : 'h-10', buttonClassName)}>
        {leading && <span className="text-fg-subtle [&_svg]:h-4 [&_svg]:w-4">{leading}</span>}
        <span className="min-w-0 flex-1 truncate">{renderValue ? renderValue(cur) : cur?.label ?? 'Select'}</span>
        <ChevronDown className={cn('h-4 w-4 text-fg-subtle transition-transform', open && 'rotate-180')} />
      </button>
      {open && (
        <ul ref={list} id={`${id}-l`} role="listbox" tabIndex={-1} aria-label={ariaLabel} aria-activedescendant={`${id}-o${hi}`} onKeyDown={onKey}
          className={cn(s.pop, 'absolute z-50 mt-1.5 max-h-72 min-w-full overflow-y-auto p-1 focus:outline-none', align === 'right' ? 'right-0' : 'left-0')} style={{ width: 'max-content', maxWidth: 'min(340px, 86vw)' }}>
          {options.map((o, i) => {
            const sel = o.value === value;
            return (
              <li key={o.value} id={`${id}-o${i}`} data-i={i} role="option" aria-selected={sel} onMouseEnter={() => setHi(i)} onMouseDown={(e) => { e.preventDefault(); pick(i); }}
                className={cn('flex cursor-pointer items-center gap-2 rounded-lg px-2.5 py-2 text-sm', i === hi ? 'bg-white/[0.06] text-fg' : 'text-fg-muted')}>
                <span className="grid h-4 w-4 place-items-center">{sel && <Check className="h-3.5 w-3.5 text-gold" />}</span>
                <span className="min-w-0 flex-1 truncate">{o.label}</span>
                {o.hint != null && <span className="shrink-0 text-xs tabular-nums text-fg-subtle">{o.hint}</span>}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

/* ═════════════════════ ActivityTicker (F6) ═════════════════════ */
export interface TickerItem { key: string; icon?: ReactNode; actor: ReactNode; target?: ReactNode; domain?: ReactNode; value?: { text: string; tone?: HueTone } | null; at?: string | null }
const TickerCtx = createContext(false);
/** 36px marquee of real events with edge fades; pauses on hover; honest idle line when empty. */
export function ActivityTicker({ items, idleText = 'Quiet right now', label = 'Live', className }: { items: TickerItem[]; idleText?: ReactNode; label?: ReactNode; className?: string }) {
  const [, tick] = useState(0);
  useEffect(() => { const t = setInterval(() => tick((n) => n + 1), 30_000); return () => clearInterval(t); }, []);
  const has = items.length > 0;
  return (
    <TickerCtx.Provider value>
      <div role="region" aria-label="Recent activity" className={cn(s.s1, 'flex h-10 items-center overflow-hidden !rounded-full pl-1.5', className)}>
        <span className={cn('inline-flex h-7 shrink-0 items-center gap-2 rounded-full px-3 text-[11px] font-semibold uppercase tracking-[0.14em]', has ? 'bg-mint/10 text-mint' : 'bg-ink-800 text-fg-subtle')}>
          <LiveDot tone="mint" live={has} />{has ? label : 'Quiet'}
        </span>
        {has ? (
          <Marquee speed={40} className="min-w-0 flex-1">
            {items.map((it) => (
              <span key={it.key} className="mx-3 inline-flex items-center gap-2 whitespace-nowrap text-[13px] text-fg-muted">
                {it.icon && <span className="text-fg-subtle [&_svg]:h-3.5 [&_svg]:w-3.5">{it.icon}</span>}
                <span className="font-medium text-fg">{it.actor}</span>
                {it.target && <><span className="text-fg-subtle">→</span><span className="text-fg">{it.target}</span></>}
                {it.domain && <span className="rounded-full border border-white/[0.08] bg-ink-800/80 px-2 py-0.5 text-[11px] text-fg-muted">{it.domain}</span>}
                {it.value && <span className={cn('font-display font-semibold tabular-nums', TONE_TXT[it.value.tone ?? 'gold'])}>{it.value.text}</span>}
                {it.at && <span className="text-xs text-fg-subtle">{fmtAgo(it.at)}</span>}
                <span aria-hidden className="ml-3 text-paper/10">◆</span>
              </span>
            ))}
          </Marquee>
        ) : <span className="min-w-0 truncate px-3 text-[13px] text-fg-subtle">{idleText}</span>}
      </div>
    </TickerCtx.Provider>
  );
}
export const useInTicker = () => useContext(TickerCtx);

/* ═════════════════════ StepTimeline (vertical, animated) ═════════════════════ */
export function StepTimeline({ steps, current = -1, className }: { steps: { title: ReactNode; body?: ReactNode }[]; current?: number; className?: string }) {
  const colors = ['var(--gold)', 'var(--magenta)', 'var(--violet)', 'var(--cyan)', 'var(--mint)'];
  return (
    <ol className={cn('relative space-y-4', className)}>
      <span aria-hidden className="absolute bottom-4 left-[15px] top-4 w-px bg-gradient-to-b from-gold/60 via-violet/50 to-cyan/60" />
      {steps.map((x, i) => {
        const c = colors[i % colors.length]!;
        const now = i === current; const done = current > i;
        return (
          <motion.li key={i} className="relative flex items-start gap-3" initial={{ opacity: 0, x: -6 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.2 + i * 0.08, duration: 0.4, ease: EASE }}>
            <span className={cn('relative z-[1] grid h-[31px] w-[31px] shrink-0 place-items-center rounded-full border bg-ink-950 font-display text-xs font-semibold tabular-nums', now && s.stepNow)}
              style={{ color: `rgb(${c})`, borderColor: `rgb(${c} / ${done || now ? 0.8 : 0.4})`, background: done ? `rgb(${c} / 0.15)` : undefined }}>
              {done ? <Check className="h-3.5 w-3.5" /> : i + 1}
            </span>
            <span className="min-w-0 pt-0.5">
              <span className="block text-sm font-medium text-fg">{x.title}</span>
              {x.body && <span className="block text-xs leading-snug text-fg-subtle">{x.body}</span>}
            </span>
          </motion.li>
        );
      })}
    </ol>
  );
}

/* ═════════════════════ misc ═════════════════════ */
export function DeltaPill({ d, bar, className }: { d: number | null | undefined; bar?: number | null; className?: string }) {
  if (d == null) return null;
  const up = d > 0 && (bar == null || d >= bar); const down = d < 0;
  return (
    <span className={cn('inline-flex h-6 items-center gap-1 rounded-full px-2 font-display text-xs font-semibold tabular-nums',
      up ? 'bg-mint/10 text-mint' : down ? 'bg-coral/10 text-coral' : 'bg-ink-800 text-fg-muted', className)}>
      {up ? '▲' : down ? '▼' : '•'} {fmtSignedPts(d)}<span className="text-[10px] font-medium opacity-70">pt</span>
    </span>
  );
}
/** Two overlapping hex avatars (trainer over learner). */
export function AvatarPair({ a, b, size = 34 }: { a: ReactNode; b: ReactNode; size?: number }) {
  return (
    <span className="relative inline-flex shrink-0" style={{ width: size * 1.6, height: size }}>
      <span className="absolute left-0 top-0">{a}</span>
      <span className="absolute top-0 rounded-full" style={{ left: size * 0.6 }}>{b}</span>
    </span>
  );
}
/** Wave bars (rooms "live audio" style); CSS scaleY only. */
export function Wave({ live, className, bars = 5 }: { live?: boolean; className?: string; bars?: number }) {
  return <span aria-hidden className={cn(s.wave, live && s.waveLive, className)}>{Array.from({ length: bars }, (_, i) => <span key={i} style={{ animationDelay: `${(i * 0.13) % 0.7}s` }} />)}</span>;
}
export function Beam({ live, className }: { live?: boolean; className?: string }) {
  return <span aria-hidden className={cn(s.beam, live && s.beamLive, 'block', className)} />;
}

/* ═════════════════════ Panel (S1 recipe with header) ═════════════════════ */
/** Header (tone icon tile, title, sub, action) over a padded body. `raised`/`accent` use the S2 tone glow. */
export function KitPanel({ icon, iconTone = 'gold', title, subtitle, actions, children, padded = true, raised, accent, className, live }: {
  icon?: ReactNode; iconTone?: HueTone; title: ReactNode; subtitle?: ReactNode; actions?: ReactNode; children?: ReactNode; padded?: boolean;
  raised?: boolean; accent?: boolean; className?: string; live?: boolean; variant?: string;
}) {
  return (
    <Surface tone={raised || accent ? iconTone : undefined} live={live} className={cn('overflow-hidden', className)}>
      <PanelHead icon={icon} tone={iconTone} title={title} sub={subtitle} action={actions} />
      {children != null && <div className={padded ? 'p-5' : ''}>{children}</div>}
    </Surface>
  );
}
