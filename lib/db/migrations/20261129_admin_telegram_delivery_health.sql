ALTER TABLE "admin_telegram_settings"
  ADD COLUMN IF NOT EXISTS "last_successful_delivery_at" timestamptz,
  ADD COLUMN IF NOT EXISTS "last_failed_delivery_at" timestamptz,
  ADD COLUMN IF NOT EXISTS "last_failure_reason" text;
