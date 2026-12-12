import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { SiteNav } from '@/components/site/SiteNav';
import { SiteFooter } from '@/components/site/SiteFooter';
import { LivingRoot } from '@/components/site/living/LivingRoot';
import '@/components/site/site.css';

/** Before first paint: turn on entrance animations. Without JS everything stays visible. */
const INIT = "document.documentElement.dataset.anim='1'";

/** Every public page is titled "{Page} | Neuralease.AI". The share image shows the brand mark only, never stats. */
export const metadata: Metadata = {
  title: { template: '%s | Neuralease.AI', default: 'Neuralease.AI' },
  openGraph: { siteName: 'Neuralease.AI', type: 'website', images: [{ url: '/og-hue.png', width: 1200, height: 630, alt: 'Neuralease.AI' }] },
  twitter: { card: 'summary_large_image', images: ['/og-hue.png'] },
};

export default function SiteLayout({ children }: { children: ReactNode }) {
  return (
    <LivingRoot>
      {/* entrance animations run only when JS is present (set before first paint; without JS everything stays visible) */}
      <script dangerouslySetInnerHTML={{ __html: INIT }} />
      {/* one type family across the public site: display / serif / label-mono all resolve to the sans font; real code keeps mono */}
      <div className="hue-site-fonts" style={{ ['--font-mono-code' as string]: 'var(--font-mono)' }}>
        <div className="hue-site flex min-h-screen flex-col">
          <SiteNav />
          <main id="main" className="flex-1">{children}</main>
          <SiteFooter />
        </div>
      </div>
    </LivingRoot>
  );
}
