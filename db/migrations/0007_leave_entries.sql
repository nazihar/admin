CREATE TYPE "public"."leave_entry_kind" AS ENUM('granted', 'corrected', 'used', 'returned');--> statement-breakpoint
CREATE TABLE "leave_entries" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"employee_id" uuid NOT NULL,
	"type_id" uuid NOT NULL,
	"kind" "leave_entry_kind" NOT NULL,
	"year" integer NOT NULL,
	"days" numeric(5, 1) NOT NULL,
	"note" text,
	"request_id" uuid,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "leave_entries_request" CHECK (("leave_entries"."kind" in ('used', 'returned')) = ("leave_entries"."request_id" is not null)),
	CONSTRAINT "leave_entries_correction" CHECK ("leave_entries"."kind" <> 'corrected' or ("leave_entries"."created_by" is not null and length(trim(coalesce("leave_entries"."note", ''))) > 0))
);
--> statement-breakpoint
ALTER TABLE "leave_entries" ADD CONSTRAINT "leave_entries_employee_id_employees_id_fk" FOREIGN KEY ("employee_id") REFERENCES "public"."employees"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "leave_entries" ADD CONSTRAINT "leave_entries_type_id_leave_types_id_fk" FOREIGN KEY ("type_id") REFERENCES "public"."leave_types"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "leave_entries" ADD CONSTRAINT "leave_entries_request_id_requests_id_fk" FOREIGN KEY ("request_id") REFERENCES "public"."requests"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "leave_entries" ADD CONSTRAINT "leave_entries_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "leave_entries_balance_idx" ON "leave_entries" USING btree ("employee_id","type_id","year");--> statement-breakpoint
CREATE UNIQUE INDEX "leave_entries_one_grant_key" ON "leave_entries" USING btree ("employee_id","type_id","year") WHERE "leave_entries"."kind" = 'granted';