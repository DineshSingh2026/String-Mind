// Fairness gates (src/gates.mjs): copy, brief relevance, substance floor, essential checks. Pure: no checker runs here
// (the gates only read a checker result), so these tests use the shipped samples/exemplars and synthetic results.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { MASTER_IDS, MASTERS_DIR, masterConfig } from '../src/opts.mjs';
import { applyGates, evaluateGates, copyMeasure, relevanceMeasure, readableText, GATE_IDS, BUNDLE_DIR } from '../src/gates.mjs';

const bundle = (id) => JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(BUNDLE_DIR, `${id}.json.gz`))).toString('utf8'));
const sample = (id, f) => fs.readFileSync(path.join(MASTERS_DIR, id, 'samples', f), 'utf8');
const brief = (id, b) => masterConfig(id).briefs.find((x) => x.id === b);
const ok = (extra = []) => ({ score: 100, taught: 100, heldOut: 100, passed: 1, total: 1, checks: [{ id: 'x', group: 'taught', label: 'x', pass: true, detail: '' }, ...extra], ms: 1 });
const gate = (r, id) => r.checks.find((c) => c.id === id);

test('every brief of every master has gate terms; research uses the packet instead', () => {
  for (const id of MASTER_IDS) {
    const c = masterConfig(id);
    assert.ok(c.gates && c.gates.briefs, `${id}: gates missing`);
    for (const b of c.briefs) {
      const g = c.gates.briefs[b.id];
      assert.ok(g, `${id}/${b.id}: no gate terms`);
      if (id === 'research-analysis') continue;
      assert.ok(g.terms.length >= (id === 'qa-testing' ? 1 : 6), `${id}/${b.id}: too few term groups`);
    }
  }
});

test('hidden gate terms never reach the bundle', () => {
  for (const id of MASTER_IDS) {
    const raw = JSON.stringify(bundle(id));
    assert.ok(!/"gates"\s*:|nameRequired|minFraction|"terms"\s*:\s*\[\[/.test(raw), `${id}: gate config leaked into the bundle`);
    for (const b of bundle(id).briefs) assert.equal(b.gates, undefined);
  }
});

test('copy gate: a verbatim or name-swapped exemplar is caught in every master; an honest strong sample on its own brief is not', () => {
  for (const id of MASTER_IDS) {
    const b = masterConfig(id).briefs.find((x) => x.set === 'test');
    const ex = bundle(id).exemplars[0];
    const v = evaluateGates({ masterId: id, brief: b, content: ex.body, result: ok() });
    assert.equal(v.find((x) => x.id === 'gate-original').pass, false, `${id}: verbatim copy not caught`);
    // name swap: every capitalised word replaced by the brief's project name
    const proj = masterConfig(id).gates.briefs[b.id].name[0] || b.title;
    const swapped = ex.body.replace(/\b[A-Z][a-z]{3,}(?: [A-Z][a-z]{3,})*\b/g, proj);
    assert.ok(copyMeasure({ masterId: id, brief: b, content: swapped }).worst, `${id}: name-swapped copy not caught`);
  }
  const s = sample('prompting', 'strong.md');
  assert.equal(copyMeasure({ masterId: 'prompting', brief: brief('prompting', 'support-triage'), content: s, excludeRefs: ['strong.md'] }).worst, null);
});

test('copy gate: own practice answer reused for the post-test, and the brief pasted back, are caught', () => {
  const s = sample('content-creation', 'strong.md');
  const b = brief('content-creation', 'cc-fernhill');
  const reused = s.replace(/Pantrybook/g, 'Fernhill Tutors');
  const m = copyMeasure({ masterId: 'content-creation', brief: b, content: reused, practice: [s], excludeRefs: ['strong.md', 'weak.md', 'strong-thin.md'] });
  assert.equal(m.worst?.kind, 'practice');
  const pasted = copyMeasure({ masterId: 'content-creation', brief: b, content: `${b.text}\n\n${b.text}` });
  assert.equal(pasted.worst?.kind, 'brief');
});

test('relevance: on-brief strong samples pass; an off-brief one fails; keywords bolted onto one end fail the spread rule', () => {
  const on = [['prompting', 'strong.md', 'support-triage'], ['marketing-seo', 'strong.html', 'seo-inv'], ['content-creation', 'strong.md', 'cc-pantry'], ['script-writing', 'strong.fountain', 'ferry-key'], ['web-development', 'strong.site', 'web-repair'], ['image-prompting', 'strong.json', 'ledgerleaf-fintech'], ['frontend-eng', 'strong.html', 'sortable-table']];
  for (const [id, f, b] of on) assert.equal(relevanceMeasure(id, brief(id, b), sample(id, f)).pass, true, `${id} ${f} on ${b}`);
  assert.equal(relevanceMeasure('prompting', brief('prompting', 'invoice-extraction'), sample('prompting', 'strong.md')).pass, false);
  // an off-brief PRD with the brief text appended at the end: terms present but only in the last part
  const b = brief('product-management', 'clinic-no-shows');
  const stuffed = `${sample('product-management', 'strong.md')}\n\n${b.text}`;
  const r = relevanceMeasure('product-management', b, stuffed);
  assert.equal(r.pass, false, JSON.stringify(r));
});

test('substance floor: an empty or stub file scores 0 in every master', () => {
  for (const id of MASTER_IDS) for (const content of ['', 'TODO']) {
    const b = masterConfig(id).briefs[0];
    const r = applyGates({ masterId: id, brief: b, content, result: { ...ok(), score: 44 } });
    assert.equal(gate(r, 'gate-substance').pass, false, id);
    assert.equal(r.score, 0, id);
  }
});

test('essential gates: QA tests that fail on the correct module score 0; marketing without the keyword in title/h1 is capped', () => {
  const qa = sample('qa-testing', 'strong.mjs');
  const res = ok([{ id: 'passes-on-correct', group: 'taught', label: 'Passes on the correct module', pass: false, detail: '' }, { id: 'enough-tests', group: 'taught', label: 'Enough tests', pass: true, detail: '' }]);
  const r = applyGates({ masterId: 'qa-testing', brief: brief('qa-testing', 'cart-pricing'), content: qa, result: res });
  assert.equal(gate(r, 'gate-essential').pass, false);
  assert.equal(r.score, 0);
  // one wrong assertion in an otherwise working suite (>= 90% pass) is not a gate failure
  const one = ok([{ id: 'passes-on-correct', group: 'taught', label: 'Passes on the correct module', pass: false, detail: 'exit 1; pass 165, fail 1' }, { id: 'enough-tests', group: 'taught', label: 'Enough tests', pass: true, detail: '' }]);
  assert.equal(gate(applyGates({ masterId: 'qa-testing', brief: brief('qa-testing', 'cart-pricing'), content: qa, result: one }), 'gate-essential').pass, true);
  const m = applyGates({ masterId: 'marketing-seo', brief: brief('marketing-seo', 'seo-inv'), content: sample('marketing-seo', 'strong.html'), result: ok([{ id: 'title-keyword', group: 'taught', label: 'Title has the keyword', pass: false, detail: '' }, { id: 'h1-keyword', group: 'taught', label: 'H1 has the keyword', pass: false, detail: '' }]) });
  assert.equal(gate(m, 'gate-essential').pass, false);
  assert.ok(m.score <= 20);
});

test('research-analysis: an answer to a different brief is capped at 0 (the brief the course assigned decides)', () => {
  const s = sample('research-analysis', 'strong.md');
  const res = ok([{ id: 'brief-id', group: 'taught', label: 'First line names the brief id', pass: true, detail: 'identified via header: bike-lanes' }]);
  const wrong = applyGates({ masterId: 'research-analysis', brief: brief('research-analysis', 'heat-pumps'), content: s, result: res });
  assert.equal(gate(wrong, 'gate-on-brief').pass, false);
  assert.equal(wrong.score, 0);
  const right = applyGates({ masterId: 'research-analysis', brief: brief('research-analysis', 'bike-lanes'), content: s, result: res });
  assert.equal(gate(right, 'gate-on-brief').pass, true);
});

test('applyGates: gate checks are named, disclosed and counted; errors pass through; scores are only ever capped', () => {
  const s = sample('prompting', 'strong.md');
  const b = brief('prompting', 'support-triage');
  const r = applyGates({ masterId: 'prompting', brief: b, content: s, result: { ...ok(), score: 87 } });
  for (const id of ['gate-substance', 'gate-original', 'gate-on-brief']) assert.equal(gate(r, id).group, 'taught');
  assert.equal(r.total, 1 + 3);
  // the strong sample is itself a reference: submitting it verbatim is a copy
  assert.equal(gate(r, 'gate-original').pass, false);
  assert.equal(r.score, 0);
  const err = { score: 0, taught: 0, heldOut: 0, passed: 0, total: 0, checks: [], error: 'x', fault: 'platform', ms: 0 };
  assert.equal(applyGates({ masterId: 'prompting', brief: b, content: s, result: err }), err);
  const twice = applyGates({ masterId: 'prompting', brief: b, content: s, result: r });
  assert.equal(twice.checks.filter((c) => GATE_IDS.includes(c.id)).length, 3, 'applying twice does not duplicate gate checks');
});

test('gate details never reveal the hidden term lists', () => {
  for (const id of MASTER_IDS.filter((x) => x !== 'research-analysis')) {
    const c = masterConfig(id);
    for (const b of c.briefs) {
      const other = c.briefs.find((x) => x.id !== b.id);
      const content = bundle(id).exemplars[0].body; // off-brief and copied
      const r = applyGates({ masterId: id, brief: b, content, result: ok() });
      const details = r.checks.filter((x) => GATE_IDS.includes(x.id)).map((x) => x.detail).join(' \n ').toLowerCase();
      // words of the fixed detail templates in gates.mjs: a term made only of those cannot be a leak
      const template = new Set(fs.readFileSync(new URL('../src/gates.mjs', import.meta.url), 'utf8').toLowerCase().match(/[a-z0-9]+/g));
      for (const group of c.gates.briefs[b.id].terms) for (const t of group) {
        const w = t.replace(/^=/, '').toLowerCase();
        if (w.length < 4 || (w.match(/[a-z0-9]+/g) || []).every((x) => template.has(x))) continue;
        const words = w.match(/[a-z0-9]+/g) || [];
        const re = new RegExp(`(^|[^a-z0-9])${words.join('[^a-z0-9]+')}($|[^a-z0-9])`);
        assert.ok(!re.test(details), `${id}/${b.id}: detail reveals term "${t}"`);
      }
      void other;
    }
  }
});

test('readableText drops comments and CSS but keeps alt text', () => {
  const t = readableText('design', '<!-- Ledgerly invoice --><style>.invoice{}</style><img alt="Overdue invoices"><p>Hello</p>');
  assert.ok(!/Ledgerly|\.invoice/.test(t));
  assert.match(t, /Overdue invoices/);
  assert.match(t, /Hello/);
});
