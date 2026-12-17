# Product Requirements Document (PRD) — BESKABEAN-POS

> **Sistem Stock Opname User-Friendly dan Terintegrasi antara Produk Terjual dengan Pemakaian Bahan Baku Disertai Prediksi Cerdas untuk Optimalisasi HPP UMKM di Outlet Beskabean UPN Veteran Jakarta**

| Atribut | Keterangan |
| :--- | :--- |
| ID Tim | A26-CS229 (Asah 2026 led by Dicoding supported by GoTo) |
| UMKM | BESKABEAN COFFEE ROASTERY, Cabang UPN Veteran Jakarta (Food & Beverage, Coffee Shop) |
| PIC UMKM | Bapak Anas Gilang Pratama, PIC Cabang UPNVJ |
| Versi dokumen | v1.0, 15 Desember 2026 |
| Status proyek | **Minggu 4 (14–20 Des): Pengujian, Perbaikan, Demonstrasi & Dokumentasi.** Alur inti sudah berjalan sebagian, lihat §8 (status implementasi) |
| Sumber acuan | Dokumen Project Plan, Panduan Wawancara UMKM (21/10/2026), Template Use Case UMKM, Worksheet Checklist Capstone, audit kode repository `BESKABEAN-POS` (branch `main`, commit `d2ceaae`) |

---

## Daftar Isi
1. [Latar Belakang & Problem Statement](#1-latar-belakang--problem-statement)
2. [Tujuan, Non-Goals & Metrik Keberhasilan](#2-tujuan-non-goals--metrik-keberhasilan)
3. [Pengguna & Persona](#3-pengguna--persona)
4. [Ruang Lingkup MVP](#4-ruang-lingkup-mvp)
5. [Alur Pengguna Utama](#5-alur-pengguna-utama)
6. [Kebutuhan Fungsional](#6-kebutuhan-fungsional)
7. [Kebutuhan Non-Fungsional](#7-kebutuhan-non-fungsional)
8. [Status Implementasi Saat Ini](#8-status-implementasi-saat-ini-hasil-audit-repository)
9. [Arsitektur Sistem](#9-arsitektur-sistem)
10. [Model Data](#10-model-data)
11. [Spesifikasi API](#11-spesifikasi-api)
12. [Kebutuhan AI/ML & Data Science](#12-kebutuhan-aiml--data-science)
13. [Tim, Peran & Tanggung Jawab](#13-tim-peran--tanggung-jawab)
14. [Timeline & Milestone](#14-timeline--milestone)
15. [Kriteria Penerimaan & Rencana Pengujian](#15-kriteria-penerimaan--rencana-pengujian)
16. [Pemetaan Checklist Capstone](#16-pemetaan-checklist-capstone-main-quest--side-quest)
17. [Risiko & Mitigasi](#17-risiko--mitigasi)
18. [Asumsi, Batasan & Keputusan Terbuka](#18-asumsi-batasan--keputusan-terbuka)

---

## 1. Latar Belakang & Problem Statement

### 1.1 Konteks Bisnis
Beskabean Coffee Roastery berawal dari rumah sangrai (*roastery*) di Palembang sejak 2015 dan masuk ke Jakarta pada Februari 2024 dengan tiga cabang (UPN Veteran Jakarta, Menara Oil Center, Menara Bidakara 2). Produk utamanya adalah *roasted bean*, minuman *signature* (Kopi Susu, Kopi Beska Creamy, Kopi Beska Aren), dan makanan pendamping. Bahan baku utama dikirim dari pusat Palembang ke satu titik *drop* (UPN) setiap minggu, lalu dibagikan ke cabang lain.

### 1.2 Masalah (hasil wawancara, sudah dikonfirmasi PIC)
| # | Masalah | Dampak |
| :-- | :--- | :--- |
| P1 | Aplikasi POS vendor hanya mencatat **produk jadi** yang terjual. Stok **bahan baku** tidak otomatis berkurang sesuai resep (sistemnya *semi online*). | Stok bahan dicatat **manual/tertulis**, pengecekan stok lama, dan data pemakaian *real-time* tidak jelas. |
| P2 | Fitur *stock opname* di POS **tidak user-friendly** karena banyak formula yang harus dipelajari. | Staf bingung dan enggan memakai fitur tersebut. |
| P3 | Belum ada **forecasting** untuk tahu kapan stok habis dan berapa yang perlu dipesan. | Pesanan ke pusat memakai taksiran kasar ("main aman", dilebihkan **20–50%** atau 2×). Risiko *overstock*. |
| P4 | Tidak ada keterkaitan rinci antara penjualan dan biaya bahan. | **HPP sulit dievaluasi**, sehingga tidak diketahui apakah HPP sudah ideal. |

### 1.3 Problem Statement
> PIC Cabang dan Staf Kafe Beskabean UPNVJ kesulitan memantau pemakaian bahan baku secara akurat dan *real-time* karena penjualan menu belum terhubung dengan pemotongan stok bahan baku sesuai resep. Akibatnya, pengecekan stok masih manual, pemesanan ulang hanya mengandalkan taksiran (margin 20–50%), dan HPP sulit dievaluasi.

### 1.4 Solusi yang Diusulkan
Aplikasi web yang **user-friendly** dan responsif (desktop & ponsel) dengan fitur:
1. Master data bahan baku dan **resep (BOM) per menu** tanpa rumus rumit.
2. **Pencatatan penjualan (POS simulasi)** dengan **pemotongan stok bahan otomatis** sesuai resep, plus **peringatan stok menipis**.
3. **Stock opname sederhana** (stok masuk/restock, penyesuaian stok fisik, *waste*).
4. **Dashboard** pemantauan stok, penjualan, dan **analisis HPP**.
5. **Model ML buatan tim** untuk memprediksi **kapan stok habis** dan **jumlah restock**, serta *forecast* penjualan bulanan (perubahan dari use case awal).
6. **Chatbot Gen AI (Gemini)** untuk tanya jawab seputar stok, HPP, dan rekomendasi restock (fitur tambahan).

---

## 2. Tujuan, Non-Goals & Metrik Keberhasilan

### 2.1 Tujuan Produk
| ID | Tujuan |
| :-- | :--- |
| G1 | Setiap penjualan menu langsung memotong seluruh komponen bahan baku secara instan dan akurat sesuai resep. |
| G2 | PIC dan staf bisa melihat sisa stok, riwayat pemakaian, dan status "Stok Menipis" kapan saja tanpa menghitung manual. |
| G3 | PIC mendapat estimasi **hari stok habis** dan **saran jumlah restock** berbasis data, bukan taksiran. |
| G4 | PIC dapat mengevaluasi **HPP per menu** dan HPP periode (teoritis vs aktual, termasuk *waste* dan selisih opname). |
| G5 | Antarmuka sederhana sehingga staf non-teknis dapat memakainya tanpa pelatihan panjang. |

### 2.2 Non-Goals (Di Luar Scope)
- Pemantauan dan **transfer stok antarcabang** secara *real-time*.
- **Pengajuan restock otomatis** ke pusat Palembang beserta penyesuaian margin risiko.
- **Integrasi langsung** ke POS vendor (sistem tertutup/proprietary).
- Penggunaan **komposisi resep asli** (rahasia), sehingga seluruh data memakai **data dummy/simulasi**.
- Laporan *net income* dan pengajuan restock per cabang.
- Pembayaran sungguhan (*payment gateway*).

### 2.3 Metrik Keberhasilan
**Indikator validasi selama capstone (wajib dibuktikan):**
| Metrik | Target |
| :--- | :--- |
| Ketepatan pemotongan stok | 100% kasus uji: stok berkurang tepat `qty × takaran resep` (mis. 10 cup Kopi Susu) |
| Validasi input | 100% input kosong, negatif, huruf, atau melebihi stok **ditolak** dengan pesan jelas |
| Forecast tampil konsisten | Estimasi hari habis dan saran restock tampil untuk 100% bahan, dengan *fallback* saat server AI mati |
| Chatbot di luar konteks | ≥ 10/10 pertanyaan di luar topik ditolak dengan sopan; pesan kosong ditolak |
| Kepuasan UMKM | PIC memberi penilaian tinggi (mis. ≥ 4/5) untuk kemudahan, visual, dan *user journey* saat demo/UAT |
| Ketersediaan | Aplikasi bisa diakses publik via browser laptop & HP |

**Potensi indikator bisnis (tidak boleh diklaim tercapai karena masih prototipe):** durasi stock opname turun signifikan, *overstock* 20–50% berkurang, dan laporan HPP mingguan lebih rinci.

---

## 3. Pengguna & Persona

| Persona | Peran | Kebutuhan Utama | Pain Point |
| :--- | :--- | :--- | :--- |
| **Pak Anas (PIC Cabang / Manajer)** | Pengguna utama; mengelola stok, resep, dan pemesanan ke pusat | Ringkasan stok, peringatan menipis, prediksi restock, analisis HPP | Rekap manual, pesan berdasarkan taksiran, HPP tidak transparan |
| **Staf Kafe (Kasir/Barista)** | Menginput penjualan dan melakukan opname/restock harian | Input cepat, sederhana, tanpa rumus | Fitur opname POS vendor membingungkan |
| **Manajemen Beskabean** | Penerima manfaat | Data terpercaya untuk evaluasi produk & HPP | Tidak ada data detail pemakaian bahan |

---

## 4. Ruang Lingkup MVP

| Modul | Cakupan MVP | Prioritas |
| :--- | :--- | :--- |
| M1. Master Bahan Baku | CRUD bahan (nama, kategori, satuan gram/ml/pcs, harga per satuan, stok, batas minimum/ROP, lead time) | Wajib |
| M2. Menu & Resep (BOM) | CRUD menu + komposisi resep per menu; HPP per menu dihitung otomatis | Wajib |
| M3. POS / Pencatatan Penjualan | Keranjang, checkout, metode bayar, kanal; pemotongan stok otomatis dalam satu transaksi DB; penolakan saat stok kurang | Wajib |
| M4. Stock Opname & Mutasi Stok | Restock (stok masuk), opname (stok fisik vs sistem), *waste*, riwayat mutasi | Wajib |
| M5. Peringatan Stok Menipis | Label/notifikasi saat `stok ≤ batas minimum` dan saat prediksi hari habis kritis | Wajib |
| M6. Dashboard Stok & HPP | KPI penjualan, HPP teoritis vs aktual, *shrinkage*, menu terlaris, filter periode/bahan | Wajib (DS) |
| M7. Prediksi AI (ML) | Estimasi hari stok habis, saran jumlah restock, forecast penjualan bulanan, via REST API FastAPI | Wajib (AE/DS) |
| M8. Chatbot Gen AI | Tanya jawab stok/HPP/restock berbasis data terbaru; menolak topik di luar usaha; riwayat tersimpan | Tambahan (Wajib di checklist Gen AI) |
| M9. Impor CSV Penjualan | Template CSV rekap penjualan harian sebagai cadangan integrasi POS | Tambahan (rencana cadangan risiko #2) |

---

## 5. Alur Pengguna Utama

```mermaid
flowchart LR
    A["PIC/Staf input bahan baku dan resep per menu"] --> B["Input stok awal / restock (Opname)"]
    B --> C["Staf mencatat penjualan menu di POS"]
    C --> D["Sistem memotong stok bahan sesuai resep + hitung HPP"]
    D --> E{"Stok di bawah batas minimum?"}
    E -- Ya --> F["Peringatan 'Stok Menipis'"]
    E -- Tidak --> G["Dashboard stok & HPP"]
    F --> G
    G --> H["Model ML memprediksi hari stok habis & saran restock"]
    H --> I["Alert ke PIC + Chatbot menjawab pertanyaan stok"]
```

**Skenario demo end-to-end (wajib berjalan):** input bahan & resep → input stok awal → catat penjualan 10 cup Kopi Susu → stok kopi, susu, dan krimer berkurang tepat 10× takaran → bahan menyentuh batas minimum lalu muncul label "Stok Menipis" → buka halaman prediksi (estimasi hari habis + saran restock) → tanya chatbot "bahan apa yang hampir habis?" → lihat dashboard HPP.

---

## 6. Kebutuhan Fungsional

Legenda status: ✅ Selesai · 🟡 Sebagian · ❌ Belum. Owner: **BE** = Backend (Nadia), **FE** = Frontend (Ghalib), **DS** = Data Science (Farand, Miftah), **AE** = AI Engineer (Satria).

### M1. Master Bahan Baku
| ID | Kebutuhan | Owner | Status |
| :-- | :--- | :-- | :-- |
| FR-1.1 | Pengguna dapat menambah bahan baku (nama unik, kategori, satuan, harga/satuan, stok awal, batas minimum) | BE/FE | ✅ |
| FR-1.2 | Pengguna dapat mengubah data bahan baku | BE/FE | 🟡 (perubahan stok via PATCH **tidak tercatat** di log mutasi) |
| FR-1.3 | Pengguna dapat menghapus/menonaktifkan bahan (ditolak jika masih dipakai resep, dengan pesan jelas) | BE/FE | ❌ |
| FR-1.4 | Input kosong, negatif, atau non-angka **ditolak** dengan pesan validasi (bukan diubah diam-diam menjadi 0) | BE | ❌ (saat ini di-*clamp* ke 0) |
| FR-1.5 | Daftar bahan dengan status stok (Aman/Menipis/Habis) dan `available_stock` | BE | 🟡 (via bootstrap) |

### M2. Menu & Resep (BOM)
| ID | Kebutuhan | Owner | Status |
| :-- | :--- | :-- | :-- |
| FR-2.1 | CRUD menu (nama unik, kategori, harga, status aktif) | BE/FE | ✅ |
| FR-2.2 | Atur komposisi resep (bahan + takaran > 0) per menu | BE/FE | ✅ |
| FR-2.3 | Resep dengan bahan tidak dikenal, takaran ≤ 0, atau bahan duplikat **ditolak** (bukan dibuang diam-diam) | BE | ❌ (saat ini di-*filter* diam-diam) |
| FR-2.4 | HPP per menu = Σ(takaran × harga/satuan) dan margin ditampilkan | BE/FE | 🟡 (dihitung di FE/chat; belum ada endpoint) |
| FR-2.5 | Menu yang sudah punya riwayat transaksi tidak bisa dihapus permanen; tawarkan nonaktifkan | BE | 🟡 (error 400 generik) |

### M3. POS / Pencatatan Penjualan
| ID | Kebutuhan | Owner | Status |
| :-- | :--- | :-- | :-- |
| FR-3.1 | Checkout pesanan multi-item dengan metode bayar (cash/QRIS/transfer) | BE/FE | ✅ |
| FR-3.2 | Pemotongan stok otomatis sesuai resep dalam **satu transaksi atomik** dengan *row locking* | BE | ✅ |
| FR-3.3 | Pesanan qty 0, negatif, atau melebihi sisa stok **ditolak** dengan pesan bahan mana yang kurang | BE | ✅ |
| FR-3.4 | HPP per item & total HPP pesanan tersimpan (snapshot harga saat transaksi) | BE | ✅ |
| FR-3.5 | Kanal pesanan lengkap (Dine-in, Takeaway, Online Delivery) & diskon | BE | 🟡 (Online Delivery & diskon belum diterima API) |
| FR-3.6 | Respons checkout menyertakan daftar bahan yang **baru menyentuh batas minimum** (untuk alert) | BE | ❌ |
| FR-3.7 | Riwayat transaksi dengan paginasi & filter tanggal | BE | 🟡 (hanya 50 terbaru via bootstrap) |
| FR-3.8 | Pencegahan *double submit* (idempotency key) | BE | ❌ (nilai tambah) |
| FR-3.9 | Impor CSV rekap penjualan harian (rencana cadangan) | BE/FE | ❌ (opsional) |

### M4. Stock Opname & Mutasi Stok
| ID | Kebutuhan | Owner | Status |
| :-- | :--- | :-- | :-- |
| FR-4.1 | Restock/stok masuk dengan jumlah > 0, pencatat, catatan, dan opsi **harga beli baru** (fluktuasi harga memengaruhi HPP) | BE | 🟡 (pencatat di-*hardcode* "Roastery Palembang"; harga baru belum didukung) |
| FR-4.2 | Opname: input stok fisik ≥ 0, sistem hitung selisih & catat `OPNAME_DIFF` | BE | ✅ |
| FR-4.3 | Pencatatan *waste* (bahan rusak/basi/tumpah) sebagai mutasi `WASTE` | BE/FE | ❌ |
| FR-4.4 | Riwayat mutasi per bahan (DEDUCT/RESTOCK/OPNAME_DIFF/WASTE) dengan filter tanggal | BE | ❌ (baru riwayat opname) |
| FR-4.5 | Input huruf di kolom angka ditolak sistem | BE/FE | 🟡 |

### M5. Peringatan Stok Menipis
| ID | Kebutuhan | Owner | Status |
| :-- | :--- | :-- | :-- |
| FR-5.1 | Label "Stok Menipis" saat `physical_stock ≤ reorder_point` | FE/BE | ✅ |
| FR-5.2 | Endpoint daftar alert aktif (menipis + prediksi kritis ≤ lead time) | BE | ❌ |
| FR-5.3 | Notifikasi ke PIC (in-app; opsional Telegram/WhatsApp) | BE/AE | ❌ (opsional) |

### M6. Dashboard Stok & HPP
| ID | Kebutuhan | Owner | Status |
| :-- | :--- | :-- | :-- |
| FR-6.1 | KPI omzet, HPP teoritis, laba kotor/bersih, margin, jumlah pesanan, filter periode | BE/FE/DS | ✅ (`/api/analytics/dashboard`) |
| FR-6.2 | *Shrinkage* (waste + defisit opname) vs toleransi 2,5% / 3,5% | BE/DS | ✅ |
| FR-6.3 | Filter **per bahan** dan rentang tanggal kustom; grafik pemakaian bahan harian | BE/DS | ❌ |
| FR-6.4 | HPP per menu (profitabilitas) | BE/DS | 🟡 (view `v_menu_profitability` ada, belum diekspos API) |
| FR-6.5 | Dasbor Streamlit DS terintegrasi/ditautkan ke aplikasi web | DS/FE | ❌ |

### M7. Prediksi AI (ML)
| ID | Kebutuhan | Owner | Status |
| :-- | :--- | :-- | :-- |
| FR-7.1 | Model ML (min. 2 kandidat dibandingkan) memprediksi pemakaian bahan, hari stok habis, dan saran restock | AE/DS | ❌ (folder `ai-service/` masih kosong) |
| FR-7.2 | Model disajikan via **REST API FastAPI** yang dapat diakses online oleh backend | AE | ❌ |
| FR-7.3 | Backend memanggil FastAPI (timeout, retry), **menyimpan hasil (cache)** di DB, dan menyajikannya ke FE | BE | ❌ (saat ini heuristik di FE, `confidenceScore` *hardcode* 0,92) |
| FR-7.4 | *Fallback* rumus *safety stock* bila server AI mati, dengan pesan "Layanan prediksi sedang tidak tersedia, menampilkan prediksi terakhir/estimasi rumus" | BE | ❌ |
| FR-7.5 | Forecast penjualan bulanan per menu | AE/DS/BE | ❌ |

### M8. Chatbot Gen AI
| ID | Kebutuhan | Owner | Status |
| :-- | :--- | :-- | :-- |
| FR-8.1 | Chat tanya jawab stok/HPP/restock memakai **data terbaru dari database** (bukan data yang dikirim FE) | BE/AE | 🟡 (konteks dikirim dari FE) |
| FR-8.2 | Layanan Gen AI diakses **lewat backend**, API key tidak pernah ke FE | BE | ✅ |
| FR-8.3 | Pesan kosong ditolak; pertanyaan di luar konteks ditolak sopan (min. 10 kasus uji) | AE/BE | 🟡 (keyword list sederhana + system prompt) |
| FR-8.4 | **Riwayat chat tersimpan di database** | BE | ❌ |
| FR-8.5 | Penanganan Gemini lambat/kuota habis (429) dengan pesan jelas + *fallback* jawaban berbasis aturan | BE/AE | 🟡 (fallback ada; pesan kuota belum dibedakan) |
| FR-8.6 | Prompt terstruktur (template + few-shot) dan opsional RAG dari `data/RAG.md` | AE | 🟡 |

---

## 7. Kebutuhan Non-Fungsional

| ID | Kategori | Kebutuhan |
| :-- | :--- | :--- |
| NFR-1 | Usability | Alur utama bisa diselesaikan staf baru tanpa pelatihan teknis; label berbahasa Indonesia; tidak ada rumus yang harus diisi pengguna. |
| NFR-2 | Responsif | Tampilan rapi di desktop dan ponsel (≥ 360 px). |
| NFR-3 | Feedback UI | Setiap aksi menampilkan status **memproses / berhasil / gagal** dengan pesan jelas. |
| NFR-4 | Integritas data | Mutasi stok bersifat atomik (transaksi DB + `SELECT … FOR UPDATE`), stok tidak boleh negatif (CHECK constraint), dan setiap perubahan stok tercatat di `inventory_logs`. |
| NFR-5 | Validasi | Semua *request body*/*query* divalidasi dengan **schema validation (Zod)** di backend; error dikembalikan dalam format seragam. |
| NFR-6 | Keandalan | Kegagalan layanan AI/Gen AI tidak merusak alur POS; timeout ≤ 10 detik, lalu *fallback*. |
| NFR-7 | Performa | Endpoint CRUD/POS p95 < 1 detik; dashboard < 3 detik pada data dummy ±25 ribu pesanan. |
| NFR-8 | Keamanan | Kredensial hanya di environment variable; endpoint destruktif (`/pos/reset`) dilindungi; RLS Supabase aktif; tanpa data pribadi pelanggan. |
| NFR-9 | Ketersediaan | Di-*deploy* di layanan free tier (Vercel/Netlify untuk web, Supabase untuk DB, Render/HF Spaces untuk FastAPI). |
| NFR-10 | Maintainability | Kode di GitHub, README lengkap, dokumentasi API (OpenAPI/Swagger atau koleksi Postman), dan `.env.example` lengkap. |

---

## 8. Status Implementasi Saat Ini (Hasil Audit Repository)

> [!IMPORTANT]
> **Perubahan arsitektur dari Project Plan.** Project Plan menetapkan *React + Vite* (FE) dan *Express.js + Joi* (BE) yang terpisah. Implementasi aktual memakai **Next.js 16 (App Router) full-stack**: UI dan **Route Handlers** (`src/app/api/**/route.ts`) berada dalam satu proyek, dengan **Prisma 7 (`@prisma/adapter-pg`) + PostgreSQL Supabase**. Main Quest tetap terpenuhi. Side Quest "Express + decoupled + Vite + Axios" tidak terpenuhi, sedangkan konvensi URL `/api/v1/...` dan schema validation (Zod, alternatif resmi Joi di Project Plan) masih bisa dikejar. Lihat §18.

### 8.1 Sudah Ada
- **Database:** 6 tabel OLTP (`menus`, `ingredients`, `recipes`, `orders`, `order_items`, `inventory_logs`), enum, 2 migrasi Prisma, CHECK constraints, index, 4 SQL view analitik, baseline RLS, seed data dummy (≈25 ribu pesanan, ≈222 ribu log), dan dokumen ERD (`docs/database_erd_schema.md`).
- **API (Next.js Route Handlers):** `GET /api/pos/bootstrap`, `POST /api/pos/reset`, `POST /api/ingredients`, `PATCH /api/ingredients/[id]`, `POST /api/ingredients/[id]/restock`, `POST /api/ingredients/[id]/opname`, `POST /api/menus`, `PATCH|DELETE /api/menus/[id]`, `POST /api/orders` (BOM deduction atomik + row lock), `GET /api/analytics/dashboard`, `POST /api/ai/chat` (Gemini + fallback heuristik).
- **Frontend:** halaman POS, Inventori/Opname, Resep, Dashboard analitik, Forecast, dan Chat (`src/components/**`).
- **Data Science:** notebook audit & cleaning, business analytics, persiapan data ML; data dictionary V2; dokumen RAG.

### 8.2 Kesenjangan Utama
| Area | Temuan |
| :--- | :--- |
| Validasi | Belum ada schema validation; input negatif/huruf diubah diam-diam menjadi 0, padahal Rencana Pengujian menuntut **ditolak dengan pesan**. |
| Forecast | Belum ada `ai-service` (FastAPI). Prediksi masih heuristik di FE (`AppContext.getAIForecasts`), `confidenceScore` di-*hardcode*, dan rata-rata pemakaian menjumlah `OPNAME_DIFF` positif/negatif lalu di-ABS (bias). |
| Chat | Konteks stok dikirim dari FE (bisa dimanipulasi atau usang); riwayat tidak disimpan; model `gemini-1.5-flash` di-*hardcode* dan API key dikirim lewat query string. |
| Endpoint | Belum ada: GET list terpisah, DELETE bahan, *waste*, riwayat mutasi, alert, HPP per menu, analitik per bahan, health check, impor CSV. |
| Konsistensi stok | `PATCH /ingredients/[id]` dapat mengubah stok tanpa log mutasi. |
| Keamanan | `POST /api/pos/reset` dapat dipanggil siapa saja di production. |
| Dokumentasi/Deploy | README masih template Next.js; `.env.example` belum memuat `GEMINI_API_KEY`/`AI_SERVICE_URL`; `docker-compose.yml` kosong; belum ada dokumentasi API dan pengujian otomatis; status deploy belum terdokumentasi. |

---

## 9. Arsitektur Sistem

```mermaid
flowchart LR
    U["Pengguna (PIC / Staf) - Browser laptop & HP"] --> FE["Next.js 16 UI (React 19, Tailwind 4)"]
    FE -->|"fetch JSON /api/v1/*"| BE["Next.js Route Handlers (Backend) + Zod"]
    BE -->|"Prisma 7 + adapter-pg"| DB[("PostgreSQL Supabase")]
    BE -->|"REST + timeout + fallback"| AI["ai-service FastAPI (model ML tim)"]
    BE -->|"REST"| GEM["Google Gemini API"]
    AI -->|"baca data historis / fitur"| DB
    DS["Dashboard Streamlit (DS)"] -->|"read-only views"| DB
```

**Prinsip arsitektur:**
1. FE **tidak pernah** memanggil Gemini/FastAPI secara langsung; semua lewat backend.
2. Seluruh mutasi stok melalui backend dalam transaksi DB dan tercatat di `inventory_logs` (*single source of truth*).
3. Hasil prediksi di-*cache* di DB (`forecast_results`) agar aplikasi tetap menampilkan data saat layanan AI lambat/mati.
4. Analitik dihitung dari tabel OLTP/view sehingga selalu sinkron.

**Stack aktual:** Next.js 16.4, React 19.3, TypeScript 5, Tailwind CSS 4, lucide-react, Prisma 7.10, PostgreSQL (Supabase, free tier 500 MB), Gemini API (free tier), FastAPI + scikit-learn/XGBoost (AE), Python/Pandas/Streamlit (DS), GitHub, dan hosting Vercel/Netlify + Render/HF Spaces.

---

## 10. Model Data

### 10.1 Tabel yang Sudah Ada
| Tabel | Fungsi | Kolom kunci |
| :--- | :--- | :--- |
| `menus` | Master menu | `menu_id`, `menu_name` (UK), `unit_price`, `is_active`, `category` |
| `ingredients` | Master bahan + stok terkini | `ingredient_id`, `unit`, `unit_cost`, `physical_stock`, `reserved_stock`, `reorder_point`, `supplier_lead_time_days` |
| `recipes` | BOM menu ↔ bahan | (`menu_id`, `ingredient_id`) UK, `qty_required`, `unit` |
| `orders` | Header transaksi | `status`, `order_channel`, `payment_method`, `total_amount`, `total_hpp`, `discount_amount` |
| `order_items` | Detail transaksi | `qty`, `unit_price`, `subtotal`, `hpp_per_unit` (snapshot) |
| `inventory_logs` | Buku besar mutasi stok | `mutation_type` (DEDUCT/RESTOCK/OPNAME_DIFF/WASTE/RESERVE/RELEASE_RESERVE), `qty_change`, `unit_cost_recorded`, `reference_order_id`, `system_stock`, `physical_stock` |

### 10.2 Tabel Baru yang Dibutuhkan
| Tabel | Fungsi | Kolom usulan |
| :--- | :--- | :--- |
| `forecast_results` | Cache prediksi per bahan per run | `id`, `ingredient_id` FK, `generated_at`, `model_version`, `source` (`ml` / `fallback`), `predicted_daily_usage`, `days_until_depleted`, `stockout_date`, `recommended_restock_qty`, `urgency`, `confidence` |
| `sales_forecasts` *(opsional)* | Forecast penjualan bulanan per menu | `id`, `menu_id` FK, `period_month`, `predicted_qty`, `model_version`, `generated_at` |
| `chat_sessions` | Sesi percakapan | `id`, `created_at`, `user_label` |
| `chat_messages` | Riwayat chat Gen AI | `id`, `session_id` FK, `role` (`user`/`assistant`), `content`, `is_out_of_scope`, `source` (`gemini`/`fallback`), `latency_ms`, `created_at` |

---

## 11. Spesifikasi API

**Konvensi:** base path `/api/v1`, JSON, error seragam:
```json
{ "success": false, "error": { "code": "VALIDATION_ERROR", "message": "Stok harus berupa angka ≥ 0.", "details": [{ "field": "stock", "message": "..." }] } }
```
Kode error: `VALIDATION_ERROR` (400), `INSUFFICIENT_STOCK` (400/409), `NOT_FOUND` (404), `CONFLICT` (409), `AI_SERVICE_UNAVAILABLE` (503, disertai data *fallback*), `RATE_LIMITED` (429), `INTERNAL_ERROR` (500).

| Method | Endpoint | Fungsi | Status |
| :-- | :--- | :--- | :-- |
| GET | `/health` | Cek status API, DB, dan ai-service | ❌ |
| GET | `/pos/bootstrap` | Data awal halaman (bahan, menu, order terbaru, opname) | ✅ (pindah ke v1) |
| POST | `/pos/reset` | Reset data demo (**dilindungi token admin**) | 🟡 |
| GET | `/ingredients` | Daftar bahan + status stok | ❌ |
| POST | `/ingredients` | Tambah bahan | ✅ |
| GET/PATCH/DELETE | `/ingredients/:id` | Detail/ubah/hapus bahan | 🟡 (PATCH saja) |
| POST | `/ingredients/:id/restock` | Stok masuk (+ harga beli baru opsional) | ✅ |
| POST | `/ingredients/:id/opname` | Penyesuaian stok fisik | ✅ |
| POST | `/ingredients/:id/waste` | Catat bahan terbuang | ❌ |
| GET | `/ingredients/:id/logs` | Riwayat mutasi (filter `type`, `from`, `to`, paginasi) | ❌ |
| GET | `/menus` | Daftar menu + resep + HPP per menu | ❌ |
| POST | `/menus` | Tambah menu + resep | ✅ |
| GET/PATCH/DELETE | `/menus/:id` | Detail/ubah/hapus menu | 🟡 |
| GET | `/menus/:id/hpp` | Rincian HPP & margin per bahan | ❌ |
| GET | `/orders` | Riwayat transaksi (paginasi, filter tanggal) | ❌ |
| POST | `/orders` | Checkout + BOM deduction + `lowStockAlerts` | ✅ (tambah alert) |
| POST | `/orders/import` | Impor CSV rekap penjualan (opsional) | ❌ |
| GET | `/alerts` | Bahan menipis & prediksi kritis | ❌ |
| GET | `/forecast/stock` | Prediksi hari habis & saran restock (cache, `?refresh=true`) | ❌ |
| GET | `/forecast/sales` | Forecast penjualan bulanan | ❌ |
| GET | `/analytics/dashboard` | KPI dashboard (filter `period`) | ✅ |
| GET | `/analytics/ingredient-usage` | Pemakaian bahan harian (`ingredientId`, `from`, `to`) | ❌ |
| GET | `/analytics/menu-profitability` | HPP & margin per menu (view) | ❌ |
| POST | `/ai/chat` | Kirim pesan; konteks diambil dari DB; disimpan | 🟡 |
| GET | `/ai/chat/history` | Riwayat chat per sesi | ❌ |

**Kontrak ai-service (disepakati BE ↔ AE ↔ DS):**
```http
POST {AI_SERVICE_URL}/predict/stock
X-API-Key: {AI_SERVICE_API_KEY}

{ "as_of_date": "2026-12-15", "horizon_days": 14,
  "ingredients": [ { "ingredient_id": "ING01", "physical_stock": 9117, "reorder_point": 10820,
                     "lead_time_days": 3, "daily_usage": [ { "date": "2026-12-01", "qty": 2610.5 } ] } ] }

200 OK
{ "model_version": "xgb-v1", "generated_at": "2026-12-15T08:00:00Z",
  "predictions": [ { "ingredient_id": "ING01", "predicted_daily_usage": 2650.2, "days_until_depleted": 3.4,
                     "stockout_date": "2026-12-18", "recommended_restock_qty": 37500, "urgency": "critical", "confidence": 0.81 } ] }
```
`POST /predict/sales-monthly` (forecast penjualan bulanan) dan `POST /chat` (jika chatbot diproses di FastAPI sesuai Project Plan) didefinisikan dengan pola serupa.

---

## 12. Kebutuhan AI/ML & Data Science

### 12.1 Model Prediksi (AE + DS)
- **Target:** pemakaian bahan harian / *lead-time usage* per bahan (fitur kausal ≤ t−1 dari `daily_ingredient_demand_features`), lalu diturunkan menjadi `days_until_depleted = stok / prediksi pemakaian harian` dan `recommended_restock_qty = max(0, prediksi pemakaian × (lead time + siklus order) + safety stock − stok tersedia)`, dibulatkan ke MOQ pemasok (lihat `data/RAG.md`).
- **Perubahan dari use case:** tambahan **forecast penjualan bulanan**.
- **Evaluasi:** minimal 2 model (mis. baseline Moving Average/Linear Regression vs XGBoost/Random Forest) dengan metrik sama (MAE, RMSE, MAPE) pada data uji *time-based split*; tabel perbandingan dan alasan pemilihan ditulis di README.
- **Serving:** FastAPI, endpoint dapat diakses online, dengan dokumentasi Swagger bawaan FastAPI.
- **Fallback (rencana cadangan risiko #4):** safety stock = `z × σ_harian × √lead_time` + rata-rata pemakaian × lead time.

### 12.2 Chatbot Gen AI (AE + BE)
- Gemini (free tier) dengan system prompt terstruktur + few-shot; konteks = status stok, hasil forecast cache, HPP menu, dan ringkasan kebijakan dari `data/RAG.md` (opsional RAG dengan ChromaDB/FAISS).
- Menolak pertanyaan di luar konteks usaha dengan sopan (uji min. 10 pertanyaan, hasil di README).
- Riwayat disimpan di DB; kuota/timeout ditangani dengan pesan jelas + fallback.

### 12.3 Data Science
- Data dummy terstruktur (±20 ribu+ transaksi) berlabel jelas sebagai simulasi, dengan data dictionary.
- Dashboard (Streamlit) berisi indikator bisnis & filter (tanggal/bahan), lalu ditautkan atau di-*embed* ke aplikasi web.
- Validasi perhitungan HPP teoritis vs aktual; menyediakan dataset fitur ML siap pakai untuk AE.

---

## 13. Tim, Peran & Tanggung Jawab

| Anggota | Role | Tanggung Jawab Utama |
| :--- | :--- | :--- |
| **Nadia Jasmine Aulia** (FS295B6X1311) | AI Full-Stack Developer, **Backend** | Database & migrasi, REST API, validasi, logika BOM/stok/HPP, integrasi ai-service & Gemini via backend, riwayat chat, keamanan, pengujian backend, dokumentasi API, deploy backend/DB |
| **Muhammad Ghalib Rafiqi** (FS295B6Y1165) | AI Full-Stack Developer, **Frontend** | Wireframe/mockup, halaman POS/Inventori/Resep/Dashboard/Forecast/Chat, state & integrasi API, feedback UI (loading/sukses/gagal), responsivitas, panduan penggunaan |
| **Muhammad Farand Danendra** (DS295B6Y1142) | Data Science | Pertanyaan bisnis, dataset dummy, cleaning, data dictionary, feature engineering, baseline model & pemilihan model final |
| **Miftah Al Ghifari** (DS009B6Y1907) | Data Science | EDA, perhitungan & validasi HPP, dashboard visualisasi (Streamlit), integrasi model final ke dashboard |
| **Satria Wiguna** (AE496B6Y1638) | Next-Gen AI Engineer | Arsitektur & pelatihan model forecasting, FastAPI serving, chatbot Gen AI (prompt, guardrail, uji 10 pertanyaan), dokumentasi model |

**RACI ringkas** (R = Responsible, A = Accountable, C = Consulted):
| Deliverable | Nadia (BE) | Ghalib (FE) | Farand (DS) | Miftah (DS) | Satria (AE) |
| :--- | :-: | :-: | :-: | :-: | :-: |
| API & DB inti, BOM deduction | R/A | C | C | C | – |
| UI & UX | C | R/A | – | – | – |
| Dataset & feature engineering | C | – | R/A | C | C |
| Dashboard & HPP | C | C | C | R/A | – |
| Model forecast + FastAPI | C (kontrak) | – | C | – | R/A |
| Integrasi forecast & chat ke app | R/A | R | – | – | C |
| Chatbot guardrail & uji | C | C | – | – | R/A |
| Deploy & README | R/A | R | C | C | C |

---

## 14. Timeline & Milestone

| Minggu | Periode | Fokus | Status |
| :--- | :--- | :--- | :--- |
| 1 | 20–26 Nov | Analisis kebutuhan, ERD, rancangan API, wireframe, dataset dummy, rancangan model | ✅ |
| 2 | 27 Nov–3 Des | Backend & DB inti, BOM deduction, halaman FE utama, EDA & HPP, model awal | ✅ (sebagian besar) |
| 3 | 4–13 Des | Integrasi FE–BE–AI, alert stok, user journey end-to-end | 🟡 (integrasi AI belum) |
| **4** | **14–20 Des** | **Pengujian, perbaikan, UAT/demo ke UMKM, dokumentasi, deploy final** | **Berjalan** |

**Milestone kritis minggu 4:**
| Tanggal | Milestone |
| :--- | :--- |
| 15 Des | PRD final, kontrak ai-service disepakati, validasi input backend |
| 16–17 Des | Endpoint forecast + cache + fallback, riwayat chat, endpoint pelengkap; ai-service online |
| 18 Des | *Code freeze* fitur; pengujian integrasi & deploy production |
| 19 Des | UAT/demo bersama Pak Anas, perbaikan berdasarkan feedback |
| 20 Des | Finalisasi README, dokumentasi, bukti checklist Main Quest, submit |

---

## 15. Kriteria Penerimaan & Rencana Pengujian

| # | Fitur | Skenario | Hasil yang Diharapkan | PJ |
| :-- | :--- | :--- | :--- | :-- |
| T1 | Input bahan & resep | CRUD data valid; ulangi dengan kosong/minus | Data valid tersimpan; kosong/minus ditolak (400) dengan pesan jelas | FS |
| T2 | Penjualan & potong stok | Jual 10 cup Kopi Susu, cek stok; ulangi qty 0 / melebihi stok | Stok kopi, susu, krimer berkurang tepat 10× takaran; qty 0/lebih ditolak | FS |
| T3 | Opname & stok menipis | Stok masuk, sesuaikan fisik di bawah minimum; isi huruf | Stok diperbarui, label "Stok Menipis" muncul; huruf ditolak | FS |
| T4 | Dashboard HPP | Filter tanggal/bahan | Grafik pemakaian & HPP sesuai filter tanpa error | DS |
| T5 | Prediksi AI | Buka halaman prediksi; matikan server AI | Angka konsisten; saat AI mati muncul pesan gangguan + data cache/fallback | AE (+BE) |
| T6 | Chatbot | Tanya stok/HPP; pesan kosong; ≥10 pertanyaan di luar topik | Jawaban sesuai data; kosong ditolak; 10/10 di luar topik ditolak sopan | AE (+BE) |
| T7 | Tampilan online | Buka di laptop & HP bersama PIC | Rapi, mudah, alur utama lancar | Semua + PIC |

Hasil uji dicatat di Google Sheets Pengujian Tim A26-CS229 dan GitHub Issues (dengan screenshot).

---

## 16. Pemetaan Checklist Capstone (Main Quest & Side Quest)

### 16.1 Full-Stack — Main Quest
| Item | Status | Catatan / PJ |
| :--- | :-- | :--- |
| Menyelesaikan satu masalah UMKM yang jelas untuk pengguna spesifik | ✅ | Stok bahan baku otomatis dari penjualan |
| Minimal 2 fitur utama | ✅ | POS + BOM deduction, Opname, Dashboard |
| Hasil sesuai aksi/input pengguna | 🟡 | Perlu validasi ketat (BE) |
| Tanda jelas saat berhasil/gagal/diproses | 🟡 | FE + format error seragam BE |
| Mudah digunakan dengan panduan jelas | ❌ | Panduan penggunaan (FE) & README (BE) |
| Dapat diakses publik online, termasuk ponsel | ❌/? | Deploy final (BE + FE) |

### 16.2 Full-Stack — Side Quest (yang realistis dikejar)
| Item | Rencana |
| :--- | :--- |
| Back-end URL sesuai konvensi `/api/v1/resource` | ✅ Dikejar (migrasi path) |
| Backend memvalidasi data dengan schema validation | ✅ Dikejar (Zod) |
| Menangani kegagalan aplikasi, Gen AI & DS dengan pesan jelas | ✅ Dikejar |
| Data tersimpan persisten | ✅ Sudah |
| Layanan Gen AI diakses melalui backend | ✅ Sudah |
| Riwayat hasil layanan Gen AI tersimpan di DB | ✅ Dikejar |
| Hasil DS (dasbor/prediksi) tampil di fitur relevan | ✅ Dikejar (forecast + link dasbor) |
| Kontrak API disepakati dengan Gen AI & DS | ✅ Dikejar (§11) |
| Aplikasi di-deploy ke free tier | ✅ Dikejar |
| Git & GitHub | ✅ Sudah |
| Mockup sebelum pengembangan | ✅ (Figma, Ghalib) |
| Express, decoupled, Vite, Axios | ⛔ Tidak dikejar (arsitektur Next.js; lihat §18) |

### 16.3 Gen AI & Data Science
Mengikuti worksheet: README model, preprocessing, perbandingan ≥ 2 model, FastAPI serving, fitur Gen AI proprietary (Gemini), guardrail 10 pertanyaan; DS: pertanyaan bisnis ✅, data wrangling ✅, analisis ✅, data dictionary ✅, temuan & rekomendasi, data siap pakai untuk tim lain, verifikasi data akhir.

---

## 17. Risiko & Mitigasi

| # | Risiko | Dampak | Mitigasi | Cadangan | PJ |
| :-- | :--- | :--- | :--- | :--- | :-- |
| R1 | Resep & transaksi asli rahasia | Tidak ada data riil | Data dummy terstruktur berdasar wawancara, dijelaskan di README | Gabung dataset publik Kaggle | DS |
| R2 | POS vendor tertutup | Tidak bisa integrasi kasir | Simulasi POS di aplikasi | Impor CSV rekap harian | FS |
| R3 | API AI lambat / kuota habis | Prediksi/chat gagal | Cache prediksi di DB, timeout, pesan jelas | API key cadangan, tampilkan prediksi terakhir | AE + BE |
| R4 | Akurasi rendah pada bahan jarang dipakai | Saran restock meleset | Feature engineering, ≥ 2 algoritma | Rumus safety stock | DS/AE |
| R5 | Penggabungan kode terlambat | Integrasi molor | Kontrak API lebih awal, sync 2×/minggu | Prioritaskan Main Quest | Semua |
| R6 | **Sisa waktu 5 hari** & ai-service belum ada | Fitur prediksi ML tidak siap saat demo | BE membuat endpoint forecast dengan *fallback* rumus lebih dulu agar FE tidak terblokir | Demo memakai fallback + hasil notebook | BE + AE |
| R7 | Free tier *cold start* (Render tidur) | Request pertama ke AI timeout | Endpoint `/health` untuk *warm-up* sebelum demo; cache | Fallback | BE |
| R8 | Koneksi DB serverless habis | Error 500 saat ramai | Transaction pooler (6543), `PRISMA_POOL_MAX` kecil | – | BE |

---

## 18. Asumsi, Batasan & Keputusan Terbuka

**Asumsi (bukan fakta dari UMKM):** resep & takaran adalah dummy; satu outlet (UPNVJ); satu peran pengguna cukup untuk MVP; harga bahan mengikuti `data/RAG.md`.

**Batasan:** prototipe untuk demonstrasi dan validasi, tidak langsung terintegrasi ke sistem existing; penggunaan produksi memerlukan pengembangan lanjutan.

**Keputusan final (disepakati):**
| # | Keputusan | Ketetapan Final |
| :-- | :--- | :--- |
| D1 | Stack Web Full-Stack | **Tetap Next.js** (App Router full-stack dengan Route Handlers + Prisma 7 + Zod). |
| D2 | Chatbot Gen AI | **Terintegrasi langsung di backend BESKABEAN-POS (`POST /api/ai/chat`)**. Versi deploy AE (`https://beskabean-chatbot.vercel.app/`) menggunakan arsitektur Gemini + heuristik yang sama persis, sehingga tidak diperlukan proxy eksternal; backend BESKABEAN-POS menggabungkan aturan prompt & sanitasi teks AE dengan konteks live PostgreSQL, RBAC, guardrail `\b`, dan persistensi riwayat `chat_sessions`/`chat_messages`. |
| D3 | Autentikasi | **Sistem Autentikasi & RBAC 3 Peran** (`owner`: semua kecuali POS & reset; `kasir`: POS + overview operasional terbatas; `developer`: akses penuh termasuk `POST /api/pos/reset`), ditambah dukungan token admin `x-admin-token` saat `ENABLE_DEMO_RESET=true`. |
| D4 | Hosting & Database | **Vercel** untuk aplikasi web Next.js dan **Supabase** untuk database PostgreSQL. |
