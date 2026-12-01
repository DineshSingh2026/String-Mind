CREATE INDEX IF NOT EXISTS "audit_logs_created_idx" ON "audit_logs" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "exercises_session_idx" ON "exercises" USING btree ("session_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "learning_artefacts_session_idx" ON "learning_artefacts" USING btree ("session_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "learning_artefacts_status_idx" ON "learning_artefacts" USING btree ("status");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "training_objectives_session_idx" ON "training_objectives" USING btree ("session_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "training_participants_session_idx" ON "training_participants" USING btree ("session_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "training_sessions_status_idx" ON "training_sessions" USING btree ("status","ended_at");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "transactions_created_idx" ON "transactions" USING btree ("created_at");