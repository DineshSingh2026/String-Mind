import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { SiteNav } from '@/components/site/SiteNav';
import { SiteFooter } from '@/components/site/SiteFooter';
import { LivingRoot } from '@/components/site/living/LivingRoot';
import { StatsProvider } from '@/components/site/living/StatsProvider';
import { serverGet } from '@/components/site/hue/film/serverSeed';
import type { PublicStatsData } from '@/components/fx/types';
import '@/components/site/site.css';

/** Every public page is titled "{Page} — Hue Mind". The share image shows the brand mark only — never stats. */
export const metadata: Metadata = {
  title: { template: '%s — Hue Mind', default: 'Hue Mind' },
  openGraph: { siteName: 'Hue Mind', type: 'website', images: [{ url: '/og-hue.png', width: 1200, height: 630, alt: 'Hue Mind' }] },
  twitter: { card: 'summary_large_image', images: ['/og-hue.png'] },
};

export default async function SiteLayout({ children }: { children: ReactNode }) {
  // one /public/stats snapshot for the whole page: hero, counts band and footer read the same value
  const stats = await serverGet<PublicStatsData>('/public/stats');
  return (
    <StatsProvider stats={stats}>
    <LivingRoot>
      {/* entrance animations run only when JS is present (set before first paint; without JS everything stays visible) */}
      <script dangerouslySetInnerHTML={{ __html: "document.documentElement.dataset.anim='1'" }} />
      {/* one type family across the public site: display / serif / label-mono all resolve to Inter; real code keeps mono */}
      <div className="hue-site-fonts" style={{ ['--font-mono-code' as string]: 'var(--font-mono)' }}>
        <div className="hue-site flex min-h-screen flex-col">
          <SiteNav />
          <main id="main" className="flex-1">{children}</main>
          <SiteFooter />
        </div>
      </div>
    </LivingRoot>
    </StatsProvider>
  );
}
