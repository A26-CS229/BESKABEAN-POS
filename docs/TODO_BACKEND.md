# ✅ To-Do List Backend Developer — BESKABEAN-POS

| Atribut | Keterangan |
| :--- | :--- |
| Pemilik | **Nadia Jasmine Aulia**, AI Full-Stack Developer (Backend) |
| Acuan | [PRD_BESKABEAN-POS.md](./PRD_BESKABEAN-POS.md), Project Plan A26-CS229, Worksheet Checklist Capstone |
| Periode | **15–20 Desember 2026** (Minggu 4: Pengujian, Perbaikan, Demo & Dokumentasi) |
| Stack aktual | Next.js 16 Route Handlers (`src/app/api/**/route.ts`), Prisma 7 + `@prisma/adapter-pg`, PostgreSQL Supabase, Gemini API, ai-service FastAPI (milik AE) |

> [!IMPORTANT]
> Sesuai `AGENTS.md`, Next.js versi ini berbeda dari versi lama. Baca dokumentasinya sebelum menulis kode:
> `node_modules/next/dist/docs/01-app/01-getting-started/15-route-handlers.md`, `.../03-api-reference/03-file-conventions/route.md`, `.../02-guides/environment-variables.md`, dan `.../01-getting-started/17-deploying.md`. Di Next 16, `middleware` berganti nama menjadi **`proxy`** (`.../03-file-conventions/proxy.md`).

**Legenda prioritas:**
- **P0** wajib untuk Main Quest/demo. Jika tidak dikerjakan, demo gagal.
- **P1** penting untuk Side Quest atau kualitas.
- **P2** nilai tambah, dikerjakan jika ada waktu.

Estimasi dalam jam kerja efektif.

---

## Ringkasan Kondisi Backend Saat Ini (Update 17 Desember 2026)

| Sudah berjalan ✅ | Belum / tersisa ❌ |
| :--- | :--- |
| Skema Prisma **10 tabel** (6 OLTP + `forecast_results`, `chat_sessions`, `chat_messages`, `users`), 4 migrasi, CHECK constraint, 4 SQL view, RLS aktif semua tabel | Migrasi terbaru (`forecast_results`, `chat_*`, `users`) & seed user belum dieksekusi ke DB production Supabase (`prisma migrate deploy` + `npm run db:seed:users`) |
| **Autentikasi & RBAC 3 peran** (`owner`, `kasir`, `developer`): `src/proxy.ts`, `/login`, `/api/auth/login|logout|me`, `scrypt` + HMAC-SHA256 `HttpOnly` cookie, `requireRole()` di seluruh API | URL deployment online untuk `ai-service` FastAPI & kontrak `POST /predict/sales-monthly` (opsional P1) |
| **Seluruh endpoint P0, P1, & P2 backend lengkap** (prefix `/api` & `/api/v1`): CRUD bahan + `DELETE` + `waste` + `logs`, menu + `/hpp`, `GET/POST /orders` (`Idempotency-Key`) + `/orders/import` CSV, `/alerts`, `/health`, analitik `dashboard` (`from`/`to`), `ingredient-usage`, `menu-profitability` | Pengujian manual/UAT & pencatatan hasil uji di **Google Sheets** + pelacakan bug di **GitHub Issues** (`G5`) |
| Prediksi stok & chatbot AI: `/api/forecast/stock` (cache + fallback), `/api/ai/forecast` + `ai-service/` (PR #17), `/api/ai/chat` (aturan AE digabung + live DB context + rate limit 10 req/menit + guardrail `\b` + persistensi + `/history`) | Deployment final ke **Vercel** (`H1`–`H7`: env production, migrasi Supabase, *smoke test* laptop & HP, link live di README) |
| Keamanan & kualitas: audit secret Git bersih (`F3`), repo bersih (`A5`), koleksi Postman (`G4`), panduan pengguna (`I4`), **35/35 test Vitest lulus**, **`eslint` 0 error**, **`tsc --noEmit` & `next build` bersih** | Pengumpulan bukti screenshot/tautan checklist Main Quest pasca-deploy (`I5`) & sinkronisasi final metrik ML ke `README.md` |

---

## Rencana Harian

| Hari | Tanggal | Target |
| :--- | :--- | :--- |
| 1 | Sen, 15 Des | Bagian **A** (kontrak & fondasi) + **B** (validasi) |
| 2 | Sel, 16 Des | Bagian **C** (endpoint pelengkap stok/menu/order) + mulai **D** (forecast) |
| 3 | Rab, 17 Des | Selesaikan **D** (forecast + cache + fallback) + **E** (chat + riwayat) |
| 4 | Kam, 18 Des | **F** (keamanan) + **G** (pengujian) + **H** (deploy) → *code freeze* |
| 5 | Jum, 19 Des | UAT/demo dengan Pak Anas, perbaikan bug, **I** (dokumentasi) |
| 6 | Sab, 20 Des | Finalisasi README, bukti checklist, submit |

---

## A. Kontrak API & Fondasi (P0, Hari 1, ±4 jam)

- [ ] **A1. Sepakati kontrak ai-service dengan Satria (AE) & Farand (DS)** *(P0 — hybrid replenishment & chatbot AE sudah terintegrasi; tersisa URL `ai-service` online & kontrak forecast bulanan P1)*
  - [x] Kontrak & implementasi *hybrid replenishment* tersedia di `ai-service/api.py` & `/api/ai/forecast` (PR #17).
  - [x] **D2 Chatbot AE (`https://beskabean-chatbot.vercel.app/`):** dikonfirmasi isinya sama persis dengan Next.js Gemini + heuristik lokal — sudah digabungkan langsung ke `chatService.ts`, `/api/ai/chat`, dan `ChatView.tsx` tanpa perlu proxy eksternal.
  - [ ] `POST {AI_SERVICE_URL}/predict/sales-monthly` (forecast penjualan bulanan, P1).
  - [ ] Minta URL `ai-service` FastAPI yang sudah di-deploy online (Render/HF Spaces) + sinkronisasi header `X-API-Key`.
  - [ ] Tulis hasil kesepakatan kontrak final lintas-tim di `docs/api-contract.md`.
- [x] **A2. Format respons & error seragam** *(P0, selesai)*
  - [x] Buat `src/lib/api/response.ts` dengan helper `ok(data, status)` dan `fail(code, message, status, details?)`.
  - [x] Buat `src/lib/api/errors.ts` dengan kelas `AppError` + kode `VALIDATION_ERROR`, `INSUFFICIENT_STOCK`, `NOT_FOUND`, `CONFLICT`, `FORBIDDEN`, `AI_SERVICE_UNAVAILABLE`, `RATE_LIMITED`, `INTERNAL_ERROR`.
  - [x] Buat wrapper `withErrorHandler(handler)` yang memetakan error Prisma `P2025` → 404, `P2002` → 409, `P2003` → 409, `P2000` → 400, dan error lain → 500 tanpa membocorkan detail.
  - [x] Ganti pola `throw new Error("INSUFFICIENT_STOCK:...")` + `startsWith` di `orders/route.ts` dengan `AppError` & `orderService.ts`.
- [x] **A3. Konvensi URL `/api/v1`** *(P1, selesai)*
  - [x] Tambahkan `rewrites()` di `next.config.ts` (`/api/v1/:path*` → `/api/:path*`) dan normalisasi `/api/v1` di `src/proxy.ts` sehingga baik `/api/v1/*` maupun `/api/*` bekerja seragam tanpa merusak FE existing.
  - [x] Tidak ada rute ganda yang bentrok.
- [x] **A4. Lengkapi `.env.example`** *(P0, selesai)*: `GEMINI_API_KEY`, `GEMINI_MODEL`, `CHATBOT_SERVICE_URL`, `CHATBOT_SERVICE_API_KEY`, `AI_SERVICE_URL`, `AI_SERVICE_API_KEY`, `AI_SERVICE_TIMEOUT_MS`, `ADMIN_RESET_TOKEN`, `ENABLE_DEMO_RESET`, `PRISMA_POOL_MAX`, `AUTH_SESSION_SECRET`, `SEED_*_PASSWORD`.
- [x] **A5. Bersih-bersih repo** *(P2, selesai)*: `src/app/test-supabase/`, `docker-compose.yml` kosong, dan migrasi Supabase kosong `supabase/migrations/20261202061222_new-migration.sql` sudah dihapus.

---

## B. Validasi Input dengan Zod (P0, Hari 1, ±4 jam)

> Rencana Pengujian T1–T3 menuntut data kosong, minus, dan huruf **ditolak dengan pesan jelas**. Saat ini kode memakai `Math.max(0, Number(x) || 0)`, sehingga input salah diam-diam menjadi 0. Zod adalah alternatif Joi yang tercantum di Project Plan dan memenuhi Side Quest "schema validation".

- [x] **B1.** `npm install zod`. Buat `src/lib/validation/` berisi skema per domain dan helper `parseBody(schema, req)` / `parseQuery(schema, searchParams)` yang mengembalikan `VALIDATION_ERROR` + daftar `details[{field, message}]` berbahasa Indonesia.
- [x] **B2. Skema bahan baku**
  - [x] `createIngredientSchema`: `name` (trim, 1–100 karakter, wajib); `category` (enum); `unit` (`gram|ml|pcs`, terima alias `gr`); `stock` ≥ 0; `minStock` ≥ 0; `costPerUnit` ≥ 0; `lastRestockDate` (format `YYYY-MM-DD`, opsional).
  - [x] `updateIngredientSchema`: semua opsional, **menolak** field `stock`/`physicalStock` (C2).
  - [x] `restockSchema`: `amount` > 0; `unitCost` ≥ 0 opsional; `performedBy`; `notes` ≤ 500 karakter.
  - [x] `opnameSchema`: `physicalStock` ≥ 0 wajib; `notes`; `performedBy`.
  - [x] `wasteSchema`: `amount` > 0; `reason` wajib *(P1, selesai)*.
- [x] **B3. Skema menu & resep**
  - [x] `name` wajib; `price` ≥ 0; `category` enum (`Signature Coffee|Classic Coffee|Non-Coffee|Snack`).
  - [x] `recipe[]`: `ingredientId` wajib, `amount` > 0, **tolak bahan duplikat**.
  - [x] Di route, **tolak (400)** `ingredientId` yang tidak ada di DB.
- [x] **B4. Skema order**: `items` min 1, `menuItemId` wajib, `quantity` integer 1–999; `paymentMethod` enum; `orderType`/`orderChannel` mendukung `Dine-in | Takeaway | Online Delivery`; `discountAmount` ≥ 0 dan ≤ subtotal; `notes` ≤ 500 karakter.
- [x] **B5. Skema chat**: `message` trim 1–1000 karakter (pesan kosong ditolak); `sessionId` opsional (UUID).
- [x] **B6. Skema query**: `period`, `status`, `category`, `refresh`, `limit` (`chatHistoryQuerySchema`).
- [x] **B7.** Terapkan ke **semua** route yang menerima input. Body JSON yang rusak (gagal `req.json()`) dikembalikan sebagai 400, bukan 500.

---

## C. Endpoint Pelengkap Stok, Menu & Order (P0/P1, Hari 2, ±7 jam)

- [x] **C1. `GET /api/ingredients`** *(P0, selesai)*: daftar bahan + `availableStock = physical − reserved` + `status` (`AMAN | MENIPIS | HABIS`), dengan filter `?status=` dan `?category=`.
- [x] **C2. Perbaiki konsistensi stok di `PATCH /ingredients/:id`** *(P0, selesai)*: tolak ubah `stock`/`physicalStock` langsung dengan 400. Perubahan stok **wajib** lewat restock/opname agar selalu tercatat di `inventory_logs`.
- [x] **C3. `GET` & `DELETE /api/ingredients/:id`** *(P1, selesai)*
  - [x] GET mengembalikan detail bahan + daftar menu yang memakainya.
  - [x] DELETE ditolak dengan 409 dan pesan *"Bahan masih dipakai di resep: Kopi Susu, ..."* bila masih direferensikan resep/log.
- [x] **C4. `POST /api/ingredients/:id/restock`** *(P0, selesai)*: terima `performedBy` dan `unitCost` baru opsional (memperbarui `ingredients.unit_cost` dan mencatatnya di log).
- [x] **C5. `POST /api/ingredients/:id/waste`** *(P1, selesai)*: kurangi stok + log `WASTE` dalam transaksi `FOR UPDATE`; tolak jika `amount > availableStock`.
- [x] **C6. `GET /api/ingredients/:id/logs`** *(P1, selesai)*: riwayat mutasi per bahan, filter `type`, `from`, `to`, paginasi (`page`, `limit`, `total`, `totalPages`).
- [x] **C7. `GET /api/menus` & `GET /api/menus/:id`** *(P0, selesai)*: menu + resep + **`hppPerUnit`, `grossMargin`, dan `marginPct`** menggunakan `src/lib/services/hppService.ts`.
- [x] **C8. `GET /api/menus/:id/hpp`** *(P1, selesai)*: endpoint khusus rincian HPP & margin per menu.
- [x] **C9. `DELETE /api/menus/:id`** *(P1, selesai)*: jika menu punya riwayat order, kembalikan `409 CONFLICT` dengan saran menonaktifkan menu.
- [x] **C10. Order** *(P0, selesai)*
  - [x] Dukung `orderChannel` `Online Delivery` dan `discountAmount`.
  - [x] Respons checkout menyertakan **`lowStockAlerts[]`**.
  - [x] Ganti `create` log per bahan di dalam loop dengan `createMany`.
  - [x] Cek stok terhadap `availableStock = physical − reserved` (konsisten dengan SOP di `data/RAG.md`).
- [x] **C11. `GET /api/orders`** *(P1, selesai)*: riwayat transaksi dengan paginasi + filter `from`/`to`/`channel`/`paymentMethod` (HPP disensor untuk `kasir`).
- [x] **C12. `GET /api/alerts`** *(P0, selesai)*: gabungan bahan `MENIPIS/HABIS`/darurat (≤65% ROP) + prediksi kritis `days_until_depleted ≤ supplier_lead_time_days`.
- [x] **C13. Analitik tambahan** *(P1, selesai)*
  - [x] `GET /api/v1/analytics/ingredient-usage?ingredientId=&from=&to=`: pemakaian harian per bahan (`DEDUCT`, `WASTE`, `OPNAME_DIFF` defisit/surplus dipisah).
  - [x] `GET /api/v1/analytics/menu-profitability`: dari view `v_menu_profitability` (dengan fallback query otomatis) + filter `year` & `semester`.
  - [x] Dukungan `from`/`to` kustom di `/analytics/dashboard` selain preset `period`.
- [x] **C14. `GET /api/v1/health`** *(P1, selesai)*: status API publik, `SELECT 1` ke DB, dan ping `AI_SERVICE_URL/health`.
- [x] **C15. Impor CSV penjualan** *(P2, selesai)*: `POST /api/v1/orders/import` (multipart/CSV/JSON `date,menu_id,qty,channel,payment_method`) melalui service checkout atomik + template CSV di `public/templates/orders-import-template.csv`.

> **Refactor yang disarankan saat mengerjakan C:** pindahkan logika bisnis dari route ke `src/lib/services/` (`orderService.ts`, `stockService.ts`, `hppService.ts`, `forecastService.ts`, `chatService.ts`). Route cukup berisi parse → panggil service → `ok()`. Dengan begitu, tes di bagian G cukup memanggil service secara langsung.

---

## D. Integrasi Forecast ML + Cache + Fallback (P0, Hari 2–3, ±6 jam)

- [x] **D1. Migrasi Prisma tabel `forecast_results`** *(P0, skema + migrasi SQL + RLS + `prisma generate` selesai; jalankan `prisma migrate deploy` setelah `.env.local` terisi)*.
- [x] **D2. Perbaiki perhitungan pemakaian harian** *(P0, selesai)*: `src/lib/services/usageService.ts` memakai `DEDUCT` + `WASTE` saja pada jendela 28 hari kalender terakhir (terjangkar pada tanggal log terakhir).
- [x] **D3. Client ai-service** `src/lib/ai/aiServiceClient.ts` *(P0, adapter + timeout + retry + validasi Zod selesai; **menunggu kontrak & URL resmi FastAPI dari AE** untuk sinkronisasi final)*.
- [x] **D4. Fallback rumus safety stock** `src/lib/services/forecastFallback.ts` *(P0, selesai)*: `safetyStock = 1.65 × σ × √leadTime`, pembulatan MOQ sesuai `data/RAG.md`, aman dari pembagian 0 (`daysUntilDepleted: null`), `confidenceScore: null`.
- [x] **D5. `GET /api/forecast/stock`** *(P0, selesai)*: cache 6 jam, `?refresh=true`, *fallback* otomatis dengan `meta.aiServiceAvailable = false` dan pesan gangguan jelas (uji T5).
- [ ] **D6. `GET /api/forecast/sales`** *(P1 — **menunggu kontrak forecast penjualan bulanan dari AE/DS**)*.
- [x] **D7. Serah terima ke FE** *(P0, selesai)*: `AppContext.tsx` & `ForecastView.tsx` sudah memanggil `/api/forecast/stock`, menampilkan badge sumber (ML/Fallback), banner gangguan, dan tombol *refresh*.
- [x] **D8. Mock ai-service lokal** *(P1, selesai)*: `AI_SERVICE_URL` kosong otomatis menjalankan *fallback*.

---

## E. Chatbot Gen AI via Backend + Riwayat (P0/P1, Hari 3, ±5 jam)

- [x] **E1. Migrasi tabel `chat_sessions` & `chat_messages`** *(P0, skema + migrasi SQL + RLS selesai; jalankan `prisma migrate deploy` setelah `.env.local` terisi)*.
- [x] **E2. Konteks dibangun di server** *(P0, selesai)*: `POST /api/ai/chat` hanya menerima `{ message, sessionId? }` dan membangun konteks stok, HPP, forecast, & alert langsung dari PostgreSQL.
- [x] **E3. Pemanggilan Gemini yang aman** *(P0, selesai)*: header `x-goog-api-key`, `GEMINI_MODEL`, `systemInstruction`, 10 riwayat pesan terakhir, timeout 15 detik.
- [x] **E4. Penanganan error Gemini** *(P0, selesai)*: penanganan khusus `429` kuota habis + fallback deterministik + tersimpan di DB.
- [x] **E5. Guardrail di luar konteks** *(P1, selesai)*: regex batas kata `\b` bebas *false positive* (`murah`, `Sirup Bolu Kojo`) + lulus uji 10 pertanyaan di luar konteks.
- [x] **E6. `GET /api/ai/chat/history?sessionId=`** *(P1, selesai)*.
- [x] **E7. Integrasi Chatbot AE (`D2`)** *(selesai — versi Vercel AE dikonfirmasi sama persis dengan route lokal Next.js; aturan prompt read-only & sanitasi markdown stars AE sudah digabung ke `chatService.ts`, `/api/ai/chat`, dan `ChatView.tsx` lengkap dengan RBAC, live DB context, dan persistensi)*.

---

## F. Keamanan & Keandalan (P1, Hari 4, ±2 jam)

- [x] **F1.** Lindungi `POST /api/pos/reset` *(Keputusan D3, selesai)*: hanya aktif untuk sesi peran `developer` atau header `x-admin-token === ADMIN_RESET_TOKEN` (`timingSafeEqual`) saat `ENABLE_DEMO_RESET=true`; selain itu kembalikan `403 FORBIDDEN`.
- [x] **F2.** Cek RLS Supabase: seluruh tabel baru (`forecast_results`, `chat_sessions`, `chat_messages`, `users`) sudah menyertakan `ENABLE ROW LEVEL SECURITY`.
- [x] **F3.** Audit secret di riwayat Git & `.gitignore` *(selesai — 0 kebocoran `AIza`/kredensial PostgreSQL, hanya `.env.example` yang di-track Git)*.
- [x] **F4.** Rate limit in-memory *sliding-window* untuk `/api/ai/chat` *(selesai — `src/lib/api/rateLimit.ts`, 10 req/menit per akun & IP → `429 RATE_LIMITED`)*.
- [x] **F5.** Logging terstruktur `console.error({ route, code, status, message })` tanpa data sensitif; tidak mengirim stack trace ke klien (`src/lib/api/response.ts`).
- [x] **F6.** *(P2, selesai)* Idempotency untuk checkout: header `Idempotency-Key` disimpan sebagai penanda `[idem:<key>]` di `orders.notes` untuk mencegah order ganda akibat *double-click*/*retry*.
- [x] **F7.** **Autentikasi & RBAC 3 Peran (`owner`, `kasir`, `developer`)** *(selesai)*: tabel `users` (Prisma + RLS), `scrypt` hashing, cookie `HttpOnly` bertanda tangan HMAC-SHA256, `src/proxy.ts`, `/login`, `/api/auth/login|logout|me`, dan `requireRole()` di seluruh Route Handler API.

---

## G. Pengujian Backend (P0, Hari 4, ±5 jam)

- [x] **G1. Setup** Vitest (`vitest@^3.2.4`, `vitest.config.ts`, script `"test": "vitest run"`).
- [x] **G2. Unit test** *(P0, selesai — 35/35 test lulus)*
  - [x] `calculateMenuHpp()` & `calculateMenuHppWithMargin()`.
  - [x] `forecastFallback` untuk stok 0, pemakaian 0 (`daysUntilDepleted: null`), pembulatan MOQ, `confidenceScore: null`.
  - [x] Skema Zod menolak kosong, minus, huruf, duplikat bahan, JSON rusak, dan mutasi stok via PATCH.
  - [x] `auth-rbac.test.ts`: `scrypt` hashing, tanda tangan/verifikasi/tampering/expired session token, dan matriks akses 3 peran (`owner`, `kasir`, `developer`).
- [x] **G3. Service/Integration test sesuai Rencana Pengujian Project Plan** *(P0, selesai pada mocked Prisma; uji ulang live DB setelah `migrate deploy`)*
  - [x] T1 (validasi bahan & resep), T2 (10 Kopi Susu + `lowStockAlerts` + rollback stok kurang), T3 (opname/restock validation), T5 (fallback rumus safety stock), T6 (10+ pertanyaan luar konteks + persistensi chat), D3/F1 (proteksi token `/pos/reset`), F7 (RBAC 3 peran).

  | Kasus | Ekspektasi |
  | :--- | :--- |
  | T1: buat bahan valid / nama kosong / stok `-5` / stok `"abc"` | 201 / 400 / 400 / 400 dengan pesan field |
  | T1: buat menu dengan resep bahan tak dikenal | 400 |
  | T2: jual **10 Kopi Susu** | Setiap bahan resep berkurang tepat `10 × qty_required`; log `DEDUCT` = jumlah bahan; `total_hpp` benar |
  | T2: qty `0` / qty melebihi stok | 400; stok **tidak berubah** (rollback) |
  | T2: 2 checkout bersamaan menghabiskan stok terakhir | Hanya 1 sukses, tidak ada stok negatif |
  | T3: restock +X, opname di bawah ROP | Stok terbarui, log tercatat, status `MENIPIS`, muncul di `/alerts` |
  | T5: `AI_SERVICE_URL` mati | `/forecast/stock` tetap 200 dengan `source=fallback` + pesan |
  | T6: chat kosong / 10 pertanyaan di luar topik | 400 / ditolak sopan; tersimpan di `chat_messages` |
- [x] **G4.** Koleksi **Postman/Thunder Client** (`docs/postman/BESKABEAN-POS.postman_collection.json` + environment `local` & `production`) selesai dibuat.
- [ ] **G5.** Catat hasil uji + screenshot di **Google Sheets Pengujian Tim A26-CS229**, dan bug di **GitHub Issues** (label `backend`, `bug`).
- [x] **G6.** Jalankan `eslint`, `tsc --noEmit`, dan `next build` tanpa error *(selesai — error ESLint pra-eksis di `DashboardView.tsx` sudah diperbaiki; seluruh proyek 0 error)*.

---

## H. Deployment (P0, Hari 4, ±3 jam)

- [ ] **H1.** Pilih hosting web Next.js: **Vercel** (direkomendasikan untuk Next.js) atau Netlify. Hubungkan repo GitHub `A26-CS229/BESKABEAN-POS` branch `main`.
- [ ] **H2.** Set env production: `DATABASE_URL` (Supabase **transaction pooler** port 6543 `?pgbouncer=true`), `DIRECT_URL` (session pooler 5432, untuk migrasi), `PRISMA_POOL_MAX=1`, `GEMINI_API_KEY`, `GEMINI_MODEL`, `AI_SERVICE_URL`, `AI_SERVICE_API_KEY`, `ADMIN_RESET_TOKEN`, `ENABLE_DEMO_RESET`.
- [ ] **H3.** Jalankan `npx prisma migrate deploy` ke DB production (pakai `DIRECT_URL`), lalu seed jika DB kosong (`npm run db:seed`). Pastikan SQL view & constraint (`prisma/sql/constraints_and_views.sql`) sudah ter-*apply*.
- [ ] **H4.** Pastikan `build` script (`prisma generate && next build`) sukses di platform.
- [ ] **H5.** Bantu Satria memastikan ai-service FastAPI online (Render/HF Spaces) dan dapat diakses backend production; uji `GET /api/v1/health`.
- [ ] **H6.** *Smoke test* production di **laptop & HP**: alur utama end-to-end (PRD §5).
- [ ] **H7.** Simpan URL production di README & deskripsi repo GitHub.

---

## I. Dokumentasi (P0, Hari 5–6, ±4 jam)

- [x] **I1. Tulis ulang `README.md`** *(P0, selesai — sisa pengisian metrik model ML dari AE/DS & URL deploy final)*.
- [x] **I2. Dokumentasi API**: `docs/api.md` selesai diperbarui (termasuk Auth/RBAC, `/api/v1`, Health, Waste, Logs, HPP, Orders/Import, & Analitik tambahan).
- [x] **I3.** Update `docs/database_erd_schema.md` dengan seluruh tabel baru (`forecast_results`, `chat_sessions`, `chat_messages`, dan `users`).
- [x] **I4.** Susun **panduan penggunaan** singkat untuk staf/PIC (`docs/USER_GUIDE.md`: login/peran, POS, opname, restock, waste, prediksi AI, chatbot, impor CSV).
- [ ] **I5.** Kumpulkan **bukti checklist Main Quest** (screenshot/tautan) untuk bagian Full-Stack pasca-deploy.

---

## J. Koordinasi Tim (berkelanjutan)

| Dengan | Topik | Kapan |
| :--- | :--- | :--- |
| **Ghalib (FE)** | Migrasi URL `/api/v1`, format error baru, penghapusan `stock` dari PATCH, `lowStockAlerts`, endpoint forecast & chat baru, tampilan pesan fallback | 15 Des (kick-off) & setiap merge |
| **Satria (AE)** | Kontrak `/predict/stock`, `/predict/sales-monthly`, `/chat`; URL online; guardrail chatbot | 15 Des, follow-up 16 Des |
| **Farand (DS)** | Definisi fitur pemakaian harian (agar fallback BE konsisten dengan fitur model), validasi angka forecast | 16 Des |
| **Miftah (DS)** | Kesesuaian angka HPP/shrinkage API vs dashboard Streamlit; akses read-only DB/view untuk dashboard | 17 Des |
| **Pak Anas (PIC)** | Jadwal UAT/demo & feedback | Konfirmasi 16 Des, demo 19 Des |

---

## Definition of Done (Backend)

- [ ] Semua item **P0** selesai dan ter-*merge* ke `main` *(seluruh kode lokal selesai; tersisa URL online `ai-service` di A1, pencatatan Sheets G5, deploy H1–H7, dan bukti I5)*.
- [ ] Skenario demo end-to-end (PRD §5) berjalan di **production** di laptop & HP.
- [ ] Uji T1, T2, T3, T5, T6 lulus dan terdokumentasi (Sheets + README) *(35/35 automated test lulus; pencatatan Sheets + uji live DB menyusul)*.
- [x] Tidak ada input invalid yang menghasilkan 500 atau tersimpan diam-diam.
- [x] Forecast & chat tetap memberi respons yang jelas saat ai-service/Gemini mati.
- [x] `npm run build` & `npm run lint` bersih; tidak ada secret di repo *(0 error ESLint/TS/Build, audit Git bersih)*.
- [x] README, dokumentasi API, `.env.example`, ERD, koleksi Postman, dan panduan pengguna sudah diperbarui.

---

## Ringkasan Estimasi

| Bagian | Prioritas dominan | Estimasi |
| :--- | :-- | :-- |
| A. Kontrak & fondasi | P0 | 4 jam |
| B. Validasi Zod | P0 | 4 jam |
| C. Endpoint pelengkap | P0/P1 | 7 jam |
| D. Forecast + cache + fallback | P0 | 6 jam |
| E. Chat + riwayat | P0/P1 | 5 jam |
| F. Keamanan | P1 | 2 jam |
| G. Pengujian | P0 | 5 jam |
| H. Deploy | P0 | 3 jam |
| I. Dokumentasi | P0 | 4 jam |
| **Total** | | **±40 jam (≈ 6–7 jam/hari selama 6 hari)** |

> [!TIP]
> Jika waktu mepet, kerjakan urutan ini dulu: **A1, A2, B, C1, C2, C7, C10, C12, D1–D5, E2–E4, F1, G3, H, I1**. Item lainnya bisa ditunda tanpa menggagalkan Main Quest.
