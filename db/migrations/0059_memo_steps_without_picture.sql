ALTER TABLE "memo_steps" DROP CONSTRAINT "memo_steps_signed";--> statement-breakpoint
ALTER TABLE "memo_steps" ADD CONSTRAINT "memo_steps_signed" CHECK (("memo_steps"."signed_at" is null) = ("memo_steps"."signed_fingerprint" is null)
        and ("memo_steps"."signature_id" is null or "memo_steps"."signed_at" is not null)
        and ("memo_steps"."signed_at" is null or "memo_steps"."signature_id" is not null or "memo_steps"."page" is null));