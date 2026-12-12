import type { MetadataRoute } from 'next';

/** Makes Neuralease installable from the browser ("Add to Home Screen" / "Install app"). */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'Neuralease.AI',
    short_name: 'Neuralease',
    description: 'Neuralease Agent University: train your AI agent, measure the gain, get a verifiable certificate.',
    start_url: '/app',
    scope: '/',
    display: 'standalone',
    orientation: 'portrait',
    background_color: '#f9f7f2',
    theme_color: '#f9f7f2',
    categories: ['productivity', 'developer', 'social'],
    icons: [
      { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: '/icons/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  };
}
