# Data Dictionary BeskaBean

Data operasional BeskaBean Coffee Roastery, 1 Januari s.d. 31 Desember 2025: 9 file CSV, 140 kolom (Capstone Project A26-CS229).

## Daftar tabel

### Database produksi POS

| No  | File                                                     |   Baris | Kolom | Kunci                                             |
| --- | -------------------------------------------------------- | ------: | ----: | ------------------------------------------------- |
| 1   | [`ingredients_clean.csv`](#1-ingredients_cleancsv)       |      10 |    11 | PK: ingredient_id                                 |
| 2   | [`recipes_clean.csv`](#2-recipes_cleancsv)               |      37 |     6 | PK: recipe_id; FK: menu_id, ingredient_id         |
| 3   | [`orders_clean.csv`](#3-orders_cleancsv)                 |  25,139 |     9 | PK: order_id                                      |
| 4   | [`order_items_clean.csv`](#4-order_items_cleancsv)       |  37,048 |     9 | PK: item_id; FK: order_id, menu_id                |
| 5   | [`inventory_logs_clean.csv`](#5-inventory_logs_cleancsv) | 222,054 |    10 | PK: log_id; FK: ingredient_id, reference_order_id |

notes: `available_stock` dan `stock_to_rop_ratio` dihitung saat query.

### Data Science & AI

Tidak disimpan di database POS.

| No  | File                                                                     |  Baris | Kolom | Kunci                   |
| --- | ------------------------------------------------------------------------ | -----: | ----: | ----------------------- |
| 6   | [`orders_analytical.csv`](#6-orders_analyticalcsv)                       | 24,361 |    33 | PK: order_id            |
| 7   | [`daily_hpp_features.csv`](#7-daily_hpp_featurescsv)                     |    365 |    35 | PK: date                |
| 8   | [`menu_profitability.csv`](#8-menu_profitabilitycsv)                     |     20 |    10 | PK: (menu_id, semester) |
| 9   | [`ingredient_shrinkage_summary.csv`](#9-ingredient_shrinkage_summarycsv) |     10 |    17 | PK: ingredient_id       |

## Relasi antar tabel

- `orders_clean.order_id` (1) ke `order_items_clean.order_id` (N) dan `inventory_logs_clean.reference_order_id` (N)
- `order_items_clean.menu_id` (N) ke `recipes_clean.menu_id` (N) dan `menu_profitability.menu_id` (N)
- `ingredients_clean.ingredient_id` (1) ke `recipes_clean.ingredient_id` (N), `inventory_logs_clean.ingredient_id` (N), dan `ingredient_shrinkage_summary.ingredient_id` (1)

Seluruh tabel bebas duplikasi baris.

## 1. `ingredients_clean.csv`

Master bahan baku dan stok.

| Kolom                     | Tipe      | Null | Rentang / Nilai                             | Keterangan                                                   |
| ------------------------- | --------- | ---: | ------------------------------------------- | ------------------------------------------------------------ |
| `ingredient_id` (PK)      | `object`  |    0 | Contoh: ING01 .. ING10                      | ID bahan baku.                                               |
| `ingredient_name`         | `object`  |    0 | Contoh: Espresso Blend Beska .. Botol 500ml | Nama bahan baku atau kemasan.                                |
| `unit`                    | `object`  |    0 | gram, ml, pcs                               | Satuan baku yang sudah dinormalisasi.                        |
| `unit_cost`               | `float64` |    0 | 19.00 s.d. 1,500.00                         | Harga beli terbaru per unit (Rupiah).                        |
| `shelf_life_days`         | `int64`   |    0 | 14 s.d. 365                                 | Umur simpan sejak diterima (hari).                           |
| `physical_stock`          | `float64` |    0 | 61.00 s.d. 28,930.00                        | Stok fisik di gudang pada akhir periode.                     |
| `reserved_stock`          | `float64` |    0 | 1.00 s.d. 900.00                            | Stok terkunci untuk pesanan PAID_RESERVED/PROCESSING.        |
| `reorder_point`           | `float64` |    0 | 50.00 s.d. 32,600.00                        | Ambang minimum untuk pesan ulang (ROP).                      |
| `supplier_lead_time_days` | `int64`   |    0 | 2 s.d. 5                                    | Waktu tunggu pemasok (hari).                                 |
| `available_stock`         | `float64` |    0 | 60.00 s.d. 28,030.00                        | physical_stock - reserved_stock.                             |
| `stock_to_rop_ratio`      | `float64` |    0 | 0.53 s.d. 1.20                              | available_stock / reorder_point; < 1,0 berarti di bawah ROP. |

## 2. `recipes_clean.csv`

Bill of Materials (BOM): takaran bahan per menu, untuk 10 menu.

| Kolom                | Tipe      | Null | Rentang / Nilai          | Keterangan                                        |
| -------------------- | --------- | ---: | ------------------------ | ------------------------------------------------- |
| `recipe_id` (PK)     | `object`  |    0 | Contoh: RCP001 .. RCP037 | ID baris resep.                                   |
| `menu_id` (FK)       | `object`  |    0 | Contoh: MN01 .. MN10     | ID menu.                                          |
| `ingredient_id` (FK) | `object`  |    0 | Contoh: ING01 .. ING10   | ID bahan baku.                                    |
| `qty_required`       | `float64` |    0 | 1.00 s.d. 300.00         | Takaran per 1 unit menu.                          |
| `unit`               | `object`  |    0 | gram, ml, pcs            | Satuan baku yang sudah dinormalisasi.             |
| `is_unit_normalized` | `bool`    |    0 | True (2), False (35)     | Audit: satuan awal dikonversi (misal kg ke gram). |

## 3. `orders_clean.csv`

Semua transaksi POS, semua status.

| Kolom                  | Tipe      | Null | Rentang / Nilai                                          | Keterangan                             |
| ---------------------- | --------- | ---: | -------------------------------------------------------- | -------------------------------------- |
| `order_id` (PK)        | `object`  |    0 | Contoh: ORD000001 .. ORD025139                           | ID pesanan.                            |
| `created_at`           | `object`  |    0 | Contoh: 2025-01-01 08:03:24 .. 2025-12-31 21:44:00       | Waktu pesanan dibuat.                  |
| `paid_at`              | `object`  |    3 | Contoh: 2025-01-01 08:05:26 .. 2025-12-31 21:42:37       | Waktu pembayaran dikonfirmasi.         |
| `processed_at`         | `object`  |  774 | Contoh: 2025-01-01 08:09:32 .. 2025-12-31 21:35:32       | Waktu barista mulai meracik.           |
| `completed_at`         | `object`  |  778 | Contoh: 2025-01-01 08:17:17 .. 2025-12-31 21:52:23       | Waktu pesanan diserahkan.              |
| `status`               | `object`  |    0 | COMPLETED, CANCELLED, PROCESSING, PAID_RESERVED, PENDING | Status akhir pesanan.                  |
| `order_channel`        | `object`  |    0 | Takeaway, Online Delivery, Dine-in                       | Kanal pemesanan.                       |
| `discount_amount`      | `float64` |    0 | 0.00 s.d. 10,000.00                                      | Diskon (Rupiah); nilai kosong diisi 0. |
| `discount_was_missing` | `bool`    |    0 | True (754), False (24385)                                | Audit: diskon awalnya kosong.          |

## 4. `order_items_clean.csv`

Item per transaksi.

| Kolom                  | Tipe      | Null | Rentang / Nilai                            | Keterangan                                            |
| ---------------------- | --------- | ---: | ------------------------------------------ | ----------------------------------------------------- |
| `item_id` (PK)         | `object`  |    0 | Contoh: ITM0000001 .. ITM0037048           | ID baris item.                                        |
| `order_id` (FK)        | `object`  |    0 | Contoh: ORD000001 .. ORD025139             | ID pesanan.                                           |
| `menu_id` (FK)         | `object`  |    0 | Contoh: MN08 .. MN10                       | ID menu.                                              |
| `menu_name_raw`        | `object`  |    0 | Contoh: Arenicano .. Kopi Susu Beska 500ml | Nama menu mentah dari POS, termasuk variasi dan typo. |
| `qty`                  | `int64`   |    0 | 1 s.d. 3                                   | Jumlah unit.                                          |
| `unit_price`           | `float64` |    0 | 21,000.00 s.d. 50,000.00                   | Harga jual per unit (Rupiah).                         |
| `subtotal`             | `float64` |    0 | 21,000.00 s.d. 150,000.00                  | qty x unit_price (Rupiah).                            |
| `menu_name`            | `object`  |    0 | Contoh: Arenicano .. Kopi Susu Beska 500ml | Nama menu standar (10 nama).                          |
| `is_qty_outlier_fixed` | `bool`    |    0 | True (3), False (37045)                    | Audit: kuantitas ekstrem diperbaiki.                  |

## 5. `inventory_logs_clean.csv`

Riwayat mutasi stok.

| Kolom                               | Tipe      |  Null | Rentang / Nilai                                                                                                 | Keterangan                                                                             |
| ----------------------------------- | --------- | ----: | --------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| `log_id` (PK)                       | `object`  |     0 | Contoh: LOG0000001 .. LOG0221996                                                                                | ID log mutasi.                                                                         |
| `ingredient_id` (FK)                | `object`  |     0 | Contoh: ING01 .. ING09                                                                                          | ID bahan baku.                                                                         |
| `mutation_type`                     | `object`  |     0 | WASTE, RESERVE, DEDUCT, RELEASE_RESERVE, RESTOCK, OPNAME_DIFF                                                   | Jenis mutasi stok.                                                                     |
| `qty_change`                        | `float64` |     0 | -3,000.00 s.d. 41,420.00                                                                                        | Perubahan stok: positif untuk RESTOCK/RESERVE, negatif untuk DEDUCT/WASTE/OPNAME_DIFF. |
| `unit_cost_recorded`                | `float64` |     0 | 19.00 s.d. 1,500.00                                                                                             | Harga satuan saat mutasi, termasuk inflasi H2.                                         |
| `reference_order_id` (FK, nullable) | `object`  | 1,700 | Contoh: ORD000001 .. ORD025124                                                                                  | Pesanan terkait; null untuk WASTE, RESTOCK, OPNAME_DIFF.                               |
| `notes`                             | `object`  |     0 | Contoh: Morning espresso grinder dial-in calibration waste .. Physical stock deducted during barista processing | Catatan penyebab mutasi.                                                               |
| `timestamp`                         | `object`  |     0 | Contoh: 2025-01-01 07:50:00 .. 2025-12-31 21:46:06                                                              | Waktu mutasi.                                                                          |
| `is_cost_outlier_fixed`             | `bool`    |     0 | True (3), False (222051)                                                                                        | Audit: anomali harga satuan dikoreksi.                                                 |
| `is_qty_imputed`                    | `bool`    |     0 | True (2734), False (219320)                                                                                     | Audit: kuantitas kosong diisi dari resep/log.                                          |

## 6. `orders_analytical.csv`

Satu baris per pesanan COMPLETED, dengan HPP, margin, durasi layanan, dan fitur waktu.

| Kolom                  | Tipe      | Null | Rentang / Nilai                                                | Keterangan                                                                    |
| ---------------------- | --------- | ---: | -------------------------------------------------------------- | ----------------------------------------------------------------------------- |
| `order_id` (PK)        | `object`  |    0 | Contoh: ORD000001 .. ORD025124                                 | ID pesanan.                                                                   |
| `created_at`           | `object`  |    0 | Contoh: 2025-01-01 08:03:24 .. 2025-12-31 21:40:09             | Waktu pesanan dibuat.                                                         |
| `paid_at`              | `object`  |    0 | Contoh: 2025-01-01 08:05:26 .. 2025-12-31 21:42:16             | Waktu pembayaran dikonfirmasi.                                                |
| `processed_at`         | `object`  |    0 | Contoh: 2025-01-01 08:09:32 .. 2025-12-31 21:46:06             | Waktu barista mulai meracik.                                                  |
| `completed_at`         | `object`  |    0 | Contoh: 2025-01-01 08:17:17 .. 2025-12-31 21:52:23             | Waktu pesanan diserahkan.                                                     |
| `status`               | `object`  |    0 | COMPLETED                                                      | Status pesanan; tabel ini hanya memuat COMPLETED.                             |
| `order_channel`        | `object`  |    0 | Takeaway, Online Delivery, Dine-in                             | Kanal pemesanan.                                                              |
| `discount_amount`      | `float64` |    0 | 0.00 s.d. 10,000.00                                            | Diskon (Rupiah); nilai kosong diisi 0.                                        |
| `discount_was_missing` | `bool`    |    0 | True (735), False (23626)                                      | Audit: diskon awalnya kosong.                                                 |
| `gross_revenue`        | `float64` |    0 | 21,000.00 s.d. 255,000.00                                      | Pendapatan sebelum diskon dan biaya kanal (Rupiah).                           |
| `total_qty`            | `int64`   |    0 | 1 s.d. 8                                                       | Jumlah unit dalam pesanan.                                                    |
| `distinct_menus`       | `int64`   |    0 | 1 s.d. 3                                                       | Jumlah menu berbeda dalam pesanan.                                            |
| `bottle_500ml_qty`     | `int64`   |    0 | 0 s.d. 3                                                       | Jumlah Botol 500ml (MN10) dalam pesanan.                                      |
| `has_bottle_500ml`     | `int64`   |    0 | 0 s.d. 1                                                       | 1 jika pesanan memuat Botol 500ml.                                            |
| `hpp_teoritis`         | `float64` |    0 | 4,610.00 s.d. 88,715.00                                        | HPP menurut resep dan harga satuan berlaku (Rupiah).                          |
| `net_revenue`          | `float64` |    0 | 11,000.00 s.d. 255,000.00                                      | gross_revenue - discount_amount.                                              |
| `platform_commission`  | `float64` |    0 | 0.00 s.d. 50,400.00                                            | Komisi 20% dari gross_revenue untuk Online Delivery; kanal lain 0.            |
| `packaging_extra_cost` | `float64` |    0 | 0.00 s.d. 1,500.00                                             | Kemasan tambahan (Takeaway Rp 1.000; Online Delivery Rp 1.500; Dine-in Rp 0). |
| `gross_margin`         | `float64` |    0 | 5,652.40 s.d. 166,285.00                                       | net_revenue - hpp_teoritis.                                                   |
| `gross_margin_pct`     | `float64` |    0 | 26.04 s.d. 78.05                                               | Margin kotor terhadap gross_revenue (%).                                      |
| `net_margin`           | `float64` |    0 | -47.60 s.d. 166,285.00                                         | Margin setelah diskon, komisi, kemasan, dan HPP teoritis (Rupiah).            |
| `net_margin_pct`       | `float64` |    0 | -0.23 s.d. 78.05                                               | Net margin terhadap gross_revenue (%).                                        |
| `order_date`           | `object`  |    0 | Contoh: 2025-01-01 .. 2025-12-31                               | Tanggal pesanan.                                                              |
| `day_of_week`          | `int64`   |    0 | 0 s.d. 6                                                       | 0 = Senin, 6 = Minggu.                                                        |
| `day_name`             | `object`  |    0 | Wednesday, Thursday, Friday, Saturday, Sunday, Monday, Tuesday | Nama hari (Inggris).                                                          |
| `hour`                 | `int64`   |    0 | 8 s.d. 21                                                      | Jam pesanan dibuat (WIB).                                                     |
| `month`                | `int64`   |    0 | 1 s.d. 12                                                      | 1 = Januari, 12 = Desember.                                                   |
| `is_weekend`           | `int64`   |    0 | 0 s.d. 1                                                       | 1 untuk Jumat-Minggu.                                                         |
| `is_payday`            | `int64`   |    0 | 0 s.d. 1                                                       | 1 pada tanggal gajian (akhir/awal bulan).                                     |
| `is_h2_inflation`      | `int64`   |    0 | 0 s.d. 1                                                       | 1 untuk Juli-Desember (inflasi bahan baku).                                   |
| `has_promo_discount`   | `int64`   |    0 | 0 s.d. 1                                                       | 1 jika discount_amount > 0.                                                   |
| `wait_duration_min`    | `float64` |    0 | 1.00 s.d. 4.98                                                 | Dari pembayaran sampai mulai diracik (menit).                                 |
| `prep_duration_min`    | `float64` |    0 | 2.00 s.d. 7.98                                                 | Dari mulai diracik sampai selesai (menit).                                    |

## 7. `daily_hpp_features.csv`

Agregasi harian untuk pemantauan HPP dan forecasting.

| Kolom                      | Tipe      | Null | Rentang / Nilai                                  | Keterangan                                                                                                      |
| -------------------------- | --------- | ---: | ------------------------------------------------ | --------------------------------------------------------------------------------------------------------------- |
| `date` (PK)                | `object`  |    0 | Contoh: 2025-01-01 .. 2025-12-31                 | Tanggal agregasi.                                                                                               |
| `order_count`              | `int64`   |    0 | 41 s.d. 107                                      | Pesanan COMPLETED per hari.                                                                                     |
| `total_cups`               | `int64`   |    0 | 70 s.d. 218                                      | Unit terjual per hari (cup 14oz dan botol 500ml).                                                               |
| `bottle_500ml_qty`         | `int64`   |    0 | 0 s.d. 32                                        | Botol 500ml (MN10) terjual per hari.                                                                            |
| `gross_revenue`            | `float64` |    0 | 1,819,000.00 s.d. 6,117,000.00                   | Pendapatan sebelum diskon dan biaya kanal (Rupiah).                                                             |
| `total_discount`           | `float64` |    0 | 0.00 s.d. 145,000.00                             | Total diskon harian (Rupiah).                                                                                   |
| `platform_commission`      | `float64` |    0 | 48,600.00 s.d. 413,600.00                        | Total komisi platform harian (20% dari gross_revenue pesanan Online Delivery, Rupiah).                          |
| `packaging_extra_cost`     | `float64` |    0 | 20,000.00 s.d. 78,500.00                         | Total biaya kemasan tambahan harian (per transaksi: Takeaway Rp 1.000; Online Delivery Rp 1.500; Dine-in Rp 0). |
| `cancelled_count`          | `int64`   |    0 | 0 s.d. 7                                         | Pesanan CANCELLED per hari.                                                                                     |
| `cancel_rate`              | `float64` |    0 | 0.00 s.d. 14.58                                  | Pesanan batal terhadap pesanan masuk (%).                                                                       |
| `bottle_500ml_share`       | `float64` |    0 | 0.00 s.d. 18.60                                  | Porsi Botol 500ml dari unit terjual (%).                                                                        |
| `hpp_teoritis`             | `float64` |    0 | 566,448.80 s.d. 1,980,201.80                     | HPP menurut resep dan harga satuan berlaku (Rupiah).                                                            |
| `waste_cost`               | `float64` |    0 | 11,880.00 s.d. 98,418.00                         | Biaya limbah: kalibrasi grinder, kedaluwarsa, tumpah (Rupiah).                                                  |
| `opname_diff_cost`         | `float64` |    0 | 0.00 s.d. 71,702.52                              | Biaya selisih stock opname mingguan, over-pouring (Rupiah).                                                     |
| `variance_cost`            | `float64` |    0 | 11,880.00 s.d. 98,418.00                         | waste_cost + opname_diff_cost.                                                                                  |
| `hpp_aktual`               | `float64` |    0 | 626,541.60 s.d. 1,995,697.10                     | hpp_teoritis + variance_cost.                                                                                   |
| `shrinkage_pct`            | `float64` |    0 | 0.66 s.d. 13.17                                  | variance_cost / hpp_teoritis x 100.                                                                             |
| `shrinkage_alert_level`    | `object`  |    0 | Normal (<=2.5%), High (>3.5%), Medium (2.5-3.5%) | Level peringatan dari shrinkage_pct.                                                                            |
| `net_margin_teoritis`      | `float64` |    0 | 1,113,551.20 s.d. 3,651,198.20                   | Net margin harian sebelum variance (Rupiah).                                                                    |
| `net_margin_aktual`        | `float64` |    0 | 1,053,458.40 s.d. 3,635,702.90                   | Net margin harian setelah waste dan selisih opname (Rupiah).                                                    |
| `net_margin_aktual_pct`    | `float64` |    0 | 54.90 s.d. 64.84                                 | net_margin_aktual terhadap gross_revenue (%).                                                                   |
| `day_of_week`              | `int64`   |    0 | 0 s.d. 6                                         | 0 = Senin, 6 = Minggu.                                                                                          |
| `month`                    | `int64`   |    0 | 1 s.d. 12                                        | 1 = Januari, 12 = Desember.                                                                                     |
| `is_weekend`               | `int64`   |    0 | 0 s.d. 1                                         | 1 untuk Jumat-Minggu.                                                                                           |
| `is_payday`                | `int64`   |    0 | 0 s.d. 1                                         | 1 pada tanggal gajian (akhir/awal bulan).                                                                       |
| `is_h2_inflation`          | `int64`   |    0 | 0 s.d. 1                                         | 1 untuk Juli-Desember (inflasi bahan baku).                                                                     |
| `dow_sin`                  | `float64` |    0 | -0.97 s.d. 0.97                                  | Sinus day_of_week.                                                                                              |
| `dow_cos`                  | `float64` |    0 | -0.90 s.d. 1.00                                  | Kosinus day_of_week.                                                                                            |
| `month_sin`                | `float64` |    0 | -1.00 s.d. 1.00                                  | Sinus month.                                                                                                    |
| `month_cos`                | `float64` |    0 | -1.00 s.d. 1.00                                  | Kosinus month.                                                                                                  |
| `lag_1d_orders`            | `float64` |    1 | 41.00 s.d. 107.00                                | Order t-1; null di hari pertama.                                                                                |
| `lag_7d_orders`            | `float64` |    7 | 41.00 s.d. 107.00                                | Order t-7; null di 7 hari pertama.                                                                              |
| `rolling_7d_orders`        | `float64` |    6 | 57.14 s.d. 83.43                                 | Rata-rata order 7 hari; null di 6 hari pertama.                                                                 |
| `rolling_7d_hpp_aktual`    | `float64` |    6 | 893,771.99 s.d. 1,440,807.11                     | Rata-rata HPP aktual 7 hari (Rupiah); null di 6 hari pertama.                                                   |
| `rolling_7d_shrinkage_pct` | `float64` |    6 | 1.57 s.d. 5.76                                   | Rata-rata shrinkage 7 hari (%); null di 6 hari pertama.                                                         |

## 8. `menu_profitability.csv`

Profitabilitas per menu, H1 dibanding H2.

| Kolom                    | Tipe      | Null | Rentang / Nilai                                  | Keterangan                                          |
| ------------------------ | --------- | ---: | ------------------------------------------------ | --------------------------------------------------- |
| `menu_id` (PK komposit)  | `object`  |    0 | Contoh: MN01 .. MN10                             | ID menu.                                            |
| `menu_name`              | `object`  |    0 | Contoh: Kopi Susu Beska .. Kopi Susu Beska 500ml | Nama menu standar (10 nama).                        |
| `semester` (PK komposit) | `object`  |    0 | H1 (Jan-Jun), H2 (Jul-Des)                       | Semester evaluasi; inflasi terjadi di H2.           |
| `qty_sold`               | `int64`   |    0 | 1,377 s.d. 4,343                                 | Unit terjual per semester.                          |
| `gross_revenue`          | `float64` |    0 | 33,852,000.00 s.d. 104,232,000.00                | Pendapatan sebelum diskon dan biaya kanal (Rupiah). |
| `total_hpp_teoritis`     | `float64` |    0 | 8,457,050.00 s.d. 37,402,232.00                  | Total HPP teoritis (Rupiah).                        |
| `total_net_margin`       | `float64` |    0 | 20,469,834.99 s.d. 64,191,647.64                 | Total net margin (Rupiah).                          |
| `avg_hpp_per_unit`       | `float64` |    0 | 4,610.00 s.d. 18,814.00                          | Rata-rata HPP teoritis per unit (Rupiah).           |
| `gross_margin_pct`       | `float64` |    0 | 62.37 s.d. 78.05                                 | Margin kotor terhadap gross_revenue (%).            |
| `net_margin_pct`         | `float64` |    0 | 55.46 s.d. 69.83                                 | Net margin terhadap gross_revenue (%).              |

## 9. `ingredient_shrinkage_summary.csv`

Rekap shrinkage tahunan per bahan baku.

| Kolom                           | Tipe      | Null | Rentang / Nilai                             | Keterangan                                                   |
| ------------------------------- | --------- | ---: | ------------------------------------------- | ------------------------------------------------------------ |
| `ingredient_id` (PK, FK)        | `object`  |    0 | Contoh: ING01 .. ING10                      | ID bahan baku.                                               |
| `ingredient_name`               | `object`  |    0 | Contoh: Espresso Blend Beska .. Botol 500ml | Nama bahan baku atau kemasan.                                |
| `unit`                          | `object`  |    0 | gram, ml, pcs                               | Satuan baku yang sudah dinormalisasi.                        |
| `unit_cost`                     | `float64` |    0 | 19.00 s.d. 1,500.00                         | Harga beli terbaru per unit (Rupiah).                        |
| `shelf_life_days`               | `int64`   |    0 | 14 s.d. 365                                 | Umur simpan sejak diterima (hari).                           |
| `physical_stock`                | `float64` |    0 | 61.00 s.d. 28,930.00                        | Stok fisik di gudang pada akhir periode.                     |
| `reserved_stock`                | `float64` |    0 | 1.00 s.d. 900.00                            | Stok terkunci untuk pesanan PAID_RESERVED/PROCESSING.        |
| `reorder_point`                 | `float64` |    0 | 50.00 s.d. 32,600.00                        | Ambang minimum untuk pesan ulang (ROP).                      |
| `supplier_lead_time_days`       | `int64`   |    0 | 2 s.d. 5                                    | Waktu tunggu pemasok (hari).                                 |
| `available_stock`               | `float64` |    0 | 60.00 s.d. 28,030.00                        | physical_stock - reserved_stock.                             |
| `stock_to_rop_ratio`            | `float64` |    0 | 0.53 s.d. 1.20                              | available_stock / reorder_point; < 1,0 berarti di bawah ROP. |
| `total_deduct_cost`             | `float64` |    0 | 3,640,500.00 s.d. 210,721,473.60            | Nilai pemakaian teoritis, DEDUCT (Rupiah).                   |
| `total_opname_cost`             | `float64` |    0 | 0.00 s.d. 2,234,489.52                      | Kerugian selisih opname, OPNAME_DIFF (Rupiah).               |
| `total_waste_cost`              | `float64` |    0 | 0.00 s.d. 6,029,179.20                      | Kerugian limbah, WASTE (Rupiah).                             |
| `total_shrinkage_cost`          | `float64` |    0 | 0.00 s.d. 6,029,179.20                      | total_waste_cost + total_opname_cost.                        |
| `shrinkage_share_pct`           | `float64` |    0 | 0.00 s.d. 52.90                             | Porsi dari total shrinkage gerai (%).                        |
| `ingredient_shrinkage_rate_pct` | `float64` |    0 | 0.00 s.d. 5.63                              | total_shrinkage_cost / total_deduct_cost x 100.              |
