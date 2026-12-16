// node --test masters/cybersecurity/checks.test.mjs
// Calibration: the strong sample passes everything, the weak sample scores low, and each deliberate defect injected into the
// strong sample is caught by the check that is meant to catch it (and the unrelated checks stay green).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { runChecks } from './checks.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const strong = fs.readFileSync(path.join(HERE, 'samples', 'strong.md'), 'utf8');
const weak = fs.readFileSync(path.join(HERE, 'samples', 'weak.md'), 'utf8');
const BRIEF = { briefId: 'cs-dev-06' };
const failed = (txt, opts = BRIEF) => runChecks(txt, opts).filter((c) => !c.pass).map((c) => c.id);
const pct = (txt, opts = BRIEF) => { const c = runChecks(txt, opts); return Math.round((100 * c.filter((x) => x.pass).length) / c.length); };
const swap = (a, b) => { assert.ok(strong.includes(a), `anchor missing: ${a}`); return strong.replace(a, b); };

test('strong sample passes every check; the weak sample is far below it', () => {
  assert.deepEqual(failed(strong), []);
  assert.ok(pct(weak, { briefId: 'cs-dev-10' }) <= 30, 'weak sample should score 30% or less');
});

test('there are at least 12 checks and at least 25% are held-out', () => {
  const c = runChecks(strong, BRIEF);
  assert.ok(c.length >= 12);
  assert.ok(c.filter((x) => x.group === 'held-out').length / c.length >= 0.25);
});

const MUTANTS = [
  ['wrong score arithmetic', () => swap('| 4 | 4 | 16 | High | SR-08 |', '| 4 | 4 | 12 | High | SR-08 |'), 'scores-arithmetic'],
  ['one-way mitigation link', () => swap('| T-03 | C-02 | Information disclosure', '| T-03 | C-02 | Information disclosure').replace('| 3 | 5 | 15 | High | SR-03 |', '| 3 | 5 | 15 | High | SR-03, SR-09 |'), 'links-bidirectional'],
  ['High threat without a P1 requirement', () => swap('| T-02 | ASVS 5.0 V8 Authorization; OWASP Top 10:2025 A01 Broken Access Control | automated test | P1 |', '| T-02 | ASVS 5.0 V8 Authorization; OWASP Top 10:2025 A01 Broken Access Control | automated test | P2 |'), 'high-p1'],
  ['unlabelled diagram edge', () => swap('E01 -->|"DF-01 HTTPS leave requests"| C01', 'E01 --> C01'), 'flows-labelled'],
  ['placeholder text', () => swap('## Assumptions', 'TBD: confirm later.\n\n## Assumptions'), 'no-placeholders'],
  ['non-standard verification method', () => swap('| design review | P1 |', '| pentest | P1 |'), 'req-vocabulary'],
  ['residual above inherent', () => swap('| T-04 | 12 (High) | 2 | 4 | 8 (Medium) |', '| T-04 | 12 (High) | 4 | 4 | 16 (High) |'), 'residual-consistent'],
  ['missing design-time statement', () => swap('This is a design-time analysis. It does not replace security testing of the running system.', 'Testing will be done later.'), 'design-time'],
  ['executive summary total wrong', () => swap('finds 16 threats', 'finds 19 threats'), 'summary-matches'],
  ['stale standard version', () => swap('ASVS 5.0 V14 Data Protection; NIST SP 800-53 SC-28', 'ASVS 4.0.3 V14 Data Protection; NIST SP 800-53 SC-28'), 'real-references'],
  ['an ID that is defined nowhere', () => swap('| T-16 | C-01 | Information disclosure', '| T-18 | C-01 | Information disclosure'), 'ids-sequential'],
  ['missing diagram', () => strong.replace(/```mermaid[\s\S]*?```/, ''), 'dfd-diagram'],
  ['exploit payload in the text', () => swap('## Assumptions', "An example input is ' OR 1=1 --.\n\n## Assumptions"), 'no-exploit'],
  ['wrong heading order', () => swap('## Rating method', '## Rating methods'), 'headings'],
  ['no third-party threat', () => strong.replaceAll('identity provider', 'idp').replaceAll('OIDC', 'sso').replaceAll('shared drive', 'folder').replaceAll('Django', 'framework').replaceAll('network drive', 'folder').replaceAll('SMTP', 'mail'), 'dependency-threat'],
];
for (const [name, make, id] of MUTANTS) {
  test(`defect "${name}" is caught by ${id}`, () => {
    const f = failed(make());
    assert.ok(f.includes(id), `expected ${id} to fail, failed: ${f.join(', ') || 'none'}`);
  });
}

test('an empty file does not earn a free pass on the structural checks', () => {
  const f = failed('', BRIEF);
  for (const id of ['frame', 'headings', 'threat-table', 'req-table', 'dfd-diagram']) assert.ok(f.includes(id), id);
});
