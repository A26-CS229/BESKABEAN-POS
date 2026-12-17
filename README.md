# BESKABEAN-POS

**Sistem Stock Opname User-Friendly dan Terintegrasi antara Produk Terjual dengan Pemakaian Bahan Baku Disertai Prediksi Cerdas untuk Optimalisasi HPP UMKM di Outlet Beskabean UPN Veteran Jakarta**

Capstone Project **Tim A26-CS229** — Program **Asah 2026** *led by Dicoding, supported by GoTo*.

---

## 1. Masalah UMKM & Solusi

Berdasarkan wawancara dengan PIC Beskabean Coffee Roastery Cabang UPN Veteran Jakarta (Bapak Anas Gilang Pratama), aplikasi POS vendor saat ini hanya mencatat produk jadi yang terjual tanpa memotong stok bahan baku sesuai resep (*semi-online*). Dampaknya:
- Pengecekan stok bahan baku masih dilakukan manual/tertulis dan fitur *stock opname* eksisting sulit digunakan.
- Pemesanan pasokan ke roastery pusat Palembang hanya mengandalkan taksiran kasar (dilebihkan **20–50%** / 2×).
- Harga Pokok Penjualan (**HPP**) sulit dievaluasi secara detail.

**Solusi BESKABEAN-POS:** Aplikasi web responsif (desktop & ponsel) yang menyediakan:
1. **Master Bahan Baku & Resep Menu (BOM)** tanpa formula rumit, lengkap dengan kalkulasi HPP & gross margin otomatis.
2. **POS Penjualan dengan Auto-BOM Deduction** dalam transaksi database atomik (`SELECT ... FOR UPDATE`) disertai peringatan **Stok Menipis**.
3. **Stock Opname & Restock Sederhana** yang mencatat seluruh mutasi stok (`DEDUCT`, `RESTOCK`, `OPNAME_DIFF`, `WASTE`) secara persisten di PostgreSQL.
4. **Dashboard Analitik Stok & HPP** (omzet, HPP teoritis vs *shrinkage*, kanal penjualan, jam ramai, dan menu terlaris).
5. **Prediksi Stok & Rekomendasi Restock** dengan *caching* di database dan *fallback* rumus *safety stock* berbasis MOQ jika layanan AI sedang tidak tersedia.
6. **Asisten Chatbot Gen AI** yang mengakses data stok/HPP/prediksi langsung dari database via backend, menyimpan riwayat percakapan, serta menolak pertanyaan di luar konteks usaha BeskaBean dengan sopan.

---

## 2. Arsitektur Sistem & Keputusan Teknis

```mermaid
flowchart LR
    U["PIC / Staf (Browser Desktop & HP)"] --> FE["Next.js 16 App Router UI (React 19, Tailwind 4)"]
    FE -->|"fetch JSON /api/*"| BE["Next.js Route Handlers (Backend) + Zod"]
    BE -->|"Prisma 7 + @prisma/adapter-pg"| DB[("PostgreSQL Supabase")]
    BE -->|"REST + timeout + cache/fallback"| AI["ML Forecast Service (FastAPI - AE)"]
    BE -->|"REST via Backend (x-goog-api-key)"| GEM["Google Gemini API / AE Chatbot"]
```

**Keputusan Arsitektur (PRD §18):**
- **D1 — Next.js Full-Stack:** Proyek menggunakan **Next.js 16 (App Router)** dengan Route Handlers sebagai backend alih-alih memisahkan React+Vite dan Express.js sebagaimana rancangan awal Project Plan, guna mempercepat integrasi end-to-end dengan TypeScript & Prisma 7 dalam satu repositori serta menjaga validasi skema ketat menggunakan **Zod** (alternatif resmi Joi di Project Plan).
- **D2 — Chatbot Gen AI:** Terintegrasi langsung di backend POS (`POST /api/ai/chat`) dengan konteks live dari PostgreSQL, aturan prompt *read-only* & sanitasi output AE, *rate limit* 10 req/menit, persistensi riwayat (`chat_sessions`/`chat_messages`), *guardrail* luar konteks, serta Gemini + *fallback* deterministik.
- **D3 — Autentikasi & RBAC 3 Peran:** Sistem login cookie `HttpOnly` bertanda tangan HMAC-SHA256 (`owner`, `kasir`, `developer`) melalui `src/proxy.ts` dan `requireRole()`. `POST /api/pos/reset` hanya aktif untuk peran `developer` atau header `x-admin-token` (`ADMIN_RESET_TOKEN`) saat `ENABLE_DEMO_RESET=true`.
- **D4 — Hosting:** **Vercel** untuk aplikasi Next.js dan **Supabase** (PostgreSQL) untuk database produksi.

---

## 3. Struktur Proyek

```text
BESKABEAN-POS/
├── docs/
│   ├── PRD_BESKABEAN-POS.md        # Product Requirements Document
│   ├── TODO_BACKEND.md             # Daftar tugas & progres Backend
│   ├── USER_GUIDE.md               # Panduan penggunaan staf & PIC cabang
│   ├── api.md                      # Dokumentasi endpoint REST API (/api & /api/v1)
│   ├── database_erd_schema.md      # ERD & arsitektur 3-layer database
│   └── postman/                    # Koleksi Postman & environment local/production
├── public/templates/               # Template CSV impor penjualan cadangan
├── data/
│   ├── data_dictionary_V2.md       # Kamus data hasil Data Science
│   └── RAG.md                      # Kebijakan HPP, komisi kanal, MOQ & SOP
├── notebooks/                      # Notebook audit data, analitik BI, & prep ML (DS)
├── prisma/
│   ├── schema.prisma               # 10 tabel produksi (6 OLTP + 3 AI/Chat + users)
│   ├── migrations/                 # Migrasi Prisma + CHECK + Views + RLS
│   ├── sql/constraints_and_views.sql
│   ├── seed.ts                     # Seeder data simulasi
│   └── seed-users.ts               # Seeder akun default 3 peran (owner/kasir/developer)
├── src/
│   ├── app/api/                    # Next.js Route Handlers (Backend API)
│   ├── components/                 # UI POS, Inventori, Resep, Dashboard, Forecast, Chat
│   ├── context/AppContext.tsx      # State client & konsumsi API
│   └── lib/
│       ├── api/                    # AppError, format respons seragam, withErrorHandler
│       ├── validation/             # Skema validasi Zod per domain
│       ├── services/               # hpp, usage, forecastFallback, forecast, order, alert, chat
│       └── ai/                     # Client HTTP untuk layanan prediksi AI
└── tests/backend/                  # Pengujian otomatis (Vitest)
```

---

## 4. Instalasi & Menjalankan Lokal

### Prasyarat
- Node.js `>= 20` (disarankan Node 22 LTS)
- Akses database PostgreSQL Supabase

### Langkah Setup
1. **Clone & install dependensi:**
   ```bash
   npm install
   ```
2. **Konfigurasi environment variable:**
   Salin `.env.example` menjadi `.env.local` (jangan pernah commit `.env.local` ke Git):
   - `DATABASE_URL`: Supabase **Transaction Pooler** (port `6543`, `?pgbouncer=true`) untuk runtime serverless.
   - `DIRECT_URL`: Supabase **Session Pooler** (port `5432`) untuk Prisma CLI & migrasi.
   - URL-encode karakter khusus pada password (`@`, `#`, spasi, dll.).
   - Isi `GEMINI_API_KEY`, `GEMINI_MODEL`, `AI_SERVICE_URL` (opsional), dan `ADMIN_RESET_TOKEN` bila diperlukan.
3. **Jalankan migrasi database & generate Prisma Client:**
   ```bash
   npx prisma migrate deploy --config=prisma7.config.ts
   npx prisma generate --config=prisma7.config.ts
   ```
4. **Seed data simulasi & akun pengguna:**
   ```bash
   npm run db:seed         # Data awal bahan, menu, resep, & transaksi dummy
   npm run db:seed:users   # Akun default 3 peran (owner, kasir, developer)
   ```
5. **Jalankan server pengembangan:**
   ```bash
   npm run dev
   ```
   Buka `http://localhost:3000`.

### Perintah Verifikasi
```bash
npm test        # Menjalankan seluruh unit & service test backend (Vitest)
npm run lint    # Memeriksa kualitas kode (ESLint)
npm run build   # Generate Prisma Client & build produksi Next.js
```

---

## 5. Ringkasan Endpoint API

Dokumentasi lengkap request/response, RBAC, & kode error tersedia di [`docs/api.md`](docs/api.md) dan koleksi Postman di [`docs/postman/`](docs/postman/). Seluruh endpoint mendukung prefix `/api/...` maupun **`/api/v1/...`**.

| Endpoint | Fungsi |
| :--- | :--- |
| `GET /api/v1/health` | Status API, ping DB (`SELECT 1`), & ping `ai-service` |
| `POST /api/v1/auth/login \| logout` & `GET /me` | Autentikasi cookie `HttpOnly` & RBAC (`owner`, `kasir`, `developer`) |
| `GET /api/v1/pos/bootstrap` | Data awal POS, menu (+HPP), stok, opname, dan pemakaian harian 28 hari |
| `POST /api/v1/pos/reset` | Reset data simulasi (`developer` / token admin `x-admin-token`) |
| `GET / POST /api/v1/ingredients` | Daftar bahan (+`availableStock` & status) / tambah bahan baku |
| `GET / PATCH / DELETE /api/v1/ingredients/[id]` | Detail / ubah metadata / hapus (409 jika dipakai resep/log) |
| `POST /api/v1/ingredients/[id]/restock \| opname \| waste` | Mutasi stok masuk, hitung fisik (`OPNAME_DIFF`), & pencatatan `WASTE` |
| `GET /api/v1/ingredients/[id]/logs` | Riwayat mutasi stok terpaginasi + filter `type`, `from`, `to` |
| `GET / POST /api/v1/menus` & `GET /api/v1/menus/[id]/hpp` | Master menu, resep BOM, & rincian HPP/margin |
| `GET / POST /api/v1/orders` & `POST /orders/import` | Riwayat transaksi, checkout Auto-BOM (+`Idempotency-Key`), & impor CSV |
| `GET /api/v1/alerts` & `GET /api/v1/forecast/stock` | Peringatan stok menipis & prediksi stok (cache DB + fallback safety stock) |
| `GET /api/v1/analytics/dashboard \| ingredient-usage \| menu-profitability` | KPI keuangan (`period` atau `from`/`to`), pemakaian harian bahan, & profitabilitas menu |
| `POST /api/v1/ai/chat` & `GET /api/v1/ai/chat/history` | Chatbot Gen AI berbasis DB (+rate limit 10/menit) & persistensi riwayat |

---

## 6. Sumber Data & Keterbatasan

Sesuai kebijakan kerahasiaan Beskabean Coffee Roastery (resep dan data transaksi POS asli bersifat konfidensial), seluruh data operasional dalam aplikasi ini adalah **data simulasi (*dummy*) terstruktur** yang disusun tim Data Science berdasarkan informasi umum hasil wawancara PIC UMKM dan daftar menu Beskabean (`data/data_dictionary_V2.md` & `data/RAG.md`). Aplikasi ini merupakan **prototipe/MVP** untuk demonstrasi dan validasi, bukan integrasi langsung ke mesin POS vendor.

---

## 7. Sumber Eksternal & Library Utama

- **Web & Backend:** Next.js 16, React 19, TypeScript 5, Tailwind CSS 4, Lucide React, Zod, Vitest.
- **Database:** Prisma 7 (`@prisma/client`, `@prisma/adapter-pg`), `pg`, PostgreSQL on Supabase (`@supabase/supabase-js`, `@supabase/ssr`).
- **AI / Data Science:** Google Gemini API (Free Tier), Python, Pandas, NumPy, Matplotlib, Seaborn, Scikit-Learn *(detail evaluasi model ML & link dashboard Streamlit dilengkapi oleh tim DS & AE)*.

---

## 8. Pengujian

Hasil pengujian otomatis backend (`npm test`):
- **T1 (Master Bahan & Resep):** Validasi input valid, penolakan nama kosong, angka negatif, input huruf pada kolom angka, resep duplikat, dan bahan resep tak dikenal (`400 VALIDATION_ERROR`).
- **T2 (Penjualan & Auto-BOM):** Penjualan 10 cup Kopi Susu memotong stok tepat `10 × takaran resep`, menyimpan *batch* log `DEDUCT`, dan mengembalikan `lowStockAlerts`; pesanan qty `0` atau melebihi stok ditolak tanpa mengubah stok.
- **T3 (Opname, Restock & Peringatan):** Input angka negatif/huruf ditolak; mutasi stok tidak diperbolehkan lewat `PATCH /ingredients/[id]`.
- **T5 (Forecast Fallback):** Pembagian nol pada pemakaian `0` aman (`daysUntilDepleted: null`), saran restock dibulatkan ke MOQ pemasok (`data/RAG.md`), dan gangguan server AI ditangani dengan pesan jelas.
- **T6 (Chatbot Guardrail & Persistensi):** Pesan kosong ditolak (`400`); 10 pertanyaan di luar topik F&B BeskaBean (politik, sepak bola, kripto, saham, fisika kuantum, anime, game, dll.) ditolak sopan tanpa *false positive* pada istilah F&B (*"murah"*, *"Sirup Bolu Kojo"*), dan tersimpan ke `chat_sessions`/`chat_messages`.
- **D3 (Keamanan Reset Demo):** `POST /api/pos/reset` menolak akses tanpa `ENABLE_DEMO_RESET=true` dan token admin valid (`403 FORBIDDEN`).

*(Catatan: Tabel perbandingan model ML, hasil uji UAT bersama PIC UMKM, dan tautan deployment produksi diisi setelah integrasi final AE/DS dan deploy Vercel selesai.)*

---

## 9. Anggota Tim A26-CS229

| ID | Nama | Peran |
| :--- | :--- | :--- |
| FS295B6X1311 | **Nadia Jasmine Aulia** | AI Full-Stack Developer — **Backend** |
| FS295B6Y1165 | **Muhammad Ghalib Rafiqi** | AI Full-Stack Developer — **Frontend** |
| DS295B6Y1142 | **Muhammad Farand Danendra** | Data Science Specialist |
| DS009B6Y1907 | **Miftah Al Ghifari** | Data Science Specialist |
| AE496B6Y1638 | **Satria Wiguna** | Next-Gen AI Engineer |
