ALTER TABLE "agent_wallet_transfers" DROP CONSTRAINT "ck_agent_wallet_transfers_kind";--> statement-breakpoint
ALTER TABLE "course_payment_receipts" DROP CONSTRAINT "ck_course_payment_receipts_asset";--> statement-breakpoint
ALTER TABLE "course_payments" DROP CONSTRAINT "ck_course_payments_asset";--> statement-breakpoint
DROP INDEX "agent_wallet_transfers_bonus_uq";--> statement-breakpoint
DROP INDEX "agent_wallet_transfers_test_tokens_uq";--> statement-breakpoint
ALTER TABLE "game_skill_fees" ALTER COLUMN "fee" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "agent_wallet_transfers" ADD COLUMN "course_payment_id" uuid;--> statement-breakpoint
ALTER TABLE "agent_wallet_transfers" ADD COLUMN "asset" text DEFAULT 'IDLE' NOT NULL;--> statement-breakpoint
ALTER TABLE "game_skill_fees" ADD COLUMN "usd_units" text;--> statement-breakpoint
ALTER TABLE "game_skill_purchases" ADD COLUMN "asset" text DEFAULT 'IDLE' NOT NULL;--> statement-breakpoint
ALTER TABLE "game_skill_purchases" ADD COLUMN "price" text;--> statement-breakpoint
ALTER TABLE "idle_orders" ADD COLUMN "asset" text DEFAULT 'IDLE' NOT NULL;--> statement-breakpoint
ALTER TABLE "idle_orders" ADD COLUMN "price" text;--> statement-breakpoint
ALTER TABLE "agent_wallet_transfers" ADD CONSTRAINT "agent_wallet_transfers_course_payment_id_course_payments_id_fk" FOREIGN KEY ("course_payment_id") REFERENCES "public"."course_payments"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "agent_wallet_transfers_sol_uq" ON "agent_wallet_transfers" USING btree ("agent_id","network") WHERE kind = 'sol';--> statement-breakpoint
CREATE UNIQUE INDEX "agent_wallet_transfers_course_uq" ON "agent_wallet_transfers" USING btree ("course_payment_id") WHERE kind = 'course';--> statement-breakpoint
CREATE UNIQUE INDEX "agent_wallet_transfers_bonus_uq" ON "agent_wallet_transfers" USING btree ("user_id","network","mint") WHERE kind = 'bonus';--> statement-breakpoint
CREATE UNIQUE INDEX "agent_wallet_transfers_test_tokens_uq" ON "agent_wallet_transfers" USING btree ("agent_id","network","mint") WHERE kind = 'test_tokens';--> statement-breakpoint
ALTER TABLE "agent_wallet_transfers" ADD CONSTRAINT "ck_agent_wallet_transfers_kind" CHECK ("agent_wallet_transfers"."kind" in ('bonus','order','test_tokens','course','sol'));--> statement-breakpoint
ALTER TABLE "course_payment_receipts" ADD CONSTRAINT "ck_course_payment_receipts_asset" CHECK ("course_payment_receipts"."asset" in ('USDC','USDT','IDLE'));--> statement-breakpoint
ALTER TABLE "course_payments" ADD CONSTRAINT "ck_course_payments_asset" CHECK ("course_payments"."asset" in ('USDC','USDT','IDLE'));--> statement-breakpoint
UPDATE "idle_orders" SET "price" = "fee"::text WHERE "price" IS NULL;--> statement-breakpoint
UPDATE "game_skill_purchases" SET "price" = "fee"::text WHERE "price" IS NULL AND "fee" > 0;
