-- Broken, sold and lost things were only switched off until now.
UPDATE "equipment" SET "state" = 'retired' WHERE NOT "active";--> statement-breakpoint
ALTER TABLE "equipment" DROP COLUMN "active";