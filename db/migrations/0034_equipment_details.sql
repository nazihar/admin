CREATE TYPE "public"."equipment_state" AS ENUM('in_use', 'lost', 'sold', 'retired');--> statement-breakpoint
CREATE TABLE "equipment_repairs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"equipment_id" uuid NOT NULL,
	"problem" text NOT NULL,
	"repairer" text,
	"started_on" date NOT NULL,
	"ended_on" date,
	"work" text,
	"cost" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "equipment_repairs_dates" CHECK ("equipment_repairs"."ended_on" is null or "equipment_repairs"."started_on" <= "equipment_repairs"."ended_on")
);
--> statement-breakpoint
ALTER TABLE "equipment" ADD COLUMN "state" "equipment_state" DEFAULT 'in_use' NOT NULL;--> statement-breakpoint
ALTER TABLE "equipment" ADD COLUMN "shared" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "equipment" ADD COLUMN "location" text;--> statement-breakpoint
ALTER TABLE "equipment" ADD COLUMN "purchased_on" date;--> statement-breakpoint
ALTER TABLE "equipment" ADD COLUMN "price" integer;--> statement-breakpoint
ALTER TABLE "equipment" ADD COLUMN "supplier" text;--> statement-breakpoint
ALTER TABLE "equipment" ADD COLUMN "warranty_ends_on" date;--> statement-breakpoint
ALTER TABLE "equipment_repairs" ADD CONSTRAINT "equipment_repairs_equipment_id_equipment_id_fk" FOREIGN KEY ("equipment_id") REFERENCES "public"."equipment"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "equipment_repairs_equipment_idx" ON "equipment_repairs" USING btree ("equipment_id");--> statement-breakpoint
CREATE UNIQUE INDEX "equipment_repairs_one_now_key" ON "equipment_repairs" USING btree ("equipment_id") WHERE "equipment_repairs"."ended_on" is null;