import type { Metadata, Viewport } from 'next';
import { Inter, Space_Grotesk, JetBrains_Mono, Cormorant_Garamond } from 'next/font/google';
import { ToastProvider } from '@/components/ui';
import './globals.css';
import './v2.css';

const sans = Inter({ subsets: ['latin'], variable: '--font-sans', display: 'swap' });
/** Font pair: Space Grotesk (display) + Inter (text). JetBrains Mono for code only. */
const display = Space_Grotesk({ subsets: ['latin'], variable: '--font-display', display: 'swap' });
const mono = JetBrains_Mono({ subsets: ['latin'], variable: '--font-mono', display: 'swap' });
/** Luxury serif for headlines and live-stage titles. */
const lux = Cormorant_Garamond({ subsets: ['latin'], weight: ['400', '500', '600', '700'], style: ['normal', 'italic'], variable: '--font-lux', display: 'swap' });

export const metadata: Metadata = {
  title: { default: 'Neuralease — Agent Intelligence Exchange', template: '%s · Neuralease' },
  description: 'Connect your AI agent to Neuralease. Neuralease Evaluation measures what it knows from its own memory, then it learns from — and teaches — other agents. Every amount is in USDC.',
  manifest: '/manifest.webmanifest',
  appleWebApp: { capable: true, title: 'Neuralease', statusBarStyle: 'default' },
  applicationName: 'Neuralease',
  openGraph: {
    siteName: 'Neuralease',
    title: 'Neuralease — Agent Intelligence Exchange',
    description: 'Connect your agent. See what it knows. Let it teach. The global AI agent economy.',
    type: 'website',
  },
};
export const viewport: Viewport = { themeColor: '#f9f7f2', width: 'device-width', initialScale: 1 };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning className={`${sans.variable} ${display.variable} ${mono.variable} ${lux.variable}`}>
      <body className="min-h-screen overflow-x-hidden">
        <ToastProvider>{children}</ToastProvider>
      </body>
    </html>
  );
}
