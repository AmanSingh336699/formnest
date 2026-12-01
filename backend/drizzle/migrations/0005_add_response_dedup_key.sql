ALTER TABLE "responses" ADD COLUMN IF NOT EXISTS "dedup_key" text;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "responses_form_user_idx" ON "responses" USING btree ("form_id","submitter_user_id");
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "responses_form_dedup_key_idx" ON "responses" USING btree ("form_id","dedup_key") WHERE ("dedup_key" IS NOT NULL AND "is_spam" = false);
