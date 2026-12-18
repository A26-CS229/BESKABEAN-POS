# ERD & Database Schema — BeskaBean Coffee Roastery POS (PostgreSQL / Supabase + Prisma v7)

Dokumen ini memetakan **Entity Relationship Diagram (ERD)** dan **Database Schema** produksi untuk migrasi dataset bersih [data_dictionary_V2.md](../data/data_dictionary_V2.md) (`data/processed/`, 10 file CSV, 181 kolom) ke **PostgreSQL di Supabase** menggunakan **Prisma v7 (`@prisma/adapter-pg`)** sesuai implementasi aktif pada branch `main`.

Berkas implementasi terkait:
- **Prisma Schema (v7):** [`prisma/schema.prisma`](../prisma/schema.prisma)
- **Konfigurasi Prisma v7 (membaca `.env.local`):** [`prisma7.config.ts`](../prisma7.config.ts)
- **PostgreSQL Constraints, Composite/Partial Indexes, Analytical Views & RLS:** [`prisma/sql/constraints_and_views.sql`](../prisma/sql/constraints_and_views.sql)
- **Seeding Script:** [`prisma/seed.ts`](../prisma/seed.ts)
- **Runtime Prisma Client (`@prisma/adapter-pg`):** [`src/lib/prisma.ts`](../src/lib/prisma.ts)
- **Lucidchart ERD (Core 3NF, Interaktif & Editable):** [BeskaBean Coffee Roastery POS — Production ERD (Lucidchart)](https://lucid.app/lucidchart/78fc42cf-8edf-4096-8b32-88bbe41d4693/edit?referringApp=other+mcp+clients)

---

## 1. Pemetaan Arsitektur 3-Layer Data (`data_dictionary_V2.md`)

Mengacu pada pemisahan di `data_dictionary_V2.md`, tidak semua dari 10 CSV di `data/processed/` masuk menjadi tabel fisik di database POS:

| Layer | Sumber CSV (`data/processed/`) | Implementasi di Supabase / Sistem | Catatan Arsitektur |
| :--- | :--- | :--- | :--- |
| **Layer 1: Produksi POS (OLTP — 3NF + UI Support)** | `ingredients_clean.csv` (10), `recipes_clean.csv` (37), `orders_clean.csv` (25.139), `order_items_clean.csv` (37.048), `inventory_logs_clean.csv` (222.054) | **6 Tabel Fisik PostgreSQL** (`menus`, `ingredients`, `recipes`, `orders`, `order_items`, `inventory_logs`) | Tabel `menus` dinormalisasi sebagai induk PK/FK `menu_id`. Skema `prisma/schema.prisma` menambahkan kolom pendukung UI POS (seperti `category`, `payment_method`, `cashier_name`, `total_amount`, `total_hpp`, `system_stock`, `performed_by`). Kolom audit cleaning (`*_was_missing`, `*_fixed`, `*_normalized`, `*_imputed`, `menu_name_raw`) dan kolom turunan stok (`available_stock`, `stock_to_rop_ratio`) **tidak disimpan** sebagai kolom statis. |
| **Layer 2: Business Analytics & Grounding RAG AI** | `orders_analytical.csv` (24.361), `menu_profitability.csv` (20), `ingredient_shrinkage_summary.csv` (10) | **4 Read-Only SQL Views** (`v_ingredient_stock_status`, `v_orders_analytical`, `v_menu_profitability`, `v_ingredient_shrinkage_summary`) | Dihitung dinamis dari tabel OLTP agar dashboard BI dan RAG AI selalu sinkron real-time terhadap transaksi baru tanpa risiko data usang (*stale*). |
| **Layer 3: ML Feature Tables (Kausal `<= t-1`)** | `daily_hpp_features.csv` (365 × 43), `daily_ingredient_demand_features.csv` (3.650 × 33) | **Di luar DB POS** (dikelola pipeline `ai-service` / `notebooks/03_ml_data_understanding_prep.ipynb`) | Seluruh fitur *lag*, *rolling shifted*, harga aktif kausal, dan target horizon (`target_next_1d_usage_qty`, `target_lead_time_usage_qty`) dibangun ulang secara berkala oleh `ai-service` saat *Batch Retraining* dari tabel OLTP. |

---

## 2. Entity Relationship Diagram (ERD)

### 2.1 ERD Produksi OLTP (6 Tabel — Tersinkron dengan `prisma/schema.prisma` di `main`)

> *Catatan: Diagram Lucidchart menampilkan 6 tabel inti 3NF, sedangkan Mermaid ERD di bawah mencakup seluruh kolom inti 3NF sekaligus kolom pendukung UI POS yang aktif pada [`prisma/schema.prisma`](../prisma/schema.prisma).*

```mermaid
erDiagram
    menus {
        varchar_10 menu_id PK "MN01..MN10"
        varchar_100 menu_name UK "Nama menu kanonik"
        decimal_12_2 unit_price "Harga jual aktif (>= 0)"
        boolean is_active "Default true"
        timestamptz created_at "Waktu buat"
        timestamptz updated_at "Waktu ubah"
        varchar_50 category "UI: kategori menu"
        text description "UI: deskripsi (nullable)"
        text image_url "UI: URL gambar (nullable)"
    }

    ingredients {
        varchar_10 ingredient_id PK "ING01..ING10"
        varchar_100 ingredient_name UK "Nama bahan baku"
        ingredient_unit unit "gram | ml | pcs"
        decimal_12_2 unit_cost "Harga beli aktif (>= 0)"
        smallint shelf_life_days "Umur simpan hari (> 0)"
        decimal_14_3 physical_stock "Stok fisik (>= 0)"
        decimal_14_3 reserved_stock "Stok terkunci (>= 0)"
        decimal_14_3 reorder_point "Ambang ROP (>= 0)"
        smallint supplier_lead_time_days "Lead time hari (> 0)"
        timestamptz created_at "Waktu buat"
        timestamptz updated_at "Waktu ubah"
        ingredient_category category "UI: coffee|dairy|sweetener|flavor|packaging|other"
        timestamptz last_restock_date "UI: restock terakhir (nullable)"
    }

    recipes {
        varchar_10 recipe_id PK "RCP001..RCP037"
        varchar_10 menu_id FK "Ref menus (UK pair)"
        varchar_10 ingredient_id FK "Ref ingredients (UK pair)"
        decimal_12_3 qty_required "Takaran per 1 unit (> 0)"
        ingredient_unit unit "gram | ml | pcs"
    }

    orders {
        varchar_20 order_id PK "ORD000001..ORD025139"
        timestamptz created_at "Waktu pesanan dibuat"
        timestamptz paid_at "Nullable: saat dibayar"
        timestamptz processed_at "Nullable: saat diracik"
        timestamptz completed_at "Nullable: saat selesai"
        order_status status "PENDING..COMPLETED|CANCELLED"
        order_channel order_channel "Dine-in|Takeaway|Online Delivery"
        decimal_12_2 discount_amount "Diskon Rupiah (>= 0)"
        payment_method payment_method "UI: cash|qris|transfer"
        text cashier_name "UI: nama kasir (nullable)"
        decimal_14_2 total_amount "UI: snapshot total bayar (>= 0)"
        decimal_14_2 total_hpp "UI: snapshot total HPP (>= 0)"
        text notes "UI: catatan transaksi (nullable)"
    }

    order_items {
        varchar_20 item_id PK "ITM0000001..ITM0037048"
        varchar_20 order_id FK "Ref orders (CASCADE)"
        varchar_10 menu_id FK "Ref menus (RESTRICT)"
        integer qty "Jumlah unit (> 0)"
        decimal_12_2 unit_price "Snapshot harga transaksi (>= 0)"
        decimal_14_2 subtotal "qty * unit_price"
        varchar_100 menu_name "UI: snapshot nama menu"
        decimal_12_2 hpp_per_unit "UI: snapshot HPP/unit (>= 0)"
    }

    inventory_logs {
        varchar_20 log_id PK "LOG0000001..LOG0221996"
        varchar_10 ingredient_id FK "Ref ingredients (RESTRICT)"
        stock_mutation_type mutation_type "WASTE|RESERVE|DEDUCT|RELEASE_RESERVE|RESTOCK|OPNAME_DIFF"
        decimal_14_3 qty_change "Positif/negatif/0 sesuai tipe"
        decimal_12_2 unit_cost_recorded "Snapshot harga bahan (>= 0)"
        varchar_20 reference_order_id FK "Nullable: Ref orders (SET NULL)"
        text notes "Catatan penyebab mutasi"
        timestamptz timestamp "Waktu mutasi"
        decimal_14_3 system_stock "UI opname: stok sistem (nullable)"
        decimal_14_3 physical_stock "UI opname: stok fisik (nullable)"
        text performed_by "UI: PIC/kasir (nullable)"
    }

    menus ||--|{ recipes : "memiliki komposisi BOM"
    ingredients ||--o{ recipes : "digunakan pada resep"
    menus ||--o{ order_items : "dipesan sebagai"
    orders ||--|{ order_items : "memuat rincian item"
    orders ||--o{ inventory_logs : "memicu RESERVE/DEDUCT/RELEASE"
    ingredients ||--o{ inventory_logs : "mencatat mutasi buku besar"
```

### 2.2 Arsitektur Aliran Data: OLTP → SQL Views (BI/RAG) & Pipeline ML (`ai-service`)

```mermaid
flowchart LR
    subgraph OLTP["Supabase PostgreSQL — Tabel Produksi OLTP"]
        M["menus"]
        I["ingredients"]
        R["recipes"]
        O["orders"]
        OI["order_items"]
        IL["inventory_logs"]
    end

    subgraph VIEWS["Supabase PostgreSQL — Read-Only SQL Views"]
        V1["v_ingredient_stock_status"]
        V2["v_orders_analytical"]
        V3["v_menu_profitability"]
        V4["v_ingredient_shrinkage_summary"]
    end

    subgraph AI["ai-service — Batch Retraining & RAG"]
        ML1["daily_hpp_features (365x43)"]
        ML2["daily_ingredient_demand_features (3650x33)"]
        RAG["RAG AI Knowledge + Live Metrics"]
    end

    I --> V1
    O --> V2
    OI --> V2
    IL --> V2
    M --> V3
    O --> V3
    OI --> V3
    R --> V3
    IL --> V3
    V1 --> V4
    IL --> V4

    V2 --> RAG
    V3 --> RAG
    V4 --> RAG
    O --> ML1
    IL --> ML1
    I --> ML2
    IL --> ML2
```

---

## 3. Spesifikasi Detail Skema Database

### 3.1 PostgreSQL Enums (`prisma/schema.prisma`)
Semua nilai enum memakai `@map(...)` sehingga nilai string di PostgreSQL cocok 1:1 dengan isi `data/processed/*_clean.csv` maupun kontrak UI Next.js:

| PostgreSQL Enum | Nilai Database (`@map`) | Prisma Enum Member |
| :--- | :--- | :--- |
| `ingredient_unit` | `'gram'`, `'ml'`, `'pcs'` | `GRAM`, `ML`, `PCS` |
| `order_status` | `'PENDING'`, `'PAID_RESERVED'`, `'PROCESSING'`, `'COMPLETED'`, `'CANCELLED'` | `PENDING`, `PAID_RESERVED`, `PROCESSING`, `COMPLETED`, `CANCELLED` |
| `order_channel` | `'Dine-in'`, `'Takeaway'`, `'Online Delivery'` | `DINE_IN`, `TAKEAWAY`, `ONLINE_DELIVERY` |
| `stock_mutation_type` | `'WASTE'`, `'RESERVE'`, `'DEDUCT'`, `'RELEASE_RESERVE'`, `'RESTOCK'`, `'OPNAME_DIFF'` | `WASTE`, `RESERVE`, `DEDUCT`, `RELEASE_RESERVE`, `RESTOCK`, `OPNAME_DIFF` |
| `IngredientCategory` *(UI)* | `'coffee'`, `'dairy'`, `'sweetener'`, `'flavor'`, `'packaging'`, `'other'` | `COFFEE`, `DAIRY`, `SWEETENER`, `FLAVOR`, `PACKAGING`, `OTHER` |
| `PaymentMethod` *(UI)* | `'cash'`, `'qris'`, `'transfer'` | `CASH`, `QRIS`, `TRANSFER` |

### 3.2 Pemetaan Kolom CSV → Tabel Produksi

| Tabel Produksi | Sumber CSV / Seed | Kolom Inti Dimigrasi | Kolom UI Tambahan (`main`) | Kolom Sengaja Dikeluarkan |
| :--- | :--- | :--- | :--- | :--- |
| `menus` | `BASELINE_MENUS` & unik `order_items_clean.csv` (10 baris) | `menu_id`, `menu_name`, `unit_price`, `is_active`, `created_at`, `updated_at` | `category`, `description`, `image_url` | — |
| `ingredients` | `ingredients_clean.csv` (10 baris) | `ingredient_id`, `ingredient_name`, `unit`, `unit_cost`, `shelf_life_days`, `physical_stock`, `reserved_stock`, `reorder_point`, `supplier_lead_time_days`, `created_at`, `updated_at` | `category`, `last_restock_date` | `available_stock`, `stock_to_rop_ratio` *(via `v_ingredient_stock_status`)* |
| `recipes` | `recipes_clean.csv` (37 baris) | `recipe_id`, `menu_id`, `ingredient_id`, `qty_required`, `unit` | — | `is_unit_normalized` *(audit)* |
| `orders` | `orders_clean.csv` (25.139 baris) | `order_id`, `created_at`, `paid_at`, `processed_at`, `completed_at`, `status`, `order_channel`, `discount_amount` | `payment_method`, `cashier_name`, `total_amount`, `total_hpp`, `notes` | `discount_was_missing` *(audit)* |
| `order_items` | `order_items_clean.csv` (37.048 baris) | `item_id`, `order_id`, `menu_id`, `qty`, `unit_price`, `subtotal` | `menu_name`, `hpp_per_unit` | `menu_name_raw`, `is_qty_outlier_fixed` *(audit)* |
| `inventory_logs` | `inventory_logs_clean.csv` (222.054 baris) | `log_id`, `ingredient_id`, `mutation_type`, `qty_change`, `unit_cost_recorded`, `reference_order_id`, `notes`, `timestamp` | `system_stock`, `physical_stock`, `performed_by` | `is_cost_outlier_fixed`, `is_qty_imputed` *(audit)* |

### 3.3 Aturan Integritas (`CHECK` Constraints) & Indeks Kunci
Seluruh aturan pada [`prisma/sql/constraints_and_views.sql`](../prisma/sql/constraints_and_views.sql) telah disesuaikan agar **100% lulus** baik terhadap seluruh `284.288` baris CSV historis maupun perilaku *endpoint* produksi di `src/app/api/*`:

1. **Nilai Non-Negatif & Konsistensi Harga/Stok:**
   - `menus`: `unit_price >= 0` *(kompatibel dengan `POST /api/menus`)*.
   - `ingredients`: `unit_cost >= 0`, `physical_stock >= 0`, `reserved_stock >= 0`, `reorder_point >= 0`, `shelf_life_days > 0`, `supplier_lead_time_days > 0`.
   - `orders`: `discount_amount >= 0`, `total_amount >= 0`, `total_hpp >= 0`.
   - `order_items`: `qty > 0`, `unit_price >= 0`, `hpp_per_unit >= 0`, `subtotal = qty * unit_price`.
2. **Kronologi & Siklus Status POS (`orders`):**
   - Urutan waktu: `created_at <= paid_at <= processed_at <= completed_at` (selama non-null).
   - Konsistensi status: `PENDING` (semua timestamp proses `NULL`), `PAID_RESERVED` (`paid_at` terisi), `PROCESSING` (`paid_at` & `processed_at` terisi), `COMPLETED` (semua 4 timestamp terisi), `CANCELLED` (`processed_at` & `completed_at` `NULL`).
3. **Aturan Tanda `qty_change` & FK pada `inventory_logs`:**
   - `RESTOCK`: `qty_change > 0` dan `reference_order_id IS NULL`.
   - `RESERVE`: `qty_change > 0` dan `reference_order_id IS NOT NULL`.
   - `DEDUCT`: `qty_change < 0` dan `reference_order_id IS NOT NULL`.
   - `RELEASE_RESERVE`: `qty_change < 0` dan `reference_order_id IS NOT NULL`.
   - `WASTE`: `qty_change < 0` dan `reference_order_id IS NULL`.
   - `OPNAME_DIFF`: `reference_order_id IS NULL` *(mengizinkan `qty_change = 0` untuk audit "Sesuai (Match)" dari `POST /api/ingredients/[id]/opname`, defisit `-`, maupun surplus `+`)*.
4. **Indeks Kritis untuk Performa POS & Analitik:**
   - `uq_inventory_logs_order_ing_mut` (*partial unique index* pada `(reference_order_id, ingredient_id, mutation_type) WHERE reference_order_id IS NOT NULL`): mencegah *double-RESERVE* / *double-DEDUCT* akibat *retry* request jaringan.
   - `idx_orders_active_queue` (*partial index* khusus status aktif `PENDING`, `PAID_RESERVED`, `PROCESSING`).
   - Composite index `idx_orders_status_created_at`, `idx_orders_channel_created_at`, `idx_inventory_logs_ingredient_ts`, `idx_inventory_logs_mutation_ts` untuk mempercepat agregasi HPP, *shrinkage*, dan penarikan *Batch Retraining ML*.

---

## 4. Panduan Migrasi Prisma v7 → Supabase PostgreSQL

### 4.1 Konfigurasi Environment Variable (`.env.local`)
Pada branch `main`, [`prisma7.config.ts`](../prisma7.config.ts) secara eksplisit memuat **`.env.local`** terlebih dahulu (`loadEnv({ path: ".env.local" })`) lalu fallback ke `.env`, dan memilih `DIRECT_URL ?? DATABASE_URL` untuk migrasi:

```env
# Transaction Pooler (PgBouncer, port 6543) — dipakai runtime Next.js (src/lib/prisma.ts)
DATABASE_URL="postgresql://postgres.<project-ref>:<PASSWORD>@aws-0-<region>.pooler.supabase.com:6543/postgres?pgbouncer=true"

# Direct / Session Connection (port 5432) — dipakai prisma migrate (prisma7.config.ts) & seeding
DIRECT_URL="postgresql://postgres.<project-ref>:<PASSWORD>@aws-0-<region>.pooler.supabase.com:5432/postgres"
```

### 4.2 Langkah Eksekusi Migrasi Prisma v7 (2 Tahap)
Jalankan dari **root repositori** (`BESKABEAN-POS/`) dengan menyertakan `--config=prisma7.config.ts`:

```bash
# 1. Buat & terapkan migrasi tabel, enum, FK, dan index dasar dari prisma/schema.prisma
npx prisma migrate dev --config=prisma7.config.ts --name init_beskabean_pos

# 2. Buat custom migration kosong untuk menyisipkan CHECK constraints, composite/partial index, 4 SQL Views & RLS
npx prisma migrate dev --config=prisma7.config.ts --create-only --name add_checks_views_rls

# 3. Salin seluruh isi prisma/sql/constraints_and_views.sql ke file prisma/migrations/<timestamp>_add_checks_views_rls/migration.sql, lalu jalankan:
npx prisma migrate dev --config=prisma7.config.ts

# 4. Generate Prisma Client v7 (output: src/generated/prisma)
npx prisma generate --config=prisma7.config.ts
```

### 4.3 Seeding & Verifikasi Pasca-Migrasi
1. **Jalankan Seeding:**
   - Skrip [`prisma/seed.ts`](../prisma/seed.ts) dijalankan melalui `npm run db:seed` (`tsx --env-file=.env.local prisma/seed.ts`) dan otomatis menambahkan offset `+07:00` (WIB) saat parsing timestamp CSV.
   - Pastikan path dataset diarahkan ke `data/processed` di komputer Anda (cek variabel env / konstanta `DEFAULT_DATASET_DIR` pada `prisma/seed.ts`).
2. **Verifikasi SQL Pasca-Seeding di Supabase SQL Editor:**
   - `SELECT * FROM v_ingredient_stock_status;` → `available_stock` dan `stock_to_rop_ratio` harus cocok dengan `ingredients_clean.csv`.
   - `SELECT COUNT(*) FROM orders WHERE status IN ('PENDING','PAID_RESERVED','PROCESSING');` → harus mengembalikan `15` antrean aktif EOY.
   - `SELECT COUNT(*) FROM v_orders_analytical;` → harus mengembalikan `24.361` baris `COMPLETED`.

---

## 6. Tabel Tambahan AI & Persistensi Chat (Migrasi `20261215100000_add_forecast_and_chat_tables`)

Untuk mendukung *caching* hasil prediksi stok (Mitigasi Risiko #3) serta penyimpanan riwayat layanan Gen AI (Checklist Side Quest), ditambahkan 3 tabel baru pada [`prisma/schema.prisma`](../prisma/schema.prisma) dan [`prisma/migrations/20261215100000_add_forecast_and_chat_tables/migration.sql`](../prisma/migrations/20261215100000_add_forecast_and_chat_tables/migration.sql):

| Tabel | Primary Key | Foreign Key & Index | Fungsi |
| :--- | :--- | :--- | :--- |
| `forecast_results` | `forecast_id` (`VARCHAR(24)`) | `ingredient_id` → `ingredients(ingredient_id)` (`ON DELETE CASCADE`); composite index `(ingredient_id, generated_at DESC)` | Menyimpan *cache* hasil prediksi pemakaian harian, estimasi hari habis (`days_until_depleted`, nullable), tanggal habis (`stockout_date`), rekomendasi restock, urgensi (`safe`/`warning`/`critical`), `source` (`ml`/`fallback`), `model_version`, dan `confidence` (nullable untuk *fallback*). |
| `chat_sessions` | `session_id` (`VARCHAR(36)`, UUID) | – | Mengelompokkan sesi percakapan Asisten AI per pengguna/sesi. |
| `chat_messages` | `message_id` (`VARCHAR(24)`) | `session_id` → `chat_sessions(session_id)` (`ON DELETE CASCADE`); composite index `(session_id, created_at ASC)` | Menyimpan setiap pesan `user` & `assistant`, penanda `is_out_of_scope`, `source` (`ae_service`/`gemini`/`fallback`/`guardrail`), dan `latency_ms`. |

Seluruh tabel baru dilengkapi:
- **CHECK constraints** non-negatif (`predicted_daily_usage >= 0`, `days_until_depleted >= 0`, `recommended_restock_qty >= 0`, `0 <= confidence <= 1`, `latency_ms >= 0`).
- **Supabase Row Level Security (`ENABLE ROW LEVEL SECURITY`)** konsisten dengan 6 tabel inti OLTP sehingga akses `anon` PostgREST tetap tertutup dan seluruh akses melalui backend server Prisma.

---

## 7. Tabel Autentikasi & RBAC (Migrasi `20261217100000_add_users_auth`)

Untuk mendukung sistem login berbasis peran (**`owner`**, **`kasir`**, **`developer`**), ditambahkan enum `user_role` dan tabel `users` pada [`prisma/schema.prisma`](../prisma/schema.prisma) dan [`prisma/migrations/20261217100000_add_users_auth/migration.sql`](../prisma/migrations/20261217100000_add_users_auth/migration.sql):

| Tabel | Primary Key | Unique & Index | Kolom & Fungsi |
| :--- | :--- | :--- | :--- |
| `users` | `user_id` (`VARCHAR(24)`) | `UNIQUE (username)`; `idx_users_role (role)` | Menyimpan kredensial pengguna (`username`, `password_hash` berbasis `scrypt`, `full_name`, `role` enum `user_role`, `is_active`, `created_at`, `updated_at`). |

- **Supabase Row Level Security:** `ALTER TABLE "users" ENABLE ROW LEVEL SECURITY;` aktif sehingga kredensial/hash tidak pernah terekspos ke kunci `anon` Supabase.
- **Seeding akun default:** jalankan `npm run db:seed:users` (`prisma/seed-users.ts`) setelah migrasi diterapkan. Password dapat dikustomisasi melalui variabel env `SEED_OWNER_PASSWORD`, `SEED_KASIR_PASSWORD`, dan `SEED_DEVELOPER_PASSWORD`.

---

## 8. Hardening Skema Wave 3 (Migrasi `20261218023000` & `20261218190000`)

Dua migrasi lanjutan diterapkan untuk integritas produksi dan keamanan sesi:
- `orders.idempotency_key` (`VARCHAR(128) UNIQUE`): mencegah pencatatan transaksi ganda saat *double-click* atau *retry* jaringan.
- `chat_sessions.user_id` (`VARCHAR(24)`): mengikat kepemilikan sesi riwayat Asisten AI per pengguna terautentikasi.
- `chk_ingredients_physical_gte_reserved`: memastikan `physical_stock >= reserved_stock` pada setiap mutasi stok.
- `inventory_logs_reference_order_id_fkey`: diperketat menjadi `ON DELETE RESTRICT` agar order yang masih memiliki jejak mutasi stok tidak dapat terhapus tanpa membersihkan log terkait terlebih dahulu.
- `v_ingredient_shrinkage_summary`: diperbarui agar mengecualikan mutasi `DEDUCT` yang berasal dari pesanan berstatus `CANCELLED`.
