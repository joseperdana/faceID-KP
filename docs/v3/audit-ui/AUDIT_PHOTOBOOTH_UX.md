# Audit UX Photobooth

**Tanggal audit:** 6 Desember 2026, enam hari sebelum Natal Pemuda (Sabtu, 12 Desember 2026 malam)
**Cakupan:** stasiun `/photobooth` (`frontend/photobooth.html`, `frontend/js/photobooth.js`), endpoint upload dan halaman publik `/p/{id}` (`routers/photobooth.py`), saklar fitur (`routers/pages.py`, `core/flags.py`), dan jalur operator dari dashboard.
**Kerangka:** 10 heuristik Nielsen (H1–H10, daftar di akhir dokumen), pedoman `ui-ux-pro-max` (target sentuh 44 px, status loading, fokus, viewport, reduced motion), dan standar `anti-ai-slop-design` (nol emoji, ikon SVG, kontras).
**Batas:** audit ini tidak merancang tema Natal. Temuan visual hanya dicatat sejauh memengaruhi alur.

## Cara audit dilakukan

App **dijalankan** secara lokal (uvicorn port 8001, terhubung ke Supabase produksi hanya untuk baca). Semua state dipotret dengan Chromium headless, kamera palsu, dan skrip sekali pakai berpola `scripts/audit/capture_ui.py`. Pengamannya sama: setiap request non-GET ke `/api/*` digagalkan sebelum keluar, termasuk `/api/rum` dan `/api/client-error`, dan upload foto dijawab tiruan. Tidak ada data produksi yang berubah. Foto contoh untuk `/p/a0d17000` dibuat sementara lalu dihapus.

Catatan lingkungan:
- Saklar `photobooth` di produksi saat ini **mati**. `/photobooth` membalas 404 JSON, jadi stasiun dipotret lewat `/static/photobooth.html`, berkas yang sama.
- Font Google tidak termuat di Chromium headless, sehingga teks mono di screenshot tampil sebagai Courier. Ini artefak lingkungan audit, bukan temuan.
- Kamera palsu menampilkan pola hijau. Waktu kamera siap untuk webcam sungguhan perlu diukur ulang saat gladi.

Screenshot baru: `docs/v3/audit-ui/screens/pb-audit-*.png` (31 berkas; desktop 1440×900 `-desk`, tablet 1024×768 `-tab`, HP 390×844 `-hp`).

---

## 1. Ringkasan eksekutif

1. **QR di layar hasil bisa membawa tamu ke tempat yang salah.** QR langsung digambar berisi alamat stasiun (`/static/photobooth.html` atau `/photobooth`), lalu baru diganti ke `/p/{id}` setelah upload selesai. Kalau upload gagal, QR yang salah itu tetap tampil dan tidak ada pesan apa pun. Tamu yang memindai terlalu cepat atau saat upload gagal membuka halaman photobooth di HP-nya, lengkap dengan permintaan izin kamera (PB-01). Di VPS, alamat QR juga bergantung pada `PHOTOBOOTH_BASE_URL` yang tidak tercatat di dokumen mana pun. Tanpa variabel itu, QR menunjuk ke `http://<ip>:8000`, port yang tidak bisa dijangkau dari luar server (PB-02).
2. **Pesan custom berpindah ke tamu berikutnya dan tidak pernah sampai ke HP.** Kolom pesan ada di layar hasil, setelah upload sudah dikirim. Pesan yang diketik hanya masuk ke unduhan lokal di laptop stasiun. Saat sesi direset, isi kolom tidak dikosongkan, sehingga strip rombongan berikutnya otomatis memakai pesan rombongan sebelumnya (PB-03).
3. **Foto tersimpan dalam keadaan tercermin.** Pratinjau dicerminkan seperti cermin, dan hasil akhirnya juga. Tulisan di backdrop, spanduk "Selamat Natal", atau kaus akan terbaca terbalik di strip yang dibawa pulang (PB-04).
4. **Tempo sesi tidak cocok dengan stasiun yang dioperasikan dari jarak 1–2 m.** Orang yang mengetuk "Mulai Foto" hanya punya sekitar 3,6 detik untuk kembali ke posisi. Jendela "Ulangi Pose" tertutup sendiri setelah 3,5 detik, dengan pratinjau 64×48 px yang tidak terbaca dari jarak berdiri. Tidak ada pemicu keyboard atau clicker (PB-05).
5. **Kamera gagal tidak menghentikan sesi.** Saat izin ditolak atau kamera tercabut, tombol "Mulai Foto" tetap menjalankan hitung mundur, memotret layar hitam, lalu mengunggahnya. Dialog error tidak punya tombol coba lagi, dan dropdown kamera tertahan di "Memuat Kamera..." (PB-06).
6. **Layar hasil menonjolkan tindakan yang salah.** Tombol terbesar di layar hasil adalah "UNDUH PHOTO STRIP", yang menyimpan foto ke folder Downloads laptop stasiun, bukan ke HP tamu. QR, satu-satunya jalan foto sampai ke HP tamu, berada di kartu kecil di kiri tanpa langkah-langkah (PB-08). Di HP, "Simpan Foto" di iPhone masuk ke app Files, bukan Galeri/Foto, dan petunjuk "tekan & tahan" ditulis 10 px abu-abu (PB-11).
7. **Stasiun lumpuh tanpa internet yang stabil.** Halaman bergantung pada lima CDN, termasuk Tailwind runtime 407 KB. Saat CDN tidak terjangkau, halaman tampil sebagai HTML polos tanpa gaya (PB-07, `pb-audit-14-tanpa-internet-cdn-desk`).
8. **Temuan lama dari KATALOG.md masih ada semua**: emoji, JSON mentah saat nonaktif, hitung mundur menutupi chip di HP, dialog kamera tanpa coba lagi, dan tautan "Booth →" di halaman publik. Belum ada yang dibereskan (bagian 4).

---

## 2. Peta alur saat ini

### 2a. Tamu (jalur bawaan: 3 pose, jeda 3 detik)

```mermaid
flowchart TD
    A([Tamu tiba di stasiun]) --> B[Layar sambutan<br/>pratinjau kamera + 4 kartu tata letak<br/>+ 2 pilihan jeda + tombol Mulai Foto]
    B -->|opsional: 1 ketuk| B1[Pilih tata letak<br/>dua kartu sama-sama berlabel '4 Pose']
    B -->|opsional: 1 ketuk| B2[Pilih jeda 3 atau 5 detik]
    B1 --> C
    B2 --> C
    B -->|1 ketuk| C[Mulai Foto]
    C -->|0,6 dtk| D[Hitung mundur 3 dtk<br/>orang yang mengetuk harus kembali ke posisi]
    D --> E[Jepret + kilat di jendela kamera]
    E --> F{Review 3,5 dtk<br/>gambar mini 64x48 px}
    F -->|diam| G{Pose terakhir?}
    F -->|ketuk Ulangi, maks 2x per pose| D
    F -->|ketuk Lanjut| G
    G -->|belum| D
    G -->|ya| H[Strip dirangkai di Canvas ~60 ms<br/>layar hasil langsung tampil]
    H --> I[QR digambar berisi ALAMAT STASIUN]
    H -.latar belakang.-> J[Buat GIF maks 2,5 dtk<br/>lalu upload]
    J -->|sukses| K[QR diganti ke /p/id]
    J -->|gagal| L[Tidak ada pesan<br/>QR tetap alamat stasiun]
    H -->|opsional| M[Ketik pesan custom<br/>hanya masuk unduhan lokal<br/>tidak masuk versi HP]
    K --> N[Tamu memindai QR di HP]
    I -.dipindai terlalu cepat.-> X[HP membuka halaman photobooth<br/>dan meminta izin kamera]
    L -.dipindai.-> X
    N --> O[Halaman /p/id]
    O -->|Android| P[Simpan Foto: masuk folder Download]
    O -->|iPhone| Q[Simpan Foto: masuk app Files<br/>bukan Foto]
    O -->|tekan & tahan gambar| R[Simpan ke Foto<br/>petunjuknya 10 px abu-abu]
    H -->|45 dtk tanpa melihat interaksi| S[Reset ke layar sambutan<br/>pesan custom TIDAK dikosongkan]
```

**Jumlah langkah tamu**

| Bagian | Minimum | Realistis | Titik bingung |
|---|---|---|---|
| Di stasiun | 1 ketuk (Mulai Foto) | 3–5 ketuk (tata letak, jeda, Lanjut/Ulangi, pesan + mengetik) | dua kartu "4 Pose"; harus lari kembali ke posisi; review 3,5 dtk; pesan custom tidak jelas sampai ke mana |
| Di HP | 3 aksi (buka kamera HP, ketuk tautan QR, tekan & tahan → Simpan ke Foto) | 4–8 aksi di iPhone lewat tombol "Simpan Foto" (unduh → Files → cari → bagikan → Simpan Gambar) | QR yang dipindai terlalu cepat membuka stasiun; "Simpan Foto" iPhone tidak masuk Galeri; "Bagikan" hanya membagi tautan |
| Durasi | Sesi 3 pose: **22 dtk** terukur tanpa interaksi. 5 dtk × 3 pose ≈ 28 dtk; 4 pose ≈ 29 dtk | Satu rombongan ≈ 75–90 dtk termasuk layar hasil | Kapasitas teoretis ±40–45 rombongan per jam |

### 2b. Operator / multimedia

```mermaid
flowchart TD
    O1([Pengurus login dashboard]) --> O2[Tab Kontrol]
    O2 --> O3[Geser saklar KP45 Photobooth]
    O3 -->|cache flag sampai 30 dtk| O4[Buka /photobooth di laptop stasiun<br/>tautan di dashboard atau ketik alamat]
    O4 --> O5[Izinkan kamera di peramban]
    O5 --> O6[Pilih kamera di dropdown 28 px<br/>cek Mirror]
    O6 --> O7[Fullscreen dan cegah layar tidur: manual, tidak dibantu app]
    O7 --> O8([Stasiun siap])
    O8 --> O9{Antar sesi}
    O9 -->|tidak perlu apa-apa| O10[Reset otomatis 45 dtk]
    O9 -->|harus diingat| O11[Kosongkan kolom pesan custom<br/>bila tamu sebelumnya mengisi]
    O8 -.tidak terlihat.-> O12[Upload gagal, QR salah, kamera putus:<br/>tidak ada indikator untuk operator]
```

Operator butuh 6–7 langkah sebelum acara (login, tab, saklar, buka halaman, izin kamera, pilih kamera, fullscreen), dan **tidak punya cara melihat** apakah upload sukses, berapa foto masuk, atau apakah QR benar. Kalau tamu pergi di tengah sesi, sesi tetap jalan sampai selesai: pose diterima otomatis, strip kosong diunggah, lalu layar kembali setelah 45 detik. Di layar sambutan tidak ada timeout. Itu wajar, tetapi juga tidak ada wake lock, jadi laptop bisa tidur kalau antrean sepi.

### 2c. Jalur gagal (diuji)

| Kejadian | Yang terjadi sekarang | Bukti |
|---|---|---|
| Izin kamera ditolak | Dialog SweetAlert "Akses Kamera Diperlukan" tanpa tombol coba lagi. Dropdown tertahan di "Memuat Kamera...". "Mulai Foto" tetap menjalankan sesi dan memotret layar hitam | `pb-audit-10-kamera-ditolak-desk`, `pb-audit-11-mulai-tanpa-kamera-desk`, `pb-audit-12-tanpa-kamera-lanjut-desk` |
| Kamera tercabut di tengah acara (USB, iPhone Continuity) | Tidak ada pendengar `ended` pada track. Jendela kamera menjadi hitam tanpa pesan | `js/photobooth.js` (tidak ada `onended`) |
| Tombol "Kamera" ditekan tamu | Pindah ke kamera lain di daftar, atau membalik `facingMode`, tanpa konfirmasi | `js/photobooth.js:221-234` |
| Upload gagal / server 500 / offline | Layar hasil tampak sama persis dengan saat sukses. QR tetap alamat stasiun | `pb-audit-09-upload-gagal-desk`, log: `upload_fail_qr = .../static/photobooth.html` |
| Server lambat | QR salah tampil selama GIF dibuat (maks 2,5 dtk) ditambah lama upload strip 1080×1920 JPEG q0,95 (±1–2 MB base64) | `pb-audit-04-hasil-menunggu-upload-desk` |
| CDN tidak terjangkau | Halaman tanpa gaya, ikon raksasa, tidak bisa dipakai | `pb-audit-14-tanpa-internet-cdn-desk` |
| Photobooth nonaktif | JSON mentah `{"detail":"Photobooth sedang tidak aktif."}` | `pb-audit-13-nonaktif-tab` |
| `/static/photobooth.html` saat nonaktif | Tetap terbuka (200). Saklar bisa dilewati | log `static_bypass_status = 200` |
| `/p/{id}` tidak ada | "Foto mungkin sudah kedaluwarsa", padahal foto tidak pernah kedaluwarsa. Tombol mengarah ke stasiun | `pb-audit-17-publik-tidak-ada-hp`, `routers/photobooth.py:305-306` |
| QR tidak bisa dipindai | Tidak ada alternatif: tidak ada tautan pendek yang bisa diketik dan tidak ada kode foto | `photobooth.html:402-418` |

---

## 3. Tabel temuan

Tingkat: **Kritis** = foto tidak sampai ke tamu atau sampai dalam keadaan salah; **Tinggi** = tamu atau operator salah langkah di jalur utama; **Sedang** = menghambat tetapi ada jalan keluar; **Rendah** = kosmetik atau jarang terjadi. Effort: **S** ≤ setengah hari, **M** 1–2 hari, **L** > 2 hari.

| ID | Judul | Tingkat | Heuristik | Bukti | Dampak ke pengguna | Rekomendasi | Effort |
|---|---|---|---|---|---|---|---|
| PB-01 | QR menunjuk alamat stasiun sebelum upload selesai, dan seterusnya bila upload gagal | **Kritis** | H1, H9 | `js/photobooth.js:1160` (`qr_url: window.location.href`), `:1249`, `:1190-1198` (gagal hanya `console.warn`); `pb-audit-04-hasil-menunggu-upload-desk`, `pb-audit-09-upload-gagal-desk` | Tamu memindai, HP membuka halaman photobooth dan meminta izin kamera. Foto tidak didapat, dan tidak ada yang tahu | Jangan gambar QR sebelum upload sukses. Tampilkan status "Menyiapkan kode QR…" di tempat QR. Saat gagal: pesan "Kode QR belum jadi" + tombol **Coba lagi** yang mengirim ulang base64 yang sudah disimpan, dan tahan reset otomatis. Upload strip lebih dulu, GIF menyusul di request kedua supaya QR tidak menunggu GIF. Turunkan kualitas JPEG ke ~0,88 | S–M |
| PB-02 | Basis URL QR bergantung pada `PHOTOBOOTH_BASE_URL` yang tidak terdokumentasi | **Kritis** (perlu dicek di VPS) | H9 | `routers/photobooth.py:29-43`; uvicorn di VPS terikat `127.0.0.1:8000` (`scripts/deploy_vps.sh:79`); variabel tidak ada di `.env` lokal, contoh env, maupun `PANDUAN_DEVOPS.md` | Tanpa variabel itu, semua QR menunjuk `http://<ip-server>:8000/p/…`, yang tidak terjangkau dari HP. Semua tamu gagal | Cek `.env` di VPS hari ini. Perbaikan permanen: susun URL dari `request.base_url` dengan header proxy (`--proxy-headers` / `X-Forwarded-Proto`), atau biarkan klien membentuk `location.origin + view_url`. Tambahkan ke daftar periksa gladi: pindai QR dengan HP memakai data seluler, bukan Wi-Fi yang sama | S |
| PB-03 | Pesan custom: terbawa ke tamu berikutnya, dan tidak masuk versi HP maupun GIF | **Tinggi** | H1, H5, H3 | Kolom pesan hanya di layar hasil (`photobooth.html:498-508`). Caption dibaca saat upload dikirim (`js:1145`, `:1185`). Pesan yang diketik hanya memperbarui `href` unduhan lokal (`js:1331-1351`). `closeResultModal` tidak mengosongkan kolom (`js:1369-1373`). Log: `caption_after_close = "Natal Pemuda 2026"`; `pb-audit-07-pesan-diketik-desk`, `pb-audit-08-kembali-sambutan-desk` | Tamu mengetik nama gengnya, memindai QR, lalu fotonya di HP tanpa pesan itu. Rombongan berikutnya mendapat pesan rombongan sebelumnya di strip mereka | Untuk Natal: hapus kolom pesan dari tamu. Caption acara diatur operator, dan tamu tidak perlu mengetik di laptop orang lain. Kalau tetap ingin ada: pindahkan ke sebelum foto, kosongkan di `returnToWelcomeStage`, dan upload ulang bila diubah | S |
| PB-04 | Foto akhir tercermin; tulisan di backdrop terbalik | **Tinggi** | H2 | `js/photobooth.js:573-577` (`captureSingleFrame` membalik bila `isMirrored`), bawaan `isMirrored = true` (`:64`, `:266`) | Spanduk, backdrop "Selamat Natal", nama di kaus, dan logo terbaca terbalik di strip yang dibagikan | Cerminkan pratinjau saja, simpan hasil tanpa cermin (perilaku kamera depan ponsel). Tombol "Mirror" hanya mengubah pratinjau, dan sebaiknya disembunyikan dari tamu (PB-10) | S |
| PB-05 | Tempo tidak cocok untuk stasiun yang dipakai dari 1–2 m | **Tinggi** | H3, H7 | Jeda pertama 0,6 dtk + hitung mundur 3 dtk (`js:315`, `:68`); review 3,5 dtk (`js:385`); gambar review 64×48 px (`photobooth.html:312`); tidak ada `keydown` di seluruh berkas; `pb-audit-03-review-pose-desk` | Orang yang mengetuk tertinggal di foto pertama. Rombongan tidak sempat menilai hasil lalu berjalan ke layar untuk "Ulangi". Pose pertama sering terbuang | Sisipkan layar "Bersiap" 5 dtk sebelum pose pertama. Jadikan jeda bawaan 5 dtk dan hapus pilihan jeda dari tamu. Saat review, tampilkan foto yang baru dijepret **penuh di jendela kamera** selama 4–5 dtk. Tambahkan pemicu Spasi/Enter supaya clicker presentasi Bluetooth (yang mengirim tombol panah/PageDown) bisa dipakai | S |
| PB-06 | Kamera gagal/terputus tidak menghentikan sesi; dialog tanpa coba lagi | **Tinggi** | H9, H5, H1 | `js:275-305` (hanya `Swal.fire`), `:308-316` (Mulai tetap jalan), tidak ada handler `ended`; `pb-audit-10/11/12-*-desk`; log `denied_pose_text = "Pose 2 dari 3"` di layar hitam | Sesi berisi foto hitam diunggah. Operator baru sadar saat tamu protes | Nonaktifkan "Mulai Foto" sampai `video.readyState >= 2`. Ganti dialog dengan panel inline di jendela kamera: penyebab ("Kamera tidak terdeteksi" / "Izin kamera ditolak") + tombol **Coba lagi** + petunjuk untuk operator. Pasang `track.onended` untuk menghentikan sesi dan menampilkan panel yang sama | S |
| PB-07 | Stasiun bergantung pada 5 CDN dan Google Fonts | **Tinggi** (risiko acara) | H5 | `photobooth.html:13-52`; berat terukur: Tailwind runtime 407 KB, SweetAlert2 79 KB, gifshot 25 KB, qrcodejs 20 KB, confetti 8 KB (total 643 KB); `pb-audit-14-tanpa-internet-cdn-desk` | Wi-Fi gedung yang padat atau CDN yang lambat membuat halaman tampil polos, QR tidak tergambar (`QRCode` undefined), dan GIF hilang | Sebelum acara: simpan keempat pustaka JS di `frontend/vendor/` dan muat stasiun sekali sebelum acara. Setelah acara: ganti Tailwind CDN dengan CSS hasil build. Siapkan hotspot cadangan untuk laptop stasiun karena upload tetap butuh internet | S (vendor) / M (build CSS) |
| PB-08 | Layar hasil menonjolkan unduhan ke laptop stasiun; QR tidak dijelaskan | **Tinggi** | H2, H8, H6 | Tombol merah terbesar "UNDUH PHOTO STRIP" dan "Unduh Animated GIF" (`photobooth.html:511-528`); subjudul "unduh ke galeri ponsel" (`:386`); QR 135 px di kartu kiri (`js:1275`); `pb-audit-05-hasil-sukses-desk` | Tamu mengetuk Unduh dan mengira foto sudah masuk HP-nya. Foto menumpuk di Downloads laptop (masalah privasi). Pengguna baru tidak tahu harus memindai pakai apa | Di mode stasiun: sembunyikan kedua tombol unduh. Jadikan QR pusat layar (±260 px) dengan tiga langkah bernomor: "Buka kamera HP → arahkan ke kode → ketuk tautan". Tampilkan tautan pendek atau kode foto di bawah QR sebagai cadangan. Hapus kolom pesan (PB-03) | S–M |
| PB-09 | Reset 45 dtk tidak peduli interaksi; label "Reset" membingungkan | Sedang | H1, H3 | `js:1265`, `:1353-1367`; log `timer_while_typing = ["42s","39s"]`; `photobooth.html:390-393` | Layar menutup saat tamu masih mengetik atau sedang menunggu halaman QR terbuka di HP. Foto hilang dari layar | Mulai ulang hitungan setiap ada sentuhan/ketik. Jangan menghitung sebelum QR siap. Tulis "Layar kembali ke awal dalam 45 detik", dengan tombol "Selesai" yang jelas | S |
| PB-10 | Kontrol operator terbuka untuk tamu; ada jalan keluar dari stasiun | Sedang | H8, H5 | Dropdown kamera, Mirror, Kamera (`photobooth.html:120`, `:139-152`, `:338-351`); 4 kartu tata letak dengan dua label "4 Pose" tanpa nama (`:183-221`); pilihan jeda (`:227-245`); tautan "Absen Wajah" ke kiosk (`:94`); kiosk absen menautkan ke photobooth (`index.html:90`) | Tamu iseng mengganti kamera atau mematikan cermin. Ada yang menekan "Absen Wajah" dan stasiun berpindah ke kiosk absensi. Sebelum memotret, tamu harus memilih di antara 8 kontrol | Buat mode stasiun (mis. `?stasiun=1` atau tekan lama logo): kontrol kamera, cermin, dan jeda pindah ke panel operator. Tamu hanya melihat maksimal 2 tata letak bernama ("Strip 3 foto", "Kisi 4 foto") dan satu tombol Mulai. Hapus tautan "Absen Wajah" di mode stasiun | S–M |
| PB-11 | Halaman HP `/p/{id}`: simpan ke galeri tidak jelas, Bagikan hanya berbagi tautan | **Tinggi** | H2, H6, H9 | `routers/photobooth.py:220` (atribut `download` → iPhone menyimpan ke Files), `:236` (petunjuk tekan & tahan 10 px `text-slate-500`), `:267-282` (share URL; di `http` `navigator.share`/`clipboard` tidak tersedia, error tidak ditangani), `:195` "Booth →"; `pb-audit-15-publik-hp` | Remaja iPhone menekan "Simpan Foto" dan tidak menemukannya di Galeri. "Bagikan" ke Instagram Story tidak membawa gambar | Tombol utama "Simpan ke Galeri": pakai `navigator.share({ files: [File] })` bila `canShare` mendukung (lembar bagi iOS/Android menyediakan "Simpan Gambar"). Fallback ke unduhan + petunjuk tekan & tahan berukuran 14 px dengan ikon. Hapus "Booth →". Tangani error share/clipboard dengan pesan yang terlihat | S–M |
| PB-12 | State nonaktif dan "foto tidak ditemukan" tidak didesain | Sedang | H9, H4 | `routers/pages.py:17-18` (JSON mentah); `routers/photobooth.py:290-311`; `pb-audit-13-nonaktif-tab`, `pb-audit-17-publik-tidak-ada-hp` | Operator yang membuka stasiun sebelum saklar menyala melihat JSON dan mengira server rusak. Tamu diarahkan ke stasiun | Halaman HTML "Photobooth belum dibuka" dengan petunjuk untuk pengurus ("nyalakan di Dashboard → Kontrol, tunggu 30 detik, muat ulang"). Halaman 404 foto: hapus kata "kedaluwarsa", ganti CTA dengan "Minta panitia memindai ulang" | S |
| PB-13 | Hitung mundur: menutupi chip pose di HP, terus memantul | Sedang | H1 | `photobooth.html:299-303` (`animate-bounce`, lingkaran 144 px di jendela 300 px); `pb-audit-02-hitung-mundur-hp` | Di HP, "Pose 1 dari 3" tertutup. Angka yang terus bergerak lebih sulit dibaca dari jauh | Ganti pantulan dengan satu animasi skala singkat per detik. Hormati `prefers-reduced-motion`. Pindahkan chip pose ke bawah jendela atau sembunyikan saat hitung mundur. Tampilkan "Pose 1/3" di dalam lingkaran hitung mundur | S |
| PB-14 | Istilah Inggris campur aduk dan teks terlalu kecil untuk jarak 1–2 m | Sedang | H2, H4 | "Retake: 2x", "Mirror", "Photo Strip HD", "Animated GIF", "Custom Message", "Live preview", "Reset", "Preview Kamera", "Jeda Countdown Waktu", "SCAN DI HP", "UNDUH PHOTO STRIP"; ukuran 9–12 px (`photobooth.html:115`, `:134`, `:159`, `:171`, `:315`, `:412-416`) | Pengguna pertama kali menebak arti tombol. Dari jarak berdiri hanya tombol Mulai dan angka hitung mundur yang terbaca | Satu bahasa: "Ulang (2 kali lagi)", "Strip foto", "GIF bergerak", "Tulisan di foto". Teks tamu minimal 16 px, instruksi utama 24 px+, sisanya disembunyikan | S |
| PB-15 | Target sentuh di bawah 44 px | Sedang | H7 | Terukur di 1024×768: dropdown kamera 144×28, Mirror 83×32, Kamera 92×32, jeda 215×40, Batal ±32 px tinggi, Ulangi/Lanjut ±36 px, tombol tutup `×` ±32 px; HP `/p/`: tab 101×28, "Booth →" 50×16 | Salah ketuk di layar sentuh, terutama "Batal" yang bersebelahan dengan titik pose | Minimal 48 px tinggi untuk semua kontrol tamu, 64 px untuk Mulai/Lanjut/Ulangi di stasiun | S |
| PB-16 | Aksesibilitas dasar belum ada | Sedang | H4 | Nol atribut `aria-*`/`role` di `photobooth.html`; modal tanpa `aria-modal`, jebakan fokus, atau Escape (`:379`); `×` tanpa label (`:394`); `focus:outline-none` di dropdown (`:120`); kartu tata letak tanpa `aria-pressed`; hitung mundur tanpa `aria-live`; `user-scalable=no` di kedua halaman (`photobooth.html:7`, `routers/photobooth.py:149`); `text-slate-400` di atas putih ≈2,6:1 (`:505`, placeholder `:507`) | Pengguna yang memperbesar layar HP tidak bisa melakukannya di halaman foto. Navigasi keyboard tidak terlihat | Hapus `maximum-scale/user-scalable`. Tambahkan label, `aria-pressed`, `aria-live="assertive"` untuk hitung mundur, cincin fokus yang terlihat, dan Escape untuk menutup modal | S |
| PB-17 | Emoji di UI (melanggar CLAUDE.md) | Sedang | standar | `photobooth.html:502` (`✍️`), `js/photobooth.js:190-194` (`📱 💻 📷` di dropdown; log `"📷 fake_device_0"`), `photobooth.html:394` (`&times;` sebagai ikon) | Melanggar aturan "nol emoji" | Hapus prefiks emoji. Ganti `×` dengan ikon SVG berlabel | S |
| PB-18 | Tidak ada perlindungan mode kios | Sedang | H5 | Tidak ada `wakeLock`, `requestFullscreen`, atau penanganan `ended` di `js/photobooth.js`; sesi berjalan terus walau tamu pergi (`js:396-402`) | Laptop tidur saat antrean sepi. Kamera putus tidak ketahuan. Strip kosong ikut terunggah | Minta Wake Lock saat halaman dibuka. Tombol "Layar penuh" di panel operator. Batalkan sesi bila tidak ada wajah/gerak bisa ditunda; minimal jangan unggah otomatis sebelum layar hasil disentuh | S |
| PB-19 | Pratinjau di layar hasil tidak sama dengan berkas yang diterima | Sedang | H1 | Strip 3 pose dirender dari DOM terpisah (`photobooth.html:437-478`), bukan dari canvas. Teks samping terpotong ("KOMISI PEMUDA GKI B…"). Bintang `material-symbols-outlined` tampil sebagai kata "star" karena fontnya tidak dimuat (log `star_text = "star"`). Di 1440×900 strip meluber dan tanggal serta ucapan terima kasih terpotong (`pb-audit-04-hasil-menunggu-upload-desk`). Kelas `photo-strip-shadow` dan `merdeka-navy-dim` tidak didefinisikan | Yang dilihat di layar berbeda dari yang diterima di HP. Layar hasil butuh scroll di laptop | Tampilkan `<img>` dari canvas yang sama dengan yang diunggah, untuk semua tata letak. Batasi tinggi dengan `max-h` berbasis `dvh` | S |
| PB-20 | Branding dan teks acara tersebar di kode | **Tinggi** (prasyarat tema Natal) | H4 | "KP45" muncul 36 kali dan "MALANG" 21 kali di 3 berkas. Empat fungsi render canvas menyalin bilah samping yang sama (`js:645-1012`). Placeholder DOM "22 Agustus 2026", "Geng Pemuda Bromo 2026" (`photobooth.html:462-463`). Aset 17-an di `frontend/assets/photobooth/` tidak dipakai sama sekali | Mengganti ke tema Natal berarti menyunting puluhan tempat. Mudah ada sisa "KP45"/"Agustus" di strip Natal | Satukan dulu menjadi satu objek konfigurasi acara (`EVENT = {judul, subjudul, tanggal, lokasi, warna, caption}`) yang dipakai canvas, halaman, dan `/p/`. Koordinasikan dengan agen tema Natal | M |
| PB-21 | Saklar bisa dilewati; upload tanpa gerbang | Rendah (UX) | H5 | `/static/photobooth.html` membalas 200 saat saklar mati (log `static_bypass_status = 200`); `/api/photobooth/upload` tidak memeriksa flag dan tidak dibatasi SlowAPI; foto tidak pernah dihapus | Stasiun lama yang masih terbuka tetap bisa dipakai setelah saklar dimatikan | Periksa flag di endpoint upload. Tambahkan rate limit. Tetapkan kebijakan penyimpanan foto | S |
| PB-22 | Tata letak "1 Pose" menyisakan ±45% kanvas kosong | Rendah | H8 | Kanvas 1200×1500, foto 960×720 (`js:623-626`, `:947-1012`); `pb-audit-09-upload-gagal-desk` | Hasil tampak belum jadi | Kanvas 1200×1200 atau rasio 4:5 | S |
| PB-23 | Ruangan gelap: kilat hanya di dalam jendela kamera | Rendah | H1 | `photobooth.html:307`, `js:537-544` | Di ruangan gelap webcam menghasilkan gambar berbintik. Kilat putih kecil tidak menerangi wajah | Kilat putih **layar penuh** selama ±300 ms sebagai lampu pengisi. Utamanya: siapkan ring light (daftar periksa operator) | S |
| PB-24 | Dropdown kamera tidak membedakan kamera dengan jelas, dan tombol "Kamera" tidak memberi umpan balik | Rendah | H1 | `js:172-234`; dengan satu kamera, "Kamera" tidak mengubah apa pun yang terlihat | Operator ragu kamera mana yang aktif | Di panel operator: daftar kamera dengan label penuh + tanda aktif. Kirim toast "Kamera: <nama>" setelah berganti | S |

### Performa yang terasa (terukur di lokal)

| Ukuran | Hasil | Catatan |
|---|---|---|
| Kamera siap sejak halaman dibuka | 0,56 dtk (kamera palsu) | Webcam asli biasanya 1–2 dtk. Ukur saat gladi |
| Event `load` (localhost) | 0,43 dtk | Di VPS + Wi-Fi gedung bisa jauh lebih lama karena 5 CDN |
| Total transfer | 643 KB, 60% di antaranya Tailwind runtime | Ditambah 3 keluarga font Google |
| Render composite strip | ~61 ms | Memenuhi syarat zero-server-latency |
| Pembuatan GIF | dibatasi 2,5 dtk | Menunda upload, dan karena itu menunda QR |
| Upload | 1 request JSON base64 (strip ±1–2 MB + GIF) | Belum ada indikator. Lihat PB-01 |
| Durasi sesi 3 pose / 3 dtk | 22 dtk | 5 dtk: ±28 dtk |

---

## 4. Status temuan lama (KATALOG.md)

| Temuan lama | Status | Bukti terbaru |
|---|---|---|
| P10: `✍️` di label Custom Message (`photobooth.html:502`) | **Masih ada** | `pb-audit-05-hasil-sukses-desk` |
| P10: `📱 💻 📷` di dropdown kamera (`js/photobooth.js:190-194`) | **Masih ada** | log `"📷 fake_device_0"`, `pb-audit-01-sambutan-desk` |
| P10: `×` sebagai tombol tutup | **Masih ada** | `photobooth.html:394` |
| P12: JSON mentah saat photobooth nonaktif | **Masih ada** | `pb-audit-13-nonaktif-tab` |
| P12: hitung mundur menutupi chip "Pose 1 dari 3" di HP | **Masih ada** | `pb-audit-02-hitung-mundur-hp` |
| P14: dialog "Akses Kamera Diperlukan" tanpa coba lagi, dropdown tertahan "Memuat Kamera..." | **Masih ada**, dan lebih parah: sesi tetap bisa dimulai dengan layar hitam (PB-06) | `pb-audit-10/11/12-*-desk` |
| S9: `/p/{id}` menautkan "Booth →" dan "Buka Photobooth" ke stasiun | **Masih ada** | `routers/photobooth.py:195`, `:306`; `pb-audit-15-publik-hp`, `pb-audit-17-publik-tidak-ada-hp` |
| P9: photobooth berdiri di dunia visual sendiri (krem-brutalis, Bricolage Grotesque) setelah empat kali ganti gaya | **Masih ada**, tidak berubah sejak audit | `pb-audit-01-sambutan-desk`. Diserahkan ke rencana tema Natal |
| RENCANA: tiga keluarga font dimuat di photobooth | **Masih ada** | `photobooth.html:13` |

Tidak ada satu pun temuan photobooth dari audit sebelumnya yang sudah dibereskan. Riwayat commit photobooth sejak audit hanya berisi perbaikan keamanan path (`a41986de`, `76d274f6`).

---

## 5. Prioritas: wajib sebelum 12 Desember vs bisa setelahnya

Waktu tersisa ±6 hari. Target realistis: perbaikan selesai Rabu 9 Des, **gladi dengan perangkat, lampu, dan jaringan sungguhan Kamis 10 Des**, lalu bekukan kode Jumat 11 Des.

### Wajib beres sebelum 12 Desember

| Urutan | ID | Pekerjaan | Effort |
|---|---|---|---|
| 1 | PB-02 | Cek `PHOTOBOOTH_BASE_URL` di `.env` VPS hari ini. Lebih baik lagi, bentuk URL dari request/klien | S |
| 2 | PB-01 | QR hanya setelah upload sukses + status + tombol coba lagi; upload strip tidak menunggu GIF | S–M |
| 3 | PB-03 | Hapus kolom pesan dari tamu (caption diatur operator), atau minimal kosongkan saat reset | S |
| 4 | PB-04 | Simpan foto tanpa cermin | S |
| 5 | PB-06 | Kunci "Mulai Foto" sampai kamera siap; panel error inline + coba lagi; tangani kamera terputus | S |
| 6 | PB-05 | Layar "Bersiap" 5 dtk, review besar 4–5 dtk, pemicu Spasi/Enter/clicker | S |
| 7 | PB-08 | Layar hasil berpusat pada QR + 3 langkah; sembunyikan tombol unduh di stasiun | S–M |
| 8 | PB-11 | `/p/`: "Simpan ke Galeri" lewat share file, petunjuk tekan & tahan yang terbaca, hapus "Booth →" | S–M |
| 9 | PB-09 | Reset otomatis dimulai ulang saat ada interaksi, tidak menghitung sebelum QR siap | S |
| 10 | PB-10 | Mode stasiun: sembunyikan kontrol kamera/cermin/jeda dan tautan "Absen Wajah" | S–M |
| 11 | PB-07 | Simpan 4 pustaka JS di `frontend/vendor/`; siapkan hotspot cadangan | S |
| 12 | PB-20 | Satukan teks/branding acara ke satu konfigurasi. Prasyarat agar tema Natal tidak menyisakan "KP45/Agustus" | M |
| 13 | PB-17 | Hapus emoji (5 menit, sekalian) | S |

**Daftar periksa operator untuk gladi (tanpa kode):** nyalakan saklar ≥1 menit sebelum stasiun dibuka; matikan sleep dan screensaver laptop; layar penuh (F11); pilih kamera eksternal lalu cabut-pasang untuk melihat apa yang terjadi; pasang ring light; pindai QR dengan satu iPhone dan satu Android **memakai data seluler**; cek foto masuk ke Galeri, bukan hanya ke Files; uji upload saat Wi-Fi gedung ramai.

### Bisa setelah 12 Desember

PB-12 (halaman nonaktif dan 404 yang didesain; selama operator mengikuti daftar periksa, risikonya kecil), PB-13, PB-14 (sebagian ikut tema Natal), PB-15 (sebagian ikut tema), PB-16, PB-18 (Wake Lock bisa diganti pengaturan laptop), PB-19, PB-21, PB-22, PB-23 (ring light lebih efektif), PB-24, dan build CSS Tailwind (bagian M dari PB-07).

---

## 6. Usulan alur ideal

Prinsip: tamu cukup **satu ketukan** di stasiun dan **tiga aksi** di HP. Semua pengaturan pindah ke operator. Tidak ada keputusan yang bisa salah sebelum foto diambil.

```mermaid
flowchart TD
    A([Tamu tiba]) --> B[Layar sambutan<br/>pratinjau besar + 'Ketuk untuk mulai'<br/>opsional 2 tata letak bernama]
    B -->|1 ketuk / Spasi / clicker| C[Bersiap 5 dtk<br/>'Kembali ke posisi']
    C --> D[Hitung mundur 3 dtk<br/>Pose 1/3 di dalam lingkaran]
    D --> E[Kilat layar penuh + jepret]
    E --> F{Foto tampil penuh 4 dtk<br/>tombol besar 'Ulang'}
    F -->|diam| G{Pose terakhir?}
    F -->|Ulang, maks 2x| D
    G -->|belum| D
    G -->|ya| H[Strip dari canvas yang sama dengan yang diunggah<br/>upload strip segera, GIF menyusul]
    H --> I{Upload}
    I -->|menunggu| J[Area QR: 'Menyiapkan kode QR...']
    J --> I
    I -->|gagal| K[Pesan + Coba lagi<br/>reset otomatis ditahan]
    K --> I
    I -->|sukses| L[QR besar di tengah + 3 langkah<br/>+ kode pendek cadangan]
    L --> M[Tamu memindai dengan kamera HP]
    M --> N[/p/id: tombol utama 'Simpan ke Galeri'<br/>lembar bagi berisi file]
    N --> O([Foto di Galeri, siap dibagikan])
    L -->|60 dtk sejak sentuhan terakhir| B
```

| Tugas | Sekarang | Usulan |
|---|---|---|
| Ketukan tamu di stasiun | 1 minimum, 3–5 realistis, 8 kontrol terlihat | 1 (atau 0 dengan clicker dari operator), 1–2 kontrol terlihat |
| Aksi tamu di HP | 3 minimum (tersembunyi di petunjuk 10 px), 4–8 via tombol di iPhone | 3: pindai → ketuk tautan → Simpan ke Galeri |
| Peluang foto tidak sampai | QR salah sebelum/saat upload gagal, basis URL rapuh, iPhone masuk Files | QR baru muncul setelah sukses, gagal bisa dicoba lagi, file masuk lewat lembar bagi |
| Langkah operator antar sesi | Mengosongkan pesan custom secara manual | Tidak ada |

---

### Lampiran: heuristik Nielsen yang dipakai

H1 Visibilitas status sistem · H2 Kecocokan dengan dunia nyata · H3 Kendali dan kebebasan pengguna · H4 Konsistensi dan standar · H5 Pencegahan kesalahan · H6 Mengenali lebih baik daripada mengingat · H7 Fleksibilitas dan efisiensi · H8 Desain estetis dan minimalis · H9 Membantu mengenali, mendiagnosis, dan pulih dari kesalahan · H10 Bantuan dan dokumentasi.

### Lampiran: screenshot audit ini

`pb-audit-01-sambutan-{desk,tab,hp}`, `01-sambutan-penuh-tab`, `02-hitung-mundur-{desk,tab,hp}`, `03-review-pose-{desk,tab}`, `04-hasil-menunggu-upload-{desk,tab}` + `-penuh-desk`, `05-hasil-sukses-{desk,tab}`, `05-hasil-hp`, `06-hasil-gif-{desk,tab}`, `07-pesan-diketik-{desk,tab}`, `08-kembali-sambutan-{desk,tab}`, `09-upload-gagal-desk`, `10-kamera-ditolak-desk`, `11-mulai-tanpa-kamera-desk`, `12-tanpa-kamera-lanjut-desk`, `13-nonaktif-tab`, `14-tanpa-internet-cdn-desk`, `15-publik-{hp,desk}`, `16-publik-gif-hp`, `17-publik-tidak-ada-hp`.

Folder `screens/` masuk `.gitignore` (lihat `scripts/audit/capture_ui.py`). Screenshot photobooth tidak berisi data anggota, tetapi tetap ikuti aturan folder itu.
