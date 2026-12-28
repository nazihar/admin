ALTER TYPE "public"."email_kind" ADD VALUE 'news';--> statement-breakpoint
ALTER TYPE "public"."email_kind" ADD VALUE 'morning';--> statement-breakpoint
CREATE TABLE "email_ways" (
	"kind" text PRIMARY KEY NOT NULL,
	"way" text NOT NULL
);
--> statement-breakpoint
ALTER TABLE "emails" ADD COLUMN "news_kind" text;--> statement-breakpoint
ALTER TABLE "emails" ADD COLUMN "must_act" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "emails" ADD COLUMN "topics" text[] DEFAULT '{}' NOT NULL;--> statement-breakpoint
ALTER TABLE "news" ADD COLUMN "summed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "news" ADD COLUMN "reminded_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "notices" ADD COLUMN "is_important" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "office_settings" ADD COLUMN "reminder_days" integer DEFAULT 2 NOT NULL;--> statement-breakpoint
ALTER TABLE "office_settings" ADD COLUMN "emails_notices" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "wants_answers" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "wants_memos" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "wants_followed" boolean DEFAULT true NOT NULL;--> statement-breakpoint
CREATE INDEX "emails_path_idx" ON "emails" USING btree ("path");