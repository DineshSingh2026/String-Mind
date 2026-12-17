# database-design: Authoring pitfalls and pre-submit checklist

Source: hue-mind-synthetic (original text synthesised from public documentation)
Licence: CC0-1.0 (synthetic-original)

# Pitfalls: how AI-written database designs fail

Each item names a symptom you can see in the design, why AI-written work tends to produce it, the fix, and the rubric criteria it breaks.

### P01 Schema before requirements
- Symptom: the document opens with CREATE TABLE statements and no volumes, rates or retention.
- Cause: a familiar schema is recalled before the brief is read.
- Fix: list entities, numbers and business rules from the brief first, then write requirements with sources.

### P02 Invented numbers presented as facts
- Symptom: "The system stores 40 million orders per year" when the brief gives no such figure.
- Cause: plausible numbers fill gaps.
- Fix: copy brief numbers unchanged; label every other number an estimate or a numbered assumption.

### P03 Floating point for money
- Symptom: `price double precision` or `amount real`.
- Cause: generic numeric habits from application code.
- Fix: `numeric(p,s)` or `bigint` minor units with a currency column; never the `money` type.

### P04 Timestamps without time zone
- Symptom: `created_at timestamp` for events that happen at an instant.
- Cause: `timestamp` looks like the obvious name.
- Fix: `timestamptz` for instants, `date` for calendar dates, and a stored IANA zone name where local wall time matters.

### P05 Changeable natural keys as primary keys
- Symptom: `email text PRIMARY KEY` or a product SKU as the key referenced by orders.
- Cause: the natural key looks unique today.
- Fix: a surrogate identity or UUID key, with the natural key under a UNIQUE constraint.

### P06 Arbitrary varchar limits
- Symptom: `varchar(255)` on every string column.
- Cause: habits from other engines.
- Fix: `text` with CHECK constraints that state the real rule.

### P07 Business rules left to the application
- Symptom: "The service checks that bookings do not overlap" with no constraint.
- Cause: rules are described in prose instead of DDL.
- Fix: enforce with UNIQUE, CHECK, foreign keys or an exclusion constraint, and name the constraint in Transactions.

### P08 Partial UNIQUE constraint
- Symptom: `CONSTRAINT x UNIQUE (room_id, slot) WHERE status <> 'cancelled'`, which fails to run.
- Cause: confusing unique constraints with partial unique indexes.
- Fix: use a partial unique index or a partial EXCLUDE constraint, and reference it by its real name.

### P09 Overlap checks without btree_gist
- Symptom: `EXCLUDE USING gist (room_id WITH =, during WITH &&)` with no extension created.
- Cause: the extension line is forgotten.
- Fix: `CREATE EXTENSION IF NOT EXISTS btree_gist;` before the table.

### P10 Version features beyond the brief
- Symptom: `uuidv7()` or `WITHOUT OVERLAPS` when the brief says PostgreSQL 16.
- Cause: the newest features are preferred.
- Fix: check the brief's version; use `gen_random_uuid()` and an EXCLUDE constraint instead, and write `STORED` on generated columns.

### P11 Non-shipped extensions in DDL
- Symptom: `CREATE EXTENSION pg_partman` or `timescaledb` in the schema.
- Cause: popular extensions are assumed to be present.
- Fix: use only extensions that ship with PostgreSQL; describe others in prose as options.

### P12 Roles and grants in DDL
- Symptom: `CREATE ROLE app_rw` and `GRANT` statements in the Schema DDL.
- Cause: complete setup scripts are copied.
- Fix: describe roles and privileges in the Security and access table.

### P13 Unindexed cascading foreign keys
- Symptom: `ON DELETE CASCADE` on `order_items.order_id` with no index on it.
- Cause: the belief that PostgreSQL indexes foreign keys automatically.
- Fix: create an index whose leading column is the foreign key.

### P14 Composite index in the wrong order
- Symptom: `(created_at, customer_id)` for "orders of a customer, newest first".
- Cause: columns listed in table order.
- Fix: equality columns first, then range or sort: `(customer_id, created_at DESC)`.

### P15 Unexplained indexes
- Symptom: indexes in the DDL that no access pattern uses.
- Cause: indexes added "for performance" by reflex.
- Fix: map every index to an access pattern, or remove it.

### P16 Phantom index names
- Symptom: the access-pattern table names `idx_orders_status`, which the DDL never creates.
- Cause: the table and the DDL are written separately.
- Fix: name every index explicitly and cross-check both lists.

### P17 Wrong index type claims
- Symptom: "a B-tree on (tenant_id, name) serves search by name" or "BRIN for random UUID lookups".
- Cause: index behaviour is half-remembered.
- Fix: B-tree leading-column rule; GIN for jsonb, full text and trigram; BRIN only for naturally ordered append-only data.

### P18 Rows touched inconsistent with the index
- Symptom: a primary-key lookup "touches 50,000 rows", or a monthly report "touches 1 row".
- Cause: the column is filled with round numbers.
- Fix: derive rows touched from the query shape and the brief's volumes.

### P19 Size arithmetic that does not multiply
- Symptom: 30,000,000 rows at 200 bytes listed as 600 MB.
- Cause: units mixed or numbers guessed.
- Fix: compute rows times bytes in decimal units and keep within 15%.

### P20 ER diagram drifts from the DDL
- Symptom: an entity `user` in the diagram while the DDL creates `users`, or partitions drawn as entities.
- Cause: the diagram is drawn from memory.
- Fix: generate the entity list from the DDL table names, excluding partitions.

### P21 Denormalisation without a mechanism
- Symptom: `orders.item_count` with "kept in sync" and nothing else.
- Cause: denormalisation is named but its upkeep is not.
- Fix: name a trigger, generated column, single write path or refresh schedule.

### P22 Snapshots treated as errors
- Symptom: order lines join to the current product price.
- Cause: over-normalising history.
- Fix: store the price paid as a snapshot on the order line and say why.

### P23 Read committed claimed to prevent lost updates
- Symptom: "Read committed ensures stock is never oversold."
- Cause: isolation levels are misremembered.
- Fix: use a conditional atomic UPDATE, `SELECT ... FOR UPDATE`, a version column or a CHECK constraint.

### P24 Serializable without retries
- Symptom: Serializable isolation with no mention of serialization failures.
- Cause: Serializable is treated as a lock that always succeeds.
- Fix: retry on SQLSTATE 40001 a stated number of times with backoff.

### P25 No idempotency for client retries
- Symptom: payment or order creation with no protection against double submission.
- Cause: the network is assumed to be reliable.
- Fix: an idempotency key column with a unique constraint and `ON CONFLICT` handling.

### P26 Blocking index builds
- Symptom: a migration runs `CREATE INDEX` on a large live table.
- Cause: the development database is small.
- Fix: `CREATE INDEX CONCURRENTLY` outside a transaction, with `lock_timeout` and a check for INVALID indexes.

### P27 CONCURRENTLY in the schema DDL
- Symptom: the DDL block uses `CREATE INDEX CONCURRENTLY` and fails as one transaction.
- Cause: migration advice copied into the base schema.
- Fix: plain `CREATE INDEX` in the base DDL; CONCURRENTLY only in migration steps.

### P28 Wrong locking claims
- Symptom: "adding a NOT NULL column with a default rewrites the table" or "NOT VALID still scans rows".
- Cause: rules from older versions are mixed up.
- Fix: non-volatile defaults are catalog-only; volatile defaults rewrite; NOT VALID skips existing rows until VALIDATE.

### P29 Wrong tool licences
- Symptom: "Liquibase Community, Apache-2.0" or invented tool versions.
- Cause: licence facts from before a change.
- Fix: cite only checked licences, such as Flyway community Apache-2.0, Liquibase Community FSL and Sqitch MIT.

### P30 Retention by big DELETE
- Symptom: "a nightly job deletes events older than 90 days" on a billion-row table.
- Cause: the simplest SQL is chosen.
- Fix: range-partition by time and drop partitions; batch deletes for small tables.

### P31 Retention that the schema cannot do
- Symptom: "personal data is anonymised after 2 years" but there is no column or table for it, or the dropped table is not partitioned.
- Cause: retention is written apart from the DDL.
- Fix: check that every retention mechanism matches a real table, partition or column.

### P32 Laws without jurisdiction or caveat
- Symptom: "to comply with GDPR Article 17" with no jurisdiction and no caveat.
- Cause: legal citations are recalled as shorthand.
- Fix: name the law with its jurisdiction, describe the right in words, and say the document is not legal advice.

### P33 Application connects as owner or superuser
- Symptom: "the app uses the postgres user", or the app role owns the tables and so bypasses RLS.
- Cause: development defaults reach production.
- Fix: separate migrator, application and read-only roles; FORCE ROW LEVEL SECURITY where tenants share tables.

### P34 Backups without point-in-time recovery
- Symptom: "nightly pg_dump" as the only recovery plan.
- Cause: backup is treated as a copy.
- Fix: base backups plus WAL archiving or managed PITR, with RPO and RTO stated.

### P35 Conflicts silently resolved
- Symptom: the brief asks to keep data forever and to delete on request, and the design picks one without saying so.
- Cause: tidy documents hide tension.
- Fix: state the conflict as a numbered assumption with the chosen reading, and ask the decision owner in Open questions.
