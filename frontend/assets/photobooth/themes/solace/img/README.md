# Aset tema Solace

Semua berkas WebP. Skrip pembuat: `build.py` di scratchpad agen aset (tidak ikut repo); parameter ada di bawah supaya bisa dibuat ulang.

| Berkas | Ukuran px | KB | Cara dibuat |
|---|---|---|---|
| `room-panorama.webp` | 4800 × 1600 (3:1) | 544 | AI: FLUX.1 Krea-dev (Space `mcp-tools/FLUX.1-Krea-dev`), 2048 × 688, 28 langkah, guidance 4.5, seed 101. Dipotong ke 3:1, diperbesar Lanczos ke 4800 × 1600, unsharp ringan, hitam diangkat sedikit, digeser hangat, grain film halus. |
| `room-panorama-blur.webp` | 2400 × 800 | 23 | Panorama yang sama, diperkecil, Gaussian blur 14 px, kecerahan 72 %. Untuk di belakang UI padat. |
| `wallpaper.webp` | 1024 × 1024 | 35 | Prosedural (PIL + numpy). Bunga 5–6 kelopak dusty rose dan sulur/daun cokelat di atas krem, pola half-drop 4 × 4, digambar melingkar sehingga **tileable**; noise periodik (FFT) untuk pudar dan serat kertas. Sudah dicek dengan uji 2 × 2: tanpa sambungan. |
| `album-paper.webp` | 1200 × 1500 | 125 | Prosedural. Krem dengan garis rusuk diagonal 45° periode 20 px (warna garis `#C4A08A`), noise periodik untuk menguning. Periode membagi 1200 dan 1500, jadi juga bisa di-tile. |
| `kraft-paper.webp` | 1200 × 1500 | 150 | Prosedural. Karton album abu-zaitun-cokelat (dasar `#7E745E`), noise periodik, ±2600 serat pendek terang/gelap. Bisa di-tile. |

Prompt panorama (FLUX.1 Krea-dev):

> Wide cinematic film still, empty interior of a modest 1980s Indonesian family home in Malang, late afternoon warm sunlight, no people. Left: carved teak and rattan guest chairs, white lace curtain window, patterned grey and ochre tegel cement floor tiles. Center: cream plaster wall crowded with many old family photo frames, gold, dark wood, oval, above a glass-front teak display cabinet with porcelain ornaments, pendulum wall clock. Right: open doorway into a simple old kitchen, wooden table with woven bamboo food cover. Eye-level straight-on, faded Fujicolor 35mm film, soft grain, muted colors

## Titik cerita panorama (pecahan lebar, 0 = kiri, 1 = kanan)

| Langkah | x | Isi di titik itu |
|---|---|---|
| `welcome` | **0.14** | Jendela bertirai renda, kursi jati berdudukan rotan, lantai tegel |
| `camera` | **0.24** | Gugus figura keluarga (emas, kayu, oval) di dinding kiri |
| `printing` | **0.36** | Lemari pajangan kaca berisi guci porselen, jam di puncaknya |
| `result` | **0.55** | Pintu ke dapur lama (jendela berteralis), jam dinding bulat di atasnya |

Cadangan: **0.82**, dinding kanan penuh figura oval dan meja kayu bertatakan anyaman, cocok bila ingin langkah `result` berhenti di "dinding album keluarga".

Catatan untuk scene: kalau panorama dipasang setinggi layar pada viewport 16:9, yang terlihat sekitar 0.59 dari lebar, sehingga titik tengah hanya bisa berada di 0.30–0.70 dan `welcome`/`camera` akan terjepit ke tepi kiri. Perbesar latar sekitar 1.35× (yang terlihat ±0.44, rentang 0.22–0.78) atau terima penjepitan.

## Catatan kualitas

- Lensa lebar: sudut ruangan di kiri dan kanan agak melengkung ke dalam; terasa seperti foto, bukan cacat.
- Diperbesar 2.3× dari 2048 px, jadi detail pada 100 % agak lembut. Aman sebagai latar (parallax, sebagian tertutup UI). Wajah di dalam figura tidak tajam, dan memang tidak perlu.
- Tidak ada orang, tidak ada teks atau logo yang terbaca. Tudung saji tidak muncul (meja dapur hanya beralas anyaman), dan dapur di balik pintu gelap dengan lemari gantung.
