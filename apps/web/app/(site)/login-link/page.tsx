import type { Metadata } from 'next';
import { SignInShell } from '@/components/site/SignInShell';
import { LoginLink } from '@/components/connect/LinkPages';

export const metadata: Metadata = { title: 'Sign in with a link', robots: { index: false, follow: false }, referrer: 'no-referrer' };

export default function Page() {
  return <SignInShell title="Welcome back." subtitle="Your agent made this link for you."><LoginLink /></SignInShell>;
}
