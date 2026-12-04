-- Safe additive migration for Customer FCM push notifications, profile photo public ID, and security metadata

ALTER TABLE "customers"
  ADD COLUMN IF NOT EXISTS "avatar_public_id" TEXT,
  ADD COLUMN IF NOT EXISTS "password_changed_at" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "push_enabled" BOOLEAN NOT NULL DEFAULT true;

ALTER TABLE "notifications"
  ADD COLUMN IF NOT EXISTS "ride_id" TEXT,
  ADD COLUMN IF NOT EXISTS "data" JSONB,
  ADD COLUMN IF NOT EXISTS "delivery_status" TEXT NOT NULL DEFAULT 'stored';

CREATE INDEX IF NOT EXISTS "notifications_user_id_is_read_created_at_idx"
  ON "notifications"("user_id", "is_read", "created_at");

CREATE TABLE IF NOT EXISTS "device_tokens" (
  "id" TEXT NOT NULL,
  "user_id" TEXT NOT NULL,
  "user_model" TEXT NOT NULL DEFAULT 'Customer',
  "customer_id" TEXT,
  "token" TEXT NOT NULL,
  "platform" TEXT NOT NULL DEFAULT 'android',
  "token_type" TEXT NOT NULL DEFAULT 'fcm',
  "device_id" TEXT,
  "device_name" TEXT,
  "app_version" TEXT,
  "is_active" BOOLEAN NOT NULL DEFAULT true,
  "last_used_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "device_tokens_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "device_tokens_token_key" ON "device_tokens"("token");
CREATE INDEX IF NOT EXISTS "device_tokens_user_id_user_model_is_active_idx" ON "device_tokens"("user_id", "user_model", "is_active");
CREATE INDEX IF NOT EXISTS "device_tokens_customer_id_is_active_idx" ON "device_tokens"("customer_id", "is_active");

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'device_tokens_customer_id_fkey'
  ) THEN
    ALTER TABLE "device_tokens"
      ADD CONSTRAINT "device_tokens_customer_id_fkey"
      FOREIGN KEY ("customer_id") REFERENCES "customers"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;
