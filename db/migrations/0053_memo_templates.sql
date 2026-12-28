CREATE TABLE "memo_template_copies" (
	"template_id" uuid NOT NULL,
	"employee_id" uuid NOT NULL,
	CONSTRAINT "memo_template_copies_template_id_employee_id_pk" PRIMARY KEY("template_id","employee_id")
);
--> statement-breakpoint
CREATE TABLE "memo_template_files" (
	"template_id" uuid NOT NULL,
	"file_id" uuid NOT NULL,
	"kind" "memo_file_kind" NOT NULL,
	"pages" integer,
	CONSTRAINT "memo_template_files_template_id_file_id_pk" PRIMARY KEY("template_id","file_id")
);
--> statement-breakpoint
CREATE TABLE "memo_template_steps" (
	"template_id" uuid NOT NULL,
	"position" integer NOT NULL,
	"employee_id" uuid NOT NULL,
	"role" text NOT NULL,
	"page" integer,
	"x" double precision,
	"y" double precision,
	"width" double precision,
	"height" double precision,
	CONSTRAINT "memo_template_steps_template_id_position_pk" PRIMARY KEY("template_id","position"),
	CONSTRAINT "memo_template_steps_person_key" UNIQUE("template_id","employee_id"),
	CONSTRAINT "memo_template_steps_box" CHECK (num_nulls("memo_template_steps"."page", "memo_template_steps"."x", "memo_template_steps"."y", "memo_template_steps"."width", "memo_template_steps"."height") in (0, 5))
);
--> statement-breakpoint
CREATE TABLE "memo_templates" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"subject" text NOT NULL,
	"role" text NOT NULL,
	"page" integer,
	"x" double precision,
	"y" double precision,
	"width" double precision,
	"height" double precision,
	"changed_by" uuid NOT NULL,
	"changed_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "memo_templates_box" CHECK (num_nulls("memo_templates"."page", "memo_templates"."x", "memo_templates"."y", "memo_templates"."width", "memo_templates"."height") in (0, 5))
);
--> statement-breakpoint
ALTER TABLE "memo_steps" DROP CONSTRAINT "memo_steps_person_key";--> statement-breakpoint
ALTER TABLE "memos" ADD COLUMN "is_template" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "memos" ADD COLUMN "template_id" uuid;--> statement-breakpoint
ALTER TABLE "memos" ADD COLUMN "earlier_id" uuid;--> statement-breakpoint
ALTER TABLE "memos" ADD COLUMN "first_word_id" uuid;--> statement-breakpoint
ALTER TABLE "memo_template_copies" ADD CONSTRAINT "memo_template_copies_template_id_memo_templates_id_fk" FOREIGN KEY ("template_id") REFERENCES "public"."memo_templates"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "memo_template_copies" ADD CONSTRAINT "memo_template_copies_employee_id_employees_id_fk" FOREIGN KEY ("employee_id") REFERENCES "public"."employees"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "memo_template_files" ADD CONSTRAINT "memo_template_files_template_id_memo_templates_id_fk" FOREIGN KEY ("template_id") REFERENCES "public"."memo_templates"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "memo_template_files" ADD CONSTRAINT "memo_template_files_file_id_files_id_fk" FOREIGN KEY ("file_id") REFERENCES "public"."files"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "memo_template_steps" ADD CONSTRAINT "memo_template_steps_template_id_memo_templates_id_fk" FOREIGN KEY ("template_id") REFERENCES "public"."memo_templates"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "memo_template_steps" ADD CONSTRAINT "memo_template_steps_employee_id_employees_id_fk" FOREIGN KEY ("employee_id") REFERENCES "public"."employees"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "memo_templates" ADD CONSTRAINT "memo_templates_changed_by_users_id_fk" FOREIGN KEY ("changed_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "memo_template_copies_person_idx" ON "memo_template_copies" USING btree ("employee_id");--> statement-breakpoint
CREATE INDEX "memo_template_files_file_idx" ON "memo_template_files" USING btree ("file_id");--> statement-breakpoint
CREATE INDEX "memo_template_steps_person_idx" ON "memo_template_steps" USING btree ("employee_id");--> statement-breakpoint
ALTER TABLE "memos" ADD CONSTRAINT "memos_template_id_memo_templates_id_fk" FOREIGN KEY ("template_id") REFERENCES "public"."memo_templates"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "memos" ADD CONSTRAINT "memos_earlier_id_memos_id_fk" FOREIGN KEY ("earlier_id") REFERENCES "public"."memos"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "memos" ADD CONSTRAINT "memos_first_word_id_files_id_fk" FOREIGN KEY ("first_word_id") REFERENCES "public"."files"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "memo_steps_person_key" ON "memo_steps" USING btree ("version_id","employee_id") WHERE "memo_steps"."position" > 0;--> statement-breakpoint
ALTER TABLE "memos" ADD CONSTRAINT "memos_template" CHECK (not "memos"."is_template" or "memos"."status" = 'draft');