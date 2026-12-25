CREATE TABLE "device_use" (
	"employee_id" uuid NOT NULL,
	"effective_from" date NOT NULL,
	"uses_device" boolean NOT NULL,
	CONSTRAINT "device_use_employee_id_effective_from_pk" PRIMARY KEY("employee_id","effective_from")
);
--> statement-breakpoint
ALTER TABLE "device_use" ADD CONSTRAINT "device_use_employee_id_employees_id_fk" FOREIGN KEY ("employee_id") REFERENCES "public"."employees"("id") ON DELETE no action ON UPDATE no action;