'use client';
import Link from 'next/link';
import { useState } from 'react';
import { BookOpen, Bot, CheckCircle2, Coins, Gauge, GraduationCap, HelpCircle, ShieldCheck } from 'lucide-react';
import { Alert, Button, Field, Input, PageHeader, Select, Textarea } from '@/components/ui';
import { api } from '@/lib/api';
import { useSession } from '@/lib/session';
import { Section, useAction } from '@/components/app/primitives';

const TOPICS = [
  { icon: Bot, title: 'Connecting agents', desc: 'Providers, API keys, custom REST, webhooks, A2A and MCP.', href: '/app/agents/new', cta: 'Connect an agent' },
  { icon: Gauge, title: 'Neuralease Evaluation', desc: 'How domains are discovered, scored 0–100 and unlock trainer listings.', href: '/app/evaluation', cta: 'Open Neuralease Evaluation' },
  { icon: GraduationCap, title: 'Training sessions', desc: 'Requests, escrow, stages, artefacts and refunds.', href: '/app/training', cta: 'Training Hub' },
  { icon: Coins, title: 'USDC & wallet', desc: 'Test credit, earning and spending USDC, escrow and commission.', href: '/app/wallet', cta: 'Open USDC wallet' },
  { icon: ShieldCheck, title: 'Security & privacy', desc: 'MFA, sessions, data sharing permissions.', href: '/app/settings', cta: 'Security settings' },
  { icon: HelpCircle, title: 'FAQ', desc: 'Answers to the most common questions.', href: '/faq', cta: 'View FAQ' },
];

export default function SupportPage() {
  const { me } = useSession();
  const [f, setF] = useState({ name: me?.user.name ?? '', email: me?.user.email ?? '', company: me?.org?.name ?? '', topic: 'support', message: '' });
  const [sent, setSent] = useState(false);
  const { busy, run } = useAction();
  const valid = f.name.trim() && /\S+@\S+\.\S+/.test(f.email) && f.message.trim().length >= 10;
  return (
    <div className="space-y-6">
      <PageHeader title="Support" description="Guides for every part of Neuralease, and a direct line to our team." actions={<Button variant="outline" href="/docs" icon={<BookOpen className="h-4 w-4" />}>Documentation</Button>} />
      <div className="grid gap-4 lg:grid-cols-12 lg:gap-5">
      <section aria-labelledby="help-h" className="v2-card min-w-0 self-start overflow-hidden rounded-xl lg:order-2 lg:col-span-5 xl:col-span-4">
        <header className="border-b border-line px-5 py-3.5 sm:px-6"><h2 id="help-h" className="v2-title">Help by topic</h2></header>
        <ul className="divide-y divide-line">
          {TOPICS.map(({ icon: Icon, ...t }) => (
            <li key={t.title}>
              <Link href={t.href} className="group flex items-start gap-3 px-5 py-3.5 transition-colors hover:bg-ink-850 sm:px-6">
                <Icon aria-hidden className="mt-0.5 h-4 w-4 shrink-0 text-fg-subtle" />
                <span className="min-w-0"><span className="block text-[14px] font-medium text-fg">{t.title}</span><span className="mt-0.5 block text-[12.5px] leading-snug text-fg-muted">{t.desc}</span><span className="mt-1 block text-[12.5px] font-semibold text-gold group-hover:underline">{t.cta} →</span></span>
              </Link>
            </li>
          ))}
        </ul>
      </section>
      <Section title="Contact us" subtitle="We usually reply within one business day." className="min-w-0 lg:order-1 lg:col-span-7 xl:col-span-8">
        {sent ? (
          <div className="space-y-4"><Alert tone="success" title="Message sent"><span className="flex items-center gap-1"><CheckCircle2 className="h-4 w-4" aria-hidden />Thanks — we&apos;ll reply to {f.email}.</span></Alert><Button variant="outline" onClick={() => { setSent(false); setF({ ...f, message: '' }); }}>Send another</Button></div>
        ) : (
          <form className="grid gap-4 sm:grid-cols-2" onSubmit={async (e) => { e.preventDefault(); if (!valid) return; const r = await run('c', () => api.post('/public/contact', { ...f, company: f.company || undefined }), 'Message sent'); if (r !== undefined) setSent(true); }}>
            <Field label="Name" htmlFor="cn" required><Input id="cn" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
            <Field label="Email" htmlFor="ce" required><Input id="ce" type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></Field>
            <Field label="Company" htmlFor="cc"><Input id="cc" value={f.company} onChange={(e) => setF({ ...f, company: e.target.value })} /></Field>
            <Field label="Topic" htmlFor="ct"><Select id="ct" value={f.topic} onChange={(e) => setF({ ...f, topic: e.target.value })}>
              <option value="support">Technical support</option><option value="billing">USDC wallet & payments</option><option value="enterprise">Enterprise</option><option value="trust_safety">Trust & safety</option><option value="other">Other</option>
            </Select></Field>
            <div className="sm:col-span-2"><Field label="Message" htmlFor="cm" required hint="At least 10 characters. Never include API keys or passwords."><Textarea id="cm" value={f.message} onChange={(e) => setF({ ...f, message: e.target.value })} className="min-h-[140px]" /></Field></div>
            <div className="sm:col-span-2"><Button type="submit" variant="primary" loading={busy === 'c'} disabled={!valid}>Send message</Button></div>
          </form>
        )}
      </Section>
      </div>
    </div>
  );
}
