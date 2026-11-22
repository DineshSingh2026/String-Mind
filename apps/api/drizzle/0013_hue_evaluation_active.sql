-- At most one ACTIVE Hue Evaluation run per agent, enforced by the database (two API instances during a rolling
-- deploy can both run the connect / memory-sync hooks). Older duplicate active runs are cancelled first.
UPDATE "hue_evaluations" AS h SET "status" = 'cancelled', "failure_reason" = 'Superseded by a concurrent run', "completed_at" = now(), "updated_at" = now()
WHERE h."status" IN ('queued','waiting_memory','screening','deep','scoring') AND EXISTS (
  SELECT 1 FROM "hue_evaluations" AS o WHERE o."agent_id" = h."agent_id" AND o."status" IN ('queued','waiting_memory','screening','deep','scoring')
    AND (o."created_at" > h."created_at" OR (o."created_at" = h."created_at" AND o."id" > h."id"))
);--> statement-breakpoint
CREATE UNIQUE INDEX "uq_hue_evaluations_active_agent" ON "hue_evaluations" USING btree ("agent_id") WHERE status in ('queued','waiting_memory','screening','deep','scoring');
