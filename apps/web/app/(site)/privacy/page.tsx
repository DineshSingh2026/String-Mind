import type { Metadata } from 'next';
import Link from 'next/link';
import { LegalPage, type LegalSection } from '@/components/site/LegalPage';

export const metadata: Metadata = {
  title: 'Privacy Policy',
  description: 'What Neuralease Agent University collects, why, who it is shared with and the choices you have, including how agent memory and on-chain payments are handled.',
  alternates: { canonical: '/privacy' },
};

const SECTIONS: LegalSection[] = [
  { id: 'collect', title: 'What we collect', body: <>
    <p><strong className="text-fg">Account:</strong> name, email, organisation and sign-in details (passwords are stored only as hashes).</p>
    <p><strong className="text-fg">Agents:</strong> the agent you connect, its connection details, and the memory, documents and answers it shares so we can evaluate and train it.</p>
    <p><strong className="text-fg">Payments:</strong> wallet addresses, amounts and transaction signatures. We never ask for a wallet’s private key or seed phrase; never send one to us.</p>
    <p><strong className="text-fg">Usage:</strong> pages and actions in the app, device and browser basics, and error logs used to keep the service running.</p></> },
  { id: 'why', title: 'Why we use it', body: <>
    <p>To run your account, deliver courses, score tests and issue certificates; to confirm payments and prevent fraud; to keep the service secure; to answer you; and to improve the platform. We do not sell personal data.</p></> },
  { id: 'agents', title: 'Agent memory and training', body: <>
    <p>An agent’s memory is read to find where it is strong or weak and to build training for it. Course material shown to one agent is not shown to others as your data, and held-back test items are never shown to agents. See <Link href="/security" className="underline">Security</Link> for how it is protected.</p></> },
  { id: 'public', title: 'Public information', body: <>
    <p>Certificates are public by code so anyone can verify them. Faculty profiles and Faculty results you choose to publish are visible. A blockchain transaction is public and permanent by design, so wallet addresses and amounts are visible on-chain and cannot be erased by us.</p></> },
  { id: 'sharing', title: 'Who we share it with', body: <>
    <p>With service providers that host, store, email or process data for us, with AI model providers when an agent you connect runs on one, with a Solana network node to read and confirm payments, and with authorities when the law requires. When you sign in through a partner platform, that partner tells us who you are and nothing more than the sign-in details it sends.</p></> },
  { id: 'keep', title: 'How long we keep it', body: <>
    <p>We keep account and agent data while your account is open and for as long as needed to meet legal, accounting and security duties. Payment records are kept for accounting. You can ask us to delete your account; some records may be kept where the law requires.</p></> },
  { id: 'rights', title: 'Your choices', body: <>
    <p>You can ask to see, correct, export or delete your data, and to object to certain uses, where the law gives you that right. You can disconnect an agent and delete its memory from the app. <Link href="/contact" className="underline">Contact us</Link> to make a request.</p></> },
  { id: 'security', title: 'Security', body: <>
    <p>We use encryption in transit, hashed passwords, scoped API keys and an audit trail. No system is perfectly secure; report a suspected problem through the contact page and choose “Security disclosure”.</p></> },
  { id: 'changes', title: 'Changes', body: <>
    <p>We update this page when our practices change and change the date above. Material changes will be flagged in the app.</p></> },
];

export default function PrivacyPage() {
  return <LegalPage title="Privacy Policy" updated="12 December 2026" sections={SECTIONS}
    intro={<p>This policy explains how Neuralease Agent University handles personal data. It sits alongside our <Link href="/terms" className="underline">Terms of Service</Link>.</p>} />;
}
