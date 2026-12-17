// node --test masters/database-design/checks.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { runChecks } from './checks.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const LIB = path.resolve(HERE, '..', '..', '..', '..', 'knowledge-library', '_opus', 'database-design');
const strong = fs.readFileSync(path.join(HERE, 'samples', 'strong.md'), 'utf8');
const weak = fs.readFileSync(path.join(HERE, 'samples', 'weak.md'), 'utf8');
const BRIEF = { briefId: 'db-dev-06' };
const failed = (txt, opts = BRIEF) => runChecks(txt, opts).filter((c) => !c.pass).map((c) => c.id);
const pct = (txt, opts = BRIEF) => { const c = runChecks(txt, opts); return Math.round((100 * c.filter((x) => x.pass).length) / c.length); };
const swap = (a, b) => { assert.ok(strong.includes(a), `anchor missing: ${a}`); return strong.replace(a, b); };

test('strong sample passes every check; the weak sample is far below it', () => {
  assert.deepEqual(failed(strong), []);
  assert.ok(pct(weak, { briefId: 'db-dev-10' }) <= 30, 'weak sample should score 30% or less');
});

test('there are at least 12 checks and at least 25% are held-out', () => {
  const c = runChecks(strong, BRIEF);
  assert.ok(c.length >= 12);
  assert.ok(c.filter((x) => x.group === 'held-out').length / c.length >= 0.25);
});

test('all 8 gold exemplars score 100% with their own brief id', () => {
  const ex = fs.readdirSync(path.join(LIB, 'exemplars')).filter((f) => f.endsWith('.md'));
  assert.equal(ex.length, 8);
  for (const f of ex) assert.deepEqual(failed(fs.readFileSync(path.join(LIB, 'exemplars', f), 'utf8'), { briefId: f.replace(/\.md$/, '') }), [], f);
});

const MUTANTS = [
  ['wrong size arithmetic', () => swap('| 3,000,000 | 600 | 1.8 GB |', '| 3,000,000 | 600 | 4.8 GB |'), 'size-arithmetic'],
  ['float money column', () => swap('rating_sum         integer NOT NULL DEFAULT 0', 'rating_sum         integer NOT NULL DEFAULT 0,\n  price_amount       double precision'), 'money-types'],
  ['timestamp without time zone', () => swap('score       smallint NOT NULL CHECK (score BETWEEN 1 AND 5),\n  created_at  timestamptz', 'score       smallint NOT NULL CHECK (score BETWEEN 1 AND 5),\n  created_at  timestamp'), 'time-types'],
  ['varchar limit', () => swap('slug   text NOT NULL', 'slug   varchar(255) NOT NULL'), 'text-types'],
  ['ER entity not in the DDL', () => swap('  recipes ||--o{ recipe_photos : "shows"', '  recipes ||--o{ recipe_photos : "shows"\n  recipes ||--o{ comments : "has"'), 'er-matches-ddl'],
  ['index named but never created', () => swap('`ratings_user_idx` | 20 |', '`ratings_by_user_idx` | 20 |'), 'ap-index-exists'],
  ['unexplained index', () => swap('CREATE INDEX recipe_tags_tag_idx ON recipe_tags (tag_id, recipe_id);', 'CREATE INDEX recipe_tags_tag_idx ON recipe_tags (tag_id, recipe_id);\nCREATE INDEX recipe_tags_spare_idx ON recipe_tags (recipe_id, tag_id DESC);'), 'ap-index-used'],
  ['role statement in the DDL', () => swap('CREATE EXTENSION IF NOT EXISTS pg_trgm;', 'CREATE EXTENSION IF NOT EXISTS pg_trgm;\nCREATE ROLE app_rw LOGIN;'), 'ddl-no-roles'],
  ['extension that does not ship', () => swap('CREATE EXTENSION IF NOT EXISTS pg_trgm;', 'CREATE EXTENSION IF NOT EXISTS pg_trgm;\nCREATE EXTENSION IF NOT EXISTS pg_partman;'), 'ddl-extensions'],
  ['ID gap', () => swap('| AP-12 | Nightly erasure', '| AP-13 | Nightly erasure'), 'ids-sequential'],
  ['undefined ID mentioned', () => swap('(Open question 1).\n\n## Entity', '(Open question 1, DD-09).\n\n## Entity'), 'refs-resolve'],
  ['placeholder text', () => swap('## Assumptions', 'TBD: confirm later.\n\n## Assumptions'), 'no-placeholders'],
  ['wrong heading order', () => swap('## Migrations', '## Migration plan'), 'headings'],
  ['summary names the wrong table count', () => swap('with 10 tables', 'with 14 tables'), 'summary-table-count'],
  ['design decision loses its Rejected bullet', () => swap(/- Rejected: Photo bytes[^\n]*\n/.exec(strong)[0], ''), 'decisions'],
  ['Read committed claimed to prevent overselling', () => swap('## Migrations', 'Read committed ensures stock is never oversold.\n\n## Migrations'), 'isolation-claims'],
  ['law without disclaimer', () => strong.replaceAll('not legal advice', 'a design note').replaceAll('Not legal advice', 'a design note'), 'law-caveat'],
  ['feature newer than the engine', () => swap('CREATE EXTENSION IF NOT EXISTS pg_trgm;', 'CREATE EXTENSION IF NOT EXISTS pg_trgm;').replace(/PostgreSQL 18/g, 'PostgreSQL 15'), 'version-features'],
];
for (const [name, make, id] of MUTANTS) {
  test(`defect "${name}" is caught by ${id}`, () => {
    const f = failed(make());
    assert.ok(f.includes(id), `expected ${id} to fail, failed: ${f.join(', ') || 'none'}`);
  });
}

test('odd input does not crash and empty input earns no structural pass', () => {
  for (const t of ['', '\n\n', 'x'.repeat(300000), strong.replace(/\n/g, '\r\n'), '## Tables\n| a |\n|---|\n']) assert.doesNotThrow(() => runChecks(t, BRIEF));
  const f = failed('', BRIEF);
  for (const id of ['frame', 'headings', 'reqs', 'ap-table', 'decisions']) assert.ok(f.includes(id), id);
  assert.deepEqual(failed(strong.replace(/\n/g, '\r\n')), []);
});
