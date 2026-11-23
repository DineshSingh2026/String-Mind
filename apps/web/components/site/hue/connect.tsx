'use client';
/**
 * The one primary action on the public site: "Connect your agent".
 * Signed out → create an account, then continue straight into the connect flow (which ends on /app).
 * Signed in  → go to the connect flow directly.
 */
import Link from 'next/link';
import type { PointerEvent as RPointerEvent, ReactNode } from 'react';
import { ArrowRight } from 'lucide-react';
import useSWR from 'swr';
import { CONNECT_PATH, REGISTER_CONNECT_HREF } from '../content';
import { cx } from '../primitives';

/** Signed in? Asks the site's own /session-hint (never the API's /auth/me, which 401s for every signed-out visitor). */
export function useSignedIn() {
  const { data } = useSWR<{ signedIn: boolean; name?: string | null }>('/session-hint',
    (u: string) => fetch(u, { credentials: 'same-origin' }).then((r) => (r.ok ? r.json() : { signedIn: false })),
    { shouldRetryOnError: false, revalidateOnFocus: false });
  return { signedIn: !!data?.signedIn, name: data?.name ?? undefined };
}

export function useConnectHref() {
  const { signedIn } = useSignedIn();
  return signedIn ? CONNECT_PATH : REGISTER_CONNECT_HREF;
}

/** Magnetic pull (≤ max px) via the CSS `translate` property, so it composes with the press `scale`. Mouse only. */
export function magnet(max = 6) {
  return {
    onPointerMove: (e: RPointerEvent<HTMLElement>) => {
      if (e.pointerType !== 'mouse' || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
      const el = e.currentTarget; const r = el.getBoundingClientRect();
      const dx = ((e.clientX - (r.left + r.width / 2)) / (r.width / 2)) * max;
      const dy = ((e.clientY - (r.top + r.height / 2)) / (r.height / 2)) * max;
      el.style.translate = `${dx.toFixed(1)}px ${dy.toFixed(1)}px`;
    },
    onPointerLeave: (e: RPointerEvent<HTMLElement>) => { e.currentTarget.style.translate = '0px 0px'; },
  };
}

const SIZE = {
  sm: 'h-9 px-4 text-sm',
  md: 'h-11 px-5 text-[15px]',
  lg: 'h-12 px-6 text-[15px] sm:h-[52px] sm:px-7 sm:text-base',
} as const;

/** Spectrum CTA. `variant="ghost"` is the quiet secondary style used next to it. */
export function ConnectButton({ size = 'lg', label = 'Connect your agent', className, icon = true, full, onClick }: {
  size?: keyof typeof SIZE; label?: ReactNode; className?: string; icon?: boolean; full?: boolean; onClick?: () => void;
}) {
  const href = useConnectHref();
  return (
    <Link href={href} onClick={onClick} {...magnet(6)}
      className={cx(
        'hue-cta hue-magnet group relative inline-flex shrink-0 items-center justify-center gap-2 overflow-hidden whitespace-nowrap rounded-full font-semibold text-ink-950',
        'focus-visible:outline-none',
        SIZE[size], full && 'w-full', className,
      )}>
      <span aria-hidden className="hue-cta-shine absolute inset-0" />
      <span className="relative">{label}</span>
      {icon && <ArrowRight aria-hidden className="relative h-4 w-4 transition-transform duration-200 group-hover:translate-x-[3px]" />}
    </Link>
  );
}

export function GhostLink({ href, children, size = 'lg', className }: { href: string; children: ReactNode; size?: keyof typeof SIZE; className?: string }) {
  return (
    <Link href={href} {...magnet(4)}
      className={cx(
        'hue-ghost hue-magnet group inline-flex shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-full border bg-white/[0.03] font-medium text-fg backdrop-blur',
        'focus-visible:outline-none',
        SIZE[size], className,
      )}>
      {children}
    </Link>
  );
}
