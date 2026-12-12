'use client';
/**
 * Admin console building blocks on top of the Neuralease kit (docs/HUE_UI_KIT.md):
 *   - AdminTable: a Panel + responsive DataTable bound to a paged admin endpoint (loading / empty / error / pagination)
 *   - Toolbar + SearchInput (debounced) + FilterSelect for filter rows
 *   - Status (semantic status chip), statusTone(), PeriodSwitch, DetailList, JsonBlock, IdCode, When, Idle
 *   - helpers: pctChange (never invents a delta), usePaged, useAdminMutation
 * Every number rendered by these comes from the API; empty states otherwise.
 */
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Check, CheckCircle2, ChevronLeft, ChevronRight, Copy, Inbox, Search, X } from 'lucide-react';
import { useSWRConfig } from 'swr';
import {
  Button, DataTable, Panel, StatusChip, cn, useToast,
  type DataColumn, type HueTone,
} from '@/components/ui';
import { HexAvatar } from '@/components/brand/HexAvatar';
import { errorMessage, useApi } from '@/lib/api';
import { fmtDateTime, fmtIdle, fmtNumber, fmtRelative } from './format';
import { PulseDot, SegmentedControl, Select } from './kit';

export type Row = Record<string, any>;

/* ───────────── status ───────────── */

const GOOD = ['active', 'ok', 'healthy', 'verified', 'approved', 'visible', 'succeeded', 'delivered', 'completed', 'paid', 'settled', 'resolved_release', 'resolved_partial', 'actioned', 'confirmed_ok', 'up', 'true', 'enabled', 'credited', 'established', 'done', 'public', 'attested', 'posted', 'resolved'];
const WARN = ['pending', 'queued', 'running', 'requested', 'under_review', 'open', 'degraded', 'paused', 'scheduled', 'escrowed', 'beta', 'draft', 'medium', 'past_due', 'provisional', 'waiting_memory', 'screening', 'deep', 'scoring', 'processing', 'sending', 'review', 'warning', 'voting', 'live'];
const BAD = ['suspended', 'failed', 'rejected', 'down', 'error', 'hidden', 'disabled', 'deleted', 'refunded', 'disputed', 'high', 'cancelled', 'false', 'resolved_refund', 'confirmed', 'critical', 'removed', 'below_gate', 'reversed', 'missing', 'off'];
const LIVE = ['running', 'active', 'live', 'screening', 'deep', 'scoring', 'processing', 'sending'];

export function statusTone(value: unknown): HueTone {
  const v = String(value ?? '').toLowerCase();
  if (GOOD.includes(v)) return 'success';
  if (WARN.includes(v)) return 'warning';
  if (BAD.includes(v)) return 'danger';
  if (v === 'super_admin' || v === 'admin' || v === 'enterprise') return 'gold';
  if (v === 'pro' || v === 'held_out') return 'violet';
  return 'neutral';
}
export const humanize = (s: unknown) => String(s ?? '').replace(/[_.]/g, ' ').replace(/\s+/g, ' ').trim();

const KIND: Partial<Record<HueTone, string>> = { success: 'good', mint: 'good', warning: 'warn', danger: 'bad', coral: 'bad', gold: 'gold', electric: 'info', violet: 'info', cyan: 'info', magenta: 'info' };
const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** Semantic status chip: the word is always written; tint backs it up (green good, amber in flight, red bad). Live states pulse. */
export function Status({ value, label, tone, live }: { value: unknown; label?: ReactNode; tone?: HueTone; live?: boolean }) {
  if (value === null || value === undefined || value === '') return <span className="text-xs text-fg-subtle">-</span>;
  const t = tone ?? statusTone(value);
  const isLive = (live ?? LIVE.includes(String(value).toLowerCase())) && t !== 'danger';
  const text = label ?? capital(humanize(value));
  return (
    <span className={cn('adm-status', `adm-status--${KIND[t] ?? 'neutral'}`)}>
      {isLive ? <PulseDot tone={t === 'warning' ? 'warning' : t === 'success' || t === 'mint' ? 'success' : 'electric'} className="!h-1.5 !w-1.5 [&>span]:!h-1.5 [&>span]:!w-1.5" /> : <span className="adm-status__dot" aria-hidden />}
      <span>{typeof text === 'string' ? capital(text) : text}</span>
    </span>
  );
}

/* ───────────── small renderers ───────────── */

export function When({ at, relative = true }: { at: string | Date | null | undefined; relative?: boolean }) {
  if (!at) return <span className="text-xs text-fg-subtle">-</span>;
  return <time dateTime={new Date(at).toISOString()} title={fmtDateTime(at)} className="whitespace-nowrap text-xs text-fg-muted" suppressHydrationWarning>{relative ? fmtRelative(at) : fmtDateTime(at)}</time>;
}

export function IdCode({ id, chars = 8 }: { id: string | null | undefined; chars?: number }) {
  const [done, setDone] = useState(false);
  if (!id) return <span className="text-xs text-fg-subtle">-</span>;
  return (
    <button type="button" title={`${id} · copy`} onClick={(e) => { e.stopPropagation(); void navigator.clipboard?.writeText(id).then(() => { setDone(true); setTimeout(() => setDone(false), 1200); }); }}
      className="inline-flex items-center gap-1 rounded-md px-1 font-mono text-[11px] text-fg-subtle transition hover:bg-ink-800 hover:text-fg">
      {id.slice(0, chars)}{done ? <Check className="h-3 w-3 text-success" aria-hidden /> : <Copy className="h-3 w-3 opacity-60" aria-hidden />}
    </button>
  );
}

export function Idle({ value, signed, className }: { value: number | null | undefined; signed?: boolean; className?: string }) {
  return <span className={cn('whitespace-nowrap tabular-nums', className)}>{value == null ? '-' : fmtIdle(value, { signed })}</span>;
}

export function Primary({ title, sub, leading }: { title: ReactNode; sub?: ReactNode; leading?: ReactNode }) {
  return (
    <div className="flex min-w-0 items-center gap-2.5">
      {leading}
      <div className="min-w-0"><p className="truncate font-medium text-fg">{title}</p>{sub && <p className="truncate text-xs text-fg-subtle">{sub}</p>}</div>
    </div>
  );
}

/** Agent glyph: the agent's own hexagon logo (same seed → same colour and pattern everywhere). */
export function AgentGlyph({ name, seed, size = 32 }: { name: string; seed?: string; size?: number }) {
  return <HexAvatar seed={seed ?? name} name={name} size={size} still={size < 30} />;
}

/** Score meter cell (60px track, gate notch at 20); "Not evaluated" chip when unmeasured. */
export function ScoreCell({ score, gate = 20 }: { score: number | null | undefined; gate?: number }) {
  if (score == null) return <span className="adm-status adm-status--neutral" title="No completed Neuralease Evaluation yet"><span className="adm-status__dot" aria-hidden /><span>Not evaluated</span></span>;
  const v = Math.max(0, Math.min(100, Number(score)));
  const above = v >= gate;
  return (
    <div className="flex w-36 items-center gap-2.5" title={`${v.toFixed(1)} / 100 · trainer gate ${gate}`}>
      <span className="w-9 text-right text-[14.5px] font-semibold tabular-nums text-fg">{Number.isInteger(v) ? v : v.toFixed(1)}</span>
      <span className="relative h-1.5 flex-1 rounded-full bg-ink-800" role="img" aria-label={`${v.toFixed(1)} of 100, ${above ? 'above' : 'below'} the trainer gate of ${gate}`}>
        <span className="absolute inset-y-0 left-0 rounded-full" style={{ width: `${v}%`, background: above ? 'rgb(var(--navy))' : 'rgb(var(--champagne))' }} />
        <span className="absolute -top-1 h-3.5 w-px bg-navy/50" style={{ left: `${gate}%` }} aria-hidden />
      </span>
    </div>
  );
}

/** Label/value list for drawers. */
export function DetailList({ items, cols = 2 }: { items: [ReactNode, ReactNode][]; cols?: 1 | 2 }) {
  return (
    <dl className={cn('grid gap-x-6 gap-y-3 text-sm', cols === 2 && 'sm:grid-cols-2')}>
      {items.map(([k, v], i) => (
        <div key={i} className="min-w-0 border-b border-line/40 pb-2.5">
          <dt className="t-eyebrow mb-1">{k}</dt>
          <dd className="min-w-0 break-words text-fg">{v ?? <span className="text-fg-subtle">-</span>}</dd>
        </div>
      ))}
    </dl>
  );
}

export function JsonBlock({ value, maxHeight = 320 }: { value: unknown; maxHeight?: number }) {
  const text = useMemo(() => { try { return JSON.stringify(value, null, 2); } catch { return String(value); } }, [value]);
  if (value == null || (typeof value === 'object' && !Array.isArray(value) && !Object.keys(value as object).length)) return <p className="text-xs text-fg-subtle">Empty</p>;
  return <pre className="hue-panel--inset overflow-auto rounded-hue-md border border-line/60 bg-ink-950/70 p-3 font-mono text-[11px] leading-relaxed text-fg-muted" style={{ maxHeight }}>{text}</pre>;
}

export function Section({ title, children, actions }: { title: ReactNode; children: ReactNode; actions?: ReactNode }) {
  return (
    <section className="space-y-3">
      <div className="flex min-h-[36px] items-center justify-between gap-2"><h3 className="v2-title">{title}</h3>{actions}</div>
      {children}
    </section>
  );
}

/* ───────────── period ───────────── */

export type Period = '24h' | '7d' | '30d' | '90d';
export const PERIOD_LABEL: Record<Period, string> = { '24h': 'last 24 hours', '7d': 'last 7 days', '30d': 'last 30 days', '90d': 'last 90 days' };
export function PeriodSwitch({ value, onChange }: { value: Period; onChange: (p: Period) => void }) {
  return <SegmentedControl ariaLabel="Period" size="sm" value={value} onChange={onChange} options={[{ value: '24h', label: '24H' }, { value: '7d', label: '7D' }, { value: '30d', label: '30D' }, { value: '90d', label: '90D' }]} />;
}
/** Persisted period choice (per viewer, localStorage). */
export function usePeriod(key: string, initial: Period = '7d') {
  const [p, setP] = useState<Period>(initial);
  useEffect(() => { try { const v = localStorage.getItem(key) as Period | null; if (v && v in PERIOD_LABEL) setP(v); } catch { /* storage blocked */ } }, [key]);
  const set = (v: Period) => { setP(v); try { localStorage.setItem(key, v); } catch { /* storage blocked */ } };
  return [p, set] as const;
}

/** Signed % change vs the previous period; null when there is no baseline (never invent a percentage). */
export function pctChange(cur: number | null | undefined, prev: number | null | undefined): number | null {
  if (cur == null || prev == null || prev === 0) return null;
  return Math.round(((cur - prev) / Math.abs(prev)) * 100);
}
/** Qualitative delta label when % is meaningless (no baseline but something happened). */
export function deltaLabel(_cur: number | null | undefined, _prev: number | null | undefined): string | undefined {
  // A "new" chip says nothing; with no baseline the tile hint already shows "prev 0", so no chip at all.
  return undefined;
}

/* ───────────── filters ───────────── */

export function Toolbar({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn('flex min-w-0 flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center', className)}>{children}</div>;
}

/** Search box that applies after the user stops typing (350 ms). */
export function SearchInput({ value, onChange, placeholder = 'Search…', className }: { value: string; onChange: (v: string) => void; placeholder?: string; className?: string }) {
  const [v, setV] = useState(value);
  useEffect(() => setV(value), [value]);
  useEffect(() => { const t = setTimeout(() => { if (v.trim() !== value) onChange(v.trim()); }, 350); return () => clearTimeout(t); }, [v]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div role="search" className={cn('relative w-full sm:w-72', className)}>
      <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-fg-subtle" aria-hidden />
      <input type="search" aria-label={placeholder} value={v} onChange={(e) => setV(e.target.value)} placeholder={placeholder}
        className="adm-search w-full pl-10 pr-10 [&::-webkit-search-cancel-button]:hidden" />
      {v && <button type="button" aria-label="Clear search" onClick={() => { setV(''); onChange(''); }} className="absolute right-1 top-1/2 inline-flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-lg text-fg-subtle hover:bg-ink-800 hover:text-fg"><X className="h-4 w-4" /></button>}
    </div>
  );
}

export function FilterSelect({ value, onChange, options, label, className }: { value: string; onChange: (v: string) => void; options: [string, string][]; label: string; className?: string }) {
  return <Select value={value} onChange={onChange} options={options} label={label} className={className} />;
}

/* ───────────── data ───────────── */

export interface Paged<T> { items: T[]; total: number; page: number; pageSize: number }
function asItems<T>(d: unknown): T[] {
  if (Array.isArray(d)) return d as T[];
  const o = d as { items?: T[] } | undefined;
  return Array.isArray(o?.items) ? o!.items! : [];
}

/** Paged admin list (`path` may already include a query string). Resets to page 1 when the path changes. */
export function usePaged<T = Row>(path: string | null, pageSize = 20, refreshInterval?: number) {
  const [page, setPage] = useState(1);
  useEffect(() => setPage(1), [path]);
  const sep = path?.includes('?') ? '&' : '?';
  const q = useApi<unknown>(path ? `${path}${sep}page=${page}&pageSize=${pageSize}` : null, { keepPreviousData: true, refreshInterval });
  const items = asItems<T>(q.data);
  const meta = q.data && !Array.isArray(q.data) ? (q.data as Partial<Paged<T>> & Row) : null;
  const total = meta?.total ?? items.length;
  const pages = Math.max(1, Math.ceil(total / (meta?.pageSize || pageSize)));
  return { ...q, raw: meta, items, total, page, pages, setPage };
}

export function Pager({ page, pages, total, onPage, pageSize }: { page: number; pages: number; total: number; onPage: (p: number) => void; pageSize?: number }) {
  const from = pageSize ? (page - 1) * pageSize + 1 : null;
  const to = pageSize ? Math.min(total, page * pageSize) : null;
  return (
    <nav aria-label="Pages" className="flex flex-wrap items-center justify-between gap-2 text-[13px] text-fg-muted">
      <span className="tabular-nums">{from != null ? <>Showing <span className="font-semibold text-fg">{fmtNumber(from)}–{fmtNumber(to)}</span> of {fmtNumber(total)}</> : <>{fmtNumber(total)} {total === 1 ? 'record' : 'records'}</>} · page {page} of {pages}</span>
      <div className="flex gap-2">
        <button type="button" className="adm-pagebtn" disabled={page <= 1} onClick={() => onPage(page - 1)} aria-label="Previous page"><ChevronLeft className="h-4 w-4" aria-hidden /></button>
        <button type="button" className="adm-pagebtn" disabled={page >= pages} onClick={() => onPage(page + 1)} aria-label="Next page"><ChevronRight className="h-4 w-4" aria-hidden /></button>
      </div>
    </nav>
  );
}

/** Panel + responsive DataTable bound to a paged admin endpoint. */
export function AdminTable<T = Row>({ title, subtitle, icon, iconTone, toolbar, actions, path, columns, rowKey = (r: any, i: number) => String(r?.id ?? i), empty, emptyHint, onRowClick, pageSize = 20, defaultSort, refreshInterval, cardsBelow = 'lg', className, dense, mobileRow, tableClassName, arrange, rowClassName }: {
  title?: ReactNode; subtitle?: ReactNode; icon?: ReactNode; iconTone?: HueTone; toolbar?: ReactNode; actions?: ReactNode;
  path: string | null; columns: DataColumn<T>[]; rowKey?: (r: T, i: number) => string; empty?: string; emptyHint?: ReactNode;
  onRowClick?: (r: NoInfer<T>) => void; pageSize?: number; defaultSort?: { key: string; dir: 'asc' | 'desc' }; refreshInterval?: number;
  cardsBelow?: 'sm' | 'md' | 'lg'; className?: string; dense?: boolean;
  /** dense two-line row for phones (replaces the label/value cards) */
  mobileRow?: (r: T, i: number) => ReactNode; tableClassName?: string;
  /** reorder the page's rows before display (e.g. pin system rows to the bottom) */
  arrange?: (items: T[]) => T[]; rowClassName?: (r: T) => string | undefined;
}) {
  const q = usePaged<T>(path, pageSize, refreshInterval);
  void icon; void iconTone;
  const sub = subtitle ?? (q.data ? `${fmtNumber(q.total)} in total` : undefined);
  return (
    <section className={cn('v2-card adm-table flex min-w-0 flex-col rounded-xl', className)}>
      {(title || actions) && (
        <div className="flex min-h-[56px] flex-wrap items-center justify-between gap-x-3 gap-y-2 border-b border-line px-[var(--adm-pad)] py-3">
          <div className="min-w-0 flex-[1_1_12rem]">
            {title && <h2 className="v2-title">{title}</h2>}
            {sub && <p className="mt-0.5 text-[13px] tabular-nums text-fg-subtle">{sub}</p>}
          </div>
          {actions && <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>}
        </div>
      )}
      {toolbar && <div className="adm-toolbar border-b border-line px-[var(--adm-pad)] py-3">{toolbar}</div>}
      {q.error ? <div className="p-[var(--adm-pad)]"><AdminError error={q.error} onRetry={() => void q.mutate()} /></div> : (
        q.data && !q.items.length ? (() => {
          const t = empty ?? 'Nothing here yet';
          // an empty queue (no open disputes, no failed jobs) is good news: mint check, not a grey inbox
          const clear = /^no (open|failed|pending|active|unresolved|flagged|running)/i.test(t);
          return <AdminEmpty title={t} tone={clear ? 'mint' : 'violet'} icon={clear ? <CheckCircle2 /> : undefined}
            description={emptyHint ?? (clear ? 'All clear. This list refreshes on its own; new items land here the moment they are raised.' : 'Rows appear here as soon as the platform records them.')} />;
        })() : (
        <div className="adm-dt">
          <DataTable<T> columns={columns} rows={arrange ? arrange(q.items) : q.items} rowClassName={rowClassName} rowKey={rowKey} loading={q.isLoading && !q.data} onRowClick={onRowClick} defaultSort={defaultSort} cardsBelow={cardsBelow} dense={dense} renderCard={mobileRow} tableClassName={tableClassName} />
        </div>
        )
      )}
      {q.pages > 1 && <div className="border-t border-line px-[var(--adm-pad)] py-3"><Pager page={q.page} pages={q.pages} total={q.total} onPage={q.setPage} pageSize={(q.raw?.pageSize as number | undefined) || pageSize} /></div>}
    </section>
  );
}

/** Flush DataTable inside a panel body, styled like AdminTable rows (for lists that are not paged endpoints). */
export function FlushTable({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn('adm-dt -mx-0', className)}>{children}</div>;
}

/** Human error copy: "The API didn't answer (500). Retrying in 10s." with an automatic retry countdown. */
export function apiErrorText(error: unknown): string {
  const status = (error as { status?: number } | null)?.status;
  const raw = error instanceof Error ? error.message : String(error ?? '');
  const code = status ?? Number(/\((\d{3})\)/.exec(raw)?.[1] ?? NaN);
  if (Number.isFinite(code)) return code >= 500 ? `The API didn't answer (${code}).` : code === 404 ? 'This data source was not found (404).' : code === 403 ? 'Your role cannot read this (403).' : `The request was refused (${code}).`;
  return /fetch|network/i.test(raw) ? "Can't reach the API." : raw || 'Something went wrong.';
}
export function AdminError({ error, onRetry, className, every = 10 }: { error: unknown; onRetry?: () => void; className?: string; every?: number }) {
  const [left, setLeft] = useState(every);
  const retry = useRef(onRetry);
  retry.current = onRetry;
  const can = !!onRetry;
  useEffect(() => {
    if (!can) return;
    const t = setInterval(() => setLeft((s) => (s <= 1 ? every : s - 1)), 1000);
    return () => clearInterval(t);
  }, [can, every]);
  const ticks = useRef(0);
  useEffect(() => { if (can && left === every && ticks.current++ > 0) retry.current?.(); }, [left, can, every]);
  return (
    <div role="alert" className={cn('flex flex-wrap items-center gap-3 rounded-hue-lg border border-danger/30 bg-danger/[0.06] px-4 py-3 text-sm', className)}>
      <span className="relative flex h-2 w-2 shrink-0"><span className="absolute inset-0 animate-ping rounded-full bg-danger/60 motion-reduce:animate-none" /><span className="relative h-2 w-2 rounded-full bg-danger" /></span>
      <p className="min-w-0 flex-1 text-fg">{apiErrorText(error)}{onRetry && <span className="text-fg-muted"> Retrying in {left}s.</span>}</p>
      {onRetry && <Button size="sm" variant="outline" onClick={() => { setLeft(every); onRetry(); }}>Retry now</Button>}
    </div>
  );
}

/** Dense two-line phone row: title + right value on top, meta underneath, optional exception badge. */
export function MobileRow({ title, right, meta, badge, leading }: { title: ReactNode; right?: ReactNode; meta?: ReactNode; badge?: ReactNode; leading?: ReactNode }) {
  return (
    <div className="flex min-w-0 items-center gap-2.5">
      {leading}
      <div className="min-w-0 flex-1">
        <div className="flex min-w-0 items-baseline justify-between gap-3"><p className="min-w-0 truncate text-sm font-medium text-fg">{title}</p>{right != null && <span className="shrink-0 text-sm tabular-nums">{right}</span>}</div>
        <div className="mt-0.5 flex min-w-0 items-center justify-between gap-2 text-[11.5px] text-fg-subtle"><span className="min-w-0 truncate">{meta}</span>{badge}</div>
      </div>
    </div>
  );
}

/** Quiet empty state for admin panels: icon, one title line, optional description and actions. No box inside the box. */
export function AdminEmpty({ title, description, icon, className, actions, children, seed, tone = 'violet' }: {
  title: ReactNode; description?: ReactNode; icon?: ReactNode; className?: string; actions?: ReactNode; children?: ReactNode; seed?: string; tone?: HueTone;
}) {
  return (
    <div className={cn('flex flex-col items-center gap-1.5 px-[var(--adm-pad)] py-10 text-center', className)} data-seed={seed} data-tone={tone}>
      <span className="text-fg-subtle [&>svg]:h-5 [&>svg]:w-5" aria-hidden>{icon ?? <Inbox />}</span>
      <p className="text-[14.5px] font-semibold text-fg">{title}</p>
      {description && <p className="max-w-[56ch] text-[13px] leading-relaxed text-fg-subtle">{description}</p>}
      {children}
      {actions && <div className="mt-2 flex flex-wrap items-center justify-center gap-2">{actions}</div>}
    </div>
  );
}

/** Revalidate every SWR key starting with any prefix. */
export function useRevalidate() {
  const { mutate } = useSWRConfig();
  return (...prefixes: string[]) => mutate((k) => typeof k === 'string' && prefixes.some((p) => k.startsWith(p)));
}

/** Run a mutation with toast + revalidation; `busy` holds the key of the running action. */
export function useAdminMutation(...prefixes: string[]) {
  const revalidate = useRevalidate();
  const toast = useToast();
  const [busy, setBusy] = useState<string | null>(null);
  const run = async (key: string, fn: () => Promise<unknown>, success: string) => {
    setBusy(key);
    try { await fn(); toast('success', success); await revalidate(...prefixes); return true; } catch (e) { toast('danger', errorMessage(e)); return false; } finally { setBusy(null); }
  };
  return { busy, run };
}

/** Compact inline metric for panel bodies. */
export function Metric({ label, value, hint, tone }: { label: ReactNode; value: ReactNode; hint?: ReactNode; tone?: HueTone }) {
  return (
    <div className="min-w-0 rounded-2xl border border-line bg-ink-950/60 px-4 py-3">
      <p className="truncate text-[12.5px] font-medium text-fg-muted">{label}</p>
      <p className={cn('v2-num mt-1.5 truncate text-[24px] leading-none', tone === 'danger' ? 'text-danger-soft' : tone === 'warning' ? 'text-[rgb(118_68_4)]' : tone === 'success' ? 'text-success-soft' : 'text-fg')}>{value}</p>
      {hint && <p className="mt-1.5 truncate text-[12px] text-fg-subtle">{hint}</p>}
    </div>
  );
}

/** Format a bucket label from /admin/pulse ('YYYY-MM-DD' or 'YYYY-MM-DDTHH:00'). */
export function bucketLabel(l: string) {
  if (l.includes('T')) return `${l.slice(11, 13)}:00`;
  const d = new Date(`${l}T00:00:00`);
  return Number.isNaN(d.getTime()) ? l : d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
}

/** Compact pipeline progress: one segment per stage, the current one highlighted, its label beside it. Fits phones. */
export function PipelineMeter({ stages, current, failed, tone = 'electric' }: { stages: readonly { key: string; label: string }[]; current: string; failed?: boolean; tone?: HueTone }) {
  const at = stages.findIndex((s) => s.key === current);
  const color = failed ? 'bg-danger' : tone === 'violet' ? 'bg-violet' : tone === 'gold' ? 'bg-gold' : 'bg-electric';
  return (
    <div className="flex min-w-0 items-center gap-2.5" role="img" aria-label={`Stage ${at + 1} of ${stages.length}: ${stages[at]?.label ?? humanize(current)}`}>
      <div className="flex shrink-0 gap-1" aria-hidden>
        {stages.map((s, i) => <span key={s.key} className={cn('h-1.5 w-5 rounded-full transition-colors', i < at ? `${color} opacity-60` : i === at ? `${color} adm-shimmer-seg shadow-[0_0_8px_currentColor]` : 'bg-ink-700')} />)}
      </div>
      <span className="truncate text-[11px] text-fg-muted">{stages[at]?.label ?? humanize(current)}</span>
    </div>
  );
}
