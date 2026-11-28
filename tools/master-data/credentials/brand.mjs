/**
 * Shared, dependency-free helpers for the Hue Mind print credentials.
 * Brand values mirror apps/web (scripts/brand-assets.mjs, components/brand/Logo.tsx, app/globals.css).
 * Everything here is pure: no I/O, no network, no globals.
 */

/** The Hue spectrum, in brand order (honey, coral, magenta, violet, blue, cyan, mint). */
export const SPECTRUM = ['#FFB547', '#FF6B6B', '#FF4FA3', '#9B6BFF', '#4C8DFF', '#2ED3E6', '#4BE39B'];

/** Print palette: brand ink for text, warm paper, and darker "print-safe" steps of the brand accents. */
export const C = {
  ink: '#07080D', // --ink-950
  ink2: '#171926', // --ink-800
  text: '#1B1D2A',
  muted: '#545A70',
  subtle: '#7A8099',
  line: '#E4E1DA',
  lineSoft: '#EEEBE4',
  paper: '#FFFFFF',
  paperWarm: '#FBF9F5',
  honey: '#FFB547',
  honeyDeep: '#B86A12', // readable honey on white
  violet: '#6B3FE0',
  good: '#167A4E', // success, darkened for AA on white
  goodBg: '#E7F5EE',
  bad: '#B42D2B', // danger, darkened
  badBg: '#FBEAEA',
  warn: '#9A5B00',
  warnBg: '#FDF1DE',
  neutralBg: '#F1F0EC',
};

export const FONT_DISPLAY = `'Space Grotesk','Segoe UI Variable Display','Segoe UI',Inter,system-ui,-apple-system,'Helvetica Neue',Arial,sans-serif`;
export const FONT_SANS = `Inter,'Segoe UI Variable Text','Segoe UI',system-ui,-apple-system,'Helvetica Neue',Arial,sans-serif`;
export const FONT_MONO = `'JetBrains Mono','Cascadia Mono',Consolas,'SFMono-Regular',Menlo,monospace`;

/** HTML-escape any value (untrusted agent data). null/undefined become ''. */
export function esc(v) {
  if (v === null || v === undefined) return '';
  return String(v).replace(/[&<>"'`]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;', '`': '&#96;' }[c]));
}

/** True for an http(s) address. Used to drop javascript:, data: and junk verification links. */
export function isWebUrl(v) {
  return /^https?:\/\/[^\s<>"'`]+$/i.test(String(v ?? '').trim());
}

/** A finite number or null. Never invents a value. */
export function num(v) {
  if (v === null || v === undefined || v === '') return null;
  const n = typeof v === 'number' ? v : Number(v);
  return Number.isFinite(n) ? n : null;
}

/** Round to at most one decimal, drop trailing .0. */
export function fmtNum(n) {
  if (n === null) return '—';
  const r = Math.round(n * 10) / 10;
  return Number.isInteger(r) ? String(r) : r.toFixed(1);
}

/** Signed change with a true minus sign. 0 -> "0". */
export function fmtDelta(d) {
  if (d === null) return '—';
  if (d === 0) return '0';
  return (d > 0 ? '+' : '−') + fmtNum(Math.abs(d));
}

/** Compute the change and an honest direction label. Never says "improved" unless post > pre. */
export function change(pre, post) {
  const p = num(pre), q = num(post);
  if (p === null || q === null) return { delta: null, dir: 'unknown', word: 'Not measured' };
  const delta = Math.round((q - p) * 10) / 10;
  if (delta > 0) return { delta, dir: 'up', word: 'Higher after training' };
  if (delta < 0) return { delta, dir: 'down', word: 'Lower after training' };
  return { delta, dir: 'same', word: 'No change' };
}

/** Format an ISO date (or Date) as "28 November 2026" in UTC, without Intl/locale dependence. */
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export function fmtDate(v) {
  if (!v) return '';
  const d = v instanceof Date ? v : new Date(String(v));
  if (Number.isNaN(d.getTime())) return String(v);
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
}

const r2 = (n) => Math.round(n * 100) / 100;
export function hexPoints(cx, cy, r) {
  return Array.from({ length: 6 }, (_, k) => {
    const a = ((60 * k - 90) * Math.PI) / 180;
    return `${r2(cx + r * Math.cos(a))},${r2(cy + r * Math.sin(a))}`;
  }).join(' ');
}
const CELLS = [[24, 24], ...Array.from({ length: 6 }, (_, k) => {
  const a = (60 * k * Math.PI) / 180;
  return [r2(24 + 13.2 * Math.cos(a)), r2(24 + 13.2 * Math.sin(a))];
})];

/** The Hue mark (same geometry as apps/web brand assets). `id` must be unique within the document. */
export function markSvg(id, size, { glow = true } = {}) {
  const stops = SPECTRUM.map((c, i) => `<stop offset="${r2(i / (SPECTRUM.length - 1))}" stop-color="${c}"/>`).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 48 48" aria-hidden="true">`
    + `<defs><linearGradient id="${id}" x1="4" y1="6" x2="44" y2="42" gradientUnits="userSpaceOnUse">${stops}</linearGradient>`
    + (glow ? `<filter id="${id}b" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="2.2"/></filter>` : '')
    + `</defs>`
    + (glow ? `<polygon points="${hexPoints(24, 24, 10)}" fill="url(#${id})" opacity=".45" filter="url(#${id}b)"/>` : '')
    + CELLS.map(([x, y], i) => `<polygon points="${hexPoints(x, y, 6.9)}" fill="url(#${id})" fill-opacity="${i === 0 ? 1 : 0.92}"/>`).join('')
    + `<polygon points="${hexPoints(24, 24, 3.2)}" fill="#fff" fill-opacity=".85"/></svg>`;
}

/** CSS linear-gradient of the spectrum. */
export const spectrumCss = (angle = '90deg') => `linear-gradient(${angle},${SPECTRUM.join(',')})`;

/**
 * Lockup: mark + "Hue Mind" wordmark, as HTML (uses the shared CSS class names .lk-*). No tagline.
 * "Hue" is drawn with one SOLID spectrum colour per letter: gradient fills on text (SVG or CSS background-clip) are
 * dropped by Chrome's built-in PDF viewer (PDFium), which left the brand name half missing. Solid fills render everywhere.
 */
export const HUE_LETTERS_LIGHT = ['#C9771F', '#E8455F', '#C2338A']; // darker steps of honey, coral, magenta: readable on white
export const HUE_LETTERS_DARK = ['#FFB547', '#FF6B6B', '#FF4FA3'];
export function lockup(id, size = 34, { dark = false } = {}) {
  const colours = dark ? HUE_LETTERS_DARK : HUE_LETTERS_LIGHT;
  const hue = ['H', 'u', 'e'].map((ch, i) => `<tspan fill="${colours[i]}">${ch}</tspan>`).join('');
  const word = `<svg class="lk-w" xmlns="http://www.w3.org/2000/svg" width="112" height="24" viewBox="0 0 112 24" overflow="visible" aria-label="Hue Mind" role="img">`
    + `<text x="0" y="19" font-family="${FONT_DISPLAY.replace(/"/g, "'")}" font-size="21" font-weight="700" letter-spacing="-0.6">${hue}<tspan dx="5" fill="${dark ? '#FFFFFF' : C.ink}">Mind</tspan></text></svg>`;
  return `<div class="lk">${markSvg(id, size)}<div class="lk-t">${word}</div></div>`;
}

export const lockupCss = `
.lk{display:flex;align-items:center;gap:10px}
.lk-t{display:flex;flex-direction:column;line-height:1}
.lk-w{display:block;overflow:visible}
`;

/** Honeycomb watermark pattern as an SVG data-free inline <svg> block (tiled with <pattern>). */
export function honeycombPattern(id, { r = 14, stroke = '#000', opacity = 0.05, width = '100%', height = '100%' } = {}) {
  const w = r * Math.sqrt(3), h = r * 3;
  const p1 = hexPoints(w / 2, r, r), p2 = hexPoints(w, r * 2.5, r), p3 = hexPoints(0, r * 2.5, r);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" aria-hidden="true" style="position:absolute;inset:0">`
    + `<defs><pattern id="${id}" width="${r2(w)}" height="${r2(h)}" patternUnits="userSpaceOnUse">`
    + `<polygon points="${p1}" fill="none" stroke="${stroke}" stroke-width=".6"/><polygon points="${p2}" fill="none" stroke="${stroke}" stroke-width=".6"/><polygon points="${p3}" fill="none" stroke="${stroke}" stroke-width=".6"/>`
    + `</pattern></defs><rect width="100%" height="100%" fill="url(#${id})" opacity="${opacity}"/></svg>`;
}

/**
 * Only accept a QR code SVG string that looks like a plain SVG: starts with <svg, has no script,
 * event handlers, foreignObject or external references. Returns '' if rejected.
 */
export function safeQrSvg(svg) {
  if (typeof svg !== 'string') return '';
  const s = svg.trim();
  if (!/^<svg[\s>]/i.test(s) || !/<\/svg>\s*$/i.test(s)) return '';
  if (/<script|<foreignObject|\son\w+\s*=|javascript:|<iframe|<image|<use|href\s*=|<style|url\(\s*['"]?(?!#)/i.test(s)) return '';
  if (s.length > 200_000) return '';
  return s;
}

/** Common document head bits. */
export const baseCss = `
*{box-sizing:border-box;margin:0;padding:0}
html,body{-webkit-print-color-adjust:exact;print-color-adjust:exact}
body{font-family:${FONT_SANS};color:${C.text};font-feature-settings:'cv11','ss01','tnum';text-rendering:geometricPrecision}
.tab{font-variant-numeric:tabular-nums}
.mono{font-family:${FONT_MONO}}
`;
