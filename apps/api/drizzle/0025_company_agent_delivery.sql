CREATE TABLE "company_agent_deliveries" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"connection_id" uuid NOT NULL,
	"day" text NOT NULL,
	"status" text DEFAULT 'waiting' NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"last_error" text,
	"pushed_at" timestamp with time zone,
	"fetched_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "company_reports" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"connection_id" uuid,
	"user_id" uuid,
	"role" text NOT NULL,
	"title" text NOT NULL,
	"request" text NOT NULL,
	"answers" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "company_agent_connections" ADD COLUMN "webhook_url" text;--> statement-breakpoint
ALTER TABLE "company_agent_connections" ADD COLUMN "webhook_secret" text;--> statement-breakpoint
ALTER TABLE "company_agent_deliveries" ADD CONSTRAINT "company_agent_deliveries_connection_id_company_agent_connections_id_fk" FOREIGN KEY ("connection_id") REFERENCES "public"."company_agent_connections"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "company_reports" ADD CONSTRAINT "company_reports_connection_id_company_agent_connections_id_fk" FOREIGN KEY ("connection_id") REFERENCES "public"."company_agent_connections"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "company_agent_deliveries_uq" ON "company_agent_deliveries" USING btree ("connection_id","day");--> statement-breakpoint
CREATE INDEX "company_agent_deliveries_day_idx" ON "company_agent_deliveries" USING btree ("day");--> statement-breakpoint
CREATE INDEX "company_reports_created_idx" ON "company_reports" USING btree ("created_at");