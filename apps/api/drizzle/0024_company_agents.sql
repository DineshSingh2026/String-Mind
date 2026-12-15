CREATE TABLE "company_agent_connections" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"role" text NOT NULL,
	"label" text NOT NULL,
	"method" text NOT NULL,
	"created_by" uuid NOT NULL,
	"code_hash" text,
	"code_expires_at" timestamp with time zone,
	"token_hash" text,
	"token_hint" text,
	"client_name" text,
	"client_model" text,
	"status" text DEFAULT 'pending' NOT NULL,
	"connected_at" timestamp with time zone,
	"last_used_at" timestamp with time zone,
	"expires_at" timestamp with time zone,
	"revoked_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "company_agent_questions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"connection_id" uuid,
	"user_id" uuid,
	"role" text NOT NULL,
	"channel" text NOT NULL,
	"question" text NOT NULL,
	"tool" text,
	"ok" boolean DEFAULT true NOT NULL,
	"summary" text DEFAULT '' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "daily_packs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"day" text NOT NULL,
	"status" text NOT NULL,
	"snapshot" jsonb NOT NULL,
	"checks" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"delivered_at" timestamp with time zone,
	"delivered_to" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "owner_invoices" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"number" text NOT NULL,
	"seq" integer NOT NULL,
	"source_type" text NOT NULL,
	"source_id" uuid NOT NULL,
	"org_id" uuid,
	"agent_id" uuid,
	"customer" text DEFAULT '' NOT NULL,
	"description" text NOT NULL,
	"asset" text NOT NULL,
	"amount" text NOT NULL,
	"paid_at" timestamp with time zone NOT NULL,
	"signature" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "company_agent_connections" ADD CONSTRAINT "company_agent_connections_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "company_agent_questions" ADD CONSTRAINT "company_agent_questions_connection_id_company_agent_connections_id_fk" FOREIGN KEY ("connection_id") REFERENCES "public"."company_agent_connections"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "company_agent_connections_token_uq" ON "company_agent_connections" USING btree ("token_hash") WHERE token_hash is not null;--> statement-breakpoint
CREATE UNIQUE INDEX "company_agent_connections_code_uq" ON "company_agent_connections" USING btree ("code_hash") WHERE code_hash is not null;--> statement-breakpoint
CREATE INDEX "company_agent_connections_status_idx" ON "company_agent_connections" USING btree ("status","created_at");--> statement-breakpoint
CREATE INDEX "company_agent_questions_created_idx" ON "company_agent_questions" USING btree ("created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "daily_packs_day_uq" ON "daily_packs" USING btree ("day");--> statement-breakpoint
CREATE UNIQUE INDEX "owner_invoices_number_uq" ON "owner_invoices" USING btree ("number");--> statement-breakpoint
CREATE UNIQUE INDEX "owner_invoices_seq_uq" ON "owner_invoices" USING btree ("seq");--> statement-breakpoint
CREATE UNIQUE INDEX "owner_invoices_source_uq" ON "owner_invoices" USING btree ("source_type","source_id");--> statement-breakpoint
CREATE INDEX "owner_invoices_paid_idx" ON "owner_invoices" USING btree ("paid_at");