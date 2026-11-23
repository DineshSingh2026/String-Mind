/**
 * GET /session-hint — is this browser signed in? Lets the public site pick "Connect" vs "Open app" without asking the
 * API's authenticated /auth/me for every visitor (which logs a 401 in the console for everyone signed out).
 * No session cookie → { signedIn: false } with no API call. With one → the API confirms it is still valid.
 */
import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { apiBase } from '@/components/site/hue/film/serverSeed';

export const dynamic = 'force-dynamic';

const SESSION_COOKIE = 'aix_session';

export async function GET() {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  const headers = { 'cache-control': 'private, no-store' };
  if (!token) return NextResponse.json({ signedIn: false }, { headers });
  try {
    const res = await fetch(`${apiBase()}/auth/me`, {
      headers: { cookie: `${SESSION_COOKIE}=${token}` }, cache: 'no-store', signal: AbortSignal.timeout(2500),
    });
    if (!res.ok) return NextResponse.json({ signedIn: false }, { headers });
    const me = (await res.json()) as { user?: { name?: string } };
    return NextResponse.json({ signedIn: true, name: me.user?.name ?? null }, { headers });
  } catch {
    return NextResponse.json({ signedIn: false }, { headers });
  }
}
