CREATE TYPE "public"."project_kind" AS ENUM('joining', 'leaving');--> statement-breakpoint
CREATE TYPE "public"."template_doer" AS ENUM('self', 'manager', 'hr', 'it', 'someone');--> statement-breakpoint
CREATE TABLE "template_tasks" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"template_id" uuid NOT NULL,
	"title" text NOT NULL,
	"details" text,
	"days" smallint,
	"doer" "template_doer" NOT NULL,
	"person_id" uuid,
	"priority" "task_priority" DEFAULT 'normal' NOT NULL,
	"steps" text[] DEFAULT '{}' NOT NULL,
	CONSTRAINT "template_tasks_person" CHECK (("template_tasks"."doer" = 'someone') = ("template_tasks"."person_id" is not null))
);
--> statement-breakpoint
CREATE TABLE "templates" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"description" text,
	"kind" "project_kind",
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "templates_kind_unique" UNIQUE("kind")
);
--> statement-breakpoint
ALTER TABLE "projects" ADD COLUMN "kind" "project_kind";--> statement-breakpoint
ALTER TABLE "projects" ADD COLUMN "about_id" uuid;--> statement-breakpoint
ALTER TABLE "projects" ADD COLUMN "about_date" date;--> statement-breakpoint
ALTER TABLE "template_tasks" ADD CONSTRAINT "template_tasks_template_id_templates_id_fk" FOREIGN KEY ("template_id") REFERENCES "public"."templates"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "template_tasks" ADD CONSTRAINT "template_tasks_person_id_employees_id_fk" FOREIGN KEY ("person_id") REFERENCES "public"."employees"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "template_tasks_template_idx" ON "template_tasks" USING btree ("template_id");--> statement-breakpoint
ALTER TABLE "projects" ADD CONSTRAINT "projects_about_id_employees_id_fk" FOREIGN KEY ("about_id") REFERENCES "public"."employees"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "projects_about_idx" ON "projects" USING btree ("about_id");--> statement-breakpoint
ALTER TABLE "projects" ADD CONSTRAINT "projects_about" CHECK (("projects"."kind" is null) = ("projects"."about_id" is null)
        and ("projects"."kind" is null) = ("projects"."about_date" is null)
        and ("projects"."kind" is null or not "projects"."is_open"));--> statement-breakpoint
-- The usual tasks for joining and leaving become two templates. IT now
-- prepares computers and accounts, which it couldn't be given before.
INSERT INTO "templates" ("name", "description", "kind") VALUES
	('Joining', 'What has to be done when someone new starts. Days count from the joining date.', 'joining'),
	('Leaving', 'What has to be done when someone leaves. Days count from their last day.', 'leaving');--> statement-breakpoint
INSERT INTO "template_tasks" ("template_id", "title", "details", "days", "doer", "person_id")
SELECT "templates"."id", "usual"."title", "usual"."details", "usual"."days",
	CASE WHEN "usual"."doer" = 'hr' AND "usual"."title" IN ('Prepare a computer and an email account', 'Close their email and other accounts')
		THEN 'it' ELSE "usual"."doer"::text END::"template_doer",
	"usual"."person_id"
FROM "usual_tasks" "usual"
INNER JOIN "templates" ON "templates"."kind"::text = "usual"."kind"::text
WHERE "usual"."active";--> statement-breakpoint
-- Each checklist becomes a project about that person, with the same tasks.
INSERT INTO "projects" ("id", "name", "owner_id", "created_at", "closed_at", "kind", "about_id", "about_date")
SELECT "list"."id",
	CASE "list"."kind" WHEN 'joining' THEN 'Joining: ' ELSE 'Leaving: ' END || "person"."full_name",
	coalesce("starter"."employee_id", "list"."employee_id"),
	"list"."created_at",
	coalesce("list"."cancelled_at", (
		SELECT max("task"."done_at") FROM "checklist_tasks" "task"
		WHERE "task"."checklist_id" = "list"."id"
		HAVING bool_and("task"."done_at" IS NOT NULL)
	)),
	"list"."kind"::text::"project_kind", "list"."employee_id", "list"."date"
FROM "checklists" "list"
INNER JOIN "employees" "person" ON "person"."id" = "list"."employee_id"
INNER JOIN "users" "starter" ON "starter"."id" = "list"."started_by";--> statement-breakpoint
INSERT INTO "tasks" ("id", "title", "details", "status", "due_on", "assignee_id", "team", "given_by", "project_id", "created_at", "closed_at")
SELECT "task"."id", "task"."title", "task"."details",
	CASE WHEN "task"."done_at" IS NOT NULL THEN 'done' WHEN "list"."cancelled_at" IS NOT NULL THEN 'cancelled' ELSE 'todo' END::"task_status",
	"task"."due_on", "task"."assignee_id",
	CASE WHEN "task"."assignee_id" IS NULL THEN 'hr' END::"task_team",
	"list"."started_by", "list"."id", "list"."created_at",
	coalesce("task"."done_at", "list"."cancelled_at")
FROM "checklist_tasks" "task"
INNER JOIN "checklists" "list" ON "list"."id" = "task"."checklist_id";--> statement-breakpoint
INSERT INTO "task_events" ("task_id", "user_id", "kind", "at")
SELECT "task"."id", "list"."started_by", 'created', "list"."created_at"
FROM "checklist_tasks" "task"
INNER JOIN "checklists" "list" ON "list"."id" = "task"."checklist_id";--> statement-breakpoint
INSERT INTO "task_events" ("task_id", "user_id", "kind", "at")
SELECT "id", "done_by", 'done', "done_at" FROM "checklist_tasks" WHERE "done_at" IS NOT NULL;--> statement-breakpoint
-- What happened before isn't news under the bell.
INSERT INTO "task_views" ("task_id", "user_id", "seen_event")
SELECT "task"."id", "users"."id", (SELECT max("event"."id") FROM "task_events" "event" WHERE "event"."task_id" = "task"."id")
FROM "checklist_tasks" "task"
INNER JOIN "checklists" "list" ON "list"."id" = "task"."checklist_id"
INNER JOIN "users" ON "users"."id" = "list"."started_by" OR "users"."employee_id" = "task"."assignee_id";
