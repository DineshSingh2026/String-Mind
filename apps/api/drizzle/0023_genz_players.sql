CREATE TABLE "idle_orders" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"agent_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"game_id" text NOT NULL,
	"level" text NOT NULL,
	"fee" bigint NOT NULL,
	"amount_units" text NOT NULL,
	"mint" text NOT NULL,
	"decimals" integer NOT NULL,
	"network" text NOT NULL,
	"recipient_wallet" text NOT NULL,
	"reference" text NOT NULL,
	"status" text DEFAULT 'awaiting_payment' NOT NULL,
	"note" text,
	"signature" text,
	"purchase_id" uuid,
	"expires_at" timestamp with time zone NOT NULL,
	"paid_at" timestamp with time zone,
	"last_checked_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "idle_transfers" (
	"signature" text PRIMARY KEY NOT NULL,
	"order_id" uuid NOT NULL,
	"amount_units" text NOT NULL,
	"payer_wallet" text,
	"block_time" timestamp with time zone,
	"kind" text NOT NULL,
	"needs_attention" boolean DEFAULT false NOT NULL,
	"handled_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "partner_passes" (
	"jti" text PRIMARY KEY NOT NULL,
	"partner" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "access_level" text DEFAULT 'full' NOT NULL;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "partner" text;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "partner_user_id" text;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "partner_wallet" text;--> statement-breakpoint
ALTER TABLE "idle_orders" ADD CONSTRAINT "idle_orders_org_id_organisations_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organisations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "idle_orders" ADD CONSTRAINT "idle_orders_agent_id_agents_id_fk" FOREIGN KEY ("agent_id") REFERENCES "public"."agents"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "idle_transfers" ADD CONSTRAINT "idle_transfers_order_id_idle_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."idle_orders"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "idle_orders_reference_uq" ON "idle_orders" USING btree ("reference");--> statement-breakpoint
CREATE INDEX "idle_orders_org_idx" ON "idle_orders" USING btree ("org_id","created_at");--> statement-breakpoint
CREATE INDEX "idle_orders_status_idx" ON "idle_orders" USING btree ("status","created_at");--> statement-breakpoint
CREATE INDEX "idle_transfers_order_idx" ON "idle_transfers" USING btree ("order_id");--> statement-breakpoint
CREATE UNIQUE INDEX "users_partner_uq" ON "users" USING btree ("partner","partner_user_id");--> statement-breakpoint
ALTER TABLE "game_skill_purchases" DROP COLUMN "transaction_id";