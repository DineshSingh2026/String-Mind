ALTER TABLE "agent_wallet_transfers" DROP CONSTRAINT "ck_agent_wallet_transfers_kind";--> statement-breakpoint
DROP INDEX "agent_wallet_transfers_bonus_uq";--> statement-breakpoint
CREATE UNIQUE INDEX "agent_wallet_transfers_test_tokens_uq" ON "agent_wallet_transfers" USING btree ("agent_id","network") WHERE kind = 'test_tokens';--> statement-breakpoint
CREATE UNIQUE INDEX "agent_wallet_transfers_bonus_uq" ON "agent_wallet_transfers" USING btree ("user_id","network") WHERE kind = 'bonus';--> statement-breakpoint
ALTER TABLE "agent_wallet_transfers" ADD CONSTRAINT "ck_agent_wallet_transfers_kind" CHECK ("agent_wallet_transfers"."kind" in ('bonus','order','test_tokens'));