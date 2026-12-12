'use client';
/**
 * Neuralease UI primitives. Import from '@/components/ui'.
 * Rules: gold = primary CTA & rewards; electric/violet = AI/tech; success = verified/positive.
 * Every async surface must render loading (Skeleton/Spinner), empty (EmptyState) and error (ErrorState) states.
 */
import { clsx } from 'clsx';
import { HexAvatar, HexInitials } from '@/components/brand/HexAvatar';
import Link from 'next/link';
import {
  createContext, forwardRef, useCallback, useContext, useEffect, useId, useRef, useState,
  type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode, type TextareaHTMLAttributes,
} from 'react';
import { AlertTriangle, CheckCircle2, Info, Loader2, X, XCircle } from 'lucide-react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { NumberTween } from './motion';
import { fmtIdle } from '@/lib/tokens';
import { HexPattern } from './art';
import '@/components/shell/app-motion.css';
import { PillTabs } from './controls';

export const cn = clsx;

/* ───────── Neuralease kit (docs/HUE_UI_KIT.md) ───────── */
export { PageHeader, Panel, ChartCard, KpiCard, KpiGrid } from './panel';
export { StatusChip, LiveDot, DeltaChip, IconTile } from './status';
export { Sparkline, TrendChart, ChartLegend, BarChart, BarRows, type TrendSeries } from './charts';
export { DataTable, type DataColumn } from './data-table';
export { SegmentedControl, PillNav, PillTabs, type PillNavItem } from './controls';
export { Stepper, ProgressRing, ScoreBar, type Step, type StepStatus } from './progress';
export { Drawer } from './overlay';
export { SERIES, toneColor, toneChip, scoreTone, scoreLevel, fmtScore, fmtCompact, type HueTone } from './tokens';
/* ───────── Dashboard Language v2 kit ───────── */
export { fmtInt, fmtNum, fmtCompactUS, fmtScore1, fmtGateScore, fmtDay, fmtAgo, fmtSigned } from './format';
export { NumberTween, COUNT_UP_MS, PageStagger, InView, SkeletonSwap, useOffscreenPause, useDocumentHiddenFlag, EASE_HUE, EASE_OUT_EXPO } from './motion';
export { HexPattern, DomainArt, AgentArt, domainColors } from './art';
export { LiveChip, LiveTicker, PulseDot, type TickerItem } from './live';
export { KpiTile, MicroChart, adaptiveBuckets, trimSeries, bucketLabel, toneVar, type KpiTileProps, type AdaptiveSeries, type BucketUnit } from './kpi';
export { MeterRow, ScoreRing, GateProgress } from './meter';
export { StageHero, StageSurface, StatStrip, FeatureTile, ActionLabel, InsightCard, PlayButton, SplitButton, HeroButton, PageStage, greetingWord, stageDate, type StageStat, type MenuAction } from './stage';
export { HoneyComb, type CombScore } from './comb';
export { rampColor, rampRgb, rampGradient, liftScore, scoreColor, scoreGradient } from './ramp';
export { WalletPanel, type WalletStat, type WalletSlice } from './wallet';
export { TeaserState } from './teaser';
export { Select, type SelectProps } from './select';

/* ───────── Button ───────── */
type Variant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'ai' | 'outline';
type Size = 'sm' | 'md' | 'lg';
/* One primary style (gold sheen). Ghost/secondary/outline share the ink-800 + white/10 border look. Danger is a coral outline.
 * `ai` is kept for call-site compatibility and renders as the primary (the magenta→cyan "candy" fill is retired). */
const primaryCls = 'bg-gold-sheen text-ink-950 font-semibold shadow-gold hover:brightness-[1.08] hover:-translate-y-px active:translate-y-0 active:scale-[0.98]';
const variants: Record<Variant, string> = {
  primary: primaryCls,
  secondary: 'bg-ink-800/80 text-fg border border-white/10 hover:border-white/20 hover:bg-ink-700 hover:-translate-y-px active:scale-[0.98]',
  outline: 'bg-ink-800/60 text-fg border border-white/10 hover:border-white/20 hover:bg-ink-700 hover:-translate-y-px active:scale-[0.98]',
  ghost: 'text-fg-muted hover:text-fg hover:bg-ink-800',
  danger: 'border border-coral/50 bg-coral/[0.06] text-coral hover:bg-coral/[0.12] hover:border-coral/80 active:scale-[0.98]',
  ai: primaryCls,
};
const sizes: Record<Size, string> = { sm: 'h-8 px-3 text-xs gap-1.5', md: 'h-10 px-4 text-sm gap-2', lg: 'h-12 px-6 text-[15px] gap-2' };

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> { variant?: Variant; size?: Size; loading?: boolean; href?: string; icon?: ReactNode }
export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = 'secondary', size = 'md', loading, href, icon, className, children, disabled, ...rest }, ref,
) {
  const cls = cn('ax-btn inline-flex items-center justify-center rounded-xl transition duration-150 disabled:opacity-50 disabled:pointer-events-none whitespace-nowrap select-none', (variant === 'primary' || variant === 'ai') && 'ax-btn--shine', variants[variant], sizes[size], className);
  const content = <>{loading ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : icon}{children}</>;
  if (href) return <Link href={href} className={cls}>{content}</Link>;
  return <button ref={ref} className={cls} disabled={disabled || loading} aria-busy={loading || undefined} {...rest}>{content}</button>;
});

/* ───────── Card ───────── */
export function Card({ className, children, as: As = 'div', ...rest }: { className?: string; children: ReactNode; as?: 'div' | 'section' | 'article' } & React.HTMLAttributes<HTMLElement>) {
  return <As className={cn('card', className)} {...rest}>{children}</As>;
}
export function CardHeader({ title, subtitle, action, className }: { title: ReactNode; subtitle?: ReactNode; action?: ReactNode; className?: string }) {
  return (
    <div className={cn('flex items-start justify-between gap-4 border-b border-line/60 px-5 py-4', className)}>
      <div className="min-w-0"><h3 className="text-[15px] font-semibold text-fg">{title}</h3>{subtitle && <p className="mt-0.5 text-xs text-fg-muted">{subtitle}</p>}</div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
}
export const CardBody = ({ className, children }: { className?: string; children: ReactNode }) => <div className={cn('p-5', className)}>{children}</div>;

/* ───────── Badge ───────── */
type Tone = 'neutral' | 'gold' | 'electric' | 'violet' | 'success' | 'warning' | 'danger';
const tones: Record<Tone, string> = {
  neutral: 'bg-ink-800 text-fg-muted border-line',
  gold: 'bg-gold/10 text-gold-soft border-gold/30',
  electric: 'bg-electric/10 text-electric-soft border-electric/30',
  violet: 'bg-violet/10 text-violet-soft border-violet/30',
  success: 'bg-success/10 text-success-soft border-success/30',
  warning: 'bg-warning/10 text-warning border-warning/30',
  danger: 'bg-danger/10 text-danger-soft border-danger/30',
};
export function Badge({ tone = 'neutral', children, className, icon }: { tone?: Tone; children: ReactNode; className?: string; icon?: ReactNode }) {
  return <span className={cn('inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium leading-4', tones[tone], className)}>{icon}{children}</span>;
}

/* ───────── Form fields ───────── */
export function Field({ label, hint, error, children, htmlFor, required }: { label: string; hint?: string; error?: string; children: ReactNode; htmlFor?: string; required?: boolean }) {
  return (
    <div className="space-y-1.5">
      <label htmlFor={htmlFor} className="block text-xs font-medium text-fg-muted">{label}{required && <span className="text-gold"> *</span>}</label>
      {children}
      {error ? <p className="text-xs text-danger-soft" role="alert">{error}</p> : hint ? <p className="text-xs text-fg-subtle">{hint}</p> : null}
    </div>
  );
}
const inputCls = 'w-full rounded-xl border border-white/[0.08] bg-ink-800/70 px-3 text-sm text-fg placeholder:text-fg-subtle transition hover:border-white/[0.14] focus:border-gold/50 focus:outline-none focus:shadow-ring disabled:opacity-60';
export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(function Input({ className, ...p }, ref) {
  return <input ref={ref} className={cn(inputCls, 'h-10', className)} {...p} />;
});
export const Textarea = forwardRef<HTMLTextAreaElement, TextareaHTMLAttributes<HTMLTextAreaElement>>(function Textarea({ className, ...p }, ref) {
  return <textarea ref={ref} className={cn(inputCls, 'min-h-[96px] py-2.5', className)} {...p} />;
});
export function Checkbox({ label, checked, onChange, id }: { label: ReactNode; checked: boolean; onChange: (v: boolean) => void; id?: string }) {
  const gen = useId(); const cid = id ?? gen;
  return (
    <label htmlFor={cid} className="flex cursor-pointer items-start gap-2.5 text-sm text-fg-muted">
      <input id={cid} type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="mt-0.5 h-4 w-4 rounded border-line bg-ink-950 accent-[rgb(var(--gold))]" />
      <span>{label}</span>
    </label>
  );
}
export function Toggle({ checked, onChange, label, disabled }: { checked: boolean; onChange: (v: boolean) => void; label: string; disabled?: boolean }) {
  return (
    <button type="button" role="switch" aria-checked={checked} aria-label={label} disabled={disabled} onClick={() => onChange(!checked)}
      className={cn('relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition disabled:opacity-50', checked ? 'border-gold/60 bg-gold/80' : 'border-line bg-ink-800')}>
      <span className={cn('inline-block h-4.5 w-[18px] h-[18px] rounded-full bg-paper shadow transition', checked ? 'translate-x-[22px]' : 'translate-x-[3px]')} />
    </button>
  );
}

/* ───────── Tabs ───────── */
/** In-page tabs. Renders the v2 pill look (PillTabs); the old underline tabs are retired. */
export function Tabs<T extends string>({ tabs, value, onChange, className }: { tabs: { value: T; label: ReactNode; count?: number }[]; value: T; onChange: (v: T) => void; className?: string }) {
  return <PillTabs items={tabs} value={value} onChange={onChange} className={className} />;
}

/* ───────── Modal ───────── */
type ModalProps = { open: boolean; onClose: () => void; title: ReactNode; description?: ReactNode; children?: ReactNode; footer?: ReactNode; size?: 'sm' | 'md' | 'lg' | 'xl' };
export function Modal(props: ModalProps) {
  return <AnimatePresence>{props.open && <ModalInner key="modal" {...props} />}</AnimatePresence>;
}
function ModalInner({ onClose, title, description, children, footer, size = 'md' }: ModalProps) {
  const ref = useRef<HTMLDivElement>(null);
  const reduce = useReducedMotion();
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') closeRef.current(); };
    document.addEventListener('keydown', onKey);
    ref.current?.querySelector<HTMLElement>('input,select,textarea,button')?.focus();
    return () => { document.removeEventListener('keydown', onKey); prev?.focus(); };
  }, []);
  const w = { sm: 'max-w-sm', md: 'max-w-lg', lg: 'max-w-2xl', xl: 'max-w-4xl' }[size];
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-4" role="dialog" aria-modal="true" aria-label={typeof title === 'string' ? title : undefined}>
      <motion.div className="absolute inset-0 bg-black/70 backdrop-blur-sm" onClick={onClose} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: reduce ? 0 : 0.2 }} />
      <motion.div ref={ref} className={cn('relative w-full rounded-t-2xl border border-line bg-ink-900 shadow-2xl sm:rounded-2xl', w)}
        initial={reduce ? { opacity: 0 } : { opacity: 0, y: 24, scale: 0.97 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={reduce ? { opacity: 0 } : { opacity: 0, y: 16, scale: 0.98 }}
        transition={reduce ? { duration: 0 } : { type: 'spring', stiffness: 420, damping: 34 }}>
        <div className="pointer-events-none absolute inset-x-6 top-0 h-px bg-gradient-to-r from-transparent via-gold/50 to-transparent" aria-hidden />
        <div className="flex items-start justify-between gap-4 border-b border-line/60 px-5 py-4">
          <div><h2 className="text-base font-semibold">{title}</h2>{description && <p className="mt-1 text-sm text-fg-muted">{description}</p>}</div>
          <button onClick={onClose} aria-label="Close" className="rounded-lg p-1 text-fg-muted transition hover:rotate-90 hover:bg-ink-800 hover:text-fg"><X className="h-4 w-4" /></button>
        </div>
        <div className="max-h-[70vh] overflow-y-auto px-5 py-4">{children}</div>
        {footer && <div className="flex justify-end gap-2 border-t border-line/60 px-5 py-3">{footer}</div>}
      </motion.div>
    </div>
  );
}

/* ───────── Feedback states ───────── */
export const Spinner = ({ className }: { className?: string }) => <Loader2 className={cn('h-5 w-5 animate-spin text-fg-muted', className)} aria-label="Loading" />;
export const Skeleton = ({ className }: { className?: string }) => <div className={cn('ax-shimmer rounded-lg bg-ink-800/80', className)} />;

/** Premium empty state (no dashed box): S2 surface, hex texture, icon tile, title, lede, action. For page-level empties prefer TeaserState. */
export function EmptyState({ icon, title, description, action, className }: { icon?: ReactNode; title: string; description?: ReactNode; action?: ReactNode; className?: string }) {
  return (
    <div className={cn('s2 relative flex flex-col items-center justify-center overflow-hidden px-6 py-10 text-center', className)}>
      <HexPattern opacity={0.08} mask="center" />
      <div className="pointer-events-none absolute left-1/2 top-4 h-32 w-32 -translate-x-1/2 rounded-full bg-gold/10 blur-3xl" aria-hidden />
      {icon && <div className="relative mb-3 inline-flex h-11 w-11 items-center justify-center rounded-xl border border-white/10 bg-ink-800/80 text-gold-soft shadow-elev-1 [&>svg]:h-5 [&>svg]:w-5">{icon}</div>}
      <p className="relative text-[15px] font-semibold text-fg">{title}</p>
      {description && <p className="relative mt-1 max-w-md text-sm text-fg-muted">{description}</p>}
      {action && <div className="relative mt-5">{action}</div>}
    </div>
  );
}
/** Plain-words reason for a failed load. HTTP codes, stack-ish and network wording never reach end users. */
export function friendlyError(error: unknown): string | null {
  const raw = error instanceof Error ? error.message : typeof error === 'string' ? error : '';
  if (!raw || /request failed|\(\d{3}\)|\b[45]\d\d\b|fetch|network|timeout|ECONN|internal|unexpected token|json/i.test(raw)) return null;
  return raw;
}
/**
 * Calm, in-place error for one section: keeps the section's frame, says what is unavailable in plain words and offers
 * a quiet Retry. `inline` renders a single line ("Couldn't refresh · Retry") for use under content that is still shown.
 */
export function ErrorState({ error, onRetry, className, what, inline }: { error: unknown; onRetry?: () => void; className?: string; /** e.g. "Ready to train" */ what?: string; inline?: boolean }) {
  const msg = friendlyError(error);
  if (inline) {
    return (
      <p role="status" className={cn('flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-fg-subtle', className)}>
        <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-warning/80" aria-hidden />
        <span>{what ? `Couldn't refresh ${what}` : "Couldn't refresh"}{msg ? ` · ${msg}` : ''}</span>
        {onRetry && <button type="button" onClick={onRetry} className="font-medium text-fg-muted underline-offset-2 transition hover:text-fg hover:underline">Retry</button>}
      </p>
    );
  }
  return (
    <div role="status" className={cn('flex items-center gap-3 rounded-2xl border border-line/70 bg-ink-900/40 p-4 text-sm', className)}>
      <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-[10px] border border-warning/25 bg-warning/10 text-warning"><AlertTriangle className="h-4 w-4" aria-hidden /></span>
      <div className="min-w-0 flex-1">
        <p className="font-medium text-fg">{what ? `${what} is temporarily unavailable` : 'This is temporarily unavailable'}</p>
        <p className="text-xs text-fg-subtle">{msg ?? 'Neuralease is retrying in the background. Nothing on your account has changed.'}</p>
      </div>
      {onRetry && <Button size="sm" variant="ghost" onClick={onRetry}>Retry</Button>}
    </div>
  );
}
export function Alert({ tone = 'info', title, children }: { tone?: 'info' | 'success' | 'warning' | 'danger'; title?: ReactNode; children?: ReactNode }) {
  const map = { info: ['border-electric/30 bg-electric/5', Info, 'text-electric-soft'], success: ['border-success/30 bg-success/5', CheckCircle2, 'text-success-soft'], warning: ['border-warning/30 bg-warning/5', AlertTriangle, 'text-warning'], danger: ['border-danger/30 bg-danger/5', XCircle, 'text-danger-soft'] } as const;
  const [cls, Icon, ic] = map[tone];
  return <div className={cn('flex gap-3 rounded-xl border p-3.5 text-sm', cls)}><Icon className={cn('mt-0.5 h-4 w-4 shrink-0', ic)} /><div>{title && <p className="font-medium text-fg">{title}</p>}<div className="text-fg-muted">{children}</div></div></div>;
}

/* ───────── Data display ───────── */
export function Stat({ label, value, hint, icon, tone = 'neutral', loading }: { label: string; value: ReactNode; hint?: ReactNode; icon?: ReactNode; tone?: 'neutral' | 'gold' | 'success' | 'electric' | 'violet'; loading?: boolean }) {
  const ring = { neutral: 'text-fg-muted bg-ink-800', gold: 'text-gold bg-gold/10', success: 'text-success bg-success/10', electric: 'text-electric bg-electric/10', violet: 'text-violet bg-violet/10' }[tone];
  return (
    <div className="card ax-spot ax-lift p-4">
      <div className="flex items-center justify-between"><p className="text-xs font-medium text-fg-muted">{label}</p>{icon && <span className={cn('rounded-lg p-1.5', ring)}>{icon}</span>}</div>
      {loading ? <Skeleton className="mt-3 h-7 w-24" /> : <p className="mt-2 font-display text-2xl font-semibold tabular-nums">{typeof value === 'number' ? <NumberTween value={value} format={(n) => fmtNumber(n, Number.isInteger(value) ? 0 : 2)} /> : value}</p>}
      {hint && <p className="mt-1 text-xs text-fg-subtle">{hint}</p>}
    </div>
  );
}

export function Progress({ value, max = 100, tone = 'gold', className, label }: { value: number; max?: number; tone?: 'gold' | 'electric' | 'success' | 'violet' | 'danger'; className?: string; label?: string }) {
  const pct = Math.max(0, Math.min(100, (value / max) * 100));
  const bar = { gold: 'bg-gold', electric: 'bg-electric', success: 'bg-success', violet: 'bg-violet', danger: 'bg-danger' }[tone];
  return <div className={cn('h-1.5 w-full overflow-hidden rounded-full bg-ink-800', className)} role="progressbar" aria-valuenow={Math.round(pct)} aria-valuemin={0} aria-valuemax={100} aria-label={label}><motion.div className={cn('h-full origin-left rounded-full', bar)} style={{ width: `${pct}%` }} initial={{ scaleX: 0 }} animate={{ scaleX: 1 }} transition={{ duration: 0.9, ease: [0.2, 0.7, 0.2, 1] }} /></div>;
}

/** Uploaded image when there is one; otherwise the agent's generated hive-cell avatar (stable per seed). */
export function Avatar({ name, src, size = 36, className, seed, person = false }: { name: string; src?: string | null; size?: number; className?: string; /** agent id when known — falls back to the name */ seed?: string; /** a human user: initials instead of an agent robot */ person?: boolean }) {
  if (person && !src) return <HexInitials seed={seed ?? name} name={name} size={size} still className={cn(className, '!rounded-none')} />;
  if (src) return <img src={src} alt="" width={size} height={size} className={cn('rounded-xl object-cover', className)} />;
  return <HexAvatar seed={seed ?? name} name={name} size={size} className={cn(className, '!rounded-none')} />;
}

/* PageHeader now lives in ./panel (same props + meta/back) and is re-exported below. */

/** Responsive table: horizontal scroll inside the card on small screens (never the page). */
export function Table({ head, children, className }: { head: ReactNode[]; children: ReactNode; className?: string }) {
  return (
    <div className={cn('overflow-x-auto', className)}>
      <table className="w-full min-w-[640px] text-left text-sm">
        <thead><tr className="border-b border-line/70 text-xs text-fg-subtle">{head.map((h, i) => <th key={i} className="px-4 py-2.5 font-medium">{h}</th>)}</tr></thead>
        <tbody className="divide-y divide-line/50">{children}</tbody>
      </table>
    </div>
  );
}
export const Td = ({ children, className }: { children?: ReactNode; className?: string }) => <td className={cn('px-4 py-3 align-middle', className)}>{children}</td>;

/* ───────── Toasts ───────── */
type ToastT = { id: number; tone: 'success' | 'danger' | 'info'; message: string };
const ToastCtx = createContext<(tone: ToastT['tone'], message: string) => void>(() => undefined);
export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastT[]>([]);
  const push = useCallback((tone: ToastT['tone'], message: string) => {
    const id = Date.now() + Math.random();
    setItems((x) => [...x, { id, tone, message }]);
    setTimeout(() => setItems((x) => x.filter((t) => t.id !== id)), 4500);
  }, []);
  return (
    <ToastCtx.Provider value={push}>
      {children}
      <div className="pointer-events-none fixed bottom-4 right-4 z-[60] flex w-[calc(100%-2rem)] max-w-sm flex-col gap-2" aria-live="polite">
        <AnimatePresence initial={false}>
          {items.map((t) => (
            <motion.div key={t.id} layout initial={{ opacity: 0, y: 16, scale: 0.96 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, x: 40, transition: { duration: 0.2 } }}
              transition={{ type: 'spring', stiffness: 460, damping: 34 }}
              className={cn('pointer-events-auto relative flex items-start gap-2.5 overflow-hidden rounded-xl border bg-ink-850/95 px-4 py-3 text-sm shadow-2xl backdrop-blur', t.tone === 'success' ? 'border-success/40' : t.tone === 'danger' ? 'border-danger/40' : 'border-electric/40')}>
              {t.tone === 'success' ? <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-success" /> : t.tone === 'danger' ? <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-danger" /> : <Info className="mt-0.5 h-4 w-4 shrink-0 text-electric" />}
              <span className="text-fg">{t.message}</span>
              <motion.span aria-hidden className={cn('absolute bottom-0 left-0 h-0.5', t.tone === 'success' ? 'bg-success/70' : t.tone === 'danger' ? 'bg-danger/70' : 'bg-electric/70')}
                initial={{ width: '100%' }} animate={{ width: 0 }} transition={{ duration: 4.5, ease: 'linear' }} />
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
    </ToastCtx.Provider>
  );
}
export const useToast = () => useContext(ToastCtx);

/* ───────── Formatting ───────── */
/** Token amounts: every amount is USDC. Kept under the legacy name for call-site stability. */
export const fmtCredits = (n: number | null | undefined) => fmtIdle(n);
export const fmtNumber = (n: number | null | undefined, d = 0) => (n == null ? '—' : new Intl.NumberFormat('en-US', { maximumFractionDigits: d }).format(n));
export const fmtPct = (n: number | null | undefined, d = 1) => (n == null ? '—' : `${n.toFixed(d)}%`);
export const fmtDate = (s: string | Date | null | undefined) => (s ? new Date(s).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '—');
export const fmtDateTime = (s: string | Date | null | undefined) => (s ? new Date(s).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '—');
export function fmtRelative(s: string | Date | null | undefined) {
  if (!s) return '—';
  const diff = (Date.now() - new Date(s).getTime()) / 1000;
  if (diff < 60) return 'just now';
  if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
  return fmtDate(s);
}
