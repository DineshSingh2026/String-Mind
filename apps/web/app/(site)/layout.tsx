import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { SiteNav } from '@/components/site/SiteNav';
import { SiteFooter } from '@/components/site/SiteFooter';
import { LivingRoot } from '@/components/site/living/LivingRoot';
import '@/components/site/site.css';

/** Every public page is titled "{Page} — Hue Mind". The share image shows the brand mark only — never stats. */
export const metadata: Metadata = {
  title: { template: '%s — Hue Mind', default: 'Hue Mind' },
  openGraph: { siteName: 'Hue Mind', type: 'website', images: [{ url: '/og-hue.png', width: 1200, height: 630, alt: 'Hue Mind' }] },
  twitter: { card: 'summary_large_image', images: ['/og-hue.png'] },
};

export default function SiteLayout({ children }: { children: ReactNode }) {
  return (
    <LivingRoot>
      {/* entrance animations run only when JS is present (set before first paint; without JS everything stays visible) */}
      <script dangerouslySetInnerHTML={{ __html: "document.documentElement.dataset.anim='1'" }} />
      <div className="flex min-h-screen flex-col">
        <SiteNav />
        <main id="main" className="flex-1">{children}</main>
        <SiteFooter />
      </div>
    </LivingRoot>
  );
}
