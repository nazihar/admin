CREATE TYPE "public"."checklist_kind" AS ENUM('joining', 'leaving');--> statement-breakpoint
CREATE TYPE "public"."task_doer" AS ENUM('hr', 'manager', 'self', 'someone');--> statement-breakpoint
CREATE TABLE "usual_tasks" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"kind" "checklist_kind" NOT NULL,
	"title" text NOT NULL,
	"details" text,
	"days" smallint NOT NULL,
	"doer" "task_doer" NOT NULL,
	"person_id" uuid,
	"active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "usual_tasks_person" CHECK (("usual_tasks"."doer" = 'someone') = ("usual_tasks"."person_id" is not null))
);
--> statement-breakpoint
ALTER TABLE "usual_tasks" ADD CONSTRAINT "usual_tasks_person_id_employees_id_fk" FOREIGN KEY ("person_id") REFERENCES "public"."employees"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
-- Common tasks, as a start. HR can change them in settings.
INSERT INTO "usual_tasks" ("kind", "title", "details", "days", "doer") VALUES
	('joining', 'Prepare the appointment letter', NULL, -7, 'hr'),
	('joining', 'Prepare a computer and an email account', NULL, -3, 'hr'),
	('joining', 'Collect NID, photos and certificates', NULL, 0, 'hr'),
	('joining', 'Add them to the attendance device', 'Save the device number on their record too.', 0, 'hr'),
	('joining', 'Introduce them to the team and their work', NULL, 0, 'manager'),
	('joining', 'Check your record and add an emergency contact', NULL, 3, 'self'),
	('joining', 'Talk about how the first month went', NULL, 30, 'manager'),
	('leaving', 'Accept the resignation in writing', NULL, -30, 'hr'),
	('leaving', 'Agree who takes over their work', NULL, -14, 'manager'),
	('leaving', 'Hand over your work and files', NULL, -2, 'self'),
	('leaving', 'Collect company equipment and the ID card', NULL, 0, 'hr'),
	('leaving', 'Close their email and other accounts', NULL, 0, 'hr'),
	('leaving', 'Remove them from the attendance device', NULL, 1, 'hr'),
	('leaving', 'Work out the final payment', NULL, 7, 'hr'),
	('leaving', 'Give the experience certificate', NULL, 7, 'hr');
