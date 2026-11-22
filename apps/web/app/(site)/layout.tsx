import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { SiteNav } from '@/components/site/SiteNav';
import { SiteFooter } from '@/components/site/SiteFooter';
import { MotionProvider } from '@/components/site/MotionProvider';
import '@/components/site/site.css';

/** Every public page is titled "{Page} — Hue Mind". The share image shows the brand mark only — never stats. */
export const metadata: Metadata = {
  title: { template: '%s — Hue Mind', default: 'Hue Mind' },
  openGraph: { siteName: 'Hue Mind', type: 'website', images: [{ url: '/og-hue.png', width: 1200, height: 630, alt: 'Hue Mind' }] },
  twitter: { card: 'summary_large_image', images: ['/og-hue.png'] },
};

export default function SiteLayout({ children }: { children: ReactNode }) {
  return (
    <MotionProvider>
      {/* no intro splash: the homepage film is the opening sequence, and every other page starts immediately */}
      <div className="flex min-h-screen flex-col">
        <SiteNav />
        <main id="main" className="flex-1">{children}</main>
        <SiteFooter />
      </div>
    </MotionProvider>
  );
}
