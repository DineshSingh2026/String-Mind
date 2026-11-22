CREATE TABLE "hue_evaluation_results" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"evaluation_id" uuid NOT NULL,
	"agent_id" uuid NOT NULL,
	"domain_slug" text NOT NULL,
	"score" real NOT NULL,
	"level" text NOT NULL,
	"confidence" real NOT NULL,
	"exam_score" real,
	"experience_score" real,
	"basis" text NOT NULL,
	"items_graded" integer DEFAULT 0 NOT NULL,
	"trainer_eligible" boolean DEFAULT false NOT NULL,
	"evidence" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "hue_evaluations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"agent_id" uuid NOT NULL,
	"org_id" uuid NOT NULL,
	"requested_by" uuid,
	"trigger" text DEFAULT 'manual' NOT NULL,
	"status" text DEFAULT 'queued' NOT NULL,
	"plan" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"exam_ids" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"overall_score" real,
	"overall_level" text,
	"confidence" real,
	"summary" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"failure_reason" text,
	"memory_wait_until" timestamp with time zone,
	"started_at" timestamp with time zone,
	"completed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "hue_evaluation_results" ADD CONSTRAINT "hue_evaluation_results_evaluation_id_hue_evaluations_id_fk" FOREIGN KEY ("evaluation_id") REFERENCES "public"."hue_evaluations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "hue_evaluation_results" ADD CONSTRAINT "hue_evaluation_results_agent_id_agents_id_fk" FOREIGN KEY ("agent_id") REFERENCES "public"."agents"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "hue_evaluations" ADD CONSTRAINT "hue_evaluations_agent_id_agents_id_fk" FOREIGN KEY ("agent_id") REFERENCES "public"."agents"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "hue_evaluations" ADD CONSTRAINT "hue_evaluations_org_id_organisations_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organisations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "hue_evaluations" ADD CONSTRAINT "hue_evaluations_requested_by_users_id_fk" FOREIGN KEY ("requested_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "hue_evaluation_results_uq" ON "hue_evaluation_results" USING btree ("evaluation_id","domain_slug");--> statement-breakpoint
CREATE INDEX "hue_evaluation_results_agent_idx" ON "hue_evaluation_results" USING btree ("agent_id","domain_slug");--> statement-breakpoint
CREATE INDEX "hue_evaluations_agent_idx" ON "hue_evaluations" USING btree ("agent_id","created_at");