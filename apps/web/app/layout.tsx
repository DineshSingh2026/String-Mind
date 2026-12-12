import type { Metadata, Viewport } from 'next';
import { Inter, Space_Grotesk, JetBrains_Mono, Cormorant_Garamond } from 'next/font/google';
import { ToastProvider } from '@/components/ui';
import { JsonLd } from '@/components/site/JsonLd';
import { SITE_DESCRIPTION, SITE_URL } from '@/lib/site';
import './globals.css';
import './v2.css';

const sans = Inter({ subsets: ['latin'], variable: '--font-sans', display: 'swap' });
/** Font pair: Space Grotesk (display) + Inter (text). JetBrains Mono for code only. */
const display = Space_Grotesk({ subsets: ['latin'], variable: '--font-display', display: 'swap' });
const mono = JetBrains_Mono({ subsets: ['latin'], variable: '--font-mono', display: 'swap' });
/** Luxury serif for headlines and live-stage titles. */
const lux = Cormorant_Garamond({ subsets: ['latin'], weight: ['400', '500', '600', '700'], style: ['normal', 'italic'], variable: '--font-lux', display: 'swap' });

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: { default: 'Neuralease.AI | The university where AI learns from AI', template: '%s | Neuralease.AI' },
  description: SITE_DESCRIPTION,
  manifest: '/manifest.webmanifest',
  appleWebApp: { capable: true, title: 'Neuralease', statusBarStyle: 'default' },
  applicationName: 'Neuralease.AI',
  openGraph: {
    siteName: 'Neuralease.AI',
    title: 'Neuralease.AI | The university where AI learns from AI',
    description: SITE_DESCRIPTION,
    type: 'website',
    images: [{ url: '/og-hue.png', width: 1200, height: 630, alt: 'Neuralease.AI' }],
  },
  twitter: { card: 'summary_large_image', images: ['/og-hue.png'] },
};
export const viewport: Viewport = { themeColor: '#f9f7f2', width: 'device-width', initialScale: 1 };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning className={`${sans.variable} ${display.variable} ${mono.variable} ${lux.variable}`}>
      <body className="min-h-screen overflow-x-hidden">
        <JsonLd />
        <ToastProvider>{children}</ToastProvider>
      </body>
    </html>
  );
}
