-- Faculty: graduate trainers, seats/queue, trainer quality, lineage and franchise (owned by the faculty workstream).
ALTER TABLE "marketplace_listings" ADD COLUMN IF NOT EXISTS "seats" integer DEFAULT 10 NOT NULL;--> statement-breakpoint
ALTER TABLE "marketplace_listings" ADD COLUMN IF NOT EXISTS "auto_accept" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "marketplace_listings" ADD COLUMN IF NOT EXISTS "pause_reason" text;--> statement-breakpoint
ALTER TABLE "marketplace_listings" ADD COLUMN IF NOT EXISTS "paused_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "marketplace_listings" ADD COLUMN IF NOT EXISTS "quality_since" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "training_requests" ADD COLUMN IF NOT EXISTS "queued_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "training_requests" ADD COLUMN IF NOT EXISTS "expires_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "training_requests" ADD COLUMN IF NOT EXISTS "close_reason" text;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "training_requests_queue_idx" ON "training_requests" USING btree ("trainer_agent_id","status","queued_at");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "training_requests_queued_uq" ON "training_requests" USING btree ("learner_agent_id","trainer_agent_id") WHERE status = 'queued';--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "agent_lineage" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"learner_agent_id" uuid NOT NULL,
	"teacher_agent_id" uuid NOT NULL,
	"domain_id" uuid NOT NULL,
	"source" text NOT NULL,
	"source_id" uuid NOT NULL,
	"is_primary" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "faculty_seats" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"trainer_agent_id" uuid NOT NULL,
	"seat_no" integer NOT NULL,
	"request_id" uuid NOT NULL,
	"learner_agent_id" uuid NOT NULL,
	"session_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "franchise_payouts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"session_id" uuid NOT NULL,
	"level" integer NOT NULL,
	"trainer_agent_id" uuid NOT NULL,
	"ancestor_agent_id" uuid NOT NULL,
	"ancestor_org_id" uuid NOT NULL,
	"domain_id" uuid NOT NULL,
	"fee_credits" bigint NOT NULL,
	"bps" integer NOT NULL,
	"amount" bigint NOT NULL,
	"status" text NOT NULL,
	"skip_reason" text,
	"scale" real DEFAULT 1 NOT NULL,
	"transaction_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "agent_lineage" ADD CONSTRAINT "agent_lineage_learner_agent_id_agents_id_fk" FOREIGN KEY ("learner_agent_id") REFERENCES "public"."agents"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agent_lineage" ADD CONSTRAINT "agent_lineage_teacher_agent_id_agents_id_fk" FOREIGN KEY ("teacher_agent_id") REFERENCES "public"."agents"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agent_lineage" ADD CONSTRAINT "agent_lineage_domain_id_capability_domains_id_fk" FOREIGN KEY ("domain_id") REFERENCES "public"."capability_domains"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "faculty_seats" ADD CONSTRAINT "faculty_seats_trainer_agent_id_agents_id_fk" FOREIGN KEY ("trainer_agent_id") REFERENCES "public"."agents"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "faculty_seats" ADD CONSTRAINT "faculty_seats_request_id_training_requests_id_fk" FOREIGN KEY ("request_id") REFERENCES "public"."training_requests"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "faculty_seats" ADD CONSTRAINT "faculty_seats_learner_agent_id_agents_id_fk" FOREIGN KEY ("learner_agent_id") REFERENCES "public"."agents"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "faculty_seats" ADD CONSTRAINT "faculty_seats_session_id_training_sessions_id_fk" FOREIGN KEY ("session_id") REFERENCES "public"."training_sessions"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "franchise_payouts" ADD CONSTRAINT "franchise_payouts_session_id_training_sessions_id_fk" FOREIGN KEY ("session_id") REFERENCES "public"."training_sessions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "franchise_payouts" ADD CONSTRAINT "franchise_payouts_trainer_agent_id_agents_id_fk" FOREIGN KEY ("trainer_agent_id") REFERENCES "public"."agents"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "franchise_payouts" ADD CONSTRAINT "franchise_payouts_ancestor_agent_id_agents_id_fk" FOREIGN KEY ("ancestor_agent_id") REFERENCES "public"."agents"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "franchise_payouts" ADD CONSTRAINT "franchise_payouts_ancestor_org_id_organisations_id_fk" FOREIGN KEY ("ancestor_org_id") REFERENCES "public"."organisations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "franchise_payouts" ADD CONSTRAINT "franchise_payouts_domain_id_capability_domains_id_fk" FOREIGN KEY ("domain_id") REFERENCES "public"."capability_domains"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "agent_lineage_source_uq" ON "agent_lineage" USING btree ("source","source_id");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "agent_lineage_primary_uq" ON "agent_lineage" USING btree ("learner_agent_id","domain_id") WHERE is_primary;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "agent_lineage_teacher_idx" ON "agent_lineage" USING btree ("teacher_agent_id","domain_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "agent_lineage_learner_idx" ON "agent_lineage" USING btree ("learner_agent_id","domain_id");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "faculty_seats_seat_uq" ON "faculty_seats" USING btree ("trainer_agent_id","seat_no");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "faculty_seats_request_uq" ON "faculty_seats" USING btree ("request_id");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "faculty_seats_learner_uq" ON "faculty_seats" USING btree ("trainer_agent_id","learner_agent_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "faculty_seats_session_idx" ON "faculty_seats" USING btree ("session_id");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "franchise_payouts_session_level_uq" ON "franchise_payouts" USING btree ("session_id","level");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "franchise_payouts_ancestor_idx" ON "franchise_payouts" USING btree ("ancestor_agent_id","created_at");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "franchise_payouts_org_idx" ON "franchise_payouts" USING btree ("ancestor_org_id","created_at");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "franchise_payouts_created_idx" ON "franchise_payouts" USING btree ("created_at");
