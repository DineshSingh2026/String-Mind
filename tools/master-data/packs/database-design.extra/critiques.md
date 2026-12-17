# database-design: Worked critiques: weak versus strong

Source: hue-mind-synthetic (original text synthesised from public documentation)
Licence: CC0-1.0 (synthetic-original)

# Worked database-design critiques

Each critique gives the brief, a weak excerpt of the kind small models produce, the defects in it, and a corrected strong excerpt. The excerpts are short on purpose: they show the failure and its fix, not a whole document.

---

## Critique 1. Recipebox recipe search

**Brief:** Build me the best database schema, indexing strategy and data-access patterns for my project Recipebox. We are a fictional cooking app. Users save recipes with ingredients, steps, tags and photos, and search by ingredient names with typos ("tomatos"), by tag and by cooking time. Users can follow each other and rate recipes. 300,000 users, 2 million recipes. We use PostgreSQL 18 and a Go backend. Team: 2 developers. Budget is tight, so we do not want a separate search service yet.

**Scope:** excerpt: Schema DDL; Access patterns and indexes

### Weak version

# Recipebox: Database Design
Brief: db-dev-06

## Schema DDL

The DDL runs as one transaction on an empty PostgreSQL 18 database. No extensions are needed: ingredient search uses a normal index on the lower-cased name. Photos live in object storage; the database keeps only their keys.

```sql
CREATE TABLE users (
  email         varchar(255) PRIMARY KEY,
  handle        varchar(30) NOT NULL UNIQUE,
  display_name  varchar(255) NOT NULL,
  created_at    timestamp NOT NULL DEFAULT now()
);

CREATE TABLE follows (
  follower_email  varchar(255) NOT NULL REFERENCES users (email) ON DELETE CASCADE ON UPDATE CASCADE,
  followee_email  varchar(255) NOT NULL REFERENCES users (email) ON DELETE CASCADE ON UPDATE CASCADE,
  created_at      timestamp NOT NULL DEFAULT now(),
  CONSTRAINT follows_pkey PRIMARY KEY (follower_email, followee_email)
);

CREATE TABLE recipes (
  id             bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  author_email   varchar(255) NOT NULL REFERENCES users (email) ON DELETE CASCADE ON UPDATE CASCADE,
  title          varchar(255) NOT NULL,
  description    varchar(255) NOT NULL DEFAULT '',
  prep_minutes   integer NOT NULL,
  cook_minutes   integer NOT NULL,
  total_minutes  integer GENERATED ALWAYS AS (prep_minutes + cook_minutes) STORED,
  servings       integer NOT NULL,
  visibility     varchar(20) NOT NULL DEFAULT 'public',
  created_at     timestamp NOT NULL DEFAULT now(),
  updated_at     timestamp NOT NULL DEFAULT now()
);
CREATE INDEX recipes_author_idx ON recipes (author_email, created_at DESC);
CREATE INDEX recipes_time_idx ON recipes (total_minutes);
CREATE INDEX recipes_created_idx ON recipes (created_at);

CREATE TABLE ingredients (
  id    bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name  varchar(255) NOT NULL UNIQUE
);
CREATE INDEX ingredients_name_lower_idx ON ingredients (lower(name));

CREATE TABLE recipe_ingredients (
  recipe_id      bigint NOT NULL REFERENCES recipes (id) ON DELETE CASCADE,
  position       integer NOT NULL,
  ingredient_id  bigint NOT NULL REFERENCES ingredients (id),
  quantity       numeric(8,2),
  unit           varchar(20),
  CONSTRAINT recipe_ingredients_pkey PRIMARY KEY (recipe_id, position)
);
CREATE INDEX recipe_ingredients_ingredient_idx ON recipe_ingredients (ingredient_id);

CREATE TABLE recipe_steps (
  recipe_id  bigint NOT NULL REFERENCES recipes (id) ON DELETE CASCADE,
  step_no    integer NOT NULL,
  body       text NOT NULL,
  CONSTRAINT recipe_steps_pkey PRIMARY KEY (recipe_id, step_no)
);

CREATE TABLE tags (
  id    bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  slug  varchar(255) NOT NULL,
  CONSTRAINT tags_slug_key UNIQUE (slug)
);

CREATE TABLE recipe_tags (
  recipe_id  bigint NOT NULL REFERENCES recipes (id) ON DELETE CASCADE,
  tag_id     bigint NOT NULL REFERENCES tags (id) ON DELETE CASCADE,
  CONSTRAINT recipe_tags_pkey PRIMARY KEY (recipe_id, tag_id)
);

CREATE TABLE recipe_photos (
  id           bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  recipe_id    bigint NOT NULL REFERENCES recipes (id) ON DELETE CASCADE,
  position     integer NOT NULL,
  storage_key  varchar(255) NOT NULL,
  CONSTRAINT recipe_photos_recipe_position_key UNIQUE (recipe_id, position)
);

CREATE TABLE ratings (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  recipe_id   bigint NOT NULL REFERENCES recipes (id) ON DELETE CASCADE,
  user_email  varchar(255) NOT NULL REFERENCES users (email) ON DELETE CASCADE ON UPDATE CASCADE,
  stars       smallint NOT NULL,
  created_at  timestamp NOT NULL DEFAULT now()
);
CREATE INDEX ratings_recipe_idx ON ratings (recipe_id);
```

## Access patterns and indexes

Frequencies and row counts are estimates at evening peak for 300,000 users and 2 million recipes.

| ID | Access pattern | Frequency | Query shape | Index | Est. rows touched |
|---|---|---|---|---|---|
| AP-01 | Match typed ingredient names, typos included ("tomatos") | 40 per second | `ingredients WHERE lower(name) ILIKE concat('%', lower($1), '%')` | `ingredients_name_lower_idx` | 10 |
| AP-02 | Recipes that use the matched ingredients | 40 per second | `recipe_ingredients WHERE ingredient_id = ANY($ids)`, joined to recipes, `LIMIT 50` | `recipe_ingredients_ingredient_idx`, `recipes_pkey` | 200 |
| AP-03 | Free-text search on title and description | 15 per second | `to_tsvector('english', concat_ws(' ', title, description)) @@ websearch_to_tsquery('english', $1) LIMIT 50` | `recipes_search_idx` | 50 |
| AP-04 | Browse by tag | 20 per second | `tags WHERE slug = $1`, then `recipe_tags WHERE tag_id = $2`, joined to recipes, `LIMIT 50` | `tags_slug_key`, `recipe_tags_pkey` | 50 |
| AP-05 | Filter by cooking time ("under 30 minutes") | 10 per second | `visibility = 'public' AND total_minutes <= $1 ORDER BY total_minutes LIMIT 50` | `recipes_time_idx` | 50 |
| AP-06 | Open a recipe page with ingredients, steps and photos | 150 per second | `recipes WHERE id = $1`, then each child table `WHERE recipe_id = $1` | `recipes_pkey`, `recipe_ingredients_pkey`, `recipe_steps_pkey`, `recipe_photos_recipe_position_key` | 30 |
| AP-07 | Home feed: newest recipes from people I follow | 30 per second | `follows WHERE follower_email = $1`, then `recipes WHERE author_email = ANY($2) ORDER BY created_at DESC LIMIT 50` | `follows_pkey`, `recipes_author_idx` | 1 |
| AP-08 | Rate a recipe | 5 per second | `INSERT INTO ratings (recipe_id, user_email, stars)`; average computed on read | `ratings_recipe_idx` | 1 |
| AP-09 | List a user's followers | 3 per second | `follows WHERE followee_email = $1 ORDER BY created_at DESC LIMIT 50` | `follows_pkey` | 50 |
| AP-10 | Show the average rating on a recipe page | 150 per second | `avg(stars) FROM ratings WHERE recipe_id = $1` | `ratings_recipe_idx` | 40 |

Notes on the choices:

- **Typo search uses the lower-case B-tree.** Indexing `lower(name)` lets the `ILIKE` search find "tomato" when a user types "tomatos", without adding an extension.
- **Tag browsing uses the primary key** of `recipe_tags`, which already contains `tag_id`.
- **The followers list uses `follows_pkey`,** which already contains `followee_email`.
- **Users are keyed by e-mail,** the identifier they sign in with, so no extra lookup is needed at sign-in.

### Defects

1. **users uses email (varchar) as the primary key, and follows, recipes and ratings reference it with ON UPDATE CASCADE.** E-mail addresses change; every change rewrites rows in four tables, and the key is wide in every foreign key and index. Fix: Use a bigint identity key plus a uuidv7 public_id; keep email as a column with a unique index on lower(email).
2. **created_at and updated_at use timestamp without time zone.** Instants become ambiguous across time zones and daylight-saving changes. Fix: Use timestamptz for every instant.
3. **Text columns use arbitrary varchar(255) limits (description is capped at 255 characters) and minutes, servings and visibility have no CHECK constraints.** Real recipe descriptions are truncated or rejected, while nonsense values such as negative cooking times or unknown visibility values are accepted. Fix: Use text with CHECK constraints on length and allowed values, and range CHECKs on minutes and servings.
4. **ratings has a surrogate id and no unique constraint on (recipe_id, user_email).** One user can rate the same recipe many times and skew the average. Fix: Make (recipe_id, user_id) the primary key and rate with INSERT ... ON CONFLICT DO UPDATE.
5. **ratings.stars has no CHECK, so 0, -3 or 500 are accepted.** The rating rule (1 to 5 stars) is not enforced in the database. Fix: Add CHECK (stars BETWEEN 1 AND 5).
6. **Typo search (AP-01) claims a B-tree on lower(name) serves ILIKE '%tomatos%' and finds 'tomato'.** A B-tree serves equality and left-anchored prefixes only; a leading wildcard forces a sequential scan, and ILIKE never matches a misspelling. Fix: Install pg_trgm, add a GIN gin_trgm_ops index on ingredients.name and query with the % similarity operator ordered by similarity().
7. **Tag browsing (AP-04) relies on recipe_tags_pkey (recipe_id, tag_id) to filter by tag_id.** A B-tree on (a, b) does not serve a filter on b alone, so every tag page scans recipe_tags. Fix: Add recipe_tags_tag_idx on (tag_id, recipe_id).
8. **Cascading foreign keys follows.followee_email, recipe_tags.tag_id and ratings.user_email have no index led by their columns; AP-09 claims follows_pkey serves the followers list.** Deleting a user or tag scans whole child tables, and the followers list scans follows because followee is the second key column. Fix: Add follows_followee_idx (followee_id, created_at DESC), recipe_tags_tag_idx and ratings_user_idx.
9. **AP-03 names recipes_search_idx, which the DDL never creates; there is no tsvector column either.** Free-text search has no index and the document promises one that does not exist. Fix: Add a STORED generated tsvector column search_doc with a GIN index recipes_search_doc_idx and name it in AP-03.
10. **recipes_created_idx on recipes (created_at) serves no access pattern.** An unexplained index slows every recipe write and uses space for nothing. Fix: Drop it; the feed uses recipes_author_idx (author_id, created_at DESC).
11. **AP-07 (home feed of 50 recipes from followed users) estimates 1 row touched.** The feed reads the follow list and up to 20 recipes per followee; an estimate of 1 hides the real cost. Fix: Estimate from the query shape: about 400 rows touched.

### Strong version

# Recipebox: Database Design
Brief: db-dev-06

## Schema DDL

The DDL runs as one transaction on an empty PostgreSQL 18 database. `pg_trgm` ships with PostgreSQL and gives typo-tolerant ingredient search without a separate search service. `uuidv7()` is new in PostgreSQL 18. Generated columns are written `STORED`, because PostgreSQL 18 makes virtual the default and a virtual column cannot be indexed. Photos live in object storage; the database keeps only their keys.

```sql
CREATE EXTENSION IF NOT EXISTS pg_trgm;

CREATE TABLE users (
  id            bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  public_id     uuid NOT NULL DEFAULT uuidv7(),
  handle        text NOT NULL CHECK (handle ~ '^[a-z0-9_]{3,30}$'),
  display_name  text NOT NULL CHECK (length(display_name) BETWEEN 1 AND 80),
  email         text NOT NULL CHECK (email LIKE '%_@_%'),
  created_at    timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT users_public_id_key UNIQUE (public_id),
  CONSTRAINT users_handle_key UNIQUE (handle)
);
CREATE UNIQUE INDEX users_email_lower_key ON users (lower(email));

CREATE TABLE follows (
  follower_id  bigint NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  followee_id  bigint NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  created_at   timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT follows_pkey PRIMARY KEY (follower_id, followee_id),
  CONSTRAINT follows_not_self CHECK (follower_id <> followee_id)
);
CREATE INDEX follows_followee_idx ON follows (followee_id, created_at DESC);

CREATE TABLE recipes (
  id             bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  public_id      uuid NOT NULL DEFAULT uuidv7(),
  author_id      bigint NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  title          text NOT NULL CHECK (length(title) BETWEEN 3 AND 200),
  description    text NOT NULL DEFAULT '' CHECK (length(description) <= 5000),
  prep_minutes   smallint NOT NULL CHECK (prep_minutes BETWEEN 0 AND 1440),
  cook_minutes   smallint NOT NULL CHECK (cook_minutes BETWEEN 0 AND 2880),
  total_minutes  integer GENERATED ALWAYS AS (prep_minutes::integer + cook_minutes::integer) STORED,
  servings       smallint NOT NULL CHECK (servings BETWEEN 1 AND 100),
  visibility     text NOT NULL DEFAULT 'public' CHECK (visibility IN ('public', 'followers', 'private')),
  rating_count   integer NOT NULL DEFAULT 0 CHECK (rating_count >= 0),
  rating_sum     integer NOT NULL DEFAULT 0 CHECK (rating_sum BETWEEN rating_count AND 5 * rating_count),
  search_doc     tsvector GENERATED ALWAYS AS (
                   setweight(to_tsvector('english', title), 'A') ||
                   setweight(to_tsvector('english', description), 'B')) STORED,
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT recipes_public_id_key UNIQUE (public_id)
);
CREATE INDEX recipes_author_idx ON recipes (author_id, created_at DESC);
CREATE INDEX recipes_public_time_idx ON recipes (total_minutes, id) WHERE visibility = 'public';
CREATE INDEX recipes_search_doc_idx ON recipes USING gin (search_doc);

CREATE TABLE ingredients (
  id    bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name  text NOT NULL CHECK (name = lower(btrim(name)) AND length(name) BETWEEN 2 AND 80),
  CONSTRAINT ingredients_name_key UNIQUE (name)
);
CREATE INDEX ingredients_name_trgm_idx ON ingredients USING gin (name gin_trgm_ops);

CREATE TABLE recipe_ingredients (
  recipe_id      bigint NOT NULL REFERENCES recipes (id) ON DELETE CASCADE,
  position       smallint NOT NULL CHECK (position BETWEEN 1 AND 100),
  ingredient_id  bigint NOT NULL REFERENCES ingredients (id) ON DELETE RESTRICT,
  quantity       numeric(8,2) CHECK (quantity > 0),
  unit           text CHECK (unit IN ('g', 'kg', 'ml', 'l', 'tsp', 'tbsp', 'cup', 'piece', 'pinch')),
  note           text CHECK (length(note) <= 200),
  CONSTRAINT recipe_ingredients_pkey PRIMARY KEY (recipe_id, position)
);
CREATE INDEX recipe_ingredients_ingredient_idx ON recipe_ingredients (ingredient_id, recipe_id);

CREATE TABLE recipe_steps (
  recipe_id  bigint NOT NULL REFERENCES recipes (id) ON DELETE CASCADE,
  step_no    smallint NOT NULL CHECK (step_no BETWEEN 1 AND 100),
  body       text NOT NULL CHECK (length(body) BETWEEN 1 AND 2000),
  CONSTRAINT recipe_steps_pkey PRIMARY KEY (recipe_id, step_no)
);

CREATE TABLE tags (
  id    bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  slug  text NOT NULL CHECK (slug ~ '^[a-z0-9-]{2,40}$'),
  CONSTRAINT tags_slug_key UNIQUE (slug)
);

CREATE TABLE recipe_tags (
  recipe_id  bigint NOT NULL REFERENCES recipes (id) ON DELETE CASCADE,
  tag_id     bigint NOT NULL REFERENCES tags (id) ON DELETE CASCADE,
  CONSTRAINT recipe_tags_pkey PRIMARY KEY (recipe_id, tag_id)
);
CREATE INDEX recipe_tags_tag_idx ON recipe_tags (tag_id, recipe_id);

CREATE TABLE recipe_photos (
  id           bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  recipe_id    bigint NOT NULL REFERENCES recipes (id) ON DELETE CASCADE,
  position     smallint NOT NULL CHECK (position BETWEEN 1 AND 20),
  storage_key  text NOT NULL CHECK (storage_key ~ '^photos/[0-9a-f-]{36}\.(jpg|webp)$'),
  width_px     integer NOT NULL CHECK (width_px > 0),
  height_px    integer NOT NULL CHECK (height_px > 0),
  CONSTRAINT recipe_photos_recipe_position_key UNIQUE (recipe_id, position)
);

CREATE TABLE ratings (
  recipe_id   bigint NOT NULL REFERENCES recipes (id) ON DELETE CASCADE,
  user_id     bigint NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  stars       smallint NOT NULL CHECK (stars BETWEEN 1 AND 5),
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT ratings_pkey PRIMARY KEY (recipe_id, user_id)
);
CREATE INDEX ratings_user_idx ON ratings (user_id, updated_at DESC);
```

## Access patterns and indexes

Frequencies and row counts are estimates at evening peak for 300,000 users and 2 million recipes (the brief's figures); they are confirmed with `pg_stat_statements` after launch.

| ID | Access pattern | Frequency | Query shape | Index | Est. rows touched |
|---|---|---|---|---|---|
| AP-01 | Match typed ingredient names, typos included ("tomatos") | 40 per second | `ingredients WHERE name % $1 ORDER BY similarity(name, $1) DESC LIMIT 10` | `ingredients_name_trgm_idx` | 10 |
| AP-02 | Recipes that use the matched ingredients | 40 per second | `recipe_ingredients WHERE ingredient_id = ANY($ids)`, joined to public recipes, `LIMIT 50` | `recipe_ingredients_ingredient_idx`, `recipes_pkey` | 200 |
| AP-03 | Free-text search on title and description | 15 per second | `search_doc @@ websearch_to_tsquery('english', $1) ORDER BY ts_rank(...) DESC LIMIT 50` | `recipes_search_doc_idx` | 500 |
| AP-04 | Browse by tag | 20 per second | `tags WHERE slug = $1`, then `recipe_tags WHERE tag_id = $2`, joined to recipes, `LIMIT 50` | `tags_slug_key`, `recipe_tags_tag_idx` | 50 |
| AP-05 | Filter by cooking time ("under 30 minutes") | 10 per second | `visibility = 'public' AND total_minutes <= $1 ORDER BY total_minutes, id LIMIT 50` | `recipes_public_time_idx` | 50 |
| AP-06 | Open a recipe page with ingredients, steps and photos | 150 per second | `recipes WHERE public_id = $1`, then each child table `WHERE recipe_id = $2` | `recipes_public_id_key`, `recipe_ingredients_pkey`, `recipe_steps_pkey`, `recipe_photos_recipe_position_key` | 30 |
| AP-07 | Home feed: newest recipes from people I follow | 30 per second | `follows WHERE follower_id = $1`, then per followee `recipes WHERE author_id = $2 ORDER BY created_at DESC LIMIT 20`, merged to 50 | `follows_pkey`, `recipes_author_idx` | 400 |
| AP-08 | Rate a recipe, or change my rating | 5 per second | `INSERT ... ON CONFLICT (recipe_id, user_id) DO UPDATE`, then update `rating_count` and `rating_sum` on the recipe row | `ratings_pkey`, `recipes_pkey` | 2 |
| AP-09 | List a user's followers | 3 per second | `follows WHERE followee_id = $1 ORDER BY created_at DESC LIMIT 50` | `follows_followee_idx` | 50 |
| AP-10 | "My ratings" page | 1 per second | `ratings WHERE user_id = $1 ORDER BY updated_at DESC LIMIT 20` | `ratings_user_idx` | 20 |
| AP-11 | Sign in by e-mail | 5 per second | `users WHERE lower(email) = lower($1)` | `users_email_lower_key` | 1 |
| AP-12 | Delete an account with its recipes | 20 per day | `DELETE FROM users WHERE id = $1`; cascades to follows, recipes, ratings and the recipes' children | `follows_pkey`, `follows_followee_idx`, `recipes_author_idx`, `ratings_user_idx`, `recipe_tags_pkey`, `recipe_tags_tag_idx` | 300 |

Notes on the choices:

- **Typo search needs trigrams, not a B-tree.** A B-tree on `lower(name)` serves equality and left-anchored prefixes only; it cannot find "tomato" from "tomatos". The GIN trigram index serves the `%` similarity operator and `ILIKE '%...%'`. Searching the small `ingredients` table (an estimated 30,000 names) first, then joining by id, keeps the trigram index tiny.
- **Column order follows equality, then range or sort.** `recipe_tags_tag_idx` leads with `tag_id` because AP-04 filters on the tag; the primary key `(recipe_id, tag_id)` cannot serve that filter. `recipes_public_time_idx` is partial on public recipes and ordered by the range column.
- **Every cascading foreign key has an index led by its columns,** so deleting a user or recipe (AP-12) does not scan child tables.
- **Ratings are one row per user and recipe,** enforced by `ratings_pkey`; `stars` is checked from 1 to 5.

---

## Critique 2. Parkwise move from MongoDB

**Brief:** Build me the best database schema, indexing strategy and data-access patterns for my project Parkwise. We are a fictional parking app company. Our MongoDB database stores car parks, spaces, bookings and payments as nested documents, and we keep having double bookings and reporting problems. We want to move to PostgreSQL 18 without stopping the service: the app must keep working during the move. 2,000 car parks, 90,000 spaces, 25 million bookings over 4 years. Team: 4 developers, no DBA. Deadline: 4 months.

**Scope:** excerpt: Transactions and concurrency; Migrations

### Weak version

# Parkwise: Database Design
Brief: db-dev-08

## Transactions and concurrency

Double bookings were the main reason for leaving MongoDB. In PostgreSQL they are prevented by running booking transactions at a stricter isolation level, so the availability check and the insert see a consistent snapshot.

| ID | Operation | Isolation | Locking or constraint | Retry |
|---|---|---|---|---|
| TX-01 | Book a specific space | Repeatable read | The app runs `SELECT count(*) FROM bookings WHERE space_id = $1 AND tstzrange(starts_at, ends_at) && $2 AND status <> 'cancelled'`; if the count is 0 it inserts the booking. Repeatable read guarantees no other booking appears between the check and the insert | None needed |
| TX-02 | Book "any space" in a car park | Repeatable read | Same check as TX-01 for each candidate space, then insert into the first free one | None needed |
| TX-03 | Take payment for a booking | Read committed | Insert a `payments` row, call the payment provider, then set the booking to `confirmed` | If the provider times out, call it again and insert a new payment row |
| TX-04 | Extend a booking's end time | Read committed | The app reads the booking, checks the new end time is free, and runs `UPDATE bookings SET ends_at = $2 WHERE id = $1`; Read committed ensures each statement sees committed data, so no update is lost | None |
| TX-05 | Apply a MongoDB change to PostgreSQL during the move | Read committed | The dual-write code upserts by `legacy_mongo_id`; the last write to arrive wins | None |
| TX-06 | Monthly revenue report | Snapshot | Read-only query on the primary | Rerun on failure |

Why these hold:

- **Repeatable read makes the check-then-insert atomic.** Both bookings work from the same snapshot, so the second one cannot slip in.
- **Read committed is enough for updates,** because a statement never reads uncommitted data.

## Migrations

Schema changes ship as Liquibase changelogs; Liquibase Community is open source under Apache-2.0, so there is no licence cost. Changes are reviewed in pull requests. Large changes run at 02:00, when traffic is lowest, so locks are not a concern.

- Indexes are created with a normal `CREATE INDEX`. PostgreSQL builds indexes in the background, so writes continue while the index builds.
- New columns can have any default. For example, adding `public_ref uuid NOT NULL DEFAULT gen_random_uuid()` to `bookings` is a metadata-only change and is instant on PostgreSQL 11 and later.
- The double-booking constraint is added `NOT VALID`, so legacy overlaps from MongoDB are tolerated while new bookings are checked.

Moving from MongoDB without stopping the service uses dual writes: from the release in week 6, every request handler writes to MongoDB and then to PostgreSQL in the same request. If the PostgreSQL write fails, the error is logged and the request still succeeds.

| ID | Change | Steps | Lock risk | Rollback |
|---|---|---|---|---|
| MG-01 | Create the PostgreSQL schema | Liquibase changelog 1 creates tables, constraints and indexes | None: tables are empty | Drop the database |
| MG-02 | Start dual writes | Release the handlers that write to both databases | None | Release the previous version |
| MG-03 | Backfill 25 million historical bookings | One `INSERT ... SELECT` from a staging table loaded with `mongoexport` output, run at 02:00 | Holds locks on `bookings` for the length of the insert, about 40 minutes (estimate) | Truncate `bookings` |
| MG-04 | Add `bookings_space_no_overlap` | `ALTER TABLE bookings ADD CONSTRAINT bookings_space_no_overlap EXCLUDE USING gist (...) NOT VALID` | None, because existing rows are not checked | Drop the constraint |
| MG-05 | Switch reads and writes to PostgreSQL | One release moves all car parks at once and stops writing to MongoDB | None | Not possible after this point: MongoDB stops receiving writes |
| MG-06 | Add `payments.booking_id` foreign key | `ALTER TABLE payments ADD CONSTRAINT ... FOREIGN KEY (booking_id) REFERENCES bookings (id)` | Short | Drop the constraint |

MongoDB is switched off one week after MG-05.

### Defects

1. **TX-01 and TX-02 claim Repeatable read makes a SELECT check followed by an INSERT safe against double booking.** Under Repeatable read neither transaction sees the other's uncommitted insert, so both pass the check and both insert: the exact double booking the move is meant to fix. Fix: Add a partial exclusion constraint on (space_id, tstzrange(starts_at, ends_at)) WHERE status <> 'cancelled' and handle SQLSTATE 23P01 at Read committed.
2. **TX-03 takes payments without an idempotency key and, on a provider timeout, calls the provider again and inserts a new payment row.** A timed-out but successful charge is taken twice. Fix: Store a unique idempotency_key on payments, send the same key to the provider on every retry, and confirm the booking with a conditional UPDATE.
3. **TX-04 extends a booking with read, check, then a plain UPDATE, claiming Read committed prevents lost updates.** Read committed does not prevent lost updates: two concurrent extensions both succeed and the later silently overwrites the earlier. Fix: Use an optimistic version column (WHERE id = $1 AND version = $2) and let the exclusion constraint check the new range.
4. **TX-05 sync applies change events with 'the last write to arrive wins'.** Events can arrive out of order or be replayed, so an older state can overwrite a newer one. Fix: Upsert by legacy_mongo_id only when the event's source version is newer, and save the resume token in the same transaction.
5. **TX-06 gives the isolation level as 'Snapshot' and runs the report on the primary.** Snapshot is not a PostgreSQL isolation level name; the report also loads the primary during peak use. Fix: Use Repeatable read on the reporting replica.
6. **States Liquibase Community is open source under Apache-2.0.** Liquibase Community is now under the Functional Source License, so the licence claim is wrong. Fix: Use Flyway (open-source edition, Apache-2.0) or state Liquibase's licence correctly.
7. **Claims a normal CREATE INDEX builds in the background and does not block writes.** Plain CREATE INDEX blocks writes to the table for the whole build. Fix: Use CREATE INDEX CONCURRENTLY outside a transaction and check indisvalid afterwards.
8. **MG-04 adds the exclusion constraint NOT VALID to tolerate legacy overlaps.** PostgreSQL allows NOT VALID only for CHECK and foreign-key constraints; the statement fails. Fix: Resolve legacy overlaps first, then add the constraint while only the sync worker writes to PostgreSQL.
9. **Claims ADD COLUMN ... DEFAULT gen_random_uuid() is a metadata-only, instant change.** A volatile default forces a full table rewrite under an exclusive lock. Fix: Add the column nullable, backfill in batches, then add NOT NULL via a validated CHECK.
10. **Uses dual writes inside request handlers that ignore PostgreSQL failures, with no reconciliation, and a one-shot cutover with no rollback.** The two databases drift silently and a bad cutover cannot be undone. Fix: Use one change-stream sync worker, reconcile counts and checksums, move car parks by feature flag, and keep a reverse sync for 4 weeks.
11. **No lock_timeout; large changes run at 02:00 'so locks are not a concern', and the backfill is one 40-minute INSERT ... SELECT.** The brief requires the service to keep working; a long lock or a queued ALTER blocks bookings even at night. Fix: Set lock_timeout on every migration and backfill in batches of 10,000 by _id range.

### Strong version

# Parkwise: Database Design
Brief: db-dev-08

## Transactions and concurrency

The application uses PostgreSQL's default isolation, Read committed. Double bookings, the main reason for leaving MongoDB, are made impossible by a constraint rather than by application checks or a higher isolation level: two transactions that both "see" a free space can both try to insert, and only the constraint stops the second one.

| ID | Operation | Isolation | Locking or constraint | Retry |
|---|---|---|---|---|
| TX-01 | Book a specific space | Read committed | Exclusion constraint `bookings_space_no_overlap` on `(space_id WITH =, tstzrange(starts_at, ends_at, '[)') WITH &&) WHERE (status <> 'cancelled')` rejects an overlap with SQLSTATE 23P01; `UNIQUE (customer_id, idempotency_key)` makes a repeated request return the first booking | No blind retry on 23P01: the app offers the next free space. On 23505 for the idempotency key it returns the existing booking |
| TX-02 | Book "any space" in a car park | Read committed | The app reads up to 5 candidate spaces from the availability query and tries to insert for each in turn, each in its own savepoint; the exclusion constraint decides | Up to 5 candidates, then "car park full" |
| TX-03 | Take payment for a booking | Read committed | `payments.idempotency_key` is UNIQUE and is also sent to the payment provider, so a retried request after a timeout cannot charge twice; the booking moves from `held` to `confirmed` with a conditional UPDATE `WHERE status = 'held'` | Retry the provider call with the same key up to 3 times with backoff; zero rows updated means the hold expired and the payment is refunded |
| TX-04 | Extend a booking's end time | Read committed | One UPDATE sets `ends_at = $new, version = version + 1 WHERE id = $1 AND version = $2`; the exclusion constraint checks the new range against other bookings | Zero rows updated: reload and ask the user again. 23P01: the space is taken later, so the extension is refused |
| TX-05 | Apply a MongoDB change event to PostgreSQL during the move (sync worker) | Read committed | Upsert keyed by `legacy_mongo_id` (UNIQUE), applied only when the event's source version is newer: `ON CONFLICT (legacy_mongo_id) DO UPDATE ... WHERE bookings.source_version < EXCLUDED.source_version`; the resume token is saved in the same transaction | Replays from the last saved resume token after a crash; reapplying an event is harmless |
| TX-06 | Monthly revenue report | Repeatable read | Read-only snapshot on the reporting replica, so totals across `payments` and `refunds` agree with each other | Rerun on failure; it takes no locks on the primary |

Why these hold:

- **The constraint covers every write path.** During the move, rows arrive from the app, the sync worker and the backfill. A check in application code would cover only one of them.
- **Lost updates are prevented by the version column (TX-04) and conditional status updates (TX-03).** Read committed alone does not prevent them: two plain read-then-write sequences can both succeed and the second silently overwrites the first.
- **Repeatable read is not used for booking.** It would not stop two inserts for the same space, because neither transaction sees the other's uncommitted row; only Serializable or a constraint would, and Serializable would add retries on every conflict.

## Migrations

Schema changes ship as Flyway versioned SQL migrations (the open-source edition, Apache-2.0), reviewed in pull requests and applied by the deployment pipeline. CI runs every migration against a copy of production structure and lints it with squawk. With 4 developers and no DBA, the rules are mechanical:

- Every migration starts with `SET lock_timeout = '3s'`, so a migration that cannot get its lock fails fast instead of queueing behind a long query and blocking bookings.
- Indexes on tables that already hold data are built with `CREATE INDEX CONCURRENTLY` in a Flyway migration that is not run in a transaction (Flyway supports this per script).
- New foreign keys and CHECK constraints are added `NOT VALID`, then validated in a later migration; `VALIDATE CONSTRAINT` takes a lock that still allows reads and writes.
- New columns are nullable or have a constant default, which needs no table rewrite. A volatile default such as `gen_random_uuid()` would rewrite the table, so such columns are filled by batched backfills instead.
- Exclusion constraints cannot be added `NOT VALID`, so the booking constraint is created before the table takes live writes (MG-04).

Moving from MongoDB without stopping the service follows the steps below. MongoDB stays the system of record until MG-05; a single sync worker, not dual writes in request handlers, copies changes, so a failed write in one database cannot leave the two silently different.

| ID | Change | Steps | Lock risk | Rollback |
|---|---|---|---|---|
| MG-01 | Create the PostgreSQL schema | Flyway V1 creates tables, constraints and indexes on an empty database | None: tables are empty | Drop the database; MongoDB is untouched |
| MG-02 | Start change capture | The sync worker reads MongoDB change streams and applies events with TX-05; it stores the resume token in `sync_checkpoints` | None on MongoDB; PostgreSQL takes row locks only | Stop the worker |
| MG-03 | Backfill 25 million historical bookings | Copy by `_id` ranges in batches of 10,000, each batch in its own transaction with a short pause; the same upsert as TX-05 makes overlap with live events safe. Then compare counts and per-day checksums of amounts per car park | Low: short row locks per batch | Truncate and rerun the backfill |
| MG-04 | Resolve legacy double bookings, then add `bookings_space_no_overlap` | A report lists overlapping legacy bookings; each is marked `status = 'cancelled'` or moved to another space after review by operations; then `ALTER TABLE bookings ADD CONSTRAINT ... EXCLUDE USING gist` | The constraint build holds an exclusive lock on `bookings` for its duration, but the app still reads and writes MongoDB at this stage and only the sync worker writes here; it pauses and resumes from its token | Drop the constraint |
| MG-05 | Switch reads, then writes, to PostgreSQL | Feature flags per car park move reads first, then writes; a reverse sync copies PostgreSQL changes back to MongoDB for 4 weeks | None in the database; risk is in application flags | Flip the flag back; MongoDB is still current through the reverse sync |
| MG-06 | Enforce `payments.booking_id` foreign key | `ADD CONSTRAINT ... FOREIGN KEY ... NOT VALID`; next release `VALIDATE CONSTRAINT` | Low: validation allows reads and writes | Drop the constraint |

Each step is reversible until MongoDB is retired, which happens only after 4 weeks with no differences reported by the nightly reconciliation job.

---

## Critique 3. Quizzly live quiz leaderboards

**Brief:** Build me the best database schema, indexing strategy and data-access patterns for my project Quizzly. We are a fictional live quiz game. Up to 50,000 players join a quiz show at the same time, answer 15 questions, and see a live leaderboard and their rank after each question. Season leaderboards cover 3 months. We use PostgreSQL 18 and Redis is available. Team: 3 developers.

**Scope:** excerpt: Context and requirements; Design decisions

### Weak version

# Quizzly: Database Design
Brief: db-dev-10

## Context and requirements

Quizzly is a fictional live quiz game. Up to 100,000 players join a quiz show at the same time, answer 15 questions, and see a live leaderboard and their rank after each question. Season leaderboards cover each calendar quarter. The team uses PostgreSQL 18, and Redis is available. The busiest moment is the few seconds after a question opens, when almost every player answers at once, followed by the moment the question closes, when every player wants to see the new leaderboard and their own position in it.

| ID | Requirement | Value | Source |
|---|---|---|---|
| RQ-01 | Concurrent players in one show | 100,000 | Brief |
| RQ-02 | Questions per show | 15 | Brief |
| RQ-03 | Answer write rate | 5,000 answers per second | Brief |
| RQ-04 | Leaderboard and rank after each question | Top 100 and the player's own rank shown after each question | Brief |
| RQ-05 | Rank latency | Fast enough that players do not notice | Estimate |
| RQ-06 | Season leaderboard | One calendar quarter, 1 January to 31 March and so on | Brief |
| RQ-07 | Engine and tools | PostgreSQL 18 as the database, Redis available | Brief |
| RQ-08 | Show schedule | 2 shows a day | Industry norm |

## Design decisions

### DD-01 Redis sorted sets for live ranks
- Context: RQ-01, RQ-04 and RQ-05: after each question every player asks for their rank.
- Decision: Each show has a Redis sorted set. The game server applies `ZINCRBY` for each scored answer. `ZREVRANK` gives a player's rank and `ZREVRANGE ... 0 99 WITHSCORES` the top 100.
- Rejected: Ranking in PostgreSQL with a B-tree on `(show_id, score)`, because a B-tree index can only be read in ascending order, so every `ORDER BY score DESC` query must sort all players in memory.
- Consequences: Redis becomes a critical part of the game. Leaderboard reads never touch PostgreSQL during a show, which keeps the database free for other work such as sign-ups and the shop.

### DD-02 Answers stored only in Redis
- Context: Players answer at the same moment, so writes must be very fast.
- Decision: Answers are written to a Redis Stream per show and never copied to PostgreSQL. Redis append-only file persistence guarantees that no acknowledged write is lost, so PostgreSQL is not needed for answers.
- Rejected: Writing answers to PostgreSQL, because PostgreSQL cannot handle thousands of inserts per second.
- Consequences: Answers cannot be joined to players in SQL; reports read the stream.

### DD-03 Tie-breaks by answer time
- Context: RQ-04: many players reach the same points.
- Decision: The sorted-set score is `points * 10000000 - total_answer_ms`, so faster players rank higher among equal points.
- Consequences: Readers decode points from the score.

### DD-04 Season standings in Cassandra
- Context: RQ-06: a season holds many shows and the leaderboard must scale.
- Decision: Run a new Apache Cassandra cluster fed by Apache Kafka. Each show's final scores are published to a Kafka topic and a consumer adds them to a Cassandra counter table per season and player. The season top 100 is read from Cassandra.
- Rejected: Keeping season scores in PostgreSQL, because relational databases do not scale to leaderboards.
- Consequences: The team operates Kafka and Cassandra in addition to PostgreSQL and Redis.

### DD-05 Delete old answers nightly
- Context: RQ-03: answers grow quickly.
- Decision: A nightly job deletes answers older than 13 months.
- Rejected: Keeping answers forever, because storage grows without limit.
- Consequences: The job runs at 03:00, when no show is live, and logs how many answers it removed.

### Defects

1. **Concurrent players stated as 100,000.** The brief says up to 50,000; capacity planning is based on a wrong number. Fix: Use 50,000 unchanged.
2. **RQ-03 states 5,000 answers per second with Source Brief.** The brief gives no answer rate; a derived figure presented as given cannot be challenged. Fix: Derive it from a numbered assumption about the answer window and source it to that assumption.
3. **RQ-05 value is 'Fast enough that players do not notice' with Source 'Estimate'.** The value is not checkable and the source is not Brief or a numbered assumption. Fix: Give a number (within 2 seconds of question close, p95) sourced to a numbered assumption.
4. **RQ-08 has Source 'Industry norm'.** Sources must be the brief or a numbered assumption so they can be traced and confirmed. Fix: Source it to a numbered assumption.
5. **No retention or durability requirement, yet DD-05 deletes answers after 13 months.** Retention and recovery are not stated, so the DD has no requirement to tie to. Fix: Add requirements for durability and retention, each sourced to an assumption.
6. **Season leaderboards are stated as calendar quarters with Source Brief.** The brief says 'cover 3 months', which could be a rolling window; the ambiguity is hidden instead of named. Fix: Keep the brief's wording, state the chosen reading as an assumption and add a design decision explaining it.
7. **DD-01 rejects a PostgreSQL B-tree because it 'can only be read in ascending order'.** B-tree indexes can be scanned backward, so ORDER BY score DESC uses them; the real cost is computing each player's rank. Fix: Reject PostgreSQL ranking for the cost of 50,000 rank counts per question.
8. **DD-02 Context names no RQ ID.** The decision cannot be traced to a requirement. Fix: Cite RQ-03 and the durability and fairness requirements.
9. **DD-02 stores answers only in Redis and claims AOF guarantees no acknowledged write is lost; it also says PostgreSQL cannot handle thousands of inserts per second.** With appendfsync everysec Redis can lose about a second of writes; batched multi-row inserts in PostgreSQL handle this rate. Fix: Write answers to PostgreSQL in 250 ms batches with a unique key, acknowledge after commit, and treat Redis as derived.
10. **DD-03 has no Rejected bullet.** Every design decision must show the alternative considered and why it lost. Fix: Add Rejected: sorting ties in the application.
11. **DD-04 adds Apache Kafka and Apache Cassandra for season standings.** The brief fixes PostgreSQL 18 with Redis and a team of 3; two more clusters to run ignore those constraints. Fix: Keep a season_scores summary table in PostgreSQL updated at show end, with a Redis sorted set for ranks.

### Strong version

# Quizzly: Database Design
Brief: db-dev-10

## Context and requirements

Quizzly is a fictional live quiz game. Up to 50,000 players join a quiz show at the same time, answer 15 questions, and see a live leaderboard and their own rank after each question. Season leaderboards cover 3 months. The team of 3 developers uses PostgreSQL 18, and Redis is available. The brief gives no answer window, latency target, show schedule or retention period, so those values below are numbered assumptions. "Cover 3 months" could mean calendar quarters or a rolling 90 days; this design reads it as calendar quarters (Assumption 7) and asks the product owner to confirm.

| ID | Requirement | Value | Source |
|---|---|---|---|
| RQ-01 | Concurrent players in one show | 50,000 | Brief |
| RQ-02 | Questions per show | 15 | Brief |
| RQ-03 | Answer write burst | 50,000 answers in a 10-second answer window: 5,000 per second on average, bursts to 15,000 per second | Assumption 1 |
| RQ-04 | Leaderboard and rank after each question | Top 100 and the player's own rank shown after each of the 15 questions | Brief |
| RQ-05 | Rank latency | Leaderboard and own rank available within 2 seconds of the question closing, p95 | Assumption 2 |
| RQ-06 | Season leaderboard | Covers 3 months of shows | Brief |
| RQ-07 | Engine, tools and team | PostgreSQL 18 as the database, Redis available, 3 developers | Brief |
| RQ-08 | Show schedule | 2 shows a day, about 180 shows per season | Assumption 3 |
| RQ-09 | Durability | An answer acknowledged to the player is never lost; Redis can be rebuilt from PostgreSQL within 60 seconds | Assumption 4 |
| RQ-10 | Retention | Individual answers kept 13 months; show results and season standings kept 5 years | Assumption 5 |
| RQ-11 | Fairness | One answer per player per question; answer time measured by the server clock | Assumption 6 |
| RQ-12 | Season boundary | A season starts on 1 January, 1 April, 1 July or 1 October and ends the day before the next | Assumption 7 |

## Design decisions

### DD-01 Redis sorted sets for live ranks, PostgreSQL as the system of record
- Context: RQ-01, RQ-04 and RQ-05: after each question up to 50,000 players ask for their rank within 2 seconds.
- Decision: Each show has a Redis sorted set. After an answer batch commits in PostgreSQL, the game server applies `ZINCRBY` for each scored player. `ZREVRANK` gives a player's rank and `ZREVRANGE ... 0 99 WITHSCORES` the top 100; both run in logarithmic time in the set size. PostgreSQL keeps answers and per-show totals.
- Rejected: Ranking in PostgreSQL with a B-tree on `(show_id, score)`. The top 100 is cheap, but each player's rank means counting the entries above them, so 50,000 rank requests touch on the order of a billion index entries per question (an estimate), which misses RQ-05.
- Consequences: Redis holds only derived data. If it restarts, the sets are rebuilt from PostgreSQL (DD-04), meeting RQ-09.

### DD-02 Batched answer inserts with a unique key
- Context: RQ-03, RQ-09 and RQ-11: bursts to 15,000 answers per second, no acknowledged answer lost, one answer per player per question.
- Decision: Game servers buffer answers for 250 ms and write each buffer with one multi-row `INSERT ... ON CONFLICT (show_date, show_id, question_no, player_id) DO NOTHING`. The player is acknowledged after the commit. The server stamps `answered_at` with its own clock.
- Rejected: One transaction per answer, because each commit waits for a WAL flush and 15,000 commits per second leaves no headroom. Redis as the only store of answers, because with `appendfsync everysec` Redis can lose about one second of writes on a crash, which breaks RQ-09.
- Consequences: Acknowledgement takes up to about 300 ms (estimate). A double tap is ignored by the unique key. The game servers own one write path, which 3 developers can test.

### DD-03 Tie-breaks encoded in the score
- Context: RQ-04 and RQ-11: many players reach the same points; faster correct answers should rank higher.
- Decision: The sorted-set score is `points * 10000000 - total_answer_ms`, capped so it stays below 2^53 and is exact as a Redis double. Players equal on both are ordered by member, which the rules page states.
- Rejected: Sorting ties in the application after reading from Redis, because own-rank requests would then need the whole tied group.
- Consequences: Readers decode points as `ceil(score / 10000000)`, which is exact because total answer time stays far below 10,000,000 ms (15 answers of at most 10 seconds); the PostgreSQL totals keep points and time in separate columns.

### DD-04 Season standings as a summary table updated at the end of each show
- Context: RQ-06 and RQ-08: a season holds about 180 shows; summing answers on every request would read up to 135 million answer rows (50,000 players x 15 answers x 180 shows, an upper estimate).
- Decision: When a show ends, one transaction upserts `season_scores (season_id, player_id)` adding the show's points, then the season sorted set in Redis is updated from those rows. Show totals are also the source for rebuilding a show's set.
- Rejected: A materialised view refreshed after each show, because a full refresh recomputes the whole season each time. Summing answers on read, for the cost above.
- Consequences: Season ranks change only at the end of a show, which matches how the game presents them.

### DD-05 Fixed calendar quarters as seasons
- Context: RQ-06 and RQ-12: the brief's "3 months" is ambiguous.
- Decision: A `seasons` row holds a start and end date per quarter; each show belongs to exactly one season by its start time.
- Rejected: A rolling 90-day window, because every player's score would change daily without playing, ranks would be hard to explain, and standings would be recomputed nightly from answers.
- Consequences: If the product owner chooses rolling windows, DD-04 changes to daily per-show totals summed over the window.

### DD-06 Monthly partitions for answers
- Context: RQ-03 and RQ-10: about 2 billion answer rows a year at the assumed schedule (an estimate), kept 13 months.
- Decision: `answers` is range-partitioned by `show_date` (the show's calendar date, copied into each answer), one partition per month; expiry detaches and drops the oldest partition. The unique key starts with `show_date`, because PostgreSQL requires partition key columns in unique constraints on partitioned tables; since every retry of an answer carries the same show date, the key still catches duplicates.
- Rejected: Batched deletes, because deleting 160 million rows a month (estimate) creates heavy WAL and vacuum work for a 3-person team.
- Consequences: A job creates next month's partition in advance; plain PostgreSQL 18 with no extra extensions.

---

## Critique 4. Bookcase offline lending app

**Brief:** Build me the best database schema, indexing strategy and data-access patterns for my project Bookcase. We are a fictional app for small community libraries and book clubs. Volunteers use a tablet app that must work offline for days and then sync with our server. They record books, copies, members, loans, returns and holds. Each library has under 20,000 books. On the tablet we use SQLite 3.45; the server is PostgreSQL 18. Team: 2 developers.

**Scope:** excerpt: Schema DDL; Transactions and concurrency

### Weak version

# Bookcase: Database Design
Brief: db-dev-12

## Schema DDL

This is the tablet database, SQLite 3.45 as the brief states. The server schema on PostgreSQL 18 mirrors it. Choices for working offline:

- **Keys are integers with `AUTOINCREMENT`,** which are small and fast; the server stores the same ids, so rows match up when a tablet syncs.
- **Times are stored as `DATETIME` text in the library's local time** (`YYYY-MM-DD HH:MM`), which is what volunteers see on screen, so no conversion is needed.
- **Foreign keys are declared on every reference,** so SQLite rejects a loan for a copy that does not exist.
- **Deleted rows are removed with `DELETE`,** which keeps the tablet database small.

```sql
-- engine: sqlite
CREATE TABLE books (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  isbn        VARCHAR(13),
  title       VARCHAR(255) NOT NULL,
  author      VARCHAR(255),
  updated_at  DATETIME NOT NULL
);
CREATE INDEX books_title_idx ON books (title);

CREATE TABLE copies (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  book_id     INTEGER NOT NULL REFERENCES books (id),
  barcode     VARCHAR(40) NOT NULL UNIQUE,
  condition   VARCHAR(20) NOT NULL DEFAULT 'good',
  updated_at  DATETIME NOT NULL
);
CREATE INDEX copies_book_idx ON copies (book_id);

CREATE TABLE members (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  card_number  VARCHAR(20) NOT NULL UNIQUE,
  name         VARCHAR(255) NOT NULL,
  phone        VARCHAR(30),
  updated_at   DATETIME NOT NULL
);

CREATE TABLE loans (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  copy_id      INTEGER NOT NULL REFERENCES copies (id),
  member_id    INTEGER NOT NULL REFERENCES members (id),
  loaned_at    DATETIME NOT NULL,
  due_on       DATE NOT NULL,
  returned_at  DATETIME,
  status       VARCHAR(20) NOT NULL DEFAULT 'open',
  updated_at   DATETIME NOT NULL
);
CREATE INDEX loans_copy_idx ON loans (copy_id);
CREATE INDEX loans_due_member_idx ON loans (due_on, member_id);

CREATE TABLE holds (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  book_id     INTEGER NOT NULL REFERENCES books (id),
  member_id   INTEGER NOT NULL REFERENCES members (id),
  placed_at   DATETIME NOT NULL,
  status      VARCHAR(20) NOT NULL DEFAULT 'waiting',
  updated_at  DATETIME NOT NULL
);
CREATE INDEX holds_book_idx ON holds (book_id, placed_at);

CREATE TABLE sync_state (
  key    VARCHAR(50) PRIMARY KEY,
  value  TEXT
);
```

The tablet finds what changed since the last sync with `updated_at > last_sync_at` on each table.

## Transactions and concurrency

SQLite has a single writer, so concurrency problems on the tablet are rare. On the server, PostgreSQL 18 applies whatever tablets send.

| ID | Operation | Isolation | Locking or constraint | Retry |
|---|---|---|---|---|
| TX-01 | Lend a copy on the tablet | Read uncommitted | `BEGIN` (deferred); read the copy's open loans; if none, insert the loan. SQLite's default Read uncommitted mode is fast, and a deferred transaction takes the write lock automatically when needed | None needed |
| TX-02 | Return a copy | Read uncommitted | `UPDATE loans SET returned_at = ?, status = 'returned' WHERE id = ?` | None |
| TX-03 | Place a hold | Read uncommitted | Insert the hold; duplicates are tidied up by volunteers | None |
| TX-04 | Push changes to the server | Read committed | The tablet sends every row with `updated_at` after the last sync; the server inserts new ids and updates existing ones | If the request times out, the tablet sends the same rows again |
| TX-05 | Pull changes from the server | Read committed | The tablet downloads changed rows and overwrites its local copies, then saves `last_sync_at` | Rerun the pull |
| TX-06 | Resolve a conflict on the server | Read committed | Last write wins: the row with the latest `updated_at` from the tablet's clock replaces the other, for loans as for every other table | None |

Notes:

- **Conflicts are rare** because each library usually has one tablet; last write wins keeps the rules simple.
- **Foreign keys protect loans** from pointing at deleted copies or members.

### Defects

1. **Primary keys are INTEGER AUTOINCREMENT generated on each tablet and stored unchanged on the server.** Two tablets working offline create the same ids, so syncing overwrites or rejects other libraries' rows. Fix: Use UUIDv7 text keys generated on the device.
2. **Instants are stored as DATETIME text in local time without a zone.** Times cannot be compared across devices or daylight-saving changes, and SQLite has no time-zone-aware type to save them. Fix: Store UTC epoch milliseconds as INTEGER and keep due dates as YYYY-MM-DD text.
3. **Tables are not STRICT, use VARCHAR(n)/DATETIME declarations and have no CHECK on status and condition values.** SQLite type affinity accepts any value and ignores VARCHAR lengths, so bad data syncs to the server. Fix: Declare STRICT tables (SQLite 3.37+) with CHECK constraints on enumerated values.
4. **Nothing prevents two open loans of the same copy.** A copy can be lent twice on one tablet. Fix: Add the partial unique index loans_one_open_per_copy ON loans (copy_id) WHERE status = 'open'.
5. **Claims SQLite rejects bad references because foreign keys are declared.** SQLite enforces foreign keys only when each connection runs PRAGMA foreign_keys = ON; by default they are ignored. Fix: Set PRAGMA foreign_keys = ON (with WAL and busy_timeout) in the connection factory.
6. **Deletions are hard DELETEs and change detection is updated_at > last_sync_at; there is no outbox or tombstone.** Deletes never reach the server, and clock-based change detection misses edits made with a skewed clock. Fix: Add deleted/dirty/server_version columns and a sync_outbox table written in the same transaction as each change.
7. **loans_due_member_idx is (due_on, member_id) for a member's loans.** With the range column first, the index does not serve an equality filter on member_id. Fix: Index (member_id, due_on) WHERE status = 'open'.
8. **TX-01 to TX-03 claim SQLite defaults to Read uncommitted.** SQLite transactions are serializable; read-uncommitted applies only to shared-cache connections that opt in. Fix: State Serializable for tablet transactions.
9. **TX-01 uses a deferred BEGIN, reads, then writes, claiming the write lock is taken automatically.** Upgrading a deferred read transaction to write can fail with SQLITE_BUSY when another writer is active, and busy_timeout does not help. Fix: Use BEGIN IMMEDIATE for every write transaction with a busy_timeout.
10. **TX-04 resends rows after a timeout with no idempotency key.** If the first push was applied, the resend duplicates loans and holds on the server. Fix: Send a unique change_id per outbox row and record applied change ids on the server.
11. **TX-06 resolves conflicts by last write wins using the tablet clock, for loans too.** Tablet clocks drift, and overwriting a loan erases a real lending of a physical copy. Fix: Order by server_version and receipt; keep the earlier open loan and flag the other as conflict for review.

### Strong version

# Bookcase: Database Design
Brief: db-dev-12

## Schema DDL

This is the tablet database, SQLite 3.45 as the brief states. The server schema on PostgreSQL 18 mirrors it with `uuid` and `timestamptz` columns. Choices for working offline for days:

- **Keys are UUIDv7 strings created on the tablet,** so two tablets never generate the same key and rows keep their identity when they reach the server. Integer `AUTOINCREMENT` keys would collide across tablets.
- **Instants are UTC milliseconds since the Unix epoch** (`INTEGER`), because SQLite has no time-zone-aware type; the app converts to local time only for display. Due dates are calendar dates as `TEXT` in `YYYY-MM-DD`.
- **Tables are `STRICT`** (available since SQLite 3.37), so a value of the wrong type is rejected instead of silently stored.
- **Every synced row carries `server_version`, `dirty` and `deleted`.** Deletions are tombstones until the server confirms them, so they sync like any other change.
- **Foreign keys are enforced only when the connection runs `PRAGMA foreign_keys = ON`;** SQLite leaves them off by default, so the app's connection factory sets it on every connection, together with `PRAGMA journal_mode = WAL` and `PRAGMA busy_timeout = 5000`.

```sql
-- engine: sqlite
PRAGMA foreign_keys = ON;

CREATE TABLE books (
  id              TEXT PRIMARY KEY CHECK (length(id) = 36),
  library_id      TEXT NOT NULL CHECK (length(library_id) = 36),
  isbn            TEXT CHECK (isbn IS NULL OR length(isbn) IN (10, 13)),
  title           TEXT NOT NULL CHECK (length(title) BETWEEN 1 AND 300),
  author          TEXT NOT NULL DEFAULT '' CHECK (length(author) <= 200),
  server_version  INTEGER NOT NULL DEFAULT 0 CHECK (server_version >= 0),
  dirty           INTEGER NOT NULL DEFAULT 1 CHECK (dirty IN (0, 1)),
  deleted         INTEGER NOT NULL DEFAULT 0 CHECK (deleted IN (0, 1)),
  updated_at_ms   INTEGER NOT NULL CHECK (updated_at_ms > 0)
) STRICT;
CREATE INDEX books_title_idx ON books (library_id, title COLLATE NOCASE) WHERE deleted = 0;

CREATE TABLE copies (
  id              TEXT PRIMARY KEY CHECK (length(id) = 36),
  book_id         TEXT NOT NULL REFERENCES books (id) ON DELETE RESTRICT,
  barcode         TEXT NOT NULL CHECK (length(barcode) BETWEEN 4 AND 40),
  condition       TEXT NOT NULL DEFAULT 'good' CHECK (condition IN ('new', 'good', 'worn', 'damaged', 'lost')),
  server_version  INTEGER NOT NULL DEFAULT 0 CHECK (server_version >= 0),
  dirty           INTEGER NOT NULL DEFAULT 1 CHECK (dirty IN (0, 1)),
  deleted         INTEGER NOT NULL DEFAULT 0 CHECK (deleted IN (0, 1)),
  updated_at_ms   INTEGER NOT NULL CHECK (updated_at_ms > 0)
) STRICT;
CREATE UNIQUE INDEX copies_barcode_key ON copies (barcode) WHERE deleted = 0;
CREATE INDEX copies_book_idx ON copies (book_id);

CREATE TABLE members (
  id              TEXT PRIMARY KEY CHECK (length(id) = 36),
  library_id      TEXT NOT NULL CHECK (length(library_id) = 36),
  card_number     TEXT NOT NULL CHECK (length(card_number) BETWEEN 3 AND 20),
  display_name    TEXT NOT NULL CHECK (length(display_name) BETWEEN 1 AND 120),
  phone           TEXT CHECK (phone IS NULL OR phone GLOB '+[0-9]*'),
  server_version  INTEGER NOT NULL DEFAULT 0 CHECK (server_version >= 0),
  dirty           INTEGER NOT NULL DEFAULT 1 CHECK (dirty IN (0, 1)),
  deleted         INTEGER NOT NULL DEFAULT 0 CHECK (deleted IN (0, 1)),
  updated_at_ms   INTEGER NOT NULL CHECK (updated_at_ms > 0)
) STRICT;
CREATE UNIQUE INDEX members_card_key ON members (library_id, card_number) WHERE deleted = 0;

CREATE TABLE loans (
  id              TEXT PRIMARY KEY CHECK (length(id) = 36),
  copy_id         TEXT NOT NULL REFERENCES copies (id) ON DELETE RESTRICT,
  member_id       TEXT NOT NULL REFERENCES members (id) ON DELETE RESTRICT,
  loaned_at_ms    INTEGER NOT NULL CHECK (loaned_at_ms > 0),
  due_on          TEXT NOT NULL CHECK (due_on GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
  returned_at_ms  INTEGER CHECK (returned_at_ms IS NULL OR returned_at_ms >= loaned_at_ms),
  status          TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'returned', 'conflict')),
  server_version  INTEGER NOT NULL DEFAULT 0 CHECK (server_version >= 0),
  dirty           INTEGER NOT NULL DEFAULT 1 CHECK (dirty IN (0, 1)),
  updated_at_ms   INTEGER NOT NULL CHECK (updated_at_ms > 0),
  CHECK ((status = 'returned') = (returned_at_ms IS NOT NULL))
) STRICT;
CREATE UNIQUE INDEX loans_one_open_per_copy ON loans (copy_id) WHERE status = 'open';
CREATE INDEX loans_member_open_idx ON loans (member_id, due_on) WHERE status = 'open';

CREATE TABLE holds (
  id              TEXT PRIMARY KEY CHECK (length(id) = 36),
  book_id         TEXT NOT NULL REFERENCES books (id) ON DELETE RESTRICT,
  member_id       TEXT NOT NULL REFERENCES members (id) ON DELETE RESTRICT,
  placed_at_ms    INTEGER NOT NULL CHECK (placed_at_ms > 0),
  status          TEXT NOT NULL DEFAULT 'waiting' CHECK (status IN ('waiting', 'ready', 'collected', 'cancelled')),
  server_version  INTEGER NOT NULL DEFAULT 0 CHECK (server_version >= 0),
  dirty           INTEGER NOT NULL DEFAULT 1 CHECK (dirty IN (0, 1)),
  updated_at_ms   INTEGER NOT NULL CHECK (updated_at_ms > 0)
) STRICT;
CREATE UNIQUE INDEX holds_one_active_key ON holds (book_id, member_id) WHERE status IN ('waiting', 'ready');
CREATE INDEX holds_queue_idx ON holds (book_id, placed_at_ms) WHERE status = 'waiting';

CREATE TABLE sync_outbox (
  seq           INTEGER PRIMARY KEY,
  change_id     TEXT NOT NULL UNIQUE CHECK (length(change_id) = 36),
  entity        TEXT NOT NULL CHECK (entity IN ('books', 'copies', 'members', 'loans', 'holds')),
  entity_id     TEXT NOT NULL CHECK (length(entity_id) = 36),
  op            TEXT NOT NULL CHECK (op IN ('upsert', 'delete')),
  base_version  INTEGER NOT NULL CHECK (base_version >= 0),
  payload       TEXT NOT NULL CHECK (json_valid(payload)),
  created_at_ms INTEGER NOT NULL CHECK (created_at_ms > 0)
) STRICT;

CREATE TABLE sync_state (
  key    TEXT PRIMARY KEY CHECK (key IN ('device_id', 'server_cursor', 'last_push_ms', 'last_pull_ms')),
  value  TEXT NOT NULL
) STRICT;
```

## Transactions and concurrency

SQLite runs every transaction as Serializable: one writer at a time, and readers in WAL mode see a consistent snapshot. The hazards are a busy database when the sync job and a volunteer write at once, and conflicting offline edits that meet on the server. On the server, PostgreSQL 18 runs at Read committed.

| ID | Operation | Isolation | Locking or constraint | Retry |
|---|---|---|---|---|
| TX-01 | Lend a copy on the tablet | Serializable | `BEGIN IMMEDIATE` takes the write lock before reading, so the transaction cannot fail later when upgrading from read to write; `loans_one_open_per_copy` rejects a second open loan; the loan and its `sync_outbox` row are written in the same transaction | `busy_timeout` waits up to 5 seconds; then the app retries once and shows "try again" |
| TX-02 | Return a copy | Serializable | `BEGIN IMMEDIATE`; `UPDATE loans SET status = 'returned', returned_at_ms = ?, dirty = 1 WHERE id = ? AND status = 'open'`; zero rows changed means it was already returned; outbox row in the same transaction | As TX-01 |
| TX-03 | Place a hold | Serializable | `holds_one_active_key` stops a member holding the same book twice | As TX-01 |
| TX-04 | Push changes to the server | Read committed | Each outbox row is sent with its `change_id`, which is UNIQUE in the server's applied-changes table, so a push repeated after a timeout applies nothing twice. Updates apply only if `version = base_version`; otherwise the change goes to the conflict rules in TX-06 | The tablet resends unacknowledged rows on the next sync; acknowledged rows are deleted from `sync_outbox` |
| TX-05 | Pull changes from the server | Serializable | One `BEGIN IMMEDIATE` transaction per batch of 500 rows writes the rows and the new `server_cursor` together, so a crash never leaves the cursor ahead of the data. Rows with `dirty = 1` locally are not overwritten; they wait for TX-04 | The next sync resumes from the saved cursor |
| TX-06 | Resolve a conflict on the server | Read committed | `SELECT ... FOR UPDATE` on the server row. Loans: two open loans of one copy keep the earlier `loaned_at`; the other becomes `conflict` for a volunteer to review, never deleted. Members and books: field-level merge, with the later server receipt winning per field | None; conflicts are shown in the tablet's review list |

Notes:

- **Tablet clocks are not trusted for ordering.** Conflicts are decided by `server_version` and server receipt order; device times are kept only to show volunteers what happened.
- **A loan is a fact, not a field to overwrite.** Last-write-wins on loans would silently erase a real loan of a physical copy.

---

## Critique 5. Clinicbook appointment booking

**Brief:** Build me the best database schema, indexing strategy and data-access patterns for my project Clinicbook. We are a fictional company running online booking for 120 physiotherapy and dental clinics in Portugal. Patients book appointments with a practitioner in a treatment room; clinics set weekly opening hours and practitioners set their working hours and absences. Two patients must never get the same practitioner or room at overlapping times. Patients can cancel up to 24 hours before. Clinic staff search the day's appointments and a patient's history. We expect 1.5 million appointments a year and 400,000 patients. Peak: 60 bookings per second on Monday mornings. We use PostgreSQL 18 on a managed service and a Python (Django) backend. Team: 3 developers. Health data rules apply.

**Scope:** excerpt: Normalisation and denormalisation; Transactions and concurrency

### Weak version

# Clinicbook: Database Design
Brief: db-dev-01

## Normalisation and denormalisation

The core schema is normalised: every fact is stored in one place. The exceptions below are deliberate.

| ID | Choice | Kind | Reason | Kept consistent by |
|---|---|---|---|---|
| NM-01 | Clinics, practitioners, rooms, patients and treatment types each stored once and referenced by key | Normalised | One place to change names, durations and contact details | Foreign keys |
| NM-02 | `appointments.clinic_id` stored next to `room_id` and `practitioner_id`, although the room already implies the clinic | Denormalised | The day list (AP-03) and row-level security filter on clinic without a join | Developers set it carefully from the selected room |
| NM-03 | `appointments.ends_at` copied from the treatment duration at booking time | Cached | Saves a join to `treatment_types` when drawing the calendar | Recomputed whenever a clinic changes a treatment's duration |
| NM-04 | `clinic_patients` lists patients who have booked at each clinic | Derived | Name search (AP-06) and RLS for patient records need "patients of this clinic" without scanning appointments | n/a |
| NM-05 | `appointment_events` keeps every status change, including the old and new start times of a reschedule | Normalised | Disputes and no-show policies need history; the appointment row keeps only the current state | Insert-only: the application role has no UPDATE or DELETE on this table |

## Transactions and concurrency

Booking runs at Serializable, the strictest level, so the database itself guarantees that two bookings never overlap. Other operations use PostgreSQL's default, Read committed.

| ID | Operation | Isolation | Locking or constraint | Retry |
|---|---|---|---|---|
| TX-01 | Book an appointment | Serializable | The app checks for an overlapping appointment with a SELECT and inserts if none is found; Serializable guarantees the check stays true until commit, so no exclusion constraint is needed. A double-click can create two identical bookings; a nightly job removes the duplicates | None: Serializable transactions do not fail |
| TX-02 | Patient cancels | Read committed | The app loads the appointment, checks in Python that `starts_at` is more than 24 hours away and the status is `booked`, then runs `UPDATE appointments SET status = 'cancelled', cancelled_at = now() WHERE public_id = $1` | None |
| TX-03 | Reschedule | Read committed | One UPDATE of `starts_at` and `ends_at`; the event row stores old and new times in the same transaction | None |
| TX-04 | Send reminders | Read committed | `SELECT ... WHERE status = 'booked' AND reminder_sent_at IS NULL LIMIT 500`, send the messages, then set `reminder_sent_at`; two job workers never pick the same rows because each sees the other's updates | The next run picks up anything left |
| TX-05 | Record an absence while bookings arrive | Read committed | Booking takes `SELECT ... FROM practitioners WHERE id = $1 FOR SHARE` before checking absences; creating an absence takes `FOR NO KEY UPDATE` on the same row before checking bookings. The two lock modes conflict, so one waits for the other and then sees its committed row | Booking retries once if the lock wait exceeds `lock_timeout` (2 seconds) |

Why these hold:

- **Row-level security keeps clinics apart.** A booking session sees only its own clinic's appointments, so a booking at clinic A can never conflict with a row at clinic B.
- **Lost updates on status cannot happen under Read committed,** because each statement sees only committed data.
- **Bookings do not block each other:** FOR SHARE locks are compatible, and Serializable settles overlaps.

The booking statement, simplified:

```sql
INSERT INTO appointments (clinic_id, practitioner_id, room_id, patient_id,
  treatment_type_id, starts_at, ends_at, booked_via, idempotency_key)
VALUES ($1, $2, $3, $4, $5, $6, $6 + make_interval(mins => $7), 'patient_app', $8)
RETURNING public_id;
-- 23505 unique_violation: slot taken; show the next free slot
```

### Defects

1. **The normal form is not named ('the core schema is normalised').** Readers cannot check which normal form the exceptions depart from. Fix: State that the core schema is in 3NF.
2. **NM-02 is kept consistent by 'developers set it carefully'.** Nothing stops clinic_id disagreeing with the room's clinic. Fix: Composite foreign keys (clinic_id, room_id) and (clinic_id, practitioner_id) make a mismatch impossible.
3. **NM-03 uses Kind 'Cached' and recomputes ends_at when a treatment's duration changes.** Cached is not an allowed Kind, and recomputing would stretch existing bookings into the next patient's slot. Fix: Mark it Snapshot, kept by the single booking write path with a CHECK cap.
4. **NM-04 (derived clinic_patients) has 'n/a' as its consistency mechanism.** A derived table without a mechanism drifts. Fix: Insert the pair in the booking transaction with ON CONFLICT DO NOTHING and reconcile weekly.
5. **TX-01 relies on Serializable and a SELECT check instead of an exclusion constraint, with Retry 'None: Serializable transactions do not fail'.** Serializable transactions can fail with serialization errors that must be retried, and only a constraint covers every write path. Fix: Use partial exclusion constraints on practitioner and room ranges at Read committed and handle 23P01.
6. **TX-01 accepts duplicate bookings from double-clicks and removes them nightly.** Patients hold two slots until the job runs and other patients cannot book them. Fix: Enforce UNIQUE (patient_id, idempotency_key) and return the existing booking on 23505.
7. **TX-02 checks the 24-hour rule and status in Python, then updates by public_id only; the notes claim Read committed prevents lost updates.** A concurrent change between the read and the update is lost; Read committed does not prevent lost updates without a version check or conditional update. Fix: Use one conditional UPDATE with status = 'booked' and starts_at > now() + interval '24 hours' in the WHERE clause.
8. **TX-04 reads 500 reminder rows without locking and claims two workers never pick the same rows.** Two workers can read the same rows and send duplicate reminders. Fix: Use SELECT ... FOR UPDATE SKIP LOCKED LIMIT 500.
9. **Claims row-level security stops a booking at one clinic from conflicting with rows at another.** Constraint checks see all rows regardless of RLS; the claim misdescribes how PostgreSQL works and hides the real guarantee. Fix: State that exclusion constraints see every row, which is why RLS cannot hide a conflict.
10. **The booking statement comment says a taken slot raises 23505 unique_violation.** An exclusion constraint violation is SQLSTATE 23P01; code written to this comment never catches it. Fix: Handle 23P01 for a taken slot and 23505 for the idempotency key.

### Strong version

# Clinicbook: Database Design
Brief: db-dev-01

## Normalisation and denormalisation

The core schema is in third normal form (3NF): every non-key column depends on the whole key and nothing else. The exceptions below are deliberate.

| ID | Choice | Kind | Reason | Kept consistent by |
|---|---|---|---|---|
| NM-01 | Clinics, practitioners, rooms, patients and treatment types each stored once and referenced by key | Normalised | One place to change names, durations and contact details | Foreign keys |
| NM-02 | `appointments.clinic_id` stored next to `room_id` and `practitioner_id`, although the room already implies the clinic | Denormalised | The day list (AP-03) and row-level security filter on clinic without a join | Composite foreign keys `(clinic_id, room_id)` to `rooms` and `(clinic_id, practitioner_id)` to `clinic_practitioners` make a mismatch impossible |
| NM-03 | `appointments.ends_at` copied from the treatment duration at booking time | Snapshot | If a clinic later changes "Check-up" from 30 to 40 minutes, existing bookings must not grow into the next patient's slot | Single write path: the booking service computes `ends_at`; the CHECK caps it at 4 hours after the start |
| NM-04 | `clinic_patients` lists patients who have booked at each clinic | Derived | Name search (AP-06) and RLS for patient records need "patients of this clinic" without scanning appointments | The booking transaction inserts the pair with `ON CONFLICT DO NOTHING`; a weekly job compares it with appointments and reports differences |
| NM-05 | `appointment_events` keeps every status change, including the old and new start times of a reschedule | Normalised | Disputes and no-show policies need history; the appointment row keeps only the current state | Insert-only: the application role has no UPDATE or DELETE on this table |

## Transactions and concurrency

The application uses PostgreSQL's default isolation, Read committed. Conflicts are prevented by constraints and short row locks, not by higher isolation levels.

| ID | Operation | Isolation | Locking or constraint | Retry |
|---|---|---|---|---|
| TX-01 | Book an appointment | Read committed | Exclusion constraints reject an overlapping practitioner or room (SQLSTATE 23P01); the unique `(patient_id, idempotency_key)` makes a repeated request harmless | No retry on 23P01: the app shows "this time was just taken" and refreshes the slots. On a unique violation it returns the existing booking |
| TX-02 | Patient cancels | Read committed | One conditional UPDATE: `SET status = 'cancelled', cancelled_at = now() WHERE public_id = $1 AND status = 'booked' AND starts_at > now() + interval '24 hours'`; zero rows updated means the window has passed | None; the app explains the rule |
| TX-03 | Reschedule | Read committed | One UPDATE of `starts_at` and `ends_at`; the exclusion constraints check the new range against other bookings, and the event row stores old and new times in the same transaction | No retry on 23P01, same as TX-01 |
| TX-04 | Send reminders | Read committed | `SELECT ... FOR UPDATE SKIP LOCKED LIMIT 500` on the reminder index, then set `reminder_sent_at`; two job workers never pick the same rows | The next run picks up anything left |
| TX-05 | Record an absence while bookings arrive | Read committed | Booking takes `SELECT ... FROM practitioners WHERE id = $1 FOR SHARE` before checking absences; creating an absence takes `FOR NO KEY UPDATE` on the same row before checking bookings. The two lock modes conflict, so one waits for the other and then sees its committed row | Booking retries once if the lock wait exceeds `lock_timeout` (2 seconds) |

Why these hold:

- **Exclusion constraints see every row.** Row-level security filters what a session can read, but constraint checks run against all rows, so a booking made at clinic A cannot hide a conflicting row.
- **Lost updates on status are prevented by conditional updates.** Every status change includes the expected current status in its WHERE clause. Under Read committed, a second concurrent update re-reads the row after the first commits and then matches zero rows.
- **Bookings do not block each other:** FOR SHARE locks are compatible; the exclusion constraint settles overlaps.

The booking statement, simplified:

```sql
INSERT INTO appointments (clinic_id, practitioner_id, room_id, patient_id,
  treatment_type_id, starts_at, ends_at, booked_via, idempotency_key)
VALUES ($1, $2, $3, $4, $5, $6, $6 + make_interval(mins => $7), 'patient_app', $8)
RETURNING public_id;
-- 23P01 exclusion_violation: slot taken; 23505 on the idempotency key: return the earlier booking
```

---

## Critique 6. Parkwise move from MongoDB

**Brief:** Build me the best database schema, indexing strategy and data-access patterns for my project Parkwise. We are a fictional parking app company. Our MongoDB database stores car parks, spaces, bookings and payments as nested documents, and we keep having double bookings and reporting problems. We want to move to PostgreSQL 18 without stopping the service: the app must keep working during the move. 2,000 car parks, 90,000 spaces, 25 million bookings over 4 years. Team: 4 developers, no DBA. Deadline: 4 months.

**Scope:** excerpt: Entity-relationship model; Tables

### Weak version

# Parkwise: Database Design
Brief: db-dev-08

## Entity-relationship model

```mermaid
erDiagram
  Customer ||--o{ Vehicle : "owns"
  Customer ||--o{ Booking : "makes"
  Vehicle ||--o{ Booking : "is parked for"
  Booking ||--o{ CarPark : "is at"
  CarPark ||--o{ Tariff : "charges"
  Booking ||--o{ BookingEvent : "records"
  Booking ||--o{ Payment : "is paid by"
```

The model stays close to the MongoDB documents so the move is quick and the application code changes little:

- **Spaces stay inside car parks.** Each `car_parks` row keeps a `spaces` jsonb array with the bay label, level and type, as the MongoDB document did. A booking stores the bay label it was given as text.
- **Bookings keep their MongoDB ObjectId as primary key,** a 24-character hex string, so links in old e-mails and the mobile app keep working and backfill reruns find the same row.
- **Customers are keyed by e-mail address,** which is what they sign in with.
- **`booking_events` is append-only history** (created, extended, cancelled, entered, exited), which MongoDB kept as an embedded array.
- **Payments hang off bookings;** refunds hang off the payment they reverse.
- **`sync_checkpoints`** stores the MongoDB change-stream resume token and backfill progress during the move.

Every new table other than `bookings` and `customers` uses a `bigint` identity key. Removing the nesting for spaces can come later, once the service runs on PostgreSQL and the team has time. Keeping the documents' shape also means the sync worker can copy a car park in one statement instead of splitting it into rows, which matters with a 4-month deadline and no DBA. Reports that need occupancy per bay can unpack the array with `jsonb_array_elements` and join on the bay label, and the booking screen reads the whole car park document in one query, which is how the current app already works.

## Tables

The brief gives 2,000 car parks, 90,000 spaces and 25 million bookings over 3 years. The figures below come from our current data:

- **Customers:** 3 million accounts in 3 years.
- **Vehicles:** 1.2 per customer.
- **Car parks:** the 2,000 car parks hold their spaces inline, about 45 bays each at 90 bytes per bay.
- **Booking events:** 3 per booking for the 43,750,000 bookings.
- **Payments:** slightly more than one per booking, because of retries.
- **Refunds:** about 4% of payments.

| Table | Purpose | Primary key | Rows in 3 years | Avg row size (bytes) | Size (3y) |
|---|---|---|---|---|---|
| customers | App account holders: name, e-mail, phone | email | 3,000,000 | 180 | 540 |
| vehicles | Registered vehicles with plate and country | id | 3,600,000 | 60 | 216 MB |
| car_parks | Car parks with address, time zone, opening hours and a jsonb array of spaces | id | 2,000 | 4,000 | 8 MB |
| tariffs | Price rules per car park, with validity dates | id | 10,400 | 120 | 1.25 MB |
| bookings | One booking with bay label, time range, status and price paid | legacy_mongo_id | 25,000,000 | 150 | 3.75 GB |
| booking_events | Append-only history of each booking | id | 131,250,000 | 80 | 1.05 GB |
| payments | Payment attempts with provider reference and amount | id | 45,000,000 | 120 | 5.4 GB |
| refunds | Full or partial refunds of a payment | id | 2,000,000 | 100 | 200 MB |
| sync_checkpoints | Change-stream resume token and backfill progress during the move | id | 10 | 200 | 2 KB |

Total table data is about 11 GB after 3 years, comfortably within one PostgreSQL 18 instance.

### Defects

1. **ER entities are CamelCase singulars (Customer, CarPark) instead of the table names.** The diagram cannot be checked against the DDL and Tables section. Fix: Use the exact snake_case table names.
2. **refunds and sync_checkpoints appear in Tables but not in the ER diagram.** The diagram and the table list disagree. Fix: Add refunds with its relationship to payments, and sync_checkpoints as a standalone entity.
3. **Spaces stay as a jsonb array inside car_parks and bookings store a bay label as text.** Without one row per space there is no space_id to constrain, so double bookings, the reason for the move, cannot be prevented by a constraint. Fix: Add a spaces table and give bookings a space_id foreign key.
4. **The relationship 'Booking ||--o{ CarPark' says one booking has many car parks.** The cardinality is reversed and misleads anyone writing the DDL. Fix: Model car_parks ||--o{ spaces and spaces ||--o{ bookings.
5. **bookings uses the MongoDB ObjectId as primary key and customers use e-mail.** E-mail addresses change, and the legacy id is meaningless for new rows and wide in every foreign key. Fix: Use bigint identity keys and keep legacy_mongo_id as a UNIQUE column.
6. **States 25 million bookings over 3 years and uses 25,000,000 as the 3-year row count, while booking_events assumes 43,750,000 bookings.** The brief says 25 million over 4 years; the row counts disagree with each other and with the brief. Fix: Quote the brief unchanged and derive 43,750,000 (history plus 3 years at 6.25 million a year, an estimate).
7. **Counts and row sizes are said to 'come from our current data' and are not labelled as estimates.** The brief gives only car parks, spaces and bookings; other numbers presented as facts cannot be challenged. Fix: Label every other count and size as an estimate.
8. **The size column header is 'Size (3y)' instead of 'Size in 3 years'.** The table does not use the spec's exact headers. Fix: Use the exact header.
9. **customers size is '540' with no unit.** A size without a unit cannot be checked. Fix: Write 540 MB.
10. **booking_events is 131,250,000 rows x 80 bytes but listed as 1.05 GB.** The product is 10.5 GB; the total is understated by a factor of two. Fix: Write 10.5 GB and correct the total.

### Strong version

# Parkwise: Database Design
Brief: db-dev-08

## Entity-relationship model

```mermaid
erDiagram
  customers ||--o{ vehicles : "owns"
  customers ||--o{ bookings : "makes"
  vehicles |o--o{ bookings : "is parked for"
  car_parks ||--o{ spaces : "contains"
  car_parks ||--o{ tariffs : "charges"
  spaces ||--o{ bookings : "is booked by"
  tariffs ||--o{ bookings : "prices"
  bookings ||--o{ booking_events : "records"
  bookings ||--o{ payments : "is paid by"
  payments ||--o{ refunds : "is refunded by"
  sync_checkpoints {
    bigint id PK
  }
```

The MongoDB documents nested spaces inside car parks and payments inside bookings. Here each becomes its own table, because the double-booking rule needs one row per booking with its own `space_id` and time range, and reports need payments joined across car parks without unpacking arrays.

- **A booking belongs to exactly one space.** "Any space" bookings choose a space at booking time, so the overlap constraint always has a space to check.
- **The vehicle is optional on a booking** (`|o`): customers may book before registering a plate, and a plate can be added until arrival.
- **A booking keeps the tariff it was priced with,** so later tariff changes do not alter past prices; the price paid is also snapshotted on the booking row.
- **Payments hang off bookings:** one booking can have several attempts and top-ups; refunds hang off the payment they reverse.
- **`booking_events` is append-only history** (created, extended, cancelled, entered, exited), which MongoDB kept as an embedded array.
- **`sync_checkpoints` has no relationships.** It stores the MongoDB change-stream resume token and backfill progress during the move, and is dropped after MongoDB is retired.

Every table uses a `bigint` identity key. Rows copied from MongoDB keep the original ObjectId in a `legacy_mongo_id` column with a UNIQUE constraint, so reruns of the backfill and replayed change events find the same row. The ObjectId is not the primary key, because it is meaningless to new rows and is dropped when the move is finished.

## Tables

The brief gives 2,000 car parks, 90,000 spaces and 25 million bookings over 4 years. All other counts and every row size are estimates; sizes are table data only, excluding indexes and TOAST, in decimal units.

- **Bookings:** the 25 million historical bookings are migrated, and the same rate (6.25 million a year, estimate) continues for 3 years: 25,000,000 + 18,750,000 = 43,750,000.
- **Booking events:** about 3 per booking (estimate).
- **Payments:** about 1.03 per booking, counting retries (estimate).
- **Car parks and spaces:** 30% growth in 3 years (estimate).

| Table | Purpose | Primary key | Rows in 3 years | Avg row size (bytes) | Size in 3 years |
|---|---|---|---|---|---|
| customers | App account holders: name, e-mail, phone | id | 3,000,000 | 180 | 540 MB |
| vehicles | Registered vehicles with plate and country | id | 3,600,000 | 60 | 216 MB |
| car_parks | Car parks with address, time zone and opening hours | id | 2,600 | 300 | 780 KB |
| tariffs | Price rules per car park, with validity dates, in integer minor units | id | 10,400 | 120 | 1.25 MB |
| spaces | Individual bays with label, level and type (standard, disabled, EV) | id | 117,000 | 80 | 9.36 MB |
| bookings | One booking of one space for a time range, with status and price paid | id | 43,750,000 | 150 | 6.56 GB |
| booking_events | Append-only history of each booking | id | 131,250,000 | 80 | 10.5 GB |
| payments | Payment attempts with provider reference, amount in minor units and idempotency key | id | 45,000,000 | 120 | 5.4 GB |
| refunds | Full or partial refunds of a payment | id | 2,000,000 | 100 | 200 MB |
| sync_checkpoints | Change-stream resume token and backfill progress during the move | id | 10 | 200 | 2 KB |

Total table data is about 23 GB after 3 years (estimate), comfortably within one PostgreSQL 18 instance. `booking_events` and `bookings` hold about 73% of it, so they are the first candidates for monthly range partitioning if retention rules later require dropping old history.

---
