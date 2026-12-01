-- The jobs indexes (jobs_type_status_idx, jobs_status_completed_idx) are created in the background after start-up with
-- CREATE INDEX CONCURRENTLY (apps/api/src/jobs/maintenance.ts ensureJobIndexes). Creating them here blocked boot behind
-- long-running transactions on the jobs table, so the new server never opened its port on Render.
SELECT 1;
