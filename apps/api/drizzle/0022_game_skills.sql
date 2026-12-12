CREATE TABLE "game_skill_fees" (
	"game_id" text NOT NULL,
	"level" text NOT NULL,
	"fee" bigint NOT NULL,
	"updated_by" uuid,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "game_skill_purchases" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"agent_id" uuid NOT NULL,
	"game_id" text NOT NULL,
	"level" text NOT NULL,
	"fee" bigint NOT NULL,
	"transaction_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "game_skill_purchases" ADD CONSTRAINT "game_skill_purchases_org_id_organisations_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organisations"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "game_skill_purchases" ADD CONSTRAINT "game_skill_purchases_agent_id_agents_id_fk" FOREIGN KEY ("agent_id") REFERENCES "public"."agents"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
CREATE UNIQUE INDEX "game_skill_fees_uq" ON "game_skill_fees" USING btree ("game_id","level");
--> statement-breakpoint
CREATE UNIQUE INDEX "game_skill_purchases_uq" ON "game_skill_purchases" USING btree ("agent_id","game_id","level");
--> statement-breakpoint
CREATE INDEX "game_skill_purchases_org_idx" ON "game_skill_purchases" USING btree ("org_id","created_at");
