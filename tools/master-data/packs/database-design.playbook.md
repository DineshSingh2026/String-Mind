# Playbook: writing a database design

Follow these stages in order. Each stage produces part of the document and a check you run before moving on.

## 1. Read the brief for entities, volumes and rules

List:
- the nouns (candidate entities);
- the verbs (relationships and operations);
- every number (users, rows per day, peak requests, retention periods, latency targets).

List the business rules that must never break: no double booking, stock never negative, one active subscription per account. Note the engine, version, hosting, compliance needs and team skills. Mark conflicts, such as "keep everything forever" next to "delete personal data on request".

Check: every rule has a sentence in the brief behind it, or a numbered assumption.

## 2. Write the requirements

Write 5 to 10 requirements: volumes, peak rates, latency of hot queries, retention, compliance, and recovery (RPO and RTO). Source each to the brief or to an assumption.

Check: every value is a number with a unit or a checkable statement.

## 3. Model entities and relationships

Draw the ER diagram:
- Normalise to third normal form first. Each fact is stored once and depends on the key.
- Decide cardinalities and optionality.
- Choose key types:
  - identity columns (`bigint generated always as identity`) for internal keys;
  - UUIDs when IDs are created outside the database or must not be guessable. UUIDv7 via `uuidv7()` in PostgreSQL 18 gives time-ordered values.

  Avoid natural keys that can change.

Check: the diagram names exactly the tables you will create.

## 4. Write the DDL

For every column, choose the type carefully:
- `timestamptz` for instants;
- `date` for calendar dates;
- `numeric(p,s)` or integer minor units for money;
- `text` with CHECK constraints;
- enums or lookup tables for small fixed sets;
- `jsonb` only for genuinely variable attributes.

Enforce rules in the database with NOT NULL, CHECK, UNIQUE, foreign keys with a deliberate ON DELETE, and exclusion constraints or `WITHOUT OVERLAPS` for ranges that must not overlap.

Run the DDL in an empty database as one transaction.

Check: the DDL runs cleanly, and every business rule from stage 1 is either enforced by a constraint or listed in Transactions and concurrency.

## 5. Map access patterns to indexes

List the queries the product runs, with frequency, filter, sort and expected rows. For each, choose or create an index:
- equality columns first, then range or sort columns;
- partial indexes for hot subsets (for example `WHERE status = 'open'`);
- `INCLUDE` columns to avoid heap lookups where it helps;
- GIN for `jsonb` and full-text or trigram search;
- BRIN for large append-only time-ordered tables.

Index foreign keys used in joins and cascading deletes. Remove any index that serves no pattern.

Check: every index in the DDL appears in the pattern table, and every pattern names an index or explains a sequential scan.

## 6. Decide where to denormalise

Denormalise only for a measured or clearly predicted hot path: counters, snapshots of prices at order time, read models. Name how each copy stays correct: a trigger, a generated column, a single write path, or a refresh schedule. Snapshots (such as the price paid) are not denormalisation errors; they record history.

Check: every non-normalised choice has a consistency mechanism.

## 7. Concurrency and transactions

For each critical write, choose the isolation level and the mechanism:
- constraints that make conflicts impossible;
- `SELECT ... FOR UPDATE` on the contended row;
- optimistic version columns;
- Serializable with retries;
- idempotency keys for client retries.

Say what the application retries, and how many times.

Check: each hazard in stage 1 is covered.

## 8. Migrations, retention and security

**Migrations:** choose a tool. Write the lock-safe steps for the first risky changes (`lock_timeout`, `CREATE INDEX CONCURRENTLY`, `NOT VALID` then `VALIDATE`, batched backfills, expand and contract).

**Retention:** set a period, a mechanism and a basis for each class of data. Partition large time-series tables so expiry is a partition drop.

**Security:**
- Define roles: owner or migrator, application, read-only analytics.
- Mark personal data columns.
- Apply row-level security where tenants share tables.
- Describe encryption, backups and point-in-time recovery.

## 9. Sizes and decisions

Estimate rows in 3 years and the average row size. Multiply them, and write the size with a unit. Record 3 to 5 design decisions, each with a rejected alternative and a reason tied to a requirement.

Check: each size equals rows × bytes within 15%.

## 10. Self-review

Run through the rubric:
- the DDL runs;
- the diagram, Tables section and DDL name the same tables;
- every index is justified;
- IDs have no gaps;
- the summary matches the body and is at most 150 words.

Finish with assumptions and open questions, so they catch everything the earlier stages guessed.
