CREATE TYPE "public"."custom_field_kind" AS ENUM('text', 'date', 'choice');--> statement-breakpoint
CREATE TABLE "custom_fields" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"kind" "custom_field_kind" NOT NULL,
	"choices" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"employee_can_see" boolean DEFAULT false NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "custom_fields_choices" CHECK (("custom_fields"."kind" = 'choice') = (jsonb_array_length("custom_fields"."choices") > 0))
);
--> statement-breakpoint
CREATE TABLE "custom_values" (
	"employee_id" uuid NOT NULL,
	"field_id" uuid NOT NULL,
	"value" text NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "custom_values_employee_id_field_id_pk" PRIMARY KEY("employee_id","field_id")
);
--> statement-breakpoint
ALTER TABLE "custom_values" ADD CONSTRAINT "custom_values_employee_id_employees_id_fk" FOREIGN KEY ("employee_id") REFERENCES "public"."employees"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "custom_values" ADD CONSTRAINT "custom_values_field_id_custom_fields_id_fk" FOREIGN KEY ("field_id") REFERENCES "public"."custom_fields"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "custom_fields_name_key" ON "custom_fields" USING btree (lower("name"));