'use client';
/**
 * Public-site navigation: a floating frosted-ivory pill, detached from the page edges.
 * - Six items (nav-data.ts). Active page: champagne rule under the label. Hover: a soft pill that glides between links.
 * - "Live now" appears only when GET /hive-live/status reports something live, and links to it.
 * - On scroll the pill lifts a few pixels, turns more opaque and its shadow deepens (transform/opacity only).
 * - Mobile (< lg): the pill keeps logo + Connect + menu button; the menu is a full-screen ivory sheet with serif links,
 *   staggered reveal, focus trap, Esc to close (focus returns to the menu button) and body scroll lock.
 *
 * Layout footprint: the header reserves 68 px (lg 80 px) so pages flow below it; the home hero pulls itself up under it.
 */
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { AnimatePresence, motion } from 'framer-motion';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowRight, ArrowUpRight, LayoutDashboard, X } from 'lucide-react';
import { LogoMark, Wordmark } from '@/components/brand/Logo';
import { usePrefersReducedMotion } from '@/components/fx';
import { MORE_NAV, PRIMARY_NAV } from './nav-data';
import { cx } from './primitives';
import { magnet, useConnectHref, useSignedIn } from './hue/connect';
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

const LiveDot = () => (
  <span aria-hidden className="relative flex h-2 w-2 shrink-0">
    <span className="hue-live-dot absolute inset-0 rounded-full bg-success" />
    <span className="relative h-2 w-2 rounded-full bg-success ring-2 ring-paper" />
  </span>
);

/** Live indicator: a quiet dot + label inside the pill; "Live now · n" from xl, "Live · n" below. */
function OnAir({ n, href, className, onClick, long }: { n: number; href: string; className?: string; onClick?: () => void; long?: boolean }) {
  return (
    <Link href={href} onClick={onClick} aria-label={`Live now in Hue Live: ${n} — watch`}
      className={cx('hx-live group inline-flex items-center gap-2 whitespace-nowrap rounded-full text-[12.5px] font-semibold text-fg transition', className)}>
      <LiveDot />
      <span>{long ? 'Live now' : <><span className="hidden xl:inline">Live now</span><span className="xl:hidden">Live</span></>}</span>
      <span className="hx-live-n tabular-nums">{n}</span>
    </Link>
  );
}

const EASE = [0.16, 1, 0.3, 1] as const;

const isActive = (href: string, pathname: string) => {
  const base = href.split(/[?#]/)[0] || '/';
  return base === '/' ? pathname === '/' : pathname === base || pathname.startsWith(`${base}/`);
};

/** The nav's own primary action: navy pill with a champagne arrow disc (same destination as ConnectButton). */
function NavCta({ label, compact, onClick, className }: { label: string; compact?: boolean; onClick?: () => void; className?: string }) {
  const href = useConnectHref();
  return (
    <Link href={href} onClick={onClick} {...magnet(4)}
      className={cx('hx-cta hue-magnet group inline-flex shrink-0 items-center whitespace-nowrap rounded-full font-semibold text-paper',
        compact ? 'h-9 gap-1.5 pl-3.5 pr-1 text-[13px]' : 'h-10 gap-2 pl-4 pr-1 text-[13.5px] xl:h-[42px] xl:pl-5 xl:text-[14px]', className)}>
      <span>{label}</span>
      <span aria-hidden className={cx('hx-cta-disc inline-flex items-center justify-center rounded-full', compact ? 'h-7 w-7' : 'h-8 w-8 xl:h-[34px] xl:w-[34px]')}>
        <ArrowRight className="h-3.5 w-3.5 transition-transform duration-300 group-hover:translate-x-[2px]" />
      </span>
    </Link>
  );
}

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

  const item = { hidden: { opacity: 0, y: 14 }, show: { opacity: 1, y: 0, transition: { duration: 0.5, ease: EASE } } };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          ref={sheetRef} id="mobile-menu" role="dialog" aria-modal="true" aria-label="Site menu"
          initial={reduced ? false : { opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, transition: { duration: 0.18 } }}
          className="hx-sheet fixed inset-0 z-[70] flex flex-col overflow-hidden lg:hidden"
        >
          <div aria-hidden className="hx-sheet-light pointer-events-none absolute inset-0" />
          {/* the pill, repeated at the same position so the menu opens "from" it */}
          <div className="relative shrink-0 px-3 pt-2.5 sm:px-4">
            <div className="hx-pill hx-pill--solid mx-auto flex h-[54px] items-center justify-between gap-2 rounded-full pl-4 pr-1.5">
              <BrandLink size={28} onClick={onClose} />
              <button ref={closeRef} type="button" onClick={() => { onClose(); returnFocus(); }} aria-label="Close menu"
                className="hx-iconbtn inline-flex h-11 w-11 items-center justify-center rounded-full text-fg">
                <X className="h-5 w-5" />
              </button>
            </div>
          </div>
          <div className="relative flex-1 overflow-y-auto">
            <nav aria-label="Mobile" className="mx-auto max-w-xl px-6 pb-6 pt-6 sm:px-8">
              <motion.ul initial={reduced ? false : 'hidden'} animate="show"
                variants={{ hidden: {}, show: { transition: { staggerChildren: 0.055, delayChildren: 0.06 } } }}>
                {PRIMARY_NAV.map((l, i) => {
                  const on = isActive(l.href, pathname);
                  return (
                    <motion.li key={l.href} variants={item} className="border-b border-[rgb(var(--champagne)/0.22)]">
                      <Link href={l.href} onClick={onClose} aria-current={on ? 'page' : undefined}
                        className="group flex min-h-[64px] items-center gap-4 py-2.5">
                        <span aria-hidden className={cx('v2-serif w-6 shrink-0 text-[15px] italic', on ? 'text-gold' : 'text-fg-subtle')}>0{i + 1}</span>
                        <span className="min-w-0 flex-1">
                          <span className={cx('v2-serif block text-[30px] leading-[1.1]', on ? 'text-gold' : 'text-fg')}>{l.label}</span>
                          {l.description && <span className="mt-0.5 block text-[13px] text-fg-subtle">{l.description}</span>}
                        </span>
                        <ArrowUpRight aria-hidden className="h-5 w-5 shrink-0 text-fg-subtle transition group-hover:text-gold" />
                      </Link>
                    </motion.li>
                  );
                })}
              </motion.ul>
              <motion.div initial={reduced ? false : { opacity: 0 }} animate={{ opacity: 1, transition: { delay: 0.4, duration: 0.4 } }}>
                {onAir.n > 0 && onAir.href && (
                  <OnAir n={onAir.n} href={onAir.href} onClick={onClose} long className="hx-live--sheet mt-6 h-11 px-4 text-[14px]" />
                )}
                <p className="mt-7 flex items-center gap-3 text-[11px] font-semibold uppercase tracking-[0.2em] text-gold">
                  <span aria-hidden className="h-px w-6 bg-gold/60" />More
                </p>
                <ul className="mt-2 grid grid-cols-2 gap-x-4">
                  {MORE_NAV.map((l) => (
                    <li key={l.href}>
                      <Link href={l.href} onClick={onClose} className="flex min-h-[46px] items-center gap-2.5 text-[15px] text-fg-muted transition hover:text-fg">
                        {l.icon && <l.icon aria-hidden className="h-4 w-4 shrink-0 text-gold" />}{l.label}
                      </Link>
                    </li>
                  ))}
                </ul>
              </motion.div>
            </nav>
          </div>
          <motion.div initial={reduced ? false : { opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0, transition: { delay: 0.3, duration: 0.5, ease: EASE } }}
            className="relative shrink-0 border-t border-[rgb(var(--champagne)/0.25)] bg-paper/60 px-6 pb-[max(16px,env(safe-area-inset-bottom))] pt-4 backdrop-blur sm:px-8">
            <div className="mx-auto grid max-w-xl gap-2.5">
              <SheetCta onClick={onClose} />
              {signedIn ? (
                <Link href="/app" onClick={onClose} className="flex h-12 items-center justify-center gap-2 rounded-full border border-line-strong bg-paper font-semibold text-fg">
                  <LayoutDashboard aria-hidden className="h-4 w-4" /> Open dashboard
                </Link>
              ) : (
                <Link href="/sign-in" onClick={onClose} className="flex h-12 items-center justify-center rounded-full border border-line-strong bg-paper font-semibold text-fg">Sign in</Link>
              )}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

function SheetCta({ onClick }: { onClick: () => void }) {
  const href = useConnectHref();
  return (
    <Link href={href} onClick={onClick} className="hx-cta flex h-[52px] items-center justify-center gap-2 rounded-full text-[15px] font-semibold text-paper">
      Connect your agent<ArrowRight aria-hidden className="h-4 w-4" />
    </Link>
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

  useEffect(() => { setMobile(false); }, [pathname]);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 24);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  const live = onAir.n > 0 && onAir.href;

  return (
    <>
      <a href="#main" className="sr-only z-[80] rounded-lg bg-navy px-4 py-2 font-semibold text-paper focus:not-sr-only focus:fixed focus:left-4 focus:top-4">Skip to content</a>
      <header data-site-nav data-scrolled={scrolled ? '' : undefined} className="hx-header pointer-events-none sticky top-0 z-40 h-[68px] lg:h-[80px]">
        <div className="hx-pill-wrap px-3 pt-2.5 sm:px-4 lg:px-5 lg:pt-3.5">
          <div className="hx-pill pointer-events-auto relative mx-auto flex h-[54px] max-w-[1240px] items-center gap-2 rounded-full pl-4 pr-1.5 sm:pl-5 lg:h-[58px] lg:pl-6 lg:pr-2">
            <span aria-hidden className="hx-pill-sheen" />
            <span className="relative shrink-0">
              <span className="sm:hidden"><BrandLink size={28} /></span>
              <span className="hidden sm:block"><BrandLink size={32} /></span>
            </span>
            <nav aria-label="Main" className="relative mx-auto hidden lg:block">
              <ul className="flex items-center" onMouseLeave={() => setHover(null)}>
                {PRIMARY_NAV.map((l) => {
                  const on = isActive(l.href, pathname);
                  return (
                    <li key={l.href} className="flex items-center">
                      <Link href={l.href} aria-current={on ? 'page' : undefined}
                        onMouseEnter={() => setHover(l.href)} onFocus={() => setHover(l.href)} onBlur={() => setHover(null)}
                        className={cx('hx-link relative inline-flex h-10 items-center whitespace-nowrap rounded-full px-[9px] text-[13.5px] font-medium transition-colors duration-200 xl:px-3.5 xl:text-[14px]',
                          on ? 'text-fg' : 'text-fg-muted hover:text-fg')}>
                        {hover === l.href && (
                          <motion.span layoutId="hx-hover" aria-hidden transition={{ type: 'spring', stiffness: 480, damping: 36 }}
                            className="hx-hover absolute inset-0 -z-10 rounded-full" />
                        )}
                        <span className="relative">{l.label}</span>
                        {on && <span aria-hidden className="hx-active" />}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </nav>
            <div className="relative ml-auto flex shrink-0 items-center gap-1.5 whitespace-nowrap sm:gap-2 lg:ml-0">
              {live && (
                <>
                  <OnAir n={onAir.n} href={onAir.href!} className="hidden h-9 px-3 hover:bg-[rgb(var(--success)/0.08)] lg:inline-flex" />
                  <span aria-hidden className="mx-0.5 hidden h-5 w-px bg-[rgb(var(--champagne)/0.4)] lg:block" />
                </>
              )}
              {signedIn ? (
                <Link href="/app" className="hx-quiet hidden h-10 shrink-0 items-center gap-1.5 rounded-full px-3 text-[13.5px] font-semibold text-fg md:inline-flex xl:text-[14px]">
                  <LayoutDashboard aria-hidden className="h-4 w-4 text-gold" /> Dashboard
                </Link>
              ) : (
                <Link href="/sign-in" className="hx-quiet hidden h-10 shrink-0 items-center rounded-full px-3 text-[13.5px] font-semibold text-fg sm:inline-flex xl:text-[14px]">Sign in</Link>
              )}
              <NavCta label="Connect your agent" className="hidden sm:inline-flex lg:hidden xl:inline-flex" />
              <NavCta label="Connect" className="hidden lg:inline-flex xl:hidden" />
              <NavCta label="Connect" compact className="sm:hidden" />
              <button
                ref={menuBtn} type="button" onClick={() => setMobile(true)} aria-label="Open menu" aria-expanded={mobile} aria-controls="mobile-menu"
                className="hx-iconbtn relative inline-flex h-10 w-10 items-center justify-center rounded-full text-fg lg:hidden"
              >
                <span aria-hidden className="flex w-[18px] flex-col items-end gap-[5px]">
                  <span className="h-[1.5px] w-full rounded-full bg-current" />
                  <span className="h-[1.5px] w-3/4 rounded-full bg-current" />
                </span>
                {live && <span aria-hidden className="absolute right-1.5 top-1.5"><LiveDot /></span>}
              </button>
            </div>
          </div>
        </div>
      </header>
      <MobileSheet open={mobile} onClose={closeMobile} signedIn={signedIn} onAir={onAir} returnFocus={returnFocus} />
    </>
  );
}

/** The header lockup — the same full mark and "Hue Mind" wordmark the footer uses. Static: the mark is whole in every frame. */
function BrandLink({ size = 32, onClick }: { size?: number; onClick?: () => void }) {
  return (
    <Link href="/" onClick={onClick} aria-label="Hue Mind, home" className="flex items-center gap-2.5 rounded-full">
      <LogoMark size={size} />
      <Wordmark variant="full" className="text-[19px] leading-none sm:text-[20px]" />
    </Link>
  );
}
