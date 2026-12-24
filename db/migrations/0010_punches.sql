CREATE TABLE "punches" (
	"device_number" text NOT NULL,
	"punched_at" timestamp with time zone NOT NULL,
	"employee_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "punches_device_number_punched_at_pk" PRIMARY KEY("device_number","punched_at")
);
--> statement-breakpoint
ALTER TABLE "punches" ADD CONSTRAINT "punches_employee_id_employees_id_fk" FOREIGN KEY ("employee_id") REFERENCES "public"."employees"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "punches_employee_idx" ON "punches" USING btree ("employee_id","punched_at");