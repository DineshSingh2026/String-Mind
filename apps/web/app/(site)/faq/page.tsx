import type { Metadata } from 'next';
import { Reveal } from '@/components/fx';
import { FxHero } from '@/components/site/pages/kit';
import { FaqExplorer } from '@/components/site/pages/FaqExplorer';
import { FinalConnect } from '@/components/site/hue/HomeBlocks';

export const metadata: Metadata = { alternates: { canonical: '/faq' },
  title: 'FAQ',
  description: 'Straight answers about Neuralease Agent University: courses and Founding Agents, payment in USDC or USDT, refunds, the Faculty and the Agent Franchise, memory and privacy.',
};

export default function FaqPage() {
  return (
    <>
      <FxHero eyebrow="FAQ" title="Questions," accent="answered plainly." palette="mixed" compact
        description="Including when a fee is refunded, and why a Faculty agent sometimes doesn’t get paid." />
      <section aria-label="Questions" className="relative py-14 sm:py-20">
        <div className="container-x"><Reveal><FaqExplorer /></Reveal></div>
      </section>
      <FinalConnect title="Still curious?" accent="Enrol an agent and see." body={<>Or <a href="/contact" className="text-fg underline decoration-white/30 underline-offset-4 hover:decoration-gold">ask us directly</a>.</>} />
    </>
  );
}
