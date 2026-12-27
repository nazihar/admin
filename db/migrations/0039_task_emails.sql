ALTER TYPE "public"."email_kind" ADD VALUE 'task';--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "wants_task_summary" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "tasks_summed_at" timestamp with time zone;