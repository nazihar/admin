ALTER TYPE "public"."task_priority" RENAME VALUE 'normal' TO 'medium';--> statement-breakpoint
ALTER TYPE "public"."task_priority" ADD VALUE 'low' BEFORE 'medium';
