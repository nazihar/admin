CREATE TABLE "letter_templates" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"body" text NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "letters" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"employee_id" uuid NOT NULL,
	"title" text NOT NULL,
	"body" text NOT NULL,
	"written_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "letters" ADD CONSTRAINT "letters_employee_id_employees_id_fk" FOREIGN KEY ("employee_id") REFERENCES "public"."employees"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "letters" ADD CONSTRAINT "letters_written_by_users_id_fk" FOREIGN KEY ("written_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "letter_templates_name_key" ON "letter_templates" USING btree (lower("name"));--> statement-breakpoint
CREATE INDEX "letters_employee_idx" ON "letters" USING btree ("employee_id");--> statement-breakpoint
-- Plain texts to start from. HR checks and changes them in settings.
INSERT INTO "letter_templates" ("name", "body") VALUES
('Appointment letter', '[Today]

[Full name]
[Present address]

Subject: Appointment as [Designation]

Dear [Full name],

We are pleased to appoint you as [Designation] in the [Department] department of [Company name], from [Joining date]. Your employee ID is [Employee ID], and your place of work is [Work location].

Your monthly salary is [Monthly salary]. The first [Probation months] months are a probation period.

Your leave, working hours and other terms follow the company''s policies and the law of Bangladesh.

Please sign a copy of this letter to accept the appointment.

Yours sincerely,



[Signed by]
[Company name]'),
('Confirmation letter', '[Today]

[Full name]
[Designation], [Department]
Employee ID: [Employee ID]

Subject: Confirmation of employment

Dear [Full name],

You have completed your probation, and we are pleased to confirm your employment as [Designation] from [Confirmed from].

All other terms of your appointment stay the same. Thank you for your work so far.

Yours sincerely,



[Signed by]
[Company name]'),
('Release letter', '[Today]

[Full name]
[Designation], [Department]
Employee ID: [Employee ID]

Subject: Acceptance of resignation

Dear [Full name],

We accept your resignation. Your last day at [Company name] is [Last day].

Please hand over your work and return all company property by then. Your final payment will be settled according to the company''s policies and the law.

We thank you for your work and wish you well.

Yours sincerely,



[Signed by]
[Company name]'),
('Experience certificate', '[Today]

To whom it may concern

This is to certify that [Full name] (employee ID [Employee ID]) worked at [Company name] from [Joining date] to [Last day]. The last position held was [Designation] in the [Department] department.

We thank [Full name] for the service given to the company and wish every success in the future.



[Signed by]
[Company name]');
