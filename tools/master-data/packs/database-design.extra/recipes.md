# database-design: Reusable recipes

Source: hue-mind-synthetic (original text synthesised from public documentation)
Licence: CC0-1.0 (synthetic-original)

# Recipes: reusable moves for database designs

Each recipe is a short procedure: when to use it, the steps, what to write and how to check it. Numbers in examples are illustrative estimates. Features marked "18+" need PostgreSQL 18; check the brief's version first.

## R1 Extract entities, numbers and rules from the brief

**Use when:** every design, before any DDL.

**Steps:**
1. Underline the nouns. Each is a candidate table, a column or out of scope. Write down why for anything you drop.
2. Underline the verbs. They become relationships (a member *books* a class) or operations (a clerk *refunds* an order).
3. Copy every number unchanged into a scratch list: users, rows per day, peak rate, latency targets, retention periods, RPO and RTO.
4. List the rules that must never break, in one line each: no double booking, stock never negative, one active subscription per account.
5. Note the engine, version, hosting, compliance and team skills. Mark conflicts, such as "keep all history" next to "delete on request".

**Check:** every rule points to a sentence in the brief or a numbered assumption.

## R2 Write requirements that can be checked

**Use when:** every design.

**Steps:**
1. Write 5 to 10 rows: volumes, peak rate, hot-query latency, retention, compliance, and recovery.
2. Make each value a number with a unit ("p95 under 50 ms at 300 reads per second") or a checkable statement ("no two confirmed bookings overlap for one room").
3. Source each row as `Brief` or `Assumption N`, and create assumption N at the same time.

**Check:** no row says "fast", "scalable" or "secure" without a number or a test.

## R3 Choose key types

**Use when:** every table.

| Situation | Key | Reason |
|---|---|---|
| Internal rows created only by the database | `bigint GENERATED ALWAYS AS IDENTITY` | small, ordered, cheap joins |
| IDs created by clients or offline devices | `uuid` from the client | no round trip to get an ID |
| IDs exposed in URLs that must not be guessable | `uuid` from `gen_random_uuid()` or `uuidv7()` (18+) | not enumerable |
| Child rows owned by one parent and never referenced | composite key (parent_id, line_no) | the natural order is the key |
| Lookup values (country, currency) | the stable code, such as an ISO code | standard codes rarely change |

**Steps:**
1. Never use a value that people can change, such as an email address, phone number or SKU, as a primary key that other tables reference. Put it under a UNIQUE constraint instead.
2. If a time-ordered UUID matters for index locality and the version is below 18, say so and accept `gen_random_uuid()`, or generate UUIDv7 values in the application.

**Write:** a design decision when the choice is not obvious, with the rejected option.

## R4 Choose column types

**Use when:** every column.

- **Instants:** `timestamptz`. Store a zone name (`text`, IANA identifier) only when the local wall time matters, such as a class at 09:00 in Lisbon.
- **Calendar facts:** `date` for birthdays, billing days and due dates.
- **Money:**
  - `numeric(12,2)` for one currency, or `bigint` minor units with a `currency` column (`char(3)` or `text` with a CHECK) for several;
  - name the rounding rule.
- **Quantities:** `integer` or `numeric` with `CHECK (qty >= 0)` or `CHECK (qty > 0)`.
- **Status:**
  - `text` with a CHECK listing the values, which is easy to change in a migration;
  - or an enum, if values are only ever added;
  - or a lookup table, if statuses carry attributes.
- **Free text:** `text` with a length CHECK where a limit is a real rule.
- **Case-insensitive identifiers:** `citext`, or a unique index on `lower(email)`.
- **Variable attributes:** `jsonb` only for attributes that truly vary per row, with a GIN index if queried by containment.

**Check:** no `timestamp`, `real`, `double precision` or `money` on money-like or instant columns.

## R5 Enforce "no overlap" rules

**Use when:** bookings, rotas, rentals, price periods, or any "only one at a time" rule.

**Steps:**
1. Model the period as a range column, for example `during tstzrange NOT NULL`, with `CHECK (NOT isempty(during))`. Bounds default to `[)`.
2. Pick the constraint:
   - **Overlaps among active rows only:** a partial exclusion constraint, `CONSTRAINT bookings_no_overlap EXCLUDE USING gist (room_id WITH =, during WITH &&) WHERE (status <> 'cancelled')`. Create `btree_gist` first.
   - **Overlaps among all rows, PostgreSQL 18+:** `PRIMARY KEY (room_id, during WITHOUT OVERLAPS)` or the same in a UNIQUE constraint. It cannot be partial.
3. Catch the exclusion violation (SQLSTATE 23P01) in the application and return a "slot taken" response, not a retry.

**Write:** the constraint name in Transactions and concurrency, and the GiST index it creates in the access pattern that checks availability.

## R6 Enforce "one active per parent" rules

**Use when:** one active subscription per account, one default address per user, one open cart per session.

**Steps:**
1. Prefer a partial unique index: `CREATE UNIQUE INDEX subscriptions_one_active_uq ON subscriptions (account_id) WHERE status = 'active';`. A UNIQUE constraint cannot carry a WHERE clause.
2. If you need it to be a constraint, for example to defer it, use a partial EXCLUDE with `WITH =` on the key columns.
3. Make status changes single statements, so the rule holds at every commit.

**Check:** the index appears in an access pattern (often "fetch the active subscription for an account"), because it is not a constraint-backed index.

## R7 Map access patterns to indexes

**Use when:** every design.

**Steps:**
1. List 8 to 15 queries from the brief's screens, APIs, jobs and reports. Give each a frequency with a unit.
2. Write the query shape: the equality filters, the range filter, the sort and the limit.
3. Build each index in this order: equality columns, then the range or sort column, matching direction (`created_at DESC`).
4. Add `WHERE` to make the index partial when the query always filters to a hot subset, such as `status = 'open'`.
5. Add `INCLUDE (...)` only when an index-only scan clearly pays, for example on a hot list view with two small columns.
6. Reuse: if one index serves two patterns, name it in both rows. Drop any index that serves no pattern.
7. Estimate rows touched from volumes: a key lookup is 1; "last 20 orders" is 20; a daily report touches one day's rows.

**Check:** every non-constraint index in the DDL appears in a row, and every name in the table exists.

## R8 Index foreign keys deliberately

**Use when:** every foreign key.

**Steps:**
1. Index the referencing column when the parent is deleted or its key updated with CASCADE, SET NULL or SET DEFAULT, or when the child is fetched by parent.
2. If a composite index already starts with the foreign-key column, it serves; do not add a duplicate.
3. Choose `ON DELETE` on purpose:
   - `RESTRICT` or `NO ACTION` for history (orders, payments);
   - `CASCADE` for owned children (order lines, if orders may be deleted at all);
   - `SET NULL` for optional links.

**Write:** the reason for each CASCADE in a DDL comment.

## R9 Search and filtering

**Use when:** the brief has name search, tag filters or attribute filters.

- **Prefix search on one column:** a B-tree with `text_pattern_ops`, or on `lower(col)`, for `LIKE 'abc%'`.
- **Substring or fuzzy search:** `pg_trgm` with a GIN index (`gin_trgm_ops`).
- **Words and ranking:** a `tsvector` generated column (`STORED` below 18) with a GIN index. Name the text search configuration, such as `english` or `simple`.
- **Attribute filters in `jsonb`:** GIN with `jsonb_path_ops` for `@>` containment. Promote frequently filtered keys to real columns.
- **Beyond this:** if the brief needs relevance tuning, facets at scale or many languages, name a search engine as out of scope or as a later decision, fed from the database.

## R10 Large time-series tables

**Use when:** events, readings, audit logs or messages with more than tens of millions of rows and time-based expiry.

**Steps:**
1. Range-partition by the event time: `PARTITION BY RANGE (occurred_at)`. Use monthly partitions for most volumes, and daily ones only when a month would be very large.
2. Include the partition key in the primary key: `PRIMARY KEY (id, occurred_at)`.
3. Create the first partitions in the DDL with `PARTITION OF ... FOR VALUES FROM ... TO ...`, plus a DEFAULT partition. Say how future partitions are created: a scheduled job, or pg_partman described in prose (it does not ship with PostgreSQL).
4. Index per pattern on the parent, so each partition gets the index. Consider BRIN on `occurred_at` for full-range scans of very large partitions.
5. Expire by dropping or detaching whole partitions.

**Check:** partitions are not listed as entities or tables, and the retention row names the partitioned table.

## R11 Decide on denormalisation

**Use when:** a hot read path joins or aggregates more than its latency allows, or history must be preserved.

| Kind | Example | Kept consistent by |
|---|---|---|
| Snapshot | `order_lines.unit_price_minor` at order time | single write path: copied once at checkout, never updated |
| Derived | `orders.total_minor` | trigger on `order_lines`, or computed in the checkout transaction |
| Denormalised | `posts.comment_count` | trigger, or batched recount with a stated lag |
| Derived | daily sales per store | materialised view refreshed nightly |
| Derived | `full_name` from first and last name | generated column |

**Steps:**
1. Normalise to 3NF first, and state it.
2. Add each copy only for a named access pattern, or for history.
3. Write the consistency mechanism and the tolerated lag.

## R12 Prevent overselling and lost updates

**Use when:** stock, seats, balances, quotas or any counter that must not go below zero.

**Steps:**
1. Prefer one atomic statement under Read committed: `UPDATE stock SET available = available - 1 WHERE sku_id = $1 AND available >= 1 RETURNING available;`. Zero rows returned means sold out.
2. Back it with `CHECK (available >= 0)`, so a bug cannot go negative.
3. For multi-row reads then writes, lock the rows with `SELECT ... FOR UPDATE` in a consistent order (for example by id), to avoid deadlocks.
4. For long user edits (forms), use an optimistic `version integer` column: `UPDATE ... SET version = version + 1 WHERE id = $1 AND version = $2`. Zero rows means someone else changed it; show a conflict.
5. Use Serializable only when the invariant spans rows that no constraint can express. Retry on 40001 up to a stated count, for example 3 with jittered backoff.

**Write:** one TX row per operation, with isolation, mechanism and retry.

## R13 Make writes idempotent

**Use when:** payments, order creation, webhooks received, or any request a client may resend.

**Steps:**
1. Add an `idempotency_key` column (`uuid` or `text`) with `CONSTRAINT ... UNIQUE (account_id, idempotency_key)`.
2. Insert with `ON CONFLICT ON CONSTRAINT ... DO NOTHING RETURNING id`. If no row returns, read the existing row and return its stored result.
3. For incoming webhooks, store the provider's event ID under a UNIQUE constraint.
4. Keep keys at least as long as clients may retry, and state that period as an assumption.

## R14 Reliable events with an outbox

**Use when:** a write must also publish a message, such as "order placed" to a queue.

**Steps:**
1. In the same transaction as the business write, insert into an `outbox` table: id, aggregate type and id, payload `jsonb`, `created_at`, and `published_at` (nullable).
2. A relay reads unpublished rows with `FOR UPDATE SKIP LOCKED ... LIMIT 100`, publishes them, then sets `published_at`.
3. Index with a partial index `WHERE published_at IS NULL`.
4. Consumers must be idempotent, because delivery is at least once.
5. Delete published rows after a short retention, in batches or by partition.

## R15 Multi-tenant isolation

**Use when:** several customers share one database.

**Steps:**
1. Choose a model:
   - a shared schema with a `tenant_id` on every tenant-owned table, which is the usual choice;
   - a schema per tenant (few, large tenants);
   - a database per tenant (strict isolation, contractual).
2. With a shared schema:
   - put `tenant_id` first in composite keys and indexes;
   - include it in foreign keys, for example `FOREIGN KEY (tenant_id, project_id) REFERENCES projects (tenant_id, id)`, so rows cannot cross tenants.
3. Enable row-level security:
   - `ENABLE` and `FORCE ROW LEVEL SECURITY`;
   - a policy `USING (tenant_id = current_setting('app.tenant_id')::bigint)`, applied to PUBLIC in the DDL;
   - the application sets the setting per transaction with `SET LOCAL`, or with `set_config(..., true)`.
4. The application role is not the table owner and lacks BYPASSRLS. Migrations run as a separate owner role.

**Check:** a query without the tenant setting returns no rows, or fails, rather than returning every tenant's rows.

## R16 Ship a schema change without locking

**Use when:** every migration on a live table.

**Steps:**
1. Start each migration with `SET lock_timeout = '3s'` (an estimate to tune), and retry the migration rather than queue behind long transactions.
2. **Indexes:** `CREATE INDEX CONCURRENTLY` in its own non-transactional migration. Flyway and others need this marked; check the tool. If it fails, drop the INVALID index and retry.
3. **New constraints:** `ADD CONSTRAINT ... NOT VALID`, then `VALIDATE CONSTRAINT` in a later step.
4. **NOT NULL on an existing column:**
   - add `CHECK (col IS NOT NULL) NOT VALID`, then validate it;
   - then `SET NOT NULL`, which uses the validated check to skip the scan;
   - then drop the check.
5. **New columns:** nullable or with a constant default. Avoid volatile defaults on large tables.
6. **Backfills:** in batches of a few thousand rows by key range, committing each batch, with a pause between batches.
7. **Renames and type changes:** expand and contract.
   - add the new column;
   - dual-write;
   - backfill;
   - switch reads;
   - drop the old column in a later release.

**Write:** MG rows with steps, lock risk and rollback. Lint migrations in CI with squawk (Apache-2.0 or MIT).

## R17 Retention, erasure and archiving

**Use when:** every design.

**Steps:**
1. For each class of data, write the period, the mechanism and the basis.
2. Mechanisms, from cheapest to most work:
   - drop partitions;
   - scheduled batched deletes;
   - anonymisation in place (overwrite personal columns, keep the facts);
   - export to archive storage, then drop.
3. Erasure requests: list every table and column holding the person's data, including denormalised copies, outbox payloads and logs. Anonymise records that must be kept for accounting. Remember that backups age out on their own schedule, and say so.
4. When a law is the basis, name it with its jurisdiction, describe the right in words, and state that the document is not legal advice.

**Check:** every table named in retention exists, and every anonymised column exists.

## R18 Roles, sensitive data and recovery

**Use when:** every design.

**Steps:**
1. Use at least three roles:
   - a migrator, which owns the schema;
   - an application role with DML on its tables only;
   - a read-only analytics role, preferably on a replica, with views that omit personal columns.
   Add a support or break-glass role if the brief needs one.
2. Mark personal and sensitive columns by table. Drop columns the product does not need.
3. Store passwords only as slow hashes made by the application (for example Argon2id or bcrypt), and tokens only as hashes. Encrypt high-risk fields in the application with keys in a key manager.
4. Use TLS in transit, storage or managed-service encryption at rest, and secrets from a secrets manager.
5. Recovery: point-in-time recovery from base backups plus WAL, with RPO and RTO from the requirements, and a scheduled restore test.

## R19 Estimate sizes

**Use when:** the Tables section.

**Steps:**
1. **Rows in 3 years:** take the brief's daily or monthly volume, multiply out, and round. Label it an estimate if the brief gives no total.
2. **Average row size:**
   - start at about 24 bytes for the row header, plus column widths: 8 for `bigint` and `timestamptz`, 16 for `uuid`, 4 for `integer`, text length plus 1 to 4 bytes, and `numeric` around 8 to 12;
   - round up for alignment.
3. **Size:** rows times bytes, in decimal units (1 GB = 1,000,000,000 bytes). For example, 36,500,000 rows times 120 bytes is 4.38 GB.

**Check:** recompute each row; the stated size is within 15%.

## R20 Write the design decisions last

**Use when:** after the DDL and patterns are stable.

**Steps:**
1. Pick the 3 to 5 choices a reviewer would challenge, for example partitioning, the key type, the overlap constraint, a denormalised counter, or RLS.
2. For each, write:
   - Context, naming the RQ IDs it serves;
   - Decision;
   - Rejected, with at least one real alternative and why it loses against a requirement;
   - Consequences, including the cost.
3. Copy three DD IDs, the engine and version, and the table count into the executive summary. Count the words.
