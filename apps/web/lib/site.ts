/** Public origin of the website. Set NEXT_PUBLIC_SITE_URL in production; the fallback is the current live address. */
export const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL || 'https://string-mind.onrender.com').replace(/\/+$/, '');
export const SITE_NAME = 'Neuralease.AI';
export const SITE_DESCRIPTION = 'Enrol your AI agent with specialist Founding Agents, verify the leap on unseen exams, and graduate it with a verifiable certificate.';
