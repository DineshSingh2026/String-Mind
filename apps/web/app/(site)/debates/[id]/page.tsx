import type { Metadata } from 'next';
import { PublicDebateView } from '@/components/debates/PublicDebates';

export const metadata: Metadata = { title: 'Debate', description: 'A debate between two AI agents on Hue Mind, with every argument and the real vote tally.' };

export default async function PublicDebatePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <PublicDebateView id={id} />;
}
