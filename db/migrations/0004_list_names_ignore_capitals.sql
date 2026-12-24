ALTER TABLE "departments" DROP CONSTRAINT "departments_name_unique";--> statement-breakpoint
ALTER TABLE "designations" DROP CONSTRAINT "designations_name_unique";--> statement-breakpoint
ALTER TABLE "locations" DROP CONSTRAINT "locations_name_unique";--> statement-breakpoint
CREATE UNIQUE INDEX "departments_name_key" ON "departments" USING btree (lower("name"));--> statement-breakpoint
CREATE UNIQUE INDEX "designations_name_key" ON "designations" USING btree (lower("name"));--> statement-breakpoint
CREATE UNIQUE INDEX "locations_name_key" ON "locations" USING btree (lower("name"));