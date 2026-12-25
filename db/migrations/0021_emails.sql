CREATE TYPE "public"."email_kind" AS ENUM('invitation', 'request_sent', 'request_answered');--> statement-breakpoint
CREATE TABLE "emails" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"kind" "email_kind" NOT NULL,
	"subject" text NOT NULL,
	"text" text NOT NULL,
	"button" text NOT NULL,
	"path" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"sent_at" timestamp with time zone,
	"failed_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "emails" ADD CONSTRAINT "emails_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "emails_waiting_idx" ON "emails" USING btree ("created_at") WHERE "emails"."sent_at" is null and "emails"."failed_at" is null;--> statement-breakpoint
CREATE INDEX "emails_sent_idx" ON "emails" USING btree ("sent_at");