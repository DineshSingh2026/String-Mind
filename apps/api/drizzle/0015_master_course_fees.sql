ALTER TABLE "master_courses" ADD COLUMN "fee_amount" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "master_courses" ADD COLUMN "payment_status" text DEFAULT 'free' NOT NULL;--> statement-breakpoint
ALTER TABLE "master_courses" ADD COLUMN "payment_tx_id" uuid;--> statement-breakpoint
ALTER TABLE "master_courses" ADD COLUMN "refund_tx_id" uuid;--> statement-breakpoint
ALTER TABLE "master_courses" ADD COLUMN "refunded_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "master_courses" ADD COLUMN "refund_reason" text;