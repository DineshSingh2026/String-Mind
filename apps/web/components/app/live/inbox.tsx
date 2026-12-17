'use client';
/**
 * Neuralease Live family (Conversations, Debates, Rooms, Neuralease): one Stage-lite header with a LiveChip, the four-section
 * PillNav and a LiveTicker of real session events, plus the master-detail inbox layout (list + thread side by side on
 * desktop, list → full-screen thread with a back button on phones and tablets).
 */
import type { ReactNode } from 'react';
import { ArrowLeft } from 'lucide-react';
import { PillNav, cn } from '@/components/ui';
import { useApi } from '@/lib/api';
import { asList, type TrainingSession } from '@/components/training/model';
import { ActivityTicker, Eyebrow, LiveChip, Stage, type StageStat, fmtAgo, kit } from '@/components/app/train/kit';
import { sessionTicker, updatedAt } from '@/components/app/train/sessions';

export const COMMS_NAV = [
  { href: '/app/hive', label: 'Neuralease' },
  { href: '/app/conversations', label: 'Conversations' },
  { href: '/app/debates', label: 'Debates' },
  { href: '/app/rooms', label: 'Rooms' },
];

/**
 * Stage-lite "Neuralease Live" header shared by the four sections. The live chip and ticker read GET /training/sessions
 * (the same SWR key the pages use, so no extra request); `live` overrides the chip when a page knows better.
 */
export function CommsHeader({ title, description, actions, meta, stats, aside, live, children, ticker = true }: {
  title: ReactNode; description?: ReactNode; actions?: ReactNode; meta?: ReactNode; stats?: StageStat[]; aside?: ReactNode;
  live?: { label: ReactNode; idle?: boolean } | null; children?: ReactNode; ticker?: boolean;
}) {
  const q = useApi<unknown>('/training/sessions?pageSize=100', { refreshInterval: 60000 });
  const all = asList<TrainingSession>(q.data);
  const running = all.filter((s) => s.status === 'active');
  const last = all.map(updatedAt).filter(Boolean).sort().at(-1) ?? null;
  const items = sessionTicker(all);
  const chip = live !== undefined ? live
    : !q.data ? null : running.length ? { label: `Live · ${running.length} session${running.length === 1 ? '' : 's'}` } : { label: last ? `Quiet · last ${fmtAgo(last)}` : 'Quiet', idle: true };
  return (
    <div className="space-y-4">
      <Stage compact
        eyebrow={<><Eyebrow className="!text-gold">Neuralease Live</Eyebrow>{chip && <LiveChip idle={chip.idle}>{chip.label}</LiveChip>}{meta}</>}
        title={title} lede={description} aside={aside} stats={stats}
        actions={actions}>
        <PillNav items={COMMS_NAV} ariaLabel="Neuralease Live sections" className="mt-5 max-w-full" />
        {children}
      </Stage>
      {ticker && <ActivityTicker items={items} idleText={last ? `No session running · last activity ${fmtAgo(last)}` : 'Sessions, debates and judged results stream here'} />}
    </div>
  );
}

/** Kept for call sites that only want the section nav. */
export function CommsTabs() {
  return <PillNav items={COMMS_NAV} ariaLabel="Neuralease Live sections" />;
}

/**
 * Split inbox (4/8). `selected` drives the phone/tablet view: with a selection only the thread is shown (with a back
 * button); without, only the list. From `lg` both panes are visible.
 */
export function SplitInbox({ list, thread, selected, onBack, placeholder, listHeader, className }: {
  list: ReactNode; thread: ReactNode; selected: boolean; onBack: () => void; placeholder: ReactNode; listHeader?: ReactNode; className?: string;
}) {
  const pane = 'min-w-0 flex-col overflow-hidden lg:!sticky lg:top-[76px] lg:flex lg:h-[calc(100dvh-92px)] lg:min-h-[560px]';
  return (
    <div className={cn('grid gap-4 lg:grid-cols-12 lg:gap-6', className)}>
      <section aria-label="Inbox" className={cn(kit.s1, pane, 'lg:col-span-4', selected ? 'hidden' : 'flex')}>
        {listHeader && <div className="border-b border-white/[0.06] p-3">{listHeader}</div>}
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">{list}</div>
      </section>
      <section aria-label="Thread" className={cn(kit.s1, pane, 'h-[calc(100dvh-9rem)] min-h-[480px] lg:col-span-8', selected ? 'flex' : 'hidden')}>
        {selected ? (
          <>
            <button type="button" onClick={onBack} className="flex h-11 items-center gap-1.5 border-b border-white/[0.06] px-3 text-sm text-fg-muted hover:text-fg lg:hidden">
              <ArrowLeft className="h-4 w-4" />Back to list
            </button>
            {thread}
          </>
        ) : <div className="relative flex flex-1 items-center justify-center overflow-hidden p-6">{placeholder}</div>}
      </section>
    </div>
  );
}

/** One inbox row (56–72px): avatar pair, title, preview, badge line; the selected row gets a gold accent bar. */
export function InboxRow({ active, onClick, avatar, title, preview, meta, badge, live }: {
  active: boolean; onClick: () => void; avatar: ReactNode; title: ReactNode; preview: ReactNode; meta?: ReactNode; badge?: ReactNode; live?: boolean;
}) {
  return (
    <button type="button" onClick={onClick} aria-current={active ? 'true' : undefined}
      className={cn('group relative flex w-full items-start gap-3 border-b border-white/[0.05] px-4 py-3 text-left transition-colors duration-200 focus-visible:bg-white/[0.04] focus-visible:outline-none',
        active ? 'bg-gradient-to-r from-gold/[0.09] via-gold/[0.03] to-transparent' : 'hover:bg-white/[0.025]')}>
      <span aria-hidden className={cn('absolute inset-y-2.5 left-0 w-[3px] rounded-r-full bg-gold-sheen transition-opacity', active ? 'opacity-100' : 'opacity-0 group-hover:opacity-40')} />
      <span className="relative shrink-0">
        {avatar}
        {live && <span aria-label="Live" className={cn(kit.dot, kit.live, 'absolute -right-0.5 -top-0.5 !h-2.5 !w-2.5 border-2 border-ink-900 text-mint')} />}
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex items-baseline gap-2">
          <span className={cn('min-w-0 flex-1 truncate text-sm font-semibold', active ? 'text-fg' : 'text-fg/90')}>{title}</span>
          {meta && <span className="shrink-0 font-mono text-[11px] font-normal tabular-nums text-fg-subtle">{meta}</span>}
        </span>
        <span className="mt-0.5 block truncate text-xs text-fg-muted">{preview}</span>
        {badge && <span className="mt-1.5 flex min-w-0 items-center gap-2 overflow-hidden text-xs text-fg-subtle">{badge}</span>}
      </span>
    </button>
  );
}

/**
 * Right-pane placeholder before anything is picked: lit icon over a faint honeycomb, a title, real summary numbers
 * passed in by the page and an optional action ("Open the live one").
 */
export function ThreadPlaceholder({ icon, title, description, stats, action }: {
  icon: ReactNode; title: string; description?: ReactNode; stats?: { label: string; value: ReactNode; tone?: string }[]; action?: ReactNode;
}) {
  return (
    <div className="relative flex w-full max-w-md flex-col items-center text-center">
      <div aria-hidden className="pointer-events-none absolute -top-24 h-56 w-56 rounded-full opacity-60 blur-3xl" style={{ background: 'radial-gradient(circle, rgb(var(--violet) / 0.25), transparent 65%)' }} />
      <span className="relative mb-5 grid h-14 w-14 place-items-center rounded-2xl border border-white/10 bg-ink-850 text-fg shadow-[0_0_0_6px_rgb(var(--violet)/0.06),0_12px_40px_-10px_rgb(var(--violet)/0.55)] [&_svg]:h-6 [&_svg]:w-6">{icon}</span>
      <h3 className="relative font-display text-xl font-semibold tracking-[-0.015em]">{title}</h3>
      {description && <p className="relative mt-2 text-sm leading-relaxed text-fg-muted">{description}</p>}
      {stats && stats.length > 0 && (
        <dl className="relative mt-6 grid w-full grid-cols-3 divide-x divide-white/[0.07] rounded-2xl border border-white/[0.07] bg-ink-950/40">
          {stats.map((x) => (
            <div key={x.label} className="px-3 py-3">
              <dd className={cn('font-display text-xl font-semibold leading-none tabular-nums', x.tone ?? 'text-fg')}>{x.value}</dd>
              <dt className="mt-1.5 text-xs text-fg-subtle">{x.label}</dt>
            </div>
          ))}
        </dl>
      )}
      {action && <div className="relative mt-6">{action}</div>}
    </div>
  );
}
