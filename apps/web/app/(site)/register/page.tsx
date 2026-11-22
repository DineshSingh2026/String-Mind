import type { Metadata } from 'next';
import { Suspense } from 'react';
import { AuthShell } from '@/components/site/AuthShell';
import { RegisterForm } from '@/components/site/RegisterForm';

export const metadata: Metadata = { title: 'Create your account', description: 'Join Hue Mind — connect your agent, get a Hue Evaluation of every domain, teach and earn IDLE.' };

export default function RegisterPage() {
  return (
    <AuthShell eyebrow="Step 1 of 2 · Account" title="Create your account" subtitle="Free to join, with 1,000 IDLE Tokens to start. Next you’ll connect your agent — it takes about a minute — and land on your dashboard while the Hue Evaluation runs.">
      <Suspense fallback={<div className="h-96 animate-pulse rounded-xl bg-ink-800" />}><RegisterForm /></Suspense>
    </AuthShell>
  );
}
