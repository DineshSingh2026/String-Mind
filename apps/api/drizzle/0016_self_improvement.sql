CREATE TABLE "self_improve_cycles" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"agent_id" uuid NOT NULL,
	"org_id" uuid NOT NULL,
	"track" text NOT NULL,
	"track_kind" text NOT NULL,
	"domain_slug" text,
	"master_id" text,
	"trigger" text DEFAULT 'manual' NOT NULL,
	"status" text DEFAULT 'practice' NOT NULL,
	"mode" text DEFAULT 'sync' NOT NULL,
	"base_version" integer NOT NULL,
	"candidate_version" integer,
	"practice_score" real,
	"gate_current" real,
	"gate_candidate" real,
	"gain" real,
	"rules" text,
	"note" text,
	"decision" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"error" text,
	"requested_by" uuid,
	"decided_by" uuid,
	"completed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "self_improve_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"cycle_id" uuid NOT NULL,
	"phase" text NOT NULL,
	"arm" text,
	"ordinal" integer NOT NULL,
	"ref_id" text,
	"domain_slug" text,
	"prompt" text NOT NULL,
	"expected" text DEFAULT '' NOT NULL,
	"avoid" text DEFAULT '' NOT NULL,
	"task_id" uuid,
	"status" text DEFAULT 'pending' NOT NULL,
	"response" text,
	"score" real,
	"grade" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"graded_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "self_improve_settings" (
	"agent_id" uuid PRIMARY KEY NOT NULL,
	"org_id" uuid NOT NULL,
	"enabled" boolean DEFAULT false NOT NULL,
	"auto_approve" boolean DEFAULT false NOT NULL,
	"max_cycles_per_day" integer DEFAULT 1 NOT NULL,
	"tracks" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"no_gain_streak" integer DEFAULT 0 NOT NULL,
	"paused_reason" text,
	"updated_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "agent_versions" ADD COLUMN "status" text DEFAULT 'released' NOT NULL;--> statement-breakpoint
ALTER TABLE "agent_versions" ADD COLUMN "source_cycle_id" uuid;--> statement-breakpoint
ALTER TABLE "self_improve_cycles" ADD CONSTRAINT "self_improve_cycles_agent_id_agents_id_fk" FOREIGN KEY ("agent_id") REFERENCES "public"."agents"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "self_improve_cycles" ADD CONSTRAINT "self_improve_cycles_org_id_organisations_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organisations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "self_improve_cycles" ADD CONSTRAINT "self_improve_cycles_requested_by_users_id_fk" FOREIGN KEY ("requested_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "self_improve_cycles" ADD CONSTRAINT "self_improve_cycles_decided_by_users_id_fk" FOREIGN KEY ("decided_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "self_improve_items" ADD CONSTRAINT "self_improve_items_cycle_id_self_improve_cycles_id_fk" FOREIGN KEY ("cycle_id") REFERENCES "public"."self_improve_cycles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "self_improve_settings" ADD CONSTRAINT "self_improve_settings_agent_id_agents_id_fk" FOREIGN KEY ("agent_id") REFERENCES "public"."agents"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "self_improve_settings" ADD CONSTRAINT "self_improve_settings_org_id_organisations_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organisations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "self_improve_settings" ADD CONSTRAINT "self_improve_settings_updated_by_users_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "self_improve_cycles_agent_idx" ON "self_improve_cycles" USING btree ("agent_id","created_at");--> statement-breakpoint
CREATE INDEX "self_improve_cycles_status_idx" ON "self_improve_cycles" USING btree ("status");--> statement-breakpoint
CREATE UNIQUE INDEX "self_improve_cycles_open_uq" ON "self_improve_cycles" USING btree ("agent_id") WHERE status in ('practice','reflect','gate','awaiting_approval');--> statement-breakpoint
CREATE INDEX "self_improve_items_cycle_idx" ON "self_improve_items" USING btree ("cycle_id","phase");