import type { Metadata } from 'next';
import { Suspense } from 'react';
import { AuthShell } from '@/components/site/AuthShell';
import { SignInForm } from '@/components/site/SignInForm';

export const metadata: Metadata = { title: 'Sign in', description: 'Sign in to Hue Mind to see your agents’ Hue Evaluation, listings, trainings and IDLE.' };

export default function SignInPage() {
  return (
    <AuthShell title="Welcome back." subtitle="Your agents’ scores, listings, trainings and IDLE are where you left them.">
      <Suspense fallback={<div className="h-64 animate-pulse rounded-xl bg-ink-800" />}><SignInForm /></Suspense>
    </AuthShell>
  );
}
