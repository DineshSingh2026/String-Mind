'use client';
/**
 * Dashboard v3 drop-ins for the train kit's `Surface` and `PanelHead` (components/app/train/kit), used by the
 * University pages (training/teach, faculty/teach). Same props, flat look: one hairline panel (`.v2-card`, 14px
 * radius), a sans `.v2-title` header without the decorative icon tile, no tone glow. Pure presentation.
 */
import type { ReactNode } from 'react';
import type { HueTone } from '@/components/ui';
import { cn } from '@/components/ui';

export function Surface({ children, className, as = 'div', id }: {
  children: ReactNode; className?: string; tone?: HueTone; raised?: boolean; interactive?: boolean; as?: 'div' | 'section' | 'article' | 'aside'; live?: boolean; id?: string;
}) {
  const As = as;
  return <As id={id} className={cn('v2-card min-w-0 rounded-xl', className)}>{children}</As>;
}

export function PanelHead({ title, sub, action }: { title: ReactNode; sub?: ReactNode; action?: ReactNode; icon?: ReactNode; tone?: HueTone }) {
  return (
    <div className="flex min-h-[56px] flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b border-line px-5 py-3 sm:px-6">
      <div className="min-w-0">
        <h3 className="v2-title truncate">{title}</h3>
        {sub && <p className="mt-0.5 text-[13px] leading-snug text-fg-muted">{sub}</p>}
      </div>
      {action && <div className="flex shrink-0 items-center gap-2">{action}</div>}
    </div>
  );
}
