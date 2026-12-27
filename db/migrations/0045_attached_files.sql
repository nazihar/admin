CREATE TABLE "attached_files" (
	"file_id" uuid PRIMARY KEY NOT NULL,
	"leave_request_id" uuid,
	"equipment_id" uuid,
	"office_request_id" uuid,
	"notice_id" uuid,
	"task_id" uuid,
	CONSTRAINT "attached_files_one_place" CHECK (num_nonnulls("attached_files"."leave_request_id", "attached_files"."equipment_id", "attached_files"."office_request_id", "attached_files"."notice_id", "attached_files"."task_id") = 1)
);
--> statement-breakpoint
ALTER TABLE "attached_files" ADD CONSTRAINT "attached_files_file_id_files_id_fk" FOREIGN KEY ("file_id") REFERENCES "public"."files"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "attached_files" ADD CONSTRAINT "attached_files_leave_request_id_requests_id_fk" FOREIGN KEY ("leave_request_id") REFERENCES "public"."requests"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "attached_files" ADD CONSTRAINT "attached_files_equipment_id_equipment_id_fk" FOREIGN KEY ("equipment_id") REFERENCES "public"."equipment"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "attached_files" ADD CONSTRAINT "attached_files_office_request_id_office_requests_id_fk" FOREIGN KEY ("office_request_id") REFERENCES "public"."office_requests"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "attached_files" ADD CONSTRAINT "attached_files_notice_id_notices_id_fk" FOREIGN KEY ("notice_id") REFERENCES "public"."notices"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "attached_files" ADD CONSTRAINT "attached_files_task_id_tasks_id_fk" FOREIGN KEY ("task_id") REFERENCES "public"."tasks"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "attached_files_leave_idx" ON "attached_files" USING btree ("leave_request_id");--> statement-breakpoint
CREATE INDEX "attached_files_equipment_idx" ON "attached_files" USING btree ("equipment_id");--> statement-breakpoint
CREATE INDEX "attached_files_office_idx" ON "attached_files" USING btree ("office_request_id");--> statement-breakpoint
CREATE INDEX "attached_files_notice_idx" ON "attached_files" USING btree ("notice_id");--> statement-breakpoint
CREATE INDEX "attached_files_task_idx" ON "attached_files" USING btree ("task_id");