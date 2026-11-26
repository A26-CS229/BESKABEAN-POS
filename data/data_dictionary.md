# Konteks Operasional & Kebijakan HPP Beskabean Coffee Roastery (2025)

Dokumen ini menjadi basis pengetahuan (*knowledge base*) untuk sistem RAG AI Beskabean Coffee Roastery dalam mengevaluasi efisiensi Harga Pokok Penjualan (HPP), margin kontribusi per kanal penjualan, pengendalian kebocoran bahan (*shrinkage*), dan optimasi pengadaan stok.

## 1. Struktur Komisi Kanal Penjualan & Biaya Kemasan
Setiap kanal transaksi memiliki beban biaya variabel tambahan di luar HPP bahan baku resep:

| Kanal (`order_channel`) | Komisi Platform | Biaya Kemasan Tambahan | Catatan Operasional |
| :--- | :---: | :---: | :--- |
| **Dine-in** | 0% | Rp 0 | Menggunakan Cup 14oz standar; margin kontribusi tertinggi. |
| **Takeaway** | 0% | Rp 1.000 / transaksi | Tambahan kantong *spunbond* / *cup holder* & sedotan berbungkus. |
| **Online Delivery** | 20% dari harga jual kotor | Rp 1.500 / transaksi | Tambahan *cable tie* segel aman & kantong pengiriman; tekanan margin terbesar bila dikombinasikan dengan promo diskon. |

## 2. Batas Toleransi Kebocoran Bahan (*Shrinkage*) & HPP
- **HPP Teoritis:** Total biaya pemakaian bahan baku sesuai takaran standar resep (`recipes.csv`) pada mutasi `DEDUCT`.
- **HPP Aktual:** `HPP Teoritis + Biaya WASTE + Biaya OPNAME_DIFF`.
- **Batas Toleransi Maksimal (`Waste + Stock Opname`):** **2,5% dari total HPP Teoritis**.
- **Aturan Eskalasi RAG AI:**
  - Jika rasio kebocoran berada di rentang **2,5% - 3,5%**, berikan peringatan *Medium Priority* untuk audit kalibrasi takaran (*jigger/scale*) barista pada bahan berisiko tinggi (`Susu Creamy` dan `Gula Aren Cair`) serta evaluasi efisiensi *dial-in* espresso pagi.
  - Jika rasio kebocoran melampaui **3,5%**, berikan peringatan *High Priority* untuk peninjauan ulang porsi pembelian susu (*dairy order sizing*) pada hari kerja guna menekan pembusukan (*spoilage*) dan pengetatan opname harian.

## 3. Profil Pemasok, MOQ, & Kebijakan Restock
Pembelian rutin dijadwalkan setiap **Senin dan Kamis pukul 07:15**, dengan mekanisme *Emergency Restock* pada **Sabtu/Minggu** jika stok fisik menyentuh batas kritis (`<= 65%` dari `reorder_point`) akibat lonjakan akhir pekan (+40%) atau periode gajian tanggal 25-5 (+20%).

| Kode | Nama Bahan | Satuan | Harga Aktif (Akhir 2025) | Umur Simpan | Reorder Point | Lead Time |
| :--- | :--- | :---: | :---: | :---: | :---: | :---: |
| ING01 | Espresso Blend Beska | gram | Rp 233.20 | 45 hari | 10,820 gram | 3 hari |
| ING02 | Susu UHT | ml | Rp 19.00 | 14 hari | 31,400 ml | 2 hari |
| ING03 | Susu Creamy | ml | Rp 25.20 | 14 hari | 32,600 ml | 2 hari |
| ING04 | Gula Aren Cair | ml | Rp 25.00 | 60 hari | 2,760 ml | 3 hari |
| ING05 | SKM | ml | Rp 28.00 | 30 hari | 4,600 ml | 2 hari |
| ING06 | Sirup Bolu Kojo | ml | Rp 45.00 | 60 hari | 1,010 ml | 4 hari |
| ING07 | Bubuk Keju | gram | Rp 95.00 | 90 hari | 690 gram | 4 hari |
| ING08 | Bubuk Matcha | gram | Rp 350.00 | 90 hari | 340 gram | 5 hari |
| ING09 | Cup 14oz | pcs | Rp 650.00 | 365 hari | 546 pcs | 3 hari |
| ING10 | Botol 500ml | pcs | Rp 1,500.00 | 365 hari | 50 pcs | 3 hari |

### Profil Pemasok & Minimum Order Quantity (MOQ)
1. **PT Nusantara Roaster Supply (Espresso Blend Beska - `ING01`):** Lead time 3 hari, MOQ 5.000 gram (5 kg). Mengalami penyesuaian harga pemasok sebesar **+6%** sejak **1 Juli 2025** (dari Rp 220/g menjadi Rp 233,20/g).
2. **CV Segar Dairy Mandiri (Susu UHT `ING02`, Susu Creamy `ING03`, SKM `ING05`):** Lead time 2 hari, MOQ 24.000 ml (2 karton) per SKU susu dan 5.000 ml untuk SKM. Harga `Susu Creamy` naik **+5%** sejak **1 Juli 2025** (dari Rp 24/ml menjadi Rp 25,20/ml).
3. **UD Aren & Sirup Lokal (Gula Aren Cair `ING04`, Sirup Bolu Kojo `ING06`):** Lead time 3-4 hari, MOQ 5.000 ml per varian.
4. **PT Flavora Powder Indonesia (Bubuk Keju `ING07`, Bubuk Matcha `ING08`):** Lead time 4-5 hari, MOQ 1.000 gram per varian.
5. **CV Kemas Prima (Cup 14oz `ING09`, Botol 500ml `ING10`):** Lead time 3 hari, MOQ 500 pcs untuk Cup 14oz dan 100 pcs untuk Botol 500ml.

## 4. SOP Manajemen Penyimpanan & FEFO (*First Expired First Out*)
1. **Pelabelan Batch Masuk:** Setiap pengiriman `RESTOCK` wajib ditempel label tanggal kedatangan dan tanggal kedaluwarsa (`Best Before`) berdasarkan `shelf_life_days`.
2. **Prioritas Bahan Umur Simpan Pendek (14 Hari):** `Susu UHT` dan `Susu Creamy` wajib disimpan pada chiller suhu 2°C-4°C dengan rotasi ketat FEFO. Batch dengan sisa umur simpan <= 3 hari diprioritaskan pada shift pagi.
3. **Penguncian Stok POS (*Stock Locking*):** Stok berstatus `reserved_stock` berasal dari pesanan `PAID_RESERVED` yang sudah dibayar tetapi belum diracik barista. Barista dan manajer gudang wajib menghitung ketersediaan bersih menggunakan rumus `available_stock = physical_stock - reserved_stock` sebelum melakukan pemesanan ulang.
4. **Pengendalian Over-Pouring:** Penggunaan `Susu Creamy` dan `Gula Aren Cair` wajib ditimbang menggunakan timbangan digital (toleransi maksimal +/- 2 ml per cup) untuk menekan selisih `OPNAME_DIFF` mingguan.

## 5. Panduan Rekomendasi Efisiensi untuk Stakeholder
- **Mitigasi Inflasi Semester 2:** Evaluasi ulang harga jual atau komposisi resep pada menu berbasis `Espresso Blend Beska` dan `Susu Creamy` (seperti *Spanish Latte*, *Kopi Beska Creamy*, dan *Kopi Beska Aren*) agar margin kotor tetap terjaga di atas 55% pada kanal Dine-in/Takeaway.
- **Optimasi Promo Online Delivery:** Hindari pemberian diskon nominal tinggi (Rp 7.000-Rp 10.000) secara bersamaan pada kanal `Online Delivery` yang sudah menanggung komisi 20%, dan arahkan promo gajian ke paket bundling atau botol `Kopi Susu Beska 500ml` di kanal Takeaway/Dine-in.
