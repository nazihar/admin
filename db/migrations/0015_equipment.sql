CREATE TABLE "equipment" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"type_id" uuid NOT NULL,
	"name" text NOT NULL,
	"tag" text,
	"serial_number" text,
	"note" text,
	"active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "equipment_holders" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"equipment_id" uuid NOT NULL,
	"employee_id" uuid NOT NULL,
	"given_on" date NOT NULL,
	"returned_on" date,
	"note" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "equipment_holders_dates" CHECK ("equipment_holders"."returned_on" is null or "equipment_holders"."given_on" <= "equipment_holders"."returned_on")
);
--> statement-breakpoint
CREATE TABLE "equipment_types" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"active" boolean DEFAULT true NOT NULL
);
--> statement-breakpoint
ALTER TABLE "equipment" ADD CONSTRAINT "equipment_type_id_equipment_types_id_fk" FOREIGN KEY ("type_id") REFERENCES "public"."equipment_types"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "equipment_holders" ADD CONSTRAINT "equipment_holders_equipment_id_equipment_id_fk" FOREIGN KEY ("equipment_id") REFERENCES "public"."equipment"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "equipment_holders" ADD CONSTRAINT "equipment_holders_employee_id_employees_id_fk" FOREIGN KEY ("employee_id") REFERENCES "public"."employees"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "equipment_tag_key" ON "equipment" USING btree (lower("tag"));--> statement-breakpoint
CREATE INDEX "equipment_holders_employee_idx" ON "equipment_holders" USING btree ("employee_id");--> statement-breakpoint
CREATE INDEX "equipment_holders_equipment_idx" ON "equipment_holders" USING btree ("equipment_id");--> statement-breakpoint
CREATE UNIQUE INDEX "equipment_holders_one_now_key" ON "equipment_holders" USING btree ("equipment_id") WHERE "equipment_holders"."returned_on" is null;--> statement-breakpoint
CREATE UNIQUE INDEX "equipment_types_name_key" ON "equipment_types" USING btree (lower("name"));--> statement-breakpoint
-- Common types, as a start. HR can change them in settings.
INSERT INTO "equipment_types" ("name") VALUES ('Desktop computer'), ('ID card'), ('Key'), ('Laptop'), ('Monitor'), ('Phone'), ('SIM card');
