CREATE TABLE "agent_wallet_transfers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"kind" text NOT NULL,
	"user_id" uuid NOT NULL,
	"agent_id" uuid NOT NULL,
	"order_id" uuid,
	"from_address" text NOT NULL,
	"to_address" text NOT NULL,
	"mint" text NOT NULL,
	"decimals" integer NOT NULL,
	"network" text NOT NULL,
	"amount" integer NOT NULL,
	"amount_units" text NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"signature" text,
	"raw_tx" text,
	"last_valid_block_height" bigint,
	"attempts" integer DEFAULT 0 NOT NULL,
	"note" text,
	"confirmed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ck_agent_wallet_transfers_kind" CHECK ("agent_wallet_transfers"."kind" in ('bonus','order'))
);
--> statement-breakpoint
ALTER TABLE "agent_wallet_transfers" ADD CONSTRAINT "agent_wallet_transfers_agent_id_agents_id_fk" FOREIGN KEY ("agent_id") REFERENCES "public"."agents"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agent_wallet_transfers" ADD CONSTRAINT "agent_wallet_transfers_order_id_idle_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."idle_orders"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "agent_wallet_transfers_bonus_uq" ON "agent_wallet_transfers" USING btree ("user_id") WHERE kind = 'bonus';--> statement-breakpoint
CREATE UNIQUE INDEX "agent_wallet_transfers_order_uq" ON "agent_wallet_transfers" USING btree ("order_id") WHERE kind = 'order';--> statement-breakpoint
CREATE INDEX "agent_wallet_transfers_status_idx" ON "agent_wallet_transfers" USING btree ("status","created_at");--> statement-breakpoint
CREATE INDEX "agent_wallet_transfers_agent_idx" ON "agent_wallet_transfers" USING btree ("agent_id","created_at");