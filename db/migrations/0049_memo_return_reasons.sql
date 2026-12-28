ALTER TABLE "memo_events" DROP CONSTRAINT "memo_events_message";--> statement-breakpoint
ALTER TABLE "memo_steps" DROP CONSTRAINT "memo_steps_returned";--> statement-breakpoint
ALTER TABLE "memo_events" ADD CONSTRAINT "memo_events_message" CHECK ("memo_events"."kind" <> 'replaced' or length(trim(coalesce("memo_events"."message", ''))) > 0);--> statement-breakpoint
ALTER TABLE "memo_steps" ADD CONSTRAINT "memo_steps_returned" CHECK ("memo_steps"."returned_at" is null or "memo_steps"."signed_at" is null);