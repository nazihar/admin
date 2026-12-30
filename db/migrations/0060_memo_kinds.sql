CREATE TYPE "public"."memo_kind" AS ENUM('sign', 'approve', 'paper');--> statement-breakpoint
ALTER TYPE "public"."memo_event" ADD VALUE 'approved' BEFORE 'returned';--> statement-breakpoint
ALTER TYPE "public"."memo_event" ADD VALUE 'paper_added' BEFORE 'replaced';--> statement-breakpoint
ALTER TYPE "public"."memo_event" ADD VALUE 'paper_changed' BEFORE 'replaced';--> statement-breakpoint
ALTER TYPE "public"."memo_file_kind" ADD VALUE 'paper';--> statement-breakpoint
ALTER TYPE "public"."memo_file_kind" ADD VALUE 'new_paper';--> statement-breakpoint
ALTER TYPE "public"."memo_status" ADD VALUE 'paper' BEFORE 'approved';--> statement-breakpoint
ALTER TABLE "memo_templates" ADD COLUMN "kind" "memo_kind" DEFAULT 'sign' NOT NULL;--> statement-breakpoint
ALTER TABLE "memo_versions" ADD COLUMN "kind" "memo_kind" DEFAULT 'sign' NOT NULL;--> statement-breakpoint
ALTER TABLE "memo_versions" ADD COLUMN "paper_added_by" uuid;--> statement-breakpoint
ALTER TABLE "memo_versions" ADD COLUMN "paper_added_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "memo_versions" ADD COLUMN "paper_place" text;--> statement-breakpoint
ALTER TABLE "memo_versions" ADD CONSTRAINT "memo_versions_paper_added_by_users_id_fk" FOREIGN KEY ("paper_added_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "memo_versions" ADD CONSTRAINT "memo_versions_paper" CHECK (("memo_versions"."paper_added_at" is null) = ("memo_versions"."paper_added_by" is null)
        and ("memo_versions"."paper_place" is null or "memo_versions"."paper_added_at" is not null));