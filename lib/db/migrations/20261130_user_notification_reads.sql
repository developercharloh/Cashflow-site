CREATE TABLE IF NOT EXISTS "notification_reads" (
  "user_id" integer NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
  "notification_id" integer NOT NULL REFERENCES "notifications"("id") ON DELETE CASCADE,
  "read_at" timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT "notification_reads_pk" PRIMARY KEY ("user_id", "notification_id")
);
