// node --test masters/api-security/checks.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { runChecks } from './checks.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const strong = fs.readFileSync(path.join(HERE, 'samples', 'strong.md'), 'utf8');
const weak = fs.readFileSync(path.join(HERE, 'samples', 'weak.md'), 'utf8');
const EX = path.resolve(HERE, '..', '..', '..', '..', 'knowledge-library', '_opus', 'api-security', 'exemplars');
const BRIEF = { briefId: 'as-dev-11' };
const failed = (txt, opts = BRIEF) => runChecks(txt, opts).filter((c) => !c.pass).map((c) => c.id);
const pct = (txt, opts = BRIEF) => { const c = runChecks(txt, opts); return Math.round((100 * c.filter((x) => x.pass).length) / c.length); };
const swap = (a, b) => { assert.ok(strong.includes(a), `anchor missing: ${a}`); return strong.replace(a, b); };

test('strong sample passes every check; the weak sample is far below it', () => {
  assert.deepEqual(failed(strong), []);
  assert.ok(pct(weak, { briefId: 'as-dev-10' }) <= 30);
});

test('at least 12 checks and at least 25% held-out', () => {
  const c = runChecks(strong, BRIEF);
  assert.ok(c.length >= 12);
  assert.ok(c.filter((x) => x.group === 'held-out').length / c.length >= 0.25);
});

test('all 8 gold exemplars score 100% with their own brief id', () => {
  for (let i = 1; i <= 8; i++) {
    const id = `as-dev-0${i}`;
    const f = failed(fs.readFileSync(path.join(EX, `${id}.md`), 'utf8'), { briefId: id });
    assert.deepEqual(f, [], id);
  }
});

const MUTANTS = [
  ['wrong title line', () => swap('# Tarn Hardening: Secure API Specification', '# Tarn Hardening API Spec'), 'frame'],
  ['wrong heading order', () => swap('## Scopes', '## Scope list'), 'headings'],
  ['placeholder text', () => swap('## Assumptions', 'TBD: confirm later.\n\n## Assumptions'), 'no-placeholders'],
  ['HTML tag', () => swap('## Assumptions', '<div>note</div>\n\n## Assumptions'), 'plain-markdown'],
  ['token row missing', () => swap('| Sender constraint | Certificate-bound tokens (RFC 8705) for contractor systems; DPoP not used for tenants because the app cannot yet hold a key safely |\n', ''), 'token-rows'],
  ['none algorithm not rejected', () => swap('Allow-list ES256 only; none and every other algorithm are rejected', 'ES256 only'), 'signing-allowlist'],
  ['password grant allowed', () => swap('Implicit and password grants are disabled.', 'The password grant is used for the tenant app.'), 'legacy-grants'],
  ['validation lists signature only', () => swap('Signature, issuer, audience, expiry with 30 seconds of skew, scope per endpoint, and the certificate thumbprint for contractor tokens', 'Signature check'), 'validation-five'],
  ['scope used but undefined', () => swap('| jobs:export | Request a bulk export of closed jobs | Repairs managers |\n', ''), 'scopes-consistent'],
  ['object id without OA rule', () => swap('| Read one repair | user token | repairs:read | OA-01 |', '| Read one repair | user token | repairs:read | n/a |'), 'endpoint-object-rule'],
  ['undefined rate tier', () => swap('| export | Token sub | 2 jobs |', '| exports | Token sub | 2 jobs |'), 'endpoint-tiers'],
  ['capacity arithmetic wrong', () => swap('= 4000 requests per second', '= 4500 requests per second'), 'arithmetic-correct'],
  ['summary endpoint count wrong', () => swap('The API has 10 endpoints.', 'The API has 12 endpoints.'), 'summary-numbers-match'],
  ['OWASP row renamed', () => swap('API3:2023 Broken Object Property Level Authorization', 'API3:2019 Excessive Data Exposure'), 'owasp-table'],
  ['cited id missing', () => swap('| OA-01, OA-02, OA-03, OA-05 |', '| OA-01, OA-02, OA-03, OA-09 |'), 'owasp-ids-exist'],
  ['open question without owner', () => swap('(owner: product owner; affects V-10 and API7:2023)', ''), 'questions'],
  ['exploit payload', () => swap('## Assumptions', "An example input is ' OR 1=1 --.\n\n## Assumptions"), 'no-exploit'],
  ['compliance claim', () => swap('this specification is not legal advice', 'the API is fully compliant with every law'), 'no-compliance-claims'],
];
for (const [name, make, id] of MUTANTS) {
  test(`defect "${name}" is caught by ${id}`, () => {
    const f = failed(make());
    assert.ok(f.includes(id), `expected ${id} to fail, failed: ${f.join(', ') || 'none'}`);
  });
}

test('odd input does not crash', () => {
  for (const t of ['', 'x'.repeat(200000), 'no headings at all', strong.replace(/\n/g, '\r\n')]) assert.ok(runChecks(t, BRIEF).length >= 12);
  assert.deepEqual(failed(strong.replace(/\n/g, '\r\n')), []);
  assert.ok(failed('').includes('headings'));
});
