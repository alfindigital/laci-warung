# Laci Warung

Kasir kecil buat warung, gerobak kopi, dan penjual takjil. Catat jualan, utang, uang laci, dan **untung harian yang jujur**. Tanpa akun, tanpa iklan, jalan tanpa internet.

**Coba langsung:** https://laci-warung.pages.dev

Ketuk **Coba contoh** kalau mau lihat warung karangan dulu. Contoh disimpan terpisah, jadi datamu tidak tersentuh.

## Yang bisa dilakukan

- **Jual.** Ketuk menu, bayar tunai, QRIS, transfer, atau utang. Bisa buka beberapa pesanan sekaligus (Meja 3, Bu Rina). Struk bisa disalin, dikirim lewat WhatsApp, atau dicetak di kertas 58 mm.
- **Menu.** Nama, harga, modal per porsi, kategori, tandai habis, arsip.
- **Laci.** Buka laci dengan uang awal, tutup dengan hitung uang. Keluar hasilnya: pas, kurang, atau lebih, lengkap dengan rinciannya.
- **Belanja.** Catat belanja bahan dan biaya.
- **Utang.** Siapa utang berapa, cicilan, dan pesan pengingat yang sopan.
- **Laporan.** Omzet, diskon, cara bayar, barang laris, modal, biaya, laba, utang baru.
- **Layar menu** buat dipajang, dan **lembar gerobak** satu kertas A4 untuk diisi tangan.
- **Data.** Cadangan, pulihkan, dan CSV untuk Excel atau Sheets.

## Aturan hitung yang perlu kamu tahu

**Uang.** Selalu Rupiah bulat. Tidak ada pecahan.

**Catatan tidak diubah dan tidak dihapus.** Yang salah hanya bisa **dibatalkan** dengan alasan. Catatan aslinya tetap ada. Harga menu yang kamu ganti tidak mengubah penjualan lama.

**Pembatalan dicatat pada hari kamu membatalkan.** Kalau hari ini kamu batalkan penjualan kemarin, laporan kemarin tetap sama. Hari ini yang berkurang, jadi angkanya bisa minus. Aturan ini berlaku di laporan, laci, utang, dan CSV. Di CSV muncul baris pembalik dengan angka minus.

**Pembayaran utang yang salah catat dibatalkan lebih dulu, baru struknya.** Kalau struknya dibatalkan duluan, uang pembayarannya langsung tercatat dikembalikan. Sesudah itu semua pembayaran pelanggan itu yang lebih lama tidak bisa dibatalkan lagi, supaya uang yang sama tidak dibalik dua kali.

**Batal penjualan yang sudah dibayar.** Aplikasi menyebut jumlah uang yang harus kamu kembalikan. Kamu pilih: dari laci, atau bukan dari laci.

**Batal penjualan utang yang sudah dicicil.** Utang dari struk itu dihapus. Kalau pelanggan jadi kelebihan bayar, kelebihannya harus dikembalikan, ditambah uang mukanya. Utang tidak pernah jadi minus.

**Belanja bahan dan biaya itu beda.**

- *Belanja bahan* (beras, teh, gula): uang berkurang, laba tidak. Harganya sudah dihitung lewat modal per porsi.
- *Biaya* (gas, sewa, upah): mengurangi laba.

**Dua cara hitung laba** (pilih di menu Data):

- *Modal per porsi* (bawaan): omzet, dikurangi modal barang terjual, dikurangi biaya.
- *Cara kas*: omzet, dikurangi semua belanja bahan, dikurangi biaya. Cocok kalau kamu tidak mengisi modal per porsi.

Tidak ada cara yang mengurangkan modal dan belanja bahan sekaligus. Kalau ada barang terjual yang modalnya kosong, labanya ditulis **BELUM LENGKAP**, beserta nilai penjualannya.

**Omzet** sudah dikurangi diskon dan sudah termasuk penjualan utang. Bayar utang bukan penjualan baru dan bukan laba. Diskon dibagi ke tiap barang, jadi jumlah per barang pas dengan totalnya.

**Laci.** Uang yang seharusnya ada = uang awal + penjualan tunai (sudah dikurangi kembalian) + uang muka utang + utang dibayar tunai + uang masuk lain - pengeluaran dari laci - uang keluar lain - uang dikembalikan, ditambah atau dikurangi koreksi catatan yang dibatalkan. Sesi yang sudah ditutup tidak berubah lagi.

**Jualan sebelum laci dibuka** tetap boleh. Semua tetap masuk laporan. Uang tunai yang bergerak selama itu (jualan, belanja, bayar utang, pengembalian) dikumpulkan. Saat kamu buka laci, aplikasi menanyakan: **tambahkan** ke laci ini, atau **jangan tambahkan** karena sudah terhitung di uang awal atau sudah diambil. Pilihanmu ikut tercatat di sesi itu.

**Ganti hari jam.** Buka lewat tengah malam? Isi misalnya 04:00 di menu Data. Jualan jam 01:00 masuk tanggal kemarin. Tanggal disimpan saat dicatat, jadi mengganti pengaturan atau zona waktu HP tidak memindahkan catatan lama. Kalau jam HP lebih awal dari catatan terakhir, muncul peringatan.

**QRIS dan transfer tidak dicek aplikasi.** Lihat sendiri uangnya sudah masuk atau belum.

## Data kamu

- Disimpan di HP ini saja (IndexedDB). Tidak ada server, akun, pelacak, atau huruf dari luar.
- Tidak ada sinkron antar HP. Ganti HP berarti unduh cadangan lalu pulihkan.
- **Buat cadangan sering.** Kalau HP hilang atau data situs dihapus, catatan ikut hilang. Aplikasi mengingatkan kalau cadangan terakhir lebih dari 7 hari dan ada penjualan baru.
- Aplikasi meminta browser menyimpan data secara permanen. Menu Data menunjukkan diizinkan atau tidak.
- Pemulihan memeriksa seluruh berkas dulu. Kalau ada yang salah, datamu tidak diubah sama sekali.
- Cadangan tidak dikunci kata sandi dan berisi nama pelanggan.
- Tautan WhatsApp (`wa.me`) baru dibuka kalau kamu mengetuknya.

## Yang tidak ada

Hitung stok, pajak atau biaya layanan, akun karyawan atau PIN, sinkron antar HP, printer Bluetooth langsung, foto, AI.

## Batasan

- Diuji di browser berbasis Chromium di komputer dengan ukuran layar HP. HP Android asli, Safari, Firefox, dan printer thermal asli **belum diuji**.
- Cetak 58 mm memakai dialog cetak browser. HP-mu butuh layanan cetak yang mendukung printernya.
- Lembar gerobak muat satu A4 sampai sekitar 28 menu.
- Dengan 70.000 struk, memulihkan cadangan bisa sekitar setengah menit, dan laporan setahun beberapa detik.
- Laporan tanpa tombol cetak. Pakai CSV.
- Ganti cara hitung laba mengubah cara menampilkan laporan lama juga, bukan catatannya.

## Jalankan di komputer sendiri

Butuh Node.js 22 atau lebih baru, hanya untuk server lokal dan tes. Aplikasinya tanpa dependensi dan tanpa proses build.

```
npm start    # buka http://localhost:8080
npm test     # dua zona waktu
```

Aturan hitung ada di `js/core.js`, operasi catatan di `js/repo.js`, penyimpanan di `js/db.js`, pemeriksaan data di `js/schema.js`. Antarmuka di `js/app.js`, `js/ui.js`, dan `js/view-*.js`. Setiap berkas aplikasi berubah, naikkan `VERSI` di `sw.js`.

## Lisensi

MIT. Lihat berkas `LICENSE`.
