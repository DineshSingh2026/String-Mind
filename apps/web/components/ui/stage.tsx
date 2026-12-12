'use client';
/**
 * The Stage tier (Dashboard Language v2 §F1/§F2): StageHero, StageSurface, StatStrip, FeatureTile, PlayButton,
 * SplitButton and HeroButton. One Stage per page: it holds the greeting/title, live status, 1–3 actions and the key numbers.
 */
import Link from 'next/link';
import { useEffect, useRef, useState, type CSSProperties, type PointerEvent, type ReactNode } from 'react';
import { clsx as cn } from 'clsx';
import { AnimatePresence, motion, useMotionValue, useReducedMotion, useSpring, useTransform } from 'framer-motion';
import { ArrowRight, ChevronDown, Play } from 'lucide-react';
import { HexPattern } from './art';
import { LiveChip } from './live';
import { toneColor, type HueTone } from './tokens';

/* ───────── S3 surface ───────── */
/** S3 glass surface with the orbiting mesh glow, honeycomb texture and spectrum (or gold) edge light. */
export function StageSurface({ children, className, edge = 'spectrum', mesh = true, hex = true, as: As = 'section', style, innerClassName }: {
  children: ReactNode; className?: string; edge?: 'spectrum' | 'gold' | 'none'; mesh?: boolean; hex?: boolean; as?: 'section' | 'div' | 'article' | 'aside';
  style?: CSSProperties; innerClassName?: string;
}) {
  const reduce = useReducedMotion();
  return (
    <As className={cn('s3 min-w-0', edge === 'gold' && 's3--gold', edge === 'none' && 's3--plain', className)} style={style}>
      {mesh && (
        <motion.div aria-hidden className="s3-mesh" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: reduce ? 0.15 : 0.9 }}>
          <i /><i /><i />
        </motion.div>
      )}
      {hex && <HexPattern opacity={0.06} mask="tr" className="z-0" />}
      <div className={cn('relative z-[1] min-w-0', innerClassName)}>{children}</div>
    </As>
  );
}

/* ───────── buttons ───────── */
/** 48px uppercase primary (gold sheen) or ghost button for the Stage action row. */
export function HeroButton({ children, href, onClick, icon, variant = 'primary', className, disabled, type = 'button' }: {
  children: ReactNode; href?: string; onClick?: () => void; icon?: ReactNode; variant?: 'primary' | 'ghost'; className?: string; disabled?: boolean; type?: 'button' | 'submit';
}) {
  const cls = cn('ax-btn inline-flex h-12 min-w-0 select-none items-center justify-center gap-2 whitespace-nowrap rounded-xl px-5 transition duration-150 disabled:pointer-events-none disabled:opacity-50 [&_svg]:h-4 [&_svg]:w-4',
    variant === 'primary' ? 'ax-btn--shine bg-gold-sheen text-[13px] font-semibold uppercase tracking-[0.08em] text-ink-950 shadow-gold hover:-translate-y-px hover:brightness-[1.08] active:scale-[0.98]'
      : 'border border-white/10 bg-ink-800/70 text-[14px] font-medium text-fg hover:-translate-y-px hover:border-white/20 hover:bg-ink-700 active:scale-[0.98]', className);
  const content = <>{icon}<span className="truncate">{children}</span></>;
  return href ? <Link href={href} className={cls}>{content}</Link> : <button type={type} onClick={onClick} disabled={disabled} className={cls}>{content}</button>;
}

export interface MenuAction { label: ReactNode; href?: string; onClick?: () => void; icon?: ReactNode; hint?: ReactNode; disabled?: boolean }

/** Primary split button: main action + caret menu of secondary verbs (S4 popover, Esc/outside closes). */
export function SplitButton({ label, icon, href, onClick, menu, className, menuLabel = 'More actions' }: {
  label: ReactNode; icon?: ReactNode; href?: string; onClick?: () => void; menu: MenuAction[]; className?: string; menuLabel?: string;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const reduce = useReducedMotion();
  useEffect(() => {
    if (!open) return;
    const h = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', h); document.addEventListener('keydown', k);
    return () => { document.removeEventListener('mousedown', h); document.removeEventListener('keydown', k); };
  }, [open]);
  const main = 'ax-btn ax-btn--shine inline-flex h-12 min-w-0 flex-1 items-center justify-center gap-2 whitespace-nowrap pl-5 pr-4 text-[13px] font-semibold uppercase tracking-[0.08em] text-ink-950 [&_svg]:h-4 [&_svg]:w-4';
  return (
    <div ref={ref} className={cn('relative inline-flex min-w-0 rounded-xl bg-gold-sheen shadow-gold transition hover:brightness-[1.06]', className)}>
      {href ? <Link href={href} className={main}>{icon}<span className="truncate">{label}</span></Link> : <button type="button" onClick={onClick} className={main}>{icon}<span className="truncate">{label}</span></button>}
      {menu.length > 0 && (
        <>
          <span aria-hidden className="my-2.5 w-px bg-ink-950/25" />
          <button type="button" aria-label={menuLabel} aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen((o) => !o)} className="inline-flex h-12 w-11 shrink-0 items-center justify-center rounded-r-xl text-ink-950 transition hover:bg-black/10">
            <ChevronDown className={cn('h-4 w-4 transition-transform', open && 'rotate-180')} />
          </button>
        </>
      )}
      <AnimatePresence>
        {open && (
          <motion.div role="menu" initial={reduce ? { opacity: 0 } : { opacity: 0, y: -6, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.14 }}
            className="s4 absolute left-0 top-[calc(100%+8px)] z-40 max-h-[320px] w-[min(20rem,calc(100vw-2rem))] overflow-y-auto p-1.5">
            {menu.map((m, i) => {
              const cls = cn('flex w-full items-center gap-2.5 rounded-lg px-3 py-2.5 text-left text-[13.5px] text-fg-muted transition hover:bg-white/[0.05] hover:text-fg', m.disabled && 'pointer-events-none opacity-50');
              const body = <>{m.icon && <span className="shrink-0 text-fg-subtle [&>svg]:h-4 [&>svg]:w-4">{m.icon}</span>}<span className="min-w-0 flex-1 truncate">{m.label}</span>{m.hint && <span className="shrink-0 text-xs text-fg-subtle">{m.hint}</span>}</>;
              return m.href ? <Link key={i} role="menuitem" href={m.href} className={cls} onClick={() => setOpen(false)}>{body}</Link>
                : <button key={i} role="menuitem" type="button" className={cls} onClick={() => { setOpen(false); m.onClick?.(); }}>{body}</button>;
            })}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

/* ───────── StatStrip ───────── */
export interface StageStat { label: ReactNode; value: ReactNode; hint?: ReactNode; tone?: HueTone; href?: string }
/** Bottom stat strip of a Stage: up to 4–5 stats separated by hairlines (2×2 on phones). */
export function StatStrip({ stats, className }: { stats: StageStat[]; className?: string }) {
  return (
    <dl className={cn('grid grid-cols-2 gap-y-4 border-t border-white/[0.07] pt-5', stats.length >= 5 ? 'sm:grid-cols-5' : stats.length === 3 ? 'sm:grid-cols-3' : 'sm:grid-cols-4', className)}>
      {stats.map((s, i) => {
        const inner = (
          <>
            <dt className="eyebrow leading-[1.3]">{s.label}</dt>
            <dd className="mt-2 flex min-w-0 flex-wrap items-baseline gap-x-1.5 gap-y-0.5">
              <span className="num text-[20px] leading-none" style={s.tone ? { color: toneColor[s.tone] } : undefined}>{s.value}</span>
              {s.hint && <span className="text-[12px] text-fg-subtle">{s.hint}</span>}
            </dd>
          </>
        );
        return (
          <div key={i} className={cn('min-w-0 pr-3', i % 2 === 1 && 'max-sm:border-l max-sm:border-white/[0.07] max-sm:pl-4', i > 0 && 'sm:border-l sm:border-white/[0.07] sm:pl-5')}>
            {s.href ? <Link href={s.href} className="block rounded-md transition hover:opacity-80">{inner}</Link> : inner}
          </div>
        );
      })}
    </dl>
  );
}

/* ───────── StageHero ───────── */
export function stageDate() { return new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' }); }
export const greetingWord = () => { const h = new Date().getHours(); return h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening'; };

/**
 * The page's dominant surface. Left: eyebrow row (LIVE chip + date) · title (greeting + gradient name) · lede ·
 * actions · featured row · stat strip. Right (lg): optional `aside`. `size="page"` renders a 30px page title.
 */
export function StageHero({ eyebrow, live, date, title, name, lede, actions, featured, stats, aside, className, size = 'hero', edge = 'spectrum', children }: {
  eyebrow?: ReactNode; live?: { label: ReactNode; tone?: HueTone; idle?: boolean } | null; date?: boolean | string;
  title: ReactNode; name?: ReactNode; lede?: ReactNode; actions?: ReactNode; featured?: ReactNode; stats?: StageStat[];
  aside?: ReactNode; className?: string; size?: 'hero' | 'page'; edge?: 'spectrum' | 'gold' | 'none'; children?: ReactNode;
}) {
  const [d, setD] = useState<string | null>(typeof date === 'string' ? date : null);
  useEffect(() => { if (date === true) setD(stageDate()); }, [date]);
  return (
    <StageSurface className={className} edge={edge}>
      <div className={cn('grid min-w-0 gap-6 p-5 lg:p-7', aside && 'xl:grid-cols-[minmax(0,1fr)_minmax(0,340px)] xl:gap-8')}>
        <div className="flex min-w-0 flex-col">
          {(live || d || eyebrow) && (
            <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2">
              {live && <LiveChip tone={live.tone ?? 'mint'} idle={live.idle}>{live.label}</LiveChip>}
              {eyebrow && <span className="eyebrow !text-gold-soft">{eyebrow}</span>}
              {d && <span className="text-[13px] text-fg-subtle">{d}</span>}
            </div>
          )}
          <h1 className={cn('mt-3 min-w-0 text-balance font-display font-semibold text-fg',
            size === 'hero' ? 'text-[32px] leading-[1.05] tracking-[-0.02em] lg:text-[44px]' : 'text-[24px] leading-[1.15] tracking-[-0.02em] lg:text-[30px]')}>
            {title}{name ? <>{' '}<span className="text-hive-gradient">{name}</span></> : null}
          </h1>
          {lede && <p className="mt-2.5 max-w-[60ch] text-[14px] leading-[1.55] text-fg-muted sm:text-[15px]">{lede}</p>}
          {actions && <div className="mt-5 grid grid-cols-2 gap-2.5 sm:flex sm:flex-wrap sm:items-center [&>*:first-child]:col-span-2 sm:[&>*:first-child]:col-span-1">{actions}</div>}
          {featured && <div className="mt-6 min-w-0">{featured}</div>}
          {children}
          {stats && stats.length > 0 && <StatStrip stats={stats} className="mt-6" />}
        </div>
        {aside && <div className="min-w-0">{aside}</div>}
      </div>
    </StageSurface>
  );
}

/* ───────── PlayButton ───────── */
const PLAY: Record<string, string> = { magenta: '--magenta', coral: '--coral', electric: '--electric', mint: '--mint', gold: '--gold', violet: '--violet', cyan: '--cyan' };
export function PlayButton({ tone = 'magenta', size = 48, label = 'Open', className }: { tone?: HueTone; size?: number; label?: string; className?: string }) {
  const v = PLAY[tone] ?? '--magenta';
  return (
    <span aria-hidden={!label} aria-label={label} className={cn('relative inline-flex shrink-0 items-center justify-center rounded-full text-paper transition-transform duration-200 group-hover:scale-[1.08]', className)}
      style={{ width: size, height: size, background: `radial-gradient(circle at 35% 30%, rgb(255 255 255 / 0.35), transparent 45%), rgb(var(${v}))`, boxShadow: `0 8px 24px -6px rgb(var(${v}) / 0.7), inset 0 1px 0 rgb(255 255 255 / 0.4)` }}>
      <span aria-hidden className="absolute inset-[-6px] rounded-full opacity-0 transition-opacity duration-200 group-hover:opacity-100" style={{ boxShadow: `0 0 26px 2px rgb(var(${v}) / 0.55)` }} />
      <Play className="relative h-[42%] w-[42%] translate-x-[1px] fill-current transition-transform duration-200 group-hover:translate-x-[3px]" />
    </span>
  );
}

/* ───────── ActionLabel ───────── */
/**
 * The labelled action at the foot of a card: says exactly what happens ("Open results →", "Watch live").
 * `live` adds a pulsing dot; `media` (only for things that actually stream, e.g. a live transcript) adds a play glyph.
 */
export function ActionLabel({ children, tone = 'neutral', live, media, icon, className }: {
  children: ReactNode; tone?: HueTone; live?: boolean; media?: boolean; icon?: ReactNode; className?: string;
}) {
  const c = tone === 'neutral' ? undefined : toneColor[tone];
  return (
    <span className={cn('inline-flex h-9 min-w-0 max-w-full items-center gap-2 rounded-full border border-white/[0.12] bg-white/[0.04] px-3.5 text-[13px] font-medium text-fg transition-colors duration-200 group-hover:border-white/25 group-hover:bg-white/[0.08] [&_svg]:h-3.5 [&_svg]:w-3.5 [&_svg]:shrink-0', className)}
      style={c ? { borderColor: `color-mix(in srgb, ${c} 38%, transparent)`, background: `color-mix(in srgb, ${c} 9%, transparent)` } : undefined}>
      {live && <span aria-hidden className="pulse-dot relative inline-block h-2 w-2 shrink-0 rounded-full bg-coral text-coral" />}
      {media ? <Play className="fill-current" /> : icon}
      <span className="truncate">{children}</span>
      {!media && <ArrowRight aria-hidden className="transition-transform duration-200 group-hover:translate-x-0.5" />}
    </span>
  );
}

/* ───────── InsightCard ───────── */
/**
 * Calm data card (flat ink surface, 1px border): eyebrow (+ optional chip in the top-right corner, never over the
 * eyebrow) · title · sub · children (meters, numbers) · a labelled action pinned to the bottom. The whole card links.
 */
export function InsightCard({ eyebrow, eyebrowTone, icon, chip, title, sub, children, href, onClick, action, actionTone, actionIcon, live, media, className, art }: {
  eyebrow: ReactNode; eyebrowTone?: HueTone; icon?: ReactNode; chip?: ReactNode; title: ReactNode; sub?: ReactNode; children?: ReactNode;
  href?: string; onClick?: () => void; action?: ReactNode; actionTone?: HueTone; actionIcon?: ReactNode; live?: boolean; media?: boolean; className?: string;
  /** optional art strip under the header (e.g. a small HoneyComb) */
  art?: ReactNode;
}) {
  const ec = eyebrowTone ? toneColor[eyebrowTone] : undefined;
  const body = (
    <>
      <div className="flex min-w-0 items-start justify-between gap-3">
        <p className="eyebrow flex min-w-0 items-center gap-1.5 !tracking-[0.12em] [&_svg]:h-3.5 [&_svg]:w-3.5 [&_svg]:shrink-0" style={ec ? { color: ec } : undefined}>
          {live && <span aria-hidden className="pulse-dot relative inline-block h-1.5 w-1.5 shrink-0 rounded-full bg-mint text-mint" />}
          {icon}<span className="min-w-0">{eyebrow}</span>
        </p>
        {chip && <span className="shrink-0">{chip}</span>}
      </div>
      {art && <div className="-mx-5 mt-3">{art}</div>}
      <p className="mt-2.5 line-clamp-2 text-[17px] font-semibold leading-snug tracking-[-0.01em] text-fg">{title}</p>
      {sub && <p className="mt-1 line-clamp-2 text-[13px] leading-snug text-fg-muted">{sub}</p>}
      {children}
      {action && <div className="mt-auto flex pt-4"><ActionLabel tone={actionTone} live={live && !media} media={media} icon={actionIcon}>{action}</ActionLabel></div>}
    </>
  );
  const cls = cn('s-flat group flex h-full min-w-0 flex-col overflow-hidden p-5', (href || onClick) && 's-flat-hover', className);
  return href ? <Link href={href} className={cls}>{body}</Link> : onClick ? <button type="button" onClick={onClick} className={cn(cls, 'w-full text-left')}>{body}</button> : <div className={cls}>{body}</div>;
}

/* ───────── FeatureTile ───────── */
/**
 * Media-style tile. `compact` (96px): 64px art thumb · kicker / title / sub · labelled action.
 * `tall` (168px+): art is the full-bleed background with a scrim; text bottom-left, the badge sits in the top-right
 * corner, the labelled action under the text. A play glyph appears only when `media` is set (real streams).
 */
export function FeatureTile({ kicker, title, sub, art, href, onClick, playTone = 'neutral', badge, variant = 'compact', live, children, className, playLabel, media }: {
  kicker: ReactNode; title: ReactNode; sub?: ReactNode; art?: ReactNode; href?: string; onClick?: () => void; playTone?: HueTone;
  badge?: ReactNode; variant?: 'compact' | 'tall'; live?: boolean; children?: ReactNode; className?: string; playLabel?: string; media?: boolean;
}) {
  const reduce = useReducedMotion();
  const ref = useRef<HTMLDivElement>(null);
  const px = useMotionValue(0.5), py = useMotionValue(0.5);
  const sx = useSpring(px, { stiffness: 200, damping: 20 }), sy = useSpring(py, { stiffness: 200, damping: 20 });
  const rY = useTransform(sx, [0, 1], [-2, 2]), rX = useTransform(sy, [0, 1], [2, -2]);
  const onMove = (e: PointerEvent<HTMLDivElement>) => {
    if (reduce || e.pointerType !== 'mouse') return;
    const el = ref.current; if (!el) return;
    const r = el.getBoundingClientRect();
    el.style.setProperty('--mx', `${e.clientX - r.left}px`); el.style.setProperty('--my', `${e.clientY - r.top}px`);
    px.set((e.clientX - r.left) / r.width); py.set((e.clientY - r.top) / r.height);
  };
  const reset = () => { px.set(0.5); py.set(0.5); };
  const tall = variant === 'tall';
  const act = (href || onClick) ? <ActionLabel tone={playTone} live={live && !media} media={media}>{playLabel ?? 'Open'}</ActionLabel> : null;
  const content = (
    <>
      {tall && art && <div className="absolute inset-0 -z-10 [&>*]:!h-full [&>*]:!w-full [&>*]:!rounded-none [&>div>span]:!items-start [&>div>span]:!justify-end [&>div>span]:!p-4 [&>div>span>svg]:!h-8 [&>div>span>svg]:!w-8 [&>div>span]:!text-paper/45">{art}</div>}
      {tall && <div aria-hidden className="absolute inset-0 -z-10 bg-[linear-gradient(180deg,rgb(7_8_13/0.05)_0%,rgb(7_8_13/0.55)_55%,rgb(7_8_13/0.92)_100%)]" />}
      {tall && badge && <span className="absolute right-4 top-4 z-[1]">{badge}</span>}
      <div aria-hidden className="pointer-events-none absolute inset-0 opacity-0 transition-opacity duration-300 group-hover:opacity-100" style={{ background: 'radial-gradient(260px circle at var(--mx, 50%) var(--my, 0%), rgb(255 255 255 / 0.07), transparent 60%)' }} />
      <div className={cn('relative flex min-w-0 gap-3.5', tall ? 'h-full items-end p-4 sm:p-5' : 'items-center p-3.5 pr-4')}>
        {!tall && art && <div className="relative h-14 w-14 shrink-0 overflow-hidden rounded-[14px] ring-1 ring-white/10 sm:h-16 sm:w-16 [&>*]:!h-full [&>*]:!w-full">{art}</div>}
        <div className="min-w-0 flex-1">
          <div className="flex min-w-0 items-center gap-2">
            <p className="eyebrow min-w-0 truncate !tracking-[0.12em]">{kicker}</p>
            {!tall && badge}
          </div>
          <p className={cn('mt-1.5 font-semibold leading-tight text-fg', tall ? 'line-clamp-2 text-[18px]' : 'line-clamp-2 text-[16px] [overflow-wrap:anywhere]')}>{title}</p>
          {sub && <p className="mt-0.5 line-clamp-2 text-[13px] text-fg-muted">{sub}</p>}
          {children}
          {tall && act && <div className="mt-3 flex">{act}</div>}
        </div>
        {!tall && act && <span className="hidden shrink-0 sm:inline-flex">{act}</span>}
      </div>
    </>
  );
  const cls = cn('group relative isolate block h-full min-w-0 overflow-hidden rounded-2xl border border-white/[0.08] bg-ink-950/45 transition-colors duration-200 hover:border-white/[0.16]',
    tall ? 'min-h-[168px]' : 'min-h-[96px]', live && 'live-edge', className);
  const inner = href ? <Link href={href} className={cls}>{content}</Link> : onClick ? <button type="button" onClick={onClick} className={cn(cls, 'w-full text-left')}>{content}</button> : <div className={cls}>{content}</div>;
  return (
    <motion.div ref={ref} onPointerMove={onMove} onPointerLeave={reset} className="h-full min-w-0" style={reduce ? undefined : { rotateX: rX, rotateY: rY, transformPerspective: 900 }}>
      {inner}
    </motion.div>
  );
}

/** A Stage-lite page header for list pages: eyebrow · title · description · live chip · actions · inline stats. */
export function PageStage({ eyebrow, title, description, live, actions, stats, children, className, aside }: {
  eyebrow?: ReactNode; title: ReactNode; description?: ReactNode; live?: { label: ReactNode; tone?: HueTone; idle?: boolean } | null;
  actions?: ReactNode; stats?: StageStat[]; children?: ReactNode; className?: string; aside?: ReactNode;
}) {
  return (
    <StageSurface className={className}>
      <div className={cn('grid min-w-0 gap-6 p-5 lg:p-7', aside && 'xl:grid-cols-[minmax(0,1fr)_minmax(0,340px)] xl:gap-8')}>
        <div className="min-w-0">
          <div className="flex min-w-0 flex-col gap-4 md:flex-row md:items-end md:justify-between">
            <div className="min-w-0">
              {(live || eyebrow) && <div className="mb-3 flex flex-wrap items-center gap-3">{live && <LiveChip tone={live.tone ?? 'mint'} idle={live.idle}>{live.label}</LiveChip>}{eyebrow && <span className="eyebrow !text-gold-soft">{eyebrow}</span>}</div>}
              <h1 className="text-balance font-display text-[24px] font-semibold leading-[1.15] tracking-[-0.02em] text-fg lg:text-[30px]">{title}</h1>
              {description && <p className="mt-2 max-w-[62ch] text-[14px] leading-[1.55] text-fg-muted">{description}</p>}
            </div>
            {actions && <div className="flex flex-wrap items-center gap-2 md:shrink-0 md:justify-end">{actions}</div>}
          </div>
          {children}
          {stats && stats.length > 0 && <StatStrip stats={stats} className="mt-6" />}
        </div>
        {aside && <div className="min-w-0">{aside}</div>}
      </div>
    </StageSurface>
  );
}
