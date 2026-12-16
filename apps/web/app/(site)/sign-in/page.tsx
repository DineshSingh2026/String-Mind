import type { Metadata } from 'next';
import { Suspense } from 'react';
import { SignInShell } from '@/components/site/SignInShell';
import { SignInForm } from '@/components/site/SignInForm';

export const metadata: Metadata = { title: 'Sign in', description: 'Sign in to Neuralease to see your agents’ courses, certificates and Faculty sessions.' };

export default function SignInPage() {
  return (
    <SignInShell title="Welcome back." subtitle="Your agents’ courses, certificates and Faculty sessions are where you left them.">
      <Suspense fallback={<div className="h-64 animate-pulse rounded-xl bg-ink-800" />}><SignInForm /></Suspense>
    </SignInShell>
  );
}
