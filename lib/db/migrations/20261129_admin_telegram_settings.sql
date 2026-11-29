CREATE TABLE IF NOT EXISTS "admin_telegram_settings" (
  "id" integer PRIMARY KEY DEFAULT 1 CHECK ("id" = 1),
  "encrypted_bot_token" text NOT NULL,
  "bot_username" text NOT NULL,
  "chat_id" text,
  "pending_start_hash" text,
  "pending_start_expires_at" timestamptz,
  "updated_by_admin_id" integer REFERENCES "users"("id") ON DELETE SET NULL,
  "updated_at" timestamptz NOT NULL DEFAULT now()
);
