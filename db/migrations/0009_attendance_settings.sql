CREATE TABLE "device_numbers" (
	"employee_id" uuid PRIMARY KEY NOT NULL,
	"device_number" text NOT NULL,
	CONSTRAINT "device_numbers_device_number_unique" UNIQUE("device_number")
);
--> statement-breakpoint
CREATE TABLE "employee_shifts" (
	"employee_id" uuid NOT NULL,
	"effective_from" date NOT NULL,
	"shift_id" uuid NOT NULL,
	CONSTRAINT "employee_shifts_employee_id_effective_from_pk" PRIMARY KEY("employee_id","effective_from")
);
--> statement-breakpoint
CREATE TABLE "shift_times" (
	"shift_id" uuid NOT NULL,
	"effective_from" date NOT NULL,
	"starts_at" time(0) NOT NULL,
	"ends_at" time(0) NOT NULL,
	"grace_minutes" smallint NOT NULL,
	"full_day_hours" numeric(3, 1) NOT NULL,
	CONSTRAINT "shift_times_shift_id_effective_from_pk" PRIMARY KEY("shift_id","effective_from"),
	CONSTRAINT "shift_times_same_day" CHECK ("shift_times"."starts_at" < "shift_times"."ends_at" and "shift_times"."grace_minutes" >= 0 and "shift_times"."full_day_hours" >= 0)
);
--> statement-breakpoint
CREATE TABLE "shifts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "office_settings" ADD COLUMN "usual_shift_id" uuid;--> statement-breakpoint
-- Common office hours, as a start. HR can change them in settings.
WITH "shift" AS (
	INSERT INTO "shifts" ("name") VALUES ('Office hours') RETURNING "id"
), "times" AS (
	INSERT INTO "shift_times" ("shift_id", "effective_from", "starts_at", "ends_at", "grace_minutes", "full_day_hours")
	SELECT "id", (now() at time zone 'Asia/Dhaka')::date, '09:00', '18:00', 10, 6 FROM "shift"
)
UPDATE "office_settings" SET "usual_shift_id" = (SELECT "id" FROM "shift");--> statement-breakpoint
ALTER TABLE "office_settings" ALTER COLUMN "usual_shift_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "office_settings" ADD COLUMN "attendance_starts_on" date DEFAULT (now() at time zone 'Asia/Dhaka')::date NOT NULL;--> statement-breakpoint
ALTER TABLE "device_numbers" ADD CONSTRAINT "device_numbers_employee_id_employees_id_fk" FOREIGN KEY ("employee_id") REFERENCES "public"."employees"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "employee_shifts" ADD CONSTRAINT "employee_shifts_employee_id_employees_id_fk" FOREIGN KEY ("employee_id") REFERENCES "public"."employees"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "employee_shifts" ADD CONSTRAINT "employee_shifts_shift_id_shifts_id_fk" FOREIGN KEY ("shift_id") REFERENCES "public"."shifts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "shift_times" ADD CONSTRAINT "shift_times_shift_id_shifts_id_fk" FOREIGN KEY ("shift_id") REFERENCES "public"."shifts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "shifts_name_key" ON "shifts" USING btree (lower("name"));--> statement-breakpoint
ALTER TABLE "office_settings" ADD CONSTRAINT "office_settings_usual_shift_id_shifts_id_fk" FOREIGN KEY ("usual_shift_id") REFERENCES "public"."shifts"("id") ON DELETE no action ON UPDATE no action;