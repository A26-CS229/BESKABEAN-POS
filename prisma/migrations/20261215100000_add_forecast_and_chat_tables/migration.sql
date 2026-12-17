-- CreateEnum
CREATE TYPE "forecast_source" AS ENUM ('ml', 'fallback');

-- CreateEnum
CREATE TYPE "forecast_urgency" AS ENUM ('safe', 'warning', 'critical');

-- CreateEnum
CREATE TYPE "chat_role" AS ENUM ('user', 'assistant');

-- CreateEnum
CREATE TYPE "chat_source" AS ENUM ('ae_service', 'gemini', 'fallback', 'guardrail');

-- CreateTable
CREATE TABLE "forecast_results" (
    "forecast_id" VARCHAR(24) NOT NULL,
    "ingredient_id" VARCHAR(10) NOT NULL,
    "generated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "model_version" VARCHAR(60) NOT NULL,
    "source" "forecast_source" NOT NULL,
    "predicted_daily_usage" DECIMAL(14,3) NOT NULL,
    "days_until_depleted" DECIMAL(10,2),
    "stockout_date" DATE,
    "recommended_restock_qty" DECIMAL(14,3) NOT NULL,
    "urgency" "forecast_urgency" NOT NULL,
    "confidence" DECIMAL(5,4),

    CONSTRAINT "forecast_results_pkey" PRIMARY KEY ("forecast_id")
);

-- CreateTable
CREATE TABLE "chat_sessions" (
    "session_id" VARCHAR(36) NOT NULL,
    "user_label" VARCHAR(100) NOT NULL DEFAULT 'PIC / Staf Cabang',
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "chat_sessions_pkey" PRIMARY KEY ("session_id")
);

-- CreateTable
CREATE TABLE "chat_messages" (
    "message_id" VARCHAR(24) NOT NULL,
    "session_id" VARCHAR(36) NOT NULL,
    "role" "chat_role" NOT NULL,
    "content" TEXT NOT NULL,
    "is_out_of_scope" BOOLEAN NOT NULL DEFAULT false,
    "source" "chat_source",
    "latency_ms" INTEGER,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "chat_messages_pkey" PRIMARY KEY ("message_id")
);

-- CreateIndex
CREATE INDEX "idx_forecast_results_ingredient_generated"
    ON "forecast_results"("ingredient_id", "generated_at" DESC);

-- CreateIndex
CREATE INDEX "idx_chat_messages_session_created"
    ON "chat_messages"("session_id", "created_at" ASC);

-- AddForeignKey
ALTER TABLE "forecast_results"
    ADD CONSTRAINT "forecast_results_ingredient_id_fkey"
    FOREIGN KEY ("ingredient_id") REFERENCES "ingredients"("ingredient_id")
    ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "chat_messages"
    ADD CONSTRAINT "chat_messages_session_id_fkey"
    FOREIGN KEY ("session_id") REFERENCES "chat_sessions"("session_id")
    ON DELETE CASCADE ON UPDATE CASCADE;

-- Check Constraints (idempotent)
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'chk_forecast_results_nonneg'
  ) THEN
    ALTER TABLE "forecast_results"
      ADD CONSTRAINT "chk_forecast_results_nonneg"
      CHECK (
        "predicted_daily_usage" >= 0
        AND ("days_until_depleted" IS NULL OR "days_until_depleted" >= 0)
        AND "recommended_restock_qty" >= 0
        AND ("confidence" IS NULL OR ("confidence" >= 0 AND "confidence" <= 1))
      );
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'chk_chat_messages_latency_nonneg'
  ) THEN
    ALTER TABLE "chat_messages"
      ADD CONSTRAINT "chk_chat_messages_latency_nonneg"
      CHECK ("latency_ms" IS NULL OR "latency_ms" >= 0);
  END IF;
END $$;

-- Supabase Row Level Security (RLS) Baseline
ALTER TABLE "forecast_results" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "chat_sessions"    ENABLE ROW LEVEL SECURITY;
ALTER TABLE "chat_messages"    ENABLE ROW LEVEL SECURITY;
