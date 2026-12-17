// node --test masters/cloud-architecture/checks.test.mjs
// Calibration: the strong sample and all 8 gold exemplars pass everything, the weak sample scores low, and each deliberate
// defect injected into the strong sample is caught by the check meant to catch it.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { runChecks } from './checks.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const EX = path.resolve(HERE, '..', '..', '..', '..', 'knowledge-library', '_opus', 'cloud-architecture', 'exemplars');
const strong = fs.readFileSync(path.join(HERE, 'samples', 'strong.md'), 'utf8');
const weak = fs.readFileSync(path.join(HERE, 'samples', 'weak.md'), 'utf8');
const BRIEF = { briefId: 'ca-dev-11' };
const failed = (txt, opts = BRIEF) => runChecks(txt, opts).filter((c) => !c.pass).map((c) => c.id);
const pct = (txt, opts = BRIEF) => { const c = runChecks(txt, opts); return Math.round((100 * c.filter((x) => x.pass).length) / c.length); };
const swap = (a, b) => { assert.ok(strong.includes(a), `anchor missing: ${a}`); return strong.replace(a, b); };

test('strong sample passes every check; the weak sample is far below it', () => {
  assert.deepEqual(failed(strong), []);
  assert.ok(pct(weak, { briefId: 'ca-dev-09' }) <= 30, 'weak sample should score 30% or less');
});

test('there are at least 12 checks and at least 25% are held-out', () => {
  const c = runChecks(strong, BRIEF);
  assert.ok(c.length >= 12);
  assert.ok(c.filter((x) => x.group === 'held-out').length / c.length >= 0.25);
});

for (let i = 1; i <= 8; i++) {
  const id = `ca-dev-0${i}`;
  test(`gold exemplar ${id} scores 100%`, () => {
    const t = fs.readFileSync(path.join(EX, `${id}.md`), 'utf8');
    assert.deepEqual(failed(t, { briefId: id }), []);
  });
}

const MUTANTS = [
  ['wrong line 1', () => swap('# Greenway Catalogue: Cloud Architecture Design', '# Greenway Catalogue: Architecture'), 'frame'],
  ['wrong heading order', () => swap('## Cost estimate', '## Cost estimates'), 'headings'],
  ['placeholder text', () => swap('## Assumptions', 'TBD: confirm later.\n\n## Assumptions'), 'no-placeholders'],
  ['HTML tag', () => swap('## Assumptions', '<br>\n\n## Assumptions'), 'plain-markdown'],
  ['executive summary total drifts', () => swap('CAD 908.51 a month', 'CAD 808.51 a month'), 'exec-matches-body'],
  ['requirement id gap', () => swap('| REQ-05 |', '| REQ-06 |'), 'req-ids'],
  ['invalid requirement source', () => swap('| 8 hours | assumed |', '| 8 hours | guessed |'), 'req-values'],
  ['assumed value missing from Assumptions', () => swap('A3. Patrons and staff generate about 20,000 hold and renewal requests a month (REQ-12), which are forwarded to the library management system.', 'A3. Traffic is modest.'), 'assumed-in-assumptions'],
  ['subgraph without end', () => swap('  end\n  FD -->|"pages', '  FD -->|"pages'), 'diagram-subgraphs'],
  ['service missing from diagram', () => strong.replace(/Azure Key Vault/, 'Azure Key Store').replace(/Azure Key Store(?=[\s\S]*Azure Key Vault)/, 'Azure Key Store'), 'diagram-services'],
  ['blank rejected option', () => swap('| Azure Kubernetes Service; virtual machines | A cluster or patched servers need operations skills the 2-person team does not have |', '| | |'), 'services-rejected'],
  ['other provider service chosen', () => swap('| Azure Blob Storage | Cheap object storage', '| Amazon S3 | Cheap object storage'), 'services-provider'],
  ['trade-off label out of order', () => swap('**Cost impact:** Option (a) costs CAD 102.20', '**Reliability impact:** x\n**Cost impact:** Option (a) costs CAD 102.20'), 'td-labels'],
  ['non-measurable revisit trigger', () => swap('titles pass 1,000,000, or p95 search latency exceeds 800 ms on 5 days in a month.', 'later.'), 'td-revisit'],
  ['vague RTO', () => swap('| 10 minutes | 0 minutes | Zone-redundant App Service plan', '| near zero | 0 minutes | Zone-redundant App Service plan'), 'dr-numbers'],
  ['no drill frequency', () => swap('Quarterly drill that stops one instance and reviews the alerts', 'Automatic'), 'dr-tested'],
  ['daily backup claimed to give a short RPO', () => swap('Point-in-time restore to a new database, then re-run the sync for affected records', 'Nightly backup restore'), 'dr-mechanism-rpo'],
  ['cost row arithmetic wrong', () => swap('CAD 277.40 |', 'CAD 207.40 |'), 'cost-arithmetic'],
  ['total does not add up', () => swap('| Total | | | | CAD 908.51 |', '| Total | | | | CAD 918.51 |'), 'cost-total'],
  ['unlabelled price', () => swap('CAD 0.14 per hour (unverified)', 'CAD 0.14 per hour'), 'cost-labels'],
  ['wrong budget percentage', () => strong.replaceAll('82.6% of the CAD 1,100 budget', '62.6% of the CAD 1,100 budget'), 'cost-budget-correct'],
  ['no sensitivity line', () => swap('Sensitivity: if searches double', 'Note: if searches double').replace('If a second search unit', 'A second search unit'), 'cost-sensitivity'],
  ['open question without owner', () => swap('(owner: council privacy officer;', '(by the privacy officer;'), 'questions'],
  ['invented statistic', () => swap('## Assumptions', 'Studies show that 80% of outages come from deployments.\n\n## Assumptions'), 'no-invented-claims'],
  ['backup protection missing', () => strong.replaceAll('immutable', 'extra').replaceAll('separate subscription', 'other place').replaceAll('Resource locks', 'Rules').replaceAll('Blob Storage immutability', 'Blob Storage'), 'sec-backup-isolated'],
];
for (const [name, make, id] of MUTANTS) {
  test(`defect "${name}" is caught by ${id}`, () => {
    const f = failed(make());
    assert.ok(f.includes(id), `expected ${id} to fail, failed: ${f.join(', ') || 'none'}`);
  });
}

test('odd input never crashes and earns no free pass', () => {
  for (const t of ['', 'x'.repeat(200000), 'no headings at all\n\njust text', strong.replace(/\n/g, '\r\n')]) runChecks(t, BRIEF);
  assert.deepEqual(failed(strong.replace(/\n/g, '\r\n')), []);
  const f = failed('', BRIEF);
  for (const id of ['frame', 'headings', 'req-table', 'diagram-mermaid', 'cost-table']) assert.ok(f.includes(id), id);
});

test('with no brief id the brief-specific checks report not measured and pass', () => {
  const f = failed(strong.replace('Brief: ca-dev-11', 'Brief: ca-dev-11'), {});
  assert.deepEqual(f, []);
});
