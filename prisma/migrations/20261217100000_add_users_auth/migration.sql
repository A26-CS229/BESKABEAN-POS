-- CreateEnum
CREATE TYPE "user_role" AS ENUM ('owner', 'kasir', 'developer');

-- CreateTable
CREATE TABLE "users" (
    "user_id" VARCHAR(24) NOT NULL,
    "username" VARCHAR(50) NOT NULL,
    "full_name" VARCHAR(100) NOT NULL,
    "role" "user_role" NOT NULL,
    "password_hash" TEXT NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "users_pkey" PRIMARY KEY ("user_id")
);

-- CreateIndex
CREATE UNIQUE INDEX "users_username_key" ON "users"("username");

-- CreateIndex
CREATE INDEX "idx_users_role" ON "users"("role");

-- Supabase Row Level Security (RLS) Baseline
-- Penting: tabel users menyimpan password_hash, sehingga RLS wajib aktif
-- agar PostgREST anon/authenticated tidak pernah dapat membaca/menulis tabel ini.
ALTER TABLE "users" ENABLE ROW LEVEL SECURITY;
