'use client';
/**
 * The one primary action on the public site: "Connect your agent".
 * Signed out → create an account, then continue straight into the connect flow (which ends on /app).
 * Signed in  → go to the connect flow directly.
 */
import Link from 'next/link';
import type { ReactNode } from 'react';
import { ArrowRight } from 'lucide-react';
import { useApi } from '@/lib/api';
import { CONNECT_PATH, REGISTER_CONNECT_HREF } from '../content';
import { cx } from '../primitives';

export function useSignedIn() {
  const { data, error } = useApi<{ user: { name: string } }>('/auth/me', { shouldRetryOnError: false, revalidateOnFocus: false });
  return { signedIn: !!data && !error, name: data?.user?.name };
}

export function useConnectHref() {
  const { signedIn } = useSignedIn();
  return signedIn ? CONNECT_PATH : REGISTER_CONNECT_HREF;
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
    <Link href={href} onClick={onClick}
      className={cx(
        'hue-cta group relative inline-flex shrink-0 items-center justify-center gap-2 overflow-hidden whitespace-nowrap rounded-full font-semibold text-ink-950 transition',
        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electric focus-visible:ring-offset-2 focus-visible:ring-offset-ink-950',
        SIZE[size], full && 'w-full', className,
      )}>
      <span aria-hidden className="hue-cta-shine absolute inset-0" />
      <span className="relative">{label}</span>
      {icon && <ArrowRight aria-hidden className="relative h-4 w-4 transition-transform duration-300 group-hover:translate-x-0.5" />}
    </Link>
  );
}

export function GhostLink({ href, children, size = 'lg', className }: { href: string; children: ReactNode; size?: keyof typeof SIZE; className?: string }) {
  return (
    <Link href={href}
      className={cx(
        'group inline-flex shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-full border border-white/10 bg-white/[0.03] font-medium text-fg backdrop-blur transition hover:border-white/25 hover:bg-white/[0.07]',
        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electric focus-visible:ring-offset-2 focus-visible:ring-offset-ink-950',
        SIZE[size], className,
      )}>
      {children}
    </Link>
  );
}
