CREATE TYPE "public"."correction_kind" AS ENUM('times', 'home');--> statement-breakpoint
CREATE TABLE "attendance_corrections" (
	"request_id" uuid PRIMARY KEY NOT NULL,
	"kind" "correction_kind" NOT NULL,
	"date" date NOT NULL,
	"started_at" time(0),
	"ended_at" time(0),
	"note" text NOT NULL,
	CONSTRAINT "attendance_corrections_times" CHECK (case when "attendance_corrections"."kind" = 'times' then "attendance_corrections"."started_at" is not null and "attendance_corrections"."ended_at" is not null and "attendance_corrections"."started_at" < "attendance_corrections"."ended_at" else "attendance_corrections"."started_at" is null and "attendance_corrections"."ended_at" is null end)
);
--> statement-breakpoint
ALTER TABLE "attendance_corrections" ADD CONSTRAINT "attendance_corrections_request_id_requests_id_fk" FOREIGN KEY ("request_id") REFERENCES "public"."requests"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "attendance_corrections_date_idx" ON "attendance_corrections" USING btree ("date");