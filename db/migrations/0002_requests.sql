CREATE TYPE "public"."request_kind" AS ENUM('profile_change', 'leave', 'attendance_correction');--> statement-breakpoint
CREATE TYPE "public"."request_status" AS ENUM('pending', 'approved', 'refused', 'withdrawn');--> statement-breakpoint
CREATE TABLE "requests" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"kind" "request_kind" NOT NULL,
	"status" "request_status" DEFAULT 'pending' NOT NULL,
	"employee_id" uuid NOT NULL,
	"section" text,
	"before" jsonb NOT NULL,
	"after" jsonb NOT NULL,
	"decided_by" uuid,
	"decided_at" timestamp with time zone,
	"reason" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "requests_profile_change_section" CHECK (("requests"."kind" = 'profile_change') = ("requests"."section" is not null)),
	CONSTRAINT "requests_decision_recorded" CHECK (("requests"."status" in ('approved', 'refused')) = ("requests"."decided_by" is not null and "requests"."decided_at" is not null)),
	CONSTRAINT "requests_refusal_has_reason" CHECK ("requests"."status" <> 'refused' or length(trim(coalesce("requests"."reason", ''))) > 0)
);
--> statement-breakpoint
ALTER TABLE "requests" ADD CONSTRAINT "requests_employee_id_employees_id_fk" FOREIGN KEY ("employee_id") REFERENCES "public"."employees"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "requests" ADD CONSTRAINT "requests_decided_by_users_id_fk" FOREIGN KEY ("decided_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "requests_status_idx" ON "requests" USING btree ("status","created_at");--> statement-breakpoint
CREATE INDEX "requests_employee_idx" ON "requests" USING btree ("employee_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "requests_one_pending_change_key" ON "requests" USING btree ("employee_id","section") WHERE "requests"."kind" = 'profile_change' and "requests"."status" = 'pending';