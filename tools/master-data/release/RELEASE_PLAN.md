# Release plan: paid master courses (hue-rebuild -> main)

Production today: Render auto-deploys `main`; last deploy `0feebcd`. `hue-rebuild` HEAD is also `0feebcd`, so the
merge is a fast-forward of one new commit. Nothing here is destructive: no force push, no reset, no `git add -A`.

## 0. Before you start (owner)

- The GitHub repository is private (owner confirmed). Keep it private: the bundle, checkers, samples and gate terms
  are in this commit.
- Take a fresh Postgres backup of `stringmind-db` (Render dashboard > stringmind-db > Recovery / Backups, or
  `pg_dump` from a Render shell). Note the time.
- Note the current production commit on Render (stringmind-api > Events): expected `0feebcd`.
- NO NEW COSTS: this release adds no Render service. `render.yaml` still has exactly the database `stringmind-db`
  (basic-256mb, Postgres 16) and the web services `stringmind-api` and `stringmind-web` (both starter), unchanged from
  `main`. The paid `hue-scorer` worker is NOT in the blueprint; its inactive definition is in
  `tools/master-data/release/hue-scorer.render.optional.yaml` (Render does not read that file).

## 1. Commit (on hue-rebuild), from the repository root

```powershell
git switch hue-rebuild
git status --untracked-files=all          # read it; ignored junk (chrome profiles, bench keys, ingest, trading) must not appear
git add --pathspec-from-file=tools/master-data/release/FILES_TO_COMMIT.txt
git diff --cached --stat                  # expect 280 files; nothing under ingest/, trading/, bench/ except bench/checks.mjs
git status --short                        # anything still "??" or " M" is deliberately NOT committed (packs/, pack tooling, a few docs)
git commit -m "Paid master courses: scorer sandbox, bundle, migrations 0014/0015, admin and training UI; Hue Evaluation auto off by default"
```

## 2. Merge and push (this triggers the production deploy)

```powershell
git push origin hue-rebuild
git switch main
git pull --ff-only origin main            # must stay at 0feebcd; stop if it moved
git merge --ff-only hue-rebuild
git push origin main
```

If `--ff-only` refuses because `main` moved, stop and re-check; do not force anything.

## 3. Render environment (check by name, in the dashboard, before or right after the push)

If the services are managed by the Blueprint, Render applies `render.yaml` on push. If they were created by hand, set
these yourself. Never paste values into git.

stringmind-api
- `NODE_ENV` = production, `NODE_VERSION` = 22, `HOST` = 0.0.0.0
- `DATABASE_URL` (from stringmind-db), `DB_POOL_MAX`
- `ENCRYPTION_KEY`: KEEP the existing value. It now also signs certificates; changing it invalidates every issued
  certificate (and stored agent credentials).
- `ADMIN_EMAIL`, `ADMIN_PASSWORD` (not the dev default), `WEB_ORIGIN`, `COOKIE_SECURE` = true
- `SEED_DEMO`, `FIAT_ENABLED` = false, `LOG_LEVEL`, `STORAGE_DIR` (unchanged)
- `MASTERS_DISABLED` = `design,frontend-eng,marketing-seo,web-development,game-building,qa-testing` (new)
- must be ABSENT: `SCORER_URL`, `SCORER_SECRET`, `SCORER_MODE`, `QA_ENABLED`, `GAME_ENABLED`

stringmind-web
- `NODE_ENV` = production, `NODE_VERSION` = 22, `AIX_API_URL` (unchanged)

There must be no `hue-scorer` service in the dashboard after the deploy. If one appears, suspend and delete it.

## 4. Smoke checks after the deploy (read-only, live URLs; replace with the real hosts)

1. stringmind-api deploy log: `npm ci` finished, the server started, no migration error. Postgres prints the
   migrations once; a second instance waits on the advisory lock.
2. `curl -fsS https://stringmind-api.onrender.com/health` returns 200.
3. `curl -sS -o /dev/null -w "%{http_code}" https://stringmind-web.onrender.com/` returns 200; open `/verify/HM-XXXX-XXXX`
   in a browser: it shows "not found / not valid", not an error page.
4. `curl -sS https://stringmind-api.onrender.com/certificates/verify/HM-XXXX-XXXX` returns a JSON not-found, not 500.
5. Signed in as the owner (browser): Training > Master courses lists the courses. The 6 worker-only masters say
   "turned off on this platform"; the 7 text masters say "not launched yet" until the admin publishes them.
6. Admin > Platform masters loads and shows the same disabled flags.
7. Agent pages: the Hue Evaluation auto setting shows OFF for existing agents; no page says it runs automatically.
8. Optional, read-only in a Render shell: `psql "$DATABASE_URL" -c "select count(*) from drizzle.__drizzle_migrations"`
   (2 more than before) and `\d master_courses`.

Launch steps after the smoke checks (owner decisions, not part of the deploy): publish only the text masters judged
safe in READY_FOR_TESTING.md, set fees deliberately (blank = closed, 0 = free), then run one real course end to end
with a small fee and a test account (READY_FOR_TESTING.md "Before going live" 14-17). PDFs download as printable
HTML (503 with an HTML link) because no PDF renderer is deployed.

## 5. Rollback

- Fast switch-off, no redeploy: Admin > Platform masters: pause/unpublish masters or clear their fees.
- Code: Render > stringmind-api and stringmind-web > Events > the `0feebcd` deploy > Rollback. Or, in git
  (non-destructive): `git switch main; git revert -m 1 <merge-or-commit-sha>` (for a fast-forward use
  `git revert <sha>`), then `git push origin main`.
- Database: do NOT drop the 0014/0015 tables or columns. They only add tables/columns; the old code (`0feebcd`) was
  booted against the migrated database in the rehearsal and works. They hold paid-course and certificate records.
- If data were damaged (not expected): restore the backup taken in step 0 to a new database and point
  `DATABASE_URL` at it (owner decision; loses writes since the backup).

## 6. Evidence (this preparation run, 2026-11-29)

See the agent report for exact results: clean-copy `npm ci` and builds on Linux (WSL2 Ubuntu 26.04, Node 22.23.5),
Postgres 18.6 + pgvector rehearsal main -> new -> restarts -> main, server-safe scoring through the sandbox, PDF
fallback, certificate key, typechecks and tests. Notes from that run:
- The rehearsal ran on Postgres 18.6; production is Postgres 16 (render.yaml `postgresMajorVersion: "16"`). The
  migrations use plain DDL, but 16 itself was not tested.
- pgvector is not a trusted extension: a fresh database needs `CREATE EXTENSION vector` run by a superuser. The
  production database already has it, so this release does not change that.
- Memory: the idle API (tsx + server) used about 225-235 MB RSS on Linux. A text scoring adds a sandbox child that
  is capped at about 224 MB, which comes close to the 512 MB starter limit. Watch the API memory graph during the
  first courses.
