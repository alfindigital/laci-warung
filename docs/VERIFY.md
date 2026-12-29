# Cara menguji Laci Warung

## Diskon dan cadangan

Jalankan dari akar repositori dengan data rekaan.

```sh
node --test --test-concurrency=1 tests/core.test.js tests/backup.test.js tests/money.test.js
```

Semua kasus harus lulus. Jumlah diskon per baris harus sama dengan diskon transaksi. Setiap bagian paling besar senilai barisnya. Aplikasi harus menolak cadangan rusak.

## Pemeriksaan situs

Buka [Laci Warung](https://laci-warung.pages.dev/). Pilih **Coba contoh** untuk memeriksa tampilan dengan data rekaan.
Jika hasil berbeda, cocokkan `js/core.js` dan `sw.js` yang dilayani situs dengan berkas dari revisi yang diuji.
Untuk memeriksa kedua zona waktu, jalankan `npm test`.
