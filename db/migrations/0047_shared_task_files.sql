ALTER TABLE "attached_files" DROP CONSTRAINT "attached_files_pkey";--> statement-breakpoint
ALTER TABLE "attached_files" ALTER COLUMN "file_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "attached_files" ADD COLUMN "is_for_next" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "attached_files" ADD CONSTRAINT "attached_files_once" UNIQUE NULLS NOT DISTINCT("file_id","task_id");