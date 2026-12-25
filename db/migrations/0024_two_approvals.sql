ALTER TABLE "requests" ADD COLUMN "manager_approved_by" uuid;--> statement-breakpoint
ALTER TABLE "requests" ADD COLUMN "manager_approved_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "requests" ADD CONSTRAINT "requests_manager_approved_by_users_id_fk" FOREIGN KEY ("manager_approved_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "requests" ADD CONSTRAINT "requests_manager_approval_recorded" CHECK (("requests"."manager_approved_by" is null) = ("requests"."manager_approved_at" is null));