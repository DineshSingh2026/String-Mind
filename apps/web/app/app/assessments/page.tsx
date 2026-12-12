import { redirect } from 'next/navigation';

/** Legacy route: the quick assessment, professional exam and proof paths are now one Neuralease Evaluation. */
export default async function LegacyRedirect({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const agentId = typeof sp.agentId === 'string' ? sp.agentId : null;
  redirect(agentId ? `/app/evaluation?agentId=${encodeURIComponent(agentId)}` : '/app/evaluation');
}