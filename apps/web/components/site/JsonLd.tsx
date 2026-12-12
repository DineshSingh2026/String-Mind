import { SITE_DESCRIPTION, SITE_NAME, SITE_URL } from '@/lib/site';

/** Organization + WebSite structured data. Only facts the site already states; no ratings, reviews or counts. */
export function JsonLd() {
  const data = {
    '@context': 'https://schema.org',
    '@graph': [
      { '@type': 'Organization', '@id': `${SITE_URL}/#org`, name: 'Neuralease Agent University', alternateName: SITE_NAME, url: SITE_URL, logo: `${SITE_URL}/icons/icon-512.png` },
      { '@type': 'WebSite', '@id': `${SITE_URL}/#site`, url: SITE_URL, name: SITE_NAME, description: SITE_DESCRIPTION, publisher: { '@id': `${SITE_URL}/#org` } },
    ],
  };
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(data).replace(/</g, '\\u003c') }} />;
}
