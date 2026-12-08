-- Course payments in USDC/USDT on Solana (owned by the payments workstream). Statements separated by --> statement-breakpoint
CREATE TABLE "course_payments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"agent_id" uuid NOT NULL,
	"master_id" text NOT NULL,
	"requested_by" uuid NOT NULL,
	"save_lesson" boolean DEFAULT true NOT NULL,
	"asset" text NOT NULL,
	"mint" text NOT NULL,
	"decimals" integer NOT NULL,
	"amount_units" numeric(30, 0) NOT NULL,
	"recipient_wallet" text NOT NULL,
	"recipient_token_account" text NOT NULL,
	"reference" text NOT NULL,
	"network" text NOT NULL,
	"status" text DEFAULT 'awaiting_payment' NOT NULL,
	"receipt_id" uuid,
	"course_id" uuid,
	"failure_reason" text,
	"last_error" text,
	"ignored_signatures" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"last_checked_at" timestamp with time zone,
	"expires_at" timestamp with time zone NOT NULL,
	"paid_at" timestamp with time zone,
	"started_at" timestamp with time zone,
	"closed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ck_course_payments_asset" CHECK ("course_payments"."asset" in ('USDC','USDT')),
	CONSTRAINT "ck_course_payments_status" CHECK ("course_payments"."status" in ('awaiting_payment','paid','started','expired','cancelled','failed')),
	CONSTRAINT "ck_course_payments_amount_positive" CHECK ("course_payments"."amount_units" > 0)
);
--> statement-breakpoint
CREATE TABLE "course_payment_receipts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"payment_id" uuid NOT NULL,
	"org_id" uuid NOT NULL,
	"signature" text NOT NULL,
	"slot" bigint,
	"block_time" timestamp with time zone,
	"asset" text NOT NULL,
	"mint" text NOT NULL,
	"decimals" integer NOT NULL,
	"amount_units" numeric(30, 0) NOT NULL,
	"payer_wallet" text,
	"kind" text NOT NULL,
	"status" text NOT NULL,
	"needs_admin" boolean DEFAULT false NOT NULL,
	"refund_reason" text,
	"refund_to" text,
	"refund_signature" text,
	"refund_tx_b64" text,
	"refund_last_valid_block_height" bigint,
	"refund_attempts" integer DEFAULT 0 NOT NULL,
	"refunded_at" timestamp with time zone,
	"last_error" text,
	"resolved_by" uuid,
	"resolution_note" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ck_course_payment_receipts_asset" CHECK ("course_payment_receipts"."asset" in ('USDC','USDT')),
	CONSTRAINT "ck_course_payment_receipts_status" CHECK ("course_payment_receipts"."status" in ('accepted','refund_pending','refunding','refunded','resolved')),
	CONSTRAINT "ck_course_payment_receipts_kind" CHECK ("course_payment_receipts"."kind" in ('payment','wrong_amount','wrong_asset','late','duplicate')),
	CONSTRAINT "ck_course_payment_receipts_amount_positive" CHECK ("course_payment_receipts"."amount_units" > 0)
);
--> statement-breakpoint
ALTER TABLE "master_courses" ADD COLUMN "payment_asset" text;--> statement-breakpoint
ALTER TABLE "master_courses" ADD COLUMN "payment_amount_units" numeric(30, 0);--> statement-breakpoint
ALTER TABLE "master_courses" ADD COLUMN "payment_ref" uuid;--> statement-breakpoint
ALTER TABLE "course_payments" ADD CONSTRAINT "course_payments_org_id_organisations_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organisations"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "course_payments" ADD CONSTRAINT "course_payments_agent_id_agents_id_fk" FOREIGN KEY ("agent_id") REFERENCES "public"."agents"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "course_payments" ADD CONSTRAINT "course_payments_requested_by_users_id_fk" FOREIGN KEY ("requested_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "course_payments" ADD CONSTRAINT "course_payments_course_id_master_courses_id_fk" FOREIGN KEY ("course_id") REFERENCES "public"."master_courses"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "course_payment_receipts" ADD CONSTRAINT "course_payment_receipts_payment_id_course_payments_id_fk" FOREIGN KEY ("payment_id") REFERENCES "public"."course_payments"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "course_payment_receipts" ADD CONSTRAINT "course_payment_receipts_org_id_organisations_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organisations"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "course_payment_receipts" ADD CONSTRAINT "course_payment_receipts_resolved_by_users_id_fk" FOREIGN KEY ("resolved_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "uq_course_payments_reference" ON "course_payments" USING btree ("reference");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_course_payments_receipt" ON "course_payments" USING btree ("receipt_id") WHERE receipt_id is not null;--> statement-breakpoint
CREATE INDEX "ix_course_payments_status" ON "course_payments" USING btree ("status","created_at");--> statement-breakpoint
CREATE INDEX "ix_course_payments_org" ON "course_payments" USING btree ("org_id","created_at");--> statement-breakpoint
CREATE INDEX "ix_course_payments_agent" ON "course_payments" USING btree ("agent_id","status");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_course_payment_receipts_signature" ON "course_payment_receipts" USING btree ("signature");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_course_payment_receipts_refund_signature" ON "course_payment_receipts" USING btree ("refund_signature") WHERE refund_signature is not null;--> statement-breakpoint
CREATE INDEX "ix_course_payment_receipts_status" ON "course_payment_receipts" USING btree ("status","updated_at");--> statement-breakpoint
CREATE INDEX "ix_course_payment_receipts_payment" ON "course_payment_receipts" USING btree ("payment_id");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_master_courses_payment_ref" ON "master_courses" USING btree ("payment_ref") WHERE payment_ref is not null;
