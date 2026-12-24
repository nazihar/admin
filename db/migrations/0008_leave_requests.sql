CREATE TYPE "public"."half_day" AS ENUM('morning', 'afternoon');--> statement-breakpoint
ALTER TYPE "public"."request_status" ADD VALUE 'cancelled';--> statement-breakpoint
CREATE TABLE "leave_requests" (
	"request_id" uuid PRIMARY KEY NOT NULL,
	"type_id" uuid NOT NULL,
	"starts_on" date NOT NULL,
	"ends_on" date NOT NULL,
	"half_day" "half_day",
	"days_by_year" jsonb NOT NULL,
	"note" text,
	CONSTRAINT "leave_requests_dates" CHECK ("leave_requests"."starts_on" <= "leave_requests"."ends_on" and ("leave_requests"."half_day" is null or "leave_requests"."starts_on" = "leave_requests"."ends_on"))
);
--> statement-breakpoint
ALTER TABLE "requests" DROP CONSTRAINT "requests_decision_recorded";--> statement-breakpoint
ALTER TABLE "leave_requests" ADD CONSTRAINT "leave_requests_request_id_requests_id_fk" FOREIGN KEY ("request_id") REFERENCES "public"."requests"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "leave_requests" ADD CONSTRAINT "leave_requests_type_id_leave_types_id_fk" FOREIGN KEY ("type_id") REFERENCES "public"."leave_types"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "leave_requests_dates_idx" ON "leave_requests" USING btree ("starts_on","ends_on");--> statement-breakpoint
ALTER TABLE "requests" ADD CONSTRAINT "requests_decision_recorded" CHECK (case when "requests"."status" in ('pending', 'withdrawn') then "requests"."decided_by" is null and "requests"."decided_at" is null else "requests"."decided_by" is not null and "requests"."decided_at" is not null end);