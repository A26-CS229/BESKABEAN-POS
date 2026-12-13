-- CreateEnum
CREATE TYPE "ingredient_unit" AS ENUM ('gram', 'ml', 'pcs');

-- CreateEnum
CREATE TYPE "order_status" AS ENUM ('PENDING', 'PAID_RESERVED', 'PROCESSING', 'COMPLETED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "order_channel" AS ENUM ('Dine-in', 'Takeaway', 'Online Delivery');

-- CreateEnum
CREATE TYPE "stock_mutation_type" AS ENUM ('WASTE', 'RESERVE', 'DEDUCT', 'RELEASE_RESERVE', 'RESTOCK', 'OPNAME_DIFF');

-- CreateEnum
CREATE TYPE "IngredientCategory" AS ENUM ('coffee', 'dairy', 'sweetener', 'flavor', 'packaging', 'other');

-- CreateEnum
CREATE TYPE "PaymentMethod" AS ENUM ('cash', 'qris', 'transfer');

-- CreateTable
CREATE TABLE "menus" (
    "menu_id" VARCHAR(10) NOT NULL,
    "menu_name" VARCHAR(100) NOT NULL,
    "unit_price" DECIMAL(12,2) NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,
    "category" VARCHAR(50) NOT NULL DEFAULT 'Signature Coffee',
    "description" TEXT,
    "image_url" TEXT,

    CONSTRAINT "menus_pkey" PRIMARY KEY ("menu_id")
);

-- CreateTable
CREATE TABLE "ingredients" (
    "ingredient_id" VARCHAR(10) NOT NULL,
    "ingredient_name" VARCHAR(100) NOT NULL,
    "unit" "ingredient_unit" NOT NULL,
    "unit_cost" DECIMAL(12,2) NOT NULL,
    "shelf_life_days" SMALLINT NOT NULL DEFAULT 30,
    "physical_stock" DECIMAL(14,3) NOT NULL DEFAULT 0,
    "reserved_stock" DECIMAL(14,3) NOT NULL DEFAULT 0,
    "reorder_point" DECIMAL(14,3) NOT NULL DEFAULT 0,
    "supplier_lead_time_days" SMALLINT NOT NULL DEFAULT 3,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,
    "category" "IngredientCategory" NOT NULL DEFAULT 'other',
    "last_restock_date" TIMESTAMPTZ,

    CONSTRAINT "ingredients_pkey" PRIMARY KEY ("ingredient_id")
);

-- CreateTable
CREATE TABLE "recipes" (
    "recipe_id" VARCHAR(10) NOT NULL,
    "menu_id" VARCHAR(10) NOT NULL,
    "ingredient_id" VARCHAR(10) NOT NULL,
    "qty_required" DECIMAL(12,3) NOT NULL,
    "unit" "ingredient_unit" NOT NULL,

    CONSTRAINT "recipes_pkey" PRIMARY KEY ("recipe_id")
);

-- CreateTable
CREATE TABLE "orders" (
    "order_id" VARCHAR(20) NOT NULL,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "paid_at" TIMESTAMPTZ,
    "processed_at" TIMESTAMPTZ,
    "completed_at" TIMESTAMPTZ,
    "status" "order_status" NOT NULL DEFAULT 'COMPLETED',
    "order_channel" "order_channel" NOT NULL DEFAULT 'Dine-in',
    "discount_amount" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "payment_method" "PaymentMethod" NOT NULL DEFAULT 'cash',
    "cashier_name" TEXT,
    "total_amount" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "total_hpp" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "notes" TEXT,

    CONSTRAINT "orders_pkey" PRIMARY KEY ("order_id")
);

-- CreateTable
CREATE TABLE "order_items" (
    "item_id" VARCHAR(20) NOT NULL,
    "order_id" VARCHAR(20) NOT NULL,
    "menu_id" VARCHAR(10) NOT NULL,
    "qty" INTEGER NOT NULL,
    "unit_price" DECIMAL(12,2) NOT NULL,
    "subtotal" DECIMAL(14,2) NOT NULL,
    "menu_name" VARCHAR(100) NOT NULL,
    "hpp_per_unit" DECIMAL(12,2) NOT NULL DEFAULT 0,

    CONSTRAINT "order_items_pkey" PRIMARY KEY ("item_id")
);

-- CreateTable
CREATE TABLE "inventory_logs" (
    "log_id" VARCHAR(20) NOT NULL,
    "ingredient_id" VARCHAR(10) NOT NULL,
    "mutation_type" "stock_mutation_type" NOT NULL,
    "qty_change" DECIMAL(14,3) NOT NULL,
    "unit_cost_recorded" DECIMAL(12,2) NOT NULL,
    "reference_order_id" VARCHAR(20),
    "notes" TEXT,
    "timestamp" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "system_stock" DECIMAL(14,3),
    "physical_stock" DECIMAL(14,3),
    "performed_by" TEXT,

    CONSTRAINT "inventory_logs_pkey" PRIMARY KEY ("log_id")
);

-- CreateIndex
CREATE UNIQUE INDEX "menus_menu_name_key" ON "menus"("menu_name");

-- CreateIndex
CREATE UNIQUE INDEX "ingredients_ingredient_name_key" ON "ingredients"("ingredient_name");

-- CreateIndex
CREATE INDEX "recipes_menu_id_idx" ON "recipes"("menu_id");

-- CreateIndex
CREATE INDEX "recipes_ingredient_id_idx" ON "recipes"("ingredient_id");

-- CreateIndex
CREATE UNIQUE INDEX "recipes_menu_id_ingredient_id_key" ON "recipes"("menu_id", "ingredient_id");

-- CreateIndex
CREATE INDEX "orders_created_at_idx" ON "orders"("created_at");

-- CreateIndex
CREATE INDEX "orders_status_idx" ON "orders"("status");

-- CreateIndex
CREATE INDEX "order_items_order_id_idx" ON "order_items"("order_id");

-- CreateIndex
CREATE INDEX "order_items_menu_id_idx" ON "order_items"("menu_id");

-- CreateIndex
CREATE INDEX "inventory_logs_ingredient_id_idx" ON "inventory_logs"("ingredient_id");

-- CreateIndex
CREATE INDEX "inventory_logs_reference_order_id_idx" ON "inventory_logs"("reference_order_id");

-- CreateIndex
CREATE INDEX "inventory_logs_timestamp_idx" ON "inventory_logs"("timestamp");

-- AddForeignKey
ALTER TABLE "recipes" ADD CONSTRAINT "recipes_menu_id_fkey" FOREIGN KEY ("menu_id") REFERENCES "menus"("menu_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "recipes" ADD CONSTRAINT "recipes_ingredient_id_fkey" FOREIGN KEY ("ingredient_id") REFERENCES "ingredients"("ingredient_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "order_items" ADD CONSTRAINT "order_items_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "orders"("order_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "order_items" ADD CONSTRAINT "order_items_menu_id_fkey" FOREIGN KEY ("menu_id") REFERENCES "menus"("menu_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inventory_logs" ADD CONSTRAINT "inventory_logs_ingredient_id_fkey" FOREIGN KEY ("ingredient_id") REFERENCES "ingredients"("ingredient_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inventory_logs" ADD CONSTRAINT "inventory_logs_reference_order_id_fkey" FOREIGN KEY ("reference_order_id") REFERENCES "orders"("order_id") ON DELETE SET NULL ON UPDATE CASCADE;
