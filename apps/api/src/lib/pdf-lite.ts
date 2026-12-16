/**
 * Dependency-free PDF writer (A4; Helvetica, Helvetica-Bold and Courier, WinAnsi text; rectangles, rounded rectangles,
 * polygons, circles, arcs and paths; transparency; clickable links). Enough for branded business reports, charts and
 * invoices without a browser or a native library, so it runs on any host.
 * Coordinates are in points with the origin at the TOP-left of the page (converted to PDF's bottom-left internally).
 */

const W_REG = [278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 278, 278, 584, 584, 584, 556, 1015, 667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 278, 278, 278, 469, 556, 333, 556, 556, 500, 556, 556, 278, 556, 556, 222, 222, 500, 222, 833, 556, 556, 556, 556, 333, 500, 278, 556, 500, 722, 500, 500, 500, 334, 260, 334, 584];
const W_BOLD = [278, 333, 474, 556, 556, 889, 722, 238, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 333, 333, 584, 584, 584, 611, 975, 722, 722, 722, 722, 667, 611, 778, 722, 278, 556, 722, 611, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 333, 278, 333, 584, 556, 333, 556, 611, 556, 611, 556, 333, 611, 611, 278, 278, 556, 278, 889, 611, 611, 611, 611, 389, 556, 333, 611, 556, 778, 556, 556, 500, 389, 280, 389, 584];

/** Unicode → WinAnsi (cp1252) for the characters the reports use; anything else outside Latin-1 becomes '?'. */
const WIN: Record<string, number> = { '€': 0x80, '…': 0x85, '‘': 0x91, '’': 0x92, '“': 0x93, '”': 0x94, '•': 0x95, '–': 0x96, '—': 0x97, '™': 0x99 };
function toWin(s: string): number[] {
  const out: number[] = [];
  for (const ch of s.replace(/₹/g, 'Rs ').replace(/→/g, '->').replace(/✓/g, 'OK').replace(/[✗✕]/g, 'x').replace(/−/g, '-').replace(/▲ ?/g, '+').replace(/▼ ?/g, '-').replace(/↳ ?/g, '').replace(/(?:[\u{1F000}-\u{1FFFF}]|[\u2600-\u27BF])\uFE0F? ?/gu, '')) {
    const c = ch.codePointAt(0)!;
    out.push(WIN[ch] ?? (c >= 32 && c <= 255 ? c : 63));
  }
  return out;
}

export function textWidth(s: string, size: number, bold = false, mono = false): number {
  if (mono) return (toWin(s).length * 600 * size) / 1000;
  const w = bold ? W_BOLD : W_REG;
  let t = 0;
  for (const c of toWin(s)) t += c >= 32 && c <= 126 ? w[c - 32]! : 556;
  return (t * size) / 1000;
}

/** Word-wrap to a width; long single words are cut. */
export function wrapText(s: string, size: number, maxWidth: number, bold = false, mono = false): string[] {
  const lines: string[] = [];
  for (const para of s.split('\n')) {
    let line = '';
    for (const word of para.split(/\s+/).filter(Boolean)) {
      const next = line ? `${line} ${word}` : word;
      if (textWidth(next, size, bold, mono) <= maxWidth) { line = next; continue; }
      if (line) lines.push(line);
      let w = word;
      while (textWidth(w, size, bold, mono) > maxWidth && w.length > 1) {
        let cut = w.length - 1;
        while (cut > 1 && textWidth(w.slice(0, cut), size, bold, mono) > maxWidth) cut--;
        lines.push(w.slice(0, cut)); w = w.slice(cut);
      }
      line = w;
    }
    lines.push(line);
  }
  return lines;
}

const rgb = (hex: string) => {
  const h = hex.replace('#', '');
  const n = parseInt(h.length === 3 ? h.split('').map((c) => c + c).join('') : h, 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255].map((v) => v.toFixed(3)).join(' ');
};
const num = (v: number) => (Math.round(v * 100) / 100).toString();

export interface TextOpts { size?: number; bold?: boolean; mono?: boolean; color?: string; align?: 'left' | 'right' | 'center'; /** letter spacing in points */ spacing?: number; alpha?: number }
export interface ShapeOpts { fill?: string; stroke?: string; lineWidth?: number; alpha?: number; strokeAlpha?: number; dash?: number[]; cap?: 'butt' | 'round'; join?: 'miter' | 'round' }
type Pt = [number, number];

/** Fixed opacity steps (each becomes one ExtGState). */
const ALPHAS = [0.06, 0.1, 0.15, 0.25, 0.35, 0.5, 0.7, 0.85];
const gs = (a: number | undefined, stroke = false) => {
  if (a == null || a >= 1) return '';
  const i = ALPHAS.reduce((best, v, k) => (Math.abs(v - a) < Math.abs(ALPHAS[best]! - a) ? k : best), 0);
  return `/${stroke ? 'GS' : 'GF'}${i} gs `;
};
const KAPPA = 0.5522847498;

export class PdfPage {
  readonly width = 595.28;
  readonly height = 841.89;
  private ops: string[] = [];

  text(x: number, y: number, s: string, o: TextOpts = {}) {
    const size = o.size ?? 10;
    const bytes = toWin(s);
    const w = textWidth(s, size, o.bold, o.mono) + (o.spacing ? o.spacing * Math.max(0, bytes.length - 1) : 0);
    const left = o.align === 'right' ? x - w : o.align === 'center' ? x - w / 2 : x;
    const esc = bytes.map((c) => (c === 40 || c === 41 || c === 92 ? `\\${String.fromCharCode(c)}` : c < 32 || c > 126 ? `\\${c.toString(8).padStart(3, '0')}` : String.fromCharCode(c))).join('');
    const font = o.mono ? 'F3' : o.bold ? 'F2' : 'F1';
    this.ops.push(`q ${gs(o.alpha)}BT /${font} ${num(size)} Tf ${o.spacing ? `${num(o.spacing)} Tc ` : ''}${rgb(o.color ?? '#1a1d2b')} rg ${num(left)} ${num(this.height - y - size * 0.8)} Td (${esc}) Tj ET Q`);
    return w;
  }

  /** Wrapped paragraph; returns the y below it. */
  paragraph(x: number, y: number, s: string, maxWidth: number, o: TextOpts & { lineHeight?: number } = {}) {
    const size = o.size ?? 10;
    const lh = o.lineHeight ?? size * 1.4;
    for (const line of wrapText(s, size, maxWidth, o.bold, o.mono)) { this.text(x, y, line, o); y += lh; }
    return y;
  }

  /** Paint a path built from `body` (PDF path operators in PDF coordinates). */
  private paint(body: string, o: ShapeOpts) {
    if (!o.fill && !o.stroke) o = { ...o, stroke: '#d6d9e4' };
    const pre = [gs(o.alpha), o.stroke ? gs(o.strokeAlpha ?? o.alpha, true) : ''].join('');
    const st = o.stroke ? `${rgb(o.stroke)} RG ${num(o.lineWidth ?? 0.75)} w ${o.dash ? `[${o.dash.map(num).join(' ')}] 0 d ` : ''}${o.cap === 'round' ? '1 J ' : ''}${o.join === 'round' ? '1 j ' : ''}` : '';
    const fl = o.fill ? `${rgb(o.fill)} rg ` : '';
    this.ops.push(`q ${pre}${fl}${st}${body} ${o.fill && o.stroke ? 'B' : o.fill ? 'f' : 'S'} Q`);
  }
  private Y(y: number) { return this.height - y; }

  rect(x: number, y: number, w: number, h: number, o: ShapeOpts = {}) {
    this.paint(`${num(x)} ${num(this.height - y - h)} ${num(w)} ${num(h)} re`, o);
  }

  /** Rectangle with rounded corners (r, or [top-left, top-right, bottom-right, bottom-left]). */
  roundRect(x: number, y: number, w: number, h: number, r: number | [number, number, number, number], o: ShapeOpts = {}) {
    const [tl, tr, br, bl] = (Array.isArray(r) ? r : [r, r, r, r]).map((v) => Math.max(0, Math.min(v, w / 2, h / 2))) as [number, number, number, number];
    const k = KAPPA, Y = (v: number) => num(this.Y(v)), X = num;
    const d = [
      `${X(x + tl)} ${Y(y)} m`, `${X(x + w - tr)} ${Y(y)} l`,
      tr ? `${X(x + w - tr + tr * k)} ${Y(y)} ${X(x + w)} ${Y(y + tr - tr * k)} ${X(x + w)} ${Y(y + tr)} c` : '',
      `${X(x + w)} ${Y(y + h - br)} l`,
      br ? `${X(x + w)} ${Y(y + h - br + br * k)} ${X(x + w - br + br * k)} ${Y(y + h)} ${X(x + w - br)} ${Y(y + h)} c` : '',
      `${X(x + bl)} ${Y(y + h)} l`,
      bl ? `${X(x + bl - bl * k)} ${Y(y + h)} ${X(x)} ${Y(y + h - bl + bl * k)} ${X(x)} ${Y(y + h - bl)} c` : '',
      `${X(x)} ${Y(y + tl)} l`,
      tl ? `${X(x)} ${Y(y + tl - tl * k)} ${X(x + tl - tl * k)} ${Y(y)} ${X(x + tl)} ${Y(y)} c` : '', 'h',
    ].filter(Boolean).join(' ');
    this.paint(d, o);
  }

  polygon(points: Pt[], o: ShapeOpts = {}) {
    if (points.length < 2) return;
    this.paint(points.map(([px, py], i) => `${num(px)} ${num(this.Y(py))} ${i ? 'l' : 'm'}`).join(' ') + (o.fill ? ' h' : ''), o);
  }

  /** Open poly-line (charts). */
  polyline(points: Pt[], o: ShapeOpts = {}) {
    if (points.length < 2) return;
    this.paint(points.map(([px, py], i) => `${num(px)} ${num(this.Y(py))} ${i ? 'l' : 'm'}`).join(' '), { ...o, fill: undefined });
  }

  circle(cx: number, cy: number, r: number, o: ShapeOpts = {}) {
    const k = KAPPA * r, X = num, Y = (v: number) => num(this.Y(v));
    this.paint([
      `${X(cx + r)} ${Y(cy)} m`,
      `${X(cx + r)} ${Y(cy + k)} ${X(cx + k)} ${Y(cy + r)} ${X(cx)} ${Y(cy + r)} c`,
      `${X(cx - k)} ${Y(cy + r)} ${X(cx - r)} ${Y(cy + k)} ${X(cx - r)} ${Y(cy)} c`,
      `${X(cx - r)} ${Y(cy - k)} ${X(cx - k)} ${Y(cy - r)} ${X(cx)} ${Y(cy - r)} c`,
      `${X(cx + k)} ${Y(cy - r)} ${X(cx + r)} ${Y(cy - k)} ${X(cx + r)} ${Y(cy)} c h`,
    ].join(' '), o);
  }

  /** Donut / pie segment from angle a0 to a1 (radians, 0 = 12 o'clock, clockwise). inner = 0 gives a pie slice. */
  arcSegment(cx: number, cy: number, outer: number, inner: number, a0: number, a1: number, o: ShapeOpts = {}) {
    const pt = (r: number, a: number): Pt => [cx + r * Math.sin(a), cy - r * Math.cos(a)];
    const arc = (r: number, from: number, to: number) => {
      const parts: string[] = [];
      const steps = Math.max(1, Math.ceil(Math.abs(to - from) / (Math.PI / 2)));
      const step = (to - from) / steps;
      for (let i = 0; i < steps; i++) {
        const s0 = from + i * step, s1 = s0 + step, t = (4 / 3) * Math.tan((s1 - s0) / 4);
        const p0 = pt(r, s0), p3 = pt(r, s1);
        const c1: Pt = [p0[0] + t * r * Math.cos(s0), p0[1] + t * r * Math.sin(s0)];
        const c2: Pt = [p3[0] - t * r * Math.cos(s1), p3[1] - t * r * Math.sin(s1)];
        parts.push(`${num(c1[0])} ${num(this.Y(c1[1]))} ${num(c2[0])} ${num(this.Y(c2[1]))} ${num(p3[0])} ${num(this.Y(p3[1]))} c`);
      }
      return parts.join(' ');
    };
    const s = pt(outer, a0);
    let d = `${num(s[0])} ${num(this.Y(s[1]))} m ${arc(outer, a0, a1)}`;
    if (inner > 0) { const e = pt(inner, a1); d += ` ${num(e[0])} ${num(this.Y(e[1]))} l ${arc(inner, a1, a0)}`; } else d += ` ${num(cx)} ${num(this.Y(cy))} l`;
    this.paint(d + ' h', o);
  }

  line(x1: number, y1: number, x2: number, y2: number, o: { color?: string; width?: number; dash?: number[]; alpha?: number; cap?: 'butt' | 'round' } = {}) {
    this.paint(`${num(x1)} ${num(this.Y(y1))} m ${num(x2)} ${num(this.Y(y2))} l`, { stroke: o.color ?? '#d6d9e4', lineWidth: o.width ?? 0.75, dash: o.dash, strokeAlpha: o.alpha, cap: o.cap });
  }

  /** Clickable area that opens `url`. */
  link(x: number, y: number, w: number, h: number, url: string) {
    this.links.push({ rect: [x, this.height - y - h, x + w, this.height - y], url });
  }
  readonly links: { rect: number[]; url: string }[] = [];

  content(): Buffer { return Buffer.from(this.ops.join('\n'), 'latin1'); }
}

export class PdfDoc {
  readonly pages: PdfPage[] = [];
  constructor(private readonly title = 'Report') {}

  addPage(): PdfPage { const p = new PdfPage(); this.pages.push(p); return p; }

  toBuffer(): Buffer {
    if (!this.pages.length) this.addPage();
    const objs: Buffer[] = [];
    const n = this.pages.length;
    // 1 catalog, 2 pages, 3 F1, 4 F2, 5 info, 6 F3, then per page: page, content, one object per link
    const pageIds: number[] = [];
    let next = 7;
    for (const p of this.pages) { pageIds.push(next); next += 2 + p.links.length; }
    objs.push(Buffer.from('<< /Type /Catalog /Pages 2 0 R >>'));
    objs.push(Buffer.from(`<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${n} >>`));
    objs.push(Buffer.from('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>'));
    objs.push(Buffer.from('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>'));
    const title = toWin(this.title).map((c) => (c === 40 || c === 41 || c === 92 ? `\\${String.fromCharCode(c)}` : String.fromCharCode(c))).join('');
    objs.push(Buffer.from(`<< /Title (${title}) /Producer (Neuralease.AI) /Creator (Neuralease Company Agents) >>`, 'latin1'));
    objs.push(Buffer.from('<< /Type /Font /Subtype /Type1 /BaseFont /Courier /Encoding /WinAnsiEncoding >>'));
    const ext = ALPHAS.map((a, i) => `/GF${i} << /Type /ExtGState /ca ${a} >> /GS${i} << /Type /ExtGState /CA ${a} >>`).join(' ');
    const esc = (u: string) => u.replace(/[\\()]/g, (c) => `\\${c}`);
    this.pages.forEach((p, i) => {
      const contentId = pageIds[i]! + 1;
      const annots = p.links.map((_, k) => `${contentId + 1 + k} 0 R`).join(' ');
      objs.push(Buffer.from(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${num(p.width)} ${num(p.height)}] /Resources << /Font << /F1 3 0 R /F2 4 0 R /F3 6 0 R >> /ExtGState << ${ext} >> >> /Contents ${contentId} 0 R${annots ? ` /Annots [${annots}]` : ''} >>`));
      const c = p.content();
      objs.push(Buffer.concat([Buffer.from(`<< /Length ${c.length} >>\nstream\n`), c, Buffer.from('\nendstream')]));
      for (const l of p.links) objs.push(Buffer.from(`<< /Type /Annot /Subtype /Link /Rect [${l.rect.map(num).join(' ')}] /Border [0 0 0] /A << /S /URI /URI (${esc(l.url)}) >> >>`, 'latin1'));
    });
    const chunks: Buffer[] = [Buffer.from('%PDF-1.4\n%\xe2\xe3\xcf\xd3\n', 'latin1')];
    let offset = chunks[0]!.length;
    const offsets: number[] = [];
    objs.forEach((o, i) => {
      offsets.push(offset);
      const b = Buffer.concat([Buffer.from(`${i + 1} 0 obj\n`), o, Buffer.from('\nendobj\n')]);
      chunks.push(b); offset += b.length;
    });
    const xref = [`xref\n0 ${objs.length + 1}\n0000000000 65535 f \n`, ...offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`)].join('');
    chunks.push(Buffer.from(`${xref}trailer\n<< /Size ${objs.length + 1} /Root 1 0 R /Info 5 0 R >>\nstartxref\n${offset}\n%%EOF\n`));
    return Buffer.concat(chunks);
  }
}
