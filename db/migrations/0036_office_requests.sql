CREATE TYPE "public"."office_event" AS ENUM('message', 'approved', 'started', 'done', 'refused', 'reopened', 'withdrawn');--> statement-breakpoint
CREATE TYPE "public"."office_kind" AS ENUM('equipment', 'repair', 'it_help', 'stationery', 'other');--> statement-breakpoint
CREATE TYPE "public"."office_status" AS ENUM('pending', 'new', 'in_progress', 'done', 'refused', 'withdrawn');--> statement-breakpoint
CREATE TABLE "office_events" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "office_events_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"request_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"kind" "office_event" NOT NULL,
	"message" text,
	"at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "office_events_message" CHECK ("office_events"."kind" not in ('message', 'refused', 'reopened') or length(trim(coalesce("office_events"."message", ''))) > 0)
);
--> statement-breakpoint
CREATE TABLE "office_requests" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"employee_id" uuid NOT NULL,
	"kind" "office_kind" NOT NULL,
	"subject" text NOT NULL,
	"details" text,
	"status" "office_status" NOT NULL,
	"equipment_id" uuid,
	"given_equipment_id" uuid,
	"seen_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "office_requests_pending" CHECK ("office_requests"."status" <> 'pending' or "office_requests"."kind" = 'equipment'),
	CONSTRAINT "office_requests_equipment" CHECK ("office_requests"."equipment_id" is null or "office_requests"."kind" = 'repair')
);
--> statement-breakpoint
ALTER TABLE "office_events" ADD CONSTRAINT "office_events_request_id_office_requests_id_fk" FOREIGN KEY ("request_id") REFERENCES "public"."office_requests"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "office_events" ADD CONSTRAINT "office_events_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "office_requests" ADD CONSTRAINT "office_requests_employee_id_employees_id_fk" FOREIGN KEY ("employee_id") REFERENCES "public"."employees"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "office_requests" ADD CONSTRAINT "office_requests_equipment_id_equipment_id_fk" FOREIGN KEY ("equipment_id") REFERENCES "public"."equipment"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "office_requests" ADD CONSTRAINT "office_requests_given_equipment_id_equipment_id_fk" FOREIGN KEY ("given_equipment_id") REFERENCES "public"."equipment"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "office_events_request_idx" ON "office_events" USING btree ("request_id","id");--> statement-breakpoint
CREATE INDEX "office_requests_employee_idx" ON "office_requests" USING btree ("employee_id");--> statement-breakpoint
CREATE INDEX "office_requests_open_idx" ON "office_requests" USING btree ("created_at") WHERE "office_requests"."status" in ('pending', 'new', 'in_progress');