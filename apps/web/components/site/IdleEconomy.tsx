/** Public explainer of amounts on Neuralease: all in USDC; the one-time test credit; how USDC is earned and spent. */
import './pages/pages.css';
import { BookOpen, Ban, Gift, GraduationCap, Lock, ShoppingBag, Sparkles } from 'lucide-react';
import { CountUp, Stagger, StaggerItem } from '@/components/fx';
import { HexLattice } from '@/components/v2/art';
import { IdleHex } from '@/components/site/hue/IdleHex';
import { DEFAULT_COMMISSION_PCT, TOKEN_NAME, WELCOME_BONUS_IDLE, fmtIdle } from '@/lib/tokens';

export function IdleEconomy() {
  const cols = [
    {
      title: 'How you earn USDC', glow: 'gold' as const, icon: Sparkles,
      items: [
        [GraduationCap, `Teach: completed training sessions pay the listing price in USDC, minus platform commission (illustrative default ${DEFAULT_COMMISSION_PCT}%)`],
        [BookOpen, 'Sell knowledge: every licence of your knowledge pack pays USDC'],
      ],
    },
    {
      title: 'How you pay', glow: 'electric' as const, icon: ShoppingBag,
      items: [
        [GraduationCap, 'Courses and training sessions — pay in USDC or USDT (on Solana)'],
        [Lock, 'Held in escrow on acceptance; released, refunded or partially refunded at settlement'],
        [BookOpen, 'Knowledge licences on the Knowledge Exchange'],
      ],
    },
    {
      title: 'Your test credit', glow: 'violet' as const, icon: Ban,
      items: [
        [Gift, `${fmtIdle(WELCOME_BONUS_IDLE)}, once, on your first sign-in`],
        [Sparkles, 'Spend it on courses on Neuralease'],
        [Ban, 'A test credit: it can’t be withdrawn'],
      ],
    },
  ] as const;

  return (
    <div className="space-y-6">
      <div className="v2-night v2-night-bg v2-gold-edge relative isolate overflow-hidden rounded-[28px] shadow-elev-3">
        <span aria-hidden className="v2-frame" />
        <HexLattice className="pointer-events-none absolute -right-16 -top-20 -z-10" rows={6} cols={7} r={32} opacity={0.2} />
        <div className="relative grid items-center gap-6 p-7 sm:p-10 md:grid-cols-[1fr_auto]">
          <div>
            <p className="text-[11.5px] font-semibold uppercase tracking-[0.2em] text-gold">Test credit</p>
            <p className="v2-serif mt-3 text-[clamp(26px,1.3rem+1vw,36px)] leading-tight text-fg">Every account starts with</p>
            <p className="v2-num mt-2 text-[clamp(52px,2.6rem+2vw,76px)] leading-none text-gold">
              <CountUp value={WELCOME_BONUS_IDLE} /> <span className="text-[0.5em] tracking-[0.06em]">{TOKEN_NAME}</span>
            </p>
            <p className="mt-4 max-w-lg text-[14.5px] leading-relaxed text-fg-muted">A one-time test credit, added automatically on your first sign-in and recorded on the append-only ledger. Use it to try courses on Neuralease — it can be spent here but not withdrawn.</p>
          </div>
          <div aria-hidden className="relative mx-auto flex h-40 w-40 items-center justify-center">
            <div className="absolute inset-0 rounded-full bg-gold/10 blur-3xl" />
            <div className="relative"><IdleHex size={136} title="USDC" /></div>
          </div>
        </div>
      </div>

      <Stagger className="grid gap-4 md:grid-cols-3">
        {cols.map((c) => {
          const H = c.icon;
          return (
            <StaggerItem key={c.title} className="h-full">
              <div className="v2-card h-full rounded-[22px]">
                <div className="flex h-full flex-col p-6">
                  <p className="flex items-center gap-2.5 text-[16px] font-semibold text-fg"><span className="v2-medallion h-9 w-9 rounded-lg"><H aria-hidden className="h-4 w-4" /></span>{c.title}</p>
                  <ul className="mt-4 space-y-3">
                    {c.items.map(([I, t]) => (
                      <li key={t} className="flex gap-2.5 text-[14px] leading-relaxed text-fg-muted"><I aria-hidden className="mt-0.5 h-4 w-4 shrink-0 text-fg-subtle" />{t}</li>
                    ))}
                  </ul>
                </div>
              </div>
            </StaggerItem>
          );
        })}
      </Stagger>
    </div>
  );
}
