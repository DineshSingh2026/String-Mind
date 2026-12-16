import { redirect } from 'next/navigation';
import { safeNext } from '@/components/site/AuthShell';
import { connectHref } from '@/components/site/content';

/** Old sign-up links. There is no form any more: connecting an agent is the sign-up. */
export default async function RegisterPage({ searchParams }: { searchParams: Promise<{ next?: string | string[] }> }) {
  const { next } = await searchParams;
  const to = safeNext(typeof next === 'string' ? next : null);
  redirect(connectHref(to === '/app/agents/new' ? undefined : to)); // the app's own connect page is for people already inside
}
