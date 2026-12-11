# Bingkai Photobooth Natal Pemuda 2026: brief untuk multimedia

Acara: Sabtu 12 Desember 2026 malam. **Batas aset masuk: Rabu 9 Desember sore.** Kalau lewat dari itu, photobooth memakai bingkai versi kode (lihat `*.contoh-versi-kode.jpg`).

Rencana lengkap: [PLAN_PHOTOBOOTH_NATAL.md](../PLAN_PHOTOBOOTH_NATAL.md) §2, §3, dan §5.1.

## Isi folder `templates/`

| Berkas | Untuk apa |
|---|---|
| `*.template.png` | Template kosong ukuran asli. Kotak magenta = lubang foto (slot). Garis biru = posisi teks yang digambar aplikasi. Kotak abu-abu = pita yang sekarang digambar kode. |
| `*.contoh-versi-kode.jpg` | Hasil bingkai versi kode saat ini, dengan foto uji. Ini yang dipakai kalau PNG belum masuk. |

Taruh template sebagai layer paling atas di Canva atau Figma, desain di bawahnya, lalu sembunyikan template sebelum ekspor.

## Tiga bingkai

| ID | Nama | Ukuran canvas | Slot foto |
|---|---|---|---|
| `3-strip` | Strip Lilin | 1080 × 1920 | 3 slot 760 × 570 |
| `single-wide` | Kartu Natal | 1200 × 1500 | 1 slot 1020 × 960, puncak lengkung |
| `2x2-grid` | Empat Jendela | 1600 × 2000 | 4 slot 728 × 640 |

Angka pasti tiap slot ada di template. Sumber kebenarannya `frames` di [`frontend/js/photobooth-themes.js`](../../../frontend/js/photobooth-themes.js). Kalau desainnya butuh slot bergeser, kabari developer. Jangan ubah posisi lubang diam-diam.

## Yang dikirim, per bingkai

Dua PNG transparan, ukuran sama persis dengan canvas:

1. **`<ID>.underlay.png`**: lapisan bawah, digambar sebelum foto. Isinya latar, tekstur kertas, dan pita warna.
2. **`<ID>.overlay.png`**: lapisan atas, digambar sesudah foto. Isinya ornamen yang boleh menumpang di tepi foto, misalnya garis emas, lilin, atau ranting. **Area slot harus transparan**, kecuali ornamen yang memang sengaja menutup sedikit sudut foto.

Contoh: `3-strip.underlay.png`, `3-strip.overlay.png`.

## Aturan

- **Jangan menulis teks di PNG**: judul, pesan tamu, tanggal, ayat, dan nama KP. Semua digambar aplikasi di posisi garis biru, supaya bisa diubah tanpa membuat ulang aset. Huruf dekoratif seperti inisial besar boleh, asal bukan informasi.
- Palet: Autumn Warm di §3.1 rencana. Emas (`#C78A27`) dan mustard hanya untuk ornamen, jangan untuk teks di atas kertas.
- Nol emoji, tanpa salju, tanpa merah-hijau klise.
- Ukuran tiap PNG maksimal 400 KB. Kompres dengan TinyPNG kalau perlu.
- Jaga ruang kosong di sekitar garis biru supaya teks tetap terbaca.

## Setelah PNG masuk (developer)

1. Simpan ke `frontend/assets/photobooth/themes/natal-2026/frames/`.
2. Di `photobooth-themes.js`, isi `underlay: 'frames/<ID>.underlay.png'` dan `overlay: 'frames/<ID>.overlay.png'` pada bingkai yang sesuai.
3. Kalau PNG gagal dimuat saat acara, aplikasi otomatis kembali ke bingkai versi kode. Foto tetap utuh.
