CREATE TABLE "master_course_submissions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"course_id" uuid NOT NULL,
	"stage" text NOT NULL,
	"attempt" integer NOT NULL,
	"brief_id" text NOT NULL,
	"content" text NOT NULL,
	"score" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "master_courses" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"agent_id" uuid NOT NULL,
	"master_id" text NOT NULL,
	"master_agent_id" uuid,
	"domain_id" uuid,
	"status" text DEFAULT 'pre' NOT NULL,
	"test_brief_id" text NOT NULL,
	"practice_brief_id" text NOT NULL,
	"bundle_version" text NOT NULL,
	"pre_score" integer,
	"post_score" integer,
	"delta" integer,
	"verdict" text,
	"stages" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"lessons_note" text,
	"lessons_status" text DEFAULT 'pending' NOT NULL,
	"save_lesson" boolean DEFAULT true NOT NULL,
	"lesson_artefact_id" uuid,
	"memory_id" uuid,
	"certificate_code" text,
	"certificate_sig" text,
	"certificate_fields" jsonb,
	"certificate_issued_at" timestamp with time zone,
	"revoked_at" timestamp with time zone,
	"revoked_reason" text,
	"started_by" uuid,
	"expires_at" timestamp with time zone NOT NULL,
	"completed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "master_course_submissions" ADD CONSTRAINT "master_course_submissions_course_id_master_courses_id_fk" FOREIGN KEY ("course_id") REFERENCES "public"."master_courses"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "master_courses" ADD CONSTRAINT "master_courses_org_id_organisations_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organisations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "master_courses" ADD CONSTRAINT "master_courses_agent_id_agents_id_fk" FOREIGN KEY ("agent_id") REFERENCES "public"."agents"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "master_courses" ADD CONSTRAINT "master_courses_master_agent_id_agents_id_fk" FOREIGN KEY ("master_agent_id") REFERENCES "public"."agents"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "master_courses" ADD CONSTRAINT "master_courses_domain_id_capability_domains_id_fk" FOREIGN KEY ("domain_id") REFERENCES "public"."capability_domains"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "master_courses" ADD CONSTRAINT "master_courses_lesson_artefact_id_learning_artefacts_id_fk" FOREIGN KEY ("lesson_artefact_id") REFERENCES "public"."learning_artefacts"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "master_courses" ADD CONSTRAINT "master_courses_memory_id_agent_memories_id_fk" FOREIGN KEY ("memory_id") REFERENCES "public"."agent_memories"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "master_courses" ADD CONSTRAINT "master_courses_started_by_users_id_fk" FOREIGN KEY ("started_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "master_course_submissions_uq" ON "master_course_submissions" USING btree ("course_id","stage","attempt");--> statement-breakpoint
CREATE UNIQUE INDEX "master_courses_certificate_code_uq" ON "master_courses" USING btree ("certificate_code");--> statement-breakpoint
CREATE INDEX "master_courses_agent_master_idx" ON "master_courses" USING btree ("agent_id","master_id");--> statement-breakpoint
CREATE INDEX "master_courses_status_idx" ON "master_courses" USING btree ("status");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_master_courses_active_agent" ON "master_courses" USING btree ("agent_id") WHERE status in ('pre','practice','lessons','post');