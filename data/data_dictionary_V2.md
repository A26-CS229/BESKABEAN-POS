# Data Dictionary BeskaBean

Data operasional BeskaBean Coffee Roastery, 1 Januari s.d. 31 Desember 2025: 10 file CSV, 181 kolom (Capstone Project A26-CS229)

## Daftar tabel

### 1. Database produksi POS (`01_data_audit_cleaning.ipynb`)

| No | File | Baris | Kolom | Kunci | 
| ----- | ----- | ----- | ----- | ----- | 
| 1 | `ingredients_clean.csv` | 10 | 11 | PK: ingredient_id | 
| 2 | `recipes_clean.csv` | 37 | 6 | PK: recipe_id; FK: menu_id, ingredient_id | 
| 3 | `orders_clean.csv` | 25,139 | 9 | PK: order_id | 
| 4 | `order_items_clean.csv` | 37,048 | 9 | PK: item_id; FK: order_id, menu_id | 
| 5 | `inventory_logs_clean.csv` | 222,054 | 10 | PK: log_id; FK: ingredient_id, reference_order_id | 

Kolom audit (`*_was_missing`, `*_fixed`, `*_normalized`, `*_imputed`) dan `menu_name_raw` tidak masuk skema produksi. `available_stock` dan `stock_to_rop_ratio` dihitung saat query agar tetap sinkron.

### 2. Business Analytics & Grounding RAG AI (`02_business_analytics_rag.ipynb`)

Tidak disimpan di database POS; khusus pelaporan BI stakeholder dan *knowledge grounding* RAG AI.

| No | File | Baris | Kolom | Kunci | 
| ----- | ----- | ----- | ----- | ----- | 
| 6 | `orders_analytical.csv` | 24,361 | 33 | PK: order_id | 
| 7 | `menu_profitability.csv` | 20 | 10 | PK: (menu_id, semester) | 
| 8 | `ingredient_shrinkage_summary.csv` | 10 | 17 | PK: ingredient_id | 

### 3. Machine Learning Feature Tables (`03_ml_data_understanding_prep.ipynb`)

Tidak disimpan di database POS; seluruh fitur *lag*, *rolling*, dan harga aktif dihitung secara kausal (`<= t-1`) sehingga **bebas *target leakage*** untuk *Batch Retraining ML* dan inferensi *data stream*.

| No | File | Baris | Kolom | Kunci | 
| ----- | ----- | ----- | ----- | ----- | 
| 9 | `daily_hpp_features.csv` | 365 | 43 | PK: date | 
| 10 | `daily_ingredient_demand_features.csv` | 3,650 | 33 | PK: (date, ingredient_id) | 

## Relasi antar tabel

* `orders_clean.order_id` (1) ke `order_items_clean.order_id` (N) dan `inventory_logs_clean.reference_order_id` (N)

* `order_items_clean.menu_id` (N) ke `recipes_clean.menu_id` (N) dan `menu_profitability.menu_id` (N)

* `ingredients_clean.ingredient_id` (1) ke `recipes_clean.ingredient_id` (N), `inventory_logs_clean.ingredient_id` (N), `ingredient_shrinkage_summary.ingredient_id` (1), dan `daily_ingredient_demand_features.ingredient_id` (N)

* `daily_hpp_features.date` (1) ke `daily_ingredient_demand_features.date` (N)

Seluruh tabel bebas duplikasi baris.

## 1. `ingredients_clean.csv`

Master bahan baku dan stok.

| Kolom | Tipe | Null | Rentang / Nilai | Keterangan | 
| ----- | ----- | ----- | ----- | ----- | 
| `ingredient_id` (PK) | `object` | 0 | Contoh: ING01 .. ING10 | ID bahan baku. | 
| `ingredient_name` | `object` | 0 | Contoh: Espresso Blend Beska .. Botol 500ml | Nama bahan baku atau kemasan. | 
| `unit` | `object` | 0 | gram, ml, pcs | Satuan baku yang sudah dinormalisasi. | 
| `unit_cost` | `float64` | 0 | 19.00 s.d. 1,500.00 | Harga beli terbaru per unit (Rupiah). | 
| `shelf_life_days` | `int64` | 0 | 14 s.d. 365 | Umur simpan sejak diterima (hari). | 
| `physical_stock` | `float64` | 0 | 61.00 s.d. 28,930.00 | Stok fisik di gudang pada akhir periode. | 
| `reserved_stock` | `float64` | 0 | 1.00 s.d. 900.00 | Stok terkunci untuk pesanan PAID_RESERVED/PROCESSING. | 
| `reorder_point` | `float64` | 0 | 50.00 s.d. 32,600.00 | Ambang minimum untuk pesan ulang (ROP). | 
| `supplier_lead_time_days` | `int64` | 0 | 2 s.d. 5 | Waktu tunggu pemasok (hari). | 
| `available_stock` | `float64` | 0 | 60.00 s.d. 28,030.00 | physical_stock - reserved_stock. | 
| `stock_to_rop_ratio` | `float64` | 0 | 0.53 s.d. 1.20 | available_stock / reorder_point; < 1,0 berarti di bawah ROP. | 

## 2. `recipes_clean.csv`

Bill of Materials (BOM): takaran bahan per menu, untuk 10 menu.

| Kolom | Tipe | Null | Rentang / Nilai | Keterangan | 
| ----- | ----- | ----- | ----- | ----- | 
| `recipe_id` (PK) | `object` | 0 | Contoh: RCP001 .. RCP037 | ID baris resep. | 
| `menu_id` (FK) | `object` | 0 | Contoh: MN01 .. MN10 | ID menu. | 
| `ingredient_id` (FK) | `object` | 0 | Contoh: ING01 .. ING10 | ID bahan baku. | 
| `qty_required` | `float64` | 0 | 1.00 s.d. 300.00 | Takaran per 1 unit menu. | 
| `unit` | `object` | 0 | gram, ml, pcs | Satuan baku yang sudah dinormalisasi. | 
| `is_unit_normalized` | `bool` | 0 | True (2), False (35) | Audit: satuan awal dikonversi (misal kg ke gram). | 

## 3. `orders_clean.csv`

Semua transaksi POS, semua status.

| Kolom | Tipe | Null | Rentang / Nilai | Keterangan | 
| ----- | ----- | ----- | ----- | ----- | 
| `order_id` (PK) | `object` | 0 | Contoh: ORD000001 .. ORD025139 | ID pesanan. | 
| `created_at` | `object` | 0 | Contoh: 2025-01-01 08:03:24 .. 2025-12-31 21:44:00 | Waktu pesanan dibuat. | 
| `paid_at` | `object` | 3 | Contoh: 2025-01-01 08:05:26 .. 2025-12-31 21:42:37 | Waktu pembayaran dikonfirmasi. | 
| `processed_at` | `object` | 774 | Contoh: 2025-01-01 08:09:32 .. 2025-12-31 21:35:32 | Waktu barista mulai meracik. | 
| `completed_at` | `object` | 778 | Contoh: 2025-01-01 08:17:17 .. 2025-12-31 21:52:23 | Waktu pesanan diserahkan. | 
| `status` | `object` | 0 | COMPLETED, CANCELLED, PROCESSING, PAID_RESERVED, PENDING | Status akhir pesanan. | 
| `order_channel` | `object` | 0 | Takeaway, Online Delivery, Dine-in | Kanal pemesanan. | 
| `discount_amount` | `float64` | 0 | 0.00 s.d. 10,000.00 | Diskon (Rupiah); nilai kosong diisi 0. | 
| `discount_was_missing` | `bool` | 0 | True (754), False (24385) | Audit: diskon awalnya kosong. | 

## 4. `order_items_clean.csv`

Item per transaksi.

| Kolom | Tipe | Null | Rentang / Nilai | Keterangan | 
| ----- | ----- | ----- | ----- | ----- | 
| `item_id` (PK) | `object` | 0 | Contoh: ITM0000001 .. ITM0037048 | ID baris item. | 
| `order_id` (FK) | `object` | 0 | Contoh: ORD000001 .. ORD025139 | ID pesanan. | 
| `menu_id` (FK) | `object` | 0 | Contoh: MN08 .. MN10 | ID menu. | 
| `menu_name_raw` | `object` | 0 | Contoh: Arenicano .. Kopi Susu Beska 500ml | Nama menu mentah dari POS, termasuk variasi dan typo. | 
| `qty` | `int64` | 0 | 1 s.d. 3 | Jumlah unit. | 
| `unit_price` | `float64` | 0 | 21,000.00 s.d. 50,000.00 | Harga jual per unit (Rupiah). | 
| `subtotal` | `float64` | 0 | 21,000.00 s.d. 150,000.00 | qty x unit_price (Rupiah). | 
| `menu_name` | `object` | 0 | Contoh: Arenicano .. Kopi Susu Beska 500ml | Nama menu standar (10 nama). | 
| `is_qty_outlier_fixed` | `bool` | 0 | True (3), False (37045) | Audit: kuantitas ekstrem diperbaiki. | 

## 5. `inventory_logs_clean.csv`

Riwayat mutasi stok.

| Kolom | Tipe | Null | Rentang / Nilai | Keterangan | 
| ----- | ----- | ----- | ----- | ----- | 
| `log_id` (PK) | `object` | 0 | Contoh: LOG0000001 .. LOG0221996 | ID log mutasi. | 
| `ingredient_id` (FK) | `object` | 0 | Contoh: ING01 .. ING09 | ID bahan baku. | 
| `mutation_type` | `object` | 0 | WASTE, RESERVE, DEDUCT, RELEASE_RESERVE, RESTOCK, OPNAME_DIFF | Jenis mutasi stok. | 
| `qty_change` | `float64` | 0 | \-3,000.00 s.d. 41,420.00 | Perubahan stok: positif untuk RESTOCK/RESERVE, negatif untuk DEDUCT/WASTE/OPNAME_DIFF. | 
| `unit_cost_recorded` | `float64` | 0 | 19.00 s.d. 1,500.00 | Harga satuan saat mutasi, termasuk inflasi H2. | 
| `reference_order_id` (FK, nullable) | `object` | 1,700 | Contoh: ORD000001 .. ORD025124 | Pesanan terkait; null untuk WASTE, RESTOCK, OPNAME_DIFF. | 
| `notes` | `object` | 0 | Contoh: Morning espresso grinder dial-in calibration waste .. Physical stock deducted during barista processing | Catatan penyebab mutasi. | 
| `timestamp` | `object` | 0 | Contoh: 2025-01-01 07:50:00 .. 2025-12-31 21:46:06 | Waktu mutasi. | 
| `is_cost_outlier_fixed` | `bool` | 0 | True (3), False (222051) | Audit: anomali harga satuan dikoreksi. | 
| `is_qty_imputed` | `bool` | 0 | True (2734), False (219320) | Audit: kuantitas kosong diisi dari resep/log. | 

## 6. `orders_analytical.csv`

Satu baris per pesanan COMPLETED, dengan HPP, margin, durasi layanan, dan fitur waktu.

| Kolom | Tipe | Null | Rentang / Nilai | Keterangan | 
| ----- | ----- | ----- | ----- | ----- | 
| `order_id` (PK) | `object` | 0 | Contoh: ORD000001 .. ORD025124 | ID pesanan. | 
| `created_at` | `object` | 0 | Contoh: 2025-01-01 08:03:24 .. 2025-12-31 21:40:09 | Waktu pesanan dibuat. | 
| `paid_at` | `object` | 0 | Contoh: 2025-01-01 08:05:26 .. 2025-12-31 21:42:16 | Waktu pembayaran dikonfirmasi. | 
| `processed_at` | `object` | 0 | Contoh: 2025-01-01 08:09:32 .. 2025-12-31 21:46:06 | Waktu barista mulai meracik. | 
| `completed_at` | `object` | 0 | Contoh: 2025-01-01 08:17:17 .. 2025-12-31 21:52:23 | Waktu pesanan diserahkan. | 
| `status` | `object` | 0 | COMPLETED | Status pesanan; tabel ini hanya memuat COMPLETED. | 
| `order_channel` | `object` | 0 | Takeaway, Online Delivery, Dine-in | Kanal pemesanan. | 
| `discount_amount` | `float64` | 0 | 0.00 s.d. 10,000.00 | Diskon (Rupiah); nilai kosong diisi 0. | 
| `discount_was_missing` | `bool` | 0 | True (735), False (23626) | Audit: diskon awalnya kosong. | 
| `gross_revenue` | `float64` | 0 | 21,000.00 s.d. 255,000.00 | Pendapatan sebelum diskon dan biaya kanal (Rupiah). | 
| `total_qty` | `int64` | 0 | 1 s.d. 8 | Jumlah unit dalam pesanan. | 
| `distinct_menus` | `int64` | 0 | 1 s.d. 3 | Jumlah menu berbeda dalam pesanan. | 
| `bottle_500ml_qty` | `int64` | 0 | 0 s.d. 3 | Jumlah Botol 500ml (MN10) dalam pesanan. | 
| `has_bottle_500ml` | `int64` | 0 | 0 s.d. 1 | 1 jika pesanan memuat Botol 500ml. | 
| `hpp_teoritis` | `float64` | 0 | 4,610.00 s.d. 88,715.00 | HPP menurut resep dan harga satuan berlaku (Rupiah). | 
| `net_revenue` | `float64` | 0 | 11,000.00 s.d. 255,000.00 | gross_revenue - discount_amount. | 
| `platform_commission` | `float64` | 0 | 0.00 s.d. 50,400.00 | Komisi 20% dari gross_revenue untuk Online Delivery; kanal lain 0. | 
| `packaging_extra_cost` | `float64` | 0 | 0.00 s.d. 1,500.00 | Kemasan tambahan (Takeaway Rp 1.000; Online Delivery Rp 1.500; Dine-in Rp 0). | 
| `gross_margin` | `float64` | 0 | 5,652.40 s.d. 166,285.00 | net_revenue - hpp_teoritis. | 
| `gross_margin_pct` | `float64` | 0 | 26.04 s.d. 78.05 | Margin kotor terhadap gross_revenue (%). | 
| `net_margin` | `float64` | 0 | \-47.60 s.d. 166,285.00 | Margin setelah diskon, komisi, kemasan, dan HPP teoritis (Rupiah). | 
| `net_margin_pct` | `float64` | 0 | \-0.23 s.d. 78.05 | Net margin terhadap gross_revenue (%). | 
| `order_date` | `object` | 0 | Contoh: 2025-01-01 .. 2025-12-31 | Tanggal pesanan. | 
| `day_of_week` | `int64` | 0 | 0 s.d. 6 | 0 = Senin, 6 = Minggu. | 
| `day_name` | `object` | 0 | Wednesday, Thursday, Friday, Saturday, Sunday, Monday, Tuesday | Nama hari (Inggris). | 
| `hour` | `int64` | 0 | 8 s.d. 21 | Jam pesanan dibuat (WIB). | 
| `month` | `int64` | 0 | 1 s.d. 12 | 1 = Januari, 12 = Desember. | 
| `is_weekend` | `int64` | 0 | 0 s.d. 1 | 1 untuk Jumat-Minggu. | 
| `is_payday` | `int64` | 0 | 0 s.d. 1 | 1 pada tanggal gajian (akhir/awal bulan). | 
| `is_h2_inflation` | `int64` | 0 | 0 s.d. 1 | 1 untuk Juli-Desember (inflasi bahan baku). | 
| `has_promo_discount` | `int64` | 0 | 0 s.d. 1 | 1 jika discount_amount > 0. | 
| `wait_duration_min` | `float64` | 0 | 1.00 s.d. 4.98 | Dari pembayaran sampai mulai diracik (menit). | 
| `prep_duration_min` | `float64` | 0 | 2.00 s.d. 7.98 | Dari mulai diracik sampai selesai (menit). | 

## 7. `menu_profitability.csv`

Profitabilitas per menu, H1 dibanding H2 (produsen: `02_business_analytics_rag.ipynb`).

| Kolom | Tipe | Null | Rentang / Nilai | Keterangan | 
| ----- | ----- | ----- | ----- | ----- | 
| `menu_id` (PK komposit) | `object` | 0 | Contoh: MN01 .. MN10 | ID menu. | 
| `menu_name` | `object` | 0 | Contoh: Kopi Susu Beska .. Kopi Susu Beska 500ml | Nama menu standar (10 nama). | 
| `semester` (PK komposit) | `object` | 0 | H1 (Jan-Jun), H2 (Jul-Des) | Semester evaluasi; inflasi terjadi di H2. | 
| `qty_sold` | `int64` | 0 | 1,377 s.d. 4,343 | Unit terjual per semester. | 
| `gross_revenue` | `float64` | 0 | 33,852,000.00 s.d. 104,232,000.00 | Pendapatan sebelum diskon dan biaya kanal (Rupiah). | 
| `total_hpp_teoritis` | `float64` | 0 | 8,457,050.00 s.d. 37,402,232.00 | Total HPP teoritis (Rupiah). | 
| `total_net_margin` | `float64` | 0 | 20,469,834.99 s.d. 64,191,647.64 | Total net margin (Rupiah). | 
| `avg_hpp_per_unit` | `float64` | 0 | 4,610.00 s.d. 18,814.00 | Rata-rata HPP teoritis per unit (Rupiah). | 
| `gross_margin_pct` | `float64` | 0 | 62.37 s.d. 78.05 | Margin kotor terhadap gross_revenue (%). | 
| `net_margin_pct` | `float64` | 0 | 55.46 s.d. 69.83 | Net margin terhadap gross_revenue (%). | 

### Penjelasan kolom berumus (`menu_profitability.csv`)

Angka di bawah ini dihitung per menu untuk tiap periode 6 bulan (paruh pertama Jan-Jun / H1 dan paruh kedua Jul-Des / H2), khusus dari pesanan yang selesai (`COMPLETED`).

| Kolom | Rumus | Fungsi | Kegunaan di BeskaBean POS | 
| ----- | ----- | ----- | ----- | 
| `gross_revenue` | `SUM(qty_sold × harga jual)` | Total penjualan kotor tiap menu sebelum dikurangi diskon, komisi aplikasi, dan biaya kemasan. | Menunjukkan menu dengan penjualan terbesar (seperti Kopi Susu Beska dan Botol 500ml) serta menjadi angka acuan saat menghitung persentase keuntungan. | 
| `total_hpp_teoritis` | `SUM(qty_sold × biaya bahan per resep)` | Total biaya bahan baku standar sesuai resep dan harga beli pada periode 6 bulan tersebut (pada Jul-Des, harga Espresso dan Susu Creamy naik). | Memantau seberapa besar kenaikan harga bahan pada paruh kedua tahun menambah biaya pembuatan tiap menu. | 
| `total_net_margin` | `Penjualan kotor - biaya bahan resep - porsi diskon, komisi pesan antar online (20%), dan kemasan` *(biaya pesanan dibagi sesuai porsi harga tiap menu dalam satu struk)* | Keuntungan bersih tiap menu setelah seluruh biaya dan potongan diperhitungkan. | Memetakan keuntungan tiap menu di semua cara pesan (makan di tempat, bawa pulang, dan pesan antar online) agar evaluasi laba tetap akurat meski ada promo dan komisi aplikasi. | 
| `avg_hpp_per_unit` | `total_hpp_teoritis / qty_sold` | Rata-rata biaya bahan baku untuk satu cup atau satu botol menu. | Menentukan harga jual, batas diskon aman per menu, dan selisih biaya pembuatan per unit antara Jan-Jun dan Jul-Des. | 
| `gross_margin_pct` | `(gross_revenue - total_hpp_teoritis) / gross_revenue × 100%` | Persentase keuntungan kotor setelah dipotong biaya bahan baku saja, sebelum diskon dan biaya layanan pesan. | Memilih menu dengan keuntungan resep tertinggi (seperti Americano Ice sebesar 76,92%-78,05%) untuk diprioritaskan dalam penawaran saat harga bahan naik. | 
| `net_margin_pct` | `total_net_margin / gross_revenue × 100%` | Persentase keuntungan bersih yang tersisa dari setiap Rupiah penjualan kotor menu. | Acuan dashboard dan asisten AI BeskaBean untuk menyarankan penyesuaian harga atau pembatasan diskon pada layanan pesan antar online. | 

## 8. `ingredient_shrinkage_summary.csv`

Rekap shrinkage tahunan per bahan baku (produsen: `02_business_analytics_rag.ipynb`).

| Kolom | Tipe | Null | Rentang / Nilai | Keterangan | 
| ----- | ----- | ----- | ----- | ----- | 
| `ingredient_id` (PK, FK) | `object` | 0 | Contoh: ING01 .. ING10 | ID bahan baku. | 
| `ingredient_name` | `object` | 0 | Contoh: Espresso Blend Beska .. Botol 500ml | Nama bahan baku atau kemasan. | 
| `unit` | `object` | 0 | gram, ml, pcs | Satuan baku yang sudah dinormalisasi. | 
| `unit_cost` | `float64` | 0 | 19.00 s.d. 1,500.00 | Harga beli terbaru per unit (Rupiah). | 
| `shelf_life_days` | `int64` | 0 | 14 s.d. 365 | Umur simpan sejak diterima (hari). | 
| `physical_stock` | `float64` | 0 | 61.00 s.d. 28,930.00 | Stok fisik di gudang pada akhir periode. | 
| `reserved_stock` | `float64` | 0 | 1.00 s.d. 900.00 | Stok terkunci untuk pesanan PAID_RESERVED/PROCESSING. | 
| `reorder_point` | `float64` | 0 | 50.00 s.d. 32,600.00 | Ambang minimum untuk pesan ulang (ROP). | 
| `supplier_lead_time_days` | `int64` | 0 | 2 s.d. 5 | Waktu tunggu pemasok (hari). | 
| `available_stock` | `float64` | 0 | 60.00 s.d. 28,030.00 | physical_stock - reserved_stock. | 
| `stock_to_rop_ratio` | `float64` | 0 | 0.53 s.d. 1.20 | available_stock / reorder_point; < 1,0 berarti di bawah ROP. | 
| `total_deduct_cost` | `float64` | 0 | 3,640,500.00 s.d. 210,721,473.60 | Nilai pemakaian teoritis, DEDUCT (Rupiah). | 
| `total_opname_cost` | `float64` | 0 | 0.00 s.d. 2,234,489.52 | Kerugian selisih opname, OPNAME_DIFF (Rupiah). | 
| `total_waste_cost` | `float64` | 0 | 0.00 s.d. 6,029,179.20 | Kerugian limbah, WASTE (Rupiah). | 
| `total_shrinkage_cost` | `float64` | 0 | 0.00 s.d. 6,029,179.20 | total_waste_cost + total_opname_cost. | 
| `shrinkage_share_pct` | `float64` | 0 | 0.00 s.d. 52.90 | Porsi dari total shrinkage gerai (%). | 
| `ingredient_shrinkage_rate_pct` | `float64` | 0 | 0.00 s.d. 5.63 | total_shrinkage_cost / total_deduct_cost x 100. | 

### Penjelasan kolom berumus (`ingredient_shrinkage_summary.csv`)

Angka biaya di bawah ini dijumlahkan sepanjang 2025 dari catatan keluar-masuk stok (`inventory_logs_clean.csv`) untuk tiap bahan baku. 

| Kolom | Rumus | Fungsi | Kegunaan di BeskaBean POS | 
| ----- | ----- | ----- | ----- | 
| `available_stock` | `physical_stock - reserved_stock` | Sisa stok yang siap dipakai, di luar stok yang sedang terkunci untuk pesanan berstatus `PAID_RESERVED` dan `PROCESSING`. | Mencegah kasir menerima pesanan saat stok bahan sudah habis terpakai antrean lain (dihitung otomatis saat transaksi POS berlangsung). | 
| `stock_to_rop_ratio` | `available_stock / reorder_point` | Perbandingan stok siap pakai terhadap batas minimum pesan ulang; angka di bawah `1,0` menandakan stok perlu segera diisi. | Dasar peringatan pemesanan ulang ke pemasok dengan memperhitungkan waktu kirim (`supplier_lead_time_days`). | 
| `total_deduct_cost` | `SUM(abs(qty_change) × unit_cost_recorded)` pada catatan `DEDUCT` | Total nilai rupiah bahan baku yang seharusnya terpakai untuk seluruh pesanan selama setahun. | Angka pembanding untuk menilai apakah kerugian suatu bahan masih wajar terhadap volume pemakaiannya. | 
| `total_opname_cost` | `SUM(abs(qty_change) × unit_cost_recorded)` pada catatan `OPNAME_DIFF` | Nilai kerugian dari selisih stok saat pengecekan fisik mingguan (stock opname), biasanya akibat kelebihan takaran atau pemakaian yang tidak tercatat. | Menunjukkan bahan yang sering melebihi takaran resep (seperti Susu Creamy dan Gula Aren Cair) sebagai dasar evaluasi SOP barista. | 
| `total_waste_cost` | `SUM(abs(qty_change) × unit_cost_recorded)` pada catatan `WASTE` | Nilai kerugian dari bahan terbuang yang tercatat, seperti kalibrasi mesin kopi pagi, bahan kedaluwarsa, atau tumpah. | Memantau efisiensi operasional harian bar dan memastikan bahan berumur simpan pendek (`shelf_life_days`) digunakan lebih dulu. | 
| `total_shrinkage_cost` | `total_waste_cost + total_opname_cost` | Gabungan kerugian bahan terbuang dan selisih pengecekan stok untuk tiap bahan baku. | Mengukur total kebocoran biaya di luar resep yang membuat biaya bahan sebenarnya (HPP aktual) lebih tinggi daripada hitungan resep (HPP teoritis). | 
| `shrinkage_share_pct` | `total_shrinkage_cost / total kerugian stok seluruh gerai × 100%` | Porsi kerugian tiap bahan terhadap total kerugian stok seluruh gerai  | Menentukan prioritas perbaikan dari dampak rupiah terbesar; Espresso Blend (52,90%) dan Susu Creamy (31,57%) menyumbang sekian total kerugian. | 
| `ingredient_shrinkage_rate_pct` | `total_shrinkage_cost / total_deduct_cost × 100%` | Persentase kerugian bahan dibanding total nilai pemakaian normalnya. | Mendeteksi bahan dengan tingkat kebocoran tertinggi (Susu Creamy 5,63% dan Gula Aren Cair 4,21%) meski nilai rupiahnya di bawah Espresso Blend (2,86%). | 

## 9. `daily_hpp_features.csv`

Agregasi harian level outlet untuk *forecasting* volume/HPP & pemantauan *shrinkage* (produsen: `03_ml_data_understanding_prep.ipynb`). Kolom dibagi tegas menjadi **Key**, **Actual / Target (hari `t`)**, **Pre-Inference Feature (`X`, aman di *data stream*)**, dan **Temporal Split**.

| Kolom | Peran ML | Tipe | Null | Rentang / Nilai | Keterangan | 
| ----- | ----- | ----- | ----- | ----- | ----- | 
| `date` (PK) | Key | `object` | 0 | Contoh: 2025-01-01 .. 2025-12-31 | Tanggal agregasi harian. | 
| `order_count` | Target / Actual (y) | `int64` | 0 | 41 s.d. 107 | Pesanan COMPLETED per hari (target utama volume). | 
| `total_cups` | Actual (t) | `int64` | 0 | 70 s.d. 218 | Unit terjual per hari (cup 14oz dan botol 500ml). | 
| `bottle_500ml_qty` | Actual (t) | `int64` | 0 | 0 s.d. 32 | Botol 500ml (MN10) terjual per hari. | 
| `gross_revenue` | Actual (t) | `float64` | 0 | 1,819,000.00 s.d. 6,117,000.00 | Pendapatan sebelum diskon dan biaya kanal (Rupiah). | 
| `total_discount` | Actual (t) | `float64` | 0 | 0.00 s.d. 145,000.00 | Total diskon harian (Rupiah). | 
| `platform_commission` | Actual (t) | `float64` | 0 | 48,600.00 s.d. 413,600.00 | Total komisi platform harian (20% gross_revenue Online Delivery). | 
| `packaging_extra_cost` | Actual (t) | `float64` | 0 | 20,000.00 s.d. 78,500.00 | Total biaya kemasan tambahan harian (Takeaway Rp 1.000; Delivery Rp 1.500). | 
| `cancelled_count` | Actual (t) | `int64` | 0 | 0 s.d. 7 | Pesanan CANCELLED per hari. | 
| `cancel_rate` | Actual (t) | `float64` | 0 | 0.00 s.d. 14.58 | Pesanan batal terhadap pesanan masuk (%). | 
| `bottle_500ml_share` | Actual (t) | `float64` | 0 | 0.00 s.d. 18.60 | Porsi Botol 500ml dari unit terjual (%). | 
| `hpp_teoritis` | Actual (t) | `float64` | 0 | 566,448.80 s.d. 1,980,201.80 | HPP menurut resep dan harga satuan berlaku (Rupiah). | 
| `waste_cost` | Actual (t) | `float64` | 0 | 11,880.00 s.d. 98,418.00 | Biaya limbah: kalibrasi grinder, kedaluwarsa, tumpah (Rupiah). | 
| `opname_diff_cost` | Actual (t) | `float64` | 0 | 0.00 s.d. 71,702.52 | Biaya selisih stock opname mingguan, over-pouring (Rupiah). | 
| `variance_cost` | Actual (t) | `float64` | 0 | 11,880.00 s.d. 98,418.00 | waste_cost + opname_diff_cost. | 
| `hpp_aktual` | Target / Actual (y) | `float64` | 0 | 626,541.60 s.d. 1,995,697.10 | hpp_teoritis + variance_cost (target utama HPP). | 
| `shrinkage_pct` | Target Monitoring (y) | `float64` | 0 | 0.66 s.d. 13.17 | variance_cost / hpp_teoritis x 100. | 
| `shrinkage_alert_level` | Target Monitoring (y) | `object` | 0 | Normal (<=2.5%), Medium (2.5-3.5%), High (>3.5%) | Level peringatan dari shrinkage_pct. | 
| `net_margin_teoritis` | Actual (t) | `float64` | 0 | 1,113,551.20 s.d. 3,651,198.20 | Net margin harian sebelum variance (Rupiah). | 
| `net_margin_aktual` | Actual (t) | `float64` | 0 | 1,053,458.40 s.d. 3,635,702.90 | Net margin harian setelah waste dan selisih opname (Rupiah). | 
| `net_margin_aktual_pct` | Actual (t) | `float64` | 0 | 54.90 s.d. 64.84 | net_margin_aktual terhadap gross_revenue (%). | 
| `day_of_week` | Feature (X) | `int64` | 0 | 0 s.d. 6 | 0 = Senin, 6 = Minggu. | 
| `month` | Feature (X) | `int64` | 0 | 1 s.d. 12 | 1 = Januari, 12 = Desember. | 
| `is_weekend` | Feature (X) | `int64` | 0 | 0 s.d. 1 | 1 untuk Jumat-Minggu. | 
| `is_payday` | Feature (X) | `int64` | 0 | 0 s.d. 1 | 1 pada tanggal gajian (25 s.d. 5). | 
| `is_h2_inflation` | Feature (X) | `int64` | 0 | 0 s.d. 1 | 1 untuk Juli-Desember (rezim inflasi H2). | 
| `dow_sin` | Feature (X) | `float64` | 0 | \-0.97 s.d. 0.97 | Sinus day_of_week (encoding siklikal). | 
| `dow_cos` | Feature (X) | `float64` | 0 | \-0.90 s.d. 1.00 | Kosinus day_of_week (encoding siklikal). | 
| `month_sin` | Feature (X) | `float64` | 0 | \-1.00 s.d. 1.00 | Sinus month (encoding siklikal). | 
| `month_cos` | Feature (X) | `float64` | 0 | \-1.00 s.d. 1.00 | Kosinus month (encoding siklikal). | 
| `active_espresso_unit_cost` | Feature (X) | `float64` | 0 | 220.00 s.d. 233.20 | Harga aktif ING01 secara kausal (`<= t-1`; generalisasi drift inflasi). | 
| `active_creamy_milk_unit_cost` | Feature (X) | `float64` | 0 | 24.00 s.d. 25.20 | Harga aktif ING03 secara kausal (`<= t-1`; generalisasi drift inflasi). | 
| `lag_1d_orders` | Feature (X) | `float64` | 1 | 41.00 s.d. 107.00 | Order `t-1`; null di hari pertama. | 
| `lag_7d_orders` | Feature (X) | `float64` | 7 | 41.00 s.d. 107.00 | Order `t-7`; null di 7 hari pertama. | 
| `lag_14d_orders` | Feature (X) | `float64` | 14 | 41.00 s.d. 107.00 | Order `t-14` (justifikasi ACF); null di 14 hari pertama. | 
| `rolling_7d_orders` | Feature (X) | `float64` | 7 | 57.14 s.d. 83.43 | Rata-rata order 7 hari *shifted* `[t-7..t-1]`; null di 7 hari pertama. | 
| `rolling_7d_std_orders` | Feature (X) | `float64` | 7 | 6.02 s.d. 25.62 | Standar deviasi order 7 hari *shifted* `[t-7..t-1]`; null di 7 hari pertama. | 
| `rolling_14d_orders` | Feature (X) | `float64` | 14 | 58.14 s.d. 74.57 | Rata-rata order 14 hari *shifted* `[t-14..t-1]`; null di 14 hari pertama. | 
| `lag_1d_hpp_aktual` | Feature (X) | `float64` | 1 | 626,541.60 s.d. 1,995,697.10 | HPP aktual `t-1` (Rupiah); null di hari pertama. | 
| `lag_7d_hpp_aktual` | Feature (X) | `float64` | 7 | 626,541.60 s.d. 1,995,697.10 | HPP aktual `t-7` (Rupiah); null di 7 hari pertama. | 
| `rolling_7d_hpp_aktual` | Feature (X) | `float64` | 7 | 893,771.99 s.d. 1,440,807.11 | Rata-rata HPP aktual 7 hari *shifted* `[t-7..t-1]`; null di 7 hari pertama. | 
| `rolling_7d_shrinkage_pct` | Feature (X) | `float64` | 7 | 1.57 s.d. 5.76 | Rasio shrinkage 7 hari *shifted* `[t-7..t-1]` (%); null di 7 hari pertama. | 
| `dataset_split` | Split | `object` | 0 | train, val, test | Pembagian temporal: train (Jan-Sep), val (Okt-Nov), test (Des). | 

## 10. `daily_ingredient_demand_features.csv`

Panel harian penuh (`365 hari × 10 bahan baku = 3.650 baris`) untuk *forecasting* pemakaian bahan baku & optimasi *Reorder Point (ROP)* berbasis `supplier_lead_time_days` (produsen: `03_ml_data_understanding_prep.ipynb`).

| Kolom | Peran ML | Tipe | Null | Rentang / Nilai | Keterangan | 
| ----- | ----- | ----- | ----- | ----- | ----- | 
| `date` (PK komposit) | Key | `object` | 0 | Contoh: 2025-01-01 .. 2025-12-31 | Tanggal operasional (grid lengkap tanpa loncat hari). | 
| `ingredient_id` (PK komposit, FK) | Key / Cat X | `object` | 0 | Contoh: ING01 .. ING10 | ID bahan baku. | 
| `ingredient_name` | Metadata | `object` | 0 | Contoh: Espresso Blend Beska .. Botol 500ml | Nama bahan baku atau kemasan. | 
| `unit` | Metadata | `object` | 0 | gram, ml, pcs | Satuan baku bahan. | 
| `shelf_life_days` | Feature (X) | `int64` | 0 | 14 s.d. 365 | Umur simpan sejak diterima (hari). | 
| `reorder_point` | Feature (X) | `float64` | 0 | 50.00 s.d. 32,600.00 | Ambang minimum pesan ulang (ROP) eksisting. | 
| `supplier_lead_time_days` | Feature (X) | `int64` | 0 | 2 s.d. 5 | Waktu tunggu pemasok `L` (hari). | 
| `usage_qty` | Target / Actual (y) | `float64` | 0 | 0.00 s.d. 16,440.00 | Total pemakaian teoritis (`abs(DEDUCT)`) pada hari `t` (0 pada 3 hari ING10). | 
| `waste_qty` | Actual (t) | `float64` | 0 | 0.00 s.d. 3,000.00 | Total limbah (`abs(WASTE)`) pada hari `t`. | 
| `opname_diff_qty` | Actual (t) | `float64` | 0 | 0.00 s.d. 2,681.60 | Total selisih opname (`abs(OPNAME_DIFF)`) pada hari `t`. | 
| `total_outflow_qty` | Actual (t) | `float64` | 0 | 0.00 s.d. 16,440.00 | `usage_qty + waste_qty + opname_diff_qty` hari `t`. | 
| `usage_cost` | Actual (t) | `float64` | 0 | 0.00 s.d. 1,075,984.80 | Biaya pemakaian `DEDUCT` hari `t` (Rupiah). | 
| `target_next_1d_usage_qty` | Target Horizon (y) | `float64` | 10 | 0.00 s.d. 16,440.00 | Pemakaian bahan pada hari `t+1`; null di `2025-12-31` (10 SKU). | 
| `target_lead_time_usage_qty` | Target Horizon (y) | `float64` | 31 | 9.00 s.d. 31,500.00 | Total pemakaian `[t+1..t+L]` sesuai `supplier_lead_time_days`; null di `L` hari terakhir tiap SKU. | 
| `unit_cost_active` | Feature (X) | `float64` | 0 | 19.00 s.d. 1,500.00 | Harga satuan aktif kausal (`<= t-1`) per bahan baku (Rupiah). | 
| `day_of_week` | Feature (X) | `int64` | 0 | 0 s.d. 6 | 0 = Senin, 6 = Minggu. | 
| `month` | Feature (X) | `int64` | 0 | 1 s.d. 12 | 1 = Januari, 12 = Desember. | 
| `is_weekend` | Feature (X) | `int64` | 0 | 0 s.d. 1 | 1 untuk Jumat-Minggu. | 
| `is_payday` | Feature (X) | `int64` | 0 | 0 s.d. 1 | 1 pada tanggal gajian (25 s.d. 5). | 
| `is_h2_inflation` | Feature (X) | `int64` | 0 | 0 s.d. 1 | 1 untuk Juli-Desember (rezim inflasi H2). | 
| `dow_sin` | Feature (X) | `float64` | 0 | \-0.97 s.d. 0.97 | Sinus day_of_week. | 
| `dow_cos` | Feature (X) | `float64` | 0 | \-0.90 s.d. 1.00 | Kosinus day_of_week. | 
| `month_sin` | Feature (X) | `float64` | 0 | \-1.00 s.d. 1.00 | Sinus month. | 
| `month_cos` | Feature (X) | `float64` | 0 | \-1.00 s.d. 1.00 | Kosinus month. | 
| `lag_1d_usage_qty` | Feature (X) | `float64` | 10 | 0.00 s.d. 16,440.00 | Pemakaian bahan `t-1`; null di hari pertama (10 SKU). | 
| `lag_7d_usage_qty` | Feature (X) | `float64` | 70 | 0.00 s.d. 16,440.00 | Pemakaian bahan `t-7`; null di 7 hari pertama per SKU. | 
| `lag_14d_usage_qty` | Feature (X) | `float64` | 140 | 0.00 s.d. 16,440.00 | Pemakaian bahan `t-14`; null di 14 hari pertama per SKU. | 
| `rolling_7d_usage_mean` | Feature (X) | `float64` | 70 | 6.57 s.d. 10,362.86 | Rata-rata pemakaian 7 hari *shifted* `[t-7..t-1]`; null di 7 hari pertama per SKU. | 
| `rolling_7d_usage_std` | Feature (X) | `float64` | 70 | 2.38 s.d. 5,299.02 | Standar deviasi pemakaian 7 hari *shifted* `[t-7..t-1]`; null di 7 hari pertama per SKU. | 
| `rolling_14d_usage_mean` | Feature (X) | `float64` | 140 | 7.29 s.d. 9,582.86 | Rata-rata pemakaian 14 hari *shifted* `[t-14..t-1]`; null di 14 hari pertama per SKU. | 
| `rolling_7d_waste_qty` | Feature (X) | `float64` | 70 | 0.00 s.d. 8,500.00 | Total limbah 7 hari *shifted* `[t-7..t-1]`; null di 7 hari pertama per SKU. | 
| `days_since_last_restock` | Feature (X) | `float64` | 26 | 1.00 s.d. 7.00 | Selisih hari dari `RESTOCK` terakhir yang tercatat `< t`; null sebelum restock pertama tiap SKU. | 
| `dataset_split` | Split | `object` | 0 | train, val, test | Pembagian temporal: train (Jan-Sep), val (Okt-Nov), test (Des). | 
