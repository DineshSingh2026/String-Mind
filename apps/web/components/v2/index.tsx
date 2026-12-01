/**
 * v2 shared building blocks ("Ivory & Navy"). Rules every v2 screen follows:
 *  one page title · one primary action · at most four headline numbers · detail one click away.
 */
import Link from 'next/link';
import type { ReactNode } from 'react';
import { ArrowRight } from 'lucide-react';
import { clsx as cn } from 'clsx';
import { HexLattice } from './art';

export const btnPrimary = 'inline-flex h-11 items-center justify-center gap-2 whitespace-nowrap rounded-xl bg-navy px-5 text-[14px] font-semibold text-paper shadow-gold transition-colors hover:bg-navy-hover';
export const btnSecondary = 'inline-flex h-11 items-center justify-center gap-2 whitespace-nowrap rounded-xl border border-line-strong bg-ink-900 px-5 text-[14px] font-semibold text-fg shadow-elev-1 transition-colors hover:border-gold hover:bg-ink-850';

export function PageHeader({ eyebrow, title, sub, right }: { eyebrow?: ReactNode; title: ReactNode; sub?: ReactNode; right?: ReactNode }) {
  return (
    <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0">
        {eyebrow && <p suppressHydrationWarning className="mb-2 flex items-center gap-2.5 text-[11.5px] font-semibold uppercase tracking-[0.2em] text-gold"><span aria-hidden className="h-px w-7 bg-gold/60" />{eyebrow}</p>}
        <h1 suppressHydrationWarning className="v2-serif text-[clamp(30px,1.4vw+18px,44px)] leading-[1.06] text-fg">{title}</h1>
        {sub && <p className="mt-1.5 text-[clamp(14px,0.2vw+12px,15px)] leading-relaxed text-fg-muted">{sub}</p>}
      </div>
      {right && <div className="shrink-0">{right}</div>}
    </header>
  );
}

export function Card({ title, action, children, className, flush }: {
  title?: ReactNode; action?: { href: string; label: string }; children: ReactNode; className?: string;
  /** no inner padding (lists that run edge to edge) */
  flush?: boolean;
}) {
  return (
    <section className={cn('v2-card flex min-w-0 flex-col overflow-hidden rounded-[22px]', className)}>
      {title && (
        <div className="flex min-h-[56px] items-center justify-between gap-3 border-b border-line px-4 py-2.5 sm:px-5 2xl:min-h-[64px] 2xl:px-6">
          <h2 className="v2-serif text-[clamp(20px,0.5vw+14px,24px)] leading-none text-fg">{title}</h2>
          {action && <TextAction href={action.href}>{action.label}</TextAction>}
        </div>
      )}
      <div className={cn('min-w-0 flex-1', flush ? '' : 'p-4 sm:p-5 2xl:p-6')}>{children}</div>
    </section>
  );
}

export function TextAction({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link href={href} className="inline-flex min-h-[36px] shrink-0 items-center gap-1 rounded-lg text-[13.5px] font-semibold text-gold transition-colors hover:text-gold-deep">
      {children}<ArrowRight aria-hidden className="h-3.5 w-3.5" />
    </Link>
  );
}

/** A headline number. The whole tile opens the page that explains it. */
export function Stat({ label, value, unit, hint, href, loading, icon }: {
  label: string; value: ReactNode; unit?: string; hint?: ReactNode; href: string; loading?: boolean; icon?: ReactNode;
}) {
  return (
    <Link href={href} className="v2-card v2-lift group relative flex min-w-0 flex-col overflow-hidden rounded-[20px] p-4 2xl:p-5">
      <span aria-hidden className="v2-gold-line absolute inset-x-6 top-0 opacity-0 transition-opacity group-hover:opacity-100" />
      <span className="flex items-center gap-2.5">
        {icon && <span aria-hidden className="v2-medallion v2-hide-sm h-8 w-8 shrink-0 rounded-lg [&>svg]:h-4 [&>svg]:w-4">{icon}</span>}
        <span className="min-w-0 flex-1 text-[13.5px] font-medium leading-tight text-fg-muted">{label}</span>
        <ArrowRight aria-hidden className="h-4 w-4 shrink-0 text-fg-subtle transition group-hover:translate-x-0.5 group-hover:text-gold" />
      </span>
      {loading ? <span className="mt-4 block h-10 w-24 animate-pulse rounded-lg bg-ink-800" /> : (
        <span className="mt-3 flex flex-wrap items-baseline gap-x-1.5 2xl:mt-4">
          <span className="v2-num text-[clamp(32px,1.3vw+20px,44px)] leading-none text-fg">{value}</span>
          {unit && <span className="text-[11.5px] font-semibold uppercase tracking-[0.12em] text-gold">{unit}</span>}
        </span>
      )}
      {hint && <span className="mt-auto block pt-3 text-[12.5px] leading-snug text-fg-subtle"><span className="block border-t border-line pt-2.5">{hint}</span></span>}
    </Link>
  );
}

export function StatRow({ children }: { children: ReactNode }) {
  return <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">{children}</div>;
}

/** The single most useful thing to do now: plain words, one button. The one navy statement card on a dashboard. */
export function NextStep({ title, body, href, action, secondary }: {
  title: ReactNode; body: ReactNode; href: string; action: string; secondary?: { href: string; label: string };
}) {
  return (
    <section aria-label="Your next step" className="v2-night v2-night-bg v2-gold-edge relative isolate overflow-hidden rounded-3xl p-5 shadow-elev-3 sm:p-6 2xl:p-8">
      <HexLattice className="pointer-events-none absolute -right-24 -top-28 -z-10" rows={7} cols={8} r={32} opacity={0.4} />
      <div className="flex flex-col gap-6 lg:flex-row lg:items-center lg:justify-between">
        <div className="min-w-0">
          <p className="text-[11.5px] font-semibold uppercase tracking-[0.2em] text-gold">Your next step</p>
          <h2 className="v2-serif mt-2 text-[clamp(24px,1vw+16px,34px)] leading-[1.15] text-fg">{title}</h2>
          <p className="mt-2 max-w-2xl text-[clamp(14px,0.2vw+12px,15px)] leading-relaxed text-fg-muted">{body}</p>
        </div>
        <div className="flex shrink-0 flex-col gap-2.5 sm:flex-row lg:flex-col xl:flex-row">
          {secondary && <Link href={secondary.href} className="inline-flex h-12 items-center justify-center rounded-xl border border-line-strong px-5 text-[14px] font-semibold text-fg transition hover:bg-white/[0.07]">{secondary.label}</Link>}
          <Link href={href} className="v2-btn-gold inline-flex h-12 items-center justify-center gap-2 whitespace-nowrap rounded-xl px-6 text-[14.5px] font-semibold">{action}<ArrowRight aria-hidden className="h-4 w-4" /></Link>
        </div>
      </div>
    </section>
  );
}

export function EmptyNote({ children }: { children: ReactNode }) {
  return <p className="px-5 py-8 text-center text-[14px] leading-relaxed text-fg-muted sm:px-6">{children}</p>;
}
