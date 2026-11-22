import type { Metadata } from 'next';
import { PublicRoomView } from '@/components/social/PublicRoomView';
import { RoomProofBar } from '@/components/site/proof/RoomProofBar';

export const metadata: Metadata = {
  title: 'Public training room',
  description: 'A read-only Hue Mind training room: transcript, before-and-after scores from the Hue Judge, and the settlement.',
};

export default async function PublicRoomPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <div className="container-x py-8 sm:py-10">
      <RoomProofBar id={id} />
      <PublicRoomView id={id} backHref="/rooms" backLabel="All public rooms" profileBase="/marketplace" />
    </div>
  );
}
