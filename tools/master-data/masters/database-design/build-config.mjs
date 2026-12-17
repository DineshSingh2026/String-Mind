#!/usr/bin/env node
/**
 * Builds masters/database-design/master.config.json from the ingested data pack (deterministic; no model).
 *   node tools/master-data/masters/database-design/build-config.mjs
 *
 * Briefs: the 4 dev briefs that have NO gold exemplar become the practice set; 6 of the 9 hidden holdout briefs become the
 * test (3) and test2 (3) sets. Holdout material is read from knowledge-library/_opus/_holdout (never part of any pack).
 * Brief inputs (an embedded spec or permission list) are appended to the brief text, as the master contract requires.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const LIB = path.resolve(HERE, '..', '..', '..', '..', 'knowledge-library', '_opus');
const jl = (f) => fs.readFileSync(f, 'utf8').trim().split('\n').map((l) => JSON.parse(l));
const dev = jl(path.join(LIB, 'database-design', 'briefs', 'dev.jsonl'));
const hold = jl(path.join(LIB, '_holdout', 'database-design', 'briefs', 'holdout.jsonl'));

const exemplarBriefs = new Set(fs.readdirSync(path.join(LIB, 'database-design', 'exemplars')).filter((f) => f.endsWith('.md')).map((f) => f.replace(/\.md$/, '')));
const practice = dev.filter((b) => !exemplarBriefs.has(b.id));
if (practice.length < 3) throw new Error('need at least 3 practice briefs without an exemplar');

const text = (b) => b.text.trim() + (b.inputs ? `\n\nInputs:\n${b.inputs.trim()}` : '');
const brief = (b, set) => ({ id: b.id, set, title: b.title, text: text(b), focus: b.focus });
const briefs = [
  ...hold.slice(0, 3).map((b) => brief(b, 'test')),
  ...hold.slice(3, 6).map((b) => brief(b, 'test2')),
  ...practice.map((b) => brief(b, 'practice')),
];

// Hidden, never copied into the bundle. name: the project name; terms: key topic groups (stem match); deps: third parties named in the brief.
const GATES = {
  'db-dev-06': { name: ['Recipebox'], terms: [['recipe'], ['ingredient'], ['tag'], ['typo', 'trigram', 'pg_trgm', 'similar'], ['cooking time', 'minutes', 'time'], ['follow'], ['rating', 'rate'], ['photo'], ['full-text', 'tsvector', 'search']], deps: ['go', 'search service', 'pg_trgm', 'object storage'] },
  'db-dev-08': { name: ['Parkwise'], terms: [['car park', 'carpark'], ['space'], ['booking'], ['payment'], ['mongodb', 'mongo'], ['dual write', 'dual-write'], ['double book', 'overlap', 'exclusion'], ['backfill', 'migrat'], ['document', 'nested', 'jsonb']], deps: ['mongodb', 'mongo'] },
  'db-dev-10': { name: ['Quizzly'], terms: [['quiz', 'show'], ['player'], ['leaderboard'], ['rank'], ['answer'], ['question'], ['season'], ['redis'], ['burst', 'peak', 'per second']], deps: ['redis'] },
  'db-dev-12': { name: ['Bookcase'], terms: [['librar'], ['book'], ['copy', 'copies'], ['member'], ['loan'], ['hold'], ['sqlite'], ['sync', 'offline'], ['conflict', 'tombstone', 'version']], deps: ['sqlite', 'tablet'] },
  'db-test-01': { name: ['Wavelength'], terms: [['playlist'], ['track'], ['user'], ['collaborat'], ['order', 'position', 'rank'], ['follow', 'like'], ['album', 'artist'], ['play', 'stream', 'listen'], ['partition', 'read']], deps: [] },
  'db-test-02': { name: ['Pinecrest'], terms: [['application', 'admission'], ['school'], ['preference', 'rank'], ['parent', 'guardian'], ['student', 'child'], ['district'], ['offer', 'place', 'seat'], ['deadline', 'round'], ['sibling', 'catchment', 'address']], deps: [] },
  'db-test-03': { name: ['Copperline'], terms: [['meter', 'reading'], ['half-hourly', 'half hourly', 'interval'], ['tariff'], ['household', 'customer'], ['bill', 'invoice'], ['partition'], ['period', 'valid', 'effective'], ['supplier', 'energy', 'kwh'], ['payment', 'account']], deps: [] },
  'db-test-04': { name: ['Sundial'], terms: [['timesheet', 'time entry'], ['project'], ['client'], ['invoice', 'invoicing'], ['month'], ['consultant', 'employee', 'person'], ['hour', 'minutes'], ['rate', 'billable'], ['approv', 'lock', 'submitted']], deps: [] },
  'db-test-05': { name: ['Harborview'], terms: [['marina'], ['berth'], ['boat', 'vessel'], ['night'], ['season'], ['length', 'beam', 'draught', 'fit', 'size'], ['overlap', 'exclusion', 'double book'], ['booking', 'reservation'], ['price', 'rate']], deps: [] },
  'db-test-06': { name: ['Kitebox'], terms: [['event'], ['website', 'customer', 'site'], ['funnel'], ['retention', 'cohort'], ['partition'], ['aggregate', 'rollup', 'summary'], ['billion', 'per month', 'per second'], ['brin', 'index'], ['session', 'visitor', 'user']], deps: [] },
};
for (const b of briefs) if (!GATES[b.id]) throw new Error(`no gate terms for ${b.id}`);

const INSTRUCTION = `Write ONE complete, self-contained database design document as a single Markdown file for the product described in the brief: schema, indexing strategy and data-access patterns. It is 1,500 to 5,000 words (every whitespace-separated token counts, tables and SQL included), with no HTML and no images. Use only facts from the brief; every other number or fact you rely on is an estimate or an Assumption. The default engine is PostgreSQL; if the brief names another engine or version, use it and say which.

Line 1 is "# <Product name>: Database Design". Line 2 is "Brief: <the brief id>". Then use exactly these "##" headings, in this order, and no other "##" headings: Executive summary; Context and requirements; Entity-relationship model; Tables; Schema DDL; Access patterns and indexes; Normalisation and denormalisation; Transactions and concurrency; Migrations; Retention and archiving; Security and access; Design decisions; Assumptions; Open questions; and, only if you cite real sources, References.

IDs have two digits, start at 01, have no gaps and every ID you mention must be defined: RQ-nn requirements, AP-nn access patterns, NM-nn normalisation choices, TX-nn transaction rules, MG-nn migration steps, DD-nn design decisions. Use Markdown tables with exactly these columns:
- Requirements: ID | Requirement | Value | Source (Value is a number with a unit or a checkable statement; Source is "Brief" or "Assumption N" where N exists).
- Tables: Table | Purpose | Primary key | Rows in 3 years | Avg row size (bytes) | Size in 3 years.
- Access patterns: ID | Access pattern | Frequency | Query shape | Index | Est. rows touched.
- Normalisation: ID | Choice | Kind | Reason | Kept consistent by.
- Transactions: ID | Operation | Isolation | Locking or constraint | Retry.
- Migrations: ID | Change | Steps | Lock risk | Rollback.
- Retention: Data | Retention | Mechanism | Basis.
- Roles: Role | Privileges | Used by.

Section content. Executive summary: at most 150 words; name the engine and its version, the number of tables (it must equal the DDL), the main access patterns, at least 3 DD IDs with their one-line choice, and the biggest risk or open question. Context and requirements: a short context copied from the brief, then at least 5 requirements covering volumes, throughput or latency, and retention; copy the brief's numbers unchanged. Entity-relationship model: one Mermaid erDiagram whose entities are exactly the table names in the DDL (lowercase snake_case, partitions are not entities), with crow's-foot relationships that each have a short label. Tables: one row per DDL table (partitions excluded); rows and average row size are whole numbers; size is written with a unit (KB, MB, GB or TB, decimal) and must be within 15% of rows x average row size; say these are estimates. Schema DDL: one or more sql code blocks with the complete DDL that runs without error in an empty database as one transaction (extensions, tables, constraints, indexes, triggers and functions; no CREATE ROLE, GRANT or ALTER ... OWNER; no CREATE INDEX CONCURRENTLY; only extensions that ship with PostgreSQL such as btree_gist, pg_trgm, citext or pgcrypto). Every table has a primary key; every column has a type and nullability; use timestamptz for instants, numeric or integer minor units for money (never float or the money type), text with CHECK constraints instead of varchar(n), no changeable natural key as a primary key, and give every foreign key a deliberate ON DELETE and an index on cascading keys. Enforce business rules in the database with CHECK, UNIQUE, foreign keys and exclusion constraints (a partial rule needs a partial unique index or a partial EXCLUDE, never UNIQUE ... WHERE; mixing a column and a range in an exclusion constraint needs btree_gist). Use only features the brief's PostgreSQL version has (uuidv7() and WITHOUT OVERLAPS are new in 18; write STORED on generated columns before 18). Access patterns: at least 8, each with a frequency (number and unit), a query shape, the index by its real name in the DDL (or "Sequential scan" with a reason) and a plausible number of rows touched; every non-unique index in the DDL must serve at least one pattern. Normalisation: at least 3 rows, Kind is Normalised, Denormalised, Snapshot or Derived, at least one is not Normalised and names its consistency mechanism; state the normal form (normally 3NF). Transactions: at least 3 rows, Isolation is Read committed, Repeatable read or Serializable, name the constraint, row lock, version column or idempotency key that prevents the brief's hazards, and the retry rule (Serializable needs retries on SQLSTATE 40001). Migrations: name the tool and process, show lock-safe techniques (lock_timeout, CREATE INDEX CONCURRENTLY outside the base DDL, NOT VALID then VALIDATE CONSTRAINT, expand and contract, batched backfills) and give at least 3 MG rows; any extra code block is at most 15 lines and at most 3 outside the DDL. Retention: at least 4 rows with a concrete mechanism (drop partitions, batched delete, anonymisation, archive); basis is Brief, Assumption N or a named law with its jurisdiction, and if a law is named say the document is not legal advice. Security and access: at least 3 roles; sensitive columns, encryption at rest and in transit, row-level security where tenants or users share tables, least-privilege application access (never a superuser or table owner) and backups with point-in-time recovery. Design decisions: at least 3, each a "### DD-nn Title" heading with bullets Context (naming an RQ ID), Decision, Rejected (an alternative and why) and Consequences, in that order. Assumptions: at least 3 numbered, naming any conflict in the brief and the reading you chose. Open questions: at least 3 numbered, each "N. Role: question ... This affects <IDs or table names>." Cite only real tools, licences and versions; never invent features. No TBD, TODO or placeholder text.`;

const config = {
  id: 'database-design',
  name: 'Database Design Master',
  platformDomain: 'database-design',
  packFolder: 'database-design',
  output: {
    ext: 'md',
    description: 'a database design document in Markdown (schema DDL, indexing strategy and data-access patterns) for the described product',
    instruction: INSTRUCTION,
  },
  checks: {
    module: './checks.mjs',
    taught: [], heldOut: [],
  },
  retrievalBaseQuery: 'database schema design PostgreSQL DDL indexes access patterns normalisation transactions isolation migrations retention row-level security',
  briefs,
  gates: {
    _doc: 'Fairness gates (apps/scorer/src/gates.mjs). Hidden: never copied into the bundle, a prompt or an API response. "deps" is read only by the checker.',
    nameRequired: true, spread: true, minFraction: 0.6,
    briefs: GATES,
  },
};

// taught / held-out ids come from the checker itself so the two can never drift apart
const { CHECK_IDS } = await import('./checks.mjs');
config.checks.taught = CHECK_IDS.filter((c) => c.group === 'taught').map((c) => c.id);
config.checks.heldOut = CHECK_IDS.filter((c) => c.group === 'held-out').map((c) => c.id);

fs.writeFileSync(path.join(HERE, 'master.config.json'), JSON.stringify(config, null, 2) + '\n');
console.log(`briefs: ${briefs.map((b) => `${b.id}:${b.set}`).join(' ')}`);
console.log(`checks: ${config.checks.taught.length} taught + ${config.checks.heldOut.length} held-out (${Math.round((100 * config.checks.heldOut.length) / (config.checks.taught.length + config.checks.heldOut.length))}% held-out)`);
console.log(`instruction: ${INSTRUCTION.split(/\s+/).length} words`);
