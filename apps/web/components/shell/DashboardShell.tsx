'use client';
/**
 * DashboardShell: the responsive frame shared by the member dashboard (/app, via AppShell) and the admin console
 * (/admin, via AdminShell). Purely presentational: callers pass nav groups and slot content. Look: shell/dash.css.
 *
 *  layout 'side'  light sidebar (236px, 64px rail) with grouped pages and a pinned footer, 56px top bar.
 *  layout 'top'   no sidebar: 56px bar with the sections (hover or arrow-down opens a section's pages), and a 44px
 *                 row of tabs with every page of the current section.
 *  < lg (both)    56px bar + left drawer with every page; optional bottom tab bar.
 *
 * The page never scrolls sideways: the main column is min-w-0 and every slot truncates or scrolls inside itself.
 */
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useLayoutEffect, useRef, useState, type ComponentType, type ReactNode } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { ChevronDown, Menu, PanelLeft, X } from 'lucide-react';
import { clsx as cn } from 'clsx';
import { Logo, LogoMark } from '@/components/brand/Logo';
import { toneChip, type HueTone } from '@/components/ui/tokens';
import { LiveDot } from '@/components/ui/status';
import { useDocumentHiddenFlag } from '@/components/ui/motion';
import './dash.css';

const useIsoLayoutEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect;

export interface ShellNavItem {
  href: string;
  label: string;
  /** shown only to the super admin (owner) */
  ownerOnly?: boolean;
  icon: ComponentType<{ className?: string }>;
  /** count or short text on the right (e.g. 3, "27,588 USDC", "new") */
  badge?: ReactNode;
  badgeTone?: HueTone;
  /** a small status dot instead of / next to the badge (e.g. system health) */
  dot?: HueTone;
  /** match only the exact path (default: exact for the group root, prefix otherwise) */
  exact?: boolean;
  /** a sub-path that has its own menu entry, so it must not highlight this one */
  except?: string;
  /** closely related pages kept under this one entry: shown as a switch at the top of the page. The first is `href` itself. */
  views?: ShellNavView[];
  /** other paths (opened from inside pages) that belong to this entry, so the menu still shows where you are */
  also?: string[];
}
export interface ShellNavView { href: string; label: string; badge?: ReactNode; badgeTone?: HueTone; dot?: HueTone }
/** v2: a group with one item is a plain link; a group with several is one menu row (give it an `icon`) that opens its pages. */
export interface ShellNavGroup { label: string; icon?: ComponentType<{ className?: string }>; items: ShellNavItem[] }

export interface DashboardShellProps {
  nav: ShellNavGroup[];
  /** 'side' = sidebar, 'top' = sections in the top bar and the section's pages as tabs under it */
  layout?: 'side' | 'top';
  /** where the logo links, and an optional tag chip next to it (e.g. "Admin") */
  brand: { href: string; tag?: string };
  /** localStorage key for the collapsed sidebar */
  storageKey?: string;
  search?: ReactNode;
  searchCompact?: ReactNode;
  /** live status chip ("Operational", "2 critical") */
  status?: ReactNode;
  /** right-side actions: wallet chip, notifications… */
  actions?: ReactNode;
  /** user menu (far right) */
  user?: ReactNode;
  /** pages pinned to the bottom of the sidebar (settings, support) */
  footerNav?: ShellNavItem[];
  /** up to 5 items for the phone bottom tab bar (omit for none) */
  mobileTabs?: (ShellNavItem & { short?: string })[];
  children: ReactNode;
}

const under = (path: string, href: string) => path === href || path.startsWith(href + '/');
/** Length of the path this entry matches (0 = not current). */
const matchLength = (path: string, it: ShellNavItem, rootHref: string) => {
  if (it.exact || it.href === rootHref) return path === it.href ? it.href.length : 0;
  if (it.except && under(path, it.except)) return 0;
  return Math.max(0, ...[it.href, ...(it.views ?? []).map((v) => v.href), ...(it.also ?? [])].filter((h) => under(path, h)).map((h) => h.length));
};

/** The one page that is current: the most specific match wins (/admin/hive and /admin/hive-judge never both light up). */
const activeItem = (nav: ShellNavGroup[], path: string, rootHref: string) =>
  nav.flatMap((g) => g.items).map((it) => ({ it, n: matchLength(path, it, rootHref) })).filter((m) => m.n > 0).sort((a, b) => b.n - a.n)[0]?.it;

const TONE_RANK: HueTone[] = ['danger', 'warning', 'success'];
/** An entry with views carries their counts, so a warning is visible before the page is opened. */
function rollUp(it: ShellNavItem): ShellNavItem {
  if (!it.views) return it;
  const n = it.views.reduce((t, v) => t + (typeof v.badge === 'number' ? v.badge : 0), 0);
  const tone = TONE_RANK.find((t) => it.views!.some((v) => v.badge && v.badgeTone === t));
  return { ...it, badge: n || it.badge, badgeTone: tone ?? it.badgeTone, dot: it.dot ?? it.views.find((v) => v.dot)?.dot };
}

/** Switch between the pages that share one menu entry. Each view keeps its own address. */
function ViewSwitch({ item, path }: { item: ShellNavItem; path: string }) {
  const current = [...item.views!].filter((v) => under(path, v.href)).sort((a, b) => b.href.length - a.href.length)[0]?.href;
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    const box = ref.current; const el = box?.querySelector<HTMLElement>('[aria-current]');
    if (box && el) box.scrollLeft = Math.max(0, el.offsetLeft - (box.clientWidth - el.offsetWidth) / 2);
  }, [current]);
  if (!current) return null;
  return (
    <nav aria-label={`${item.label} views`} ref={ref} className="dash-views">
      <ul>
        {item.views!.map((v) => (
          <li key={v.href}><Link href={v.href} aria-current={v.href === current ? 'page' : undefined} className="dash-view">{v.label}<NavBadge item={v} /></Link></li>
        ))}
      </ul>
    </nav>
  );
}

function NavBadge({ item, className }: { item: Pick<ShellNavItem, 'badge' | 'badgeTone' | 'dot'>; className?: string }) {
  if (item.badge == null && !item.dot) return null;
  return (
    <span className={cn('flex shrink-0 items-center gap-1.5', className)}>
      {item.dot && item.dot !== 'neutral' && item.dot !== 'success' && <LiveDot tone={item.dot} />}
      {item.badge != null && item.badge !== '' && <span className={cn('dash-count', item.badgeTone && item.badgeTone !== 'neutral' && toneChip[item.badgeTone])}>{item.badge}</span>}
    </span>
  );
}

/** Vertical page list: the sidebar, its collapsed rail and the phone drawer. */
function ShellNav({ nav, activeHref, collapsed, onNavigate }: { nav: ShellNavGroup[]; activeHref?: string; collapsed: boolean; onNavigate?: () => void }) {
  return (
    <nav aria-label="Main">
      {nav.map((g, gi) => (
        <div key={g.label} className={cn(gi > 0 && (collapsed ? 'mt-2 border-t border-line pt-2' : 'mt-4'))}>
          {g.items.length > 1 && !collapsed && <p className="dash-side-label">{g.label}</p>}
          <ul className="space-y-px">{g.items.map((it) => <li key={it.href}><SideLink item={it} on={it.href === activeHref} collapsed={collapsed} onNavigate={onNavigate} /></li>)}</ul>
        </div>
      ))}
    </nav>
  );
}

function SideLink({ item, on, collapsed, onNavigate }: { item: ShellNavItem; on: boolean; collapsed: boolean; onNavigate?: () => void }) {
  const Icon = item.icon;
  return (
    <Link href={item.href} onClick={onNavigate} aria-current={on ? 'page' : undefined} title={collapsed ? item.label : undefined} aria-label={collapsed ? item.label : undefined}
      className={cn('dash-side-link', collapsed && 'justify-center !px-0')}>
      <Icon className="h-4 w-4 shrink-0" />
      {!collapsed && <span className="min-w-0 flex-1 truncate">{item.label}</span>}
      {!collapsed && <NavBadge item={item} />}
    </Link>
  );
}

/** Highest-priority badge of a section, so a warning is visible before the section is opened. */
function sectionBadge(g: ShellNavGroup) {
  const n = g.items.reduce((t, it) => t + (typeof it.badge === 'number' ? it.badge : 0), 0);
  const lead = g.items.find((it) => it.badge && it.badgeTone === 'danger') ?? g.items.find((it) => it.badge && it.badgeTone === 'warning') ?? g.items.find((it) => it.badge && it.badgeTone);
  return n > 0 ? { n, tone: lead?.badgeTone ?? ('neutral' as HueTone) } : null;
}

/** One section in the top bar. The label opens its first page; hover, or arrow-down on the keyboard, lists all its pages. */
function TopSection({ group, activeHref }: { group: ShellNavGroup; activeHref?: string }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLLIElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const on = group.items.some((it) => it.href === activeHref);
  const first = group.items[0]!;
  const badge = sectionBadge(group);
  const multi = group.items.length > 1;
  const later = (v: boolean, ms: number) => { clearTimeout(timer.current); timer.current = setTimeout(() => setOpen(v), ms); };
  useEffect(() => () => clearTimeout(timer.current), []);
  useEffect(() => { clearTimeout(timer.current); setOpen(false); }, [activeHref]);
  const links = () => [...(ref.current?.querySelectorAll<HTMLAnchorElement>('[data-menu] a') ?? [])];
  return (
    <li ref={ref} className="relative" onPointerEnter={(e) => { if (multi && e.pointerType === 'mouse') later(true, 90); }} onPointerLeave={() => later(false, 140)}
      onBlur={(e) => { if (!ref.current?.contains(e.relatedTarget as Node)) setOpen(false); }}
      onKeyDown={(e) => {
        if (e.key === 'Escape' && open) { setOpen(false); ref.current?.querySelector('a')?.focus(); return; }
        if (!multi || (e.key !== 'ArrowDown' && e.key !== 'ArrowUp')) return;
        e.preventDefault();
        if (!open) { setOpen(true); requestAnimationFrame(() => links()[0]?.focus()); return; }
        const l = links(); const i = l.indexOf(document.activeElement as HTMLAnchorElement);
        l[(i + (e.key === 'ArrowDown' ? 1 : l.length - 1)) % l.length]?.focus();
      }}>
      <Link href={first.href} aria-current={on ? 'true' : undefined} aria-haspopup={multi || undefined} aria-expanded={multi ? open : undefined} onClick={() => { clearTimeout(timer.current); setOpen(false); }} className="dash-top-link">
        {group.label}
        {badge && <span className={cn('dash-count', badge.tone !== 'neutral' && toneChip[badge.tone])}>{badge.n}</span>}
        {multi && <ChevronDown aria-hidden className={cn('-mr-0.5 h-3 w-3 text-fg-subtle transition-transform', open && 'rotate-180')} />}
      </Link>
      {open && (
        <div data-menu className="absolute left-0 top-full z-40 pt-1.5">
          <ul className="dash-menu">
            {group.items.map((it) => {
              const Icon = it.icon;
              return (
                <li key={it.href}>
                  <Link href={it.href} aria-current={it.href === activeHref ? 'page' : undefined} onClick={() => setOpen(false)} className="dash-menu-item">
                    <Icon className="h-4 w-4 shrink-0" /><span className="min-w-0 flex-1 truncate">{it.label}</span><NavBadge item={it} />
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </li>
  );
}

/** Every page of the current section as underline tabs (scrolls inside itself when narrow, keeps the active one in view). */
function SectionTabs({ group, activeHref }: { group: ShellNavGroup; activeHref?: string }) {
  const ref = useRef<HTMLUListElement>(null);
  useEffect(() => {
    const ul = ref.current; const el = ul?.querySelector<HTMLElement>('[aria-current]');
    if (ul && el) ul.scrollLeft = Math.max(0, el.offsetLeft - (ul.clientWidth - el.offsetWidth) / 2);
  }, [activeHref]);
  return (
    <nav aria-label={`${group.label} pages`}>
      <ul ref={ref} className="dash-tabs">
        {group.items.map((it) => (
          <li key={it.href} className="shrink-0">
            <Link href={it.href} aria-current={it.href === activeHref ? 'page' : undefined} className="dash-tab">{it.label}<NavBadge item={it} /></Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

/** Scroll container that shows a 24px fade at the top/bottom only while there is more to scroll. */
function FadeScroll({ children, className }: { children: ReactNode; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current; if (!el) return;
    const upd = () => {
      el.dataset.top = el.scrollTop > 2 ? '1' : '0';
      el.dataset.bottom = el.scrollTop + el.clientHeight < el.scrollHeight - 2 ? '1' : '0';
    };
    upd();
    el.addEventListener('scroll', upd, { passive: true });
    const ro = new ResizeObserver(upd); ro.observe(el); if (el.firstElementChild) ro.observe(el.firstElementChild);
    return () => { el.removeEventListener('scroll', upd); ro.disconnect(); };
  }, []);
  return <div ref={ref} className={cn('nav-fade min-h-0 flex-1 overflow-y-auto overflow-x-hidden [scrollbar-width:thin]', className)}><div>{children}</div></div>;
}

export function DashboardShell({ nav: navIn, layout = 'side', brand, storageKey = 'hue.sidebar.collapsed', search, searchCompact, status, actions, user, footerNav, mobileTabs, children }: DashboardShellProps) {
  const path = usePathname() ?? '';
  const reduce = useReducedMotion();
  const [collapsed, setCollapsed] = useState(false);
  const [drawer, setDrawer] = useState(false);
  const top = layout === 'top';
  useDocumentHiddenFlag();
  // On <body> so dialogs, menus and toasts (rendered in portals) share the dashboard look.
  useIsoLayoutEffect(() => { document.body.classList.add('dash'); return () => document.body.classList.remove('dash'); }, []);
  useEffect(() => { try { setCollapsed(localStorage.getItem(`${storageKey}.v3`) === '1'); } catch { setCollapsed(false); } }, [storageKey]);
  useEffect(() => setDrawer(false), [path]);
  useEffect(() => {
    if (!drawer) return;
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') setDrawer(false); };
    document.addEventListener('keydown', k);
    const o = document.body.style.overflow; document.body.style.overflow = 'hidden';
    return () => { document.removeEventListener('keydown', k); document.body.style.overflow = o; };
  }, [drawer]);
  const toggle = () => setCollapsed((c) => { const n = !c; try { localStorage.setItem(`${storageKey}.v3`, n ? '1' : '0'); } catch { /* ignore */ } return n; });

  const nav = navIn.map((g) => ({ ...g, items: g.items.map(rollUp) }));
  const pinned: ShellNavGroup[] = footerNav?.length ? [{ label: 'Account', items: footerNav }] : [];
  const active = activeItem([...nav, ...pinned], path, brand.href);
  const activeHref = active?.href;
  const section = top ? nav.find((g) => g.items.some((it) => it.href === activeHref)) : undefined;
  const tabs = section && section.items.length > 1 ? section : undefined;
  const sbw = top ? '0px' : collapsed ? 'var(--shell-sidebar-collapsed)' : 'var(--shell-sidebar)';
  const width = top ? 'max-w-[1440px]' : 'max-w-[1360px]';
  const gutter = 'px-4 sm:px-5 lg:px-8';
  const menuButton = (
    <button type="button" onClick={() => setDrawer(true)} className="-ml-2 inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-fg-muted hover:bg-ink-800 hover:text-fg lg:hidden" aria-label="Open menu" aria-expanded={drawer}><Menu className="h-5 w-5" /></button>
  );
  const logo = (
    <span className="flex min-w-0 shrink-0 items-center gap-2">
      <Logo href={brand.href} compact size={26} className="min-w-0" />
      {brand.tag && <span className="dash-tag">{brand.tag}</span>}
    </span>
  );

  return (
    <div className="dash-root relative min-h-screen bg-ink-950" style={{ ['--sbw' as string]: sbw, ['--shell-sticky' as string]: top ? (tabs ? '108px' : '64px') : '56px' }}>
      <a href="#main" className="sr-only z-[70] rounded-lg bg-ink-900 px-3 py-2 text-sm shadow-elev-3 focus:not-sr-only focus:fixed focus:left-3 focus:top-3">Skip to content</a>

      {!top && (
        <aside aria-label="Sidebar" className="dash-side fixed inset-y-0 left-0 z-30 hidden flex-col transition-[width] duration-200 lg:flex" style={{ width: sbw }}>
          <div className={cn('flex h-14 shrink-0 items-center', collapsed ? 'justify-center' : 'px-4')}>
            {collapsed ? <Link href={brand.href} aria-label="Home"><LogoMark size={28} /></Link> : logo}
          </div>
          <FadeScroll className={cn('pb-3 pt-2', collapsed ? 'px-2.5' : 'px-3')}><ShellNav nav={nav} activeHref={activeHref} collapsed={collapsed} /></FadeScroll>
          {footerNav && footerNav.length > 0 && (
            <ul className={cn('shrink-0 space-y-px border-t border-line py-2.5', collapsed ? 'px-2.5' : 'px-3')}>
              {footerNav.map((it) => <li key={it.href}><SideLink item={it} on={it.href === activeHref} collapsed={collapsed} /></li>)}
            </ul>
          )}
        </aside>
      )}

      <AnimatePresence>
        {drawer && (
          <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true" aria-label="Menu">
            <motion.div className="absolute inset-0 bg-navy/40" onClick={() => setDrawer(false)} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.15 }} />
            <motion.aside initial={reduce ? { opacity: 0 } : { x: '-100%' }} animate={reduce ? { opacity: 1 } : { x: 0 }} exit={reduce ? { opacity: 0 } : { x: '-100%' }}
              transition={{ duration: reduce ? 0.12 : 0.22, ease: [0.2, 0.7, 0.2, 1] }}
              className="dash-side dash-drawer absolute inset-y-0 left-0 flex w-[85vw] max-w-[320px] flex-col shadow-elev-3">
              <div className="flex h-14 shrink-0 items-center justify-between border-b border-line pl-4 pr-2">
                {logo}
                <button type="button" onClick={() => setDrawer(false)} aria-label="Close menu" className="inline-flex h-11 w-11 items-center justify-center rounded-lg text-fg-muted hover:bg-ink-800 hover:text-fg"><X className="h-5 w-5" /></button>
              </div>
              <FadeScroll className="px-3 py-3 pb-[max(1rem,env(safe-area-inset-bottom))]">
                <ShellNav nav={[...nav, ...pinned]} activeHref={activeHref} collapsed={false} onNavigate={() => setDrawer(false)} />
              </FadeScroll>
            </motion.aside>
          </div>
        )}
      </AnimatePresence>

      <div className="relative min-w-0 transition-[padding] duration-200 lg:pl-[var(--sbw)]">
        <header className={cn('sticky top-0 z-20', top ? 'dash-bar' : 'border-b border-line bg-ink-900')}>
          <div className={cn('mx-auto flex min-w-0 items-center gap-2', top ? 'h-16' : 'h-14', gutter, width)}>
            {menuButton}
            <div className={cn('flex min-w-0 items-center', !top && 'lg:hidden')}>{logo}</div>
            {top ? (
              <nav aria-label="Sections" className="ml-3 hidden min-w-0 lg:block xl:ml-5">
                <ul className="flex items-center gap-0.5">{nav.map((g) => <TopSection key={g.label} group={g} activeHref={activeHref} />)}</ul>
              </nav>
            ) : (
              <>
                <button type="button" onClick={toggle} aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'} aria-pressed={collapsed} title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'} className="-ml-2 hidden h-8 w-8 shrink-0 items-center justify-center rounded-md text-fg-subtle transition-colors hover:bg-ink-800 hover:text-fg lg:inline-flex"><PanelLeft className="h-4 w-4" /></button>
                {search && <div className="ml-1 hidden w-full max-w-[380px] min-w-0 lg:block">{search}</div>}
              </>
            )}
            <div className="ml-auto flex min-w-0 shrink-0 items-center gap-1.5 sm:gap-2">
              {searchCompact && <div className={top ? undefined : 'lg:hidden'}>{searchCompact}</div>}
              {status && <div className="hidden md:block">{status}</div>}
              {actions}
              {user}
            </div>
          </div>
          {tabs && <div className={cn('mx-auto min-w-0', gutter, width)}><SectionTabs group={tabs} activeHref={activeHref} /></div>}
        </header>
        <main id="main" className={cn('mx-auto min-w-0 pt-5 lg:pb-16 lg:pt-7', gutter, width, mobileTabs?.length ? 'pb-24' : 'pb-12')}>
          {active?.views && <ViewSwitch item={active} path={path} />}
          {children}
        </main>
      </div>

      {mobileTabs && mobileTabs.length > 0 && (
        <nav aria-label="Primary" className="fixed inset-x-0 bottom-0 z-30 grid h-[calc(60px+env(safe-area-inset-bottom))] border-t border-line bg-ink-900 pb-[env(safe-area-inset-bottom)] lg:hidden"
          style={{ gridTemplateColumns: `repeat(${mobileTabs.length}, minmax(0, 1fr))` }}>
          {mobileTabs.map((t) => {
            // a tab stands for its whole section, so it stays lit on every page inside it
            const on = section ? section.items.some((it) => it.href === t.href) : t.href === activeHref;
            const Icon = t.icon;
            return (
              <Link key={t.href} href={t.href} aria-label={t.label} aria-current={on ? 'page' : undefined}
                className={cn('flex min-w-0 flex-col items-center justify-center gap-1 text-[11.5px] leading-none transition-colors', on ? 'font-semibold text-navy' : 'font-medium text-fg-subtle hover:text-fg')}>
                <Icon className="h-5 w-5" /><span className="max-w-full truncate px-0.5">{t.short ?? t.label}</span>
              </Link>
            );
          })}
        </nav>
      )}
    </div>
  );
}
