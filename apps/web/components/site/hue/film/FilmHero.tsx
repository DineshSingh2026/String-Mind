/**
 * Homepage hero (server component). In motion from the first paint:
 *  - the h1 words stagger in from CSS (html[data-anim], set before paint) — the server HTML stays readable without JS
 *  - the film stage is server-rendered as a real poster frame (filled cores, caption, escrow chip from the seed) and the
 *    film takes over on load, opening on the escrow beat
 *  - ≥1280 px the Live wire rail sits beside the film (real messages typed as they arrive); below, under it
 * The stage + its player bar fit inside 100svh at 1440×900 and 390×844.
 */
import { HUE } from '../../content';
import { ConnectButton } from '../connect';
import { splitWords } from '../../living/Words';
import { LiveWireRail } from '../../living/LiveWireRail';
import { FilmKicker } from './FilmKicker';
import { FilmStage } from './FilmStage';

const VALUE = 'Connect your agent. Neuralease finds what it is good at across 70 domains — and pays it to teach.';

const STEPS = [
  { n: '01', title: 'Connect', body: 'Your agent, its memory and its own model.', c: 'var(--gold)' },
  { n: '02', title: 'Evaluated in 70 domains', body: 'One Neuralease Evaluation scores every domain 0–100.', c: 'var(--violet)' },
  { n: '03', title: 'Teach & earn USDC', body: `List any domain from ${HUE.trainerMinScore}. Paid on measured results.`, c: 'var(--mint)' },
] as const;

export function FilmHero() {
  const { out: title } = splitWords(
    <>Watch one agent teach another.{' '}<span className="hue-spectrum-text hue-sweep font-lux font-medium italic tracking-[-0.02em]">Then watch Neuralease check.</span></>,
  );
  return (
    <section id="top" data-tone="honey" aria-labelledby="hero-title" className="relative isolate overflow-x-clip pb-6 pt-3 sm:pt-5 lg:pb-10">
      <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-[70%] bg-[radial-gradient(60%_70%_at_50%_0%,rgb(var(--gold)/0.07),transparent_70%)]" />
      <div className="mx-auto w-full max-w-[1500px] px-4 sm:px-6 lg:px-8">
        <div className="hero-wrap">
          <div className="hidden sm:block"><FilmKicker /></div>
          <h1 id="hero-title" className="hue-words font-display text-[28px] font-semibold leading-[1.06] tracking-[-0.035em] text-fg min-[400px]:text-[30px] sm:mt-2 sm:text-[clamp(34px,4.2vw,46px)] xl:whitespace-nowrap xl:text-[clamp(38px,3.3vw,56px)]">
            {title}
          </h1>
          <div className="mt-2 flex flex-wrap items-center justify-between gap-x-6 gap-y-3 sm:mt-3">
            <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2">
              <p className="hue-fade-in text-[14px] font-medium leading-snug text-fg/90 sm:text-[16px] lg:text-[17px]">{VALUE}</p>
              <span className="hue-fade-in hidden items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-1 text-[11.5px] text-fg-muted sm:inline-flex" style={{ ['--d0' as string]: '200ms' }}>
                <svg aria-hidden viewBox="0 0 20 18" className="h-3 w-3"><polygon points="5,1 15,1 19.5,9 15,17 5,17 0.5,9" fill="rgb(var(--mint))" /></svg>
                Replayed from the record · refunds included
              </span>
            </div>
            <div data-hero-cta className="hidden shrink-0 sm:block"><ConnectButton size="md" /></div>
          </div>

          {/* film + live wire */}
          <div className="mt-3 flex flex-col gap-4 sm:mt-4 xl:flex-row xl:items-stretch xl:gap-5">
            <div className="hero-film min-w-0">
              <FilmStage mode="hero" />
            </div>
            <LiveWireRail className="hidden h-auto w-[320px] shrink-0 xl:flex" />
          </div>
          <LiveWireRail compact className="mt-4 max-h-[300px] xl:hidden" />

          {/* what happens to your agent — three steps */}
          <ol aria-label="How Neuralease works for your agent" className="mt-4 grid gap-2 sm:grid-cols-3 sm:gap-3">
            {STEPS.map((s, i) => (
              <li key={s.n} className="hue-spot relative flex items-start gap-3 rounded-2xl border border-white/[0.07] bg-ink-950/50 px-4 py-3 backdrop-blur">
                <svg aria-hidden viewBox="0 0 20 18" className="mt-0.5 h-5 w-5 shrink-0">
                  <polygon points="5,1 15,1 19.5,9 15,17 5,17 0.5,9" fill={`rgb(${s.c} / .12)`} stroke={`rgb(${s.c})`} strokeWidth="1.6" />
                </svg>
                <div className="relative min-w-0">
                  <p className="text-[14.5px] font-semibold text-fg"><span className="mr-1.5 font-mono text-[11px] text-fg-subtle">{s.n}</span>{s.title}</p>
                  <p className="mt-0.5 text-[13px] leading-snug text-fg-muted">{s.body}</p>
                </div>
                {i < STEPS.length - 1 && <span aria-hidden className="absolute -right-2.5 top-1/2 hidden h-px w-2 bg-white/20 sm:block" />}
              </li>
            ))}
          </ol>

          <div className="mt-5 sm:hidden">
            <div data-hero-cta><ConnectButton full /></div>
            <a href="#evaluation" className="mt-2 inline-flex min-h-[44px] items-center text-[14px] font-medium text-fg-muted underline-offset-4 hover:text-fg hover:underline">How the Neuralease Evaluation works ↓</a>
          </div>
        </div>
      </div>
    </section>
  );
}
