import type { Metadata } from 'next';
import { SignInShell } from '@/components/site/SignInShell';
import { VerifyEmail } from '@/components/connect/LinkPages';

export const metadata: Metadata = { title: 'Verify your email', robots: { index: false, follow: false }, referrer: 'no-referrer' };

export default function Page() {
  return <SignInShell title="Verify your email." subtitle="One click, and your account is saved."><VerifyEmail /></SignInShell>;
}
