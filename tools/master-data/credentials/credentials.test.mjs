// node --test tools/master-data/credentials/credentials.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { renderCertificate, changeSentence, SCOPE_TEXT } from './certificate.mjs';
import { renderResultsReport, classify, REPORT_SCOPE_TEXT } from './results-report.mjs';
import { esc, isWebUrl, safeQrSvg, change } from './brand.mjs';
import * as S from './sample-data.mjs';

const textOf = (html) => html.replace(/<style>[\s\S]*?<\/style>/g, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');

function assertSelfContained(html) {
  assert.ok(!/<link\b/i.test(html), 'no <link>');
  assert.ok(!/@import/i.test(html), 'no @import');
  assert.ok(!/<script\b/i.test(html), 'no <script>');
  assert.ok(!/\s(src|href)\s*=\s*["']?\s*(https?:|\/\/)/i.test(html), 'no external src/href');
  assert.ok(!/url\(\s*['"]?(https?:|\/\/)/i.test(html), 'no external url()');
  assert.equal((html.match(/<style>/g) || []).length, 1, 'exactly one <style>');
  assert.equal((html.match(/<\/style>/g) || []).length, 1, 'exactly one </style>');
}

const allCerts = { improved: S.certificateImproved, ...S.certificateEdgeCases, injection: S.certificateInjection };

test('certificate: required content and honest scope line', () => {
  const html = renderCertificate(S.certificateImproved);
  const t = textOf(html);
  for (const s of ['Hue', 'Certificate of Training Completion', 'Juniper Atlas', 'Maya Okafor', 'Northwind Studio',
    'UI/UX Master', 'Accessible interface design', 'Pre-test', 'Post-test', '56', '88', '+32', '9/16', '14/16',
    '28 November 2026', 'HM-CRT-2026-11-0427', 'https://huemind.example/verify/HM-CRT-2026-11-0427']) {
    assert.ok(t.includes(s), `missing: ${s}`);
  }
  assert.ok(t.includes(esc(SCOPE_TEXT)) || t.includes(SCOPE_TEXT.replace(/'/g, '&#39;')), 'scope text present');
  assert.match(SCOPE_TEXT, /not a guarantee of general ability/);
  assert.match(html, /size:A4 landscape/);
});

test('certificate: never says "AIX" and every sample is self-contained', () => {
  for (const [k, d] of Object.entries(allCerts)) {
    const html = renderCertificate(d);
    assert.ok(!/AIX/.test(html), `${k} contains AIX`);
    assertSelfContained(html);
  }
});

test('certificate: no "improved" wording unless the score rose', () => {
  for (const k of ['zero-score', 'no-change', 'negative-change']) {
    const html = renderCertificate(S.certificateEdgeCases[k]);
    assert.ok(!/improv/i.test(textOf(html)), `${k} uses improve-language`);
  }
  assert.ok(!/improv/i.test(textOf(renderCertificate(S.certificateImproved))), 'even the rise case states facts, not praise');
});

test('certificate: zero score, no change and negative change render correctly', () => {
  const zero = textOf(renderCertificate(S.certificateEdgeCases['zero-score']));
  assert.match(zero, /Pre-test 0 \/100/);
  assert.match(zero, /0\/16/);
  assert.ok(zero.includes('44 points higher than the pre-test score 0'));

  const same = textOf(renderCertificate(S.certificateEdgeCases['no-change']));
  assert.ok(same.includes('No change'));
  assert.ok(same.includes('was the same as the pre-test score (75)'));
  assert.ok(!same.includes('+0') && !same.includes('−0'));

  const neg = textOf(renderCertificate(S.certificateEdgeCases['negative-change']));
  assert.ok(neg.includes('−12'), 'true minus sign');
  assert.ok(neg.includes('12 points lower than the pre-test score 81'));
  assert.ok(neg.includes('13/16') && neg.includes('11/16'));
});

test('certificate: long name is kept (up to the clip) and gets a smaller size', () => {
  const d = S.certificateEdgeCases['long-name'];
  const html = renderCertificate(d);
  assert.ok(html.includes(esc(d.agent.name)), 'full name present');
  const size = Number(html.match(/class="name" style="font-size:(\d+)px"/)[1]);
  assert.ok(size <= 29 && size >= 20, `size ${size}`);
  const huge = renderCertificate({ ...d, agent: { name: 'X'.repeat(500) } });
  assert.ok(!huge.includes('X'.repeat(121)), 'very long names are clipped');
  assert.ok(huge.includes('…'));
});

test('certificate: QR is optional and unsafe SVG is rejected', () => {
  assert.ok(renderCertificate(S.certificateImproved).includes('class="qr"'));
  assert.ok(!renderCertificate(S.certificateEdgeCases['zero-score']).includes('class="qr"'));
  const bad = renderCertificate(S.certificateInjection);
  assert.ok(!/onload/i.test(bad));
  assert.ok(!bad.includes('class="qr"'));
  assert.equal(safeQrSvg('<svg><use href="http://x/y#a"/></svg>'), '');
  assert.equal(safeQrSvg('<svg><rect onclick="x"/></svg>'), '');
  assert.equal(safeQrSvg('<svg><foreignObject/></svg>'), '');
  assert.ok(safeQrSvg('<svg viewBox="0 0 1 1"><rect width="1" height="1"/></svg>'));
});

test('injection strings are escaped everywhere', () => {
  const raw = S.INJECTION;
  for (const html of [renderCertificate(S.certificateInjection), renderResultsReport(S.reportInjection)]) {
    assert.ok(!html.includes(raw), 'raw injection string must not appear');
    assert.ok(!/<img\b/i.test(html), 'no <img>');
    assert.ok(!/<script\b/i.test(html), 'no <script>');
    assert.ok(!/<[^>]*\son[a-z]+\s*=/i.test(html), 'no live event-handler attribute inside any tag');
    assert.ok(!/javascript:/i.test(html), 'javascript: verification link dropped');
    assert.ok(html.includes('&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt;'), 'escaped form present');
    assertSelfContained(html);
  }
});

test('esc and isWebUrl', () => {
  assert.equal(esc(`<a href="x" onclick='y'>&\``), '&lt;a href=&quot;x&quot; onclick=&#39;y&#39;&gt;&amp;&#96;');
  assert.equal(esc(null), '');
  assert.ok(isWebUrl('https://huemind.example/verify/1'));
  assert.ok(!isWebUrl('javascript:alert(1)'));
  assert.ok(!isWebUrl('https://x/"><script>'));
});

test('change wording helpers', () => {
  assert.deepEqual(change(10, 10).dir, 'same');
  assert.deepEqual(change(10, 5).dir, 'down');
  assert.deepEqual(change(null, 5).dir, 'unknown');
  assert.ok(!/improv/i.test(changeSentence(80, 60)));
  assert.match(changeSentence(80, 81), /1 point higher/);
});

test('report: classify covers all four outcomes', () => {
  assert.equal(classify(false, true), 'fixed');
  assert.equal(classify(false, false), 'still-failing');
  assert.equal(classify(true, false), 'newly-broken');
  assert.equal(classify(true, true), 'unchanged-pass');
  assert.equal(classify(undefined, true), 'not-measured');
});

test('report: summary, table, lessons, memory, training, next steps, method', () => {
  const html = renderResultsReport(S.reportImproved);
  const t = textOf(html);
  assert.match(html, /size:A4 portrait/);
  for (const s of ['Training Results Report', 'Juniper Atlas', 'Pre-test', 'Post-test', '+32', 'Check by check',
    'What your agent learnt', 'Saved to your agent’s memory', 'What the training included', 'Next steps',
    'How scores were measured', 'Limits', 'single round', 'Tokens and cost', '90,147', 'Self-reported',
    'No linked check', 'Counts only']) assert.ok(t.includes(s), `missing: ${s}`);
  // outcome counts for the sample: 6 fixed, 1 newly broken, 1 still failing, 8 unchanged pass
  const counts = [...html.matchAll(/<span class="ocn tab"[^>]*>(\d+)<\/span><span class="ocl">.*?(Fixed|Newly broken|Still failing|Unchanged pass)</g)]
    .map((m) => [m[2], Number(m[1])]);
  assert.deepEqual(Object.fromEntries(counts), { 'Fixed': 6, 'Newly broken': 1, 'Still failing': 1, 'Unchanged pass': 8 });
  assert.equal((html.match(/<tr class="o-/g) || []).length, 16, 'one row per check');
  assert.ok(t.includes(REPORT_SCOPE_TEXT.replace(/'/g, '&#39;').replace(/’/g, '’')) || t.includes(REPORT_SCOPE_TEXT));
  assert.ok(!/AIX/.test(html));
  assertSelfContained(html);
});

test('report: no invented token or cost figures', () => {
  const noUsage = textOf(renderResultsReport({ ...S.reportImproved, usage: undefined }));
  assert.ok(!noUsage.includes('Tokens and cost'));
  const tokensOnly = textOf(renderResultsReport(S.reportImproved));
  assert.ok(!/\bCost\b \d/.test(tokensOnly), 'cost not shown when not provided');
  const withCost = textOf(renderResultsReport({ ...S.reportImproved, usage: { cost: 1.5, currency: 'USD' } }));
  assert.ok(withCost.includes('1.50 USD'));
  assert.ok(!withCost.includes('Input tokens'));
});

test('report: declined run has no improve-language and shows newly broken checks', () => {
  const t = textOf(renderResultsReport(S.reportDeclined));
  assert.ok(!/improv/i.test(t));
  assert.ok(t.includes('Lower after training'));
  assert.ok(t.includes('−12'));
  assert.ok(t.includes('Nothing was saved to memory in this run.'));
});

test('templates are pure: deterministic and do not mutate input', () => {
  for (const [fn, d] of [[renderCertificate, S.certificateImproved], [renderResultsReport, S.reportImproved]]) {
    const before = structuredClone(d);
    assert.equal(fn(d), fn(d));
    assert.deepEqual(d, before);
  }
});

test('empty input does not throw', () => {
  assert.doesNotThrow(() => renderCertificate());
  assert.doesNotThrow(() => renderCertificate(null));
  assert.doesNotThrow(() => renderResultsReport());
  const t = textOf(renderResultsReport({}));
  assert.ok(t.includes('No lessons were recorded'));
  assert.ok(t.includes('Training details were not provided'));
});
