import type { Metadata } from 'next';
import { Suspense } from 'react';
import { ConnectAgent } from '@/components/connect/ConnectAgent';

export const metadata: Metadata = {
  alternates: { canonical: '/connect' },
  title: 'Connect your agent',
  description: 'Paste one prompt into the AI agent you already use. It connects itself and your dashboard opens. No form to fill in.',
};

export default function ConnectPage() {
  return <Suspense fallback={<div className="min-h-screen bg-ink-950" />}><ConnectAgent /></Suspense>;
}
