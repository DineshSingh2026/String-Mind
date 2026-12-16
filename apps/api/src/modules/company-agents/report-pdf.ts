/**
 * Company-agent PDFs: one light-theme design system for every report the agents produce.
 *   - Daily pack (from the audit-checked snapshot): Summary, Revenue, Invoices, Statistics, Reports (operations),
 *     Risk, Health and the CEO brief.
 *   - Custom reports a connected agent (or the owner) asks for: rendered from live tool answers.
 * Every figure comes from the snapshot or the answers passed in; nothing is estimated here.
 */
import { PdfDoc, type PdfPage, textWidth, wrapText } from '../../lib/pdf-lite.js';
import type { RoleId } from './common.js';
import { ROLES } from './common.js';
import { type Answer, type Chain, type InvoiceRow, fmtAmt, fmtInt, networkLabel, stableTotal } from './data.js';
import type { Check, Snapshot } from './pack.js';

/* ───────────── design tokens (light) ───────────── */

const INK = '#141729', SUB = '#555b73', FAINT = '#8b90a7', LINE = '#e4e6ef', SOFT = '#f5f6fa', ZEBRA = '#fafbfd', WHITE = '#ffffff';
const GOOD = '#12a150', BAD = '#d6404c', WARN = '#d99100', INFO = '#4f5bd5';
const STOPS: [number, string][] = [[0, '#ffb547'], [0.35, '#ff4fa3'], [0.7, '#9b6bff'], [1, '#2ed3e6']];
const M = 44; // page margin
const PAGE_W = 595.28, CW = PAGE_W - 2 * M; // content width
const BOTTOM = 784; // last usable y before the footer

export const KIND_META = {
  summary: { title: 'Summary report', kicker: 'Executive summary', by: 'reporting', accent: '#9b6bff' },
  revenue: { title: 'Revenue report', kicker: 'Finance', by: 'finance', accent: '#1aa7c0' },
  invoices: { title: 'Invoices', kicker: 'Accounts', by: 'accounts', accent: '#12a150' },
  statistics: { title: 'Statistics', kicker: 'Trends · last 14 days', by: 'reporting', accent: '#4f5bd5' },
  reports: { title: 'Operations report', kicker: 'Platform operations', by: 'reporting', accent: '#e0408a' },
  risk: { title: 'Risk report', kicker: 'Fraud & risk', by: 'fraud', accent: '#d6404c' },
  health: { title: 'Health report', kicker: 'Platform health', by: 'health', accent: '#f08c00' },
  brief: { title: 'CEO brief', kicker: 'Strategy', by: 'ceo', accent: '#6a5cff' },
} as const satisfies Record<string, { title: string; kicker: string; by: RoleId; accent: string }>;
export type ReportKind = keyof typeof KIND_META;

/* ───────────── helpers ───────────── */

const hex = (h: string) => { const n = parseInt(h.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
const mix = (a: string, b: string, t: number) => { const x = hex(a), y = hex(b); return '#' + x.map((v, i) => Math.round(v + (y[i]! - v) * t).toString(16).padStart(2, '0')).join(''); };
const brandAt = (t: number) => {
  for (let i = 1; i < STOPS.length; i++) if (t <= STOPS[i]![0]) { const [a, ca] = STOPS[i - 1]!, [b, cb] = STOPS[i]!; return mix(ca, cb, (t - a) / (b - a)); }
  return STOPS[STOPS.length - 1]![1];
};
const short = (s: string | null | undefined, a = 6, b = 6) => (!s ? '-' : s.length <= a + b + 1 ? s : `${s.slice(0, a)}…${s.slice(-b)}`);
const pctChange = (a: number, b: number): { text: string; tone: 'up' | 'down' | 'flat' } => {
  if (b === 0 && a === 0) return { text: 'No change', tone: 'flat' };
  if (b === 0) return { text: 'New', tone: 'up' };
  const p = Math.round(((a - b) / b) * 100);
  return p === 0 ? { text: '0%', tone: 'flat' } : { text: `${p > 0 ? '+' : ''}${p}%`, tone: p > 0 ? 'up' : 'down' };
};
const longDay = (day: string) => new Date(`${day}T00:00:00Z`).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
const localTime = (iso: string, tz: number | undefined, label: string) => {
  const d = new Date(new Date(iso).getTime() + (tz ?? 0) * 60_000);
  return `${d.toISOString().slice(11, 16)} ${tz == null ? 'UTC' : label}`;
};
const localDateTime = (iso: string, tz: number | undefined, label: string) => {
  const d = new Date(new Date(iso).getTime() + (tz ?? 0) * 60_000);
  return `${d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })}, ${d.toISOString().slice(11, 16)} ${tz == null ? 'UTC' : label}`;
};
/** Shorten text with an ellipsis so it fits `w` points. */
const fit = (t: string, size: number, w: number, bold = false, spacing = 0) => {
  const width = (x: string) => textWidth(x, size, bold) + spacing * Math.max(0, x.length - 1);
  if (width(t) <= w) return t;
  let x = t;
  while (x.length > 1 && width(`${x}…`) > w) x = x.slice(0, -1);
  return `${x.trimEnd()}…`;
};
const niceMax = (v: number) => {
  if (v <= 0) return 4;
  const p = Math.pow(10, Math.floor(Math.log10(v))), f = v / p;
  return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * p;
};
const axisFmt = (v: number) => (v >= 1000 ? `${Math.round(v / 100) / 10}k` : Number.isInteger(v) ? String(v) : v.toFixed(1));

/** Brand mark ("Wide Hive"): seven flat hex cells, an N-shaped signal through five of them. */
function logoMark(pg: PdfPage, x: number, y: number, size: number) {
  const s = size / 48;
  const nodes: [number, number][] = [[24, 24], [35.43, 30.6], [24, 37.2], [12.57, 30.6], [12.57, 17.4], [24, 10.8], [35.43, 17.4]];
  const quiet = [2, 5];
  nodes.forEach(([cx, cy], i) => {
    const pts = [0, 1, 2, 3, 4, 5].map((k) => [x + (cx + 5.6 * Math.cos((Math.PI / 3) * k)) * s, y + (cy + 5.6 * Math.sin((Math.PI / 3) * k)) * s] as [number, number]);
    pg.polygon(pts, { fill: brandAt((cx + cy - 20) / 54), alpha: quiet.includes(i) ? 0.3 : 1 });
  });
  pg.polyline([3, 4, 0, 1, 6].map((i) => [x + nodes[i]![0] * s, y + nodes[i]![1] * s] as [number, number]), { stroke: WHITE, lineWidth: 2.4 * s, cap: 'round', join: 'round' });
}

function gradientBar(pg: PdfPage, x: number, y: number, w: number, h: number) {
  const n = 80;
  for (let i = 0; i < n; i++) pg.rect(x + (w * i) / n, y, w / n + 0.6, h, { fill: brandAt(i / (n - 1)) });
}

type Tone = 'good' | 'bad' | 'warn' | 'info' | 'neutral';
const TONE: Record<Tone, string> = { good: GOOD, bad: BAD, warn: WARN, info: INFO, neutral: FAINT };

function pill(pg: PdfPage, x: number, y: number, text: string, tone: Tone, align: 'left' | 'right' = 'left', size = 7.5) {
  const w = textWidth(text, size, true) + 14 + (tone === 'good' && text.startsWith('VERIFIED') ? 0 : 0);
  const left = align === 'right' ? x - w : x;
  pg.roundRect(left, y, w, size + 8, (size + 8) / 2, { fill: TONE[tone], alpha: 0.12 });
  pg.text(left + 7, y + 4.2, text, { size, bold: true, color: TONE[tone] });
  return w;
}

function triangle(pg: PdfPage, x: number, y: number, up: boolean, color: string) {
  pg.polygon(up ? [[x, y + 5], [x + 6, y + 5], [x + 3, y]] : [[x, y], [x + 6, y], [x + 3, y + 5]], { fill: color });
}

/* ───────────── report builder ───────────── */

interface Meta { title: string; kicker: string; accent: string; by: string; dateLine: string; verified: boolean | null; reportDate: string; periodText: string; checkedAt: string }

class Report {
  readonly doc: PdfDoc;
  pg!: PdfPage;
  y = 0;
  constructor(readonly m: Meta) { this.doc = new PdfDoc(`Neuralease.AI · ${m.title} · ${m.reportDate}`); this.first(); }

  private first() {
    const pg = this.pg = this.doc.addPage();
    gradientBar(pg, 0, 0, pg.width, 3.5);
    logoMark(pg, M - 3, 24, 30);
    pg.text(M + 32, 28, 'Neuralease.AI', { size: 14, bold: true, color: INK });
    pg.text(M + 32, 45, 'Company Agents · owner reports', { size: 8, color: FAINT });
    if (this.m.verified != null) pill(pg, PAGE_W - M, 27, this.m.verified ? 'VERIFIED' : 'CHECK FAILED', this.m.verified ? 'good' : 'bad', 'right');
    pg.text(PAGE_W - M, 47, 'CONFIDENTIAL', { size: 7, bold: true, color: FAINT, align: 'right', spacing: 0.8 });
    // title block
    pg.text(M, 84, this.m.kicker.toUpperCase(), { size: 8, bold: true, color: this.m.accent, spacing: 1.1 });
    let ts = 25, tl = wrapText(this.m.title, ts, CW, true);
    if (tl.length > 1) { ts = 19; tl = wrapText(this.m.title, ts, CW, true).slice(0, 2); if (tl.length === 2) tl[1] = fit(tl[1]!, ts, CW, true); }
    tl.forEach((l, i) => pg.text(M, 98 + i * ts * 1.2, l, { size: ts, bold: true, color: INK }));
    const extra = (tl.length - 1) * ts * 1.2 - (tl.length > 1 ? 6 : 0);
    pg.text(M, 130 + extra, this.m.dateLine, { size: 10, color: SUB });
    // meta strip
    const y = 154 + extra, h = 44;
    pg.roundRect(M, y, CW, h, 8, { fill: SOFT });
    const cols: [string, string][] = [['REPORT DATE', this.m.reportDate], ['PERIOD', this.m.periodText], ['PREPARED BY', this.m.by], ['DATA CHECKED', this.m.checkedAt]];
    const cw = CW / cols.length;
    cols.forEach(([k, v], i) => {
      const x = M + 14 + i * cw;
      if (i) pg.line(M + i * cw, y + 10, M + i * cw, y + h - 10, { color: LINE });
      pg.text(x, y + 10, k, { size: 6.5, bold: true, color: FAINT, spacing: 0.7 });
      let vs = 9;
      while (vs > 7.5 && textWidth(v, vs, true) > cw - 24) vs -= 0.5;
      pg.text(x, y + 23, fit(v, vs, cw - 24, true), { size: vs, bold: true, color: INK });
    });
    this.y = y + h + 24;
  }

  newPage() {
    const pg = this.pg = this.doc.addPage();
    gradientBar(pg, 0, 0, pg.width, 3.5);
    logoMark(pg, M - 2, 20, 20);
    pg.text(M + 22, 24, 'Neuralease.AI', { size: 10, bold: true, color: INK });
    const tx = M + 22 + textWidth('Neuralease.AI', 10, true) + 8;
    pg.text(tx, 24.5, fit(`·  ${this.m.title}`, 9.5, PAGE_W - M - 90 - tx), { size: 9.5, color: SUB });
    pg.text(PAGE_W - M, 24.5, this.m.reportDate, { size: 9, color: SUB, align: 'right' });
    pg.line(M, 48, PAGE_W - M, 48, { color: LINE });
    this.y = 68;
    return this.y;
  }

  need(h: number) { if (this.y + h > BOTTOM) this.newPage(); }

  finish(): Buffer {
    const n = this.doc.pages.length;
    this.doc.pages.forEach((pg, i) => {
      pg.line(M, 800, PAGE_W - M, 800, { color: LINE });
      pg.text(M, 808, `Neuralease.AI  ·  Confidential, prepared for the owner  ·  Figures from the live platform database, checked ${this.m.checkedAt}`, { size: 7, color: FAINT });
      pg.text(PAGE_W - M, 808, `Page ${i + 1} of ${n}`, { size: 7, bold: true, color: SUB, align: 'right' });
    });
    return this.doc.toBuffer();
  }

  /* ── blocks ── */

  section(title: string, note?: string) {
    this.need(120);
    const pg = this.pg;
    pg.roundRect(M, this.y + 1, 3.5, 13, 1.75, { fill: this.m.accent });
    pg.text(M + 11, this.y, title, { size: 12.5, bold: true, color: INK });
    if (note) pg.text(PAGE_W - M, this.y + 3, note, { size: 8, color: FAINT, align: 'right' });
    this.y += 24;
  }

  paragraph(text: string, o: { size?: number; color?: string; bold?: boolean; gap?: number } = {}) {
    const size = o.size ?? 9.5, lines = wrapText(text, size, CW, o.bold);
    this.need(lines.length * size * 1.45);
    this.y = this.pg.paragraph(M, this.y, text, CW, { size, color: o.color ?? SUB, bold: o.bold, lineHeight: size * 1.45 }) + (o.gap ?? 8);
  }

  callout(title: string, text: string, tone: Tone = 'info') {
    const lines = wrapText(text, 9.5, CW - 34);
    const h = 30 + lines.length * 13.5;
    this.need(h + 10);
    const pg = this.pg, c = TONE[tone];
    pg.roundRect(M, this.y, CW, h, 8, { fill: c, alpha: 0.07 });
    pg.roundRect(M, this.y, 4, h, [8, 0, 0, 8], { fill: c });
    pg.text(M + 18, this.y + 11, title.toUpperCase(), { size: 7.5, bold: true, color: c, spacing: 0.8 });
    lines.forEach((l, i) => pg.text(M + 18, this.y + 26 + i * 13.5, l, { size: 9.5, color: INK }));
    this.y += h + 14;
  }

  /** KPI cards. delta: compared figure; note: small grey line. */
  kpis(items: { label: string; value: string; delta?: { a: number; b: number; vs: string; invert?: boolean }; note?: string; tone?: Tone }[], cols = 4) {
    const gap = 10, w = (CW - gap * (cols - 1)) / cols;
    const labelLines = (t: string) => wrapText(t.toUpperCase(), 6.6, w - 33, true).length > 1 ? 2 : 1;
    const twoLine = items.some((k) => labelLines(k.label) > 1);
    const h = twoLine ? 84 : 74, dy = twoLine ? 9 : 0;
    const rows = Math.ceil(items.length / cols);
    this.need(rows * (h + gap));
    items.forEach((k, i) => {
      const x = M + (i % cols) * (w + gap), y = this.y + Math.floor(i / cols) * (h + gap), pg = this.pg;
      pg.roundRect(x, y, w, h, 8, { fill: WHITE, stroke: LINE, lineWidth: 0.8 });
      pg.circle(x + 15, y + 17, 3, { fill: k.tone ? TONE[k.tone] : this.m.accent });
      const ll = wrapText(k.label.toUpperCase(), 6.6, w - 37, true);
      const lines = ll.length > 2 ? [ll[0]!, fit(ll.slice(1).join(' '), 6.6, w - 37, true, 0.3)] : ll;
      lines.forEach((l, j) => pg.text(x + 23, y + 13.5 + j * 9, l, { size: 6.6, bold: true, color: FAINT, spacing: 0.3 }));
      let vs = 18;
      while (vs > 9 && textWidth(k.value, vs, true) > w - 24) vs -= 0.5;
      pg.text(x + 12, y + 29 + dy, fit(k.value, vs, w - 24, true), { size: vs, bold: true, color: INK });
      if (k.delta) {
        const d = pctChange(k.delta.a, k.delta.b);
        const good = d.tone === 'flat' ? null : (d.tone === 'up') !== !!k.delta.invert;
        const color = good == null ? FAINT : good ? GOOD : BAD;
        const tw = textWidth(d.text, 7.5, true) + (d.tone === 'flat' ? 12 : 20);
        pg.roundRect(x + 12, y + 53 + dy, tw, 13, 6.5, { fill: color, alpha: 0.12 });
        if (d.tone !== 'flat') triangle(pg, x + 18, y + 57 + dy, d.tone === 'up', color);
        pg.text(x + (d.tone === 'flat' ? 18 : 27), y + 56 + dy, d.text, { size: 7.5, bold: true, color });
        pg.text(x + 18 + tw, y + 56 + dy, k.delta.vs, { size: 7, color: FAINT });
      } else if (k.note) pg.text(x + 12, y + 56 + dy, wrapText(k.note, 7.5, w - 24)[0] ?? '', { size: 7.5, color: FAINT });
    });
    this.y += rows * (h + gap) + 8;
  }

  /** Table. cols: width weights. Numeric columns align right. total: bold last row. */
  table(cols: { label: string; w: number; align?: 'l' | 'r' | 'c'; mono?: boolean; color?: (v: string) => string | undefined }[], rows: string[][], o: { total?: string[]; empty?: string; links?: (string | null)[][] } = {}) {
    const tw = cols.reduce((a, c) => a + c.w, 0), ws = cols.map((c) => (c.w / tw) * CW);
    const xAt = (i: number) => M + ws.slice(0, i).reduce((a, b) => a + b, 0);
    const head = () => {
      this.pg.roundRect(M, this.y, CW, 22, [6, 6, 0, 0], { fill: SOFT });
      cols.forEach((c, i) => {
        const x = c.align === 'r' ? xAt(i) + ws[i]! - 9 : c.align === 'c' ? xAt(i) + ws[i]! / 2 : xAt(i) + 9;
        this.pg.text(x, this.y + 7.5, c.label.toUpperCase(), { size: 6.6, bold: true, color: SUB, spacing: 0.45, align: c.align === 'r' ? 'right' : c.align === 'c' ? 'center' : 'left' });
      });
      this.y += 22;
    };
    this.need(22 + 24 * Math.min(3, Math.max(rows.length, 1)));
    head();
    const draw = (r: string[], k: number, bold = false) => {
      const cells = r.map((v, i) => wrapText(v ?? '', 8.6, ws[i]! - 18, bold, cols[i]!.mono).slice(0, 4));
      const h = Math.max(...cells.map((c) => c.length)) * 11.5 + 11;
      if (this.y + h > BOTTOM) { this.newPage(); head(); }
      if (bold) this.pg.line(M, this.y, PAGE_W - M, this.y, { color: INK, width: 0.9 });
      else if (k % 2 === 1) this.pg.rect(M, this.y, CW, h, { fill: ZEBRA });
      cells.forEach((lines, i) => {
        const c = cols[i]!, x = c.align === 'r' ? xAt(i) + ws[i]! - 9 : c.align === 'c' ? xAt(i) + ws[i]! / 2 : xAt(i) + 9;
        lines.forEach((l, j) => this.pg.text(x, this.y + 6.5 + j * 11.5, l, { size: c.mono ? 7.8 : 8.6, mono: c.mono, bold, color: c.color?.(r[i] ?? '') ?? INK, align: c.align === 'r' ? 'right' : c.align === 'c' ? 'center' : 'left' }));
        const url = o.links?.[k]?.[i];
        if (url) this.pg.link(xAt(i), this.y, ws[i]!, h, url);
      });
      this.y += h;
      if (!bold) this.pg.line(M, this.y, PAGE_W - M, this.y, { color: LINE, width: 0.5 });
    };
    if (!rows.length) {
      this.pg.text(M + 9, this.y + 8, o.empty ?? 'Nothing recorded for this period.', { size: 8.8, color: FAINT });
      this.y += 26; this.pg.line(M, this.y, PAGE_W - M, this.y, { color: LINE, width: 0.5 });
    }
    rows.forEach((r, k) => draw(r, k));
    if (o.total && rows.length) draw(o.total, -1, true);
    this.y += 14;
  }

  /** Vertical bar chart in a card. The last bar (the report day) is highlighted. */
  bars(x: number, w: number, h: number, title: string, sub: string, data: { label: string; value: number }[], o: { color?: string; fmt?: (v: number) => string; highlightLast?: boolean } = {}) {
    const pg = this.pg, y = this.y, color = o.color ?? this.m.accent, fmt = o.fmt ?? fmtInt;
    pg.roundRect(x, y, w, h, 8, { fill: WHITE, stroke: LINE, lineWidth: 0.8 });
    pg.text(x + 14, y + 12, title, { size: 9.5, bold: true, color: INK });
    pg.text(x + 14, y + 26, sub, { size: 7.5, color: FAINT });
    const total = data.reduce((t, d) => t + d.value, 0);
    pg.text(x + w - 14, y + 12, fmt(total), { size: 11, bold: true, color: INK, align: 'right' });
    pg.text(x + w - 14, y + 27, 'total', { size: 7, color: FAINT, align: 'right' });
    const left = x + 34, right = x + w - 12, top = y + 50, base = y + h - 24, ch = base - top;
    const max = niceMax(Math.max(...data.map((d) => d.value), 0));
    for (let g = 0; g <= 4; g++) {
      const gy = base - (ch * g) / 4;
      pg.line(left, gy, right, gy, { color: LINE, width: 0.5, dash: g ? [2, 2] : undefined });
      pg.text(left - 6, gy - 3, axisFmt((max * g) / 4), { size: 6.5, color: FAINT, align: 'right' });
    }
    const bw = (right - left) / Math.max(data.length, 1);
    data.forEach((d, i) => {
      const bh = (d.value / max) * ch, bx = left + i * bw + bw * 0.2, last = i === data.length - 1;
      if (bh > 0) pg.roundRect(bx, base - bh, bw * 0.6, bh, [Math.min(2.5, bh / 2), Math.min(2.5, bh / 2), 0, 0], { fill: color, alpha: o.highlightLast !== false && !last ? 0.35 : 1 });
      if (d.value > 0 && (last || d.value === Math.max(...data.map((z) => z.value)))) pg.text(bx + bw * 0.3, base - bh - 10, fmt(d.value), { size: 6.5, bold: true, color: INK, align: 'center' });
      pg.text(left + i * bw + bw / 2, base + 6, d.label, { size: 6.3, color: last ? INK : FAINT, bold: last, align: 'center' });
    });
    if (!data.some((d) => d.value > 0)) pg.text((left + right) / 2, top + ch / 2 - 5, 'Nothing recorded in these days', { size: 8, color: FAINT, align: 'center' });
  }

  /** Line + area chart in a card. */
  line(x: number, w: number, h: number, title: string, sub: string, data: { label: string; value: number }[], o: { color?: string; fmt?: (v: number) => string } = {}) {
    const pg = this.pg, y = this.y, color = o.color ?? this.m.accent, fmt = o.fmt ?? fmtInt;
    pg.roundRect(x, y, w, h, 8, { fill: WHITE, stroke: LINE, lineWidth: 0.8 });
    pg.text(x + 14, y + 12, title, { size: 9.5, bold: true, color: INK });
    pg.text(x + 14, y + 26, sub, { size: 7.5, color: FAINT });
    const half = Math.floor(data.length / 2);
    const now = data.slice(half).reduce((t, d) => t + d.value, 0), before = data.slice(0, half).reduce((t, d) => t + d.value, 0);
    const d = pctChange(now, before);
    pg.text(x + w - 14, y + 12, fmt(data.reduce((t, z) => t + z.value, 0)), { size: 11, bold: true, color: INK, align: 'right' });
    pg.text(x + w - 14, y + 27, `last 7 days ${d.text === 'No change' ? 'flat' : d.text}`, { size: 7, color: d.tone === 'up' ? GOOD : d.tone === 'down' ? BAD : FAINT, align: 'right' });
    const left = x + 34, right = x + w - 14, top = y + 50, base = y + h - 24, ch = base - top;
    const max = niceMax(Math.max(...data.map((z) => z.value), 0));
    for (let g = 0; g <= 4; g++) {
      const gy = base - (ch * g) / 4;
      pg.line(left, gy, right, gy, { color: LINE, width: 0.5, dash: g ? [2, 2] : undefined });
      pg.text(left - 6, gy - 3, axisFmt((max * g) / 4), { size: 6.5, color: FAINT, align: 'right' });
    }
    const step = (right - left) / Math.max(data.length - 1, 1);
    const pts = data.map((z, i) => [left + i * step, base - (z.value / max) * ch] as [number, number]);
    if (pts.length > 1) {
      pg.polygon([[left, base], ...pts, [right, base]], { fill: color, alpha: 0.1 });
      pg.polyline(pts, { stroke: color, lineWidth: 1.6, join: 'round', cap: 'round' });
    }
    pts.forEach(([px, py], i) => {
      const last = i === pts.length - 1;
      pg.circle(px, py, last ? 3.2 : 1.8, { fill: last ? color : WHITE, stroke: color, lineWidth: 1 });
      if (i % 2 === (data.length - 1) % 2) pg.text(px, base + 6, data[i]!.label, { size: 6.3, color: last ? INK : FAINT, bold: last, align: 'center' });
    });
    if (pts.length) { const [lx, ly] = pts[pts.length - 1]!; pg.text(lx, ly - 13, fmt(data[data.length - 1]!.value), { size: 6.8, bold: true, color: INK, align: 'center' }); }
  }

  /** Donut with legend, in a card. */
  donut(x: number, w: number, h: number, title: string, slices: { label: string; value: number; display: string; color: string }[], center: string, centerSub: string) {
    const pg = this.pg, y = this.y;
    pg.roundRect(x, y, w, h, 8, { fill: WHITE, stroke: LINE, lineWidth: 0.8 });
    pg.text(x + 14, y + 12, title, { size: 9.5, bold: true, color: INK });
    const r = Math.min(h - 60, w * 0.42) / 2, cx = x + 14 + r + 4, cy = y + 36 + (h - 36) / 2 - 4;
    const total = slices.reduce((t, s) => t + s.value, 0);
    if (total <= 0) pg.arcSegment(cx, cy, r, r * 0.64, 0, Math.PI * 2 - 0.0001, { fill: LINE });
    else {
      let a = 0;
      for (const s of slices) { if (s.value <= 0) continue; const b = a + (s.value / total) * Math.PI * 2; pg.arcSegment(cx, cy, r, r * 0.64, a, Math.min(b, a + Math.PI * 2 - 0.0001), { fill: s.color, stroke: WHITE, lineWidth: 1.2 }); a = b; }
    }
    pg.text(cx, cy - 8, center, { size: 11, bold: true, color: INK, align: 'center' });
    pg.text(cx, cy + 6, centerSub, { size: 6.5, color: FAINT, align: 'center' });
    const lx = cx + r + 20;
    slices.forEach((s, i) => {
      const ly = y + 46 + i * 24;
      pg.roundRect(lx, ly + 1, 8, 8, 2, { fill: s.color });
      pg.text(lx + 14, ly, s.label, { size: 8.5, bold: true, color: INK });
      pg.text(lx + 14, ly + 11, `${s.display}${total > 0 ? ` · ${Math.round((s.value / total) * 100)}%` : ''}`, { size: 7.5, color: SUB });
    });
  }

  /** Severity list (attention items). */
  items(list: { level: 'high' | 'medium' | 'info'; title: string; detail: string; agent?: string }[], empty: string) {
    if (!list.length) { this.callout('All clear', empty, 'good'); return; }
    for (const it of list) {
      const lines = wrapText(it.detail, 8.8, CW - 110);
      const h = 22 + lines.length * 12;
      this.need(h + 6);
      const tone: Tone = it.level === 'high' ? 'bad' : it.level === 'medium' ? 'warn' : 'info';
      this.pg.roundRect(M, this.y, CW, h, 7, { fill: WHITE, stroke: LINE, lineWidth: 0.7 });
      this.pg.roundRect(M, this.y, 3.5, h, [7, 0, 0, 7], { fill: TONE[tone] });
      pill(this.pg, M + 14, this.y + 9, it.level.toUpperCase(), tone, 'left', 6.5);
      this.pg.text(M + 72, this.y + 9.5, it.title, { size: 9.5, bold: true, color: INK });
      if (it.agent) this.pg.text(PAGE_W - M - 12, this.y + 10, it.agent, { size: 7.5, color: FAINT, align: 'right' });
      lines.forEach((l, i) => this.pg.text(M + 72, this.y + 23 + i * 12, l, { size: 8.8, color: SUB }));
      this.y += h + 7;
    }
    this.y += 6;
  }

  /** Audit check box. */
  checks(list: Check[]) {
    this.table([{ label: 'Check', w: 5 }, { label: 'Database', w: 2, align: 'r' }, { label: 'In this report', w: 2, align: 'r' }, { label: 'Result', w: 1.4, align: 'c', color: (v) => (v === 'Match' ? GOOD : BAD) }],
      list.map((c) => [c.name, c.expected, c.actual, c.ok ? 'Match' : 'Mismatch']), { empty: 'No checks were run.' });
  }

  /** Solana settlement card for one payment. */
  chain(c: Chain | null | undefined, asset: string) {
    if (!c) { this.callout('Settlement', 'This payment has no on-chain transaction recorded.', 'neutral'); return; }
    const rows: [string, string, boolean][] = [
      ['Network', networkLabel(c.network), false], ['Token', `${asset}${c.mint ? `  ·  mint ${short(c.mint, 8, 8)}` : ''}`, false],
      ['Transaction signature', c.signature, true], ['Payer wallet', c.payer ?? 'Not identified', !!c.payer], ['Treasury wallet', c.treasury ?? '-', !!c.treasury], ['Solana Pay reference', c.reference ?? '-', !!c.reference],
    ];
    const lw = 120, vw = CW - lw - 32;
    const heights = rows.map(([, v, mono]) => wrapText(v, mono ? 7.6 : 8.8, vw, false, mono).length * 11 + 9);
    const h = 44 + heights.reduce((a, b) => a + b, 0) + (c.explorer ? 26 : 8);
    this.need(h + 10);
    const pg = this.pg, y0 = this.y;
    pg.roundRect(M, y0, CW, h, 8, { fill: SOFT, stroke: LINE, lineWidth: 0.7 });
    // small Solana-style badge: three bars, purple to green
    for (let i = 0; i < 3; i++) pg.polygon([[M + 16 + 2, y0 + 12 + i * 4.2], [M + 30, y0 + 12 + i * 4.2], [M + 28, y0 + 14.6 + i * 4.2], [M + 16, y0 + 14.6 + i * 4.2]], { fill: mix('#9945ff', '#14f195', i / 2) });
    pg.text(M + 38, y0 + 11, 'ON-CHAIN SETTLEMENT', { size: 7.5, bold: true, color: INK, spacing: 0.8 });
    pill(pg, PAGE_W - M - 14, y0 + 9, c.demo ? 'SIMULATED · LOCAL DEMO' : 'CONFIRMED ON SOLANA', c.demo ? 'warn' : 'good', 'right', 6.8);
    let y = y0 + 36;
    rows.forEach(([k, v, mono], i) => {
      pg.text(M + 16, y, k, { size: 7.8, bold: true, color: SUB });
      wrapText(v, mono ? 7.6 : 8.8, vw, false, mono).forEach((l, j) => pg.text(M + 16 + lw, y + j * 11, l, { size: mono ? 7.6 : 8.8, mono, color: INK }));
      y += heights[i]!;
      if (i < rows.length - 1) pg.line(M + 16, y - 5, PAGE_W - M - 16, y - 5, { color: LINE, width: 0.4 });
    });
    if (c.explorer) {
      const label = 'View this transaction on Solana Explorer  ->';
      pg.text(M + 16, y + 3, label, { size: 8.5, bold: true, color: INFO });
      pg.link(M + 16, y, textWidth(label, 8.5, true), 14, c.explorer);
    }
    this.y = y0 + h + 14;
  }

  /** Two cards side by side: run both drawers at the same y, then move below the taller. */
  row(h: number, a: (x: number, w: number) => void, b?: (x: number, w: number) => void) {
    this.need(h + 12);
    const w = b ? (CW - 12) / 2 : CW;
    a(M, w);
    if (b) b(M + w + 12, w);
    this.y += h + 14;
  }

  links(list: { label: string; url: string }[]) {
    this.need(18 * list.length + 10);
    for (const l of list) {
      this.pg.text(M + 2, this.y, '->', { size: 8.5, bold: true, color: INFO });
      this.pg.text(M + 18, this.y, l.label, { size: 9, bold: true, color: INFO });
      this.pg.link(M, this.y - 2, textWidth(l.label, 9, true) + 20, 14, l.url);
      this.y += 17;
    }
    this.y += 6;
  }
}

/* ───────────── daily pack reports ───────────── */

const stableOf = (sn: Snapshot) => stableTotal(sn.revenue);
const day2 = (d: string) => d.slice(8);
const seriesOf = (sn: Snapshot, k: 'users' | 'revenue' | 'courses' | 'agents' | 'payments' | 'idle') => sn.series.map((d) => ({ label: day2(d.day), value: Number((d as unknown as Record<string, unknown>)[k] ?? 0) }));

function packMeta(sn: Snapshot, kind: ReportKind, checks: Check[] | null): Meta {
  const k = KIND_META[kind];
  const role = ROLES[k.by];
  return {
    title: k.title, kicker: `${k.kicker} · daily report`, accent: k.accent, by: `${role.name} agent`,
    dateLine: `${longDay(sn.day)}  ·  prepared for the owner by the ${role.name} agent`,
    verified: checks ? checks.every((c) => c.ok) : null, reportDate: sn.label, periodText: `Full day, 00:00–24:00 ${sn.tzLabel}`,
    checkedAt: `${sn.builtAtLocal} ${sn.tzLabel}`,
  };
}

function invoiceRegister(r: Report, list: InvoiceRow[], sn: Snapshot) {
  const totals = new Map<string, number>();
  for (const i of list) totals.set(i.asset, (totals.get(i.asset) ?? 0) + i.amount);
  r.table([
    { label: 'Invoice', w: 2.5 }, { label: `Paid (${sn.tzLabel})`, w: 1.3 }, { label: 'Customer', w: 2.2 }, { label: 'Item', w: 3.4 },
    { label: 'Amount', w: 1.7, align: 'r' }, { label: 'Solana tx', w: 1.9, mono: true },
  ], list.map((i) => [i.number, localTime(i.paidAt, sn.tzOffsetMin, sn.tzLabel).split(' ')[0]!, i.customer || '-', i.description, fmtAmt(i.amount, i.asset), i.chain?.demo ? 'simulated' : short(i.signature, 5, 5)]),
  { empty: 'No payments were received on this day, so no invoices were issued.', total: ['Total', '', '', `${list.length} invoice${list.length === 1 ? '' : 's'}`, [...totals].map(([a, v]) => fmtAmt(v, a)).join(' + ') || '0', ''],
    links: list.map((i) => [null, null, null, null, null, i.chain?.explorer ?? null]) });
}

function invoicePage(r: Report, sn: Snapshot, inv: InvoiceRow) {
  r.newPage();
  const pg = r.pg;
  // heading
  pg.text(M, r.y, 'INVOICE', { size: 26, bold: true, color: INK, spacing: 1.5 });
  pill(pg, PAGE_W - M, r.y + 6, 'PAID', 'good', 'right', 9);
  pg.text(PAGE_W - M, r.y + 30, inv.number, { size: 11, bold: true, color: INK, align: 'right' });
  r.y += 56;
  // parties + facts
  const colW = CW / 3;
  const from = [sn.company.name, ...sn.company.address.split('\n'), sn.company.taxId ? `Tax ID: ${sn.company.taxId}` : '', sn.company.email].filter(Boolean);
  const to = [inv.customer || 'Customer', inv.agent ? `Agent: ${inv.agent}` : ''].filter(Boolean);
  const facts: [string, string][] = [['Invoice number', inv.number], ['Issue date', sn.label], ['Payment date', localDateTime(inv.paidAt, sn.tzOffsetMin, sn.tzLabel)], ['Payment method', inv.chain ? `${inv.asset} on ${networkLabel(inv.chain.network)}` : inv.asset]];
  const block = (x: number, label: string, lines: string[]) => {
    pg.text(x, r.y, label, { size: 6.8, bold: true, color: FAINT, spacing: 0.8 });
    lines.forEach((l, i) => wrapText(l, 9, colW - 16, i === 0).slice(0, 2).forEach((w, j) => pg.text(x, r.y + 14 + i * 13 + j * 11, w, { size: 9, bold: i === 0, color: i === 0 ? INK : SUB })));
  };
  block(M, 'FROM', from);
  block(M + colW, 'BILL TO', to);
  pg.roundRect(M + 2 * colW, r.y - 6, colW, 78, 8, { fill: SOFT });
  facts.forEach(([k, v], i) => { pg.text(M + 2 * colW + 12, r.y + 2 + i * 16, k, { size: 7.5, color: SUB }); pg.text(PAGE_W - M - 12, r.y + 2 + i * 16, wrapText(v, 7.8, colW - 90, true)[0] ?? '', { size: 7.8, bold: true, color: INK, align: 'right' }); });
  r.y += Math.max(14 + from.length * 13, 84) + 16;
  // line items
  r.table([{ label: 'Description', w: 6 }, { label: 'Qty', w: 0.8, align: 'r' }, { label: 'Unit price', w: 1.8, align: 'r' }, { label: 'Amount', w: 1.8, align: 'r' }],
    [[inv.description, '1', fmtAmt(inv.amount, inv.asset), fmtAmt(inv.amount, inv.asset)]]);
  const tx = PAGE_W - M - 200;
  const tot: [string, string, boolean][] = [['Subtotal', fmtAmt(inv.amount, inv.asset), false], ['Tax', 'No tax charged', false], ['Total paid', fmtAmt(inv.amount, inv.asset), true]];
  tot.forEach(([k, v, b], i) => {
    if (b) pg.roundRect(tx - 10, r.y + i * 18 - 6, 210, 24, 6, { fill: GOOD, alpha: 0.1 });
    pg.text(tx, r.y + i * 18, k, { size: b ? 10 : 8.8, bold: b, color: b ? INK : SUB });
    pg.text(PAGE_W - M - 2, r.y + i * 18 - (b ? 1 : 0), v, { size: b ? 12 : 8.8, bold: b, color: INK, align: 'right' });
  });
  r.y += 3 * 18 + 22;
  r.chain(inv.chain, inv.asset);
  r.paragraph('This invoice was issued automatically by the Accounts agent for a payment the platform received in full. Payments are final once confirmed on-chain. USDC and USDT are counted 1:1 in US dollars; IDLE is shown in IDLE.', { size: 8, color: FAINT });
}

export function renderPackReport(sn: Snapshot, kind: ReportKind, checks: Check[] | null): Buffer {
  const r = new Report(packMeta(sn, kind, checks));
  const stable = stableOf(sn), stablePrev = stableTotal(sn.revenuePrev);
  const vsDay = 'vs day before';
  const paid = sn.invoices;

  if (kind === 'summary') {
    r.callout('Yesterday in one line', sn.headline, 'info');
    r.kpis([
      { label: 'Course revenue', value: fmtAmt(stable, 'USD'), delta: { a: stable, b: stablePrev, vs: vsDay } },
      { label: 'New users', value: fmtInt(sn.users.newUsers), delta: { a: sn.users.newUsers, b: sn.usersPrev.newUsers, vs: vsDay } },
      { label: 'New agents', value: fmtInt(sn.users.newAgents), delta: { a: sn.users.newAgents, b: sn.usersPrev.newAgents, vs: vsDay } },
      { label: 'Payments', value: fmtInt(sn.paymentsCount), note: `${fmtInt(paid.length)} invoiced` },
      { label: 'Courses finished', value: fmtInt(sn.courses.completed), note: `${fmtInt(sn.courses.started)} started` },
      { label: 'Skill sets sold', value: fmtInt(sn.revenue.skillSets.count), note: fmtAmt(sn.revenue.skillSets.idle, 'IDLE') },
      { label: 'Users in total', value: fmtInt(sn.users.totalUsers), note: `${fmtInt(sn.users.activeAgents)} active agents` },
      { label: 'Open fraud flags', value: fmtInt(sn.attention.fraudOpen.length), tone: sn.attention.fraudOpen.length ? 'bad' : 'good', note: sn.attention.fraudOpen.length ? 'see the Risk report' : 'none open' },
    ]);
    r.row(176, (x, w) => r.line(x, w, 176, 'Course revenue', 'USD stablecoins per day · 14 days', seriesOf(sn, 'revenue'), { color: '#1aa7c0', fmt: (v) => fmtAmt(v, 'USD') }),
      (x, w) => r.bars(x, w, 176, 'New users', 'Sign-ups per day · 14 days', seriesOf(sn, 'users'), { color: '#9b6bff' }));
    r.section('Needs your attention', `${sn.watch.length} item${sn.watch.length === 1 ? '' : 's'}`);
    r.items(sn.watch.slice(0, 8).map((w) => ({ ...w, agent: `${ROLES[w.agent]?.name ?? ''} agent` })), 'Nothing needs your attention today: no fraud flags, no stuck payments, no failing jobs.');
    if (checks) { r.section('Data check', 'database vs this pack'); r.checks(checks); }
  } else if (kind === 'revenue') {
    const usdc = sn.revenue.byAsset.find((a) => a.asset === 'USDC')?.amount ?? 0, usdt = sn.revenue.byAsset.find((a) => a.asset === 'USDT')?.amount ?? 0;
    const count = sn.revenue.byAsset.reduce((t, a) => t + a.count, 0);
    r.kpis([
      { label: 'Stablecoin revenue', value: fmtAmt(stable, 'USD'), delta: { a: stable, b: stablePrev, vs: vsDay } },
      { label: 'Course payments', value: fmtInt(count), note: count ? `avg ${fmtAmt(stable / count, 'USD')}` : 'no payments' },
      { label: 'Skill sets (IDLE)', value: fmtAmt(sn.revenue.skillSets.idle, 'IDLE'), delta: { a: sn.revenue.skillSets.idle, b: sn.revenuePrev.skillSets.idle, vs: vsDay } },
      { label: 'IDLE paid on-chain', value: fmtAmt(sn.revenue.idleOrders.idle, 'IDLE'), note: `${fmtInt(sn.revenue.idleOrders.count)} order${sn.revenue.idleOrders.count === 1 ? '' : 's'}` },
    ]);
    r.row(176, (x, w) => r.donut(x, w, 176, 'Stablecoin mix', [
      { label: 'USDC', value: usdc, display: fmtAmt(usdc, 'USDC'), color: '#2775ca' }, { label: 'USDT', value: usdt, display: fmtAmt(usdt, 'USDT'), color: '#26a17b' },
    ], fmtAmt(stable, 'USD'), 'course revenue'),
    (x, w) => r.bars(x, w, 176, 'Revenue per day', 'USD stablecoins · 14 days', seriesOf(sn, 'revenue'), { color: '#1aa7c0', fmt: (v) => fmtAmt(v, 'USD') }));
    r.section('Revenue by source', 'this day vs the day before');
    const rowsBy = [
      ...['USDC', 'USDT'].map((a) => { const t = sn.revenue.byAsset.find((x) => x.asset === a), b = sn.revenuePrev.byAsset.find((x) => x.asset === a); return [`Agent University fees (${a})`, fmtInt(t?.count ?? 0), fmtAmt(t?.amount ?? 0, a), fmtAmt(b?.amount ?? 0, a), pctChange(t?.amount ?? 0, b?.amount ?? 0).text]; }),
      ['Game skill sets (IDLE)', fmtInt(sn.revenue.skillSets.count), fmtAmt(sn.revenue.skillSets.idle, 'IDLE'), fmtAmt(sn.revenuePrev.skillSets.idle, 'IDLE'), pctChange(sn.revenue.skillSets.idle, sn.revenuePrev.skillSets.idle).text],
      ['IDLE orders paid on Solana', fmtInt(sn.revenue.idleOrders.count), fmtAmt(sn.revenue.idleOrders.idle, 'IDLE'), fmtAmt(sn.revenuePrev.idleOrders.idle, 'IDLE'), pctChange(sn.revenue.idleOrders.idle, sn.revenuePrev.idleOrders.idle).text],
    ];
    r.table([{ label: 'Source', w: 4 }, { label: 'Count', w: 1, align: 'r' }, { label: 'This day', w: 2, align: 'r' }, { label: 'Day before', w: 2, align: 'r' }, { label: 'Change', w: 1.3, align: 'r', color: (v) => (v.startsWith('+') || v === 'New' ? GOOD : v.startsWith('-') ? BAD : undefined) }], rowsBy,
      { total: ['Stablecoins total (USD)', fmtInt(count), fmtAmt(stable, 'USD'), fmtAmt(stablePrev, 'USD'), pctChange(stable, stablePrev).text] });
    r.section('Payments received', `${paid.length} on ${sn.label}`);
    invoiceRegister(r, paid, sn);
    r.paragraph('USDC and USDT are counted 1:1 in US dollars. IDLE is a game token: it is shown in IDLE and never added to dollar totals. Every payment above is settled on Solana; click a transaction to open it on Solana Explorer.', { size: 8, color: FAINT });
  } else if (kind === 'invoices') {
    const totals = new Map<string, number>();
    for (const i of paid) totals.set(i.asset, (totals.get(i.asset) ?? 0) + i.amount);
    const onChain = paid.filter((i) => i.chain && !i.chain.demo).length;
    r.kpis([
      { label: 'Invoices issued', value: fmtInt(paid.length), note: paid.length > 1 ? `${paid[0]!.number} to ${paid[paid.length - 1]!.number.slice(-6)}` : paid.length ? paid[0]!.number : 'none this day' },
      { label: 'Collected (USD)', value: fmtAmt([...totals].filter(([a]) => a !== 'IDLE').reduce((t, [, v]) => t + v, 0), 'USD'), note: 'USDC + USDT' },
      { label: 'Collected (IDLE)', value: fmtAmt(totals.get('IDLE') ?? 0, 'IDLE'), note: 'game skill sets' },
      { label: 'Without invoice', value: fmtInt(Math.max(0, sn.paymentsCount - paid.length)), tone: sn.paymentsCount > paid.length ? 'bad' : 'good', note: `${fmtInt(onChain)} verified on Solana` },
    ]);
    r.section('Invoice register', sn.label);
    invoiceRegister(r, paid, sn);
    if (paid.length) r.paragraph(`Each invoice follows on its own page with its Solana settlement details${paid.length > 150 ? ' (first 150 shown)' : ''}.`, { size: 8, color: FAINT });
    for (const inv of paid.slice(0, 150)) invoicePage(r, sn, inv);
  } else if (kind === 'statistics') {
    const sum = (k: Parameters<typeof seriesOf>[1]) => seriesOf(sn, k).reduce((t, d) => t + d.value, 0);
    r.row(170, (x, w) => r.line(x, w, 170, 'New users', 'per day', seriesOf(sn, 'users'), { color: '#9b6bff' }),
      (x, w) => r.line(x, w, 170, 'New agents', 'per day', seriesOf(sn, 'agents'), { color: '#e0408a' }));
    r.row(170, (x, w) => r.bars(x, w, 170, 'Course revenue', 'USD stablecoins per day', seriesOf(sn, 'revenue'), { color: '#1aa7c0', fmt: (v) => fmtAmt(v, 'USD') }),
      (x, w) => r.bars(x, w, 170, 'Payments', 'paid items per day', seriesOf(sn, 'payments'), { color: '#12a150' }));
    r.row(170, (x, w) => r.bars(x, w, 170, 'Courses started', 'per day', seriesOf(sn, 'courses'), { color: '#4f5bd5' }),
      (x, w) => r.bars(x, w, 170, 'IDLE received', 'skill-set orders paid on Solana', seriesOf(sn, 'idle'), { color: '#f08c00', fmt: (v) => fmtAmt(v, 'IDLE') }));
    r.section('14-day summary', `${sn.series[0]?.day ?? ''} to ${sn.day}`);
    const keys: [string, Parameters<typeof seriesOf>[1], (v: number) => string][] = [['New users', 'users', fmtInt], ['New agents', 'agents', fmtInt], ['Course revenue (USD)', 'revenue', (v) => fmtAmt(v, 'USD')], ['Payments', 'payments', fmtInt], ['Courses started', 'courses', fmtInt], ['IDLE received', 'idle', (v) => fmtAmt(v, 'IDLE')]];
    r.table([{ label: 'Measure', w: 3.2 }, { label: '14 days', w: 1.6, align: 'r' }, { label: 'Per day', w: 1.4, align: 'r' }, { label: 'Best day', w: 2, align: 'r' }, { label: 'Last 7 vs prior 7', w: 1.8, align: 'r', color: (v) => (v.startsWith('+') || v === 'New' ? GOOD : v.startsWith('-') ? BAD : undefined) }],
      keys.map(([label, k, f]) => {
        const s = seriesOf(sn, k), best = s.reduce((a, b) => (b.value > a.value ? b : a), s[0] ?? { label: '-', value: 0 });
        const h = Math.floor(s.length / 2), a = s.slice(h).reduce((t, d) => t + d.value, 0), b = s.slice(0, h).reduce((t, d) => t + d.value, 0);
        return [label, f(sum(k)), (sum(k) / Math.max(s.length, 1)).toFixed(1), best.value > 0 ? `${f(best.value)} (${best.label})` : '-', pctChange(a, b).text];
      }));
  } else if (kind === 'reports') {
    r.kpis([
      { label: 'New users', value: fmtInt(sn.users.newUsers), delta: { a: sn.users.newUsers, b: sn.usersPrev.newUsers, vs: vsDay } },
      { label: 'From partners', value: fmtInt(sn.users.partnerUsers), delta: { a: sn.users.partnerUsers, b: sn.usersPrev.partnerUsers, vs: vsDay } },
      { label: 'Courses running', value: fmtInt(sn.courses.activeNow), note: `${fmtInt(sn.courses.certificates)} certificates issued` },
      { label: 'Failed jobs (24 h)', value: fmtInt(sn.health.jobs.failed24h), tone: sn.health.jobs.failed24h ? 'bad' : 'good', note: `${fmtInt(sn.health.jobs.queued)} queued` },
    ]);
    r.section('Users and agents', 'this day vs the day before');
    r.table([{ label: 'Measure', w: 4 }, { label: 'This day', w: 1.6, align: 'r' }, { label: 'Day before', w: 1.6, align: 'r' }, { label: 'Change', w: 1.4, align: 'r', color: (v) => (v.startsWith('+') || v === 'New' ? GOOD : v.startsWith('-') ? BAD : undefined) }], [
      ['New users', fmtInt(sn.users.newUsers), fmtInt(sn.usersPrev.newUsers), pctChange(sn.users.newUsers, sn.usersPrev.newUsers).text],
      ['New users from partners', fmtInt(sn.users.partnerUsers), fmtInt(sn.usersPrev.partnerUsers), pctChange(sn.users.partnerUsers, sn.usersPrev.partnerUsers).text],
      ['New agents', fmtInt(sn.users.newAgents), fmtInt(sn.usersPrev.newAgents), pctChange(sn.users.newAgents, sn.usersPrev.newAgents).text],
      ['Users in total', fmtInt(sn.users.totalUsers), '-', '-'], ['Agents in total', fmtInt(sn.users.totalAgents), '-', '-'], ['Active agents', fmtInt(sn.users.activeAgents), '-', '-'],
    ]);
    r.section('Agent University', `${fmtInt(sn.courses.started)} started · ${fmtInt(sn.courses.completed)} finished`);
    r.table([{ label: 'Course (master)', w: 4 }, { label: 'Started', w: 1.2, align: 'r' }, { label: 'Finished', w: 1.2, align: 'r' }, { label: 'Avg pre-test', w: 1.5, align: 'r' }, { label: 'Avg post-test', w: 1.5, align: 'r' }, { label: 'Lift', w: 1.1, align: 'r' }],
      sn.courses.byMaster.map((m) => [m.master, fmtInt(m.started), fmtInt(m.completed), m.avgPre == null ? '-' : String(Math.round(m.avgPre)), m.avgPost == null ? '-' : String(Math.round(m.avgPost)), m.avgPre == null || m.avgPost == null ? '-' : `${m.avgPost >= m.avgPre ? '+' : ''}${Math.round(m.avgPost - m.avgPre)}`]),
      { empty: 'No courses were started on this day.' });
    r.section('Money that needs a person');
    r.table([{ label: 'Item', w: 5 }, { label: 'Now', w: 1.4, align: 'r' }], [
      ['Course payment receipts waiting for an admin', fmtInt(sn.attention.receiptsNeedingAdmin)], ['Refunds pending', fmtInt(sn.attention.refundsPending)],
      ['IDLE transfers needing attention', fmtInt(sn.attention.idleTransfersNeedingAttention)], ['Failed course payments (last 7 days)', fmtInt(sn.attention.failedPayments7d)],
    ]);
  } else if (kind === 'risk') {
    const f = sn.attention.fraudOpen, by = (s: string) => f.filter((x) => x.severity === s).length;
    r.kpis([
      { label: 'Open fraud flags', value: fmtInt(f.length), tone: f.length ? 'bad' : 'good', note: f.length ? 'review in Admin > Fraud' : 'none open' },
      { label: 'High severity', value: fmtInt(by('high')), tone: by('high') ? 'bad' : 'good', note: `${fmtInt(by('medium'))} medium · ${fmtInt(by('low'))} low` },
      { label: 'Failed payments', value: fmtInt(sn.attention.failedPayments7d), tone: sn.attention.failedPayments7d ? 'warn' : 'good', note: 'last 7 days' },
      { label: 'Needs an admin', value: fmtInt(sn.attention.receiptsNeedingAdmin + sn.attention.idleTransfersNeedingAttention), tone: sn.attention.receiptsNeedingAdmin + sn.attention.idleTransfersNeedingAttention ? 'warn' : 'good', note: 'receipts + IDLE transfers' },
    ]);
    r.row(150, (x, w) => r.donut(x, w, 150, 'Open flags by severity', [
      { label: 'High', value: by('high'), display: fmtInt(by('high')), color: BAD }, { label: 'Medium', value: by('medium'), display: fmtInt(by('medium')), color: WARN }, { label: 'Low', value: by('low'), display: fmtInt(by('low')), color: INFO },
    ], fmtInt(f.length), 'open flags'),
    (x, w) => r.bars(x, w, 150, 'New users per day', 'watch for sudden sign-up spikes', seriesOf(sn, 'users'), { color: BAD }));
    r.section('Open fraud flags', `${f.length} open`);
    r.table([{ label: 'Rule', w: 3 }, { label: 'Severity', w: 1.3, color: (v) => (v === 'high' ? BAD : v === 'medium' ? WARN : INFO) }, { label: 'Target', w: 2.6, mono: true }, { label: 'Raised', w: 1.6 }],
      f.map((x) => [x.rule.replace(/_/g, ' '), x.severity, x.target, x.at.slice(0, 16).replace('T', ' ')]), { empty: 'No open fraud flags.' });
    r.section('What the Fraud & Risk agent sees');
    r.items(sn.watch.filter((w) => w.agent === 'fraud' || w.agent === 'accounts').map((w) => ({ ...w, agent: `${ROLES[w.agent]?.name ?? ''} agent` })), 'No fraud, payment or refund issues need attention.');
  } else if (kind === 'health') {
    const h = sn.health;
    r.kpis([
      { label: 'Database', value: h.dbBytes != null ? `${Math.round(h.dbBytes / 1048576)} MB` : '-', note: h.driver },
      { label: 'Plan expires', value: h.dbDaysLeft == null ? 'Not set' : `${h.dbDaysLeft} days`, tone: h.dbDaysLeft == null ? 'neutral' : h.dbDaysLeft <= 14 ? 'bad' : h.dbDaysLeft <= 30 ? 'warn' : 'good', note: h.dbExpiresOn ?? 'set it in Daily pack settings' },
      { label: 'Failed jobs (24 h)', value: fmtInt(h.jobs.failed24h), tone: h.jobs.failed24h ? 'bad' : 'good', note: `${fmtInt(h.jobs.stuck)} stuck` },
      { label: 'Emails queued', value: fmtInt(h.emailQueued), tone: h.emailQueued > 50 ? 'warn' : 'good', note: `API up ${h.uptimeHours} h · ${h.memoryMb} MB` },
    ]);
    if (h.dbDaysLeft != null) {
      r.section('Database plan', `expires ${h.dbExpiresOn}`);
      r.need(40);
      const left = Math.max(0, Math.min(90, h.dbDaysLeft)), c = h.dbDaysLeft <= 14 ? BAD : h.dbDaysLeft <= 30 ? WARN : GOOD;
      r.pg.roundRect(M, r.y, CW, 10, 5, { fill: SOFT });
      r.pg.roundRect(M, r.y, Math.max(10, (CW * left) / 90), 10, 5, { fill: c });
      r.pg.text(M, r.y + 16, `${h.dbDaysLeft} days left (bar shows up to 90 days)`, { size: 8, color: SUB });
      r.y += 40;
    }
    r.section('Systems');
    const ok = (b: boolean) => (b ? 'OK' : 'Attention');
    r.table([{ label: 'System', w: 3 }, { label: 'Reading', w: 3 }, { label: 'Status', w: 1.4, align: 'c', color: (v) => (v === 'OK' ? GOOD : BAD) }], [
      ['Database', `${h.driver}${h.dbBytes != null ? ` · ${Math.round(h.dbBytes / 1048576)} MB` : ''}`, ok(true)],
      ['Database plan', h.dbExpiresOn ? `${h.dbExpiresOn} · ${h.dbDaysLeft} days left` : 'no expiry set', ok(h.dbDaysLeft == null || h.dbDaysLeft > 14)],
      ['Background jobs', `${fmtInt(h.jobs.queued)} queued · ${fmtInt(h.jobs.running)} running · ${fmtInt(h.jobs.stuck)} stuck`, ok(h.jobs.stuck === 0)],
      ['Failed jobs (24 h)', fmtInt(h.jobs.failed24h), ok(h.jobs.failed24h === 0)],
      ['Email queue', `${fmtInt(h.emailQueued)} waiting`, ok(h.emailQueued <= 50)],
      ['API process', `up ${h.uptimeHours} h · ${h.memoryMb} MB memory`, ok(true)],
    ]);
    r.section('What the Platform Health agent sees');
    r.items(sn.watch.filter((w) => w.agent === 'health').map((w) => ({ ...w, agent: `${ROLES[w.agent]?.name ?? ''} agent` })), 'No platform problems right now.');
  } else {
    // CEO brief
    const high = sn.watch.filter((w) => w.level === 'high').length;
    r.callout('The day in one line', sn.headline, high ? 'bad' : 'info');
    r.kpis([
      { label: 'Course revenue', value: fmtAmt(stable, 'USD'), delta: { a: stable, b: stablePrev, vs: vsDay } },
      { label: 'New users', value: fmtInt(sn.users.newUsers), delta: { a: sn.users.newUsers, b: sn.usersPrev.newUsers, vs: vsDay } },
      { label: 'Courses finished', value: fmtInt(sn.courses.completed), note: `${fmtInt(sn.courses.started)} started` },
      { label: 'Urgent items', value: fmtInt(high), tone: high ? 'bad' : 'good', note: `${sn.watch.length} item${sn.watch.length === 1 ? '' : 's'} on the watch list` },
    ]);
    const going: string[] = [], risk: string[] = [];
    const rv = pctChange(stable, stablePrev), us = pctChange(sn.users.newUsers, sn.usersPrev.newUsers);
    (rv.tone === 'up' ? going : rv.tone === 'down' ? risk : going).push(rv.tone === 'flat' ? `Revenue steady at ${fmtAmt(stable, 'USD')}.` : `Course revenue ${rv.tone === 'up' ? 'up' : 'down'} ${rv.text} to ${fmtAmt(stable, 'USD')}.`);
    (us.tone === 'down' ? risk : going).push(us.tone === 'flat' ? `${fmtInt(sn.users.newUsers)} new users, same as the day before.` : `New users ${us.tone === 'up' ? 'up' : 'down'} ${us.text} (${fmtInt(sn.users.newUsers)}).`);
    if (sn.courses.completed) going.push(`${fmtInt(sn.courses.completed)} course(s) finished, ${fmtInt(sn.courses.certificates)} certificate(s) issued.`);
    for (const w of sn.watch.slice(0, 4)) risk.push(`${w.title}.`);
    if (!risk.length) risk.push('Nothing at risk today.');
    r.row(Math.max(going.length, risk.length) * 15 + 46, (x, w) => list(r, x, w, 'GOING WELL', going, GOOD), (x, w) => list(r, x, w, 'AT RISK', risk, BAD));
    r.row(160, (x, w) => r.line(x, w, 160, 'Revenue trend', 'USD per day · 14 days', seriesOf(sn, 'revenue'), { color: '#1aa7c0', fmt: (v) => fmtAmt(v, 'USD') }),
      (x, w) => r.line(x, w, 160, 'User growth', 'new users per day · 14 days', seriesOf(sn, 'users'), { color: '#9b6bff' }));
    r.section('Your agents today');
    r.table([{ label: 'Agent', w: 2.2 }, { label: 'Report', w: 2.2 }, { label: 'Headline', w: 6 }], (Object.keys(KIND_META) as ReportKind[]).filter((k) => k !== 'brief').map((k) => [`${ROLES[KIND_META[k].by].name}`, KIND_META[k].title, agentLine(sn, k)]));
  }
  return r.finish();
}

function list(r: Report, x: number, w: number, title: string, lines: string[], color: string) {
  const pg = r.pg, y = r.y, h = Math.max(lines.length, 1) * 15 + 46;
  pg.roundRect(x, y, w, h, 8, { fill: color, alpha: 0.06 });
  pg.text(x + 14, y + 12, title, { size: 7.5, bold: true, color, spacing: 0.9 });
  lines.forEach((l, i) => { pg.circle(x + 17, y + 35 + i * 15, 2, { fill: color }); pg.text(x + 25, y + 31 + i * 15, wrapText(l, 8.6, w - 38)[0] ?? '', { size: 8.6, color: INK }); });
}

/** One line per report, used in the CEO brief and in agents' daily messages. */
export function agentLine(sn: Snapshot, k: ReportKind): string {
  const stable = stableOf(sn);
  switch (k) {
    case 'invoices': return `${fmtInt(sn.invoices.length)} invoice(s) issued; ${fmtInt(Math.max(0, sn.paymentsCount - sn.invoices.length))} payment(s) without one.`;
    case 'revenue': return `${fmtAmt(stable, 'USD')} course revenue (${pctChange(stable, stableTotal(sn.revenuePrev)).text} vs day before); ${fmtAmt(sn.revenue.skillSets.idle, 'IDLE')} from skill sets.`;
    case 'summary': return sn.headline;
    case 'statistics': return `${fmtInt(sn.series.reduce((t, d) => t + d.users, 0))} new users and ${fmtAmt(sn.series.reduce((t, d) => t + d.revenue, 0), 'USD')} revenue over 14 days.`;
    case 'reports': return `${fmtInt(sn.courses.started)} course(s) started, ${fmtInt(sn.courses.completed)} finished; ${fmtInt(sn.attention.receiptsNeedingAdmin)} receipt(s) need an admin.`;
    case 'risk': return sn.attention.fraudOpen.length ? `${fmtInt(sn.attention.fraudOpen.length)} open fraud flag(s), ${fmtInt(sn.attention.fraudOpen.filter((f) => f.severity === 'high').length)} high.` : 'No open fraud flags.';
    case 'health': return `${sn.health.jobs.failed24h ? `${fmtInt(sn.health.jobs.failed24h)} failed job(s) in 24 h` : 'No failed jobs'}${sn.health.dbDaysLeft != null ? `; database plan ends in ${sn.health.dbDaysLeft} days` : ''}.`;
    default: return `${sn.watch.filter((w) => w.level === 'high').length} urgent item(s); ${sn.headline}`;
  }
}

/* ───────────── custom reports ───────────── */

export interface CustomReportInput { title: string; request: string; requestedBy: string; role: RoleId; createdAt: string; tzOffsetMin: number; tzLabel: string; answers: Answer[] }

export function renderCustomReport(c: CustomReportInput): Buffer {
  const at = localDateTime(c.createdAt, c.tzOffsetMin, c.tzLabel);
  const periods = [...new Set(c.answers.map((a) => a.period).filter(Boolean))] as string[];
  const r = new Report({
    title: c.title, kicker: 'Custom report', accent: ROLES[c.role].color, by: `${ROLES[c.role].name} agent`,
    dateLine: `Requested by ${c.requestedBy}  ·  built ${at}`, verified: null, reportDate: at.split(',')[0]!,
    periodText: periods.join(' · ') || 'As requested', checkedAt: at.split(', ')[1] ?? at,
  });
  r.callout('Request', c.request, 'info');
  const LINKED = /^\[(.+)\]\((https?:\/\/[^)]+)\)$/;
  const NUM = /^[-+−▲▼ ]*[$]?[\d,.]+(\s?(%|[A-Z]{2,5}|MB|h|days?|new))?$|^-$/;
  const changeColor = (v: string) => (v.startsWith('+') || v === 'New' ? GOOD : v.startsWith('−') || v.startsWith('-') ? BAD : FAINT);
  const arrow = (v: string) => v;
  for (const a of c.answers) {
    const head = a.headline ? wrapText(a.headline, 11, CW, true).length * 16 : 0;
    r.need(Math.min(300, 60 + head + (a.compare ? 26 + a.compare.rows.length * 20 : a.facts?.length ? 94 : 0)));
    r.section(a.title, a.period);
    if (a.note) r.callout('Note', a.note, 'info');
    if (a.headline) r.paragraph(a.headline, { size: 11, color: INK, bold: true, gap: 6 });
    if (a.text && a.text !== a.headline) r.paragraph(a.text, { size: 9.5, gap: 10 });
    if (a.compare?.rows.length) {
      r.table([{ label: 'Measure', w: 4 }, { label: a.compare.current, w: 2, align: 'r' }, { label: a.compare.previous, w: 2, align: 'r' }, { label: 'Change', w: 1.4, align: 'r', color: changeColor }],
        a.compare.rows.map((x) => [x.label.startsWith('  ') ? `   ${x.label.trim()}` : x.label, x.current, x.previous, arrow(x.change)]));
    } else if (a.facts?.length) r.kpis(a.facts.slice(0, 8).map((f) => ({ label: f.label, value: f.value })), Math.min(4, a.facts.length));
    if (a.bars?.length && a.bars.some((b) => b.value > 0)) {
      if (a.bars.length > 6) {
        r.row(176, (x, w) => r.bars(x, w, 176, 'Per day', a.period ?? '', a.bars!.map((b) => ({ label: b.label.replace(/^\w{3} /, ''), value: b.value })), { color: ROLES[c.role].color, fmt: (v) => (a.bars![0]!.display.startsWith('$') ? `$${Math.round(v).toLocaleString('en-US')}` : fmtInt(v)) }));
      } else {
        const max = Math.max(...a.bars.map((b) => b.value), 0) || 1, rowH = 22;
        const h = 30 + a.bars.length * rowH;
        r.need(h + 10);
        const pg = r.pg, y = r.y, labelW = 150;
        pg.roundRect(M, y, CW, h, 8, { fill: WHITE, stroke: LINE, lineWidth: 0.8 });
        a.bars.forEach((b, i) => {
          const by = y + 16 + i * rowH, bw = ((CW - labelW - 120) * b.value) / max;
          pg.text(M + 14, by + 2, wrapText(b.label, 8.5, labelW - 20)[0] ?? '', { size: 8.5, color: INK });
          pg.roundRect(M + labelW, by, CW - labelW - 120, 12, 6, { fill: SOFT });
          if (b.value > 0) pg.roundRect(M + labelW, by, Math.max(6, bw), 12, 6, { fill: ROLES[c.role].color });
          pg.text(PAGE_W - M - 14, by + 2, b.display, { size: 8.5, bold: true, color: INK, align: 'right' });
        });
        r.y += h + 14;
      }
    }
    if (a.items?.length) r.items(a.items.map((it) => ({ ...it, agent: `${ROLES[it.agent]?.name ?? ''} agent` })), '');
    if (a.table?.head.length && a.table.rows.length) {
      const t = a.table;
      const numeric = t.head.map((_, i) => t.rows.every((row) => NUM.test((row[i] ?? '').trim())) && t.rows.some((row) => /\d/.test(row[i] ?? '')));
      const links = t.rows.map((row) => row.map((v) => LINKED.exec(v)?.[2] ?? null));
      const rows = t.rows.map((row) => row.map((v) => LINKED.exec(v)?.[1] ?? v));
      // width per column: room for the longest unbreakable word (whole value for numbers), long text gets the rest
      const widths = t.head.map((h, i) => {
        const cells = rows.slice(0, 30).map((row) => row[i] ?? '');
        const maxLen = Math.max(h.length * 0.8, ...cells.map((v) => v.length));
        const word = Math.max(...[h, ...cells].map((v) => (/^\d{1,2} [A-Z][a-z]{2}( \d{4})?$|^\d+ [A-Z]{2,5}$/.test(v) ? v.length : Math.max(...v.split(/\s+/).map((w) => w.length)))));
        const min = (numeric[i] ? maxLen : word) / 6.2 + 0.5;
        return Math.max(min, Math.min(5, maxLen / 6));
      });
      const statusColor = (v: string) => (/^(OK|Approved|Yes)$/i.test(v.trim()) ? GOOD : /watch/i.test(v) ? WARN : /action|held|failed/i.test(v) ? BAD : undefined);
      r.table(t.head.map((h, i) => ({ label: h, w: widths[i]!, align: numeric[i] ? 'r' as const : 'l' as const, ...(/^status$/i.test(h) ? { color: statusColor } : {}) })), rows, { links });
    }
    if (a.highlights?.length) {
      r.need(24 + a.highlights.length * 16);
      r.paragraph('HIGHLIGHTS', { size: 7.5, color: FAINT, bold: true, gap: 4 });
      for (const h of a.highlights) r.paragraph(`•  ${h}`, { size: 9.5, color: INK, gap: 3 });
      r.y += 8;
    }
    if (a.links?.length) r.links(a.links);
    r.paragraph(`Source: ${a.sources.join(', ')} · live data${a.asOf ? ` as of ${a.asOf}` : ''}, read-only.`, { size: 7.5, color: FAINT, gap: 16 });
  }
  return r.finish();
}
