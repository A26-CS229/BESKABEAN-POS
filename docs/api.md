# Dokumentasi Backend REST API — BESKABEAN-POS

Dokumen ini menjelaskan seluruh endpoint backend aktif pada aplikasi **BESKABEAN-POS** (Next.js 16 App Router Route Handlers + Prisma 7 + PostgreSQL Supabase + Zod).

> **Konvensi Prefix URL (`/api` & `/api/v1`):** Seluruh endpoint di bawah ini dapat diakses melalui `/api/...` maupun **`/api/v1/...`** (melalui `rewrites()` di `next.config.ts` dan normalisasi di `src/proxy.ts`).
> **Koleksi Postman:** Tersedia di [`docs/postman/BESKABEAN-POS.postman_collection.json`](./postman/BESKABEAN-POS.postman_collection.json) beserta environment `local` & `production`.

## 1. Format Respons & Error Seragam

### Respons Sukses
```json
{
  "success": true,
  "...data"
}
```
*(Khusus `GET /api/analytics/dashboard` mengembalikan objek `OwnerDashboardAnalytics` secara langsung untuk kompatibilitas dashboard analitik.)*

### Respons Error
Seluruh error (termasuk JSON rusak, validasi Zod, stok tidak cukup, data tidak ditemukan, konflik FK/unique, dan akses ditolak) menggunakan struktur seragam:
```json
{
  "success": false,
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Stok awal tidak boleh bernilai negatif.",
    "details": [
      { "field": "stock", "message": "Stok awal tidak boleh bernilai negatif." }
    ]
  },
  "message": "Stok awal tidak boleh bernilai negatif."
}
```

| Kode Error | HTTP Status | Keterangan |
| :--- | :---: | :--- |
| `VALIDATION_ERROR` | `400` | Input tidak valid (kosong, negatif, bukan angka, JSON rusak, bahan resep duplikat/tak dikenal). |
| `INSUFFICIENT_STOCK` | `400` | Stok tersedia (`physical_stock - reserved_stock`) tidak mencukupi untuk pesanan. |
| `UNAUTHORIZED` | `401` | Sesi login tidak ada, tidak valid, atau sudah kedaluwarsa. |
| `FORBIDDEN` | `403` | Peran akun tidak memiliki izin pada fitur ini, atau token admin `x-admin-token` tidak valid pada `POST /api/pos/reset`. |
| `NOT_FOUND` | `404` | Resource (`ingredient_id`, `menu_id`, dll.) tidak ditemukan. |
| `CONFLICT` | `409` | Nama unik sudah terdaftar, menu nonaktif, atau data masih direferensikan riwayat transaksi. |
| `AI_SERVICE_UNAVAILABLE` | `503` | Layanan AI gagal dihubungi (pada `/forecast/stock` tetap dikembalikan `200` dengan data *cache*/*fallback* dan flag `aiServiceAvailable: false`). |
| `RATE_LIMITED` | `429` | Batas permintaan terlampaui. |
| `INTERNAL_ERROR` | `500` | Kesalahan internal server (detail sensitif tidak dibocorkan ke klien). |

---

## 2. Daftar Endpoint

### 2.0 Health Check & Autentikasi (`health`, `auth`)
| Method | Path | Akses | Deskripsi |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/health` | Publik | Status API, ping `SELECT 1` ke PostgreSQL (latensi ms), dan ping `AI_SERVICE_URL/health` (timeout 3 detik). Mengembalikan `200` (`ok`/`degraded`) atau `503` (`unhealthy`). |
| `POST` | `/api/v1/auth/login` | Publik | Login dengan `{ username, password }`. Memverifikasi hash `scrypt` dan menyetel cookie sesi `HttpOnly` bertanda tangan HMAC-SHA256 (`beskabean_session`). |
| `GET` | `/api/v1/auth/me` | Publik | Mengembalikan `{ authenticated, user }` untuk sesi aktif saat ini. |
| `POST` | `/api/v1/auth/logout` | Publik | Menghapus cookie sesi `beskabean_session`. |

**Matriks Hak Akses Peran (RBAC):**
- `owner`: Dashboard Analitik, Stok & Opname, Resep & HPP, Prediksi AI, Pemasok & MOQ, Asisten AI *(tidak boleh akses `POST /orders`, `POST /orders/[id]/complete`, `POST /orders/[id]/cancel`, & `POST /pos/reset`)*.
- `kasir`: `POST /orders`, `POST /orders/[id]/complete`, `POST /orders/[id]/cancel`, `GET /orders` (tanpa HPP), `GET /alerts`, `GET /pos/bootstrap` (tanpa HPP/biaya bahan/opname).
- `developer`: Akses penuh seluruh endpoint termasuk `POST /pos/reset`.

---

### 2.1 Bootstrap & Reset Demo
| Method | Path | Deskripsi |
| :--- | :--- | :--- |
| `GET` | `/api/pos/bootstrap` | Memuat data awal POS: `ingredients`, `menuItems` (dengan `hppPerUnit` & `marginPct`), 50 `orders` terbaru, 120 `opnameRecords`, ringkasan `stats`, dan `dailyUsageByIngredient` (jendela 28 hari `DEDUCT + WASTE`). Untuk peran `kasir`, field sensitif (`costPerUnit`, `hppPerUnit`, `marginPct`, `opnameRecords`) otomatis disensor. |
| `POST` | `/api/pos/reset` | Mereset data simulasi ke baseline. Hanya aktif untuk peran `developer` atau header `x-admin-token === ADMIN_RESET_TOKEN` saat `ENABLE_DEMO_RESET=true`. |

---

### 2.2 Master Bahan Baku (`ingredients`)

#### `GET /api/ingredients`
Query opsional:
- `status`: `AMAN | MENIPIS | HABIS`
- `category`: `coffee | dairy | sweetener | flavor | packaging | other`

Respons `200 OK`:
```json
{
  "success": true,
  "ingredients": [
    {
      "id": "ING01",
      "name": "Espresso Blend Beska",
      "category": "coffee",
      "stock": 9117,
      "reservedStock": 237,
      "availableStock": 8880,
      "status": "MENIPIS",
      "unit": "gr",
      "minStock": 10820,
      "costPerUnit": 233.2,
      "supplierLeadTimeDays": 3,
      "lastRestockDate": "2025-12-30"
    }
  ],
  "total": 10
}
```

#### `POST /api/ingredients`
Body JSON:
```json
{
  "name": "Sirup Hazelnut",
  "category": "flavor",
  "unit": "ml",
  "stock": 1000,
  "minStock": 250,
  "costPerUnit": 40,
  "lastRestockDate": "2026-12-15"
}
```
Validasi ketat: nama wajib tidak kosong, `stock`/`minStock`/`costPerUnit` wajib angka non-negatif (`>= 0`). Mengembalikan `201 Created`.

#### `GET /api/ingredients/[id]`
Mengembalikan detail bahan baku beserta daftar `usedInMenus` yang memakai bahan tersebut.

#### `PATCH /api/ingredients/[id]`
Memperbarui metadata bahan baku (`name`, `category`, `unit`, `minStock`, `costPerUnit`, `shelfLifeDays`, `supplierLeadTimeDays`, `lastRestockDate`).
> **Aturan Konsistensi Stok:** Field `stock` dan `physicalStock` **ditolak (`400 VALIDATION_ERROR`)**. Seluruh perubahan kuantitas stok wajib lewat `/restock` atau `/opname` agar tercatat di `inventory_logs`.

#### `POST /api/ingredients/[id]/restock`
Menambah stok masuk dalam transaksi atomik (`SELECT ... FOR UPDATE`) dan mencatat log `RESTOCK`.
Body JSON:
```json
{
  "amount": 5000,
  "unitCost": 235,
  "performedBy": "Anas (PIC Cabang)",
  "notes": "Pengiriman rutin Senin dari Palembang"
}
```
- `amount` wajib `> 0`.
- `unitCost` opsional (`>= 0`); jika dikirim, memperbarui harga beli aktif `ingredients.unit_cost` dan tercatat pada `inventory_logs.unit_cost_recorded`.

#### `POST /api/ingredients/[id]/opname`
Menyesuaikan stok fisik hasil hitung lapangan dalam transaksi atomik dan mencatat selisih (`OPNAME_DIFF`).
Body JSON:
```json
{
  "physicalStock": 8500,
  "notes": "Kalibrasi grinder pagi",
  "performedBy": "Barista Anas (PIC)"
}
```
- `physicalStock` wajib angka `>= 0`.

#### `DELETE /api/ingredients/[id]`
Menghapus bahan baku (`owner`/`developer`). Jika masih direferensikan di resep menu, menolak dengan `409 CONFLICT` dan daftar nama menu pemakainya; jika masih tercatat di `inventory_logs`, menolak dengan `409 CONFLICT`.

#### `POST /api/ingredients/[id]/waste`
Mencatat pengurangan stok akibat bahan rusak/tumpah/kedaluwarsa dalam transaksi `FOR UPDATE` dan menulis log `WASTE` (`qty_change < 0`).
Body JSON:
```json
{
  "amount": 100,
  "reason": "Susu basi di chiller",
  "performedBy": "Anas (PIC Cabang)"
}
```
Menolak jika `amount <= 0`, `reason` kosong, atau `amount > availableStock` (`400 INSUFFICIENT_STOCK`).

#### `GET /api/ingredients/[id]/logs`
Riwayat mutasi stok per bahan dengan paginasi & filter query:
- `type`: `DEDUCT | RESTOCK | OPNAME_DIFF | WASTE | RESERVE | RELEASE_RESERVE`
- `from`, `to`: format `YYYY-MM-DD`
- `page` (default `1`), `limit` (default `50`, maks `200`)

---

### 2.3 Menu & Resep BOM (`menus`)

#### `GET /api/menus`
Mengembalikan daftar seluruh menu beserta `recipe[]`, `hppPerUnit`, `grossMargin`, dan `marginPct` yang dihitung di backend.

#### `POST /api/menus`
Membuat menu baru beserta resep BOM.
Body JSON:
```json
{
  "name": "Kopi Susu Gula Aren Spesial",
  "category": "Signature Coffee",
  "price": 26000,
  "description": "Espresso blend dengan susu creamy dan gula aren",
  "available": true,
  "recipe": [
    { "ingredientId": "ING01", "amount": 18 },
    { "ingredientId": "ING03", "amount": 120 },
    { "ingredientId": "ING04", "amount": 20 }
  ]
}
```
Validasi ketat: menolak `amount <= 0`, `ingredientId` duplikat dalam satu resep, dan `ingredientId` yang tidak terdaftar di database (`400 VALIDATION_ERROR`).

#### `GET /api/menus/[id]`
Mengembalikan detail menu, `hppPerUnit`, `grossMargin`, `marginPct`, dan `hppBreakdown[]` per komponen bahan.

#### `GET /api/menus/[id]/hpp`
Endpoint khusus rincian HPP per menu (`owner`/`developer`), mengembalikan `menuId`, `menuName`, `category`, `price`, `hppPerUnit`, `grossMargin`, `marginPct`, dan `breakdown[]`.

#### `PATCH /api/menus/[id]`
Memperbarui menu dan/atau mengganti komposisi resep dalam satu transaksi DB. Menolak `ingredientId` tidak dikenal atau duplikat.

#### `DELETE /api/menus/[id]`
Menghapus menu. Jika menu masih direferensikan di `order_items`, mengembalikan `409 CONFLICT` dengan saran menonaktifkan menu (`available: false`).

---

### 2.4 Transaksi POS, Riwayat & Impor CSV (`orders`)

#### `GET /api/orders`
Riwayat transaksi POS terpaginasi (`page`, `limit`) dengan filter opsional `from`, `to` (`YYYY-MM-DD`), `channel`, dan `paymentMethod`. Setiap objek pesanan menyertakan `orderChannel` (`Dine-in | Takeaway | Online Delivery`) dan `discountAmount`. Field `totalHPP` / `totalHpp` dan `hppPerUnit` hanya disertakan untuk `owner`/`developer` (disensor `0` untuk `kasir`).

#### `POST /api/orders`
Mencatat transaksi penjualan dan memotong seluruh bahan baku sesuai resep dalam **satu transaksi atomik** dengan `SELECT ... FOR UPDATE` terurut.
Header opsional:
- `Idempotency-Key`: mencegah pesanan ganda akibat *double-click*/*retry* jaringan (mengembalikan `200 OK` dengan `idempotentReplay: true` jika kunci sudah pernah diproses).
Body JSON:
```json
{
  "items": [
    {
      "menuItemId": "MN01",
      "quantity": 10,
      "modifiers": { "sweetness": "less", "coffee": "extra_shot", "milk": "normal", "ice": "less" }
    }
  ],
  "paymentMethod": "qris",
  "cashierName": "Barista Anas",
  "orderType": "Dine In",
  "discountAmount": 0,
  "notes": "Meja 4"
}
```
- Mendukung `modifiers` opsional per item minuman (`sweetness`, `coffee`, `milk`, `ice`) yang menyesuaikan takaran BOM dan tambahan harga (`extra_shot`, `milk: extra`, `sweetness: extra`) secara otomatis di backend.
- Mendukung kanal `Dine In` / `Dine-in`, `Take Away` / `Takeaway`, dan `Online Delivery`.
- Memvalidasi `availableStock = physical_stock - reserved_stock >= needed`.
- Menyimpan *batch* mutasi `DEDUCT` via `createMany` dan snapshot `hppPerUnit` & `totalHpp`.
- Respons `201 Created` menyertakan `{ order, ingredients, lowStockAlerts }`.

#### `POST /api/orders/[id]/complete`
Menyelesaikan pesanan antrean aktif (`PENDING`, `PAID_RESERVED`, atau `PROCESSING`) menjadi `COMPLETED` dalam transaksi atomik (`kasir`/`developer`; menolak `COMPLETED`/`CANCELLED` dengan `409 CONFLICT`):
- `PENDING`: menghitung kebutuhan BOM dari `order_items` + `recipes`, memvalidasi `availableStock >= needed`, memotong `physical_stock`, menulis log `DEDUCT`, dan mengisi `paid_at`, `processed_at`, `completed_at`.
- `PAID_RESERVED`: memotong `physical_stock` dan melepas `reserved_stock` sesuai log `RESERVE`, menulis log `DEDUCT`, serta mengisi `processed_at` dan `completed_at`.
- `PROCESSING`: jika log `DEDUCT` sudah tercatat saat proses peracikan, tidak memotong stok dua kali (`alreadyDeducted: true`) dan hanya melengkapi status `COMPLETED` + `completed_at`.

#### `POST /api/orders/[id]/cancel`
Membatalkan pesanan (`COMPLETED`, `PROCESSING`, `PAID_RESERVED`, atau `PENDING`) menjadi `CANCELLED` dalam transaksi atomik (`kasir`/`developer`; menolak `CANCELLED` dengan `409 CONFLICT`). Body opsional `{ "reason": "..." }` (maks 200 karakter):
- `COMPLETED` / `PROCESSING` (memiliki log `DEDUCT`): mengembalikan `physical_stock` sesuai log `DEDUCT` dan menulis log kompensasi `RESTOCK` (`reference_order_id = NULL`, notes `[VOID:<orderId>]`, `stockAction: "restored_physical"`).
- `PAID_RESERVED` (memiliki log `RESERVE` tanpa `DEDUCT`): melepas `reserved_stock` tanpa mengubah `physical_stock` dan menulis log `RELEASE_RESERVE` (`qty_change < 0`, `reference_order_id = <orderId>`, `stockAction: "released_reserve"`).
- `PENDING` (tanpa log `DEDUCT`/`RESERVE`): mengubah status menjadi `CANCELLED` tanpa mutasi stok (`stockAction: "none"`).

#### `POST /api/orders/import`
Impor massal rekap penjualan CSV (`owner`/`developer`) via `multipart/form-data` (field `file`), `text/csv`, atau JSON `{ "csv": "..." }` dengan format header `date,menu_id,qty,channel,payment_method` (template tersedia di `public/templates/orders-import-template.csv`). Setiap baris diproses melalui service checkout atomik dan mengembalikan ringkasan `{ summary: { totalRows, succeeded, failed }, results }`.

---

### 2.5 Peringatan Stok & Prediksi AI (`alerts`, `forecast`)

#### `GET /api/alerts`
Mengembalikan daftar peringatan aktif (`MENIPIS`, `HABIS`, darurat `<= 65%` ROP, serta bahan dengan estimasi hari habis `<= supplier_lead_time_days`).

#### `GET /api/forecast/stock?refresh=false`
Mengembalikan estimasi hari stok habis dan saran jumlah restock per bahan:
- Memakai *cache* ML dari tabel `forecast_results` jika umur `< 6 jam` dan `refresh !== true`.
- Jika `AI_SERVICE_URL` tersedia dan merespons valid, menyimpan prediksi ML (`source: "ml"`).
- Jika layanan AI belum dikonfigurasi/mati/timeout, mengembalikan *cache* ML terakhir atau **estimasi rumus safety stock** (`source: "fallback"`, `confidenceScore: null`, pembulatan MOQ sesuai `data/RAG.md`) disertai `meta.aiServiceAvailable = false` dan pesan gangguan yang jelas.

#### `GET / POST / PATCH / DELETE /api/ai/suppliers`
Mengelola kebijakan pemasok, MOQ, dan *lead time* (`owner`/`developer`) dari `ai-service/config/replenishment_policy.json`:
- `GET` dapat berjalan penuh di lingkungan produksi *serverless* (Vercel) karena file JSON kebijakan dibundel melalui `outputFileTracingIncludes` di `next.config.ts`.
- Mutasi tulis (`POST`, `PATCH`, `DELETE`) pada filesystem *read-only* (seperti deployment serverless Vercel) secara eksplisit mengembalikan **`503 AI_SERVICE_UNAVAILABLE`** dengan pesan informatif.

---

### 2.6 Analitik Dashboard (`analytics`)

#### `GET /api/analytics/dashboard?period=all`
Parameter:
- `period`: `all | 30d | this_month | this_year | year-YYYY | month-YYYY-MM`
- **Atau rentang tanggal kustom:** `from=YYYY-MM-DD&to=YYYY-MM-DD` (keduanya wajib diisi berpasangan).
Mengembalikan KPI omzet, HPP teoritis, laba kotor/bersih, tren waktu, jam ramai, pola hari, breakdown kanal, menu terlaris, dan rekap *shrinkage*.

#### `GET /api/analytics/ingredient-usage?ingredientId=&from=&to=`
Pemakaian harian per bahan baku (`owner`/`developer`) dengan pemisahan eksplisit antara `DEDUCT`, `WASTE`, `OPNAME_DIFF` defisit, dan `OPNAME_DIFF` surplus (kuantitas & biaya).

#### `GET /api/analytics/menu-profitability?year=&semester=`
Profitabilitas per menu dan semester dari SQL view `v_menu_profitability` (dengan fallback query otomatis bila view belum terpasang), mendukung filter `year` (`YYYY`) dan `semester` (`H1` / `H2`).

---

### 2.7 Chatbot Gen AI (`ai/chat`)

#### `POST /api/ai/chat`
Body JSON:
```json
{
  "message": "Bahan apa yang sedang menipis?",
  "sessionId": "550e8400-e29b-41d4-a716-446655440000"
}
```
- Konteks stok, HPP menu, forecast, dan alert dibangun **sepenuhnya di backend dari PostgreSQL**.
- Menerapkan *guardrail* regex batas kata (`\b`) untuk menolak pertanyaan di luar topik F&B BeskaBean dengan sopan.
- Memanggil Gemini API lewat header `x-goog-api-key` (dengan `GEMINI_MODEL`, timeout 15 detik, dan penanganan khusus `429` kuota habis → fallback deterministik).
- Menyimpan seluruh percakapan di tabel `chat_sessions` dan `chat_messages`.
- **Akses RBAC & Rate Limit:** Hanya untuk peran `owner` dan `developer`, dibatasi **10 request/menit** per akun & IP (`429 RATE_LIMITED`) untuk menjaga kuota Gemini free tier.
- Output Gemini maupun fallback otomatis dibersihkan dari tanda bintang Markdown (`**` / `*`) agar tampil rapi pada bubble chat plain-text.
- **Integrasi AE (D2):** Logika & aturan prompt dari chatbot AE sudah digabungkan langsung di endpoint ini tanpa proxy eksternal.

#### `GET /api/ai/chat/history?sessionId=<uuid>&limit=50`
Mengembalikan riwayat percakapan tersimpan untuk `sessionId` tertentu secara kronologis.
