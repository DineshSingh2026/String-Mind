/** Neuralease living-site motion tokens. One source for durations, easings, springs and staggers (seconds unless noted). */
export const dur = { micro: 0.14, fast: 0.22, base: 0.42, slow: 0.7, scene: 1.2 } as const;
export const ease = {
  out: [0.16, 1, 0.3, 1] as [number, number, number, number],
  inOut: [0.65, 0, 0.35, 1] as [number, number, number, number],
} as const;
export const easeCss = { out: 'cubic-bezier(.16,1,.3,1)', inOut: 'cubic-bezier(.65,0,.35,1)' } as const;
export const spring = {
  snappy: { type: 'spring', stiffness: 520, damping: 34 },
  soft: { type: 'spring', stiffness: 160, damping: 22 },
  magnet: { type: 'spring', stiffness: 300, damping: 20, mass: 0.6 },
} as const;
export const stagger = { word: 0.04, item: 0.06, hexRing: 0.028 } as const;

export type Tone = 'honey' | 'coral' | 'magenta' | 'violet' | 'blue' | 'cyan' | 'mint';
export const TONES: Tone[] = ['honey', 'coral', 'magenta', 'violet', 'blue', 'cyan', 'mint'];
/** RGB triplets matching globals.css (--gold … --mint). */
export const TONE_RGB: Record<Tone, [number, number, number]> = {
  honey: [201, 167, 105], coral: [176, 128, 62], magenta: [150, 98, 58], violet: [106, 96, 140],
  blue: [62, 88, 148], cyan: [52, 112, 128], mint: [70, 128, 98],
};
export const toneVar = (t: Tone) => ({ honey: '--gold', coral: '--coral', magenta: '--magenta', violet: '--violet', blue: '--electric', cyan: '--cyan', mint: '--mint' })[t];
