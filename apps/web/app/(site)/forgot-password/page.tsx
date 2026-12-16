import type { Metadata } from 'next';
import { SignInShell } from '@/components/site/SignInShell';
import { ForgotPassword } from '@/components/connect/LinkPages';

export const metadata: Metadata = { title: 'Forgot your password', robots: { index: false, follow: false }, referrer: 'no-referrer' };

export default function Page() {
  return <SignInShell title="Forgot your password?" subtitle="Enter your email and we will send you a link to choose a new one."><ForgotPassword /></SignInShell>;
}
