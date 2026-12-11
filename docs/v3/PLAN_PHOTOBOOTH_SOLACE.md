# Rencana Photobooth "Solace": Natal Pemuda 2026

**Status:** Draf 1 · Rabu 9 Desember 2026 · menggantikan arah visual "Malam Lilin" di [PLAN_PHOTOBOOTH_NATAL.md](PLAN_PHOTOBOOTH_NATAL.md). Sistem tema, perbaikan bug, dan alur QR dari rencana itu tetap berlaku.
**Acara:** Sabtu 12 Desember 2026 malam. Gladi Jumat 11 Desember malam.

## 1. Konsep

Tema Natal Pemuda: **Solace**, tentang keluarga yang sedang menghadapi masalah. Photobooth tidak lagi terasa seperti strip modern. Rasanya seperti **membuka album foto keluarga di rumah**: dinding penuh figura, halaman album tempel dengan tulisan tangan, warna film yang memudar, dan cap tanggal oranye dari kamera saku.

Referensi dari panitia: dinding figura keluarga (bermacam figura emas, kayu, oval, beludru merah), album tempel 70-an bergaris diagonal dengan tulisan pulpen biru, album 1930-an dengan sudut foto hitam, serta situs lensbooth.app, monobooth.app, dan thephotobooth.in untuk alur dan animasi.

## 2. Keputusan

| Hal | Keputusan |
|---|---|
| Layout | Dua saja: **Dinding Figura** (4 pose) dan **Halaman Album** (3 pose). Keduanya 1200 × 1500 (4:5, pas untuk Instagram). |
| Filter | Film lama di canvas, sisi browser: warna hangat memudar, hitam terangkat, grain, vignet, sedikit kebocoran cahaya. **Cap tanggal oranye** `12 12 '26` di pojok tiap foto. |
| Latar web | Panorama interior rumah Indonesia tahun 80–90-an (tanpa orang), dibuat dengan AI lalu dikurasi. Latar **bergeser ke kanan setiap langkah alur** dan sedikit mengikuti gerak kursor atau sentuhan (parallax). Latar tidak masuk ke foto. |
| Animasi cetak | Kamera kotak tua generik (**tanpa logo atau nama Kodak**). Gulungan film keluar dari kamera, bingkai negatif berubah positif, lalu hasil foto meluncur ke kiri dan panel QR masuk dari kanan. Maksimal sekitar 3 detik, bisa dilewati dengan satu ketukan. |
| Layar hasil | Kiri: pratinjau hasil. Kanan: QR (muncul setelah foto tersimpan di server) dan tombol. |
| Tanpa server | Semua komposisi tetap di canvas browser. Upload berjalan selama animasi, jadi antrean tidak tertahan. |
| Cadangan | `?tema=kp45` dan `?tema=natal-2026` tetap bisa dipakai. |

## 3. Palet dan huruf

| Token | Warna | Untuk |
|---|---|---|
| Dinding krem | `#E9DCC0` | latar kertas, dinding |
| Kertas album | `#D9C7A3` | halaman album |
| Cokelat kayu | `#4A2E1C` | teks utama, figura kayu |
| Beludru | `#6B1E24` | aksi utama, passe-partout beludru |
| Emas figura | `#B8913F` | ornamen saja, bukan teks di atas krem |
| Tinta pulpen | `#1F3A7A` | tulisan tangan |
| Cap tanggal | `#FF8A1F` | angka tanggal di foto |

Huruf: serif bergaya lama untuk judul (Fraunces atau DM Serif Display), tulisan tangan pulpen (Nothing You Could Do atau Homemade Apple) untuk keterangan album, Plus Jakarta Sans untuk tombol. Angka cap tanggal digambar sendiri sebagai segmen, tanpa font.

Aturan tetap: nol emoji, ikon SVG bergaris, kontras teks AA, tanpa salju dan merah-hijau klise.

## 4. Pembagian kerja

Setiap subagent hanya membuat berkas **baru** di wilayahnya. Berkas lama (`photobooth.js`, `photobooth.html`, `photobooth-themes.js`) hanya diubah oleh agen utama saat integrasi, karena banyak perubahan lain di berkas itu yang belum di-commit.

| Agen | Wilayah berkas | Hasil |
|---|---|---|
| A · Aset | `frontend/assets/photobooth/themes/solace/img/` | Panorama interior, tekstur wallpaper dan kertas album, versi WebP terkompres |
| B · Render | `frontend/js/solace/film.js`, `frontend/js/solace/layouts.js` | Filter film, cap tanggal, renderer Dinding Figura dan Halaman Album, bingkai GIF |
| C · Panggung | `frontend/js/solace/scene.js`, `frontend/assets/photobooth/themes/solace/theme.css` | Latar panorama parallax yang bergeser per langkah, restyle stasiun |
| D · Cetak | `frontend/js/solace/print.js`, `frontend/css/solace-print.css` | Animasi kamera kotak dan gulungan film |
| Utama | `photobooth.js`, `photobooth.html`, `photobooth-themes.js` | Kait integrasi, entri tema `solace`, layar hasil kiri-kanan, uji |

## 5. Kontrak antar-modul

Semua modul memakai `window.PBSolace` dan berkas JS biasa, tanpa bundler.

```js
// B: film.js
PBSolace.film.develop(srcCanvas, { seed, strength }) // -> canvas baru, ukuran sama
PBSolace.film.drawDateStamp(ctx, text, x, y, digitHeight) // angka segmen oranye bercahaya
PBSolace.film.previewFilter // string CSS filter untuk <video> pratinjau
PBSolace.film.dateStampText(date) // "12 12 '26"

// B: layouts.js. Renderer sinkron, wajib tetap menggambar kalau tekstur belum termuat.
window.PB_RENDERERS['solace-dinding'] = (ctx, W, H, poses, caption, dateStr, env) => {}
window.PB_RENDERERS['solace-album']   = (ctx, W, H, poses, caption, dateStr, env) => {}
window.PB_RENDERERS['solace-gif']     = (poseCanvas, idx, total, caption, dateStr, env) => canvas
PBSolace.ready // Promise: tekstur dan font selesai dimuat (maks. 2 dtk)
// env = { brand, theme, fonts, canvasFont(role, weight, px), date: Date }

// Mesin mengirim event di setiap perpindahan langkah:
document.dispatchEvent(new CustomEvent('pb:step', { detail: { step } }))
// step: 'welcome' | 'camera' | 'printing' | 'result'

// C: scene.js mendengarkan 'pb:step' dan menggeser panorama.

// D: print.js
PBSolace.print.play({ poses: [canvas], resultUrl }) // -> Promise, selesai saat animasi habis atau dilewati
```

## 6. Urutan dan batas

1. **Rabu malam:** keempat subagent bekerja paralel, agen utama menyiapkan kait integrasi.
2. **Kamis:** integrasi, uji di browser, perbaikan visual. Default tema dipindah ke `solace`.
3. **Jumat:** gladi di venue dengan kamera dan proyektor asli. Hanya perbaikan bug.

Kalau waktu habis, urutan potong: parallax kursor dulu, lalu animasi gulungan film (diganti foto yang muncul pelan-pelan), lalu Halaman Album. Filter, cap tanggal, Dinding Figura, dan QR tidak dipotong.

## 7. Yang masih ditunggu dari panitia

- Ejaan resmi dan subjudul tema (sementara: "Solace").
- Kalimat atau ayat yang ditulis di foto (maks. sekitar 60 karakter).
