ALTER TABLE "support_messages"
  ADD COLUMN IF NOT EXISTS "image_paths" text[] NOT NULL DEFAULT ARRAY[]::text[];
