# Perbaikan deteksi pembayaran (auto & cek manual)

## Penyebab yang diperbaiki

1. **Zona waktu (penyebab utama, berlaku di Railway/UTC)**
   Timestamp GoBiz tanpa offset (`2026-12-14 12:00:00`) dibaca `Date.parse` sebagai
   waktu server (UTC), sehingga 7 jam meleset. Transaksi yang sebenarnya masuk di
   jendela waktu pembayaran jadi selalu dianggap "lama" dan ditolak.
   Sekarang timestamp tanpa offset dianggap WIB (UTC+07:00).

2. **Format timestamp dan nominal yang tidak dikenali**
   - Nominal `gross_amount` berbentuk desimal (`"10000.00"`) dulu dibagi 100 → salah.
     Sekarang dianggap Rupiah. Integer tetap diperlakukan sebagai satuan terkecil (x100).
   - Timestamp dengan offset tanpa titik dua (`+0700`) dan pecahan detik kini diparse.

3. **Status dari level luar mengalahkan status transaksi**
   Di Journal, status luar bisa menggambarkan entri jurnal (mis. `pending`),
   bukan transaksinya. Sekarang status `metadata.transaction` yang dipakai.

## Diagnostik baru
`GET /api/payments/:id/status-debug` sekarang juga menampilkan `sampleRows`:
bentuk nominal, waktu, dan status 5 baris pertama dari GoBiz (tanpa token/kredensial).

## Modul & test
- `payment-matching.js`: helper murni (tanpa dependency), dipakai `payment-service.js`.
- `test/payment-matching.test.mjs`: menguji kode asli (`node --test test/payment-matching.test.mjs`).
