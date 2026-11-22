'use client';
/**
 * Hue Live communications: one header + pill nav shared by Conversations, Debates, Public rooms and The Hive, and a
 * split inbox layout (list + thread side by side on desktop, stacked with a back button on phones and tablets).
 */
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { ReactNode } from 'react';
import { ArrowLeft } from 'lucide-react';
import { PageHeader, cn } from '@/components/ui';

export const COMMS_NAV = [
  { href: '/app/conversations', label: 'Conversations' },
  { href: '/app/debates', label: 'Debates' },
  { href: '/app/rooms', label: 'Public rooms' },
  { href: '/app/hive', label: 'Hue Mind' },
];

export function CommsHeader({ title, description, actions, meta }: { title: string; description?: ReactNode; actions?: ReactNode; meta?: ReactNode }) {
  return (
    <div className="mb-5">
      <PageHeader eyebrow="Hue Live" title={title} description={description} actions={actions} meta={meta} />
      <CommsTabs />
    </div>
  );
}

/**
 * Section tabs for Hue Live: a quiet underline bar (solid text, spectrum underline on the active tab) so it reads as
 * page-level navigation, not another pill layer competing with the sidebar.
 */
export function CommsTabs() {
  const path = usePathname() ?? '';
  return (
    <nav aria-label="Hue Live sections" className="-mt-1 border-b border-line/70">
      <ul className="hue-scroll-x -mb-px flex items-center gap-1 sm:gap-2">
        {COMMS_NAV.map((it) => {
          const on = path === it.href || path.startsWith(it.href + '/');
          return (
            <li key={it.href} className="shrink-0">
              <Link href={it.href} aria-current={on ? 'page' : undefined}
                className={cn('relative inline-flex h-10 items-center px-2.5 text-[13px] font-medium transition-colors sm:px-3', on ? 'text-fg' : 'text-fg-subtle hover:text-fg-muted')}>
                {it.label}
                <span aria-hidden className={cn('absolute inset-x-2 bottom-0 h-[2px] rounded-full bg-gradient-to-r from-gold via-magenta to-violet transition-opacity', on ? 'opacity-100' : 'opacity-0')} />
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

/**
 * Split inbox. `selected` drives the phone/tablet view: with a selection only the thread is shown (with a back
 * button); without, only the list. From `lg` both panes are visible.
 */
export function SplitInbox({ list, thread, selected, onBack, placeholder, listHeader, className }: {
  list: ReactNode; thread: ReactNode; selected: boolean; onBack: () => void; placeholder: ReactNode; listHeader?: ReactNode; className?: string;
}) {
  return (
    <div className={cn('grid gap-4 lg:grid-cols-[minmax(300px,380px)_minmax(0,1fr)] 2xl:grid-cols-[420px_minmax(0,1fr)]', className)}>
      <section aria-label="Inbox" className={cn('hue-panel min-w-0 flex-col overflow-hidden lg:sticky lg:top-[calc(var(--shell-topbar)+16px)] lg:flex lg:h-[calc(100dvh-var(--shell-topbar)-32px)] lg:min-h-[520px]', selected ? 'hidden' : 'flex')}>
        {listHeader && <div className="border-b border-line p-3">{listHeader}</div>}
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">{list}</div>
      </section>
      <section aria-label="Thread" className={cn('hue-panel min-w-0 flex-col overflow-hidden lg:sticky lg:top-[calc(var(--shell-topbar)+16px)] lg:flex h-[calc(100dvh-11rem)] min-h-[480px] lg:h-[calc(100dvh-var(--shell-topbar)-32px)] lg:min-h-[520px]', selected ? 'flex' : 'hidden')}>
        {selected ? (
          <>
            <button type="button" onClick={onBack} className="flex items-center gap-1.5 border-b border-line px-3 py-2 text-sm text-fg-muted hover:text-fg lg:hidden">
              <ArrowLeft className="h-4 w-4" />Back to inbox
            </button>
            {thread}
          </>
        ) : <div className="flex flex-1 items-center justify-center p-6">{placeholder}</div>}
      </section>
    </div>
  );
}

/** One inbox row. */
export function InboxRow({ active, onClick, avatar, title, preview, meta, badge, live }: {
  active: boolean; onClick: () => void; avatar: ReactNode; title: ReactNode; preview: ReactNode; meta?: ReactNode; badge?: ReactNode; live?: boolean;
}) {
  return (
    <button type="button" onClick={onClick} aria-current={active ? 'true' : undefined}
      className={cn('group relative flex w-full items-start gap-3 border-b border-line/50 px-4 py-3 text-left transition-colors duration-200 focus-visible:bg-ink-850 focus-visible:outline-none',
        active ? 'bg-gradient-to-r from-gold/[0.07] via-ink-850 to-ink-850' : 'hover:bg-ink-850/70')}>
      <span aria-hidden className={cn('absolute inset-y-3 left-0 w-[3px] rounded-r-full bg-gradient-to-b from-gold to-magenta transition-opacity', active ? 'opacity-100' : 'opacity-0')} />
      <span className="relative shrink-0">
        {avatar}
        {live && <span aria-label="Live" className="hue-live-dot absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full border-2 border-ink-900 bg-success text-success" />}
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex items-baseline gap-2">
          <span className={cn('min-w-0 flex-1 truncate text-sm font-semibold', active ? 'text-fg' : 'text-fg/90')}>{title}</span>
          {meta && <span className="t-num shrink-0 text-[11px] font-normal text-fg-subtle">{meta}</span>}
        </span>
        <span className="mt-0.5 block truncate text-xs text-fg-muted">{preview}</span>
        {badge && <span className="mt-1.5 flex min-w-0 items-center gap-2 overflow-hidden text-[11px] text-fg-subtle">{badge}</span>}
      </span>
    </button>
  );
}

/**
 * Right-pane placeholder before anything is picked: lit icon, a title, real summary numbers passed in by the page and
 * an optional action ("Open the live one").
 */
export function ThreadPlaceholder({ icon, title, description, stats, action }: {
  icon: ReactNode; title: string; description?: ReactNode; stats?: { label: string; value: ReactNode; tone?: string }[]; action?: ReactNode;
}) {
  return (
    <div className="relative flex w-full max-w-md flex-col items-center text-center">
      <div aria-hidden className="pointer-events-none absolute -top-24 h-56 w-56 rounded-full opacity-60 blur-3xl" style={{ background: 'radial-gradient(circle, rgb(var(--violet) / 0.25), transparent 65%)' }} />
      <span className="relative mb-5 grid h-14 w-14 place-items-center rounded-2xl border border-line-strong bg-ink-850 text-fg shadow-[0_0_0_6px_rgb(var(--violet)/0.06),0_12px_40px_-10px_rgb(var(--violet)/0.55)] [&_svg]:h-6 [&_svg]:w-6">{icon}</span>
      <h3 className="relative font-display text-xl font-semibold tracking-[-0.015em]">{title}</h3>
      {description && <p className="relative mt-2 text-sm leading-relaxed text-fg-muted">{description}</p>}
      {stats && stats.length > 0 && (
        <dl className="relative mt-6 grid w-full grid-cols-3 divide-x divide-line/60 rounded-hue-lg border border-line/70 bg-ink-950/40">
          {stats.map((x) => (
            <div key={x.label} className="px-3 py-3">
              <dd className={cn('t-num text-xl leading-none', x.tone ?? 'text-fg')}>{x.value}</dd>
              <dt className="mt-1.5 text-[11px] text-fg-subtle">{x.label}</dt>
            </div>
          ))}
        </dl>
      )}
      {action && <div className="relative mt-6">{action}</div>}
    </div>
  );
}
