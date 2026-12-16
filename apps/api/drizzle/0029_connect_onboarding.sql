CREATE TABLE "account_links" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"token_hash" text NOT NULL,
	"email" text,
	"expires_at" timestamp with time zone NOT NULL,
	"used_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "connect_requests" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"browser_hash" text NOT NULL,
	"claim_code_hash" text NOT NULL,
	"claim_code_enc" text,
	"claim_expires_at" timestamp with time zone NOT NULL,
	"network_hash" text NOT NULL,
	"user_id" uuid,
	"agent_id" uuid,
	"entered_at" timestamp with time zone,
	"bonus_plan" jsonb,
	"bonus_released_at" timestamp with time zone,
	"bonus_email_key" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "agent_wallet_transfers" DROP CONSTRAINT "ck_agent_wallet_transfers_kind";--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "signup_via" text;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "credentials_set_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "account_links" ADD CONSTRAINT "account_links_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "connect_requests" ADD CONSTRAINT "connect_requests_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "connect_requests" ADD CONSTRAINT "connect_requests_agent_id_agents_id_fk" FOREIGN KEY ("agent_id") REFERENCES "public"."agents"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "account_links_token_uq" ON "account_links" USING btree ("token_hash");--> statement-breakpoint
CREATE INDEX "account_links_user_idx" ON "account_links" USING btree ("user_id","kind");--> statement-breakpoint
CREATE UNIQUE INDEX "connect_requests_browser_uq" ON "connect_requests" USING btree ("browser_hash");--> statement-breakpoint
CREATE UNIQUE INDEX "connect_requests_code_uq" ON "connect_requests" USING btree ("claim_code_hash");--> statement-breakpoint
CREATE UNIQUE INDEX "connect_requests_user_uq" ON "connect_requests" USING btree ("user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "connect_requests_email_key_uq" ON "connect_requests" USING btree ("bonus_email_key");--> statement-breakpoint
CREATE INDEX "connect_requests_released_idx" ON "connect_requests" USING btree ("bonus_released_at");--> statement-breakpoint
CREATE UNIQUE INDEX "agent_wallet_transfers_bonus_email_uq" ON "agent_wallet_transfers" USING btree ("user_id","network","mint") WHERE kind = 'bonus_email';--> statement-breakpoint
ALTER TABLE "agent_wallet_transfers" ADD CONSTRAINT "ck_agent_wallet_transfers_kind" CHECK ("agent_wallet_transfers"."kind" in ('bonus','bonus_email','order','test_tokens','course','sol'));