'use client';
/** Drawer / sheet (Neuralease kit — docs/HUE_UI_KIT.md). For centred dialogs use Modal from '@/components/ui'. */
import { clsx as cn } from 'clsx';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { X } from 'lucide-react';

type Side = 'right' | 'left' | 'bottom';

/**
 * Off-canvas panel. `side="right"` for detail views (row inspector, listing preview), `left` for navigation,
 * `bottom` for phone action sheets. Escape and backdrop click close it; focus moves in and is restored.
 */
export function Drawer({ open, onClose, title, description, children, footer, side = 'right', width = 'md', className, hideHeader }: {
  open: boolean; onClose: () => void; title?: ReactNode; description?: ReactNode; children?: ReactNode; footer?: ReactNode;
  side?: Side; width?: 'sm' | 'md' | 'lg' | 'xl'; className?: string; hideHeader?: boolean;
}) {
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  if (!mounted) return null;
  return createPortal(<AnimatePresence>{open && <DrawerInner key="drawer" {...{ onClose, title, description, children, footer, side, width, className, hideHeader }} />}</AnimatePresence>, document.body);
}

function DrawerInner({ onClose, title, description, children, footer, side, width, className, hideHeader }: {
  onClose: () => void; title?: ReactNode; description?: ReactNode; children?: ReactNode; footer?: ReactNode; side: Side; width: 'sm' | 'md' | 'lg' | 'xl'; className?: string; hideHeader?: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const reduce = useReducedMotion();
  const closeRef = useRef(onClose); closeRef.current = onClose;
  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') closeRef.current(); };
    document.addEventListener('keydown', onKey);
    const overflow = document.body.style.overflow; document.body.style.overflow = 'hidden';
    ref.current?.querySelector<HTMLElement>('button,a,input,select,textarea,[tabindex]')?.focus();
    return () => { document.removeEventListener('keydown', onKey); document.body.style.overflow = overflow; prev?.focus?.(); };
  }, []);
  const w = { sm: 'sm:max-w-sm', md: 'sm:max-w-md', lg: 'sm:max-w-xl', xl: 'sm:max-w-3xl' }[width];
  const pos = side === 'bottom' ? 'inset-x-0 bottom-0 max-h-[88vh] rounded-t-2xl border-t'
    : side === 'left' ? cn('inset-y-0 left-0 w-[88vw] border-r', w) : cn('inset-y-0 right-0 w-full border-l', w);
  const from = side === 'bottom' ? { y: '100%' } : side === 'left' ? { x: '-100%' } : { x: '100%' };
  return (
    <div className="fixed inset-0 z-[55]" role="dialog" aria-modal="true" aria-label={typeof title === 'string' ? title : undefined}>
      <motion.div className="absolute inset-0 bg-black/65 backdrop-blur-sm" onClick={onClose} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: reduce ? 0 : 0.2 }} />
      <motion.div ref={ref} className={cn('absolute flex flex-col border-line bg-ink-900 shadow-elev-3', pos, className)}
        initial={reduce ? { opacity: 0 } : from} animate={reduce ? { opacity: 1 } : { x: 0, y: 0 }} exit={reduce ? { opacity: 0 } : from}
        transition={reduce ? { duration: 0 } : { type: 'spring', stiffness: 420, damping: 42 }}>
        {side === 'bottom' && <span aria-hidden className="mx-auto mt-2 h-1 w-10 rounded-full bg-ink-600" />}
        {!hideHeader && (
          <div className="flex items-start justify-between gap-4 border-b border-line/60 px-5 py-4">
            <div className="min-w-0">{title && <h2 className="t-h2 truncate">{title}</h2>}{description && <p className="mt-1 text-sm text-fg-muted">{description}</p>}</div>
            <button type="button" onClick={onClose} aria-label="Close" className="rounded-lg p-1.5 text-fg-muted transition hover:bg-ink-800 hover:text-fg"><X className="h-4 w-4" /></button>
          </div>
        )}
        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">{children}</div>
        {footer && <div className="flex flex-wrap justify-end gap-2 border-t border-line/60 px-5 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">{footer}</div>}
      </motion.div>
    </div>
  );
}
