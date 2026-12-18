# 📖 Panduan Penggunaan BESKABEAN-POS (Staf & PIC Cabang)

Panduan singkat ini disusun untuk membantu **PIC Cabang / Owner (Bapak Anas)** dan **Kasir / Barista** mengoperasikan aplikasi **BESKABEAN-POS** sehari-hari di laptop maupun HP.

---

## 1. Login & Hak Akses Peran

Buka aplikasi di browser lalu masuk melalui halaman **`/login`**.

| Peran | Akun Demo Default | Menu yang Dapat Diakses |
| :--- | :--- | :--- |
| **Kasir / Barista** | `kasir` / `kasir123` | **Kasir POS** dan **Dashboard Overview** (ringkasan pesanan & alert stok operasional tanpa data HPP/margin sensitif). |
| **Owner / PIC Cabang** | `owner` / `owner123` | **Dashboard Analitik Lengkap** (omzet, HPP, laba bersih, shrinkage), **Stok & Opname**, **Resep & HPP**, **Prediksi AI**, dan **Asisten AI**. *(Tidak mengakses tab Kasir POS maupun Reset Demo).* |
| **Developer** | `developer` / `developer123` | **Akses Penuh** ke seluruh fitur termasuk Kasir POS dan Reset Data Simulasi. |

> [!TIP]
> Klik tombol **Keluar** di pojok kanan atas bilah navigasi saat berganti shift kasir.

---

## 2. Alur Transaksi Kasir POS (Peran: Kasir / Developer)

1. Buka tab **Kasir POS**.
2. Pilih menu yang dipesan pelanggan (bisa tambah jumlah langsung di keranjang).
3. Pilih **Kanal Pesanan** (`Dine In`, `Take Away`, atau `Online Delivery`) dan **Metode Pembayaran** (`Cash`, `QRIS`, atau `Transfer`).
4. Klik **Proses Pembayaran**.
5. Sistem otomatis:
   - Menyimpan pesanan ke database PostgreSQL.
   - **Memotong stok seluruh bahan baku** sesuai takaran resep (BOM) secara atomik.
   - Menampilkan peringatan jika stok bahan menyentuh batas menipis (`MENIPIS`/`HABIS`), atau **menolak pesanan** jika ada bahan baku yang tidak mencukupi.

---

## 3. Pengelolaan Stok: Restock, Stock Opname & Waste (Peran: Owner / Developer)

Buka tab **Stok & Opname**:

### A. Restock Bahan Masuk (dari Roastery Pusat Palembang / Pemasok Lokal)
1. Pilih bahan baku yang baru datang → klik **Restock**.
2. Masukkan **jumlah masuk** (wajib `> 0`), harga beli terbaru (opsional), dan catatan pengiriman.
3. Klik **Simpan** → stok fisik bertambah dan tercatat sebagai log `RESTOCK`.

### B. Stock Opname Harian / Mingguan
1. Hitung fisik bahan baku di bar/gudang.
2. Pilih bahan → klik **Stock Opname** → masukkan **kuantitas fisik aktual** dan catatan (misal *"Kalibrasi grinder pagi"*).
3. Sistem menghitung selisih (`fisik − sistem`) dan mencatatnya di log `OPNAME_DIFF` untuk memantau *shrinkage*.

### C. Pencatatan Waste (Rusak / Tumpah / Kedaluwarsa)
- Bahan yang rusak/tumpah dapat dicatat lewat endpoint `POST /api/v1/ingredients/:id/waste` (jumlah + alasan) agar pengurangan stok tercatat terpisah sebagai `WASTE` dan tidak mencemari data pemakaian penjualan.

---

## 4. Memantau Resep, HPP & Margin (Peran: Owner / Developer)

Buka tab **Resep & HPP**:
- Setiap menu menampilkan **HPP per unit**, **Harga Jual**, dan **Persentase Margin Kotor** yang dihitung otomatis dari harga bahan baku aktif.
- Untuk menambah/mengubah resep, pilih bahan baku dan masukkan takaran (`> 0`). Sistem menolak bahan duplikat atau takaran negatif/nol.

---

## 5. Membaca Prediksi Stok AI & Asisten AI (Peran: Owner / Developer)

### A. Tab Prediksi AI (`Forecast`)
- Menampilkan **estimasi hari stok habis**, **level urgensi** (`safe`, `warning`, `critical`), dan **saran kuantitas restock** yang sudah dibulatkan ke kelipatan MOQ pemasok (Palembang/lokal).
- Perhatikan **badge sumber prediksi**:
  - **Model ML / Hybrid AI:** berasal dari layanan model Machine Learning tim.
  - **Fallback Rumus Safety Stock:** muncul otomatis bila layanan ML sedang tidur/gangguan, sehingga rencana restock tetap bisa dipakai tanpa macet.
- Klik tombol **Refresh** untuk menarik perhitungan terbaru.

### B. Tab Asisten AI (`Chatbot`)
- Ketik pertanyaan operasional seputar BeskaBean atau klik tombol **Contoh Prompt** (misal *"Bahan apa yang sedang menipis?"*, *"Berapa rekomendasi restock ke Palembang?"*, atau *"Berapa HPP Kopi Susu Beska Creamy?"*).
- Jawaban selalu merujuk pada **data stok & HPP live dari database** (mode *read-only*, tidak bisa mengubah stok/transaksi).
- Pertanyaan di luar operasional BeskaBean (politik, olahraga, crypto, dll.) akan ditolak secara sopan oleh *guardrail*.

---

## 6. Impor Penjualan Cadangan (CSV)

Jika terjadi pencatatan manual saat internet mati, Owner/Developer dapat mengimpor rekap penjualan menggunakan template [orders-import-template.csv](../public/templates/orders-import-template.csv) dengan kolom:

```csv
date,menu_id,qty,channel,payment_method
2026-12-17,MN01,2,Dine-in,qris
```

Kirim file tersebut ke `POST /api/v1/orders/import` (multipart `file` atau JSON `{ "csv": "..." }`) dan sistem akan memproses pemotongan stok BOM per baris serta mengembalikan laporan baris sukses/gagal.
