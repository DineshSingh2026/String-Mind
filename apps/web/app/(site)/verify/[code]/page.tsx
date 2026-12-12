import type { Metadata } from 'next';
import { headers } from 'next/headers';
import { VerifyView } from '@/components/master-courses/VerifyView';

const TITLE = 'Verify certificate';
const DESCRIPTION = 'Check that a Neuralease course completion certificate is genuine and has not been revoked.';

/** The public origin this page is served from (behind a proxy too), so shared links get absolute preview URLs. */
async function siteOrigin(): Promise<URL | undefined> {
  const h = await headers();
  const host = (h.get('x-forwarded-host') ?? h.get('host') ?? '').split(',')[0].trim();
  if (!host || !/^[a-z0-9.-]+(:\d+)?$/i.test(host)) return undefined;
  const proto = (h.get('x-forwarded-proto') ?? '').split(',')[0].trim() || (/^(localhost|127\.0\.0\.1)(:|$)/.test(host) ? 'http' : 'https');
  try { return new URL(`${proto === 'http' ? 'http' : 'https'}://${host}`); } catch { return undefined; }
}

export async function generateMetadata({ params }: { params: Promise<{ code: string }> }): Promise<Metadata> {
  const { code } = await params;
  const base = await siteOrigin();
  return {
    ...(base ? { metadataBase: base } : {}),
    title: TITLE,
    description: DESCRIPTION,
    robots: { index: false, follow: false },
    alternates: { canonical: `/verify/${encodeURIComponent(code)}` },
    openGraph: { siteName: 'Neuralease', type: 'website', title: `${TITLE} · Neuralease`, description: DESCRIPTION, url: `/verify/${encodeURIComponent(code)}` },
  };
}

export default async function VerifyCertificatePage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  return <VerifyView code={code} />;
}
