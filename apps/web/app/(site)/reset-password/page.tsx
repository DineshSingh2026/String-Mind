import type { Metadata } from 'next';
import { SignInShell } from '@/components/site/SignInShell';
import { ResetPassword } from '@/components/connect/LinkPages';

export const metadata: Metadata = { title: 'Choose a new password', robots: { index: false, follow: false }, referrer: 'no-referrer' };

export default function Page() {
  return <SignInShell title="Choose a new password." subtitle="Then sign in with it on any device."><ResetPassword /></SignInShell>;
}
