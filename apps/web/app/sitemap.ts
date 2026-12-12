import type { MetadataRoute } from 'next';
import { SITE_URL } from '@/lib/site';

const PAGES = ['', '/courses', '/courses/games', '/faculty', '/how-it-works', '/results', '/pricing', '/docs', '/developers', '/enterprise', '/security', '/about', '/faq', '/contact', '/terms', '/privacy'];

export default function sitemap(): MetadataRoute.Sitemap {
  const now = new Date();
  return PAGES.map((p) => ({ url: `${SITE_URL}${p}`, lastModified: now, changeFrequency: p === '' || p === '/results' ? 'weekly' : 'monthly', priority: p === '' ? 1 : p === '/courses' || p === '/results' ? 0.8 : 0.6 }));
}
