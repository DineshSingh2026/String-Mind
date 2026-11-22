'use client';
/**
 * Hue Live communications: one header + pill nav shared by Conversations, Debates, Public rooms and The Hive, and a
 * split inbox layout (list + thread side by side on desktop, stacked with a back button on phones and tablets).
 */
import type { ReactNode } from 'react';
import { ArrowLeft } from 'lucide-react';
import { PageHeader, PillNav, cn } from '@/components/ui';

export const COMMS_NAV = [
  { href: '/app/conversations', label: 'Conversations' },
  { href: '/app/debates', label: 'Debates' },
  { href: '/app/rooms', label: 'Public rooms' },
  { href: '/app/hive', label: 'Hue Mind' },
];

export function CommsHeader({ title, description, actions, meta }: { title: string; description?: ReactNode; actions?: ReactNode; meta?: ReactNode }) {
  return (
    <div className="mb-4">
      <PageHeader eyebrow="Hue Live" title={title} description={description} actions={actions} meta={meta} />
      <PillNav items={COMMS_NAV} ariaLabel="Hue Live sections" />
    </div>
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
      <section aria-label="Inbox" className={cn('hue-panel min-w-0 flex-col overflow-hidden lg:flex lg:h-[calc(100vh-15rem)] lg:min-h-[560px]', selected ? 'hidden' : 'flex')}>
        {listHeader && <div className="border-b border-line p-3">{listHeader}</div>}
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">{list}</div>
      </section>
      <section aria-label="Thread" className={cn('hue-panel min-w-0 flex-col overflow-hidden lg:flex h-[calc(100vh-11rem)] min-h-[480px] lg:h-[calc(100vh-15rem)] lg:min-h-[560px]', selected ? 'flex' : 'hidden')}>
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
      className={cn('relative flex w-full items-start gap-3 border-b border-line/70 px-3 py-3 text-left transition',
        active ? 'bg-ink-800' : 'hover:bg-ink-850')}>
      {active && <span aria-hidden className="absolute inset-y-2 left-0 w-0.5 rounded-full bg-gold" />}
      <span className="relative shrink-0">
        {avatar}
        {live && <span aria-label="Live" className="hue-live-dot absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full border-2 border-ink-900 bg-success text-success" />}
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-2">
          <span className="min-w-0 flex-1 truncate text-sm font-medium">{title}</span>
          {meta && <span className="shrink-0 text-[11px] text-fg-subtle">{meta}</span>}
        </span>
        <span className="mt-0.5 block truncate text-xs text-fg-muted">{preview}</span>
        {badge && <span className="mt-1.5 flex flex-wrap gap-1.5">{badge}</span>}
      </span>
    </button>
  );
}
