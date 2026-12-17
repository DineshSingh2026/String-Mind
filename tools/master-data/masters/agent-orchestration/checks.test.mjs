// node --test masters/agent-orchestration/checks.test.mjs
// Calibration: the strong sample passes everything, the weak sample scores low, all gold exemplars score 100% with their own
// brief id, and each deliberate defect injected into the strong sample is caught by the check meant to catch it.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { runChecks } from './checks.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const EX = path.resolve(HERE, '..', '..', '..', '..', 'knowledge-library', '_opus', 'agent-orchestration', 'exemplars');
const strong = fs.readFileSync(path.join(HERE, 'samples', 'strong.md'), 'utf8');
const weak = fs.readFileSync(path.join(HERE, 'samples', 'weak.md'), 'utf8');
const BRIEF = { briefId: 'ao-dev-11' };
const failed = (txt, opts = BRIEF) => runChecks(txt, opts).filter((c) => !c.pass).map((c) => c.id);
const pct = (txt, opts = BRIEF) => { const c = runChecks(txt, opts); return Math.round((100 * c.filter((x) => x.pass).length) / c.length); };
const swap = (a, b) => { assert.ok(strong.includes(a), `anchor missing: ${a}`); return strong.replace(a, b); };

test('strong sample passes every check; the weak sample is far below it', () => {
  assert.deepEqual(failed(strong), []);
  assert.ok(pct(weak, { briefId: 'ao-dev-09' }) <= 30, 'weak sample should score 30% or less');
});

test('there are at least 12 checks and at least 25% are held-out', () => {
  const c = runChecks(strong, BRIEF);
  assert.ok(c.length >= 12);
  assert.ok(c.filter((x) => x.group === 'held-out').length / c.length >= 0.25);
});

test('all 8 gold exemplars score 100% with their own brief id', () => {
  const files = fs.readdirSync(EX).filter((f) => f.endsWith('.md'));
  assert.equal(files.length, 8);
  for (const f of files) {
    const id = f.replace(/\.md$/, '');
    assert.deepEqual(failed(fs.readFileSync(path.join(EX, f), 'utf8'), { briefId: id }), [], id);
  }
});

const MUTANTS = [
  ['wrong heading order', () => swap('## Handoff rules', '## Handoff rule'), 'headings'],
  ['placeholder text', () => swap('## Assumptions', 'TBD: confirm later.\n\n## Assumptions'), 'no-placeholders'],
  ['executive summary role count wrong', () => swap('a sequential pipeline of 3 agent roles', 'a sequential pipeline of 5 agent roles'), 'exec-numbers'],
  ['unlabelled success target', () => swap('at most CAD 40 (brief)', 'at most CAD 40'), 'target-labels'],
  ['role card row missing', () => swap('| Must not | Invent attendees, motions or votes; include remarks the chair marked off the record; add a decision that is not in the transcript |\n', ''), 'role-rows'],
  ['vague limits', () => swap('max 2 turns per run; max 50,000 input and 1,500 output tokens per turn; timeout 90 s per turn', 'a reasonable number of turns'), 'role-limits'],
  ['tool without read or write', () => swap('| Tools | none |\n| Permissions | none |\n| Model tier | Small |\n| Limits | max 3 turns per run; max 45,000 input and 2,000', '| Tools | drive_files |\n| Permissions | none |\n| Model tier | Small |\n| Limits | max 3 turns per run; max 45,000 input and 2,000'), 'role-permissions'],
  ['role missing from the sender enum', () => swap('"sender": {"enum": ["AutomationTool", "MinutesAgent", "ActionAgent", "CheckAgent", "Secretary"]}', '"sender": {"enum": ["AutomationTool", "MinutesAgent", "ActionAgent", "Secretary"]}'), 'schema-enums'],
  ['type enum differs from the table', () => swap('"approval_decision", "stop"]', '"approval_decision", "stop", "ping"]'), 'type-enum-table'],
  ['example message invalid', () => swap('"sender": "CheckAgent",', '"sender": "QualityBot",'), 'example-valid'],
  ['required envelope field dropped', () => swap('"created_at", "attempt", "payload"],\n  "additionalProperties"', '"created_at", "payload"],\n  "additionalProperties"'), 'schema-required'],
  ['no delivery guarantee', () => swap('Delivery is at-least-once: the free automation tool can repeat a step after a connection error.', 'Messages are passed along.'), 'delivery-guarantee'],
  ['approval point missing from the sequence diagram', () => swap('approval_request HAP-1', 'approval_request'), 'sequence-alt-haps'],
  ['default approves on timeout', () => swap('Nothing is emailed; the minutes stay in draft and the Chair is asked to name a deputy (F-6)', 'Approve automatically and email residents'), 'no-default-approve'],
  ['judgement word as acceptance check', () => swap('file is plain text; at most 40,000 tokens; meeting date matches the file name; attendee list is not empty', 'the transcript looks good and is appropriate'), 'handoff-table'],
  ['failure timeout without a number', () => swap('| 30 s per call |', '| a short while |'), 'failure-numbers'],
  ['wrong cost arithmetic', () => swap('3 x 0.26 = CAD 0.78', '3 x 0.26 = CAD 0.87'), 'cost-arithmetic'],
  ['worst case above the ceiling', () => swap('below the run-level ceiling of CAD 1.10', 'below the run-level ceiling of CAD 1.00'), 'worst-within-ceiling'],
  ['price not labelled assumed', () => swap('Prices (assumed, 2026-12), in CAD', 'Prices, in CAD'), 'prices-labelled'],
  ['invented guardrail id', () => swap('| LLM10:2025 |', '| LLM11:2025 |'), 'guardrail-ids-real'],
  ['open question without owner', () => swap('Q1. (owner: Secretary) Who produces', 'Q1. Who produces'), 'open-questions'],
  ['id used but not defined', () => swap('(F-6)', '(F-9)'), 'xref-ids'],
  ['invented statistic', () => swap('## Assumptions', 'Studies show that agents reduce errors by 70%.\n\n## Assumptions'), 'no-invented-claims'],
  ['no rejected pattern', () => swap('Rejected pattern: **orchestrator-workers with a planning model**, because', 'Also considered: a planner, since'), 'pattern-named'],
  ['brief system dropped', () => strong.replaceAll('Google', 'Cloud').replaceAll('google', 'cloud').replaceAll('free automation tool', 'scheduler').replaceAll('automation tool', 'scheduler'), 'brief-systems'],
];
for (const [name, make, id] of MUTANTS) {
  test(`defect "${name}" is caught by ${id}`, () => {
    const f = failed(make());
    assert.ok(f.includes(id), `expected ${id} to fail, failed: ${f.join(', ') || 'none'}`);
  });
}

test('odd input does not crash the checker', () => {
  for (const txt of ['', 'x'.repeat(200000), '# Just a title', strong.replace(/\n/g, '\r\n'), strong.repeat(3), '```json\n{ broken', '|||\n|-|-|\n|a|b|']) {
    const r = runChecks(txt, BRIEF);
    assert.ok(r.length >= 12);
  }
  assert.deepEqual(failed(strong.replace(/\n/g, '\r\n')), []);
});

test('an empty file does not earn a free pass on the structural checks', () => {
  const f = failed('', BRIEF);
  for (const id of ['frame', 'headings', 'word-count', 'role-count', 'schema-json', 'failure-table', 'approval-table', 'cost-table']) assert.ok(f.includes(id), id);
});
