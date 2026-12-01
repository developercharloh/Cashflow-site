ALTER TABLE "users"
  ADD COLUMN IF NOT EXISTS "welcome_quiz_offer_seen" boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "welcome_quiz_completed" boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "welcome_quiz_claimed" boolean NOT NULL DEFAULT false;
