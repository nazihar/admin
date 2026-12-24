CREATE TYPE "public"."leave_grant" AS ENUM('yearly', 'earned', 'none');--> statement-breakpoint
CREATE TABLE "holidays" (
	"date" date PRIMARY KEY NOT NULL,
	"name" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "leave_types" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"grant" "leave_grant" NOT NULL,
	"days_per_year" numeric(5, 1),
	"work_days_per_day" integer,
	"most_days" numeric(5, 1),
	"counts_days_off" boolean DEFAULT false NOT NULL,
	"instructions" text,
	"active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "leave_types_yearly" CHECK (("leave_types"."grant" = 'yearly') = ("leave_types"."days_per_year" is not null)),
	CONSTRAINT "leave_types_earned" CHECK (("leave_types"."grant" = 'earned') = ("leave_types"."work_days_per_day" is not null and "leave_types"."most_days" is not null)),
	CONSTRAINT "leave_types_positive" CHECK ("leave_types"."days_per_year" > 0 and "leave_types"."work_days_per_day" > 0 and "leave_types"."most_days" > 0)
);
--> statement-breakpoint
CREATE TABLE "office_settings" (
	"id" boolean PRIMARY KEY DEFAULT true NOT NULL,
	"weekend" jsonb DEFAULT '[5,6]'::jsonb NOT NULL,
	"leave_starts_on" date DEFAULT (now() at time zone 'Asia/Dhaka')::date NOT NULL,
	CONSTRAINT "office_settings_one_row" CHECK ("office_settings"."id")
);
--> statement-breakpoint
CREATE UNIQUE INDEX "leave_types_name_key" ON "leave_types" USING btree (lower("name"));--> statement-breakpoint
INSERT INTO "office_settings" DEFAULT VALUES;--> statement-breakpoint
-- The legal minimums in Bangladesh, as a start. HR can change them in settings.
INSERT INTO "leave_types" ("name", "grant", "days_per_year", "work_days_per_day", "most_days", "counts_days_off", "instructions", "created_at") VALUES
	('Casual leave', 'yearly', 10, NULL, NULL, false, NULL, now()),
	('Sick leave', 'yearly', 14, NULL, NULL, false, 'Give HR a doctor''s certificate.', now() + interval '1 millisecond'),
	('Annual leave', 'earned', NULL, 18, 60, true, NULL, now() + interval '2 milliseconds'),
	('Maternity leave', 'none', NULL, NULL, NULL, true, 'Talk to HR first. They check the dates with you.', now() + interval '3 milliseconds');
