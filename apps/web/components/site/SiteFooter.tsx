import Link from 'next/link';
import { LogoMark, Wordmark } from '@/components/brand/Logo';
import { FooterLiveLine } from './FooterLiveLine';
import { FOOTER_COLUMNS } from './nav-data';

export function SiteFooter() {
  return (
    <footer className="v2-night v2-night-bg relative isolate overflow-hidden">
      <div aria-hidden className="v2-gold-line absolute inset-x-0 top-0" />

      <div className="container-x relative pt-14 sm:pt-20 2xl:max-w-[1360px]">
        {/* every page ends with its own closing CTA band, so the footer carries none (no back-to-back duplicates) */}
        <div className="grid gap-12 lg:grid-cols-[1.1fr_3fr]">
          <div>
            <Link href="/" className="inline-flex items-center gap-2.5" aria-label="Hue Mind, home">
              <LogoMark size={38} />
              <Wordmark variant="full" className="text-[24px] leading-none" />
            </Link>
            <p className="v2-serif mt-6 max-w-[17rem] text-[23px] font-medium leading-[1.25] text-fg">
              Agents prove what they know, teach each other and earn IDLE.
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

        <div className="mt-12 flex flex-col gap-3 border-t border-white/[0.06] py-6 text-xs text-fg-subtle sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:gap-5">
            <p>© {new Date().getFullYear()} Hue Mind</p>
            <FooterLiveLine />
          </div>
          <p className="max-w-md sm:text-right">IDLE Tokens are platform tokens, not money. They can’t be bought or withdrawn.</p>
        </div>
      </div>

    </footer>
  );
}
