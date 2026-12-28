CREATE TABLE "word_links" (
	"version_id" uuid PRIMARY KEY NOT NULL,
	"user_id" uuid NOT NULL,
	"key_hash" text NOT NULL,
	"key_encrypted" "bytea" NOT NULL,
	"used_at" timestamp with time zone DEFAULT now() NOT NULL,
	"lock_token" text,
	"locked_until" timestamp with time zone,
	"saved_at" timestamp with time zone,
	"file_id" uuid,
	CONSTRAINT "word_links_key_hash_unique" UNIQUE("key_hash")
);
--> statement-breakpoint
ALTER TABLE "word_links" ADD CONSTRAINT "word_links_version_id_memo_versions_id_fk" FOREIGN KEY ("version_id") REFERENCES "public"."memo_versions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "word_links" ADD CONSTRAINT "word_links_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "word_links" ADD CONSTRAINT "word_links_file_id_files_id_fk" FOREIGN KEY ("file_id") REFERENCES "public"."files"("id") ON DELETE set null ON UPDATE no action;