import type { Config } from 'tailwindcss';

/**
 * Hue Mind design tokens (full reference: docs/HUE_UI_KIT.md). Dark background with glowing colour accents:
 * ink (near-black surfaces), gold (honey primary: CTAs/rewards), the hive spectrum
 * (coral, magenta, violet, electric blue, cyan, mint) for accents and per-agent colour, electric (AI/tech),
 * violet (AI/tech secondary), success (verified/positive), danger, warning.
 * Colours are CSS variables (see app/globals.css) so they can be themed.
 */
const v = (name: string) => `rgb(var(--${name}) / <alpha-value>)`;

export default {
  content: ['./app/**/*.{ts,tsx}', './components/**/*.{ts,tsx}', './lib/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        ink: { 950: v('ink-950'), 900: v('ink-900'), 850: v('ink-850'), 800: v('ink-800'), 700: v('ink-700'), 600: v('ink-600') },
        line: { DEFAULT: v('line'), strong: v('line-strong') },
        fg: { DEFAULT: v('fg'), muted: v('fg-muted'), subtle: v('fg-subtle') },
        gold: { DEFAULT: v('gold'), soft: v('gold-soft'), deep: v('gold-deep') },
        electric: { DEFAULT: v('electric'), soft: v('electric-soft') },
        violet: { DEFAULT: v('violet'), soft: v('violet-soft') },
        coral: v('coral'),
        magenta: v('magenta'),
        cyan: v('cyan'),
        mint: v('mint'),
        success: { DEFAULT: v('success'), soft: v('success-soft') },
        warning: v('warning'),
        info: v('info'),
        danger: { DEFAULT: v('danger'), soft: v('danger-soft') },
      },
      fontFamily: {
        sans: ['var(--font-sans)', 'system-ui', 'sans-serif'],
        display: ['var(--font-display)', 'var(--font-sans)', 'sans-serif'],
        mono: ['var(--font-mono)', 'ui-monospace', 'monospace'],
        lux: ['var(--font-lux)', 'Georgia', 'serif'],
      },
      borderRadius: { xl: '0.875rem', '2xl': '1.125rem', 'hue-sm': 'var(--radius-sm)', 'hue-md': 'var(--radius-md)', 'hue-lg': 'var(--radius-lg)', 'hue-xl': 'var(--radius-xl)' },
      spacing: { sidebar: 'var(--shell-sidebar)', 'sidebar-collapsed': 'var(--shell-sidebar-collapsed)', topbar: 'var(--shell-topbar)' },
      maxWidth: { shell: '1600px' },
      screens: { '3xl': '1920px' },
      transitionTimingFunction: { 'hue-out': 'var(--ease-out)', 'hue-spring': 'var(--ease-spring)' },
      boxShadow: {
        card: '0 1px 0 0 rgb(255 255 255 / 0.04) inset, 0 8px 24px -12px rgb(0 0 0 / 0.6)',
        gold: '0 10px 30px -12px rgb(var(--gold) / 0.65), 0 2px 10px -4px rgb(var(--gold-deep) / 0.45), inset 0 1px 0 rgb(255 255 255 / 0.35)',
        glow: '0 0 0 1px rgb(var(--violet) / 0.25), 0 0 32px -6px rgb(var(--violet) / 0.45)',
        focus: '0 0 0 3px rgb(var(--electric) / 0.45)',
        'elev-1': 'var(--elev-1)',
        'elev-2': 'var(--elev-2)',
        'elev-3': 'var(--elev-3)',
        'stage': '0 30px 80px -30px rgb(0 0 0 / 0.7), inset 0 0 0 1px rgb(255 255 255 / 0.04)',
        ring: 'var(--ring)',
      },
      backgroundImage: {
        'grid-fade': 'linear-gradient(to bottom, transparent, rgb(var(--ink-950))), linear-gradient(rgb(var(--line) / 0.35) 1px, transparent 1px), linear-gradient(90deg, rgb(var(--line) / 0.35) 1px, transparent 1px)',
        // The ONE primary action fill (Dashboard Language v2 §F12): honey → amber with a soft highlight sweep.
        // The spectrum is for identity and edge lights only (hive-sheen), never a button fill.
        'gold-sheen': 'linear-gradient(115deg, rgb(var(--gold-soft)) 0%, rgb(var(--gold)) 38%, rgb(var(--gold-deep)) 72%, rgb(var(--gold)) 100%)',
        'hive-sheen': 'linear-gradient(115deg, rgb(var(--gold)) 0%, rgb(var(--coral)) 18%, rgb(var(--magenta)) 36%, rgb(var(--violet)) 54%, rgb(var(--electric)) 70%, rgb(var(--cyan)) 85%, rgb(var(--mint)) 100%)',
        'ai-sheen': 'linear-gradient(135deg, rgb(var(--electric)) 0%, rgb(var(--violet)) 100%)',
      },
      keyframes: {
        'fade-up': { from: { opacity: '0', transform: 'translateY(6px)' }, to: { opacity: '1', transform: 'none' } },
        pulseDot: { '0%,100%': { opacity: '1' }, '50%': { opacity: '0.35' } },
      },
      animation: { 'fade-up': 'fade-up .35s ease-out both', 'pulse-dot': 'pulseDot 1.6s ease-in-out infinite' },
    },
  },
  plugins: [],
} satisfies Config;
