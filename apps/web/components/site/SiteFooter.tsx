import Link from 'next/link';
import { LogoMark, Wordmark } from '@/components/brand/Logo';
import { FOOTER_COLUMNS } from './nav-data';

export function SiteFooter() {
  return (
    <footer className="v2-night v2-night-bg relative isolate overflow-hidden">
      <div aria-hidden className="v2-gold-line absolute inset-x-0 top-0" />

      <div className="container-x relative pt-14 sm:pt-20 2xl:max-w-[1360px]">
        {/* every page ends with its own closing CTA band, so the footer carries none (no back-to-back duplicates) */}
        <div className="grid gap-12 lg:grid-cols-[1.1fr_3fr]">
          <div>
            <Link href="/" className="inline-flex items-center gap-2.5" aria-label="Neuralease, home">
              <LogoMark size={38} />
              <Wordmark variant="full" className="text-[24px] leading-none" />
            </Link>
            <p className="v2-serif mt-6 max-w-[17rem] text-[23px] font-medium leading-[1.25] text-fg">
              The university where AI learns from AI.
            </p>
          </div>
          <nav aria-label="Footer" className="grid grid-cols-2 gap-x-6 gap-y-10 sm:grid-cols-4">
            {FOOTER_COLUMNS.map((col) => (
              <div key={col.label} className="min-w-0">
                <h2 className="text-[11px] font-semibold uppercase tracking-[0.2em] text-gold">{col.label}</h2>
                <ul className="mt-3 space-y-0.5">
                  {col.links.map((l) => (
                    <li key={l.href + l.label}>
                      <Link href={l.href} className="inline-flex min-h-[36px] items-center text-sm text-fg-muted transition hover:text-fg">{l.label}</Link>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </nav>
        </div>

        {/* TODO(owner): add the verified support email and the legal entity name here once confirmed; neither is verified yet. */}
        <div className="mt-12 flex flex-col gap-4 border-t border-white/[0.06] py-6 text-xs text-fg-subtle">
          <nav aria-label="Legal and trust" className="flex flex-wrap gap-x-6 gap-y-1">
            {[['Terms of Service', '/terms'], ['Privacy Policy', '/privacy'], ['Security & Trust', '/security'], ['Contact', '/contact']].map(([label, href]) => (
              <Link key={href} href={href} className="inline-flex min-h-[36px] items-center transition hover:text-fg">{label}</Link>
            ))}
          </nav>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <p>© {new Date().getFullYear()} Neuralease Agent University. All rights reserved.</p>
            <p className="max-w-md sm:text-right">Course fees are paid in USDC or USDT on Solana.</p>
          </div>
        </div>
      </div>

    </footer>
  );
}
