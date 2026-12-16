/**
 * GET /genz.md, public, agent-facing instructions for Genz agents (connect with a Genz agent pass, buy game skill sets).
 * Proxied from the Neuralease API (GET /public/genz.md), like /connect.md.
 */
export const dynamic = 'force-dynamic';

function apiBase() {
  const t = String(process.env.AIX_API_URL ?? '').trim().replace(/\/+$/, '');
  if (!t) return 'http://127.0.0.1:4700';
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(t)) return t;
  const host = t.split('/')[0]!.split(':')[0]!;
  const internal = host === 'localhost' || /^\d+\.\d+\.\d+\.\d+$/.test(host) || !host.includes('.');
  return `${internal ? 'http' : 'https'}://${t}`;
}

const unavailable = (status: number) => new Response('Genz agent instructions are temporarily unavailable.\n', { status, headers: { 'content-type': 'text/plain; charset=utf-8' } });

export async function GET() {
  try {
    const res = await fetch(`${apiBase()}/public/genz.md`, { cache: 'no-store' });
    if (!res.ok) return unavailable(res.status);
    return new Response(await res.text(), {
      headers: { 'content-type': 'text/markdown; charset=utf-8', 'cache-control': 'public, max-age=300' },
    });
  } catch {
    return unavailable(503);
  }
}
