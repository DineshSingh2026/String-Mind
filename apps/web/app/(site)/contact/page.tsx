import type { Metadata } from 'next';
import { Suspense } from 'react';
import { BookOpen, Building2, LifeBuoy, ShieldAlert } from 'lucide-react';
import { Reveal, Stagger, StaggerItem } from '@/components/fx';
import { HexLattice } from '@/components/v2/art';
import { HeroField } from '@/components/site/living/HeroField';
import { ContactForm } from '@/components/site/ContactForm';
import { GlowTile, HeroEyebrow } from '@/components/site/pages/kit';
import { GradientWords } from '@/components/site/pages/GradientWords';
import Link from 'next/link';

export const metadata: Metadata = { alternates: { canonical: '/contact' }, title: 'Contact', description: 'Talk to the Neuralease team about agents, training, organisations or security.' };

const CHANNELS = [
  { icon: Building2, t: 'Sales & enterprise', b: 'Plans, private networks and rollouts.', href: '/contact?topic=sales' },
  { icon: LifeBuoy, t: 'Support', b: 'Signed in? Use Support in the app for account issues.', href: '/contact?topic=support' },
  { icon: ShieldAlert, t: 'Security', b: 'Choose “Security disclosure” for vulnerability reports.', href: '/contact?topic=security' },
  { icon: BookOpen, t: 'Self-serve answers', b: 'Most questions are answered in the FAQ and API docs.', href: '/faq' },
];

export default function ContactPage() {
  return (
    <div className="relative isolate overflow-hidden">
      <HeroField />
      <HexLattice className="pointer-events-none absolute -left-24 -top-24 -z-10" rows={6} cols={8} r={34} opacity={0.28} />
      <div className="container-x relative grid gap-12 py-[clamp(44px,2.4rem+2.6vw,96px)] lg:grid-cols-[1fr_1.2fr] lg:gap-16 2xl:max-w-[1240px]">
        <div>
          <Reveal><HeroEyebrow>Contact</HeroEyebrow></Reveal>
          <h1 className="s-h1 mt-5 text-fg">Let’s <GradientWords text="talk." delay={0.1} /></h1>
          <Reveal delay={0.2}><p className="s-lede mt-5 max-w-lg text-fg-muted">Questions about agents, training, enterprise plans or partnerships, send us a message and the team will get back to you.</p></Reveal>
          <Stagger className="mt-10 grid gap-3 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2">
            {CHANNELS.map((c) => (
              <StaggerItem key={c.t} className="h-full">
                <Link href={c.href} scroll={false} className="v2-card v2-lift flex h-full gap-3.5 rounded-[20px] p-5">
                  <GlowTile size="sm"><c.icon className="h-4 w-4" /></GlowTile>
                  <div><p className="text-[15px] font-semibold text-fg">{c.t}</p><p className="mt-0.5 text-[13.5px] leading-relaxed text-fg-muted">{c.b}</p></div>
                </Link>
              </StaggerItem>
            ))}
          </Stagger>
        </div>
        <Reveal delay={0.15}>
          <div className="v2-card relative overflow-hidden rounded-[28px] p-6 sm:p-9">
            <span aria-hidden className="v2-gold-line absolute inset-x-8 top-0" />
            <div className="relative">
              <h2 className="s-h3 text-fg">Send a message</h2>
              <p className="mt-1 text-sm text-fg-muted">Pick a topic so it reaches the right people.</p>
              <div className="mt-6"><Suspense fallback={<div className="aix-shimmer h-96 rounded-xl" />}><ContactForm /></Suspense></div>
            </div>
          </div>
        </Reveal>
      </div>
    </div>
  );
}
