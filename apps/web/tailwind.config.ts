import type { Config } from 'tailwindcss';

/**
 * Neuralease design tokens (full reference: docs/HUE_UI_KIT.md). v2 is light ivory + navy (values in app/globals.css):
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
        /* v2 light theme: `white/xx` washes and hairlines become navy washes. Use `paper` where real white is needed. */
        white: v('overlay'),
        paper: '#ffffff',
        navy: { DEFAULT: v('navy'), hover: v('navy-hover') },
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
        card: 'var(--elev-2)',
        gold: '0 8px 20px -12px rgb(var(--navy) / 0.55)',
        glow: '0 0 0 1px rgb(var(--navy) / 0.12), 0 12px 28px -18px rgb(var(--navy) / 0.35)',
        focus: '0 0 0 3px rgb(var(--electric) / 0.45)',
        'elev-1': 'var(--elev-1)',
        'elev-2': 'var(--elev-2)',
        'elev-3': 'var(--elev-3)',
        'stage': 'var(--elev-2)',
        ring: 'var(--ring)',
      },
      backgroundImage: {
        'grid-fade': 'linear-gradient(to bottom, transparent, rgb(var(--ink-950))), linear-gradient(rgb(var(--line) / 0.35) 1px, transparent 1px), linear-gradient(90deg, rgb(var(--line) / 0.35) 1px, transparent 1px)',
        // The ONE primary action fill. v2: solid deep navy (the token name is kept so every button follows).
        'gold-sheen': 'linear-gradient(180deg, rgb(var(--navy-hover)) 0%, rgb(var(--navy)) 100%)',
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
