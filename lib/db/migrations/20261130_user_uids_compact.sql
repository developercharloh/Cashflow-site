DO $$
DECLARE
  account record;
  candidate text;
BEGIN
  FOR account IN
    SELECT id FROM public.users
    WHERE uid !~ '^[A-Z][0-9][A-F0-9]{8}$'
  LOOP
    LOOP
      candidate :=
        upper(substr('ABCDEFGHIJKLMNOPQRSTUVWXYZ', floor(random() * 26)::int + 1, 1)) ||
        substr('0123456789', floor(random() * 10)::int + 1, 1) ||
        upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8));
      EXIT WHEN NOT EXISTS (
        SELECT 1 FROM public.users
        WHERE uid = candidate AND id <> account.id
      );
    END LOOP;
    UPDATE public.users SET uid = candidate WHERE id = account.id;
  END LOOP;
END
$$;

ALTER TABLE public.users
  ALTER COLUMN uid SET DEFAULT (
    upper(substr('ABCDEFGHIJKLMNOPQRSTUVWXYZ', floor(random() * 26)::int + 1, 1)) ||
    substr('0123456789', floor(random() * 10)::int + 1, 1) ||
    upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8))
  );

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'users_uid_format_check'
      AND conrelid = 'public.users'::regclass
  ) THEN
    ALTER TABLE public.users
      ADD CONSTRAINT users_uid_format_check CHECK (uid ~ '^[A-Z][0-9][A-F0-9]{8}$');
  END IF;
END
$$;
