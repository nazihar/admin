CREATE TYPE "public"."memo_event" AS ENUM('published', 'opened', 'signed', 'returned', 'taken_back', 'cancelled', 'replaced', 'handed_over');--> statement-breakpoint
CREATE TYPE "public"."memo_file_kind" AS ENUM('word', 'pdf', 'attachment');--> statement-breakpoint
CREATE TYPE "public"."memo_outcome" AS ENUM('returned', 'taken_back', 'approved', 'cancelled');--> statement-breakpoint
CREATE TYPE "public"."memo_status" AS ENUM('draft', 'waiting', 'returned', 'taken_back', 'approved', 'cancelled');--> statement-breakpoint
ALTER TYPE "public"."email_kind" ADD VALUE 'memo';--> statement-breakpoint
ALTER TYPE "public"."email_kind" ADD VALUE 'memo_comment';--> statement-breakpoint
CREATE TABLE "memo_copies" (
	"memo_id" uuid NOT NULL,
	"employee_id" uuid NOT NULL,
	CONSTRAINT "memo_copies_memo_id_employee_id_pk" PRIMARY KEY("memo_id","employee_id")
);
--> statement-breakpoint
CREATE TABLE "memo_events" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "memo_events_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"memo_id" uuid NOT NULL,
	"version_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"kind" "memo_event" NOT NULL,
	"message" text,
	"from_id" uuid,
	"to_id" uuid,
	"at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "memo_events_message" CHECK ("memo_events"."kind" not in ('returned', 'replaced') or length(trim(coalesce("memo_events"."message", ''))) > 0)
);
--> statement-breakpoint
CREATE TABLE "memo_files" (
	"version_id" uuid NOT NULL,
	"file_id" uuid NOT NULL,
	"kind" "memo_file_kind" NOT NULL,
	"pages" integer,
	CONSTRAINT "memo_files_version_id_file_id_pk" PRIMARY KEY("version_id","file_id"),
	CONSTRAINT "memo_files_pages" CHECK (("memo_files"."kind" = 'pdf') = ("memo_files"."pages" is not null))
);
--> statement-breakpoint
CREATE TABLE "memo_marks" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"version_id" uuid NOT NULL,
	"memo_id" uuid NOT NULL,
	"page" integer NOT NULL,
	"shape" jsonb NOT NULL,
	"text" text,
	"user_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"shared_at" timestamp with time zone,
	"number" integer,
	"resolved_at" timestamp with time zone,
	"resolved_by" uuid,
	CONSTRAINT "memo_marks_number_key" UNIQUE("memo_id","number"),
	CONSTRAINT "memo_marks_shared" CHECK (("memo_marks"."shared_at" is null) = ("memo_marks"."number" is null)),
	CONSTRAINT "memo_marks_resolved" CHECK (("memo_marks"."resolved_at" is null) = ("memo_marks"."resolved_by" is null)
        and ("memo_marks"."resolved_at" is null or "memo_marks"."shared_at" is not null))
);
--> statement-breakpoint
CREATE TABLE "memo_numbers" (
	"year" integer PRIMARY KEY NOT NULL,
	"last" integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE "memo_replies" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "memo_replies_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"mark_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"text" text NOT NULL,
	"at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "memo_steps" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"version_id" uuid NOT NULL,
	"position" integer NOT NULL,
	"employee_id" uuid NOT NULL,
	"role" text NOT NULL,
	"page" integer,
	"x" double precision,
	"y" double precision,
	"width" double precision,
	"height" double precision,
	"signed_at" timestamp with time zone,
	"returned_at" timestamp with time zone,
	"reason" text,
	"signature_id" uuid,
	"signed_fingerprint" text,
	CONSTRAINT "memo_steps_position_key" UNIQUE("version_id","position"),
	CONSTRAINT "memo_steps_person_key" UNIQUE("version_id","employee_id"),
	CONSTRAINT "memo_steps_box" CHECK (num_nulls("memo_steps"."page", "memo_steps"."x", "memo_steps"."y", "memo_steps"."width", "memo_steps"."height") in (0, 5)),
	CONSTRAINT "memo_steps_signed" CHECK (num_nulls("memo_steps"."signed_at", "memo_steps"."signature_id", "memo_steps"."signed_fingerprint") in (0, 3)),
	CONSTRAINT "memo_steps_returned" CHECK ("memo_steps"."returned_at" is null or ("memo_steps"."signed_at" is null and length(trim(coalesce("memo_steps"."reason", ''))) > 0))
);
--> statement-breakpoint
CREATE TABLE "memo_versions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"memo_id" uuid NOT NULL,
	"version" integer NOT NULL,
	"subject" text NOT NULL,
	"note" text,
	"published_at" timestamp with time zone,
	"outcome" "memo_outcome",
	CONSTRAINT "memo_versions_key" UNIQUE("memo_id","version"),
	CONSTRAINT "memo_versions_outcome" CHECK ("memo_versions"."outcome" is null or "memo_versions"."published_at" is not null)
);
--> statement-breakpoint
CREATE TABLE "memo_views" (
	"memo_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"seen_at" timestamp with time zone NOT NULL,
	CONSTRAINT "memo_views_memo_id_user_id_pk" PRIMARY KEY("memo_id","user_id")
);
--> statement-breakpoint
CREATE TABLE "memos" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"number" text,
	"subject" text NOT NULL,
	"status" "memo_status" DEFAULT 'draft' NOT NULL,
	"initiator_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"changed_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "memos_number_unique" UNIQUE("number"),
	CONSTRAINT "memos_number" CHECK (("memos"."status" = 'draft') = ("memos"."number" is null))
);
--> statement-breakpoint
CREATE TABLE "signatures" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"employee_id" uuid NOT NULL,
	"image_encrypted" "bytea" NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"replaced_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "memo_copies" ADD CONSTRAINT "memo_copies_memo_id_memos_id_fk" FOREIGN KEY ("memo_id") REFERENCES "public"."memos"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "memo_copies" ADD CONSTRAINT "memo_copies_employee_id_employees_id_fk" FOREIGN KEY ("employee_id") REFERENCES "public"."employees"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "memo_events" ADD CONSTRAINT "memo_events_memo_id_memos_id_fk" FOREIGN KEY ("memo_id") REFERENCES "public"."memos"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "memo_events" ADD CONSTRAINT "memo_events_version_id_memo_versions_id_fk" FOREIGN KEY ("version_id") REFERENCES "public"."memo_versions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "memo_events" ADD CONSTRAINT "memo_events_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "memo_events" ADD CONSTRAINT "memo_events_from_id_employees_id_fk" FOREIGN KEY ("from_id") REFERENCES "public"."employees"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "memo_events" ADD CONSTRAINT "memo_events_to_id_employees_id_fk" FOREIGN KEY ("to_id") REFERENCES "public"."employees"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "memo_files" ADD CONSTRAINT "memo_files_version_id_memo_versions_id_fk" FOREIGN KEY ("version_id") REFERENCES "public"."memo_versions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "memo_files" ADD CONSTRAINT "memo_files_file_id_files_id_fk" FOREIGN KEY ("file_id") REFERENCES "public"."files"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "memo_marks" ADD CONSTRAINT "memo_marks_version_id_memo_versions_id_fk" FOREIGN KEY ("version_id") REFERENCES "public"."memo_versions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "memo_marks" ADD CONSTRAINT "memo_marks_memo_id_memos_id_fk" FOREIGN KEY ("memo_id") REFERENCES "public"."memos"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "memo_marks" ADD CONSTRAINT "memo_marks_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "memo_marks" ADD CONSTRAINT "memo_marks_resolved_by_users_id_fk" FOREIGN KEY ("resolved_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "memo_replies" ADD CONSTRAINT "memo_replies_mark_id_memo_marks_id_fk" FOREIGN KEY ("mark_id") REFERENCES "public"."memo_marks"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "memo_replies" ADD CONSTRAINT "memo_replies_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "memo_steps" ADD CONSTRAINT "memo_steps_version_id_memo_versions_id_fk" FOREIGN KEY ("version_id") REFERENCES "public"."memo_versions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "memo_steps" ADD CONSTRAINT "memo_steps_employee_id_employees_id_fk" FOREIGN KEY ("employee_id") REFERENCES "public"."employees"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "memo_steps" ADD CONSTRAINT "memo_steps_signature_id_signatures_id_fk" FOREIGN KEY ("signature_id") REFERENCES "public"."signatures"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "memo_versions" ADD CONSTRAINT "memo_versions_memo_id_memos_id_fk" FOREIGN KEY ("memo_id") REFERENCES "public"."memos"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "memo_views" ADD CONSTRAINT "memo_views_memo_id_memos_id_fk" FOREIGN KEY ("memo_id") REFERENCES "public"."memos"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "memo_views" ADD CONSTRAINT "memo_views_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "memos" ADD CONSTRAINT "memos_initiator_id_employees_id_fk" FOREIGN KEY ("initiator_id") REFERENCES "public"."employees"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "signatures" ADD CONSTRAINT "signatures_employee_id_employees_id_fk" FOREIGN KEY ("employee_id") REFERENCES "public"."employees"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "memo_copies_person_idx" ON "memo_copies" USING btree ("employee_id");--> statement-breakpoint
CREATE INDEX "memo_events_memo_idx" ON "memo_events" USING btree ("memo_id","id");--> statement-breakpoint
CREATE INDEX "memo_files_file_idx" ON "memo_files" USING btree ("file_id");--> statement-breakpoint
CREATE INDEX "memo_replies_mark_idx" ON "memo_replies" USING btree ("mark_id","id");--> statement-breakpoint
CREATE INDEX "memo_steps_person_idx" ON "memo_steps" USING btree ("employee_id");--> statement-breakpoint
CREATE INDEX "memos_initiator_idx" ON "memos" USING btree ("initiator_id");--> statement-breakpoint
CREATE UNIQUE INDEX "signatures_current_key" ON "signatures" USING btree ("employee_id") WHERE "signatures"."replaced_at" is null;