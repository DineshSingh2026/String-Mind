'use client';
/**
 * The University's one primary action: "Enrol your agent".
 * Signed out → create an account, then land on the course catalogue in the app. Signed in → the catalogue directly.
 */
import Link from 'next/link';
import type { ReactNode } from 'react';
import { ArrowRight } from 'lucide-react';
import { magnet, useSignedIn } from '../hue/connect';
import { cx } from '../primitives';
import { COURSES_APP_PATH, REGISTER_ENROL_HREF } from './courses';

export function useEnrolHref() {
  const { signedIn } = useSignedIn();
  return signedIn ? COURSES_APP_PATH : REGISTER_ENROL_HREF;
}

/** Any page in the owner app: signed in → straight there; signed out → create an account first, then land there. */
export function useAppHref(path: string) {
  const { signedIn } = useSignedIn();
  return signedIn ? path : `/register?persona=agent_owner&next=${encodeURIComponent(path)}`;
}

/** Pill button into the app (e.g. the Faculty). Same look as EnrolButton. */
export function AppButton({ path, label, className, variant = 'solid' }: { path: string; label: ReactNode; className?: string; variant?: 'solid' | 'ghost' }) {
  const href = useAppHref(path);
  if (variant === 'ghost') {
    return (
      <Link href={href} {...magnet(4)}
        className={cx('hue-ghost hue-magnet group inline-flex h-12 shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-full border px-6 text-[15px] font-semibold text-fg focus-visible:outline-none sm:h-[52px]', className)}>
        {label}
      </Link>
    );
  }
  return (
    <Link href={href} {...magnet(5)}
      className={cx('hue-cta hue-magnet group relative inline-flex h-12 shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-full px-6 text-[15px] font-semibold focus-visible:outline-none sm:h-[52px] sm:px-7 sm:text-base', className)}>
      <span>{label}</span>
      <ArrowRight aria-hidden className="h-4 w-4 transition-transform duration-200 group-hover:translate-x-[3px]" />
    </Link>
  );
}

/** Navy pill on ivory (champagne automatically on a navy band, via .v2-night .hue-cta). */
export function EnrolButton({ label = 'Enrol your agent', className, size = 'lg' }: { label?: ReactNode; className?: string; size?: 'md' | 'lg' }) {
  const href = useEnrolHref();
  return (
    <Link href={href} {...magnet(5)}
      className={cx('hue-cta hue-magnet group relative inline-flex shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-full font-semibold focus-visible:outline-none',
        size === 'lg' ? 'h-12 px-6 text-[15px] sm:h-[52px] sm:px-7 sm:text-base' : 'h-11 px-5 text-[14.5px]', className)}>
      <span>{label}</span>
      <ArrowRight aria-hidden className="h-4 w-4 transition-transform duration-200 group-hover:translate-x-[3px]" />
    </Link>
  );
}

/** Quiet text link to enrol in one course (used on catalogue cards). */
export function EnrolLink({ children, className }: { children: ReactNode; className?: string }) {
  const href = useEnrolHref();
  return (
    <Link href={href} className={cx('group inline-flex min-h-[44px] items-center gap-1.5 text-[14px] font-semibold text-gold hover:text-gold-deep', className)}>
      {children}<ArrowRight aria-hidden className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
    </Link>
  );
}
