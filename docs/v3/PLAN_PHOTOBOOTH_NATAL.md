# Rencana Photobooth Natal Pemuda 2026

**Status:** Draf 1 · Sabtu 5 Desember 2026 · rencana saja, belum ada kode yang diubah
**Acara:** Natal Pemuda, Sabtu 12 Desember 2026 malam
**Waktu kerja:** 6 hari (Minggu 6 – Jumat 11 Desember), Jumat malam untuk gladi
**Dasar:** `frontend/photobooth.html` (548 baris), `frontend/js/photobooth.js` (1386 baris), `routers/photobooth.py`, `routers/pages.py`, `core/flags.py`, [KATALOG.md](audit-ui/KATALOG.md) (P9, P10, P12, P14, S9), [MASTERPLAN §7.2](MASTERPLAN.md)

---

## 0. Ringkasan

- **Arah visual:** "Malam Lilin". Layar stasiun memakai latar gelap hangat dengan teks gading dan tombol emas tua. Hasil foto dan halaman `/p/{id}` memakai mode kertas terang dengan pita anggur, lumut, dan ornamen emas. Tidak ada merah-hijau Natal klise, salju, atau Sinterklas.
- **Sistem tema, bukan gaya ke-5.** KP45 diekstrak apa adanya menjadi tema `kp45`. Natal menjadi tema `natal-2026`. Pemilihan lewat konstanta bawaan, dengan `?tema=kp45` sebagai jalan pulang instan.
- **Alur dipendekkan:** pesan dipilih sebelum foto (bukan sesudah), pengaturan kamera dan jeda pindah ke panel operator, QR menjadi aksi utama di layar hasil, dan QR baru muncul setelah foto benar-benar tersimpan di server.
- **Ruangan redup:** layar memancarkan cahaya putih hangat sesaat sebelum jepret, nada warna hangat bisa dinyalakan atau dimatikan, dan UI gelap supaya tidak silau.
- **Lima bug yang ikut diperbaiki** karena bersinggungan langsung dengan tema. Lihat §5.4.

---

## 1. Kondisi sekarang yang menentukan rencana

Hasil membaca kode. Semua ini memengaruhi urutan kerja.

| # | Temuan | Lokasi | Dampak untuk Natal |
|---|---|---|---|
| A1 | Warna, teks "KP45", dan font **ditulis langsung** di keempat fungsi render canvas. Kode bilah samping disalin 10 kali. | `photobooth.js:645-1012`, GIF `:1015-1095` | Tanpa sistem tema, Natal berarti menyalin dan mengedit 400 baris. Itu persis pola "ganti gaya tanpa prinsip". |
| A2 | Kelas Tailwind `merdeka-*` ditulis di markup **dan** di string JS. | `photobooth.html:17-47`, `photobooth.js:145-154, 340-351, 1314-1324` | Warna harus dipindah ke CSS custom properties, termasuk string kelas di JS. |
| A3 | Aset di `frontend/assets/photobooth/{frames,stickers,badges}` (tema 17-an) dan `KP45..png` (mockup strip 1080×1920, RGB tanpa transparansi) **tidak dipakai di kode mana pun**. | `grep` kosong | Folder sudah ada, tetapi pipeline pemakai aset belum ada. Itu harus dibangun. |
| A4 | Pratinjau strip 3-pose di modal hasil adalah **tiruan DOM**, bukan hasil canvas. Isinya teks contoh "Geng Pemuda Bromo 2026" dan tanggal "22 Agustus 2026" yang ditulis langsung, plus ikon `material-symbols` yang fontnya tidak dimuat sehingga tampil sebagai kata "star". | `photobooth.html:437-478` | Yang dilihat tamu bisa berbeda dari yang diunduh. Harus dihapus dan diganti `<img>` hasil canvas. |
| A5 | Pesan kustom diketik **di modal hasil, setelah upload dimulai**. File di server (yang dibuka lewat QR) tidak memuat pesan itu, dan `updateModalWithServerData` menimpa tautan unduh dengan versi server tanpa pesan. | `photobooth.js:1159-1199, 1287-1291, 1331-1351` | Bug: foto di HP berbeda dari yang di layar. Pindahkan pilihan pesan ke sebelum foto. |
| A6 | Sebelum upload selesai, QR mengarah ke `window.location.href`, yaitu halaman photobooth itu sendiri. Kalau upload gagal, QR tetap tampil dan salah alamat. | `photobooth.js:1160, 1249` | Tamu memindai, lalu membuka photobooth di HP-nya. Ini pola P13 (pesan salah alamat). |
| A7 | Canvas menggambar dengan font web tanpa menunggu font termuat. | `photobooth.js:671, 710` dst. | Strip pertama setelah halaman dibuka bisa memakai font cadangan. Ini lebih berisiko di jaringan acara. |
| A8 | Emoji `📱 💻 📷` di pilihan kamera, `✍️` di label pesan, `&times;` sebagai tombol tutup. | `photobooth.js:190-194`, `photobooth.html:394, 502` | Wajib hilang (CLAUDE.md). |
| A9 | Kelas yang tidak didefinisikan: `photo-strip-shadow`, `merdeka-navy-dim`. Ada variabel ke elemen yang tidak ada (`custom-caption-input`), dan jatah retake awal 3 padahal aturan 2. | `photobooth.html:437, 481, 486, 522`, `photobooth.js:7, 69` | Dibersihkan sekalian saat restyle. |
| A10 | "Flash" saat ini hanya overlay putih **sesudah** jepret, di dalam kotak viewfinder. Efeknya pada pencahayaan wajah nol. | `photobooth.js:455-457, 537-544` | Perlu flash layar penuh **sebelum** jepret (§3.3). |
| A11 | Photobooth nonaktif menampilkan JSON mentah. | `routers/pages.py:17-18` | State nonaktif perlu didesain (§3.7). |
| A12 | Halaman `/p/{id}` adalah HTML di dalam f-string Python yang membawa merek KP45 dan tautan "Booth →" ke stasiun. | `routers/photobooth.py:142-287` | Perlu restyle ke mode kertas dan tautan stasiun dihapus (S9). |
| A13 | URL di QR = `PHOTOBOOTH_BASE_URL`, kalau kosong jatuh ke IP mesin `:8000`. Di VPS itu berarti IP publik dengan port mentah. | `routers/photobooth.py:29-43` | Cek `.env` produksi. Kalau salah, semua QR mati. Masuk checklist P0. |
| A14 | Enam pustaka dimuat dari CDN: Tailwind Play, SweetAlert2, confetti, qrcodejs, gifshot, Google Fonts. | `photobooth.html:13-52` | Kalau jaringan venue lambat, halaman bisa tidak siap. Vendoring lokal masuk P1. |
| A15 | Tes E2E memeriksa teks `KP45 PHOTOBOOTH` dan `Preview Kamera`. | `tests/test_e2e_playwright.py:71, 75` | Tes akan gagal begitu tema diganti. Selector perlu dibuat netral tema. |

---

## 2. Arah visual

### 2.1 Tiga opsi

**A. Kertas Kado (terang).** Latar kertas `#F3EDE6`, teks cokelat, tombol anggur. Sama dengan tampilan hasil foto dan halaman HP, jadi hanya ada satu mode. Kelemahannya, di ruangan redup layar terang menyilaukan dan memantul di kacamata. UI juga bersaing dengan wajah di viewfinder.

**B. Malam Lilin (gelap hangat di stasiun, kertas di hasil).** Stasiun berlatar cokelat sangat gelap (turunan chocolate) dengan teks gading. Emas tua menjadi satu-satunya warna aksi, terbaca seperti cahaya lilin. Hasil foto dan `/p/{id}` memakai mode kertas karena dilihat di HP, di tempat terang, dan disimpan ke galeri. Ada dua mode yang harus dirawat, tetapi sistem tema memang perlu mendukung `mode` per permukaan.

**C. Beludru Petrol.** Latar petrol `#2C3F3C` dengan anggur dan emas. Kesannya formal dan tenang, tetapi petrol terasa dingin di bawah lampu hias kuning dan kurang terbaca sebagai Natal.

### 2.2 Rekomendasi: B, "Malam Lilin"

Alasannya:
1. **Ruangan.** UI gelap tidak menyaingi wajah di layar dan tidak silau. Cahaya putih baru dinyalakan saat dibutuhkan, yaitu flash sebelum jepret (§3.3).
2. **Hierarki jelas.** Di layar gelap hanya ada satu warna aksi, emas tua. Anggur dan lumut dipakai sebagai warna identitas di bingkai foto, bukan di tombol.
3. **Hasil foto tetap cerah.** Foto Natal yang disimpan ke galeri lebih tahan lama kalau berlatar kertas. Strip gelap jadi pilihan tambahan (F4, P1).
4. **Tidak klise.** Motifnya lilin, bintang sederhana, ranting zaitun dan cemara bergaya garis, serta jendela lengkung gereja. Tidak ada kepingan salju (Malang tidak bersalju), Sinterklas, atau gradien neon.

Aturan gaya yang mengikat semua layar Natal:
- Sudut: tombol dan kartu `8px`, foto di layar `4px`, chip `999px`. Tidak ada `rounded-3xl`. Ini membalik P11.
- Bayangan: tidak ada bayangan keras offset gaya brutalis KP45 dan tidak ada glow. Pemisah memakai garis 1px warna `--pb-line`.
- Tanpa `backdrop-blur`, tanpa confetti, tanpa animasi `bounce`.
- Ikon SVG garis 2px, `stroke-linecap="round"`, satu set (Lucide atau Heroicons outline yang sudah dipakai). Tidak ada emoji dan tidak ada `&times;`.
- Ukuran teks minimal 16px di stasiun (dibaca dari jarak 60-100 cm), 14px untuk label sekunder.

### 2.3 Tipografi

| Peran | Font | Bobot dimuat | Catatan |
|---|---|---|---|
| UI, tombol, label | Plus Jakarta Sans | 500, 700 | Sudah dipakai di seluruh app. Bobot 400, 600, dan 800 tidak perlu dimuat di photobooth. |
| Judul layar, angka hitung mundur, teks di foto | **DM Serif Display** | 400 (+ italic opsional untuk ayat) | Hanya satu bobot, file kecil. Serif berkontras tinggi yang terbaca hangat, cocok dengan lilin dan kayu. Angkanya kuat untuk hitung mundur besar. |
| Tanggal di foto | Plus Jakarta Sans 700 + `font-variant-numeric: tabular-nums` | — | JetBrains Mono tidak dipakai lagi di tema Natal (kostum terminal, P2 di katalog). |

Alternatif kalau DM Serif Display terasa terlalu tegas: **Young Serif** (satu bobot, lebih lembut). Playfair Display sengaja dihindari karena terlalu sering muncul di desain buatan AI. Cormorant juga dihindari karena terlalu tipis untuk dibaca dari jarak 1 m di ruangan redup.

Bricolage Grotesque dan JetBrains Mono tetap dimuat **hanya** saat tema `kp45` aktif. Font dideklarasikan oleh tema (§5.2), bukan oleh halaman.

---

## 3. Design token tema Natal

### 3.1 Palet primitif

Hex dari user diterima sebagai nilai final, karena tidak ada file sumber yang bisa diukur ulang. Kalau nanti ada file desain resmi, ganti di satu tempat (`theme.css`). Tujuh warna turunan ditambahkan karena beberapa warna asli tidak lolos kontras untuk teks di salah satu mode. Turunan ini dibuat dengan menggelapkan atau menerangkan warna asli, bukan warna baru.

| Nama token primitif | Hex | Asal |
|---|---|---|
| `--c-kertas` | `#F3EDE6` | latar kertas (user) |
| `--c-gading` | `#F0E3C8` | ivory (user) |
| `--c-krem` | `#E8D3A8` | beige (user) |
| `--c-unta` | `#B9844C` | camel (user) |
| `--c-taupe` | `#A88B6E` | taupe (user) |
| `--c-cokelat` | `#4A2A17` | chocolate (user) |
| `--c-zaitun` | `#5F5F23` | olive (user) |
| `--c-lumut` | `#5E6B2A` | moss green (user) |
| `--c-mustard` | `#CC8F24` | mustard (user) |
| `--c-emas` | `#C78A27` | old gold (user) |
| `--c-karat` | `#A2611E` | amber/rust (user) |
| `--c-terakota` | `#B44E26` | terracotta (user) |
| `--c-koral` | `#C65B3B` | coral (user) |
| `--c-anggur` | `#6E1F1C` | wine (user) |
| `--c-toska` | `#4C8580` | warm turquoise (user) |
| `--c-petrol` | `#2C3F3C` | petrol (user) |
| `--c-malam` | `#1C120B` | **turunan** cokelat, latar stasiun |
| `--c-malam-2` | `#2A1A10` | **turunan**, permukaan stasiun |
| `--c-kayu` | `#3A2416` | **turunan**, permukaan terangkat |
| `--c-kertas-terang` | `#FBF8F3` | **turunan**, kartu di mode kertas |
| `--c-emas-terang` | `#E0A845` | **turunan**, cincin fokus dan angka di gelap |
| `--c-koral-terang` | `#E07A58` | **turunan**, teks error di gelap |
| `--c-lumut-terang` | `#A3B061` | **turunan**, teks sukses di gelap |
| `--c-toska-terang` | `#7FB8B2` | **turunan**, tautan atau info di gelap |
| `--c-terakota-tua` | `#9A3F1D` | **turunan**, teks error di kertas |
| `--c-flash` | `#FFF3DC` | **turunan**, warna layar flash |

### 3.2 Token semantik dan rasio kontras

Rasio dihitung dengan rumus luminans relatif WCAG 2.x. Ambang: teks kecil 4.5, teks besar (≥24px, atau ≥18.66px tebal) 3.0, komponen UI dan grafik 3.0.

**Mode `malam` (layar stasiun)**

| Token | Nilai | Dipakai untuk | Pasangan → rasio | Status |
|---|---|---|---|---|
| `--pb-bg` | `#1C120B` | latar halaman | — | — |
| `--pb-surface` | `#2A1A10` | panel, kartu bingkai | — | — |
| `--pb-surface-raised` | `#3A2416` | kartu terpilih, panel operator | — | — |
| `--pb-text` | `#F0E3C8` | teks utama | bg 14.49 · surface 13.18 · raised 11.45 | AA/AAA |
| `--pb-text-muted` | `#A88B6E` | teks sekunder | bg 5.77 · surface 5.25 · raised 4.56 | AA (raised hanya teks ≥16px) |
| `--pb-line` | `#A88B6E` @ 40% | garis pemisah | dekoratif | — |
| `--pb-primary` | `#C78A27` | isi tombol utama | teks `#1C120B` di atasnya: 6.22 | AA |
| `--pb-primary-hover` | `#CC8F24` | hover/aktif | teks `#1C120B`: 6.59 | AA |
| `--pb-on-primary` | `#1C120B` | teks di tombol emas | lihat atas | — |
| `--pb-accent` | `#6E1F1C` | chip "pose aktif", penanda bingkai | teks `#F0E3C8`: 8.81 | AAA |
| `--pb-focus` | `#E0A845` | cincin fokus 3px | bg 8.64 | ≥3 lulus |
| `--pb-success` | `#A3B061` | "Tautan siap", "Pose tersimpan" | bg 7.84 · surface 7.13 | AAA |
| `--pb-danger` | `#E07A58` | error teks | bg 6.22 · surface 5.66 | AA |
| `--pb-info` | `#7FB8B2` | tautan, info | bg 8.24 · surface 7.50 | AAA |
| `--pb-countdown` | `#F0E3C8` di cakram `#1C120B`/80% | angka hitung mundur | ≈14 (tergantung video di belakang) | AAA |

Yang **ditolak** untuk teks di mode malam: `#5E6B2A` lumut (3.17), `#B44E26` terakota (3.56), `#4C8580` toska (4.36), `#C65B3B` koral (4.35). Keempatnya hanya boleh untuk grafik ≥3:1 atau teks ≥24px.

**Mode `kertas` (hasil foto, halaman `/p/{id}`, halaman nonaktif)**

| Token | Nilai | Dipakai untuk | Pasangan → rasio | Status |
|---|---|---|---|---|
| `--pb-bg` | `#F3EDE6` | latar | — | — |
| `--pb-surface` | `#FBF8F3` | kartu | — | — |
| `--pb-surface-alt` | `#F0E3C8` | blok sekunder | — | — |
| `--pb-text` | `#4A2A17` | teks utama | bg 11.05 · surface 12.13 · alt 10.11 | AAA |
| `--pb-text-muted` | `#5F5F23` | teks sekunder | bg 5.74 | AA |
| `--pb-primary` | `#6E1F1C` | tombol utama | teks `#F3EDE6`: 9.63 · di bg 9.63 | AAA |
| `--pb-secondary` | `#5E6B2A` | tombol kedua | teks `#F3EDE6`: 5.00 | AA |
| `--pb-link` | `#2C3F3C` | tautan | bg 9.59 | AAA |
| `--pb-success` | `#5E6B2A` | status sukses | bg 5.00 | AA |
| `--pb-danger` | `#9A3F1D` | error | bg 5.82 · surface 6.39 | AA |
| `--pb-ornament` | `#C78A27` | ornamen, garis emas | bg 2.55 | **hanya dekorasi**, tidak untuk teks |

Yang **ditolak** untuk teks di mode kertas: emas (2.55), mustard (2.40), unta (2.79), taupe (2.74), toska (3.63), koral (3.64), karat (4.24), dan terakota asli (4.45, gagal tipis, sehingga diganti terakota-tua).

**Canvas hasil foto (mode kertas)**

| Elemen | Warna | Rasio |
|---|---|---|
| Teks di pita anggur | `#F0E3C8` di `#6E1F1C` | 8.81 |
| Pesan/judul di kertas | `#4A2A17` di `#F3EDE6` | 11.05 |
| Tanggal | `#5F5F23` di `#F3EDE6` | 5.74 |
| QR di layar | `#1C120B` di `#FFFFFF` | 18.41 (QR tetap di putih murni, bukan kertas, demi keterbacaan pemindai) |

### 3.3 Token perilaku tema (bukan warna)

Bagian ini ikut ditaruh di konfigurasi tema karena berbeda antar acara:

| Kunci | Natal | KP45 | Arti |
|---|---|---|---|
| `capture.preFlash.enabled` | `true` | `false` | Layar penuh berubah warna `--c-flash` sebelum jepret |
| `capture.preFlash.leadMs` | `350` | — | Jeda antara layar menyala dan frame diambil. Disetel di gladi. |
| `capture.tone` | `"hangat"` | `"natural"` | Koreksi warna saat frame diambil (§4.3) |
| `capture.timerSec` | `3` | `3` | Bawaan jeda. Operator bisa mengubah ke 5. |
| `review.autoNextMs` | `2500` | `3500` | Lama tinjau per pose |
| `result.autoResetSec` | `60` | `45` | Kembali ke layar awal |
| `result.celebration` | `"none"` | `"confetti"` | Efek di layar hasil |
| `result.animation` | `"fade"` | `"print-slide"` | Animasi masuk strip |
| `ui.showKioskLink` | `false` | `true` | Tombol "Absen Wajah" di header |

---

## 4. Perubahan per layar

### 4.0 Alur sekarang dan sesudahnya

```mermaid
flowchart LR
  subgraph Sekarang
    A1[Sambutan<br/>4 tata letak + jeda 3/5<br/>+ kamera + cermin] --> B1[Hitung mundur<br/>per pose]
    B1 --> C1[Tinjau 3,5 dtk<br/>Ulangi / Lanjut]
    C1 -->|pose berikut| B1
    C1 --> D1[Hasil: pratinjau DOM tiruan<br/>ketik pesan, 2 tombol unduh,<br/>QR ke halaman booth]
  end
  subgraph Natal
    A2[Sambutan<br/>3 bingkai bergambar<br/>+ chip pesan] -->|Mulai| B2[Hitung mundur<br/>+ flash hangat]
    B2 --> C2[Tinjau 2,5 dtk<br/>ketuk = lanjut]
    C2 -->|pose berikut| B2
    C2 --> D2[Hasil: gambar canvas asli<br/>QR besar setelah upload sukses<br/>Foto lagi]
    A2 -.operator.-> P[Panel operator<br/>kamera, cermin, jeda,<br/>flash, nada, tema]
  end
```

Jumlah keputusan sebelum foto turun dari 4 (tata letak, jeda, kamera, cermin) menjadi 2 (bingkai, pesan), dan keduanya punya nilai bawaan. Jalur tercepat menjadi **satu ketukan** ("Mulai"). Waktu per sesi 3 pose turun sekitar 3 detik (tinjau 3,5 → 2,5 dtk per pose) ditambah waktu mengetik pesan yang hilang dari layar hasil.

### 4.1 Sambutan + pilih bingkai dan pesan (digabung jadi satu layar)

**Yang berubah**
- Kiri (≥60% lebar): live preview besar. Di atas video ada **pratinjau bingkai** berupa PNG overlay ringan, sehingga tamu melihat bagaimana bingkainya nanti. Untuk strip, yang tampil satu jendela foto beserta potongan ornamennya. Ini memenuhi PRD Journey C langkah 3 ("live preview inside frame") yang belum pernah dibuat.
- Kanan: judul serif "Natal Pemuda 2026", satu kalimat petunjuk ("Pilih bingkai, tekan Mulai. Hasilnya dipindai ke HP."), lalu:
  1. **Bingkai.** 3 kartu berisi **gambar thumbnail asli bingkai** (PNG yang dibuat dari aset, bukan div tiruan). Labelnya menyebut jumlah pose: "Strip · 3 pose", "Kartu · 1 pose", "Empat jendela · 4 pose".
  2. **Pesan di foto.** Chip pilihan: `Natal Pemuda 2026` (bawaan), `[TEMA ACARA]`, `Tanpa pesan`, `Tulis sendiri`. "Tulis sendiri" membuka input 28 karakter. Pesan langsung tampil di pratinjau bingkai.
  3. Tombol utama emas, tinggi 56px: **"Mulai foto"** dengan sublabel jumlah pose.
- Pilihan kamera, cermin, jeda 3/5, flash, nada hangat, dan tema pindah ke **panel operator**. Panel dibuka lewat tombol kecil "Pengaturan" di pojok kiri bawah (P0). Versi tekan-tahan logo 2 detik masuk P1.
- Header: wordmark teks "Natal Pemuda · KP GKI Bromo". Tombol "Absen Wajah" disembunyikan (`ui.showKioskLink=false`) supaya tamu tidak terlempar ke dunia visual kiosk (P9).
- Label "AREA FOTO 4:3" berhuruf mono 9px dihapus. Bingkai overlay sudah menunjukkan area.

**Kenapa:** tamu acara Natal bukan operator. Tiap pilihan teknis di depan mereka menambah waktu berdiri di depan layar dan membuat antrean berhenti. Memindah pesan ke sebelum foto juga memperbaiki bug A5.

**Kondisi khusus:** di layar <768px (HP pribadi), layout menjadi satu kolom: video, lalu baris bingkai yang bisa digeser horizontal, chip pesan, dan tombol menempel di bawah.

### 4.2 Kamera + hitung mundur

**Yang berubah**
- Video memenuhi panel. Chip "Pose 2 dari 3" di kiri atas (latar `--pb-bg` 82%, teks gading). Chip jatah ulang di kanan atas dihapus dan jumlahnya pindah ke tombol "Ulangi" saat tinjau, karena hanya relevan di saat itu.
- Hitung mundur: angka DM Serif Display 160-200px di cakram gelap 80%, diletakkan **di tengah bawah**, bukan di tengah, supaya tidak menutupi wajah dan chip pose (memperbaiki P12 di HP). Cincin progres tipis emas mengelilingi cakram. Tidak ada `animate-bounce`. Angka cukup berganti dengan fade 150ms.
- Teks "SIAP GAYA!" (mono kapital) diganti "Siap" kecil di bawah angka, atau dihapus.
- Detik terakhir: **flash hangat layar penuh** (§4.3), lalu bunyi rana.
- Baris bawah: titik progres pose dan tombol "Batal" (bukan mono, minimal 44×44px).

### 4.3 Pencahayaan dan eksposur (ruangan redup)

Urutannya dari yang paling berdampak:

1. **Lampu fisik (wajib, non-kode).** Satu ring light atau panel LED 3200-4000K di belakang atau atas layar stasiun, diarahkan ke area berdiri tamu. Ini satu-satunya cara yang benar-benar menyelesaikan masalah. Kode hanya membantu. Tanyakan ke panitia apakah ada (§9).
2. **Flash layar sebelum jepret (P0).** Pada detik 0, overlay `#FFF3DC` menutup **seluruh viewport** (bukan hanya kotak video) dengan opacity 1. Setelah `leadMs` (mulai 350ms, disetel di gladi) frame diambil, lalu overlay memudar dalam 200ms. Efeknya hanya terasa kalau kamera menempel di layar yang sama (webcam laptop, kamera depan tablet). Kalau kamera eksternal berjarak lebih dari 1 m dari layar, matikan lewat panel operator. Instruksi operator: kecerahan layar maksimal.
   - Ganti `triggerFlash()` (`photobooth.js:537-544`) dan urutan di `:455-457` menjadi `await preFlash(); capture(); endFlash();`.
   - Hati-hati: auto-exposure kamera bisa menurunkan eksposur saat layar terang. Tes 250/350/500ms di gladi dan pilih yang wajahnya paling terang tanpa latar menghitam.
3. **Nada hangat (P0, bisa dimatikan).** Diterapkan saat frame diambil di `captureSingleFrame()` (`photobooth.js:549-583`): shadow diangkat sedikit (gamma sekitar 0.92), merah +4%, biru −5%, kontras +5%. Implementasi: `ctx.filter` kalau tersedia (Chrome dan Firefox). Kalau tidak tersedia (Safari lama), pakai LUT lewat `getImageData`. Untuk 960×720 piksel, LUT ini selesai sekitar 10ms. Pratinjau video memakai CSS `filter` yang setara supaya yang dilihat sama dengan yang didapat.
4. **Constraint kamera (P1, eksperimen).** Kalau `track.getCapabilities()` menyediakan `exposureCompensation` atau `brightness`, panel operator menampilkan slider. Dukungannya tidak merata (paling baik di Chrome Android), jadi ini bukan andalan.

UI di ruangan redup: latar mode malam, teks minimal 16px, tidak ada bidang putih besar kecuali saat flash. Kecerahan layar stasiun disetel maksimal karena flash butuh kecerahan, dan UI gelap tetap nyaman pada setelan itu.

### 4.4 Tinjau per pose

- Bilah bawah: thumbnail, "Pose 1 tersimpan" (warna sukses), tombol "Ulangi (sisa 2)" dan "Lanjut". Bilah ini juga memuat progres otomatis 2,5 detik berupa garis yang menyusut, bukan teks "Lanjut otomatis (3.5s)" berhuruf mono.
- **Ketuk di mana saja pada video = Lanjut.** Ini mempercepat grup yang sudah puas.
- ID `#btn-retake-pose`, `#btn-next-pose`, dan `#retake-count-text` dipertahankan karena dipakai tes E2E.

### 4.5 Hasil + QR (stasiun)

**Yang berubah**
- Dua kolom. Kiri: **gambar hasil canvas yang sebenarnya** (`<img>` dari `toDataURL`). DOM tiruan di `photobooth.html:437-478` dihapus (A4). Kanan: QR besar.
- QR 240×240px dengan quiet zone 4 modul, `#1C120B` di putih. Di atasnya judul "Pindai untuk menyimpan di HP". Di bawahnya alamat pendek yang bisa diketik manual (`…/p/ab12cd34`).
- **QR hanya muncul setelah upload sukses** (A6). Statusnya:
  - Menunggu: kotak QR berisi garis pemuat dan teks "Menyiapkan tautan…".
  - Sukses: QR muncul dengan teks sukses "Tautan siap".
  - Gagal: "Tautan belum bisa dibuat. Foto masih aman di layar ini." dengan tombol **"Coba lagi"** yang mengulang upload dengan data yang sama, plus tombol sekunder "Unduh di perangkat ini".
- Tombol: utama "Foto lagi" (emas), sekunder "Versi bergerak" (beralih ke GIF, hanya muncul kalau GIF jadi), tersier "Unduh di perangkat ini" berupa tautan kecil. Di stasiun bersama, mengunduh ke disk stasiun tidak berguna bagi tamu. Itu fungsi operator.
- Input pesan **dihapus** dari layar ini (dipindah ke §4.1).
- Penghitung reset "Kembali ke awal dalam 60 dtk" sebagai teks biasa. Setiap sentuhan di layar mengulang hitungan. Tombol tutup `&times;` diganti ikon SVG X dengan label "Tutup".
- Tanpa confetti dan tanpa animasi printer (`result.celebration="none"`, `result.animation="fade"`).
- Di layar <768px (HP pribadi), urutannya dibalik: tombol "Simpan foto" menjadi utama dan QR disembunyikan.

### 4.6 Halaman publik `/p/{id}` di HP

**Yang berubah** (`routers/photobooth.py:128-287`)
- Mode kertas. Header satu baris: "Natal Pemuda 2026" (serif) dan "KP GKI Bromo Malang" (14px). Tautan "Booth →" dihapus (S9).
- Foto penuh lebar dengan sudut 4px, tanpa bingkai tebal.
- Tombol utama lebar penuh, tinggi 52px: **"Simpan foto"** (anggur). Sekunder: "Bagikan". Tersier: "Versi bergerak" (tab strip/GIF diganti satu tombol beralih).
- "Bagikan" (P1): kirim **file** gambar lewat `navigator.share({ files })` supaya bisa langsung masuk ke WhatsApp atau Instagram Story. Kalau tidak didukung, jatuh ke berbagi tautan, lalu salin tautan dengan pesan inline (bukan `alert()`).
- Petunjuk "Tekan dan tahan foto jika unduhan terblokir" ditulis 14px, bukan mono 10px.
- Halaman tidak ditemukan: mode kertas, "Foto tidak ditemukan. Tautannya mungkin salah ketik.", tanpa tombol ke stasiun.
- Judul `<title>` dan nama file unduhan tidak lagi memakai "KP45". Nama file: `NatalPemuda2026_<id>.jpg`, dari konfigurasi tema.

### 4.7 State nonaktif dan error

| State | Sekarang | Natal |
|---|---|---|
| Saklar photobooth mati | JSON mentah (`pages.py:17-18`) | Halaman HTML mode kertas: "Photobooth sedang tidak dibuka." + "Photobooth hanya dibuka saat acara KP." Status 404 tetap. Template dipakai bersama oleh register yang ditutup. |
| Kamera ditolak | SweetAlert tanpa tombol coba lagi (`photobooth.js:296-303`) | Panel inline di area video: ikon kamera dicoret, "Kamera belum diizinkan", 2 langkah singkat, tombol **"Coba lagi"** yang memanggil `startCamera()`. SweetAlert tidak dipakai lagi di photobooth. |
| Tidak ada kamera | Dropdown "Memuat Kamera..." selamanya | "Kamera tidak ditemukan. Sambungkan kamera lalu tekan Coba lagi." |
| Upload gagal | Diam, QR salah alamat | Lihat §4.5. Kesalahan dicatat lewat `observability.js` yang sudah ada. |
| Offline saat sesi | Tidak ada tanda | Pita tipis di atas layar hasil: "Tidak tersambung internet. Foto tetap bisa diambil, QR muncul setelah tersambung." Ini P1, bersama antrean upload ulang otomatis. |
| GIF gagal | Diam | Tetap diam. Tombol "Versi bergerak" saja yang tidak muncul. Strip tetap utama. |

---

## 5. Aset dan arsitektur tema

### 5.1 Aset baru

**Struktur folder.** Pola `frontend/assets/photobooth/{frames,stickers,badges}` tetap dipakai, tetapi di bawah folder per tema:

```
frontend/assets/photobooth/themes/
  kp45/            theme.css  (+ fonts KP45, tanpa aset gambar, karena KP45 digambar dengan kode)
  natal-2026/
    theme.css
    frames/        f1-strip-lilin.underlay.png, f1-strip-lilin.overlay.png, f1-thumb.png, ...
    stickers/      lilin.svg, bintang.svg, ranting-zaitun.svg, cemara.svg   (bahan desainer)
    badges/        stempel-tanggal.svg
    fonts/         dm-serif-display-400.woff2, plus-jakarta-500.woff2, plus-jakarta-700.woff2  (P1: self-host)
```

Aset 17-an yang tidak terpakai (`frames/batik-kawung-corner.svg` dan kawan-kawannya) dibiarkan. Pemindahannya ke `themes/merdeka/` masuk P2.

**Format**
- **Bingkai = PNG transparan pada ukuran canvas penuh**, terdiri dari dua lapis: `underlay` (latar kertas/tekstur dan pita warna, digambar sebelum foto) dan `overlay` (ornamen yang boleh menumpang di sudut foto, digambar sesudah foto). Lubang foto di overlay harus transparan. PNG dipilih, bukan SVG, karena SVG yang digambar ke canvas berperilaku berbeda di Safari, dan teks di dalam SVG tidak memakai font web.
- **Stiker dan badge = SVG** sebagai bahan kerja desainer. Teksnya sudah dikonversi ke outline. Di aplikasi, stiker **dipanggang ke dalam overlay PNG**. Tidak ada UI tempel-stiker untuk acara ini karena menambah langkah. Itu P2, atau tidak dibuat sama sekali.
- **Thumbnail bingkai** PNG 360px lebar untuk kartu pilihan, dibuat dari bingkai dengan foto contoh.
- Teks dinamis (pesan, tanggal, judul acara, ayat) **tidak** dimasukkan ke PNG. Teks digambar oleh canvas memakai font tema, supaya bisa berubah tanpa membuat ulang aset.
- Ukuran file target: tiap PNG ≤400 KB (TinyPNG/pngquant). Total aset tema ≤2 MB.

**Daftar bingkai**

| ID | Nama | Pose | Canvas | Rasio | Isi |
|---|---|---|---|---|---|
| `f1` | Strip Lilin | 3 | 1080×1920 | 9:16 (pas untuk IG/WA Story) | Latar kertas. Pita anggur kiri dan kanan 125px dengan teks vertikal "NATAL PEMUDA 2026" (serif, gading). 3 slot 760×570 (x=160, y=24/610/1196). Kaki ±140px (y 1782–1920) berisi pesan, tanggal, dan ornamen lilin bergaya garis emas. Mengikuti geometri strip KP45 (`photobooth.js:650-656`) supaya slot foto sama. |
| `f2` | Kartu Natal | 1 | 1200×1500 | 4:5 (IG feed) | Foto dengan **puncak lengkung** seperti jendela gereja (masker lengkung di underlay atau overlay). Bingkai tipis emas. Di bawahnya judul serif, pesan, dan baris ayat pendek (italic). |
| `f3` | Empat Jendela | 4 | 1600×2000 | 4:5 | Latar petrol, 4 foto 2×2 dengan garis emas 2px. Di atas: judul gading. Di bawah: pesan dan tanggal. |
| `f4` (P1) | Strip Malam | 3 | 1080×1920 | 9:16 | Varian `f1` berlatar `#1C120B` dengan teks gading dan ornamen emas, untuk yang suka hasil gelap. |

Ukuran `4-strip` 1080×2480 dari KP45 tidak dipakai di Natal. Rasionya tidak cocok untuk media sosial mana pun, dan memilih dari 3 lebih cepat daripada dari 4.

**Teks bawaan**

| Kunci | Isi | Status |
|---|---|---|
| `event.title` | Natal Pemuda 2026 | pasti |
| `event.theme` | `[TEMA ACARA — tunggu dari panitia]` | **tanya user** |
| `event.verse` | `[Ayat tema, mis. "Lukas 2:14" — tunggu panitia]` | **tanya user**. Pakai teks Alkitab terjemahan yang dipakai GKI (TB). Maksimal sekitar 70 karakter supaya muat satu baris di `f2`. |
| `event.date` | 12 Desember 2026 · Malang | pasti, dari konfigurasi, bukan `new Date()`, supaya foto yang diambil lewat tengah malam tetap bertanggal acara |
| `event.org` | Komisi Pemuda GKI Bromo Malang | pasti |
| `captionPresets` | `Natal Pemuda 2026`, `[tema acara]`, `Tanpa pesan` | tunggu tema |

**Siapa yang membuat dan kapan**
- Divisi multimedia KP (yang sudah membuat aset KP45) di Canva atau Figma: kerjakan `f1` dulu, lalu `f2` dan `f3`. Brief: palet §3.1, ukuran tabel di atas, ekspor PNG transparan 2 lapis, lubang slot sesuai koordinat yang akan dikirim developer sebagai file template kosong berisi kotak slot.
- Kalau multimedia tidak sempat sampai Rabu sore, developer membuat versi kode untuk `f1` dan `f3`: pita warna, garis, dan teks, ditambah ornamen dari satu SVG lilin dan bintang sederhana. `f2` dengan masker lengkung juga bisa dibuat dengan path canvas. Hasilnya lebih polos tetapi konsisten, dan menjadi cadangan.

### 5.2 Arsitektur sistem tema

**Prinsip:** satu mesin photobooth, banyak tema. Tema berisi data: token, font, bingkai, teks, dan perilaku. Kode tidak boleh berisi `if (tema === 'natal')`.

**File baru**
1. `frontend/js/photobooth-themes.js`: registri tema dalam bentuk objek JS, bukan JSON yang di-fetch, supaya tidak ada request tambahan dan tetap jalan kalau halaman sudah termuat lalu jaringan putus.
   ```js
   window.PB_DEFAULT_THEME = 'natal-2026';
   window.PB_THEMES = {
     'kp45': {
       label: 'KP45', mode: { station: 'kertas', output: 'kertas' },
       css: '/static/assets/photobooth/themes/kp45/theme.css',
       fonts: ['800 68px "Bricolage Grotesque"', '700 20px "JetBrains Mono"'],
       brand: { mark: 'KP45', org: 'KOMISI PEMUDA GKI BROMO MALANG', title: 'KP45 Photobooth', filePrefix: 'KP45' },
       frames: [ { id: '3-strip', poses: 3, renderer: 'kp45-3strip' }, /* 4-strip, 2x2-grid, single-wide */ ],
       capture: { timerSec: 3, preFlash: { enabled: false }, tone: 'natural' },
       review: { autoNextMs: 3500 }, result: { autoResetSec: 45, celebration: 'confetti', animation: 'print-slide' },
       ui: { showKioskLink: true }, captionPresets: null /* KP45 memakai input bebas */
     },
     'natal-2026': {
       label: 'Natal Pemuda 2026', mode: { station: 'malam', output: 'kertas' },
       css: '/static/assets/photobooth/themes/natal-2026/theme.css',
       fonts: ['400 64px "DM Serif Display"', '700 20px "Plus Jakarta Sans"'],
       event: { title: 'Natal Pemuda 2026', date: '12 Desember 2026 · Malang', verse: '…' },
       frames: [ { id: 'f1', poses: 3, renderer: 'spec', canvas: [1080, 1920],
                   underlay: 'frames/f1.underlay.png', overlay: 'frames/f1.overlay.png', thumb: 'frames/f1-thumb.png',
                   slots: [[160,24,760,570],[160,610,760,570],[160,1196,760,570]],
                   texts: [ { bind: 'caption', x: 540, y: 1830, font: '400 44px "DM Serif Display"', color: '--c-cokelat' }, … ] }, … ],
       capture: { timerSec: 3, preFlash: { enabled: true, color: '#FFF3DC', leadMs: 350 }, tone: 'hangat' },
       …
     }
   };
   ```
2. `frontend/assets/photobooth/themes/<id>/theme.css`: token primitif dan semantik sebagai CSS custom properties di `:root[data-pb-theme="<id>"]`, plus `@font-face` (P1, setelah font di-self-host).

**File yang diubah**

| File | Baris | Perubahan |
|---|---|---|
| `frontend/photobooth.html` | `8` | `<title>` diisi dari tema saat boot |
| | `10-13` | Link Google Fonts statis diganti pemuatan font per tema. P0 masih lewat Google Fonts dengan URL dari tema. P1 self-host. |
| | `16-48` | `tailwind.config` memetakan warna ke variabel: `pb: { bg: 'var(--pb-bg)', surface: 'var(--pb-surface)', text: 'var(--pb-text)', primary: 'var(--pb-primary)', … }`. Palet `merdeka` dan `boxShadow.pesta` pindah ke `kp45/theme.css` sebagai variabel (`--pb-shadow`). |
| | sebelum `</head>` | Skrip inline 10 baris yang membaca `?tema=`, memvalidasi terhadap `PB_THEMES`, memasang `data-pb-theme` di `<html>`, dan menyuntik `<link rel=stylesheet>` tema. Skrip ini berjalan sebelum paint supaya tidak ada kedipan tema lama. |
| | `79-101` | Header: wordmark dari `brand`, tombol absen bersyarat `ui.showKioskLink` |
| | `104-264` | Layar sambutan disusun ulang (§4.1). Kartu tata letak dibuat dari `theme.frames` oleh JS, bukan ditulis di HTML. Pilihan kamera, cermin, dan jeda pindah ke `<dialog id="operator-panel">`. |
| | `266-373` | Kamera: kelas `merdeka-*` diganti `pb-*`, hitung mundur dipindah ke bawah, overlay flash penuh viewport ditambahkan (`#screen-flash` di luar `<main>`) |
| | `379-543` | Modal hasil disederhanakan (§4.5). Hapus `#stitch-photostrip-wrapper` (437-478) dan input pesan (498-508). `&times;` diganti SVG. |
| | `49` | SweetAlert2 dihapus dari halaman ini |
| `frontend/js/photobooth.js` | `62-76` | State tambahan: `theme`, `selectedFrame`, `selectedCaption` |
| | `131-139` | Pemilihan tata letak berbasis `theme.frames` |
| | `141-156, 340-351, 1314-1324` | String kelas warna diganti toggle atribut (`aria-pressed`, `data-state`) yang distyle CSS tema. JS tidak lagi menyimpan nama warna. |
| | `185-196` | Emoji dihapus dari label kamera |
| | `275-305` | `Swal.fire` diganti panel error inline + tombol coba lagi |
| | `455-457, 537-544` | `preFlash()` sebelum `captureSingleFrame()` |
| | `549-583` | Nada warna di `captureSingleFrame` sesuai `theme.capture.tone` |
| | `605-643` | `renderCompositeStripCanvas()` menjadi dispatcher: `renderer: 'spec'` → `renderFromSpec(frame, poses, texts)` yang baru (sekitar 80 baris: underlay → slot `drawImageCover` → overlay → teks). `'kp45-*'` → fungsi lama **tanpa diubah** (645-1012). |
| | `1015-1095` | GIF: bingkai GIF diambil dari `frame.gif` kalau ada. Kalau tidak ada, pakai versi sederhana (latar `--pb-bg` output + teks judul). |
| | `1144-1200` | Upload memakai pesan yang sudah dipilih di awal. Tambahkan `theme` ke payload (diabaikan server di P0). QR tidak dirender sebelum respons sukses. Tambahkan `retryUpload()`. |
| | `1203-1266` | Hapus cabang DOM stitch. Selalu `resultStripImg.src = dataUrl`. Confetti dan suara printer bersyarat tema. |
| | `1331-1351` | Listener input pesan di modal dihapus |
| | awal file | `await document.fonts.load(...)` untuk setiap entri `theme.fonts` sebelum render pertama, dengan batas 1,5 detik. Lewat dari itu, render dengan fallback dan catat peringatan (A7). Aset `underlay` dan `overlay` dimuat lebih dulu saat halaman dibuka. |
| `routers/pages.py` | `17-18` | `HTTPException` diganti `HTMLResponse(status_code=404)` dengan template nonaktif mode kertas |
| `routers/photobooth.py` | `142-287` | Halaman `/p` memakai token kertas. Teks judul dan prefix nama file diambil dari dict kecil `PUBLIC_PAGE[THEME]`. `THEME = os.getenv("PHOTOBOOTH_THEME", "kp45")`. "Booth →" dihapus. |
| | `290-316` | Halaman tidak ditemukan disesuaikan |
| `core/flags.py` | `64` | Label saklar "KP45 Photobooth" → "Photobooth". **Key `photobooth` tidak diubah.** (P1) |
| `tests/test_e2e_playwright.py` | `71, 75` | Selector teks diganti `data-testid="pb-header"` dan `data-testid="pb-preview"`. Tambahkan tes `?tema=kp45` dan `?tema=natal-2026` yang memuat bingkai dan merender satu strip lewat `window.__photobooth`. |
| `scripts/audit/capture_ui.py` | `271-291` | Tambahkan potret `?tema=natal-2026` untuk pasangan sebelum/sesudah |

**Memilih tema aktif.** Urutan prioritas:
1. `?tema=<id>` di URL. Dipakai operator di stasiun dan untuk rollback cepat. ID yang tidak dikenal jatuh ke bawaan dan dicatat ke observability.
2. P1: `GET /api/photobooth/config` → `{ "theme": PHOTOBOOTH_THEME }` dari `.env`, supaya ganti tema tidak perlu deploy JS. Kalau request gagal, langsung pakai nomor 3.
3. `window.PB_DEFAULT_THEME` di `photobooth-themes.js`. Untuk acara ini diset `natal-2026` sejak deploy Kamis, lalu dikembalikan ke `kp45` (atau tema netral) setelah acara.
4. P2: pilihan tema di dashboard tab Kontrol. Tabel `feature_flags` hanya berisi boolean, jadi perlu tabel pengaturan bernilai teks. Ini tidak dikerjakan sebelum acara.

**Kembali ke KP45:** cukup `?tema=kp45`, atau ubah `PB_DEFAULT_THEME`. Keamanan jalur ini dijaga dua hal: fungsi render KP45 tidak diubah sama sekali (hanya dipanggil lewat dispatcher), dan ada tes yang merender strip KP45 dari 3 gambar uji tetap lalu membandingkannya dengan gambar acuan yang diambil **sebelum** refactor (toleransi piksel kecil).

**Menambah tema berikutnya** (Paskah, Gibbor, dll.): salin folder `themes/natal-2026/`, ganti token dan PNG, lalu tambahkan satu entri di `PB_THEMES`. Tidak ada perubahan di `photobooth.js`. Ini ukuran keberhasilan sistem tema.

### 5.3 Yang sengaja tidak dikerjakan

- UI tempel atau seret stiker.
- Editor bingkai di dashboard.
- Penyimpanan foto ke Supabase. Foto tetap di disk VPS seperti sekarang.
- Migrasi seluruh app ke token tiga lapis MASTERPLAN §7.2. Token photobooth ditulis dengan nama yang kompatibel (`--pb-*` semantik di atas primitif `--c-*`) supaya nanti bisa dinaikkan ke sistem global.

### 5.4 Bug yang diperbaiki sekalian (P0, karena tersentuh langsung)

1. Pesan di foto server berbeda dari layar (A5).
2. QR mengarah ke halaman booth sebelum dan saat upload gagal (A6).
3. Pratinjau strip 3-pose adalah DOM tiruan dengan tanggal Agustus dan kata "star" (A4).
4. Font canvas tidak ditunggu (A7).
5. Emoji dan `&times;` (A8), kelas mati dan jatah retake awal (A9).

---

## 6. Jadwal

Prioritas: **P0** wajib ada di acara. **P1** bagus kalau sempat, tetapi tidak boleh mengganggu P0. **P2** setelah acara.
Aturan: **feature freeze Kamis 10 Des pukul 21.00.** Jumat hanya perbaikan bug dari gladi. Sabtu tidak ada deploy kecuali rollback.

| Hari | Developer | Aset (multimedia) | Keputusan / operasional |
|---|---|---|---|
| **Sab 5 Des** | Rencana ini selesai. Tag git `photobooth-kp45-stable` di commit saat ini (titik rollback). Ambil gambar acuan strip KP45 untuk tes regresi. | Terima brief dan palet | Kirim pertanyaan §9 ke panitia |
| **Min 6 Des** | **P0** `photobooth-themes.js` + `theme.css` kp45 + skrip boot `?tema=`. Ganti kelas `merdeka-*` → `pb-*` tanpa perubahan visual. Dispatcher render (KP45 jalur lama). Cek: KP45 tampil identik. | Mulai `f1` Strip Lilin. Kirim draf malam. | Jawaban tema, ayat, dan perangkat ditunggu paling lambat malam ini |
| **Sen 7 Des** | **P0** `renderFromSpec` + template slot kosong untuk desainer. Bug A4-A9. Pilihan pesan pindah ke sambutan. QR setelah upload + coba lagi. `document.fonts.load`. Update tes E2E. | `f1` final, mulai `f2`, `f3` | Konfirmasi perangkat stasiun dan lampu |
| **Sel 8 Des** | **P0** `natal-2026/theme.css` (token §3). Restyle sambutan, kamera, tinjau, hasil (§4.1-4.5). Panel operator sederhana (`<dialog>`). Font DM Serif Display. | `f2`, `f3` final + thumbnail | — |
| **Rab 9 Des** | **P0** Flash layar + nada hangat. Halaman `/p` + halaman nonaktif + not-found. Pasang aset `f1`-`f3`. **P1** kalau sempat: vendoring qrcodejs, gifshot, Tailwind ke `frontend/js/vendor/`, self-host font. | Cadangan: kalau aset belum masuk sore ini, developer membuat versi kode | Uji coba sore di ruangan gelap mana pun dengan perangkat stasiun yang sebenarnya |
| **Kam 10 Des** | Uji penuh di perangkat stasiun + 3 HP (iPhone, Android baru, Android lama). Perbaikan. **Masukkan hasil audit UX** (§8). **P1:** `/api/photobooth/config`, Web Share file, label saklar. Deploy ke VPS, cek `PHOTOBOOTH_BASE_URL`. **Freeze 21.00.** | Revisi kecil dari uji | Operator membaca SOP singkat (§7) |
| **Jum 11 Des** | **Gladi di lokasi**, jam yang sama dengan acara (malam, lampu hias menyala). Setel `leadMs`, cek nada hangat, posisi lampu, sinyal. Perbaikan bug saja. Deploy final, tag `photobooth-natal-2026`. | Siaga revisi teks | Latih operator 15 menit, termasuk latihan rollback `?tema=kp45` |
| **Sab 12 Des** | Pagi: smoke test di produksi (satu sesi penuh, QR di 2 HP). Sore: pasang stasiun 2 jam sebelum acara, nyalakan saklar photobooth ≥1 jam sebelum (cache saklar 30 dtk). | — | Acara. Developer siaga di lokasi atau lewat telepon. |
| **Setelah acara (P2)** | Pilihan tema di dashboard, migrasi render KP45 ke `spec`, antrean upload offline (IndexedDB), service worker, retensi atau pembersihan folder upload, pindah aset 17-an ke `themes/merdeka/`, angkat token ke sistem global MASTERPLAN, kembalikan `PB_DEFAULT_THEME`. | Arsip aset Natal | Kumpulkan umpan balik operator dan tamu |

**Daftar P0 (ringkas):** sistem tema + KP45 tetap identik · token dan restyle Natal di 4 layar stasiun · 3 bingkai Natal lewat `renderFromSpec` · pesan dipilih sebelum foto · QR hanya setelah upload sukses + coba lagi · flash layar + nada hangat yang bisa dimatikan · `/p/{id}` dan halaman nonaktif mode kertas · nol emoji · `PHOTOBOOTH_BASE_URL` benar · tes E2E diperbarui · tag rollback.

**Daftar P1:** panel operator tekan-tahan · `/api/photobooth/config` · Web Share file · `f4` Strip Malam · vendoring pustaka dan font · pita offline + upload ulang otomatis · slider eksposur kamera · `prefers-reduced-motion` · label saklar.

### 6.0 Progres

| Tanggal | Selesai | Catatan |
|---|---|---|
| Min 6 Des | Seluruh baris Minggu: registri tema, `theme.css` kp45 dan natal-2026 (sementara, mode kertas), `?tema=`, kelas `pb-*`, dispatcher render. Ditarik dari Senin: `renderFromSpec` dengan 3 bingkai Natal versi kode, `document.fonts.load` (A7), template slot untuk desainer di [`photobooth-natal/`](photobooth-natal/README.md). Dari audit: PB-03 (reset), PB-04, PB-17, PB-20, A4 (pratinjau tiruan dihapus). | KP45 identik piksel dengan acuan di 4 tata letak. ID bingkai Natal memakai ID kartu yang ada (`3-strip` = Strip Lilin, `single-wide` = Kartu Natal, `2x2-grid` = Empat Jendela). Kartu dari `theme.frames` tetap jadwal Selasa. |

| Min 6 Des (lanjutan) | Logika yang tetap terpakai apa pun bentuk flow baru: **PB-01** QR baru digambar setelah upload sukses (status "Menyiapkan kode QR...", gagal/20 dtk → "Kode QR belum jadi" + Coba lagi yang mengirim foto yang sama, jawaban upload sesi lama diabaikan). **PB-06** "Mulai Foto" terkunci sampai frame kamera pertama masuk; panel di tempat kamera dengan penyebab + Coba lagi; kamera tercabut menghentikan sesi. **PB-09** hitungan 60 dtk baru jalan setelah QR siap, ditahan saat QR gagal, diulang setiap sentuhan/ketikan. Celah 600 ms Batal-sebelum-sesi ditutup. | 6 tes E2E baru. KP45 tetap identik piksel. Belum: upload strip terpisah dari GIF (perlu ubah endpoint; GIF dibatasi 2,5 dtk jadi QR tertunda paling lama itu + waktu upload). Pesan yang diketik **sesudah** upload tidak ikut ke foto di `/p` (selesai sendiri saat pesan pindah ke sebelum foto). |

Sisa Senin: pilihan pesan pindah ke sambutan dan tempo PB-05. Keduanya menunggu sketsa flow baru.

### 6.1 Rencana cadangan saat acara

| Kejadian | Tanda | Tindakan operator | Waktu pulih |
|---|---|---|---|
| Tema Natal rusak (render error, layout pecah) | Strip kosong, error | Buka `/photobooth?tema=kp45`. Foto tetap jalan dengan bingkai lama. | <1 menit |
| Rilis Natal rusak total | Halaman tidak termuat | Developer deploy ulang tag `photobooth-kp45-stable` | 5-10 menit |
| Aset bingkai gagal dimuat | Bingkai polos | Pilih bingkai lain. `renderFromSpec` tetap menggambar foto, pita warna dari token, dan teks walau PNG gagal, jadi hasilnya polos tetapi utuh. | langsung |
| Internet venue putus | Status "Tautan belum bisa dibuat" | Pindah stasiun ke hotspot HP cadangan, lalu tekan "Coba lagi". Kalau tetap gagal: "Unduh di perangkat ini", foto dikumpulkan dan dibagikan lewat album bersama setelah acara (catat nama atau nomor tamu di kertas). | 1-3 menit |
| VPS mati | Upload gagal, halaman tidak bisa dimuat ulang | **Jangan muat ulang halaman** yang sudah terbuka. Foto dan unduhan lokal tetap jalan karena compositing di klien. Bagikan setelah acara. | — |
| Kamera mati atau salah pilih | Video hitam | Panel operator → pilih kamera lain. Cadangan: laptop atau tablet kedua yang sudah membuka photobooth. | 1 menit |
| Wajah terlalu gelap | Foto suram | Nyalakan atau dekatkan lampu. Kecerahan layar maksimal. Pastikan flash dan nada hangat aktif. Jeda 5 dtk agar grup tenang. | langsung |
| Flash membuat foto aneh (latar hitam, wajah pucat) | Hasil kontras berlebihan | Matikan flash di panel operator. Andalkan lampu. | langsung |
| QR tidak terbaca HP | Kamera HP tidak fokus | Ketik alamat pendek di bawah QR, atau naikkan kecerahan layar | langsung |

---

## 7. Checklist QA hari H

**Perangkat stasiun**
- [ ] Pengisi daya terpasang. Mode tidur dan screen saver mati. Notifikasi OS mati (Jangan Ganggu).
- [ ] Browser yang sama dengan saat gladi, versi terbaru, zoom 100%. Halaman dibuka dalam mode layar penuh (F11 atau kiosk mode).
- [ ] `/photobooth` terbuka tanpa `?tema=`, dan header menampilkan "Natal Pemuda".
- [ ] Izin kamera "selalu izinkan" untuk domain ini.
- [ ] Perangkat cadangan: laptop atau tablet kedua sudah membuka halaman yang sama.

**Kamera**
- [ ] Kamera yang benar terpilih di panel operator, cermin sesuai (tulisan di baju terbaca normal di hasil).
- [ ] Satu sesi penuh 3 pose berjalan, termasuk "Ulangi" satu kali.
- [ ] Cabut lalu pasang lagi kamera eksternal: stasiun menampilkan error + "Coba lagi", tidak memotret layar hitam (audit PB-06).
- [ ] Ketiga bingkai (`f1`, `f2`, `f3`) menghasilkan gambar dengan pesan dan tanggal 12 Desember.

**Pencahayaan**
- [ ] Lampu tambahan menyala, tidak memantul langsung di layar atau kacamata.
- [ ] Kecerahan layar maksimal.
- [ ] Uji flash on/off dan nada hangat on/off dengan satu orang berkulit gelap dan satu berkulit terang. Pilih kombinasi terbaik dan catat.
- [ ] Latar belakang tidak menghitam total dan lampu hias terlihat sebagai titik hangat.

**Jaringan**
- [ ] Stasiun tersambung (Wi-Fi gereja atau hotspot). Kecepatan unggah cukup untuk sekitar 1-3 MB per sesi.
- [ ] Hotspot cadangan siap dan kata sandinya dicatat operator.
- [ ] Uji upload saat Wi-Fi gedung sedang ramai (jemaat sudah datang), bukan hanya saat ruangan kosong (audit §5).
- [ ] Saklar photobooth di dashboard ON (≥1 jam sebelum acara).

**QR dan halaman HP**
- [ ] QR muncul hanya setelah "Tautan siap".
- [ ] Dipindai dari iPhone (Safari) dan Android (Chrome), termasuk satu HP lama: halaman `/p` terbuka, "Simpan foto" berhasil ke galeri, "Bagikan" membuka WhatsApp.
- [ ] Domain di QR adalah domain publik, bukan IP:8000 (`PHOTOBOOTH_BASE_URL`).
- [ ] Pindai dari jarak sekitar 60 cm dalam kondisi lampu acara.
- [ ] Data seluler: buka `/p` dengan Wi-Fi HP dimatikan (tamu tidak selalu tersambung ke Wi-Fi gereja).

**Rollback**
- [ ] Operator tahu cara membuka `?tema=kp45` (bookmark disiapkan di browser stasiun).

---

## 8. Titik integrasi dengan hasil audit

### 8.0 Hasil audit sudah masuk (6 Des)

Audit selesai: [AUDIT_PHOTOBOOTH_UX.md](audit-ui/AUDIT_PHOTOBOOTH_UX.md), 24 temuan (PB-01 s.d. PB-24). Pemetaan temuan wajib-sebelum-acara ke rencana ini:

| Audit | Masalah | Status di rencana ini | Keputusan |
|---|---|---|---|
| PB-02 | QR jatuh ke `http://<ip>:8000` kalau `PHOTOBOOTH_BASE_URL` kosong | Sudah tercatat (§1) | **P0, hari ini:** cek `.env` VPS |
| PB-01 | QR menunjuk halaman stasiun sampai upload selesai, tetap salah kalau gagal | Sudah P0 (QR hanya setelah upload sukses + coba lagi) | Tetap P0 |
| PB-03 | Pesan tidak dikosongkan saat reset, dan tidak ikut ke versi HP/GIF | Sebagian: pesan dipilih sebelum foto menyelesaikan masalah upload | P0: tambah reset kolom pesan. Opsi lain dari audit: caption diatur operator saja (perlu keputusan user) |
| PB-04 | Foto akhir tersimpan tercermin, tulisan backdrop terbalik | **Belum ada** | **Tambah ke P0** (S). Pratinjau boleh cermin, berkas akhir tidak (`photobooth.js:573-577`) |
| PB-05 | Tempo terlalu cepat dari jarak 1-2 m | Bertentangan: rencana memangkas tinjau ke 2,5 dtk | **Ikut audit:** layar "Bersiap" 5 dtk, tinjau besar 4-5 dtk, pemicu Spasi/Enter/clicker |
| PB-06 | Kamera ditolak/tercabut tetap memotret layar hitam | Sebagian (§4.7 state error) | P0: kunci "Mulai" sampai kamera siap, tangani kamera terputus |
| PB-08 | Tombol terbesar di layar hasil mengunduh ke laptop stasiun | Sebagian (§4.5) | P0: layar hasil berpusat pada QR, tombol unduh disembunyikan di stasiun |
| PB-11 | `/p/`: simpan di iPhone masuk Files, "Bagikan" hanya tautan | Sebagian (§4.6) | P0: share file gambar (Web Share API level 2), petunjuk tekan-tahan, hapus "Booth →" |
| PB-09 | Reset otomatis 45 dtk jalan terus walau ada interaksi | Rencana: 60 dtk | P0: hitung ulang saat ada interaksi, mulai hitung setelah QR siap |
| PB-10 | Kontrol operator dan "Absen Wajah" terlihat tamu | Sudah: panel operator (§4.1) | Tetap P0, termasuk sembunyikan "Absen Wajah" |
| PB-07 | 5 CDN, Tailwind runtime 407 KB | **Belum ada** | **Tambah ke P0** (S): 4 pustaka JS ke `frontend/vendor/`. Build CSS Tailwind tetap P2 |
| PB-20 | "KP45" 36x dan "MALANG" 21x tersebar di 3 berkas | Sejalan dengan registri tema (§5) | P0, kerjakan bersama fondasi tema hari Minggu |
| PB-17 | Emoji di UI | Sudah P0 | Tetap |

**Jadwal:** audit mengusulkan gladi Kamis dan freeze Jumat. Rencana ini memilih freeze Kamis 21.00 dan gladi Jumat malam, supaya gladi menguji build yang sama persis dengan yang dipakai saat acara, pada jam dan pencahayaan yang sama. Jadwal §6 tetap berlaku. Tambahan pekerjaan dari tabel di atas (PB-04, PB-05, PB-07, PB-09, PB-11) masuk ke Senin 7 (perbaikan bug) dan Rabu 9 (halaman `/p`).

**Daftar periksa operator dari audit** (§5 laporan audit) digabung ke checklist QA hari H di §7.

### 8.1 Aturan integrasi (ditulis sebelum audit selesai)

Aturan berikut dipakai untuk memasukkan hasil audit:

1. **Slot waktu:** Kamis 10 Des pagi (§6). Temuan yang masuk setelah freeze Kamis 21.00 otomatis menjadi P2, kecuali temuan yang memblokir sesi foto.
2. **Aturan prioritas:** temuan K1/K2 di jalur sambutan → foto → QR yang bisa dikerjakan ≤ setengah hari menjadi P0. Yang lebih besar menjadi P1 atau P2. Temuan K3/K4 menjadi P2.
3. **Keputusan di rencana ini yang boleh diubah audit** (tanpa mengubah sistem tema):
   - Lama tinjau per pose (2,5 dtk) dan apakah tinjau per pose tetap ada, atau diganti tinjau sekali di akhir.
   - Jumlah bingkai (3) dan apakah pilihan bingkai perlu ada sama sekali.
   - Pesan dipilih sebelum foto. Kalau audit menemukan tamu ingin menulis sesudah melihat hasil, alternatifnya endpoint `PUT` untuk menimpa foto dengan `photo_id` yang sama. Ini menambah kerja server dan harus diputuskan paling lambat Senin.
   - Lama reset otomatis (60 dtk).
   - Posisi dan ukuran hitung mundur, QR, dan tombol.
   - Isi panel operator.
4. **Yang tidak boleh berubah karena audit:** compositing tetap 100% di klien, nol emoji, kontras sesuai §3.2, dan semua tampilan lewat token tema (tidak ada warna langsung di markup).
5. **Pemetaan ke layar:** setiap temuan audit dipetakan ke subbagian §4.1-§4.7, dan nomornya dicatat di kolom baru "Audit #" saat file audit tersedia.

---

## 9. Pertanyaan terbuka untuk user

Dibutuhkan paling lambat **Minggu 6 Des malam**, kecuali yang ditandai.

1. **Tema dan ayat resmi** Natal Pemuda 2026. Apa judul acaranya dan ayat apa (versi terjemahan TB)? Ini menentukan teks di `f2` dan chip pesan.
2. **Perangkat stasiun:** laptop (merek, Mac atau Windows), tablet, atau HP? Kamera bawaan atau eksternal (iPhone Continuity, webcam USB)? Browser apa? Jawaban ini menentukan apakah flash layar efektif dan apakah `ctx.filter` tersedia.
3. **Lampu:** apakah ada ring light atau lampu LED yang bisa dipinjam? Kalau tidak ada, apakah ada anggaran sewa?
4. **Jumlah tamu** kira-kira? Satu stasiun atau dua? (Satu stasiun kira-kira 50-60 sesi per jam.)
5. **Printer:** perlu cetak di tempat? Rencana ini mengasumsikan **tidak**. Kalau perlu, ukuran kertas (4R, strip 2×6) mengubah ukuran canvas, dan harus diputuskan Senin.
6. **Operator:** siapa, berapa orang, dan bisa ikut gladi Jumat malam?
7. **Gladi:** apakah ruangan acara bisa dipakai Jumat 11 Des malam dengan lampu hias menyala?
8. **Jaringan venue:** ada Wi-Fi gereja yang stabil di titik stasiun? Ada hotspot cadangan?
9. **Aset:** siapa di multimedia yang bisa membuat 3 bingkai PNG sampai Rabu 9 Des? Ada logo KP resmi yang boleh dipakai (KATALOG P1)?
10. **Retensi foto:** berapa lama foto boleh disimpan di server? Perlu kalimat "foto dihapus setelah 30 hari" di halaman `/p`?
11. **Setelah acara:** tema bawaan kembali ke KP45, atau dibuat tema netral "KP Bromo" untuk dipakai di luar acara khusus?

---

## Lampiran A: Rujukan baris kode

- Kelas warna di string JS: `frontend/js/photobooth.js:145-154, 340-351, 1314-1324`
- Emoji: `frontend/js/photobooth.js:190-194`, `frontend/photobooth.html:502`
- Flash: `frontend/js/photobooth.js:455-457, 537-544`
- Render KP45 (dipertahankan apa adanya): `frontend/js/photobooth.js:645-1012`
- GIF: `frontend/js/photobooth.js:1015-1141`
- Upload dan QR: `frontend/js/photobooth.js:1144-1302`
- Pratinjau DOM tiruan: `frontend/photobooth.html:437-478`
- Saklar halaman: `routers/pages.py:13-19`, label `core/flags.py:63-67`
- Halaman publik: `routers/photobooth.py:127-316`, URL QR `:29-43`
- Tes yang perlu disesuaikan: `tests/test_e2e_playwright.py:64-175`, `tests/test_photobooth_api.py`

## Lampiran B: Cara menghitung kontras

Luminans relatif WCAG 2.x: kanal sRGB dilinierkan (`c/12.92` jika ≤0.03928, selain itu `((c+0.055)/1.055)^2.4`), `L = 0.2126R + 0.7152G + 0.0722B`, rasio `(L1+0.05)/(L2+0.05)`. Semua angka di §3.2 dihitung dengan rumus ini dari hex di §3.1. Kalau hex final dari desainer berbeda, hitung ulang sebelum Selasa 8 Des.
