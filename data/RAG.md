# Konteks Operasional & Kebijakan HPP Beskabean Coffee Roastery (2025)

Dokumen ini menjadi basis pengetahuan (*knowledge base*) untuk sistem RAG AI Beskabean Coffee Roastery dalam mengevaluasi efisiensi Harga Pokok Penjualan (HPP), margin kontribusi per kanal penjualan, pengendalian kebocoran bahan (*shrinkage*), dan optimasi pengadaan stok (*replenishment*) yang tersinkron dengan `ai-service/config/replenishment_policy.json` dan output model Hybrid AI.

## 1. Struktur Komisi Kanal Penjualan & Biaya Kemasan
Setiap kanal transaksi memiliki beban biaya variabel tambahan di luar HPP bahan baku resep:

| Kanal (`order_channel`) | Komisi Platform | Biaya Kemasan Tambahan | Catatan Operasional |
| :--- | :---: | :---: | :--- |
| **Dine-in** | 0% | Rp 0 | Menggunakan Cup 14oz standar; margin kontribusi tertinggi. |
| **Takeaway** | 0% | Rp 1.000 / transaksi | Tambahan kantong *spunbond* / *cup holder* & sedotan berbungkus. |
| **Online Delivery** | 20% dari harga jual kotor | Rp 1.500 / transaksi | Tambahan *cable tie* segel aman & kantong pengiriman; tekanan margin terbesar bila dikombinasikan dengan promo diskon. |

## 2. Siklus Perhitungan HPP, Valuasi Perubahan Harga & Batas Toleransi Kebocoran (*Shrinkage*)
### 2.1 Tiga Fase Perhitungan HPP
1. **Sebelum Menjual (*Estimasi Modal / Pricing & Produksi*):** Dihitung dari takaran BOM (`recipes.qty_required` × `unit_cost` aktif) untuk menetapkan harga jual, simulasi margin, dan perencanaan kapasitas produksi sebelum outlet buka.
2. **Saat Membeli / Restock (*Update Biaya Persediaan*):** Ketika pasokan baru masuk (`RESTOCK`) dengan harga pasar berbeda (misalnya inflasi 1 Juli 2025), nilai `unit_cost` persediaan diperbarui menggunakan salah satu metode akuntansi persediaan berikut:
   - **Moving Average (*Weighted Average Cost* — Default Operasional):** `unit_cost_baru = ((stok_lama × harga_lama) + (qty_restock × harga_baru)) / (stok_lama + qty_restock)`. Langsung kompatibel dengan 1 kolom `unit_cost` aktif pada tabel `ingredients`.
   - **FIFO (*First-In First-Out* — Selaras FEFO Gudang):** Menghabiskan batch stok harga lama terlebih dahulu sebelum mengakui harga batch baru pada HPP transaksi.
3. **Saat Transaksi (*HPP Terealisasi & HPP Aktual*):**
   - **HPP Teoritis Terealisasi:** Total biaya pemakaian bahan baku sesuai takaran standar resep (`recipes`) pada mutasi `DEDUCT` (`unit_cost_recorded`).
   - **HPP Aktual:** `HPP Teoritis + Biaya WASTE + Biaya OPNAME_DIFF`.

### 2.2 Batas Toleransi Kebocoran Bahan (*Shrinkage*) & Eskalasi RAG AI
- **Batas Toleransi Maksimal (`Waste + Stock Opname`):** **2,5% dari total HPP Teoritis**.
- **Aturan Eskalasi RAG AI:**
  - Jika rasio kebocoran berada di rentang **2,5% - 3,5%**, berikan peringatan *Medium Priority* untuk audit kalibrasi takaran (*jigger/scale*) barista pada bahan berisiko tinggi (`Susu Creamy` dan `Gula Aren Cair`) serta evaluasi efisiensi *dial-in* espresso pagi.
  - Jika rasio kebocoran melampaui **3,5%**, berikan peringatan *High Priority* untuk peninjauan ulang porsi pembelian susu (*dairy order sizing*) pada hari kerja guna menekan pembusukan (*spoilage*) dan pengetatan opname harian.

## 3. Profil Pemasok, Kategori Stok, MOQ, & Kebijakan Restock (*Replenishment*)
Pembelian rutin dijadwalkan setiap **Senin dan Kamis pukul 07:15 WIB**, dengan mekanisme **Emergency Restock** pada **Sabtu/Minggu** jika stok siap pakai (`available_stock = physical_stock - reserved_stock`) menyentuh batas kritis (`<= 65%` dari *Dynamic ROP* atau estimasi sisa hari `<= supplier_lead_time_days`) akibat lonjakan akhir pekan (+40%) atau periode gajian tanggal 25–5 (+20%).

Master konfigurasi operasional supplier, kategori, dan MOQ tersinkron pada `ai-service/config/replenishment_policy.json` (dapat dikelola melalui panel *Supplier & MOQ* di `ForecastView` / Streamlit):

| Kode | Nama Bahan | Kategori | Supplier (`ID`) | Satuan | Harga Aktif (Akhir 2025) | Umur Simpan | ROP Statis | Lead Time | MOQ | Kelipatan Order |
| :--- | :--- | :---: | :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| `ING01` | Espresso Blend Beska | `coffee` | PT Nusantara Roaster Supply (`SUP01`) | gram | Rp 233,20 | 45 hari | 10.820 gram | 3 hari | 5.000 gram | 1.000 gram |
| `ING02` | Susu UHT | `dairy` | CV Segar Dairy Mandiri (`SUP02`) | ml | Rp 19,00 | 14 hari | 31.400 ml | 2 hari | 24.000 ml | 12.000 ml |
| `ING03` | Susu Creamy | `dairy` | CV Segar Dairy Mandiri (`SUP02`) | ml | Rp 25,20 | 14 hari | 32.600 ml | 2 hari | 24.000 ml | 12.000 ml |
| `ING04` | Gula Aren Cair | `sweetener` | UD Aren & Sirup Lokal (`SUP03`) | ml | Rp 25,00 | 60 hari | 2.760 ml | 3 hari | 5.000 ml | 1.000 ml |
| `ING05` | SKM | `dairy` | CV Segar Dairy Mandiri (`SUP02`) | ml | Rp 28,00 | 30 hari | 4.600 ml | 2 hari | 5.000 ml | 1.000 ml |
| `ING06` | Sirup Bolu Kojo | `flavor` | UD Aren & Sirup Lokal (`SUP03`) | ml | Rp 45,00 | 60 hari | 1.010 ml | 4 hari | 5.000 ml | 1.000 ml |
| `ING07` | Bubuk Keju | `dairy` | PT Flavora Powder Indonesia (`SUP04`) | gram | Rp 95,00 | 90 hari | 690 gram | 4 hari | 1.000 gram | 500 gram |
| `ING08` | Bubuk Matcha | `other` | PT Flavora Powder Indonesia (`SUP04`) | gram | Rp 350,00 | 90 hari | 340 gram | 5 hari | 1.000 gram | 500 gram |
| `ING09` | Cup 14oz | `packaging` | CV Kemas Prima (`SUP05`) | pcs | Rp 650,00 | 365 hari | 546 pcs | 3 hari | 500 pcs | 500 pcs |
| `ING10` | Botol 500ml | `packaging` | CV Kemas Prima (`SUP05`) | pcs | Rp 1.500,00 | 365 hari | 50 pcs | 3 hari | 100 pcs | 50 pcs |

### Profil Pemasok & Minimum Order Quantity (MOQ)
1. **`SUP01` — PT Nusantara Roaster Supply (`ING01` Espresso Blend Beska — Kategori `coffee`):** Lead time 3 hari, MOQ 5.000 gram (5 kg, kelipatan 1 kg). Jadwal kirim Senin & Kamis 07:15 WIB (Emergency Sabtu/Minggu). Mengalami penyesuaian harga pemasok sebesar **+6%** sejak **1 Juli 2025** (dari Rp 220/g menjadi Rp 233,20/g).
2. **`SUP02` — CV Segar Dairy Mandiri (`ING02` Susu UHT, `ING03` Susu Creamy, `ING05` SKM — Kategori `dairy`):** Lead time 2 hari, pengiriman *cold-chain* chiller 2°C–4°C, MOQ 24.000 ml (2 karton, kelipatan 12.000 ml / 1 karton) per SKU susu dan 5.000 ml (kelipatan 1.000 ml) untuk SKM. Harga `Susu Creamy` naik **+5%** sejak **1 Juli 2025** (dari Rp 24/ml menjadi Rp 25,20/ml).
3. **`SUP03` — UD Aren & Sirup Lokal (`ING04` Gula Aren Cair — `sweetener`, `ING06` Sirup Bolu Kojo — `flavor`):** Lead time 3–4 hari, MOQ 5.000 ml (kelipatan 1.000 ml) per varian.
4. **`SUP04` — PT Flavora Powder Indonesia (`ING07` Bubuk Keju — `dairy`, `ING08` Bubuk Matcha — `other`):** Lead time 4–5 hari, MOQ 1.000 gram (kelipatan 500 gram) per varian.
5. **`SUP05` — CV Kemas Prima (`ING09` Cup 14oz, `ING10` Botol 500ml — Kategori `packaging`):** Lead time 3 hari, MOQ 500 pcs (kelipatan 500 pcs) untuk Cup 14oz dan 100 pcs (kelipatan 50 pcs) untuk Botol 500ml.

## 4. SOP Manajemen Penyimpanan, Shelf-Life Cap & FEFO (*First Expired First Out*)
1. **Pelabelan Batch Masuk:** Setiap pengiriman `RESTOCK` wajib ditempel label tanggal kedatangan dan tanggal kedaluwarsa (`Best Before`) berdasarkan `shelf_life_days`.
2. **Prioritas Bahan Umur Simpan Pendek (14 Hari) & Shelf-Life Cap:** `Susu UHT` dan `Susu Creamy` wajib disimpan pada chiller suhu 2°C–4°C dengan rotasi ketat FEFO. Batch dengan sisa umur simpan `<= 3 hari` diprioritaskan pada shift pagi. Dalam engine *Replenishment AI*, total stok pasca-kedatangan untuk bahan *perishable* (`<= 30 hari`) dibatasi maksimal **70% umur simpan** (maks. 9 hari pemakaian untuk susu) guna mencegah *overstock* dan *spoilage*.
3. **Penguncian Stok POS (*Stock Locking*):** Stok berstatus `reserved_stock` berasal dari pesanan `PAID_RESERVED` / `PROCESSING` yang sudah dibayar tetapi belum diracik barista. Barista dan manajer gudang wajib menghitung ketersediaan bersih menggunakan rumus `available_stock = physical_stock - reserved_stock` sebelum melakukan pemesanan ulang.
4. **Pengendalian Over-Pouring:** Penggunaan `Susu Creamy` dan `Gula Aren Cair` wajib ditimbang menggunakan timbangan digital (toleransi maksimal +/- 2 ml per cup) untuk menekan selisih `OPNAME_DIFF` mingguan.

## 5. Panduan Rekomendasi Efisiensi untuk Stakeholder
- **Mitigasi Inflasi Semester 2:** Evaluasi ulang harga jual atau komposisi resep pada menu berbasis `Espresso Blend Beska` dan `Susu Creamy` (seperti *Spanish Latte*, *Kopi Beska Creamy*, dan *Kopi Beska Aren*) agar margin kotor tetap terjaga di atas 55% pada kanal Dine-in/Takeaway.
- **Optimasi Promo Online Delivery:** Hindari pemberian diskon nominal tinggi (Rp 7.000–Rp 10.000) secara bersamaan pada kanal `Online Delivery` yang sudah menanggung komisi 20%, dan arahkan promo gajian ke paket bundling atau botol `Kopi Susu Beska 500ml` di kanal Takeaway/Dine-in.

## 6. Sumber Data Prediksi Replenishment AI (Read-Only Grounding untuk Sistem RAG)
Sistem RAG AI (dikelola tim AI Engineer dengan `pgvector` via Prisma *Read-Only Access*) dapat menggabungkan kebijakan di dokumen ini dengan hasil rekomendasi *Hybrid Forecasting & Replenishment AI* secara *read-only* melalui:
- **Artefak JSON Terstruktur:** `ai-service/artifacts/latest_replenishment_output.json` (berisi `summary`, `items`, `by_category`, dan `by_supplier` termasuk `dynamic_rop`, `days_until_depleted`, `recommended_order_qty`, `estimated_po_cost_rp`, dan `urgency`).
- **Endpoint Read-Only:** `GET /api/ai/forecast` (Next.js) atau `GET /api/v1/replenishment` (`ai-service` FastAPI).
- **Kontrak SQL Read-Only (Draft):** View `v_latest_replenishment_recommendations` / tabel `ml_replenishment_forecasts` dan view 1 tabel terpadu `v_ml_unified_training_features` pada `prisma/sql/draft_ml_unified_and_forecast_contract.sql`.
