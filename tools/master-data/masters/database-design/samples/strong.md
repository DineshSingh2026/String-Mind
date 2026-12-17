# Recipebox: Database Design
Brief: db-dev-06

## Executive summary

Recipebox runs on PostgreSQL 18 with 10 tables and no separate search service. Typo-tolerant ingredient search works on a small dictionary of canonical ingredient names with a `pg_trgm` index, and then follows an index from each matched ingredient to its recipes (DD-01). Cooking-time and tag filters use a partial index and a composite tag index, and keyword search uses a stored `tsvector`. Rating totals sit on the recipe row and a trigger keeps them exact (DD-03). Keys are `bigint` identity values with `uuidv7()` public identifiers (DD-02), and photos live in object storage (DD-04). Two developers can run all of it on one managed instance (DD-05). The biggest open question is how quickly deleted accounts must be erased; the design assumes 30 days.

## Context and requirements

Recipebox is a fictional cooking app. Users save recipes with ingredients, steps, tags and photos. They search by ingredient name, even with typos such as "tomatos", by tag and by cooking time. They follow each other and rate recipes. The backend is written in Go, the team has 2 developers, and the budget does not allow a separate search service yet. Numbers marked as assumptions are estimates and are confirmed after the first load test.

| ID | Requirement | Value | Source |
|---|---|---|---|
| RQ-01 | Registered users today | 300,000 users | Brief |
| RQ-02 | Recipes today | 2,000,000 recipes | Brief |
| RQ-03 | Growth over 3 years | 3,000,000 recipes and 450,000 users | Assumption 1 |
| RQ-04 | Ingredient search latency | p95 under 300 ms, including typo matching | Assumption 2 |
| RQ-05 | Peak search rate | 40 searches per second | Assumption 3 |
| RQ-06 | Engine and tooling | PostgreSQL 18, Go backend, no separate search service | Brief |
| RQ-07 | Operations | One managed instance that 2 developers can run, with no extra moving parts | Brief |
| RQ-08 | Retention of deleted accounts | Personal data removed within 30 days of the request | Assumption 4 |
| RQ-09 | Recovery | RPO 5 minutes and RTO 4 hours | Assumption 5 |
| RQ-10 | Ratings | One rating from 1 to 5 stars per user and recipe | Assumption 6 |

The brief mentions the GDPR only indirectly through users' deletion requests, so the design assumes users in the EU. This is a technical design, not legal advice (Open question 1).

## Entity-relationship model

```mermaid
erDiagram
  users ||--o{ recipes : "writes"
  users ||--o{ follows : "follows"
  users ||--o{ follows : "is followed by"
  users ||--o{ ratings : "gives"
  recipes ||--o{ ratings : "receives"
  recipes ||--o{ recipe_ingredients : "lists"
  ingredients ||--o{ recipe_ingredients : "appears in"
  recipes ||--o{ recipe_steps : "has"
  recipes ||--o{ recipe_tags : "is labelled"
  tags ||--o{ recipe_tags : "labels"
  recipes ||--o{ recipe_photos : "shows"
```

Ingredient names are normalised into a dictionary so that a typo is matched against about 40,000 short names rather than 27 million recipe lines. Tags work the same way. Photos are rows that point to files in object storage.

## Tables

Rows and sizes are estimates for table data after 3 years, excluding indexes and TOAST (Assumption 7).

| Table | Purpose | Primary key | Rows in 3 years | Avg row size (bytes) | Size in 3 years |
|---|---|---|---|---|---|
| users | Accounts, public handle and contact e-mail | id | 450,000 | 160 | 72 MB |
| follows | Who follows whom | follower_id, followee_id | 5,400,000 | 40 | 216 MB |
| recipes | Recipe header, timing, visibility and rating totals | id | 3,000,000 | 600 | 1.8 GB |
| ingredients | Dictionary of canonical ingredient names | id | 40,000 | 60 | 2.4 MB |
| recipe_ingredients | Ingredient lines of a recipe | recipe_id, ingredient_id | 27,000,000 | 60 | 1.62 GB |
| recipe_steps | Numbered method steps | recipe_id, step_no | 21,000,000 | 180 | 3.78 GB |
| tags | Dictionary of tags such as vegan or quick | id | 2,000 | 50 | 100 KB |
| recipe_tags | Tags attached to recipes | recipe_id, tag_id | 12,000,000 | 32 | 384 MB |
| recipe_photos | Keys of photos kept in object storage | id | 6,000,000 | 100 | 600 MB |
| ratings | One star rating per user and recipe | recipe_id, user_id | 20,000,000 | 40 | 800 MB |

## Schema DDL

The DDL runs as one transaction on an empty PostgreSQL 18 database. `pg_trgm` ships with PostgreSQL; the managed service must allow it (Assumption 8). `uuidv7()` is new in PostgreSQL 18. Generated columns are written `STORED` so that they can be indexed. Roles and grants are described in Security and access, not here.

```sql
CREATE EXTENSION IF NOT EXISTS pg_trgm;

CREATE TABLE users (
  id            bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  public_id     uuid NOT NULL DEFAULT uuidv7(),
  handle        text NOT NULL CHECK (handle ~ '^[a-z0-9_]{3,30}$'),
  display_name  text NOT NULL CHECK (length(display_name) BETWEEN 1 AND 80),
  email         text CHECK (email LIKE '%_@_%'),
  created_at    timestamptz NOT NULL DEFAULT now(),
  deleted_at    timestamptz,
  CONSTRAINT users_public_id_key UNIQUE (public_id),
  CONSTRAINT users_handle_key UNIQUE (handle),
  CONSTRAINT users_email_state_ck CHECK ((email IS NULL) = (deleted_at IS NOT NULL))
);
CREATE UNIQUE INDEX users_email_lower_key ON users (lower(email)) WHERE email IS NOT NULL;

CREATE TABLE follows (
  follower_id  bigint NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  followee_id  bigint NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  created_at   timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (follower_id, followee_id),
  CHECK (follower_id <> followee_id)
);
CREATE INDEX follows_followee_idx ON follows (followee_id, follower_id);

CREATE TABLE recipes (
  id                 bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  public_id          uuid NOT NULL DEFAULT uuidv7(),
  author_id          bigint NOT NULL REFERENCES users (id) ON DELETE RESTRICT,
  client_request_id  uuid NOT NULL,
  title              text NOT NULL CHECK (length(title) BETWEEN 3 AND 200),
  summary            text NOT NULL DEFAULT '' CHECK (length(summary) <= 4000),
  prep_minutes       smallint NOT NULL CHECK (prep_minutes BETWEEN 0 AND 1440),
  cook_minutes       smallint NOT NULL CHECK (cook_minutes BETWEEN 0 AND 2880),
  total_minutes      integer GENERATED ALWAYS AS (prep_minutes::integer + cook_minutes::integer) STORED,
  servings           smallint NOT NULL CHECK (servings BETWEEN 1 AND 100),
  visibility         text NOT NULL DEFAULT 'public' CHECK (visibility IN ('public', 'followers', 'private')),
  rating_count       integer NOT NULL DEFAULT 0 CHECK (rating_count >= 0),
  rating_sum         integer NOT NULL DEFAULT 0 CHECK (rating_sum BETWEEN rating_count AND 5 * rating_count),
  version            integer NOT NULL DEFAULT 1 CHECK (version >= 1),
  search_doc         tsvector GENERATED ALWAYS AS (to_tsvector('english', title || ' ' || summary)) STORED,
  created_at         timestamptz NOT NULL DEFAULT now(),
  updated_at         timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT recipes_public_id_key UNIQUE (public_id),
  CONSTRAINT recipes_author_request_key UNIQUE (author_id, client_request_id)
);
CREATE INDEX recipes_author_idx ON recipes (author_id, id DESC);
CREATE INDEX recipes_public_time_idx ON recipes (total_minutes, id DESC) WHERE visibility = 'public';
CREATE INDEX recipes_search_doc_idx ON recipes USING gin (search_doc);

CREATE TABLE ingredients (
  id    bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name  text NOT NULL CHECK (name = lower(btrim(name)) AND length(name) BETWEEN 2 AND 80),
  CONSTRAINT ingredients_name_key UNIQUE (name)
);
CREATE INDEX ingredients_name_trgm_idx ON ingredients USING gin (name gin_trgm_ops);

CREATE TABLE recipe_ingredients (
  recipe_id      bigint NOT NULL REFERENCES recipes (id) ON DELETE CASCADE,
  ingredient_id  bigint NOT NULL REFERENCES ingredients (id) ON DELETE RESTRICT,
  sort_order     smallint NOT NULL CHECK (sort_order BETWEEN 1 AND 200),
  quantity       numeric(8,2) CHECK (quantity > 0),
  unit           text CHECK (unit IN ('g', 'kg', 'ml', 'l', 'tsp', 'tbsp', 'cup', 'piece', 'pinch')),
  note           text CHECK (length(note) <= 200),
  PRIMARY KEY (recipe_id, ingredient_id),
  CONSTRAINT recipe_ingredients_order_key UNIQUE (recipe_id, sort_order)
);
CREATE INDEX recipe_ingredients_ingredient_idx ON recipe_ingredients (ingredient_id, recipe_id);

CREATE TABLE recipe_steps (
  recipe_id    bigint NOT NULL REFERENCES recipes (id) ON DELETE CASCADE,
  step_no      smallint NOT NULL CHECK (step_no BETWEEN 1 AND 100),
  instruction  text NOT NULL CHECK (length(instruction) BETWEEN 1 AND 4000),
  PRIMARY KEY (recipe_id, step_no)
);

CREATE TABLE tags (
  id     bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  slug   text NOT NULL CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  label  text NOT NULL CHECK (length(label) BETWEEN 1 AND 60),
  CONSTRAINT tags_slug_key UNIQUE (slug)
);

CREATE TABLE recipe_tags (
  recipe_id  bigint NOT NULL REFERENCES recipes (id) ON DELETE CASCADE,
  tag_id     bigint NOT NULL REFERENCES tags (id) ON DELETE RESTRICT,
  PRIMARY KEY (recipe_id, tag_id)
);
CREATE INDEX recipe_tags_tag_idx ON recipe_tags (tag_id, recipe_id);

CREATE TABLE recipe_photos (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  recipe_id   bigint NOT NULL REFERENCES recipes (id) ON DELETE CASCADE,
  sort_order  smallint NOT NULL CHECK (sort_order BETWEEN 1 AND 10),
  object_key  text NOT NULL CHECK (length(object_key) BETWEEN 10 AND 300),
  created_at  timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT recipe_photos_recipe_order_key UNIQUE (recipe_id, sort_order),
  CONSTRAINT recipe_photos_object_key_key UNIQUE (object_key)
);

CREATE TABLE ratings (
  recipe_id   bigint NOT NULL REFERENCES recipes (id) ON DELETE CASCADE,
  user_id     bigint NOT NULL REFERENCES users (id) ON DELETE RESTRICT,
  score       smallint NOT NULL CHECK (score BETWEEN 1 AND 5),
  created_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (recipe_id, user_id)
);
CREATE INDEX ratings_user_idx ON ratings (user_id, created_at DESC);

CREATE FUNCTION ratings_apply_delta() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    UPDATE recipes SET rating_count = rating_count + 1, rating_sum = rating_sum + NEW.score WHERE id = NEW.recipe_id;
  ELSIF TG_OP = 'UPDATE' THEN
    UPDATE recipes SET rating_sum = rating_sum + NEW.score - OLD.score WHERE id = NEW.recipe_id;
  ELSE
    UPDATE recipes SET rating_count = rating_count - 1, rating_sum = rating_sum - OLD.score WHERE id = OLD.recipe_id;
  END IF;
  RETURN NULL;
END
$$;

CREATE TRIGGER ratings_apply_delta_trg
  AFTER INSERT OR UPDATE OR DELETE ON ratings
  FOR EACH ROW EXECUTE FUNCTION ratings_apply_delta();
```

## Access patterns and indexes

Frequencies are estimates for the evening peak unless stated (Assumption 3). Newest first means highest `id`, because identity values grow with time.

| ID | Access pattern | Frequency | Query shape | Index | Est. rows touched |
|---|---|---|---|---|---|
| AP-01 | Match a typed ingredient to dictionary names | 40 per second | `name % $1 ORDER BY similarity(name, $1) DESC LIMIT 5` | `ingredients_name_trgm_idx` | 20 |
| AP-02 | Recipes that use the matched ingredients, narrowed by tag and time | 40 per second | `ingredient_id = ANY($ids)` joined to `tag_id = $2` and to public recipes with `total_minutes <= $3` | `recipe_ingredients_ingredient_idx`, `recipe_tags_tag_idx`, `recipes_public_time_idx` | 20000 |
| AP-03 | Browse one tag, newest first | 15 per second | `tag_id = $1 ORDER BY recipe_id DESC LIMIT 20`, then a visibility check | `recipe_tags_tag_idx` | 60 |
| AP-04 | Browse by cooking time | 15 per second | `visibility = 'public' AND total_minutes <= $1 ORDER BY total_minutes, id DESC LIMIT 20` | `recipes_public_time_idx` | 20 |
| AP-05 | Open a recipe page | 150 per second | `recipes WHERE public_id = $1`, then children by `recipe_id` | `recipes_public_id_key`, `recipe_ingredients_pkey`, `recipe_steps_pkey`, `recipe_tags_pkey`, `recipe_photos_recipe_order_key` | 25 |
| AP-06 | Feed of recipes from followed cooks | 30 per second | `author_id IN (followed ids) AND visibility <> 'private' ORDER BY id DESC LIMIT 20` | `follows_pkey`, `recipes_author_idx` | 240 |
| AP-07 | Show a user's own ratings | 5 per second | `user_id = $1 ORDER BY created_at DESC LIMIT 20` | `ratings_user_idx` | 20 |
| AP-08 | Rate or re-rate a recipe | 10 per second | `INSERT ... ON CONFLICT (recipe_id, user_id) DO UPDATE`, then the trigger updates one recipe row | `ratings_pkey`, `recipes_pkey` | 2 |
| AP-09 | Log in by e-mail | 10 per second | `lower(email) = lower($1)` | `users_email_lower_key` | 1 |
| AP-10 | List the followers of a cook | 2 per second | `followee_id = $1` | `follows_followee_idx` | 30 |
| AP-11 | Keyword search in titles and summaries | 10 per second | `search_doc @@ websearch_to_tsquery('english', $1) ORDER BY ts_rank_cd(search_doc, query) DESC LIMIT 20` | `recipes_search_doc_idx` | 2000 |
| AP-12 | Nightly erasure of deleted accounts | once a night | `deleted_at < now() - interval '30 days' AND email IS NOT NULL` | Sequential scan: one pass over about 72 MB at 03:00 is cheaper than an index kept for a single nightly job | 450000 |

Notes on the choices:

- **Typo matching (AP-01) uses trigrams on the dictionary only.** A GIN trigram index on 40,000 names is tiny, and "tomatos" shares most of its trigrams with "tomatoes". The query sets `pg_trgm.similarity_threshold` to 0.4 for the session.
- **Ingredient-to-recipe lookup (AP-02) has the ingredient first in the index.** `(ingredient_id, recipe_id)` returns the recipes of one ingredient as a sorted, contiguous range, so two or three ingredients intersect by merge.
- **The cooking-time index (AP-04) is partial.** It excludes private and followers-only recipes, so it stays smaller, and the query repeats `visibility = 'public'` so the planner can use it.
- **The tag index (AP-03) carries `recipe_id` second,** which gives newest-first order without a sort.
- **The composite `(author_id, id DESC)` serves the feed (AP-06):** each followed author contributes a short descending range, and the application merges them.

## Normalisation and denormalisation

The core schema is in third normal form (3NF): ingredient names, tags and users are stored once and referenced by key, and every other column depends on the whole key. The exceptions are deliberate and all derived.

| ID | Choice | Kind | Reason | Kept consistent by |
|---|---|---|---|---|
| NM-01 | Ingredient and tag names stored once in dictionaries and referenced by key | Normalised | A typo fix or rename touches one row, and typo matching runs on 40,000 names | Foreign keys |
| NM-02 | `recipes.rating_count` and `recipes.rating_sum` copy totals from `ratings` | Derived | Recipe cards show the average rating for 20 recipes per page; summing 20 million rating rows on every read is not an option | The trigger `ratings_apply_delta_trg` updates both columns in the same transaction as each rating change |
| NM-03 | `recipes.total_minutes` is prep plus cook time | Derived | The time filter needs an indexable column | Generated column, written `STORED` |
| NM-04 | `recipes.search_doc` holds the text-search vector of title and summary | Derived | Keyword search needs a GIN index on a stored vector | Generated column, written `STORED` |

## Transactions and concurrency

The service uses the default isolation, Read committed. Conflicts are prevented by constraints, conditional updates and short row locks.

| ID | Operation | Isolation | Locking or constraint | Retry |
|---|---|---|---|---|
| TX-01 | Rate a recipe | Read committed | The primary key `(recipe_id, user_id)` allows one rating per user; `ON CONFLICT DO UPDATE` turns a second click into a change; the trigger's UPDATE locks the recipe row for the rest of the transaction, so counter changes queue instead of being lost | None; a lock wait over `lock_timeout` (2 seconds) returns a try-again message |
| TX-02 | Follow or unfollow a cook | Read committed | Primary key `(follower_id, followee_id)` with `ON CONFLICT DO NOTHING`; the CHECK rejects following yourself | None; repeating the request is harmless |
| TX-03 | Publish a recipe with its ingredients, steps, tags and photos | Read committed | One transaction; the unique `(author_id, client_request_id)` makes a double submit return the first recipe | On SQLSTATE 23505 the service loads the existing recipe by that key |
| TX-04 | Edit a recipe | Read committed | Optimistic version check: `UPDATE ... SET version = version + 1 WHERE id = $1 AND version = $2`; zero rows updated means someone else saved first | The app shows the newer text and asks the author to merge |
| TX-05 | Erase a deleted account | Read committed | `SELECT ... FOR UPDATE SKIP LOCKED` on batches of 500 users, then one UPDATE per batch; two job workers never take the same rows | The next nightly run picks up leftovers |

Why these hold:

- **Read committed does not prevent lost updates by itself.** Rating counters stay correct because the UPDATE adds to the stored value under a row lock; it never writes a value read earlier. The edit rule uses a version column for the same reason.
- **A rating that lowers the score is exact too.** The UPDATE branch of the trigger adds the new score and subtracts the old one.

## Migrations

Schema changes ship as numbered SQL files run by goose from the deployment pipeline, and every file is reviewed with the code that needs it. CI applies the whole chain to an empty database and compares the result with the DDL above.

Rules for every migration:

- Each file starts with `SET lock_timeout = '2s'`, so a change that cannot get its lock quickly fails instead of queueing behind long queries.
- New indexes on large tables use `CREATE INDEX CONCURRENTLY` in a file marked `-- +goose NO TRANSACTION`, because CONCURRENTLY cannot run inside a transaction. A plain `CREATE INDEX` blocks writes to the table while it builds.
- New CHECK and foreign-key constraints on large tables are added `NOT VALID` and checked later with `VALIDATE CONSTRAINT`, which does not block writes.
- New columns are nullable or get a constant default, which PostgreSQL applies without rewriting the table. Backfills run in batches of 10,000 rows with a pause, and removals follow expand and contract: stop using the column in one release, drop it in the next.

| ID | Change | Steps | Lock risk | Rollback |
|---|---|---|---|---|
| MG-01 | Initial schema | File 0001 creates the extension, tables, indexes, function and trigger from the DDL above | None: the tables are empty | Drop the schema in a non-production environment only |
| MG-02 | Add `recipes.difficulty` for a new filter | Expand: add a nullable column; backfill in batches of 10,000 ids; add a CHECK `NOT VALID` and `VALIDATE CONSTRAINT` in a later file | Low: each batch is short and validation allows reads and writes | Drop the column and the constraint |
| MG-03 | Index for a new "newest recipes" screen | `CREATE INDEX CONCURRENTLY` in a no-transaction file; check `pg_index.indisvalid` afterwards and rebuild if it failed | Low: CONCURRENTLY does not block writes but waits for running transactions | `DROP INDEX CONCURRENTLY` |
| MG-04 | Allow a fourth visibility value, `unlisted` | Add a new CHECK `NOT VALID`; `VALIDATE CONSTRAINT` in the next file; drop the old CHECK | Low: validation takes a lock that still allows reads and writes | Drop the new CHECK while the old one is still present |

The MG-03 file:

```sql
-- +goose NO TRANSACTION
-- +goose Up
SET lock_timeout = '2s';
CREATE INDEX CONCURRENTLY recipes_created_idx ON recipes (id DESC) WHERE visibility = 'public';
-- +goose Down
DROP INDEX CONCURRENTLY IF EXISTS recipes_created_idx;
```

## Retention and archiving

| Data | Retention | Mechanism | Basis |
|---|---|---|---|
| Personal data of deleted accounts (e-mail, display name, handle) | Removed 30 days after the deletion request | Nightly job in batches of 500: sets `email` to NULL, `display_name` to "Deleted cook" and `handle` to `deleted_` plus the id, with `deleted_at` kept | Assumption 4 and the GDPR right to erasure (EU); not legal advice |
| Follows of deleted accounts | Removed with the account | The same job deletes the rows in both directions in batches | Assumption 4 |
| Private recipes, photos and ratings of deleted accounts | Removed 30 days after the request | The job reads the photo object keys, deletes the files in object storage, then deletes the private recipe rows; public recipes stay under the anonymised author | Assumption 4 |
| Database backups and write-ahead log | 35 days | Managed-service automated backups with point-in-time recovery; erased data leaves the backups when they expire | Assumption 5 |

The volumes are small enough for batch deletes, so partitioning is not used (DD-05).

## Security and access

| Role | Privileges | Used by |
|---|---|---|
| recipebox_owner | Owns all tables, the function and the trigger; runs migrations; never used by the running service | Deployment pipeline running goose |
| recipebox_app | SELECT, INSERT and UPDATE on all tables, DELETE on `follows`, `recipe_tags`, `recipe_steps`, `recipe_ingredients`, `recipe_photos` and `ratings`; no DDL; not the owner of any table | Go API processes |
| recipebox_jobs | The privileges of the app role plus DELETE on `recipes`; reads and updates `users` for erasure | Nightly erasure job |
| recipebox_readonly | SELECT on a read replica, with column privileges that exclude `users.email` and `users.display_name` | Analytics and support staff |

- **Sensitive data:**
  - `users.email` and `users.display_name` are personal data.
  - Ratings and follows show a person's tastes, so they are not exposed in exports.
  - No payment data, passwords or tokens are stored in this database.
- **Row-level security:** not used. Visibility rules (public, followers, private) are applied by one query builder in the Go service, and a test checks that a private recipe is never returned to another user. Open question 3 asks whether the team wants the database to enforce it as well.
- **Encryption:**
  - TLS is required for every connection.
  - The managed service encrypts storage and backups at rest.
  - Photo files in object storage use server-side encryption.
- **Credentials:**
  - Database passwords live in the cloud secrets manager and rotate every 90 days.
  - No role used by the service is a superuser.
- **Backups and recovery:**
  - Point-in-time recovery over 35 days meets the 5-minute RPO.
  - A quarterly restore test checks the 4-hour RTO (RQ-09).

## Design decisions

### DD-01 Trigram search on a dictionary of ingredient names
- Context: RQ-04, RQ-06 and RQ-07: typo-tolerant ingredient search without a separate search service.
- Decision: Authors pick ingredients from `ingredients`, and a GIN trigram index on that dictionary resolves a typed word to a few ingredient ids. Recipes are then found through `recipe_ingredients_ingredient_idx`.
- Rejected: A trigram index on every ingredient line, because 27 million lines would make the index large and slow to update. A search service, because the budget does not allow it and it adds an operational burden for 2 developers.
- Consequences: New ingredient names are added to the dictionary by a moderator or a first-use flow. Search quality depends on the dictionary being deduplicated.

### DD-02 bigint identity keys with uuidv7 public identifiers
- Context: RQ-01 and RQ-03: hundreds of thousands of users and millions of recipes, with links shared outside the app.
- Decision: Internal keys are `bigint GENERATED ALWAYS AS IDENTITY`. Users and recipes also get `public_id uuid DEFAULT uuidv7()`, which is time-ordered, so its unique index stays compact.
- Rejected: UUID primary keys on every table, because they double the size of every foreign key and index. Exposing sequential ids, because they are guessable.
- Consequences: APIs expose `public_id` only.

### DD-03 Rating totals maintained by a trigger
- Context: RQ-10: every recipe card shows an average rating.
- Decision: `recipes.rating_count` and `recipes.rating_sum` are updated by a trigger on `ratings`, and the application computes the average.
- Rejected: Computing `avg(score)` on every read, because 20 recipes per page would touch thousands of rating rows. A materialised view refreshed every hour, because users expect their own rating to show at once.
- Consequences: Each rating takes a row lock on its recipe; a very popular recipe could queue ratings. Revisit when one recipe exceeds 10 ratings per second.

### DD-04 Photos in object storage, keys in the database
- Context: RQ-07: the team is small and the database should stay lean.
- Decision: The database stores only the object key and the display order of each photo.
- Rejected: Photo bytes in `bytea` columns, because they would multiply backup size and slow recovery.
- Consequences: Erasing a recipe must also delete its files, which the nightly job does.

### DD-05 One database, no partitioning
- Context: RQ-03 and RQ-07: about 10 GB of table data in 3 years and a team of 2.
- Decision: Plain tables on one managed instance, with batch deletes for erasure.
- Rejected: Partitioning by id range or sharding, because 27 million rows in the largest index-heavy table is well within one server and partitions add migration work.
- Consequences: Revisit when a single table passes about 200 million rows or erasure batches run longer than 10 minutes.

## Assumptions

1. Recipes grow from 2,000,000 to about 3,000,000 and users from 300,000 to about 450,000 in 3 years (RQ-03).
2. Ingredient search must answer within 300 ms at the 95th percentile (RQ-04); the brief gives no target.
3. Peak load is about 40 searches per second, with 150 recipe page views per second (RQ-05).
4. Deleted accounts are erased within 30 days, as an assumed reading of the right to erasure (RQ-08).
5. RPO 5 minutes and RTO 4 hours, with 35 days of point-in-time recovery, are assumed for a managed service (RQ-09).
6. Ratings are whole stars from 1 to 5, and a user may change a rating later (RQ-10).
7. Row sizes are estimates from column types and are confirmed after a load test with real data.
8. The managed PostgreSQL service allows the `pg_trgm` extension.
9. Conflict: the brief wants search that forgives typos but forbids a separate search service. The design reads this as "good enough with `pg_trgm` and PostgreSQL full-text search", and Open question 2 asks the product owner to confirm.

## Open questions

1. Data protection officer: Does the GDPR apply to our users, and how fast must a deleted account be erased from the database and from backups? This affects RQ-08, AP-12 and DD-05.
2. Product owner: Is typo matching on a curated ingredient dictionary acceptable, or must authors be able to type any ingredient freely? This affects DD-01 and the `ingredients` table.
3. Tech lead: Should the database enforce recipe visibility with row-level security, or is the query builder in the Go service enough? This affects AP-06 and the `recipes` table.
4. Product owner: Should a user's ratings and follows stay visible after the account is deleted? This affects TX-05 and the `ratings` table.
