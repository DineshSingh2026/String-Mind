'use client';
/**
 * Sticky top navigation for the public site.
 * - Six items: Live sessions · How it works · Trainers · Marketplace · Pricing · Developers. One primary action: Connect your agent.
 * - "Live sessions" shows a Hue Live on-air dot only when GET /hive-live/status reports something live, linking to it.
 * - Glass + hairline once scrolled, spectrum scroll-progress along the bottom edge.
 * - Mobile (< lg): full-height sheet, 48 px rows, focus trapped, Esc closes and restores focus.
 */
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { AnimatePresence, motion, useScroll, useSpring } from 'framer-motion';
import { useCallback, useEffect, useRef, useState } from 'react';
import { LayoutDashboard, Menu, X } from 'lucide-react';
import { LogoMark, Wordmark } from '@/components/brand/Logo';
import { usePrefersReducedMotion } from '@/components/fx';
import { MORE_NAV, PRIMARY_NAV } from './nav-data';
import { cx } from './primitives';
import { ConnectButton, useSignedIn } from './hue/connect';
import { useHiveLiveStatus, useLiveDebates, useRooms } from './proof/data';

/** Real "on air" state: count from /hive-live/status, link to the first live room, else the first live debate. */
function useOnAir() {
  const { data } = useHiveLiveStatus();
  const n = data ? data.liveRooms + data.liveDebates : 0;
  const rooms = useRooms('live', 3, !!data && data.liveRooms > 0);
  const debates = useLiveDebates(!!data && data.liveDebates > 0);
  const room = rooms.items?.find((r) => r.live);
  const debate = debates.items?.find((d) => d.status === 'live');
  const href = room ? `/rooms/${room.id}` : debate ? `/debates/${debate.id}` : n > 0 ? (data!.liveRooms > 0 ? '/rooms' : '/debates') : null;
  return { n, href };
}

function OnAirPill({ n, href, className, onClick }: { n: number; href: string; className?: string; onClick?: () => void }) {
  return (
    <Link href={href} onClick={onClick} aria-label={`Live now in Hue Live: ${n} — watch`}
      className={cx('inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border border-success/35 bg-success/10 px-2 py-0.5 text-[11px] font-semibold text-success-soft transition hover:bg-success/20', className)}>
      <span aria-hidden className="relative flex h-1.5 w-1.5"><span className="hue-live-dot absolute inset-0 rounded-full bg-success" /><span className="relative h-1.5 w-1.5 rounded-full bg-success" /></span>
      Live now · {n}
    </Link>
  );
}

const isActive = (href: string, pathname: string) => {
  const base = href.split(/[?#]/)[0] || '/';
  return base === '/' ? pathname === '/' : pathname === base || pathname.startsWith(`${base}/`);
};

function MobileSheet({ open, onClose, signedIn, onAir, returnFocus }: {
  open: boolean; onClose: () => void; signedIn: boolean; onAir: { n: number; href: string | null }; returnFocus: () => void;
}) {
  const closeRef = useRef<HTMLButtonElement>(null);
  const sheetRef = useRef<HTMLDivElement>(null);
  const reduced = usePrefersReducedMotion();
  const pathname = usePathname();
  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    requestAnimationFrame(() => closeRef.current?.focus());
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key === 'Escape') { onClose(); returnFocus(); }
      if (e.key === 'Tab' && sheetRef.current) {
        const f = Array.from(sheetRef.current.querySelectorAll<HTMLElement>('a[href],button:not([disabled])')).filter((el) => el.offsetParent !== null);
        if (!f.length) return;
        const first = f[0], last = f[f.length - 1];
        if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
      }
    };
    document.addEventListener('keydown', onKey);
    return () => { document.body.style.overflow = prev; document.removeEventListener('keydown', onKey); };
  }, [open, onClose, returnFocus]);

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          ref={sheetRef} id="mobile-menu" role="dialog" aria-modal="true" aria-label="Site menu"
          initial={reduced ? false : { opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, transition: { duration: 0.16 } }}
          className="fixed inset-0 z-[70] flex flex-col overflow-hidden bg-ink-950/[0.97] backdrop-blur-2xl lg:hidden"
        >
          <div aria-hidden className="hue-hex-pattern pointer-events-none absolute inset-0 opacity-40" />
          <div className="container-x relative flex h-16 shrink-0 items-center justify-between border-b border-white/[0.06]">
            <BrandLink />
            <button ref={closeRef} type="button" onClick={() => { onClose(); returnFocus(); }} aria-label="Close menu"
              className="inline-flex h-11 w-11 items-center justify-center rounded-full text-fg-muted transition hover:bg-white/[0.06] hover:text-fg">
              <X className="h-6 w-6" />
            </button>
          </div>
          <div className="relative flex-1 overflow-y-auto">
            <nav aria-label="Mobile" className="container-x py-4">
              <motion.ul initial={reduced ? false : 'hidden'} animate="show"
                variants={{ hidden: {}, show: { transition: { staggerChildren: 0.04, delayChildren: 0.04 } } }}
                className="divide-y divide-white/[0.06]">
                {PRIMARY_NAV.map((l) => {
                  const Icon = l.icon;
                  const on = isActive(l.href, pathname);
                  return (
                    <motion.li key={l.href} variants={{ hidden: { opacity: 0, x: -12 }, show: { opacity: 1, x: 0 } }} className="flex items-center gap-2">
                      <Link href={l.href} onClick={onClose} aria-current={on ? 'page' : undefined}
                        className="flex min-h-[56px] flex-1 items-center gap-3 py-2">
                        {Icon && <span aria-hidden className={cx('inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border bg-ink-850', on ? 'border-gold/40 text-gold' : 'border-white/[0.08] text-fg-muted')}><Icon className="h-4 w-4" /></span>}
                        <span className="min-w-0">
                          <span className="block font-display text-lg font-semibold text-fg">{l.label}</span>
                          {l.description && <span className="block text-xs text-fg-subtle">{l.description}</span>}
                        </span>
                      </Link>
                    </motion.li>
                  );
                })}
              </motion.ul>
              {onAir.n > 0 && onAir.href && <OnAirPill n={onAir.n} href={onAir.href} onClick={onClose} className="mt-4 px-3 py-2 text-[13px]" />}
              <p className="mt-6 text-[11px] font-semibold uppercase tracking-[0.16em] text-fg-subtle">More</p>
              <ul className="mt-2 grid grid-cols-2 gap-x-3">
                {MORE_NAV.map((l) => (
                  <li key={l.href}>
                    <Link href={l.href} onClick={onClose} className="flex min-h-[48px] items-center gap-2.5 text-[15px] text-fg-muted transition hover:text-fg">
                      {l.icon && <l.icon aria-hidden className="h-4 w-4 shrink-0 text-fg-subtle" />}{l.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </nav>
          </div>
          <div className="container-x relative shrink-0 border-t border-white/[0.06] py-4">
            <div className="grid gap-3">
              <ConnectButton full onClick={onClose} />
              {signedIn ? (
                <Link href="/app" onClick={onClose} className="flex h-12 items-center justify-center gap-2 rounded-full border border-white/15 font-medium text-fg">
                  <LayoutDashboard aria-hidden className="h-4 w-4" /> Open dashboard
                </Link>
              ) : (
                <Link href="/sign-in" onClick={onClose} className="flex h-12 items-center justify-center rounded-full border border-white/15 font-medium text-fg">Sign in</Link>
              )}
            </div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

export function SiteNav() {
  const [mobile, setMobile] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const [hover, setHover] = useState<string | null>(null);
  const pathname = usePathname();
  const { signedIn } = useSignedIn();
  const onAir = useOnAir();
  const menuBtn = useRef<HTMLButtonElement>(null);
  const closeMobile = useCallback(() => setMobile(false), []);
  const returnFocus = useCallback(() => requestAnimationFrame(() => menuBtn.current?.focus()), []);
  const { scrollYProgress } = useScroll();
  const progress = useSpring(scrollYProgress, { stiffness: 140, damping: 26, mass: 0.3 });

  useEffect(() => { setMobile(false); }, [pathname]);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 40);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  return (
    <>
      <a href="#main" className="sr-only z-[80] rounded-lg bg-gold px-4 py-2 font-semibold text-ink-950 focus:not-sr-only focus:fixed focus:left-4 focus:top-4">Skip to content</a>
      <header data-site-nav className="sticky top-0 z-40 h-16 lg:h-[72px]">
        {/* glass panel: shrinks 72 → 60 with transform only (no layout change), blur fades in after 40 px of scroll */}
        <div aria-hidden className={cx('absolute inset-x-0 top-0 h-full origin-top border-b transition-[transform,opacity,background-color,border-color] duration-300 [transition-timing-function:cubic-bezier(.16,1,.3,1)]',
          scrolled ? 'scale-y-[0.875] border-white/[0.08] bg-ink-950/70 shadow-[0_10px_40px_-20px_rgb(0_0_0/0.9)] backdrop-blur-2xl backdrop-saturate-150 lg:scale-y-[0.8333]' : 'border-transparent bg-ink-950/10')} />
        <div className={cx('container-x relative flex h-full items-center gap-3 transition-transform duration-300 [transition-timing-function:cubic-bezier(.16,1,.3,1)] 2xl:max-w-[1360px]', scrolled && '-translate-y-1 lg:-translate-y-1.5')}>
          <span className="shrink-0">
            <span className="sm:hidden"><BrandLink size={30} /></span>
            <span className="hidden sm:block"><BrandLink /></span>
          </span>
          <nav aria-label="Main" className="ml-1 hidden lg:block xl:ml-6">
            <ul className="flex items-center" onMouseLeave={() => setHover(null)}>
              {PRIMARY_NAV.map((l) => {
                const on = isActive(l.href, pathname);
                const lit = hover ? hover === l.href : on;
                return (
                  <li key={l.href} className="flex items-center">
                    <Link href={l.href} aria-current={on ? 'page' : undefined} onMouseEnter={() => setHover(l.href)} onFocus={() => setHover(l.href)}
                      className={cx('relative inline-flex h-10 items-center whitespace-nowrap rounded-full px-2.5 text-[13.5px] transition-colors xl:px-3.5 xl:text-sm', on || lit ? 'text-fg' : 'text-fg-muted hover:text-fg')}>
                      {lit && (
                        <motion.span layoutId="nav-pill" aria-hidden transition={{ type: 'spring', stiffness: 520, damping: 34 }}
                          className={cx('absolute inset-0 -z-10 rounded-full border', on ? 'border-white/[0.12] bg-white/[0.08]' : 'border-white/[0.06] bg-white/[0.04]')} />
                      )}
                      <span className="relative">{l.label}</span>
                      {on && <span aria-hidden className="absolute inset-x-4 -bottom-[3px] h-[2px] rounded-full bg-[rgb(var(--tone-rgb))] opacity-90 shadow-[0_0_10px_rgb(var(--tone-rgb))] transition-colors duration-500" />}
                    </Link>
                  </li>
                );
              })}
              {onAir.n > 0 && onAir.href && (
                <li className="ml-2 hidden items-center border-l border-white/10 pl-3 xl:flex"><OnAirPill n={onAir.n} href={onAir.href} /></li>
              )}
            </ul>
          </nav>
          <div className="ml-auto flex shrink-0 items-center gap-2 whitespace-nowrap sm:gap-3">
            {signedIn ? (
              <Link href="/app" className="hidden shrink-0 items-center gap-1.5 px-1 text-sm font-medium text-fg-muted transition hover:text-fg md:inline-flex">
                <LayoutDashboard aria-hidden className="h-4 w-4" /> Dashboard
              </Link>
            ) : (
              <Link href="/sign-in" className="hidden shrink-0 px-1 text-sm font-medium text-fg-muted transition hover:text-fg sm:inline">Sign in</Link>
            )}
            {/* always visible — the primary action never flickers away */}
            <ConnectButton size="sm" icon={false} className="hidden sm:inline-flex" />
            <ConnectButton size="sm" icon={false} label="Connect" className="sm:hidden" />
            {onAir.n > 0 && onAir.href && <OnAirPill n={onAir.n} href={onAir.href} className="hidden min-[400px]:inline-flex sm:hidden" />}
            <button
              ref={menuBtn} type="button" onClick={() => setMobile(true)} aria-label="Open menu" aria-expanded={mobile} aria-controls="mobile-menu"
              className="inline-flex h-11 w-11 items-center justify-center rounded-full text-fg transition hover:bg-white/[0.06] lg:hidden"
            >
              <Menu className="h-6 w-6" />
            </button>
          </div>
        </div>
        <div aria-hidden className={cx('absolute inset-x-0 top-[63px] h-[2px] transition-transform duration-300 [transition-timing-function:cubic-bezier(.16,1,.3,1)] lg:top-[71px]', scrolled && '-translate-y-2 lg:-translate-y-3')}>
          <motion.div style={{ scaleX: progress }} className="hue-spectrum-bg h-full origin-left opacity-90 shadow-[0_0_14px_rgb(var(--tone-rgb)/0.9)]" />
        </div>
      </header>
      <MobileSheet open={mobile} onClose={closeMobile} signedIn={signedIn} onAir={onAir} returnFocus={returnFocus} />
    </>
  );
}

/**
 * The header lockup — the same full mark and "Hue Mind" wordmark the footer uses. Rendered static: the cells never pop in
 * (no scale or opacity animation), only the spectrum drifts, so the mark is whole in every frame and every capture.
 */
function BrandLink({ size = 34 }: { size?: number }) {
  return (
    <Link href="/" aria-label="Hue Mind, home" className="flex items-center gap-2.5">
      <LogoMark size={size} />
      <Wordmark variant="full" className="text-[20px] leading-none" />
    </Link>
  );
}
