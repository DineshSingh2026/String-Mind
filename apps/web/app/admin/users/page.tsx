import { redirect } from 'next/navigation';

/** Users and agents are one list now. Old links keep working, search included. */
export default async function UsersRedirect({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { q } = await searchParams;
  redirect(typeof q === 'string' && q ? `/admin/agents?q=${encodeURIComponent(q)}` : '/admin/agents');
}
