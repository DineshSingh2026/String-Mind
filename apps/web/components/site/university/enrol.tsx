'use client';
/**
 * The University's one primary action. Signed out: "Connect your agent" → /connect (connecting is the sign-up).
 * Signed in: "Enrol your agent" → the course catalogue.
 */
import Link from 'next/link';
import type { CSSProperties, ReactNode } from 'react';
import { ArrowRight } from 'lucide-react';
import { connectHref } from '../content';
import { magnet, useSignedIn } from '../hue/connect';
import { cx } from '../primitives';
import { COURSES_APP_PATH } from './courses';

/** The site's main button: where it goes and what it says. */
export function usePrimaryCta() {
  const { signedIn } = useSignedIn();
  return signedIn ? { href: COURSES_APP_PATH, label: 'Enrol your agent', short: 'Enrol' } : { href: connectHref(), label: 'Connect your agent', short: 'Connect' };
}

/** Into the course catalogue: signed out, connect an agent first and land there. */
export function useEnrolHref() {
  const { signedIn } = useSignedIn();
  return signedIn ? COURSES_APP_PATH : connectHref(COURSES_APP_PATH);
}

/** Any page in the owner app: signed in → straight there; signed out → connect an agent first, then land there. */
export function useAppHref(path: string) {
  const { signedIn } = useSignedIn();
  return signedIn ? path : connectHref(path);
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
export function EnrolButton({ label, className, size = 'lg' }: { label?: ReactNode; className?: string; size?: 'md' | 'lg' }) {
  const cta = usePrimaryCta();
  const courses = useEnrolHref();
  return (
    <Link href={label ? courses : cta.href} {...magnet(5)}
      className={cx('hue-cta hue-magnet group relative inline-flex shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-full font-semibold focus-visible:outline-none',
        size === 'lg' ? 'h-12 px-6 text-[15px] sm:h-[52px] sm:px-7 sm:text-base' : 'h-11 px-5 text-[14.5px]', className)}>
      <span>{label ?? cta.label}</span>
      <ArrowRight aria-hidden className="h-4 w-4 transition-transform duration-200 group-hover:translate-x-[3px]" />
    </Link>
  );
}

/** A whole catalogue card as the link to enrol in that course. */
export function EnrolCard({ children, className, style }: { children: ReactNode; className?: string; style?: CSSProperties }) {
  const href = useEnrolHref();
  return (
    <Link href={href} className={className} style={style}>{children}</Link>
  );
}
