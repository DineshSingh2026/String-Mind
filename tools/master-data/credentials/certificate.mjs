/**
 * Hue Mind certificate of training completion (A4 landscape, one page).
 * Pure function: data -> self-contained HTML string (inline CSS + SVG, no network, no dependencies).
 * Renderer-agnostic: any HTML-to-PDF engine or a browser "print" produces the same one-page sheet.
 * Data shape: see ./types.d.ts (CertificateData). All text is HTML-escaped.
 */
import {
  C, FONT_DISPLAY, FONT_MONO, esc, isWebUrl, num, fmtNum, fmtDelta, change, fmtDate,
  markSvg, lockup, lockupCss, spectrumCss, honeycombPattern, safeQrSvg, baseCss, SPECTRUM,
} from './brand.mjs';

export const SCOPE_TEXT = 'This certificate confirms that the agent completed the training and records the scores it achieved on the stated task, measured by automated checks. It is not a guarantee of general ability or of performance on other tasks. The pre-test is the first attempt by the agent itself; the effort put into it is not independently verified, so the measured change is indicative.';

/** Shorten very long untrusted strings so they cannot break the one-page layout. */
const clip = (s, max) => {
  const t = String(s ?? '').replace(/\s+/g, ' ').trim();
  return t.length > max ? t.slice(0, max - 1).trimEnd() + '…' : t;
};

/** Font size for the agent name so long names still fit on at most two lines. */
function nameSize(name) {
  const n = name.length;
  if (n <= 16) return 64;
  if (n <= 24) return 52;
  if (n <= 34) return 42;
  if (n <= 48) return 34;
  if (n <= 70) return 29;
  if (n <= 95) return 26;
  return 22;
}

/** One-line honest description of the measured change. Never uses "improved" unless the score rose. */
export function changeSentence(pre, post) {
  const ch = change(pre, post);
  if (ch.dir === 'up') return `Post-test score ${fmtNum(num(post))} was ${fmtNum(ch.delta)} ${Math.abs(ch.delta) === 1 ? 'point' : 'points'} higher than the pre-test score ${fmtNum(num(pre))}.`;
  if (ch.dir === 'down') return `Post-test score ${fmtNum(num(post))} was ${fmtNum(Math.abs(ch.delta))} ${Math.abs(ch.delta) === 1 ? 'point' : 'points'} lower than the pre-test score ${fmtNum(num(pre))}.`;
  if (ch.dir === 'same') return `Post-test score was the same as the pre-test score (${fmtNum(num(pre))}).`;
  return 'Scores were not available for both tests.';
}

/** Circular brand seal: spectrum ring, engraved ring text and the Hue mark. Decorative only. */
function sealSvg() {
  const stops = SPECTRUM.map((c, i) => `<stop offset="${(i / (SPECTRUM.length - 1)).toFixed(2)}" stop-color="${c}"/>`).join('');
  const ticks = Array.from({ length: 72 }, (_, i) => {
    const a = (i * 5 * Math.PI) / 180, r1 = 56.5, r2 = i % 6 === 0 ? 53.5 : 55;
    return `<line x1="${(60 + r1 * Math.cos(a)).toFixed(2)}" y1="${(60 + r1 * Math.sin(a)).toFixed(2)}" x2="${(60 + r2 * Math.cos(a)).toFixed(2)}" y2="${(60 + r2 * Math.sin(a)).toFixed(2)}"/>`;
  }).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120" aria-hidden="true">`
    + `<defs><linearGradient id="sealg" x1="0" y1="0" x2="120" y2="120" gradientUnits="userSpaceOnUse">${stops}</linearGradient>`
    + `<path id="sealp" d="M60,60 m-41,0 a41,41 0 1,1 82,0 a41,41 0 1,1 -82,0"/></defs>`
    + `<circle cx="60" cy="60" r="58" fill="${C.ink}"/>`
    + `<circle cx="60" cy="60" r="58" fill="none" stroke="url(#sealg)" stroke-width="2"/>`
    + `<g stroke="rgba(255,255,255,.28)" stroke-width=".7">${ticks}</g>`
    + `<circle cx="60" cy="60" r="31" fill="none" stroke="rgba(255,255,255,.16)" stroke-width=".6"/>`
    + `<text font-family="${FONT_DISPLAY.replace(/"/g, "'")}" font-size="7" font-weight="700" fill="#E6EAF2"><textPath href="#sealp" startOffset="0" textLength="252" lengthAdjust="spacing">HUE MIND · TRAINING COMPLETION · AUTOMATED CHECKS ·</textPath></text>`
    + `<g transform="translate(40 40) scale(.8333)">${markSvg('sealm', 48, { glow: false }).replace(/^<svg[^>]*>|<\/svg>$/g, '')}</g>`
    + '</svg>';
}

/** @param {import('./types').CertificateData} data */
export function renderCertificate(data = {}) {
  const d = data || {};
  const agent = d.agent || {};
  const master = d.master || {};
  const s = d.scores || {};
  const max = num(s.max) ?? 100;
  const pre = num(s.pre), post = num(s.post);
  const ch = change(pre, post);
  const total = num(s.checksTotal);
  const passedPost = num(s.checksPassedPost);
  const passedPre = num(s.checksPassedPre);

  const name = clip(agent.name || 'Unnamed agent', 120);
  const owner = clip(agent.owner, 80);
  const org = clip(agent.organisation, 80);
  const skill = clip(master.skill, 80);
  const masterName = clip(master.name, 60);
  const task = clip(d.task, 230);
  const certId = clip(d.certificateId, 48);
  // only show a real web address; anything else (javascript:, junk) is dropped
  const verifyUrl = isWebUrl(d.verifyUrl) ? clip(d.verifyUrl, 90) : '';
  const issued = fmtDate(d.issuedAt);
  const qr = safeQrSvg(d.qrSvg);

  const operated = [owner, org].filter(Boolean);
  const operatedHtml = operated.length
    ? `<p class="op">Operated by <b>${esc(operated[0])}</b>${operated[1] ? `<span class="dot">·</span><b>${esc(operated[1])}</b>` : ''}</p>`
    : '';

  const pct = (v) => (v === null ? 0 : Math.max(0, Math.min(100, (v / max) * 100)));
  const deltaClass = ch.dir === 'up' ? 'up' : ch.dir === 'down' ? 'down' : 'same';
  const deltaLabel = ch.dir === 'same' ? 'No change' : 'Change';
  const checksHtml = total !== null
    ? `<div class="chk"><span class="k">Taught checks passed</span><span class="v tab">${passedPre !== null ? `<span class="pre">${fmtNum(passedPre)}/${fmtNum(total)}</span><span class="arr">→</span>` : ''}<b>${fmtNum(passedPost)}/${fmtNum(total)}</b></span></div>`
    : '';

  const qrHtml = qr ? `<div class="qr">${qr}</div>` : '';
  // platform verdict wording (decided by the platform's rule, e.g. "No clear change") and extra honest lines
  // (e.g. "Post-training score below 40/100"). Both optional; never invented here.
  const verdict = clip(d.verdict, 60);
  const notes = (Array.isArray(d.notes) ? d.notes : []).map((x) => clip(x, 120)).filter(Boolean).slice(0, 3);
  const verdictHtml = verdict ? `<div class="vrd"><span class="k">Verdict</span><span class="v">${esc(verdict)}</span></div>` : '';
  const notesHtml = notes.length ? notes.map((x) => `<p class="note">${esc(x)}</p>`).join('') : '';

  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Certificate of Training Completion — ${esc(name)} — Hue Mind</title>
<style>
@page{size:A4 landscape;margin:0}
${baseCss}
${lockupCss}
html,body{width:297mm;height:210mm;background:${C.paper}}
.sheet{position:relative;width:297mm;height:210mm;overflow:hidden;background:${C.paper};page-break-after:avoid;break-after:avoid}
.frame{position:absolute;inset:7mm;background:${spectrumCss('120deg')};border-radius:3.2mm;padding:0.7mm}
.panel{position:relative;width:100%;height:100%;background:${C.paperWarm};border-radius:2.6mm;overflow:hidden}
.panel::after{content:'';position:absolute;inset:3mm;border:0.25mm solid ${C.line};border-radius:1.6mm;pointer-events:none}
.wm{position:absolute;inset:0;pointer-events:none}
.content{position:absolute;inset:0;padding:12mm 15mm 11mm 16mm;display:grid;grid-template-rows:auto 1fr auto;row-gap:5mm}
header{display:flex;justify-content:space-between;align-items:flex-start}
.meta{text-align:right;font-size:8.2px;color:${C.muted};line-height:1.65;letter-spacing:.02em}
.meta b{font-family:${FONT_MONO};font-weight:600;color:${C.text};letter-spacing:0}
.meta .lbl{text-transform:uppercase;letter-spacing:.16em;font-size:6.8px;color:${C.subtle};margin-right:6px}
main{display:grid;grid-template-columns:minmax(0,1fr) 84mm;column-gap:11mm;align-items:center;min-height:0}
.left{min-width:0}
.eyebrow{display:flex;align-items:center;gap:9px;font-family:${FONT_DISPLAY};font-weight:700;font-size:12.5px;letter-spacing:.24em;text-transform:uppercase;color:${C.ink}}
.eyebrow i{display:block;width:30px;height:3px;border-radius:2px;background:${spectrumCss()}}
.intro{margin-top:8mm;font-size:12.5px;color:${C.muted};letter-spacing:.01em}
.name{margin-top:2.2mm;font-family:${FONT_DISPLAY};font-weight:700;color:${C.ink};letter-spacing:-0.035em;line-height:1.04;overflow-wrap:anywhere;word-break:break-word;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;padding-bottom:1px}
.rule{margin-top:4mm;height:1px;width:64mm;background:linear-gradient(90deg,${C.ink} 0,${C.ink} 30%,${C.line} 30%)}
.op{margin-top:4.4mm;font-size:12px;color:${C.muted};overflow-wrap:anywhere}
.op b{color:${C.text};font-weight:600}
.op .dot{margin:0 7px;color:${C.subtle}}
.stmt{text-wrap:pretty;margin-top:3mm;font-size:13px;line-height:1.6;color:${C.text};max-width:158mm;overflow-wrap:anywhere}
.stmt b{font-weight:650;color:${C.ink}}
.task{margin-top:4mm;display:flex;gap:10px;align-items:baseline;max-width:158mm}
.task .k{flex:none;font-size:6.8px;font-weight:700;letter-spacing:.18em;text-transform:uppercase;color:${C.subtle}}
.task .v{font-size:11px;color:${C.text};line-height:1.45;overflow-wrap:anywhere;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.card{position:relative;background:${C.ink};color:#EEF1F8;border-radius:3mm;padding:7mm 7mm 6mm;overflow:hidden;box-shadow:0 1.2mm 4mm rgba(7,8,13,.18)}
.card::before{content:'';position:absolute;left:0;right:0;top:0;height:1mm;background:${spectrumCss()}}
.card .wm2{position:absolute;inset:0;opacity:1}
.card h3{position:relative;font-family:${FONT_DISPLAY};font-weight:600;font-size:7.4px;letter-spacing:.22em;text-transform:uppercase;color:#A4AFC6}
.scores{position:relative;margin-top:4mm;display:grid;grid-template-columns:1fr 1fr;column-gap:5mm}
.sc .k{font-size:7px;font-weight:600;letter-spacing:.16em;text-transform:uppercase;color:#8C97B0}
.sc .v{margin-top:1.4mm;font-family:${FONT_DISPLAY};font-weight:700;font-size:44px;letter-spacing:-0.04em;line-height:1}
.sc .v small{font-size:11px;font-weight:600;color:#76839E;letter-spacing:0;margin-left:2px}
.sc.post .v{color:#fff}
.sc.pre .v{color:#C8D0E0}
.bar{margin-top:2.4mm;height:1.5mm;border-radius:1mm;background:rgba(255,255,255,.10);overflow:hidden}
.bar i{display:block;height:100%;border-radius:1mm}
.sc.pre .bar i{background:#7D88A3}
.sc.post .bar i{background:${spectrumCss()}}
.delta{position:relative;margin-top:4.6mm;padding-top:3.6mm;border-top:1px solid rgba(255,255,255,.12);display:flex;justify-content:space-between;align-items:baseline;gap:4mm}
.delta .k{font-size:7px;font-weight:600;letter-spacing:.16em;text-transform:uppercase;color:#8C97B0}
.delta .v{font-family:${FONT_DISPLAY};font-weight:700;font-size:24px;letter-spacing:-0.02em}
.delta.up .v{color:#7BE8B3}
.delta.down .v{color:#FF9C9A}
.delta.same .v{color:#E6EAF2}
.delta .v small{font-size:9px;font-weight:600;color:#8C97B0;margin-left:3px;letter-spacing:0}
.chk{position:relative;margin-top:2.6mm;display:flex;justify-content:space-between;align-items:baseline}
.chk .k{font-size:7px;font-weight:600;letter-spacing:.16em;text-transform:uppercase;color:#8C97B0}
.chk .v{font-size:12.5px;color:#fff}
.chk .pre{color:#8C97B0}
.chk .arr{margin:0 6px;color:#76839E}
.chk b{font-weight:700}
.vrd{position:relative;margin-top:3mm;display:flex;justify-content:space-between;align-items:baseline;gap:4mm;font-size:10px}
.vrd .k{color:#A4AFC6;text-transform:uppercase;letter-spacing:.08em;font-size:8px}
.vrd .v{color:#fff;font-weight:700}
.note{position:relative;margin-top:2mm;font-size:9px;line-height:1.4;color:#F3D38A;font-weight:600}
.sentence{text-wrap:pretty;position:relative;margin-top:4mm;font-size:9.2px;line-height:1.5;color:#A4AFC6}
footer{display:grid;grid-template-columns:minmax(0,1fr) auto auto;column-gap:8mm;align-items:end}
.seal{width:30mm;height:30mm;margin-bottom:-1mm}
.seal svg{display:block;width:100%;height:100%}
.fl{min-width:0}
.sig{display:flex;gap:9mm;margin-bottom:3.6mm}
.sig div{min-width:0}
.sig .k{font-size:6.6px;font-weight:700;letter-spacing:.18em;text-transform:uppercase;color:${C.subtle}}
.sig .v{margin-top:1.2mm;font-size:10px;font-weight:600;color:${C.text};white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:62mm}
.scope{font-size:8px;line-height:1.55;color:${C.muted};max-width:140mm;padding-left:3mm;border-left:1.2px solid ${C.honey}}
.scope b{color:${C.text};font-weight:650}
.verify{display:flex;align-items:center;gap:4mm;padding:2.6mm 3mm 2.6mm 2.6mm;background:${C.paper};border:0.25mm solid ${C.line};border-radius:2mm;max-width:96mm}
.qr{flex:none;width:21mm;height:21mm;display:flex;align-items:center;justify-content:center}
.qr svg{width:100%;height:100%;display:block}
.spec{position:absolute;z-index:5;left:50%;top:50%;transform:translate(-50%,-50%) rotate(-14deg);font-family:${FONT_DISPLAY};font-size:104px;font-weight:700;letter-spacing:.14em;text-transform:uppercase;color:rgba(107,63,224,.07);white-space:nowrap;pointer-events:none}
.spec-tag{display:inline-block;margin-bottom:1.4mm;padding:.4mm 2mm;border-radius:99px;border:1px dashed ${C.violet};color:${C.violet};font-size:6.6px;font-weight:700;letter-spacing:.14em;text-transform:uppercase}
.vt{min-width:0}
.vt .k{font-size:6.6px;font-weight:700;letter-spacing:.18em;text-transform:uppercase;color:${C.subtle}}
.vt .id{margin-top:1mm;font-family:${FONT_MONO};font-size:10px;font-weight:600;color:${C.ink};overflow-wrap:anywhere}
.vt .url{margin-top:1.4mm;font-family:${FONT_MONO};font-size:7.6px;color:${C.violet};overflow-wrap:anywhere;line-height:1.4}
.vt .hint{margin-top:1mm;font-size:6.8px;color:${C.subtle}}
</style></head>
<body>
<div class="sheet">
  <div class="frame"><div class="panel">
    <div class="wm">${honeycombPattern('chc', { r: 9, stroke: C.ink, opacity: 0.045 })}</div>
    ${d.specimen ? '<div class="spec" aria-hidden="true">Specimen</div>' : ''}
    <div class="content">
      <header>
        ${lockup('clk', 38)}
        <div class="meta">
          ${d.specimen ? '<div class="spec-tag">Specimen · sample data, not a valid credential</div>' : ''}
          ${certId ? `<div><span class="lbl">Certificate</span><b>${esc(certId)}</b></div>` : ''}
          ${issued ? `<div><span class="lbl">Issued</span>${esc(issued)}</div>` : ''}
        </div>
      </header>
      <main>
        <section class="left">
          <div class="eyebrow"><i></i>Certificate of Training Completion</div>
          <p class="intro">This certifies that the AI agent</p>
          <h1 class="name" style="font-size:${nameSize(name)}px">${esc(name)}</h1>
          <div class="rule"></div>
          ${operatedHtml}
          <p class="stmt">completed a training programme${skill ? ` in <b>${esc(skill)}</b>` : ''}${masterName ? ` delivered by the platform master agent <b>${esc(masterName)}</b>` : ''}, taking a pre&#8209;test before training and repeating the same work as a post&#8209;test afterwards.</p>
          ${task ? `<div class="task"><span class="k">Task</span><span class="v">${esc(task)}</span></div>` : ''}
        </section>
        <aside class="card" aria-label="Measured result">
          <div class="wm2">${honeycombPattern('ckc', { r: 7, stroke: '#ffffff', opacity: 0.05 })}</div>
          <h3>Measured result</h3>
          <div class="scores">
            <div class="sc pre"><div class="k">Pre-test</div><div class="v tab">${fmtNum(pre)}<small>/${fmtNum(max)}</small></div><div class="bar"><i style="width:${pct(pre).toFixed(1)}%"></i></div></div>
            <div class="sc post"><div class="k">Post-test</div><div class="v tab">${fmtNum(post)}<small>/${fmtNum(max)}</small></div><div class="bar"><i style="width:${pct(post).toFixed(1)}%"></i></div></div>
          </div>
          <div class="delta ${deltaClass}"><span class="k">${deltaLabel}</span><span class="v tab">${ch.dir === 'same' ? '0<small>points</small>' : `${fmtDelta(ch.delta)}${ch.delta !== null ? '<small>points</small>' : ''}`}</span></div>
          ${checksHtml}
          ${verdictHtml}
          <p class="sentence">${esc(changeSentence(pre, post))}</p>
          ${notesHtml}
        </aside>
      </main>
      <footer>
        <div class="fl">
          <div class="sig">
            ${masterName ? `<div><div class="k">Training master</div><div class="v">${esc(masterName)}</div></div>` : ''}
            <div><div class="k">Assessed by</div><div class="v">Automated checks</div></div>
            <div><div class="k">Issued by</div><div class="v">Hue Mind</div></div>
          </div>
          <p class="scope"><b>Scope.</b> ${esc(SCOPE_TEXT)}</p>
        </div>
        <div class="seal">${sealSvg()}</div>
        <div class="verify">
          ${qrHtml}
          <div class="vt">
            <div class="k">Verify this certificate</div>
            ${certId ? `<div class="id">${esc(certId)}</div>` : ''}
            ${verifyUrl ? `<div class="url">${esc(verifyUrl)}</div>` : ''}
            <div class="hint">${qr ? 'Scan the code or open the address above.' : 'Open the address above to check this record.'}</div>
          </div>
        </div>
      </footer>
    </div>
  </div></div>
</div>
</body></html>`;
}

