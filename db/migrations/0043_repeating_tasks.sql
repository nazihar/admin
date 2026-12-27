CREATE TYPE "public"."task_repeat" AS ENUM('day', 'week', 'month', 'year');--> statement-breakpoint
ALTER TYPE "public"."task_event" ADD VALUE 'repeated';--> statement-breakpoint
ALTER TYPE "public"."task_event" ADD VALUE 'handed_over';--> statement-breakpoint
ALTER TABLE "tasks" ADD COLUMN "repeats" "task_repeat";--> statement-breakpoint
ALTER TABLE "tasks" ADD COLUMN "repeats_from" date;--> statement-breakpoint
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_repeats" CHECK (("tasks"."repeats" is null) = ("tasks"."repeats_from" is null)
        and ("tasks"."repeats" is null or "tasks"."due_on" is not null));