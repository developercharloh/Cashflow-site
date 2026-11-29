ALTER TABLE "users"
  ADD COLUMN IF NOT EXISTS "uid" text;

UPDATE "users"
SET "uid" = 'LT-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 20))
WHERE "uid" IS NULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'users_uid_unique'
      AND conrelid = 'public.users'::regclass
  ) THEN
    ALTER TABLE "users"
      ADD CONSTRAINT "users_uid_unique" UNIQUE ("uid");
  END IF;
END
$$;

ALTER TABLE "users"
  ALTER COLUMN "uid" SET DEFAULT ('LT-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 20))),
  ALTER COLUMN "uid" SET NOT NULL;
