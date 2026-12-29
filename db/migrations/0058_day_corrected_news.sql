-- Correcting a day for many people is gone, and so is its kind of news. What
-- was sent before counts as an entry by HR, so that the bell can still show it.
UPDATE "news" SET "kind" = 'request_entered' WHERE "kind" = 'day_corrected';--> statement-breakpoint
UPDATE "emails" SET "news_kind" = 'request_entered' WHERE "news_kind" = 'day_corrected';--> statement-breakpoint
DELETE FROM "email_ways" WHERE "kind" = 'day_corrected';
