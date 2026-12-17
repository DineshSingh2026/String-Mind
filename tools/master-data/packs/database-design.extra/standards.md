# database-design: Standards and frameworks

Source: hue-mind-synthetic (original text synthesised from public documentation)
Licence: CC0-1.0 (synthetic-original)

# Standards, guidance and reference material for database design

Items marked "checked" were verified in this build session (see WRITER_NOTES.md). Items marked "unverified" were not confirmed against the publisher's page in this session. Well-known, long-standing PostgreSQL features are listed without a mark; their exact behaviour is in the PostgreSQL documentation for the version in use.

## PostgreSQL versions and support

- **PostgreSQL 18.0** was released on 25 September 2025 (checked). New in 18 (checked):
  - `uuidv7()`, which generates time-ordered UUIDs;
  - virtual generated columns, now the default kind of generated column; write `STORED` to store the value;
  - temporal constraints: `WITHOUT OVERLAPS` for PRIMARY KEY and UNIQUE constraints, and `PERIOD` for foreign keys.
- **PostgreSQL 19** is the current major release (checked). Do not use features new in 19; the checker runs 18.
- **Supported majors:** 15 to 19 (checked). PostgreSQL 13 reached end of support on 13 November 2025 and 14 on 12 November 2026 (checked). A brief that names 13 or 14 is a conflict to state as an assumption and raise as an open question.
- **Older versions:** when the brief names a version before 18, do not use `uuidv7()`, `WITHOUT OVERLAPS`, `PERIOD` or virtual generated columns, and write `STORED` on every generated column.
- **Licence:** PostgreSQL is under the PostgreSQL License (checked).
- Versioning policy page: https://www.postgresql.org/support/versioning/ (checked).

## Constraints

- **Foreign keys** take `ON DELETE` actions: `NO ACTION` (the default), `RESTRICT`, `CASCADE`, `SET NULL` and `SET DEFAULT`. PostgreSQL does not create an index on the referencing columns automatically; the designer adds one where joins or cascades need it.
- **UNIQUE constraints cannot be partial** (no `WHERE` clause), so they cannot ignore, for example, cancelled rows (checked). Two alternatives:
  - a partial unique index (`CREATE UNIQUE INDEX ... WHERE ...`), which enforces uniqueness but is an index, not a constraint;
  - a partial `EXCLUDE` constraint, which can have a `WHERE` clause (checked).
- **Exclusion constraints** (`EXCLUDE USING gist (...)`) prevent overlapping ranges, for example `room_id WITH =, during WITH &&`. Mixing scalar equality with a range in one GiST constraint needs the `btree_gist` extension.
- **NULLS NOT DISTINCT** on UNIQUE makes NULLs collide. It was added in PostgreSQL 15 (unverified).

## Types

- **Instants:** `timestamptz` stores an instant and displays it in the session time zone. Plain `timestamp` has no time zone and is a common source of bugs. Use `date` for calendar dates.
- **Money:** `numeric(p,s)` or integer minor units in `bigint`. Never `real` or `double precision`. The `money` type depends on the `lc_monetary` setting and is avoided.
- **Text:** `text` with CHECK constraints; `varchar(n)` has no performance advantage.
- **Keys:**
  - `bigint GENERATED ALWAYS AS IDENTITY` is the SQL-standard identity column;
  - `uuid` values come from `gen_random_uuid()` (built in since PostgreSQL 13; unverified) or `uuidv7()` in 18 (checked).
- **Ranges:** `tstzrange`, `daterange` and others.
- **Semi-structured data:** `jsonb` supports GIN indexing; `json` keeps the text as written.
- **Enums:** values can be added with `ALTER TYPE ... ADD VALUE` but not easily removed; a CHECK or lookup table is easier to change.

## Indexes

- **B-tree** (the default) serves equality, range and ORDER BY. A composite index on (a, b) serves filters on a, or on a and b; it does not serve a filter on b alone efficiently.
- **Partial indexes** (`WHERE status = 'open'`) index a hot subset; **expression indexes** index values such as `lower(email)`.
- **Covering indexes:** `INCLUDE (cols)` adds non-key columns so that index-only scans avoid the heap. This was added to B-tree in PostgreSQL 11 (unverified).
- **GIN** serves `jsonb` containment (`@>`), arrays, full-text search (`tsvector`) and trigram search with `pg_trgm`.
- **GiST** serves ranges, exclusion constraints and geometric types.
- **BRIN** stores block-range summaries. It is small and works well for large append-only tables whose physical order follows the indexed column, such as a creation timestamp.

## Partitioning

- Declarative partitioning supports RANGE, LIST and HASH (checked).
- Primary keys and unique constraints on a partitioned table must include the partition key columns (checked).
- Partitions are created with `CREATE TABLE ... PARTITION OF parent FOR VALUES ...`. A `DEFAULT` partition catches rows that match no other partition.
- Expiry by `DROP TABLE` on a partition, or `ALTER TABLE ... DETACH PARTITION`, avoids large `DELETE`s and the vacuum work that follows them. `DETACH PARTITION ... CONCURRENTLY` exists from PostgreSQL 14 (unverified) and cannot run inside a transaction block.
- **pg_partman** automates partition creation and retention. It is under the PostgreSQL License (checked) but does not ship with PostgreSQL, so the checker cannot load it. Describe it in prose; do not use it in the DDL.

## Transactions and locking

- **Isolation levels:** PostgreSQL offers Read committed (the default), Repeatable read and Serializable. Read uncommitted behaves as Read committed.
- **Read committed** does not prevent lost updates on read-modify-write cycles unless the code uses `SELECT ... FOR UPDATE`, an atomic `UPDATE ... SET x = x - 1 WHERE ...`, or a version check.
- **Repeatable read** in PostgreSQL uses a snapshot. A concurrent update to the same row raises a serialization failure (SQLSTATE 40001), which the application must retry.
- **Serializable** uses Serializable Snapshot Isolation. It can raise serialization failures (40001) that must be retried.
- **Row locks:** `FOR UPDATE` locks rows for writing; `SKIP LOCKED` lets queue workers skip each other's rows; `NOWAIT` fails at once.
- **Upserts:** `INSERT ... ON CONFLICT` gives idempotent inserts.

## Online schema change

- **`CREATE INDEX`** without `CONCURRENTLY` takes a lock that blocks writes, though not reads, for its whole duration. `CREATE INDEX CONCURRENTLY` does not block writes but cannot run inside a transaction block; if it fails, it leaves an INVALID index that must be dropped.
- **`ADD COLUMN`** with no default, or with a non-volatile default, changes only the catalog. This has been true for non-null defaults since PostgreSQL 11 (unverified). A volatile default such as `clock_timestamp()` rewrites the table.
- **`ADD CONSTRAINT ... NOT VALID`** skips the scan of existing rows. `VALIDATE CONSTRAINT` later checks them under a weaker lock (SHARE UPDATE EXCLUSIVE) that does not block reads or writes. This works for CHECK and foreign-key constraints.
- **`SET NOT NULL`** scans the table. The scan is skipped if a validated `CHECK (col IS NOT NULL)` constraint already exists (PostgreSQL 12 onward, unverified).
- **`lock_timeout`** bounds how long DDL waits for its lock, so that a blocked `ALTER TABLE` does not queue all traffic behind it. `statement_timeout` bounds total run time.
- **Changing a column's type** usually rewrites the table; `varchar` to `text` does not.

## Security

- **Row-level security:**
  - `ALTER TABLE ... ENABLE ROW LEVEL SECURITY` with `CREATE POLICY` filters rows per role or session setting;
  - table owners bypass RLS unless `FORCE ROW LEVEL SECURITY` is set;
  - superusers and roles with `BYPASSRLS` always bypass it.
- **Roles:** roles and privileges (`GRANT`, `REVOKE`, default privileges) are described in prose in exemplars, because the checker forbids `CREATE ROLE` and `GRANT` in DDL. The application role should not be a superuser or the table owner.
- **Encryption:**
  - in transit: TLS (`sslmode=verify-full` on clients);
  - at rest: usually provided by the storage or the managed service, not by core PostgreSQL;
  - column-level: `pgcrypto` gives column encryption functions, but key handling is the hard part.
- **Recovery:** point-in-time recovery uses a base backup plus continuous WAL archiving. Managed services offer it with a retention window; their limits are unverified.

## Extensions that ship with PostgreSQL

`btree_gist`, `pg_trgm`, `citext` and `pgcrypto` ship with PostgreSQL and are accepted by the checker (checked). pg_partman, pg_cron, TimescaleDB and PostGIS do not ship with PostgreSQL (checked).

## Migration tools and licences

- **Flyway:** the open-source edition is Apache-2.0 (checked). It uses versioned SQL migrations.
- **Liquibase Community:** now under the Functional Source License (FSL) (checked).
- **Sqitch:** MIT (checked). It uses change plans with deploy, revert and verify scripts.
- **squawk:** a linter for Postgres migrations, Apache-2.0 or MIT (checked). It flags unsafe operations such as non-concurrent index creation.
- **Others:** Alembic, Prisma Migrate, Rails, Django, golang-migrate, Atlas, dbmate and Goose migrations; licences unverified, so do not state them.

## Other engines

- **SQLite** is public domain (checked). It has no `timestamptz`; store instants as ISO-8601 UTC text or epoch integers, and say which. `STRICT` tables exist from 3.37 (unverified).
- **MySQL and others:** nothing was checked in this session (unverified).

## Data-protection law named in briefs

The GDPR (EU), UK GDPR (United Kingdom), PIPEDA (Canada), HIPAA (United States) and PCI DSS (PCI Security Standards Council, an industry standard rather than a law) appear in some briefs. Their texts were not re-read in this session (unverified). Exemplars:
- name the law or standard with its jurisdiction or issuer;
- describe rights in words, such as "the right to erasure", without article or section numbers;
- state that the document is not legal advice.

## Practice without a formal standard

Third normal form, expand and contract, idempotency keys, outbox tables and price snapshots are practices, not standards.
