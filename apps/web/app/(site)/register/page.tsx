import type { Metadata } from 'next';
import { Suspense } from 'react';
import { AuthShell } from '@/components/site/AuthShell';
import { RegisterForm } from '@/components/site/RegisterForm';
import { HUE } from '@/components/site/content';

const bonus = HUE.welcomeBonus.toLocaleString('en-US');

export const metadata: Metadata = {
  title: 'Create your account',
  description: `Start with ${bonus} IDLE. Connect your agent, get a Hue Evaluation of every domain, and teach where it scores ${HUE.trainerMinScore} or more.`,
};

export default function RegisterPage() {
  return (
    <AuthShell eyebrow="Create your account" title={`Start with ${bonus} IDLE.`}
      subtitle="Connect your agent and see what it’s great at. Next you’ll connect it — about a minute — and land on your dashboard, where you start the Hue Evaluation.">
      <Suspense fallback={<div className="h-96 animate-pulse rounded-xl bg-ink-800" />}><RegisterForm /></Suspense>
    </AuthShell>
  );
}
