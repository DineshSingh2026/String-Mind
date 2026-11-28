/**
 * Hue Mind training results report (A4 portrait, normally 2-4 pages).
 * Pure function: data -> self-contained HTML string (inline CSS + SVG, no network, no dependencies).
 * Renderer-agnostic: uses CSS @page + break rules only; page numbers use CSS page-margin boxes where the
 * renderer supports them (Chromium 131+), and are simply absent elsewhere.
 * Data shape: see ./types.d.ts (ResultsReportData). All text is HTML-escaped; nothing is invented:
 * sections with no data are omitted or say "not provided".
 */
import {
  C, FONT_DISPLAY, FONT_MONO, esc, isWebUrl, num, fmtNum, fmtDelta, change, fmtDate,
  markSvg, lockup, lockupCss, spectrumCss, honeycombPattern, baseCss,
} from './brand.mjs';
import { changeSentence } from './certificate.mjs';

export const REPORT_SCOPE_TEXT = 'This report and its certificate confirm that the agent completed the training and record the scores it achieved on the stated task, measured by automated checks. They are not a guarantee of general ability or of performance on other tasks. The pre-test is the first attempt by the agent itself; the effort put into it is not independently verified, so the measured change is indicative.';

/** Outcome of one check across the two tests. */
export function classify(pre, post) {
  if (typeof pre !== 'boolean' || typeof post !== 'boolean') return 'not-measured';
  if (!pre && post) return 'fixed';
  if (pre && !post) return 'newly-broken';
  if (!pre && !post) return 'still-failing';
  return 'unchanged-pass';
}

const OUTCOMES = {
  'fixed': { label: 'Fixed', color: C.good, bg: C.goodBg, icon: 'check' },
  'newly-broken': { label: 'Newly broken', color: C.bad, bg: C.badBg, icon: 'alert' },
  'still-failing': { label: 'Still failing', color: C.warn, bg: C.warnBg, icon: 'cross' },
  'unchanged-pass': { label: 'Unchanged pass', color: C.muted, bg: C.neutralBg, icon: 'equal' },
  'not-measured': { label: 'Not measured', color: C.subtle, bg: C.neutralBg, icon: 'dash' },
};
const ORDER = ['fixed', 'newly-broken', 'still-failing', 'unchanged-pass', 'not-measured'];

function icon(kind, color, size = 11) {
  const p = {
    check: `<path d="M3.5 6.2l1.8 1.8 3.4-3.8" fill="none" stroke="${color}" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>`,
    cross: `<path d="M4.2 4.2l3.6 3.6M7.8 4.2L4.2 7.8" fill="none" stroke="${color}" stroke-width="1.5" stroke-linecap="round"/>`,
    alert: `<path d="M6 3.4v3.3" stroke="${color}" stroke-width="1.5" stroke-linecap="round"/><circle cx="6" cy="8.6" r=".85" fill="${color}"/>`,
    equal: `<path d="M3.8 5h4.4M3.8 7.2h4.4" stroke="${color}" stroke-width="1.4" stroke-linecap="round"/>`,
    dash: `<path d="M4 6h4" stroke="${color}" stroke-width="1.4" stroke-linecap="round"/>`,
  }[kind];
  return `<svg width="${size}" height="${size}" viewBox="0 0 12 12" aria-hidden="true"><circle cx="6" cy="6" r="5.4" fill="none" stroke="${color}" stroke-width="1"/>${p}</svg>`;
}

const pill = (outcome) => {
  const o = OUTCOMES[outcome];
  return `<span class="pill" style="color:${o.color};background:${o.bg}">${icon(o.icon, o.color)}${o.label}</span>`;
};
const passCell = (v) => (v === true
  ? `<span class="pf ok">${icon('check', C.good, 10)}Pass</span>`
  : v === false ? `<span class="pf no">${icon('cross', C.bad, 10)}Fail</span>` : `<span class="pf na">\u2014</span>`);

const list = (v) => (Array.isArray(v) ? v.filter((x) => x !== null && x !== undefined) : []);
const str = (v) => (v === null || v === undefined ? '' : String(v));

function fmtInt(n) {
  return String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

/** @param {import('./types').ResultsReportData} data */
export function renderResultsReport(data = {}) {
  const d = data || {};
  const agent = d.agent || {};
  const master = d.master || {};
  const s = d.scores || {};
  const max = num(s.max) ?? 100;
  const pre = num(s.pre), post = num(s.post);
  const ch = change(pre, post);
  const rounds = num(d.rounds) ?? 1;

  const checks = list(d.checks).map((c, i) => ({
    id: str(c.id) || `check-${i + 1}`,
    label: str(c.label) || str(c.id) || `Check ${i + 1}`,
    group: str(c.group),
    pre: typeof c.pre === 'boolean' ? c.pre : null,
    post: typeof c.post === 'boolean' ? c.post : null,
    detailPre: str(c.detailPre),
    detailPost: str(c.detailPost),
    idx: i,
  })).map((c) => ({ ...c, outcome: classify(c.pre, c.post) }));
  const byId = new Map(checks.map((c) => [c.id, c]));
  const counts = Object.fromEntries(ORDER.map((k) => [k, checks.filter((c) => c.outcome === k).length]));
  const sorted = [...checks].sort((a, b) => ORDER.indexOf(a.outcome) - ORDER.indexOf(b.outcome) || a.idx - b.idx);
  const measured = checks.filter((c) => c.outcome !== 'not-measured');
  const passedPre = measured.filter((c) => c.pre).length;
  const passedPost = measured.filter((c) => c.post).length;
  const hasGroups = checks.some((c) => c.group);

  const lessons = list(d.lessons).map((l) => (typeof l === 'string' ? { text: l } : l)).filter((l) => str(l.text).trim());
  const memory = list(d.memory).map((m) => (typeof m === 'string' ? { text: m } : m)).filter((m) => str(m.text).trim() || str(m.title).trim());
  const training = list(d.training).filter((t) => str(t.label).trim() && num(t.count) !== null);
  const nextSteps = list(d.nextSteps).map(str).filter((x) => x.trim());
  const extraMethod = list(d.method).map(str).filter((x) => x.trim());
  const extraLimits = list(d.limits).map(str).filter((x) => x.trim());
  const u = d.usage || null;

  const name = str(agent.name) || 'Unnamed agent';
  const operated = [str(agent.owner), str(agent.organisation)].filter((x) => x.trim()).join(' \u00b7 ');
  const issued = fmtDate(d.issuedAt);
  const reportId = str(d.reportId);
  const certId = str(d.certificateId);

  // ---- sections ----
  const metaRows = [
    ['Agent', name],
    ['Operated by', operated],
    ['Model', str(agent.model)],
    ['Training master', str(master.name)],
    ['Skill', str(master.skill)],
    ['Issued', issued],
    ['Certificate', certId],
    ['Report', reportId],
  ].filter(([, v]) => v);
  const metaHtml = `<dl class="meta">${metaRows.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd${/^(Certificate|Report)$/.test(k) ? ' class="mono"' : ''}>${esc(v)}</dd></div>`).join('')}</dl>`;

  const pct = (v) => (v === null ? 0 : Math.max(0, Math.min(100, (v / max) * 100)));
  const dirClass = ch.dir === 'up' ? 'up' : ch.dir === 'down' ? 'down' : 'same';
  const summaryHtml = `
  <section class="summary avoid">
    <div class="tiles">
      <div class="tile"><div class="k">Pre-test</div><div class="v tab">${fmtNum(pre)}<small>/${fmtNum(max)}</small></div>
        <div class="bar"><i class="b-pre" style="width:${pct(pre).toFixed(1)}%"></i></div><div class="sub">Before training</div></div>
      <div class="tile"><div class="k">Post-test</div><div class="v tab">${fmtNum(post)}<small>/${fmtNum(max)}</small></div>
        <div class="bar"><i class="b-post" style="width:${pct(post).toFixed(1)}%"></i></div><div class="sub">After training, same task</div></div>
      <div class="tile delta ${dirClass}"><div class="k">${ch.dir === 'same' ? 'No change' : 'Change'}</div><div class="v tab">${ch.dir === 'same' ? '0' : fmtDelta(ch.delta)}${ch.delta !== null ? '<small>points</small>' : ''}</div>
        <div class="sub">${esc(ch.word)}</div></div>
    </div>
    <p class="verdict">${esc(changeSentence(pre, post))}${measured.length ? ` Checks passed: ${passedPre} of ${measured.length} before, ${passedPost} of ${measured.length} after.` : ''}</p>
    ${checks.length ? `<div class="outcomes">${ORDER.filter((k) => k !== 'not-measured' || counts[k]).map((k) => {
      const o = OUTCOMES[k];
      return `<div class="oc"><span class="ocn tab" style="color:${o.color}">${counts[k]}</span><span class="ocl">${icon(o.icon, o.color, 12)}${o.label}</span></div>`;
    }).join('')}</div>` : ''}
  </section>`;

  const checksHtml = checks.length ? `
  <section class="sec">
    <h2><span class="num">01</span>Check by check</h2>
    <p class="lede">The same automated checks ran on the pre-test and the post-test. Rows are grouped by outcome.</p>
    <table class="ct">
      <colgroup><col class="c-label">${hasGroups ? '<col class="c-group">' : ''}<col class="c-pf"><col class="c-pf"><col class="c-out"></colgroup>
      <thead><tr><th>Check</th>${hasGroups ? '<th>Group</th>' : ''}<th>Pre-test</th><th>Post-test</th><th>Outcome</th></tr></thead>
      <tbody>${sorted.map((c) => {
        const det = [c.detailPre && `pre: ${c.detailPre}`, c.detailPost && `post: ${c.detailPost}`].filter(Boolean).join(' \u00b7 ');
        return `<tr class="o-${c.outcome}"><td><div class="cl">${esc(c.label)}</div>${det ? `<div class="cd">${esc(det)}</div>` : ''}</td>${hasGroups ? `<td class="grp">${esc(c.group)}</td>` : ''}<td>${passCell(c.pre)}</td><td>${passCell(c.post)}</td><td>${pill(c.outcome)}</td></tr>`;
      }).join('')}</tbody>
    </table>
  </section>` : '';

  const lessonsHtml = `
  <section class="sec">
    <h2><span class="num">02</span>What your agent learnt</h2>
    ${lessons.length ? `<p class="lede">Each lesson is paired with the check that evidences it. Notes the agent wrote about itself are marked <span class="sr">Self-reported</span> and were not independently verified.</p>
    <ol class="lessons">${lessons.map((l, i) => {
      const c = l.checkId ? byId.get(str(l.checkId)) : null;
      const self = l.selfReported === true;
      let ev;
      if (c) ev = `<span class="ev-k">Evidence</span><span class="ev-v">${esc(c.label)}</span>${pill(c.outcome)}`;
      else if (l.checkId) ev = `<span class="ev-k">Evidence</span><span class="ev-v">${esc(l.checkId)}</span><span class="ev-none">check not found in this run</span>`;
      else ev = `<span class="ev-k">Evidence</span><span class="ev-none">No linked check</span>`;
      return `<li class="avoid"><span class="ln tab">${String(i + 1).padStart(2, '0')}</span><div class="lb"><p class="lt">${esc(l.text)}${self ? ' <span class="sr">Self-reported</span>' : ''}</p><div class="ev">${ev}</div></div></li>`;
    }).join('')}</ol>` : '<p class="empty">No lessons were recorded for this run.</p>'}
  </section>`;

  const memoryHtml = `
  <section class="sec avoid">
    <h2><span class="num">03</span>Saved to your agent\u2019s memory</h2>
    ${memory.length ? `<p class="lede">These entries were written to the agent\u2019s memory and can be reused in later work.</p>
    <ul class="mem">${memory.map((m, i) => `<li class="avoid">${markSvg('mm' + i, 12, { glow: false })}<div>${m.title ? `<b>${esc(m.title)}</b>` : ''}${m.text ? `<span>${esc(m.text)}</span>` : ''}</div></li>`).join('')}</ul>` : '<p class="empty">Nothing was saved to memory in this run.</p>'}
  </section>`;

  const trainingHtml = `
  <section class="sec avoid">
    <h2><span class="num">04</span>What the training included</h2>
    ${training.length ? `<div class="tr">${training.map((t) => `<div class="tc"><div class="tn tab">${fmtNum(num(t.count))}</div><div class="tl">${esc(t.label)}</div></div>`).join('')}</div>
    <p class="note">Counts only. The master\u2019s training material and the internals of its checks are not reproduced in this report.</p>` : '<p class="empty">Training details were not provided.</p>'}
  </section>`;

  const nextHtml = nextSteps.length ? `
  <section class="sec avoid">
    <h2><span class="num">05</span>Next steps</h2>
    <ol class="steps">${nextSteps.map((x) => `<li>${esc(x)}</li>`).join('')}</ol>
  </section>` : '';

  const methodItems = [
    `The agent did the same task twice: once before training (pre-test) and once after it (post-test). The task: ${str(d.task).trim().replace(/[.s]+$/, '') || 'not stated'}.`,
    `Both outputs were scored by the same automated checks${checks.length ? ` (${checks.length} in total)` : ''}, on a scale of 0 to ${fmtNum(max)}. No human or model judged the scores.`,
    ...extraMethod,
  ];
  const limitItems = [
    'Automated checks measure conformance to stated, testable rules. They do not measure taste, originality or factual correctness.',
    `${rounds === 1 ? 'This is a single round' : `This is ${fmtNum(rounds)} rounds`}; repeated runs can score differently, so treat the change as indicative, not definitive.`,
    'The scores apply to this task only and do not predict performance on other tasks.',
    'Lessons marked self-reported are the agent\u2019s own notes and were not independently verified.',
    'The pre-test is the agent\u2019s own first attempt; the effort put into it is not independently verified, so a low pre-test score makes the measured change less meaningful.',
    ...extraLimits,
  ];
  const methodHtml = `
  <section class="sec avoid">
    <h2><span class="num">${nextSteps.length ? '06' : '05'}</span>How scores were measured</h2>
    <div class="two">
      <div><h3>Method</h3><ul class="bul">${methodItems.map((x) => `<li>${esc(x)}</li>`).join('')}</ul></div>
      <div><h3>Limits</h3><ul class="bul">${limitItems.map((x) => `<li>${esc(x)}</li>`).join('')}</ul></div>
    </div>
  </section>`;

  let usageHtml = '';
  if (u && typeof u === 'object') {
    const rows = [];
    const it = num(u.inputTokens), ot = num(u.outputTokens), tt = num(u.totalTokens), cost = num(u.cost);
    if (it !== null) rows.push(['Input tokens', fmtInt(it)]);
    if (ot !== null) rows.push(['Output tokens', fmtInt(ot)]);
    if (tt !== null) rows.push(['Total tokens', fmtInt(tt)]);
    if (cost !== null) rows.push(['Cost', `${cost.toFixed(cost < 1 ? 4 : 2)} ${str(u.currency) || 'USD'}`]);
    if (rows.length) {
      usageHtml = `
  <section class="sec avoid">
    <h2><span class="num">${nextSteps.length ? '07' : '06'}</span>Tokens and cost</h2>
    <div class="usage">${rows.map(([k, v]) => `<div><div class="k">${esc(k)}</div><div class="v tab">${esc(v)}</div></div>`).join('')}</div>
    ${u.note ? `<p class="note">${esc(u.note)}</p>` : '<p class="note">As reported for this run.</p>'}
  </section>`;
    }
  }

  // CSS string context: keep only characters that cannot end the string, the rule or the <style> element
  const footLabel = ['Hue Mind', 'Training Results Report', reportId].filter(Boolean).join('  ·  ')
    .replace(/[^A-Za-z0-9 ._:#/·-]/g, '').slice(0, 90);

  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Training Results Report \u2014 ${esc(name)} \u2014 Hue Mind</title>
<style>
@page{size:A4 portrait;margin:15mm 0 16mm 0;
  @bottom-center{content:"${footLabel}  ·  Page " counter(page) " of " counter(pages);white-space:pre;font-family:${FONT_DISPLAY.replace(/"/g, "'")};font-size:7px;letter-spacing:.08em;color:${C.subtle}}}
@page:first{margin-top:0}
${baseCss}
${lockupCss}
body{background:${C.paper};font-size:9.4px;line-height:1.55}
.avoid{break-inside:avoid;page-break-inside:avoid}
.hero{position:relative;background:${C.ink};color:#EEF1F8;padding:13mm 15mm 10mm;overflow:hidden}
.hero::after{content:'';position:absolute;left:0;right:0;bottom:0;height:1.1mm;background:${spectrumCss()}}
.hero .lk-tag{color:#8C97B0}
.hero-top{position:relative;display:flex;justify-content:space-between;align-items:flex-start}
.hero-id{text-align:right;font-size:7.6px;line-height:1.7;color:#8C97B0}
.hero-id b{font-family:${FONT_MONO};color:#E6EAF2;font-weight:600}
.hero-mark{position:absolute;right:-14mm;bottom:-34mm;opacity:.13}
.eyebrow{position:relative;margin-top:11mm;display:flex;align-items:center;gap:8px;font-family:${FONT_DISPLAY};font-size:8.4px;font-weight:700;letter-spacing:.24em;text-transform:uppercase;color:#C8D0E0}
.spec-tag{margin-left:3mm;padding:.4mm 2mm;border-radius:99px;border:1px dashed #C4ACFF;color:#C4ACFF;font-size:6.6px;letter-spacing:.14em}
.eyebrow i{display:block;width:24px;height:2.5px;border-radius:2px;background:${spectrumCss()}}
.hero h1{position:relative;margin-top:3mm;font-family:${FONT_DISPLAY};font-size:30px;font-weight:700;letter-spacing:-0.035em;line-height:1.05;color:#fff;overflow-wrap:anywhere}
.hero .for{position:relative;margin-top:2.6mm;font-size:11px;color:#A4AFC6;overflow-wrap:anywhere}
.hero .for b{color:#fff;font-weight:600}
.page1{padding:7mm 15mm 0}
.meta{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:3.2mm 6mm;padding-bottom:5mm;border-bottom:1px solid ${C.line}}
.meta dt{font-size:6.6px;font-weight:700;letter-spacing:.16em;text-transform:uppercase;color:${C.subtle}}
.meta dd{margin-top:.8mm;font-size:9.4px;font-weight:600;color:${C.text};overflow-wrap:anywhere;line-height:1.35}
.meta dd.mono{font-family:${FONT_MONO};font-size:8.4px}
.task{margin-top:4.2mm;display:flex;gap:4mm;align-items:baseline}
.task .k{flex:none;font-size:6.6px;font-weight:700;letter-spacing:.16em;text-transform:uppercase;color:${C.subtle};width:16mm}
.task .v{font-size:10px;color:${C.text};overflow-wrap:anywhere}
.summary{margin-top:5mm}
.tiles{display:grid;grid-template-columns:1fr 1fr 1fr;gap:4mm}
.tile{position:relative;border:1px solid ${C.line};border-radius:2.4mm;padding:4mm 4.4mm 3.6mm;background:${C.paperWarm};overflow:hidden}
.tile .k{font-size:6.8px;font-weight:700;letter-spacing:.16em;text-transform:uppercase;color:${C.subtle}}
.tile .v{margin-top:1.6mm;font-family:${FONT_DISPLAY};font-size:32px;font-weight:700;letter-spacing:-0.04em;line-height:1;color:${C.ink}}
.tile .v small{font-size:10px;font-weight:600;color:${C.subtle};letter-spacing:0;margin-left:3px}
.tile .bar{margin-top:3mm;height:1.6mm;border-radius:1mm;background:${C.lineSoft};overflow:hidden}
.tile .bar i{display:block;height:100%;border-radius:1mm}
.b-pre{background:#8A90A6}.b-post{background:${spectrumCss()}}
.tile .sub{margin-top:2mm;font-size:8px;color:${C.muted}}
.tile.delta{background:${C.ink};border-color:${C.ink}}
.tile.delta .k{color:#8C97B0}.tile.delta .sub{color:#A4AFC6}
.tile.delta.up .v{color:#7BE8B3}.tile.delta.down .v{color:#FF9C9A}.tile.delta.same .v{color:#fff}
.tile.delta .v small{color:#8C97B0}
.tile.delta::before{content:'';position:absolute;left:0;right:0;top:0;height:.8mm;background:${spectrumCss()}}
.verdict{margin-top:3.6mm;font-size:10px;color:${C.text}}
.outcomes{margin-top:4mm;display:grid;grid-template-columns:repeat(auto-fit,minmax(0,1fr));border:1px solid ${C.line};border-radius:2.4mm;overflow:hidden}
.oc{padding:3mm 4mm;border-right:1px solid ${C.line};display:flex;flex-direction:column;gap:1mm}
.oc:last-child{border-right:0}
.ocn{font-family:${FONT_DISPLAY};font-size:20px;font-weight:700;letter-spacing:-0.03em;line-height:1}
.ocl{display:flex;align-items:center;gap:4px;font-size:8px;font-weight:600;color:${C.muted}}
.content{padding:0 15mm}
.page1 + .content{padding-top:0}
.sec{margin-top:8mm}
h2{display:flex;align-items:baseline;gap:3mm;font-family:${FONT_DISPLAY};font-size:15px;font-weight:700;letter-spacing:-0.02em;color:${C.ink};padding-bottom:2.2mm;border-bottom:1px solid ${C.ink};break-after:avoid;page-break-after:avoid}
h2 .num{font-family:${FONT_MONO};font-size:8px;font-weight:600;color:${C.honeyDeep};letter-spacing:.04em}
h3{font-family:${FONT_DISPLAY};font-size:8px;font-weight:700;letter-spacing:.16em;text-transform:uppercase;color:${C.subtle};margin-bottom:2mm}
.lede{margin-top:2.6mm;color:${C.muted};font-size:9px;break-after:avoid}
.empty{margin-top:3mm;color:${C.muted};font-style:italic}
.note{margin-top:2.6mm;font-size:8px;color:${C.subtle}}
.ct{margin-top:3mm;width:100%;border-collapse:collapse;table-layout:fixed}
.ct col.c-label{width:auto}.ct col.c-group{width:19mm}.ct col.c-pf{width:16mm}.ct col.c-out{width:31mm}
.ct thead{display:table-header-group}
.ct th{text-align:left;font-size:6.6px;font-weight:700;letter-spacing:.16em;text-transform:uppercase;color:${C.subtle};padding:2mm 2mm 1.6mm;border-bottom:1px solid ${C.line}}
.ct td{padding:2.1mm 2mm;border-bottom:1px solid ${C.lineSoft};vertical-align:top}
.ct tr{break-inside:avoid;page-break-inside:avoid}
.ct .cl{font-weight:600;color:${C.text};overflow-wrap:anywhere;line-height:1.4}
.ct .cd{margin-top:.6mm;font-size:7.6px;color:${C.subtle};overflow-wrap:anywhere;line-height:1.4}
.ct .grp{font-size:8px;color:${C.muted};overflow-wrap:anywhere}
.ct tr.o-newly-broken td:first-child{box-shadow:inset 2px 0 0 ${C.bad}}
.ct tr.o-fixed td:first-child{box-shadow:inset 2px 0 0 ${C.good}}
.pf{display:inline-flex;align-items:center;gap:3px;font-size:8.2px;font-weight:600;white-space:nowrap}
.pf.ok{color:${C.good}}.pf.no{color:${C.bad}}.pf.na{color:${C.subtle}}
.pill{display:inline-flex;align-items:center;gap:4px;padding:.8mm 2mm .8mm 1.4mm;border-radius:99px;font-size:7.8px;font-weight:650;white-space:nowrap;line-height:1.3}
.sr{display:inline-block;padding:.2mm 1.6mm;border-radius:99px;border:1px dashed ${C.violet};color:${C.violet};font-size:7px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;white-space:nowrap;vertical-align:1px;font-style:normal}
.lessons{list-style:none;margin-top:3mm}
.lessons li{display:grid;grid-template-columns:9mm minmax(0,1fr);padding:3mm 0;border-bottom:1px solid ${C.lineSoft}}
.lessons .ln{font-family:${FONT_MONO};font-size:9px;font-weight:600;color:${C.honeyDeep};padding-top:.4mm}
.lessons .lt{font-size:10px;color:${C.text};line-height:1.5;overflow-wrap:anywhere}
.ev{margin-top:1.6mm;display:flex;flex-wrap:wrap;align-items:center;gap:1.4mm 2.4mm;font-size:8px}
.ev-k{font-size:6.6px;font-weight:700;letter-spacing:.16em;text-transform:uppercase;color:${C.subtle}}
.ev-v{color:${C.muted};overflow-wrap:anywhere}
.ev-none{color:${C.subtle};font-style:italic}
.mem{list-style:none;margin-top:3mm;display:grid;grid-template-columns:1fr 1fr;gap:2.4mm 5mm}
.mem li{display:flex;gap:2.4mm;align-items:flex-start;padding:2.6mm 3mm;border:1px solid ${C.line};border-radius:2mm;background:${C.paperWarm}}
.mem li svg{flex:none;margin-top:.6mm}
.mem li div{min-width:0;overflow-wrap:anywhere;line-height:1.45}
.mem b{display:block;font-weight:650;color:${C.text};font-size:9px}
.mem span{color:${C.muted};font-size:8.6px}
.tr{margin-top:3mm;display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:2.4mm}
.tc{padding:3mm 3.4mm;border:1px solid ${C.line};border-radius:2mm}
.tn{font-family:${FONT_DISPLAY};font-size:20px;font-weight:700;letter-spacing:-0.03em;color:${C.ink};line-height:1}
.tl{margin-top:1.4mm;font-size:8px;color:${C.muted};overflow-wrap:anywhere;line-height:1.35}
.steps{margin-top:3mm;padding-left:0;list-style:none;counter-reset:s}
.steps li{counter-increment:s;position:relative;padding:2.2mm 0 2.2mm 9mm;border-bottom:1px solid ${C.lineSoft};font-size:9.6px;overflow-wrap:anywhere;break-inside:avoid}
.steps li::before{content:counter(s);position:absolute;left:0;top:2mm;width:5.4mm;height:5.4mm;border-radius:50%;background:${C.ink};color:#fff;font-size:7.6px;font-weight:700;display:flex;align-items:center;justify-content:center}
.two{margin-top:3.4mm;display:grid;grid-template-columns:1fr 1fr;gap:7mm}
.bul{list-style:none}
.bul li{position:relative;padding-left:4mm;margin-bottom:1.8mm;color:${C.text};font-size:8.8px;overflow-wrap:anywhere}
.bul li::before{content:'';position:absolute;left:0;top:1.6mm;width:1.6mm;height:1.6mm;transform:rotate(45deg);background:${C.honey}}
.usage{margin-top:3mm;display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:2.4mm}
.usage > div{padding:3mm 3.4mm;border:1px solid ${C.line};border-radius:2mm}
.usage .k{font-size:6.6px;font-weight:700;letter-spacing:.16em;text-transform:uppercase;color:${C.subtle}}
.usage .v{margin-top:1mm;font-family:${FONT_DISPLAY};font-size:14px;font-weight:700;color:${C.ink}}
.scope{margin-top:8mm;padding:3.6mm 4mm;border-radius:2mm;background:${C.paperWarm};border:1px solid ${C.line};font-size:8.2px;color:${C.muted};position:relative;overflow:hidden}
.scope b{color:${C.text}}
.scope .hc{position:absolute;inset:0;pointer-events:none}
.scope p{position:relative}
.scope .vu{margin-top:1.4mm;font-family:${FONT_MONO};font-size:7.6px;color:${C.violet};overflow-wrap:anywhere}
</style></head>
<body>
<header class="hero">
  <div class="hero-mark">${markSvg('rhm', 210, { glow: false })}</div>
  <div class="hero-top">
    ${lockup('rlk', 34, { dark: true })}
    <div class="hero-id">
      ${reportId ? `<div>Report <b>${esc(reportId)}</b></div>` : ''}
      ${issued ? `<div>${esc(issued)}</div>` : ''}
    </div>
  </div>
  <div class="eyebrow"><i></i>Training Results Report${d.specimen ? '<span class="spec-tag">Specimen · sample data</span>' : ''}</div>
  <h1>${esc(name)}</h1>
  <p class="for">Pre-test, training${master.name ? ` with <b>${esc(master.name)}</b>` : ''}, then the same work as a post-test${master.skill ? ` \u00b7 ${esc(master.skill)}` : ''}</p>
</header>
<div class="page1">
  ${metaHtml}
  ${d.task ? `<div class="task"><span class="k">Task</span><span class="v">${esc(d.task)}</span></div>` : ''}
  ${summaryHtml}
</div>
<div class="content">
  ${checksHtml}
  ${lessonsHtml}
  ${memoryHtml}
  ${trainingHtml}
  ${nextHtml}
  ${methodHtml}
  ${usageHtml}
  <div class="scope avoid"><div class="hc">${honeycombPattern('rsc', { r: 8, stroke: C.ink, opacity: 0.04 })}</div>
    <p><b>Scope.</b> ${esc(REPORT_SCOPE_TEXT)}</p>
    ${isWebUrl(d.verifyUrl) ? `<p class="vu">Verify: ${esc(String(d.verifyUrl).trim())}</p>` : ''}
  </div>
</div>
</body></html>`;
}
