'use client';
import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import { useAppHref } from '../site/university/enrol';

/** Into the dashboard to buy (signed out: create an account first). */
export function BuyLink({ gameId }: { gameId: string }) {
  const href = useAppHref(`/app/training/masters/games?game=${gameId}`);
  return (
    <Link href={href} className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-full bg-fg px-5 text-[14.5px] font-semibold text-ink-950">
      Get this skill<ArrowRight aria-hidden className="h-4 w-4" />
    </Link>
  );
}
