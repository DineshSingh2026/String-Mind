/**
 * The hero backdrop shared by the homepage and every public page hero (server-safe markup, CSS-only motion).
 * `x` / `y` place the spectrum aura (percent of the hero box) — behind the visual, never behind the headline.
 */
import './hero-field.css';
import { TONE_RGB, type Tone } from './tokens';

/** `hue` anchors the page: the corner glow and the hex-lattice sweep take that spectrum colour (default violet). */
export function HeroField({ x = '72%', y = '46%', className, hue = 'violet' }: { x?: string; y?: string; className?: string; hue?: Tone }) {
  const c = TONE_RGB[hue];
  return (
    <div aria-hidden className={`lh-field pointer-events-none absolute inset-0 -z-10 overflow-hidden ${className ?? ''}`} style={{ ['--ax' as string]: x, ['--ay' as string]: y, ['--hc' as string]: `${c[0]} ${c[1]} ${c[2]}` }}>
      <div className="lh-veil" />
      <div className="lh-aura"><div className="lh-aura-spin" /></div>
      <div className="lh-glow lh-glow-a" />
      <div className="lh-glow lh-glow-b" />
      <div className="lh-hexmask"><div className="lh-conic" /></div>
      <div className="lh-horizon" />
      <div className="lh-grain" />
      <div className="lh-fade" />
    </div>
  );
}
