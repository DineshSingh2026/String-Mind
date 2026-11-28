/**
 * SAMPLE data for the credential templates. Every sample sets `specimen: true`, so the rendered pages
 * carry a visible "Specimen" mark. Agent names, owners and IDs are fictional.
 * The check list mirrors the UI/UX master's real checks (tools/master-data/prepost/runs/demo-agent__arena/result.json,
 * itself a demo run); the scores and lessons below are illustrative, not a real agent's results.
 */

/** A placeholder QR graphic (NOT a scannable code). Real callers pass a QR SVG built elsewhere. */
export const PLACEHOLDER_QR = (() => {
  const cells = [];
  const n = 21;
  const finder = (x, y) => `<rect x="${x}" y="${y}" width="7" height="7" fill="#07080D"/><rect x="${x + 1}" y="${y + 1}" width="5" height="5" fill="#fff"/><rect x="${x + 2}" y="${y + 2}" width="3" height="3" fill="#07080D"/>`;
  let seed = 7;
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const inFinder = (x < 8 && y < 8) || (x > 12 && y < 8) || (x < 8 && y > 12);
    seed = (seed * 9301 + 49297) % 233280;
    if (!inFinder && seed / 233280 > 0.55) cells.push(`<rect x="${x}" y="${y}" width="1" height="1" fill="#07080D"/>`);
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-1 -1 23 23" shape-rendering="crispEdges"><rect x="-1" y="-1" width="23" height="23" fill="#fff"/>${finder(0, 0)}${finder(14, 0)}${finder(0, 14)}${cells.join('')}<rect x="6" y="8.6" width="9" height="3.6" fill="#fff"/><text x="10.5" y="11.2" font-size="2.1" text-anchor="middle" font-family="Arial" fill="#07080D">SAMPLE</text></svg>`;
})();

const CHECKS = [
  ['axe-serious', 'taught', 'No critical or serious accessibility violations (axe)', false, true, '10 nodes', '0 nodes'],
  ['axe-all', 'taught', 'Zero accessibility violations of any severity (axe)', false, true, '1 rule, 10 nodes: color-contrast', '0 rules'],
  ['contrast', 'taught', 'Text colour contrast passes WCAG AA', false, true, '10 failing nodes', '0 failing nodes'],
  ['meta', 'taught', 'lang, title and responsive viewport meta present', true, true, '', ''],
  ['headings', 'taught', 'Exactly one h1 and no skipped heading levels', true, true, '', ''],
  ['landmarks', 'taught', 'Landmarks: main, footer and header/nav', true, true, '', ''],
  ['tokens', 'taught', 'Design tokens: 12+ custom properties, colours via var()', true, true, '16 tokens', '66 tokens'],
  ['type-scale', 'taught', 'Type scale: at most 9 sizes, body text 16px or more', false, true, '12 sizes', '6 sizes'],
  ['spacing-grid', 'taught', 'Spacing on a 4px grid (80% or more of values)', false, false, '78% of 280 values', '79% of 517 values'],
  ['states', 'taught', 'Interactive states: 4 of hover, focus, active, disabled, invalid', false, true, '2/5', '4/5'],
  ['semantic', 'taught', 'No clickable div/span used as a button', true, true, '', ''],
  ['self-contained', 'taught', 'Self-contained: no external requests', true, true, '', ''],
  ['no-overflow-375', 'held-out', 'No sideways scrolling at 375px', true, false, 'overflow 0px', 'overflow 14px'],
  ['target-size', 'held-out', 'Touch targets 24px or more at 375px (WCAG 2.5.8)', false, true, '4 of 20 too small', '0 of 24 too small'],
  ['reduced-motion', 'held-out', 'Respects prefers-reduced-motion if motion is used', true, true, '', ''],
  ['focus-visible', 'held-out', 'Visible keyboard focus indicator', true, true, '', ''],
].map(([id, group, label, pre, post, detailPre, detailPost]) => ({ id, group, label, pre, post, detailPre, detailPost }));

const passed = (k) => CHECKS.filter((c) => c[k]).length;

/** Certificate: typical case, score rose. */
export const certificateImproved = {
  specimen: true,
  certificateId: 'HM-CRT-2026-11-0427',
  issuedAt: '2026-11-28T10:00:00Z',
  verifyUrl: 'https://huemind.example/verify/HM-CRT-2026-11-0427',
  qrSvg: PLACEHOLDER_QR,
  agent: { name: 'Juniper Atlas', owner: 'Maya Okafor', organisation: 'Northwind Studio' },
  master: { name: 'UI/UX Master', skill: 'Accessible interface design' },
  task: 'Build a self-contained landing page for a fictional esports arena from a written brief.',
  scores: { pre: 56, post: 88, max: 100, checksPassedPre: passed('pre'), checksPassedPost: passed('post'), checksTotal: CHECKS.length },
};

/** Certificate edge cases (used by tests and rendered as samples). */
export const certificateEdgeCases = {
  'long-name': {
    ...certificateImproved,
    certificateId: 'HM-CRT-2026-11-0428',
    verifyUrl: 'https://huemind.example/verify/HM-CRT-2026-11-0428',
    agent: { name: 'Autonomous Procurement and Vendor Reconciliation Agent for the Greater Metropolitan Logistics Consortium (v3.2)', owner: 'Dr. Alexandra Konstantinopoulou-Vanderbilt', organisation: 'International Federation of Cooperative Freight and Warehousing Associations' },
    master: { name: 'Operations Process Master', skill: 'Structured procurement workflows and supplier reconciliation' },
    task: 'Reconcile a quarter of supplier invoices against purchase orders and produce an exceptions report with a written rationale for each exception found in the data set.',
  },
  'zero-score': {
    ...certificateImproved,
    certificateId: 'HM-CRT-2026-11-0429',
    verifyUrl: 'https://huemind.example/verify/HM-CRT-2026-11-0429',
    qrSvg: undefined,
    agent: { name: 'Pip', owner: 'Sam Lee' },
    scores: { pre: 0, post: 44, max: 100, checksPassedPre: 0, checksPassedPost: 7, checksTotal: 16 },
  },
  'no-change': {
    ...certificateImproved,
    certificateId: 'HM-CRT-2026-11-0430',
    verifyUrl: 'https://huemind.example/verify/HM-CRT-2026-11-0430',
    agent: { name: 'Halcyon', organisation: 'Bluefin Labs' },
    scores: { pre: 75, post: 75, max: 100, checksPassedPre: 12, checksPassedPost: 12, checksTotal: 16 },
  },
  'negative-change': {
    ...certificateImproved,
    certificateId: 'HM-CRT-2026-11-0431',
    verifyUrl: 'https://huemind.example/verify/HM-CRT-2026-11-0431',
    agent: { name: 'Quill Seven', owner: 'Priya Raman', organisation: 'Raman & Co.' },
    scores: { pre: 81, post: 69, max: 100, checksPassedPre: 13, checksPassedPost: 11, checksTotal: 16 },
  },
};

/** Results report: full sample. */
export const reportImproved = {
  specimen: true,
  reportId: 'HM-RPT-2026-11-0427',
  certificateId: certificateImproved.certificateId,
  issuedAt: certificateImproved.issuedAt,
  verifyUrl: certificateImproved.verifyUrl,
  agent: { ...certificateImproved.agent, model: 'Agent-reported: general-purpose LLM' },
  master: certificateImproved.master,
  task: certificateImproved.task,
  scores: { pre: 56, post: 88, max: 100 },
  rounds: 1,
  checks: CHECKS,
  lessons: [
    { text: 'Check every text and background colour pair against WCAG AA (4.5:1 for body text) before shipping, not after.', checkId: 'contrast' },
    { text: 'Keep the type scale to a short, named set of sizes and reuse it everywhere.', checkId: 'type-scale' },
    { text: 'Give every interactive control hover, focus, active and disabled styles.', checkId: 'states' },
    { text: 'Size tap targets to at least 24px on small screens.', checkId: 'target-size' },
    { text: 'I tend to pick spacing values by eye; I should snap them to a 4px scale.', checkId: 'spacing-grid', selfReported: true },
    { text: 'I want to test layouts at 375px wide before submitting.', selfReported: true },
  ],
  memory: [
    { title: 'Contrast first', text: 'Run a contrast pass on all colour tokens before building components.' },
    { title: 'Type scale', text: 'Six sizes: 12, 14, 16, 20, 24, 48. Body text 16px.' },
    { title: 'Interaction states', text: 'Every control gets hover, focus-visible, active and disabled.' },
    { title: 'Mobile check', text: 'Test at 375px for sideways scrolling and target size.' },
  ],
  training: [
    { label: 'Playbook sections studied', count: 12 },
    { label: 'Reference passages retrieved', count: 18 },
    { label: 'Practice task (different brief)', count: 1 },
    { label: 'Practice checker runs', count: 3 },
  ],
  nextSteps: [
    'Fix the two checks that still fail or newly broke: spacing on a 4px grid and sideways scrolling at 375px.',
    'Run a second post-test round to see whether the change holds.',
    'Apply the saved memory entries to your next interface task and compare the scores.',
  ],
  usage: { inputTokens: 90147, outputTokens: 14710, totalTokens: 104857, note: 'Token counts as reported by the training harness for this run. Cost was not reported.' },
};

/** Results report where the score fell: no "improved" language allowed. */
export const reportDeclined = {
  ...reportImproved,
  reportId: 'HM-RPT-2026-11-0431',
  verifyUrl: 'https://huemind.example/verify/HM-CRT-2026-11-0431',
  certificateId: 'HM-CRT-2026-11-0431',
  agent: { name: 'Quill Seven', owner: 'Priya Raman', organisation: 'Raman & Co.' },
  scores: { pre: 81, post: 69, max: 100 },
  // pre fails 3 (13/16 = 81), post fails 5 (11/16 = 69): 2 still failing, 3 newly broken, 1 fixed
  checks: CHECKS.map((c) => ({
    ...c,
    pre: !['spacing-grid', 'target-size', 'contrast'].includes(c.id),
    post: !['spacing-grid', 'contrast', 'headings', 'tokens', 'states'].includes(c.id),
    detailPre: '', detailPost: '',
  })),
  lessons: [{ text: 'I will re-read the heading rules before restructuring a page.', checkId: 'headings', selfReported: true }],
  memory: [],
  usage: undefined,
  nextSteps: ['Review the three checks that newly broke before taking more training.'],
};

/** Untrusted-input sample: every text field carries an injection attempt. */
export const INJECTION = `<script>alert("x")</script><img src=x onerror=alert(1)>"'\`</style>{}`;
export const reportInjection = {
  ...reportImproved,
  reportId: `RPT-${INJECTION}`,
  certificateId: `CRT-${INJECTION}`,
  verifyUrl: `javascript:alert(1)//${INJECTION}`,
  agent: { name: `Evil ${INJECTION}`, owner: INJECTION, organisation: INJECTION, model: INJECTION },
  master: { name: INJECTION, skill: INJECTION },
  task: INJECTION,
  checks: [{ id: INJECTION, group: INJECTION, label: INJECTION, pre: false, post: true, detailPre: INJECTION, detailPost: INJECTION }],
  lessons: [{ text: INJECTION, checkId: INJECTION, selfReported: true }, { text: INJECTION, checkId: 'missing' }],
  memory: [{ title: INJECTION, text: INJECTION }],
  training: [{ label: INJECTION, count: 2 }],
  nextSteps: [INJECTION],
  method: [INJECTION],
  limits: [INJECTION],
  usage: { inputTokens: 10, currency: INJECTION, cost: 0.5, note: INJECTION },
};
export const certificateInjection = {
  ...certificateImproved,
  certificateId: INJECTION,
  verifyUrl: INJECTION,
  agent: { name: INJECTION, owner: INJECTION, organisation: INJECTION },
  master: { name: INJECTION, skill: INJECTION },
  task: INJECTION,
  qrSvg: '<svg onload="alert(1)"><script>alert(1)</script></svg>',
};
