'use client';
/**
 * Top-bar atoms for DashboardShell (docs/HUE_UI_KIT.md): IconButton, WalletChip, NotificationButton,
 * ClockChip, SearchButton and a generic UserMenu. All presentational, callers pass real data.
 */
import Link from 'next/link';
import { useEffect, useRef, useState, type ComponentType, type ReactNode } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { Bell, ChevronDown, Search } from 'lucide-react';
import { clsx as cn } from 'clsx';
import { IdleToken } from '@/components/brand/IdleToken';
import { Avatar } from '@/components/ui';

const iconBtn = 'relative inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] border border-line/70 bg-ink-900/70 text-fg-muted transition hover:border-line-strong hover:bg-ink-800 hover:text-fg';

export function IconButton({ label, icon, href, onClick, badge, className }: { label: string; icon: ReactNode; href?: string; onClick?: () => void; badge?: ReactNode; className?: string }) {
  const inner = <>{icon}{badge}</>;
  return href
    ? <Link href={href} aria-label={label} title={label} className={cn(iconBtn, className)}>{inner}</Link>
    : <button type="button" onClick={onClick} aria-label={label} title={label} className={cn(iconBtn, className)}>{inner}</button>;
}

/** Bell with an unread badge (count from the API; 0 / undefined hides the badge). */
export function NotificationButton({ count, href, onClick }: { count?: number | null; href?: string; onClick?: () => void }) {
  const n = count ?? 0;
  return (
    <IconButton label={`Notifications${n ? `, ${n} unread` : ''}`} href={href} onClick={onClick} icon={<Bell className="h-[18px] w-[18px]" />}
      badge={n > 0 ? <span className="absolute -right-1 -top-1 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-gold-sheen px-1 text-[9.5px] font-bold tabular-nums text-ink-950 ring-2 ring-ink-950">{n > 9 ? '9+' : n}</span> : null} />
  );
}

/** USDC balance chip. `amount=null` while loading shows a shimmer, never a fake number. */
export function WalletChip({ amount, href = '/app/wallet', loading, className }: { amount: number | null | undefined; href?: string; loading?: boolean; className?: string }) {
  return (
    <Link href={href} aria-label={amount == null ? 'USDC wallet' : `USDC wallet, ${amount.toLocaleString('en-US')} USDC available`}
      className={cn('inline-flex h-9 shrink-0 items-center gap-2 rounded-[10px] border border-line/70 bg-ink-900/70 pl-1.5 pr-3 text-[13px] font-semibold text-fg transition hover:border-line-strong hover:bg-ink-800', className)}>
      <IdleToken size={20} />
      {loading || amount == null ? <span className="ax-shimmer h-3.5 w-12 rounded bg-ink-700" /> : <span className="t-num tabular-nums">{amount.toLocaleString('en-US', { maximumFractionDigits: 2 })}</span>}
      <span className="hidden text-[10px] font-semibold tracking-[0.12em] text-fg-subtle sm:inline">USDC</span>
    </Link>
  );
}

/** Live clock (hydration-safe). */
export function ClockChip({ timeZone, suffix, className }: { timeZone?: string; suffix?: string; className?: string }) {
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => { setNow(new Date()); const t = setInterval(() => setNow(new Date()), 1000); return () => clearInterval(t); }, []);
  return (
    <span className={cn('hidden h-10 items-center px-1 font-mono text-xs tabular-nums text-fg-muted xl:inline-flex', className)}>
      {now ? now.toLocaleTimeString('en-GB', { hour12: false, timeZone }) : '--:--:--'}{suffix && <span className="ml-1.5 text-fg-subtle">{suffix}</span>}
    </span>
  );
}

/** Search field look-alike that opens a command palette. Pair with `SearchButton` for phones. */
export function SearchTrigger({ onOpen, placeholder = 'Search or jump to…', className }: { onOpen: () => void; placeholder?: string; className?: string }) {
  const [mac, setMac] = useState(false);
  useEffect(() => { setMac(/Mac|iPhone|iPad/.test(navigator.platform)); }, []);
  return (
    <button type="button" onClick={onOpen} aria-label={`${placeholder} (command palette)`} aria-keyshortcuts="Control+K Meta+K"
      className={cn('group flex h-9 w-full min-w-0 items-center gap-2.5 rounded-[10px] border border-line/70 bg-ink-900/70 px-3 text-left text-sm text-fg-subtle transition hover:border-line-strong hover:text-fg-muted', className)}>
      <Search className="h-4 w-4 shrink-0 transition group-hover:text-gold" aria-hidden />
      <span className="min-w-0 flex-1 truncate">{placeholder}</span>
      <span className="hidden shrink-0 items-center gap-1 md:flex"><kbd className="kbd">{mac ? '⌘' : 'Ctrl'}</kbd><kbd className="kbd">K</kbd></span>
    </button>
  );
}
export function SearchButton({ onOpen }: { onOpen: () => void }) {
  return <IconButton label="Search" onClick={onOpen} icon={<Search className="h-[18px] w-[18px]" />} />;
}

export interface UserMenuItem { label: string; icon?: ComponentType<{ className?: string }>; href?: string; onSelect?: () => void; tone?: 'default' | 'danger' }

/** Avatar button with a dropdown. `sections` are separated by dividers; a section may have a heading. */
export function UserMenu({ name, subtitle, email, avatarSeed, sections }: {
  name: string; subtitle?: ReactNode; email?: string; avatarSeed?: string;
  sections: { heading?: string; items: UserMenuItem[] }[];
}) {
  const reduce = useReducedMotion();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const h = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', h); document.addEventListener('keydown', k);
    return () => { document.removeEventListener('mousedown', h); document.removeEventListener('keydown', k); };
  }, []);
  return (
    <div ref={ref} className="relative">
      <button type="button" onClick={() => setOpen((o) => !o)} aria-haspopup="menu" aria-expanded={open}
        className="flex h-9 items-center gap-2 rounded-[10px] border border-transparent pl-1 pr-1 transition hover:border-line/70 hover:bg-ink-900/70 md:pr-2">
        <span className="rounded-full bg-gradient-to-br from-gold/70 via-magenta/40 to-cyan/60 p-[1.5px]"><Avatar person name={name} seed={avatarSeed} size={28} className="rounded-full" /></span>
        <span className="hidden min-w-0 max-w-[140px] text-left leading-tight 2xl:block"><span className="block truncate text-[13px] font-medium text-fg">{name}</span>{subtitle && <span className="block truncate text-[11px] text-fg-subtle">{subtitle}</span>}</span>
        <ChevronDown className={cn('hidden h-4 w-4 text-fg-subtle transition-transform md:block', open && 'rotate-180')} />
      </button>
      <AnimatePresence>
        {open && (
          <motion.div role="menu" initial={reduce ? { opacity: 0 } : { opacity: 0, y: -6, scale: 0.97 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={reduce ? { opacity: 0 } : { opacity: 0, y: -6, scale: 0.97 }}
            transition={{ duration: 0.16 }} style={{ transformOrigin: 'top right' }}
            className="absolute right-0 top-12 z-40 w-[min(18rem,calc(100vw-1.5rem))] rounded-2xl border border-line bg-ink-850/95 p-1.5 shadow-elev-3 backdrop-blur-xl">
            <div className="px-3 py-2.5"><p className="truncate text-sm font-medium text-fg">{name}</p>{email && <p className="truncate text-xs text-fg-subtle">{email}</p>}</div>
            {sections.map((s, si) => (
              <div key={si} className="border-t border-line/60 py-1">
                {s.heading && <p className="px-3 py-1 text-[10.5px] font-semibold uppercase tracking-[0.14em] text-fg-subtle">{s.heading}</p>}
                {s.items.map((it) => {
                  const Icon = it.icon;
                  const cls = cn('flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-sm transition hover:bg-ink-800', it.tone === 'danger' ? 'text-danger-soft' : 'text-fg-muted hover:text-fg');
                  const content = <>{Icon && <Icon className="h-4 w-4 shrink-0" />}<span className="truncate">{it.label}</span></>;
                  return it.href
                    ? <Link key={it.label} role="menuitem" href={it.href} onClick={() => setOpen(false)} className={cls}>{content}</Link>
                    : <button key={it.label} role="menuitem" type="button" onClick={() => { setOpen(false); it.onSelect?.(); }} className={cls}>{content}</button>;
                })}
              </div>
            ))}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
