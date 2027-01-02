-- Employee IDs start with NG- and not with NZ-. The number stays as HR chose
-- it, and the ID is made from it again for everyone.
ALTER TABLE "employees" drop column "code";--> statement-breakpoint
ALTER TABLE "employees" ADD COLUMN "code" text GENERATED ALWAYS AS ('NG-' || lpad(number::text, greatest(4, length(number::text)), '0')) STORED NOT NULL;--> statement-breakpoint
-- Dropping the column dropped this rule with it.
ALTER TABLE "employees" ADD CONSTRAINT "employees_code_unique" UNIQUE("code");--> statement-breakpoint
-- The bell and waiting emails link to people by their ID.
UPDATE "news" SET "path" = regexp_replace("path", '^/employees/NZ-', '/employees/NG-') WHERE "path" LIKE '/employees/NZ-%';--> statement-breakpoint
UPDATE "emails" SET "path" = regexp_replace("path", '^/employees/NZ-', '/employees/NG-') WHERE "path" LIKE '/employees/NZ-%';
