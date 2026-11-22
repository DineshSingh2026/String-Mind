'use client';
/**
 * DashboardShell — the responsive frame shared by the agent dashboard (/app, via AppShell) and the admin
 * command centre (/admin, via AdminShell). Purely presentational: callers pass nav groups and slot content.
 *
 *  ≥ lg   floating sidebar (collapsible to an icon rail, persisted per `storageKey`) + sticky top bar
 *  < lg   top bar with a menu button; the sidebar opens as an off-canvas drawer; optional bottom tab bar
 *
 * The page never scrolls sideways: the main column is min-w-0 and every slot truncates or scrolls inside itself.
 * See docs/HUE_UI_KIT.md for the full prop reference.
 */
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState, type ComponentType, type ReactNode } from 'react';
import { AnimatePresence, LayoutGroup, motion, useReducedMotion } from 'framer-motion';
import { Menu, PanelLeftClose, PanelLeftOpen, X } from 'lucide-react';
import { clsx as cn } from 'clsx';
import { Logo, LogoMark } from '@/components/brand/Logo';
import { toneChip, type HueTone } from '@/components/ui/tokens';
import { LiveDot } from '@/components/ui/status';

export interface ShellNavItem {
  href: string;
  label: string;
  icon: ComponentType<{ className?: string }>;
  /** count or short text on the right (e.g. 3, "27,588 IDLE", "new") */
  badge?: ReactNode;
  badgeTone?: HueTone;
  /** a small status dot instead of / next to the badge (e.g. system health) */
  dot?: HueTone;
  /** match only the exact path (default: exact for the group root, prefix otherwise) */
  exact?: boolean;
}
export interface ShellNavGroup { label: string; items: ShellNavItem[] }

export interface DashboardShellProps {
  nav: ShellNavGroup[];
  /** where the logo links, and an optional tag chip next to it (e.g. "ADMIN") */
  /** `full` shows the "Hue Mind" wordmark in the mobile/tablet top bar instead of the short "Hue" */
  brand: { href: string; tag?: string; full?: boolean };
  /** localStorage key for the collapsed state */
  storageKey?: string;
  /** pill nav for the current area (PillNav). Shown in the top bar on 2xl+, as a row under it below 2xl. */
  topNav?: ReactNode;
  /** show the topNav row under the top bar on phones (default true; turn off when bottom tabs cover it) */
  topNavMobile?: boolean;
  /** show the topNav as a second row under the top bar below 2xl (default true; turn off when the sidebar/drawer already covers it) */
  topNavRow?: boolean;
  /** search / command palette trigger. `searchCompact` is the icon-only version for phones. */
  search?: ReactNode;
  searchCompact?: ReactNode;
  /** live status chip ("Online · 3 live", "2 critical") */
  status?: ReactNode;
  /** right-side actions: wallet chip, notifications, clock… */
  actions?: ReactNode;
  /** user menu (far right) */
  user?: ReactNode;
  /** content pinned to the bottom of the sidebar (receives the collapsed flag) */
  sidebarFooter?: (collapsed: boolean) => ReactNode;
  /** extra content under the nav (e.g. an upgrade card) */
  sidebarExtra?: (collapsed: boolean) => ReactNode;
  /** up to 5 items for the phone bottom tab bar (omit for none) */
  mobileTabs?: (ShellNavItem & { short?: string })[];
  /** decorative background layer (AmbientBackground) */
  background?: ReactNode;
  /** constrain the main column (default 'shell' = 1680px; 'none' for edge-to-edge) */
  maxWidth?: 'shell' | '7xl' | 'none';
  children: ReactNode;
}

const isActive = (path: string, it: ShellNavItem, rootHref: string) =>
  it.exact || it.href === rootHref ? path === it.href : path === it.href || path.startsWith(it.href + '/');

function NavBadge({ item, collapsed }: { item: ShellNavItem; collapsed: boolean }) {
  if (collapsed) {
    if (item.badge == null && !item.dot) return null;
    return <span aria-hidden className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full ring-2 ring-ink-900" style={{ background: item.dot ? `rgb(var(--${item.dot === 'neutral' ? 'fg-subtle' : item.dot}))` : 'rgb(var(--gold))' }} />;
  }
  return (
    <span className="relative ml-auto flex shrink-0 items-center gap-1.5">
      {item.dot && <LiveDot tone={item.dot} />}
      {item.badge != null && item.badge !== '' && (
        <span className={cn('inline-flex h-5 min-w-5 items-center justify-center rounded-full border px-1.5 text-[10.5px] font-semibold tabular-nums', toneChip[item.badgeTone ?? 'neutral'])}>{item.badge}</span>
      )}
    </span>
  );
}

function ShellNav({ nav, path, rootHref, collapsed, onNavigate, layoutId }: {
  nav: ShellNavGroup[]; path: string; rootHref: string; collapsed: boolean; onNavigate?: () => void; layoutId: string;
}) {
  const reduce = useReducedMotion();
  // Only the most specific match is active (so /admin/hive and /admin/hive-judge don't both light up).
  const all = nav.flatMap((g) => g.items);
  const activeHref = all.filter((it) => isActive(path, it, rootHref)).sort((a, b) => b.href.length - a.href.length)[0]?.href;
  return (
    <nav aria-label="Main">
      <LayoutGroup id={layoutId}>
        {nav.map((g, gi) => (
          <div key={g.label} className={cn(gi > 0 && 'mt-4')}>
            {collapsed ? (gi > 0 && <div className="mx-3 mb-3 h-px bg-line/60" aria-hidden />)
              : <p className="mb-1.5 px-3 text-[10px] font-semibold uppercase tracking-[0.18em] text-fg-subtle/80">{g.label}</p>}
            <ul className="space-y-0.5">
              {g.items.map((it) => {
                const on = it.href === activeHref;
                const Icon = it.icon;
                return (
                  <li key={it.href}>
                    <Link href={it.href} onClick={onNavigate} aria-current={on ? 'page' : undefined}
                      title={collapsed ? it.label : undefined} aria-label={collapsed ? it.label : undefined}
                      className={cn('group relative flex h-10 items-center gap-3 rounded-xl text-[13.5px] transition-colors', collapsed ? 'justify-center' : 'px-3',
                        on ? 'font-medium text-fg' : 'text-fg-muted hover:text-fg')}>
                      {on && (
                        <motion.span layoutId="shell-active" aria-hidden transition={reduce ? { duration: 0 } : { type: 'spring', stiffness: 520, damping: 42 }}
                          className="absolute inset-0 rounded-xl border border-gold/35 bg-gradient-to-r from-gold/[0.16] via-gold/[0.07] to-transparent shadow-[inset_0_1px_0_rgb(255_255_255/0.04)]" />
                      )}
                      {on && !collapsed && <span aria-hidden className="absolute -left-3 top-2 bottom-2 w-[3px] rounded-r-full bg-gold shadow-[0_0_12px_rgb(var(--gold)/0.8)]" />}
                      {!on && <span aria-hidden className="absolute inset-0 rounded-xl transition-colors group-hover:bg-ink-800/70" />}
                      <Icon className={cn('relative h-[18px] w-[18px] shrink-0 transition-colors', on ? 'text-gold' : 'text-fg-subtle group-hover:text-fg-muted')} />
                      {!collapsed && <span className="relative min-w-0 truncate">{it.label}</span>}
                      <NavBadge item={it} collapsed={collapsed} />
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </LayoutGroup>
    </nav>
  );
}

export function DashboardShell({ nav, brand, storageKey = 'hue.sidebar.collapsed', topNav, topNavMobile = true, topNavRow = true, search, searchCompact, status, actions, user, sidebarFooter, sidebarExtra, mobileTabs, background, maxWidth = 'shell', children }: DashboardShellProps) {
  const path = usePathname() ?? '';
  const reduce = useReducedMotion();
  const [collapsed, setCollapsed] = useState(false);
  const [drawer, setDrawer] = useState(false);
  useEffect(() => { try { setCollapsed(localStorage.getItem(storageKey) === '1'); } catch { /* storage unavailable */ } }, [storageKey]);
  useEffect(() => setDrawer(false), [path]);
  useEffect(() => {
    if (!drawer) return;
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') setDrawer(false); };
    document.addEventListener('keydown', k);
    const o = document.body.style.overflow; document.body.style.overflow = 'hidden';
    return () => { document.removeEventListener('keydown', k); document.body.style.overflow = o; };
  }, [drawer]);
  const toggle = () => setCollapsed((c) => { const n = !c; try { localStorage.setItem(storageKey, n ? '1' : '0'); } catch { /* ignore */ } return n; });
  const sbw = collapsed ? 'var(--shell-sidebar-collapsed)' : 'var(--shell-sidebar)';
  const mw = maxWidth === 'shell' ? 'max-w-shell' : maxWidth === '7xl' ? 'max-w-7xl' : '';
  // Breadcrumb for the top bar: the most specific nav item that matches the path, with its group.
  const crumb = (() => {
    let best: { group: string; label: string; len: number } | null = null;
    for (const g of nav) for (const it of g.items) if (isActive(path, it, brand.href) && (!best || it.href.length > best.len)) best = { group: g.label, label: it.label, len: it.href.length };
    return best;
  })();

  return (
    <div className="relative min-h-screen bg-ink-950" style={{ ['--sbw' as string]: sbw }}>
      {background}
      <a href="#main" className="sr-only z-[70] rounded-lg bg-ink-800 px-3 py-2 text-sm focus:not-sr-only focus:fixed focus:left-3 focus:top-3">Skip to content</a>

      {/* Desktop sidebar */}
      <aside aria-label="Sidebar" className="fixed inset-y-3 left-3 z-30 hidden flex-col overflow-hidden rounded-2xl border border-line/70 bg-ink-900/85 shadow-elev-2 backdrop-blur-xl transition-[width] duration-300 ease-hue-out lg:flex"
        style={{ width: sbw }}>
        <div className={cn('flex h-16 shrink-0 items-center border-b border-line/60', collapsed ? 'justify-center px-2' : 'justify-between gap-2 pl-4 pr-3')}>
          {collapsed
            ? <button type="button" onClick={toggle} aria-label="Expand sidebar" title="Expand sidebar" className="group relative rounded-xl p-1"><LogoMark size={32} className="transition group-hover:opacity-30" /><PanelLeftOpen className="absolute inset-0 m-auto h-4 w-4 text-fg opacity-0 transition group-hover:opacity-100" /></button>
            : <><Logo href={brand.href} compact tag={brand.tag} size={30} className="min-w-0" />
              <button type="button" onClick={toggle} aria-label="Collapse sidebar" title="Collapse sidebar" className="rounded-lg border border-line/70 p-1.5 text-fg-subtle transition hover:border-line-strong hover:text-fg"><PanelLeftClose className="h-4 w-4" /></button></>}
        </div>
        <div className={cn('min-h-0 flex-1 overflow-y-auto overflow-x-hidden py-4 [mask-image:linear-gradient(to_bottom,black_calc(100%-28px),transparent)] [scrollbar-width:thin]', collapsed ? 'px-2' : 'px-3')}>
          <ShellNav nav={nav} path={path} rootHref={brand.href} collapsed={collapsed} layoutId="shell-desk" />
          {sidebarExtra?.(collapsed)}
        </div>
        {sidebarFooter && <div className={cn('shrink-0 border-t border-line/60 py-3', collapsed ? 'px-2' : 'px-3')}>{sidebarFooter(collapsed)}</div>}
      </aside>

      {/* Mobile / tablet drawer */}
      <AnimatePresence>
        {drawer && (
          <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true" aria-label="Menu">
            <motion.div className="absolute inset-0 bg-black/70 backdrop-blur-sm" onClick={() => setDrawer(false)} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} />
            <motion.aside initial={reduce ? { opacity: 0 } : { x: '-100%' }} animate={reduce ? { opacity: 1 } : { x: 0 }} exit={reduce ? { opacity: 0 } : { x: '-100%' }}
              transition={reduce ? { duration: 0 } : { type: 'spring', stiffness: 420, damping: 42 }}
              className="absolute inset-y-0 left-0 flex w-[300px] max-w-[86vw] flex-col border-r border-line bg-ink-900">
              <div className="flex h-16 shrink-0 items-center justify-between border-b border-line/60 pl-4 pr-3">
                <Logo href={brand.href} compact tag={brand.tag} size={30} />
                <button type="button" onClick={() => setDrawer(false)} aria-label="Close menu" className="rounded-lg p-1.5 text-fg-muted hover:bg-ink-800 hover:text-fg"><X className="h-5 w-5" /></button>
              </div>
              <div className="min-h-0 flex-1 overflow-y-auto px-3 py-4 [mask-image:linear-gradient(to_bottom,black_calc(100%-28px),transparent)]">
                <ShellNav nav={nav} path={path} rootHref={brand.href} collapsed={false} onNavigate={() => setDrawer(false)} layoutId="shell-drawer" />
                {sidebarExtra?.(false)}
              </div>
              {sidebarFooter && <div className="shrink-0 border-t border-line/60 px-3 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">{sidebarFooter(false)}</div>}
            </motion.aside>
          </div>
        )}
      </AnimatePresence>

      {/* Main column */}
      <div className="relative z-10 min-w-0 transition-[padding] duration-300 ease-hue-out lg:pl-[calc(var(--sbw)+12px)]">
        <header className="sticky top-0 z-20 border-b border-line/50 bg-ink-950/75 backdrop-blur-xl">
          <div className={cn('mx-auto flex h-[var(--shell-topbar)] min-w-0 items-center gap-2 px-3 sm:gap-3 sm:px-5 lg:px-6', mw)}>
            <button type="button" onClick={() => setDrawer(true)} className="rounded-lg p-2 text-fg-muted hover:bg-ink-800 hover:text-fg lg:hidden" aria-label="Open menu" aria-expanded={drawer}><Menu className="h-5 w-5" /></button>
            <Logo href={brand.href} short={!brand.full} compact tag={brand.tag} size={brand.full ? 24 : 26} className="min-w-0 shrink lg:hidden" />
            {crumb && (
              <p className={cn('hidden min-w-0 shrink-0 items-center gap-2 text-[13px] lg:flex', topNav && '2xl:hidden')} aria-label="Current section">
                {crumb.group !== crumb.label && <><span className="text-fg-subtle">{crumb.group}</span><span aria-hidden className="text-fg-subtle/50">/</span></>}
                <span className="truncate font-medium text-fg">{crumb.label}</span>
              </p>
            )}
            {topNav && <div className="hidden min-w-0 shrink 2xl:block">{topNav}</div>}
            {search && (
              <div className={cn('hidden min-w-0 flex-1 justify-center sm:flex', topNav && '2xl:flex-none 2xl:ml-auto 2xl:w-80')}>
                <div className="w-full max-w-[540px]">{search}</div>
              </div>
            )}
            <div className="ml-auto flex min-w-0 shrink-0 items-center gap-1.5 sm:gap-2">
              {searchCompact && <div className="sm:hidden">{searchCompact}</div>}
              {status && <div className="hidden md:block">{status}</div>}
              {actions}
              {user}
            </div>
          </div>
          {topNav && topNavRow && <div className={cn('mx-auto min-w-0 px-3 pb-2.5 sm:px-5 lg:px-6 2xl:hidden', !topNavMobile && 'hidden md:block', mw)}>{topNav}</div>}
        </header>
        <main id="main" className={cn('mx-auto min-w-0 px-4 pt-5 sm:px-5 sm:pt-6 lg:px-6 lg:pb-10', mobileTabs?.length ? 'pb-28' : 'pb-12', mw)}>
          {children}
        </main>
      </div>

      {/* Phone bottom tabs */}
      {mobileTabs && mobileTabs.length > 0 && (
        <nav aria-label="Primary" className="fixed inset-x-0 bottom-0 z-30 grid border-t border-line/60 bg-ink-900/90 pb-[env(safe-area-inset-bottom)] backdrop-blur-xl lg:hidden"
          style={{ gridTemplateColumns: `repeat(${mobileTabs.length}, minmax(0, 1fr))` }}>
          {mobileTabs.map((t) => {
            const on = isActive(path, t, brand.href);
            const Icon = t.icon;
            return (
              <Link key={t.href} href={t.href} aria-label={t.label} aria-current={on ? 'page' : undefined}
                className={cn('relative flex min-w-0 flex-col items-center gap-1 pb-2 pt-2 text-[11px] font-medium leading-none transition-colors', on ? 'text-fg' : 'text-fg-muted hover:text-fg')}>
                <span className={cn('relative flex h-8 w-14 items-center justify-center rounded-full transition', on ? 'text-ink-950' : '')}>
                  {on && <span aria-hidden className="absolute inset-0 rounded-full bg-[linear-gradient(100deg,rgb(var(--gold)),rgb(var(--coral))_55%,rgb(var(--magenta)))] shadow-[0_6px_18px_-6px_rgb(var(--coral)/0.75)]" />}
                  <Icon className="relative h-[19px] w-[19px]" />
                </span>
                <span className="max-w-full truncate px-0.5">{t.short ?? t.label}</span>
              </Link>
            );
          })}
        </nav>
      )}
    </div>
  );
}
