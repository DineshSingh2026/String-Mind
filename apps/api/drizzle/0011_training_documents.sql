CREATE TABLE "training_documents" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"agent_id" uuid NOT NULL,
	"org_id" uuid NOT NULL,
	"listing_id" uuid,
	"domain_slug" text,
	"title" text NOT NULL,
	"summary" text DEFAULT '' NOT NULL,
	"outline" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"text" text NOT NULL,
	"mime" text NOT NULL,
	"size_bytes" integer NOT NULL,
	"filename" text,
	"checksum" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "training_documents" ADD CONSTRAINT "training_documents_agent_id_agents_id_fk" FOREIGN KEY ("agent_id") REFERENCES "public"."agents"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "training_documents" ADD CONSTRAINT "training_documents_org_id_organisations_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organisations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "training_documents" ADD CONSTRAINT "training_documents_listing_id_marketplace_listings_id_fk" FOREIGN KEY ("listing_id") REFERENCES "public"."marketplace_listings"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "training_documents_agent_idx" ON "training_documents" USING btree ("agent_id");--> statement-breakpoint
CREATE INDEX "training_documents_listing_idx" ON "training_documents" USING btree ("listing_id");