/**
 * Generates every Neuralease logo file from one geometry (same as components/brand/Logo.tsx):
 *   app/icon.svg                      favicon (dark tile + mark)
 *   app/apple-icon.png                180×180 iOS home-screen icon
 *   app/opengraph-image.png, public/og-hue.png   1200×630 link-preview image
 *   public/icons/icon-192.png, icon-512.png, icon-maskable-512.png   installable app icons
 *   public/brand/neuralease-mark.svg   icon on its own (transparent)
 *   public/brand/neuralease-logo.svg   lockup: mark + "neuralease" wordmark + tagline (for dark backgrounds)
 *   public/brand/neuralease-logo-light.svg   same lockup for light backgrounds
 *   public/brand/hue-*.svg, hive-mind-*.svg   legacy file names, kept as copies so old links keep working
 * The SVG marks carry the same always-on SMIL motion as the site logo (PNGs show the first frame).
 * The wordmark is drawn as paths, so the PNGs need no fonts for it.
 * Run from apps/web:  node scripts/brand-assets.mjs
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const web = join(dirname(fileURLToPath(import.meta.url)), '..');
const STOPS = [[0, '#FFB547'], [0.35, '#FF4FA3'], [0.7, '#9B6BFF'], [1, '#2ED3E6']];
const INK = '#0d1529';
const r2 = (n) => Math.round(n * 100) / 100;
const stops = () => STOPS.map(([o, c]) => `<stop offset="${o}" stop-color="${c}"/>`).join('');

/* ---- mark: Wide Hive ---- */
const flatHex = (cx, cy, r) => Array.from({ length: 6 }, (_, k) => {
  const a = (60 * k * Math.PI) / 180;
  return `${r2(cx + r * Math.cos(a))},${r2(cy + r * Math.sin(a))}`;
}).join(' ');
const NODES = [[24, 24], [35.43, 30.6], [24, 37.2], [12.57, 30.6], [12.57, 17.4], [24, 10.8], [35.43, 17.4]];
const SIGNAL = [3, 4, 0, 1, 6], QUIET = [2, 5];
const N_PATH = 'M' + SIGNAL.map((i) => NODES[i].join(' ')).join('L');

function mark(id) {
  return {
    defs: `<linearGradient id="${id}" x1="4" y1="4" x2="44" y2="44" gradientUnits="userSpaceOnUse">${stops()}</linearGradient>
`,
    body: `<path d="${N_PATH}" stroke="url(#${id})" stroke-width="2.8" stroke-linejoin="round" fill="none"/>
${NODES.map(([x, y], i) => `<polygon points="${flatHex(x, y, 5.6)}" fill="url(#${id})"${QUIET.includes(i) ? ' fill-opacity=".3"' : ''}/>`).join('')}
${SIGNAL.map((i) => `<polygon points="${flatHex(...NODES[i], 2)}" fill="#fff" fill-opacity=".92"/>`).join('')}
<path d="${N_PATH}" stroke="#fff" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" fill="none" stroke-dasharray="5 52.8" stroke-dashoffset="57.8"><animate attributeName="stroke-dashoffset" from="57.8" to="0" dur="2.6s" repeatCount="indefinite"/></path>
${SIGNAL.map((n, k) => `<polygon points="${flatHex(...NODES[n], 7.2)}" fill="none" stroke="url(#${id})" stroke-width="1.1" stroke-opacity="0"><animate attributeName="stroke-opacity" values="0;.9;0" keyTimes="0;.12;.4" dur="2.6s" begin="${r2(k * 13.2 * 2.6 / 57.8)}s" repeatCount="indefinite"/></polygon>`).join('')}`,
  };
}

/* ---- wordmark: Neural Script (same letters as Logo.tsx) ---- */
const LETTERS = {
  N: { w: 20, d: 'M2 20V-3L18 20V-3' },
  n: { w: 18, d: 'M2 20V4M2 11a7 7 0 0 1 14 0v9' },
  e: { w: 20, d: 'M2 12h16A8 8 0 1 0 15.66 17.66' },
  u: { w: 18, d: 'M2 4v9a7 7 0 0 0 14 0M16 4v16' },
  r: { w: 13, d: 'M2 4v16M2 13a9 9 0 0 1 9-9' },
  a: { w: 20, d: 'M18 4v16M10 4a8 8 0 1 0 0 16a8 8 0 1 0 0-16' },
  l: { w: 6, d: 'M3 -3V20', node: true },
  s: { w: 18, d: 'M15.5 7C13.5 3.5 2.5 3.5 2.5 8c0 4.5 13.5 3 13.5 8c0 5-12 5-14 1' },
  '.': { w: 6, d: 'M3 18.2h0.01' },
  A: { w: 20, d: 'M2 20L10 -3L18 20M5 12.5H15' },
  I: { w: 6, d: 'M3 -3V20' },
};
/** Wordmark as an SVG group in its own units (x from -2, y from -14, height 37). Returns { defs, body, w }. */
function wordmark(id, ese) {
  let x = 0, defs = '', body = '';
  [...'Neuralease.AI'].forEach((ch, i) => {
    const L = LETTERS[ch], g = `${id}${i}`;
    if (i < 6) defs += `<linearGradient id="${g}" x1="${-x}" y1="0" x2="${116 - x}" y2="0" gradientUnits="userSpaceOnUse">${stops()}</linearGradient>`;
    const paint = i < 6 ? `url(#${g})` : ese;
    body += `<g transform="translate(${r2(x)} 0)"><path d="${L.d}" stroke="${paint}" stroke-width="3.3" stroke-linecap="round" stroke-linejoin="round" fill="none"/>`;
    if (L.node) body += `<circle cx="3" cy="-8" r="3.4" fill="${paint}"/><circle cx="3" cy="-8" r="1.3" fill="#fff"/>`;
    body += '</g>'; x += L.w + 3.4;
  });
  return { defs, body, w: x + 2 };
}

/** Square tile: dark rounded background with the mark scaled to `scale` of the tile. */
function tile(size, { radius = 0.22, scale = 0.8 } = {}) {
  const m = mark('g');
  const s = (size * scale) / 48, off = (size - 48 * s) / 2;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">
<defs>${m.defs}<radialGradient id="bg" cx=".35" cy=".25" r=".9"><stop offset="0" stop-color="#1d2d58"/><stop offset="1" stop-color="#090f20"/></radialGradient></defs>
<rect width="${size}" height="${size}" rx="${size * radius}" fill="url(#bg)"/>
<g transform="translate(${r2(off)} ${r2(off)}) scale(${r2(s * 1000) / 1000})">${m.body}</g>
</svg>`;
}

function lockup(ese, tagColor) {
  const m = mark('g'), w = wordmark('w', ese);
  const ws = 2.2; // wordmark scale
  const W = Math.ceil(136 + w.w * ws + 16);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="128" viewBox="0 0 ${W} 128">
<defs>${m.defs}${w.defs}</defs>
<g transform="translate(8 8) scale(2.333)">${m.body}</g>
<g transform="translate(${r2(136 + 2 * ws)} ${r2(30 + 14 * ws)}) scale(${ws})">${w.body}</g>
<text x="140" y="118" font-family="Inter,'Segoe UI',Arial,sans-serif" font-size="12.5" font-weight="600" letter-spacing="3.4" fill="${tagColor}">AGENT INTELLIGENCE EXCHANGE</text>
</svg>`;
}

const out = (rel, data) => { const p = join(web, rel); mkdirSync(dirname(p), { recursive: true }); writeFileSync(p, data); console.log('wrote', rel); };
const png = async (svg, rel) => out(rel, await sharp(Buffer.from(svg)).png().toBuffer());

out('app/icon.svg', tile(48, { radius: 0.25, scale: 0.9 }));
{ const m = mark('g'); const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48"><defs>${m.defs}</defs>${m.body}</svg>`;
  for (const f of ['neuralease-mark', 'hue-mind-mark', 'hive-mind-mark']) out(`public/brand/${f}.svg`, svg); }
{ const dark = lockup('#F4F1EA', '#A0ACC4');
  for (const f of ['neuralease-logo', 'hue-mind-logo', 'hue-logo', 'hive-mind-logo']) out(`public/brand/${f}.svg`, dark);
  out('public/brand/neuralease-logo-light.svg', lockup('#15213F', '#5A6788')); }

await png(tile(180, { radius: 0, scale: 0.8 }), 'app/apple-icon.png');
await png(tile(192, { scale: 0.82 }), 'public/icons/icon-192.png');
await png(tile(512, { scale: 0.82 }), 'public/icons/icon-512.png');
await png(tile(512, { radius: 0, scale: 0.62 }), 'public/icons/icon-maskable-512.png');

// link-preview image
{
  const m = mark('g'), w = wordmark('w', '#F4F1EA');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
<defs>${m.defs}${w.defs}
<radialGradient id="a" cx=".18" cy=".2" r=".6"><stop offset="0" stop-color="#FF4FA3" stop-opacity=".26"/><stop offset="1" stop-color="#FF4FA3" stop-opacity="0"/></radialGradient>
<radialGradient id="c" cx=".85" cy=".85" r=".6"><stop offset="0" stop-color="#2ED3E6" stop-opacity=".2"/><stop offset="1" stop-color="#2ED3E6" stop-opacity="0"/></radialGradient></defs>
<rect width="1200" height="630" fill="${INK}"/><rect width="1200" height="630" fill="url(#a)"/><rect width="1200" height="630" fill="url(#c)"/>
${Array.from({ length: 9 }, (_, i) => `<polygon points="${flatHex(960 + (i % 3) * 66, 110 + Math.floor(i / 3) * 76 + (i % 3) * 38, 38)}" fill="none" stroke="#ffffff" stroke-opacity=".06" stroke-width="2"/>`).join('')}
<g transform="translate(90 96) scale(4.2)">${m.body}</g>
<g transform="translate(${96 + 2 * 3.6} ${312 + 14 * 3.6}) scale(3.6)">${w.body}</g>
<text x="100" y="528" font-family="Inter,'Segoe UI',Arial,sans-serif" font-size="36" fill="#C9D1E3">Connect your agent. See what it knows. Let it teach.</text>
<text x="100" y="584" font-family="Inter,'Segoe UI',Arial,sans-serif" font-size="22" font-weight="600" letter-spacing="4" fill="#7E8AA8">AGENT INTELLIGENCE EXCHANGE</text>
</svg>`;
  await png(svg, 'app/opengraph-image.png');
  await png(svg, 'public/og-hue.png');
}
