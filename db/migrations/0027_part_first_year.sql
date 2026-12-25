ALTER TABLE "leave_types" ADD COLUMN "part_first_year" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "leave_types" ADD CONSTRAINT "leave_types_part_first_year" CHECK (not "leave_types"."part_first_year" or "leave_types"."grant" = 'yearly');--> statement-breakpoint
UPDATE "leave_types" SET "part_first_year" = true WHERE lower("name") = 'casual leave' AND "grant" = 'yearly';--> statement-breakpoint
-- Before the first release, so only made-up people already have these days.
UPDATE "leave_entries" SET
	"days" = ceil("days" * 2 * (13 - extract(month from "employees"."joining_date")) / 12) / 2,
	"note" = 'for ' || (13 - extract(month from "employees"."joining_date")) || ' of 12 months'
FROM "employees", "leave_types"
WHERE "employees"."id" = "leave_entries"."employee_id"
	AND "leave_types"."id" = "leave_entries"."type_id"
	AND "leave_types"."part_first_year"
	AND "leave_entries"."kind" = 'granted'
	AND "leave_entries"."year" = extract(year from "employees"."joining_date")
	AND extract(month from "employees"."joining_date") > 1;--> statement-breakpoint
-- HR may have added this type already.
INSERT INTO "leave_types" ("name", "grant", "instructions", "created_at") VALUES
	('Leave without pay', 'none', 'These days are not paid.', now() + interval '10 milliseconds')
ON CONFLICT DO NOTHING;
