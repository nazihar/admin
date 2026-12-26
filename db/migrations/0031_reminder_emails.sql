ALTER TYPE "public"."email_kind" ADD VALUE 'reminder' BEFORE 'request_answered';--> statement-breakpoint
ALTER TABLE "emails" ADD COLUMN "request_ids" uuid[] DEFAULT '{}' NOT NULL;