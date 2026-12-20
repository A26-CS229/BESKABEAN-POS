# Panduan Singkat BESKABEAN-POS

Panduan harian untuk kasir, barista, pemilik cabang, dan pengembang BESKABEAN-POS Cabang UPN Veteran Jakarta.
https://youtu.be/09kEd3m6QuY 

## 1. Akun dan Navigasi

Buka aplikasi di peramban internet (seperti Chrome atau Safari), isi nama pengguna dan kata sandi, lalu tekan **Masuk ke Sistem**.

| Peran | Nama Pengguna | Kata Sandi | Menu Utama |
| :--- | :--- | :--- | :--- |
| **Kasir** | kasir | kasir123 | Kasir POS, Dashboard Operasional (tanpa angka modal dan untung) |
| **Owner / PIC** | owner | owner123 | Dashboard, Stok & Opname, Resep & HPP, Prediksi Restock, Asisten Operasional |
| **Developer** | developer | developer123 | Semua menu, termasuk pantauan model dan tombol Reset |

- Tombol **Pilih Akun Demo** hanya muncul pada versi uji coba. Jika kata sandi sudah diganti, minta akun aktif kepada pemilik atau pengembang.
- Selalu tekan **Keluar** di pojok kanan atas saat berganti shift.
- Di HP, tombol bawah berisi **Overview/Beranda**, **Kasir**, **Stok**, **Resep**, dan **Prediksi**. Untuk membuka **Asisten Operasional** di HP, ketuk tombol tiga garis di pojok kiri atas.
- Di laptop, menu samping kiri dapat diperkecil atau diperluas dan menampilkan ringkasan **Kesehatan Stok** di bagian bawah.

## 2. Kasir POS (Kasir dan Pengembang)

1. Cek pilihan **Kasir bertugas** di kiri atas.
2. Cari menu atau pilih kategori (**Semua**, **Signature**, **Classic**, **Non-Coffee**, **Snack**).
   - **Sisa 5 porsi atau kurang:** bahan menipis, kabari penanggung jawab.
   - **Maks. stok / Stok habis:** bahan tidak cukup untuk ditambah lagi.
3. Ketuk menu untuk masuk ke **Pesanan Aktif**. Di HP, buka keranjang lewat tombol **Lihat pesanan** di bawah.
4. Khusus minuman (bukan **Snack**), tekan **Takaran** atau **Ubah** jika pelanggan meminta penyesuaian:

| Pilihan | Opsi | Tambahan Harga |
| :--- | :--- | :--- |
| **Tingkat Gula** | Normal (100%), Half (50%), Less Sugar (25%), No Sugar (0%), Extra (125%) | Extra: +Rp 2.000 |
| **Takaran Kopi** | Normal (100%), Light (75%), Extra Shot (+50%) | Extra Shot: +Rp 5.000 |
| **Takaran Susu** | Normal (100%), Less (75%), Extra (125%) | Extra: +Rp 3.000 |
| **Takaran Es** | Normal Ice, Less Ice, No Ice | Gratis (tidak memotong stok) |

Untuk botol 500 mililiter, biaya tambahan menjadi dua kali lipat dan **Takaran Es** tidak ditampilkan.

5. Pilih tipe pesanan (**Dine In**, **Take Away**, atau **Delivery**), isi **Nama pelanggan / no. meja** bila perlu, lalu buka **Pemotongan bahan** jika ingin mengecek sisa stok.
6. Pilih pembayaran (**QRIS**, **Tunai**, atau **Transfer**). Untuk **Tunai**, pakai tombol cepat (**Pas**, **20rb**, **50rb**, **100rb**) atau ketik nominal di **Diterima** untuk melihat kembalian.
7. Tekan **Bayar**. Jika stok kurang, transaksi otomatis ditolak.
8. Pada jendela **Pembayaran diterima**, pilih kertas thermal **58 mm** atau **80 mm** lalu tekan **Cetak Struk**, tekan **Salin WA** untuk dikirim lewat WhatsApp, atau tekan **Pesanan Baru**.

## 3. Dashboard dan Transaksi

- **Kasir** hanya melihat peringatan stok, ringkasan pesanan selesai, menu siap jual, dan daftar transaksi.
- **Owner / PIC dan Pengembang** melihat tambahan **Total Penjualan**, **Laba Kotor**, **Modal Bahan**, **Perkiraan Otomatis Belanja Stok**, serta **Analitik Lengkap & Ringkasan Operasional** (pilihan **30 Hari**, **Bulan Ini**, **Tahun Ini**) yang mencakup jam ramai (08.00 sampai 21.00 WIB, akhir pekan Jumat sampai Minggu, gajian tanggal 25 sampai 5), cara pesan, menu terlaris, keuntungan menu, dan **Kebocoran Bahan** (aman maksimal 2,5%, cek takaran di atas 2,5% sampai 3,5%, prioritas tinggi di atas 3,5%).
- **Laba Kotor** adalah penjualan setelah diskon dikurangi modal bahan resep. **Untung Bersih** sudah memotong komisi pesan antar 20% dan tambahan kemasan (Rp 1.000 bawa pulang, Rp 1.500 pesan antar online), tetapi belum memotong sewa, listrik, gaji, dan bahan bocor. Lihat tombol **Cara Hitung & Catatan Data** di bawah Dashboard untuk rincian lengkap.

**Daftar Transaksi Terbaru** menampilkan maksimal 50 transaksi terakhir (filter status **Semua**, **Selesai**, **Proses**, **Dibatalkan**; cari nomor, menu, atau kasir; tampilkan 5, 15, atau 50 baris). Klik satu transaksi untuk **Cetak Ulang** atau **Salin WA**. Khusus **Kasir** dan **Pengembang**, tersedia **Selesaikan Pesanan** (untuk antrean proses) dan **Batalkan Transaksi** (alasan maksimal 200 huruf) dengan dampak stok:

| Status Awal | Dampak ke Stok Saat Dibatalkan |
| :--- | :--- |
| **Menunggu** | Tidak berubah |
| **Dibayar** | Bahan yang ditahan dilepas kembali |
| **Selesai** | Bahan yang terpotong otomatis dikembalikan |

## 4. Stok & Opname (Owner / PIC dan Pengembang)

Gunakan kartu saringan di atas (**Total Bahan**, **Stok Kritis**, **Stok Menipis**, **Stok Aman**) serta dua tab: **Daftar Stok** (cari dan pilih kategori Kopi, Susu, Pemanis, Perisa, Kemasan, Lainnya) dan **Riwayat Opname**.

- **Stok Masuk:** tekan **Stok Masuk**, isi jumlah barang datang (lebih dari nol), isi **Harga Beli Baru** jika harga berubah (modal diperbarui rata-rata tertimbang), lalu tekan **Tambahkan Stok**.
- **Opname (Cek Fisik):** tekan **Opname**, masukkan **Hasil Hitungan Fisik Riil** (tidak boleh minus), cek selisih (**Cocok**, **Susut**, **Lebih**), pilih alasan cepat atau ketik sendiri, lalu tekan **Simpan Penyesuaian**.
- **Bahan Rusak atau Tumpah:** belum ada tombol terpisah, jadi catat sementara lewat **Opname** dengan alasan sesuai (misalnya tumpah atau basi). Hubungi pengembang jika perlu pencatatan terpisah.
- **Tambah / Ubah / Hapus:** tekan **Tambah Bahan Baku** untuk data baru, ikon pensil untuk mengubah info (jumlah stok dikunci di sini), dan ikon tempat sampah untuk menghapus (ditolak jika masih dipakai resep atau riwayat).

Catatan: **Stok Kritis** di halaman **Stok & Opname** memakai batas 50% dari stok minimum, sedangkan banner merah **Kritis** di **Dashboard** memakai 65% dari batas aman pesan ulang.

## 5. Resep & HPP (Owner / PIC dan Pengembang)

- Pilih menu di kiri (bisa cari dan saring kategori) untuk melihat **Harga Jual**, **Total HPP Bahan**, **Laba Kotor / Cup**, sisa **Kapasitas** porsi, dan takaran per porsi di kanan.
- Tekan **Tambah Menu & Resep** atau **Edit Resep**. Setiap resep wajib punya minimal satu bahan, harga dan takaran lebih dari nol, serta tanpa bahan ganda. Perubahan langsung berlaku di Kasir POS.
- Tekan **Hapus** untuk menghapus menu dari daftar resep sekaligus kasir.

## 6. Prediksi Restock (Owner / PIC dan Pengembang)

Bagian atas menampilkan perkiraan akurasi model, tanggal acuan, serta tombol **Pemasok & MOQ** (atur pemasok, belanja minimum, kelipatan, siklus hari), **Perbarui**, **Salin Rekap PO**, dan **Monitoring ML** (khusus Pengembang).

- **Stok & Restock:** merangkum bahan **Pesan Darurat**, **Segera Masuk PO**, **Rutin / Aman**, dan **Estimasi Belanja PO**. Grafik **Permintaan** dan **Saldo Stok** memproyeksikan 14 hari ke depan (termasuk lonjakan akhir pekan dan tanggal gajian). Aktifkan **Hanya perlu dipesan** atau klik **Detail** pada baris bahan untuk melihat alasan jumlah order dan prediksi habis. Jadwal pengiriman rutin adalah **Senin dan Kamis pukul 07.15 WIB**; bahan segar seperti Susu UHT dan Susu Creamy (umur simpan 14 hari) bertanda **Anti-Basi** agar tidak kedaluwarsa.
- **Kapasitas Produksi:** menampilkan total porsi realistis, menu paling terbatas beserta bahan pembatasnya, modal produksi stok saat ini, dan tambahan porsi setelah belanja. Klik baris menu atau **Bahan** untuk rincian kesiapan tiap bahan.
- **Draft PO Pemasok:** mengelompokkan belanja ke lima pemasok bawaan: PT Nusantara Roaster Supply (kopi, kirim 3 hari), CV Segar Dairy Mandiri (susu, 2 hari), UD Aren & Sirup Lokal (gula aren dan sirup, 3 hari), PT Flavora Powder Indonesia (bubuk keju dan matcha, 4 hari), dan CV Kemas Prima (kemasan, 3 hari). Tekan **Salin PO** di tiap kartu untuk dikirim ke WhatsApp.

Jika muncul peringatan kuning **Menampilkan estimasi cadangan sementara**, tekan **Coba Lagi** beberapa saat kemudian; angka cadangan tetap bisa dipakai sementara.

## 7. Asisten Operasional (Owner / PIC dan Pengembang)

- Buka dari menu samping kiri di laptop, atau tombol tiga garis di kiri atas pada HP.
- Pilih **Topik cepat** atau ketik pertanyaan, tekan **Kirim**, lalu tekan **Salin** jika ingin membagikan jawabannya.
- Asisten hanya membaca data (tidak bisa mengubah stok atau transaksi), khusus menjawab topik kedai BeskaBean, dan dibatasi maksimal 10 pertanyaan per menit per akun.

## 8. Pengelola, Istilah, dan Solusi Cepat

### Utilitas Pengelola
- **Penjualan manual saat internet putus:** siapkan tabel penjualan (tanggal lengkap, menu, jumlah 1 sampai 999, cara pesan, cara bayar; maksimal 500 baris dan 1 MB) memakai contoh dari pengembang untuk diunggah agar stok ikut terpotong tanpa pencatatan ganda.
- **Reset (khusus Pengembang):** mengembalikan seluruh data uji coba ke awal. Jangan dipakai pada data penjualan asli.

### Arti Istilah Singkat
- **HPP:** modal bahan per satu porsi menu. **BOM:** daftar takaran resep per porsi.
- **ROP:** batas aman stok sebelum perlu pesan ulang. **MOQ:** jumlah belanja paling sedikit dari pemasok.
- **P50 / P90:** perkiraan pemakaian hari biasa (P50) dan batas atas saat sangat ramai (P90).
- **WMA:** rata-rata tertimbang saat harga beli baru masuk. **FEFO / Anti-Basi:** bahan lebih cepat basi dipakai dulu dan dibatasi ordernya.
- **WAPE:** ukuran melesetnya prediksi (semakin kecil, semakin akurat).

### Solusi Masalah Umum
- **Gagal masuk memakai kata sandi bawaan:** kata sandi kemungkinan sudah diganti; minta akun aktif ke pemilik atau pengembang.
- **Menu Kasir abu-abu:** bahan habis atau terpakai seluruhnya oleh isi keranjang; kurangi pesanan atau tambah stok.
- **Asisten tidak ada di bawah layar HP:** buka lewat tombol tiga garis di pojok kiri atas.
- **Gagal menghapus bahan atau menu:** masih dipakai resep atau riwayat; perbarui resep dulu.
- **Monitoring ML lama terbuka atau belum tersedia (Pengembang):** tunggu 30 sampai 60 detik atau buka di tab baru; jika tautan belum diatur, hubungi tim pengembang.
- **Asisten menolak atau meminta menunggu:** pastikan pertanyaan seputar BeskaBean dan tunggu sesuai hitungan detik batas 10 pertanyaan per menit.
