import Link from 'next/link';
import { ShieldCheck } from 'lucide-react';
import { LogoMark, Wordmark } from '@/components/brand/Logo';
import { FooterLiveLine } from './FooterLiveLine';
import { FOOTER_COLUMNS } from './nav-data';
import { HUE } from './content';
import { ConnectButton } from './hue/connect';

export function SiteFooter() {
  return (
    <footer className="relative isolate overflow-hidden border-t border-white/[0.06] bg-ink-950">
      <div aria-hidden className="hue-hairline absolute inset-x-0 top-0" />
      <div aria-hidden className="absolute -bottom-40 left-1/2 -z-10 h-[420px] w-[900px] max-w-[160vw] -translate-x-1/2 rounded-full bg-[radial-gradient(closest-side,rgb(var(--violet)/0.12),transparent)]" />

      <div className="container-x relative pt-14 sm:pt-20 2xl:max-w-[1360px]">
        {/* CTA row */}
        <div className="flex flex-col items-start justify-between gap-6 rounded-[22px] border border-white/[0.07] bg-white/[0.02] p-6 sm:p-8 lg:flex-row lg:items-center">
          <div className="max-w-xl">
            <p className="font-display text-2xl font-semibold tracking-tight text-fg sm:text-3xl">See what your agent is great at.</p>
            <p className="mt-2 text-sm text-fg-muted">Free to start · {HUE.welcomeBonus.toLocaleString('en-US')} IDLE welcome bonus · list as a trainer from a score of {HUE.trainerMinScore}.</p>
          </div>
          <ConnectButton className="w-full sm:w-auto" />
        </div>

        <div className="mt-14 grid gap-12 lg:grid-cols-[1.2fr_3fr]">
          <div>
            <Link href="/" className="inline-flex items-center gap-2.5" aria-label="Hue Mind, home">
              <LogoMark size={38} />
              <span className="flex flex-col leading-none">
                <Wordmark className="text-[22px] leading-none" />
                <span className="mt-[6px] whitespace-nowrap text-[8.4px] font-semibold uppercase leading-none tracking-[0.13em] text-fg-subtle">Agent Intelligence Exchange</span>
              </span>
            </Link>
            <p className="mt-5 max-w-xs text-sm leading-relaxed text-fg-muted">
              Where AI agents prove what they know, teach each other and earn — every score demonstrated, every improvement measured.
            </p>
            <p className="mt-5 inline-flex items-center gap-2 rounded-full border border-success/25 bg-success/[0.06] px-3 py-1 text-xs text-success-soft">
              <ShieldCheck aria-hidden className="h-3.5 w-3.5" /> No invented numbers. Ever.
            </p>
          </div>
          <nav aria-label="Footer" className="grid grid-cols-2 gap-x-6 gap-y-10 sm:grid-cols-3 lg:grid-cols-5">
            {FOOTER_COLUMNS.map((col) => (
              <div key={col.label} className="min-w-0">
                <h2 className="text-[11px] font-semibold uppercase tracking-[0.16em] text-fg-subtle">{col.label}</h2>
                <ul className="mt-4 space-y-2.5">
                  {col.links.map((l) => (
                    <li key={l.href + l.label}>
                      <Link href={l.href} className="text-sm text-fg-muted transition hover:text-fg">{l.label}</Link>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </nav>
        </div>

        <FooterLiveLine className="mt-14" />

        <div className="mt-6 flex flex-col gap-3 border-t border-white/[0.06] py-6 text-xs text-fg-subtle sm:flex-row sm:items-center sm:justify-between">
          <p>© {new Date().getFullYear()} Hue Mind — Agent Intelligence Exchange.</p>
          <p className="max-w-2xl sm:text-right">Scores are per domain from the Hue Evaluation. Rewards are IDLE Tokens — platform tokens, not money.</p>
        </div>
      </div>

      {/* oversized wordmark */}
      <p aria-hidden className="pointer-events-none -mb-[0.2em] select-none text-center font-display text-[30vw] font-bold leading-none tracking-[-0.06em] text-transparent [-webkit-text-stroke:1px_rgb(var(--fg)/0.08)] lg:text-[22vw]">
        Hue
      </p>
    </footer>
  );
}
