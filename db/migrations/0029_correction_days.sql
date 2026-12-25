ALTER TABLE "attendance_corrections" ADD COLUMN "ends_on" date;--> statement-breakpoint
UPDATE "attendance_corrections" SET "ends_on" = "date";--> statement-breakpoint
ALTER TABLE "attendance_corrections" ALTER COLUMN "ends_on" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "attendance_corrections" ADD CONSTRAINT "attendance_corrections_days" CHECK ("attendance_corrections"."date" <= "attendance_corrections"."ends_on" and ("attendance_corrections"."kind" <> 'times' or "attendance_corrections"."date" = "attendance_corrections"."ends_on"));
