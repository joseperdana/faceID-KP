// Registri tema photobooth.
//
// Tema adalah data: teks acara, warna canvas hasil, font, tata letak yang tersedia,
// dan perilaku kecil. Mesin di photobooth.js membaca window.PB_THEME dan tidak boleh
// bercabang per nama tema (tidak ada `if (tema === 'natal')`).
//
// Memilih tema: `?tema=<id>` di URL (dipakai operator dan untuk rollback cepat),
// selain itu PB_DEFAULT_THEME. Menambah tema baru = salin folder
// assets/photobooth/themes/<id>/ lalu tambah satu entri di bawah.
//
// Berkas ini dimuat sinkron di <head>, sebelum Tailwind, supaya token tema sudah
// terpasang sebelum halaman pertama kali digambar.
(function () {
    'use strict';

    var ASSET = '/static/assets/photobooth/themes';

    var THEMES = {
        'kp45': {
            id: 'kp45',
            label: 'KP45',
            css: ASSET + '/kp45/theme.css',
            fontsHref: 'https://fonts.googleapis.com/css2?family=Bricolage+Grotesque:opsz,wght@12..96,700;800;900&family=Plus+Jakarta+Sans:wght@400;500;600;700;800&family=JetBrains+Mono:wght@500;700;800&display=swap',
            brand: {
                pageTitle: 'KP45 Photo Strip — Komisi Pemuda GKI Bromo',
                badge: 'KP45',
                mark: 'KP45',
                heading: 'KP45 PHOTOBOOTH',
                studioTitle: 'KP45 Photo Studio',
                org: 'Komisi Pemuda GKI Bromo Malang',
                orgCaps: 'KOMISI PEMUDA GKI BROMO MALANG',
                city: 'MALANG',
                thanks: 'Terima kasih sudah berfoto bersama KP Bromo!',
                filePrefix: 'KP45'
            },
            // null = tanggal hari ini. Isi 'YYYY-MM-DD' untuk acara supaya foto yang
            // diambil lewat tengah malam tetap bertanggal acara.
            eventDate: null,
            // Font yang ditunggu sebelum canvas digambar (maks. 1,5 detik).
            fontsLoad: ['900 68px "Bricolage Grotesque"', '700 16px "Plus Jakarta Sans"', '700 20px "JetBrains Mono"'],
            // Bingkai KP45 digambar oleh fungsi render lama (renderer 'kp45-*'), tidak diubah,
            // supaya hasilnya identik dengan sebelum sistem tema. `id` = data-layout kartu.
            frames: [
                { id: '3-strip', name: '3 Pose', poses: 3, renderer: 'kp45-3strip', canvas: [1080, 1920] },
                { id: '4-strip', name: '4 Pose', poses: 4, renderer: 'kp45-4strip', canvas: [1080, 2480] },
                { id: '2x2-grid', name: '4 Pose Grid', poses: 4, renderer: 'kp45-grid', canvas: [1600, 1800] },
                { id: 'single-wide', name: '1 Pose', poses: 1, renderer: 'kp45-single', canvas: [1200, 1500] }
            ],
            // Warna dan font canvas hasil foto. Nilai KP45 sama persis dengan kode
            // sebelum sistem tema, supaya rollback ke KP45 menghasilkan foto identik.
            output: {
                paper: '#ffffff',
                band: '#b7102a',
                onBand: '#ffffff',
                onBandMuted: 'rgba(255, 255, 255, 0.85)',
                caption: '#b7102a',
                ink: '#211b0b',
                qrDark: '#1d3557',
                fonts: {
                    display: '"Bricolage Grotesque", sans-serif',
                    sans: '"Plus Jakarta Sans", sans-serif',
                    mono: '"JetBrains Mono", monospace'
                },
                // Paksa bobot per peran font (untuk font yang hanya punya satu bobot).
                weights: {}
            },
            ui: { showKioskLink: true }
        },

        'natal-2026': {
            id: 'natal-2026',
            label: 'Natal Pemuda 2026',
            css: ASSET + '/natal-2026/theme.css',
            fontsHref: 'https://fonts.googleapis.com/css2?family=DM+Serif+Display&family=Plus+Jakarta+Sans:wght@400;500;600;700;800&display=swap',
            brand: {
                pageTitle: 'Photobooth Natal Pemuda 2026 — Komisi Pemuda GKI Bromo',
                badge: 'KP',
                mark: 'Natal Pemuda 2026',
                heading: 'Natal Pemuda 2026',
                studioTitle: 'Photobooth Natal',
                org: 'Komisi Pemuda GKI Bromo Malang',
                orgCaps: 'KOMISI PEMUDA GKI BROMO MALANG',
                city: 'MALANG',
                thanks: 'Selamat Natal dari Komisi Pemuda GKI Bromo.',
                // Ayat tema: tunggu panitia (TB, maks. ±70 karakter). Kosong = tidak digambar.
                verse: '',
                filePrefix: 'NatalPemuda2026'
            },
            eventDate: '2026-12-12',
            fontsLoad: ['400 64px "DM Serif Display"', '700 20px "Plus Jakarta Sans"', '600 34px "Plus Jakarta Sans"'],
            // Bingkai deklaratif untuk renderFromSpec (lihat PLAN_PHOTOBOOTH_NATAL.md §5.1).
            //
            // Urutan gambar: background -> underlay PNG (atau fallbackShapes kalau PNG belum
            // ada / gagal dimuat) -> foto di slots -> overlay PNG -> texts.
            // PNG dari multimedia: frames/<id>.underlay.png dan frames/<id>.overlay.png di
            // folder tema, ukuran sama dengan `canvas`, lubang slot transparan di overlay.
            // Koordinat slot: [x, y, lebar, tinggi]. Template kosong ada di
            // docs/v3/photobooth-natal/templates/.
            // 4-strip tidak dipakai: rasionya tidak cocok untuk media sosial mana pun.
            frames: [
                {
                    id: '3-strip', name: 'Strip Lilin', poses: 3, renderer: 'spec',
                    canvas: [1080, 1920], background: '#F3EDE6',
                    underlay: null, overlay: null,
                    slots: [[160, 24, 760, 570], [160, 610, 760, 570], [160, 1196, 760, 570]],
                    fallbackShapes: [
                        { type: 'rect', x: 0, y: 0, w: 125, h: 1920, fill: '#6E1F1C' },
                        { type: 'rect', x: 955, y: 0, w: 125, h: 1920, fill: '#6E1F1C' },
                        { type: 'line', x1: 480, y1: 1786, x2: 600, y2: 1786, stroke: '#C78A27', width: 2 }
                    ],
                    texts: [
                        { bind: 'title', x: 62.5, y: 960, rotate: -90, font: ['display', 400, 64], color: '#F0E3C8' },
                        { bind: 'title', x: 1017.5, y: 960, rotate: 90, font: ['display', 400, 64], color: '#F0E3C8' },
                        { bind: 'orgCaps', x: 62.5, y: 280, rotate: -90, font: ['sans', 700, 16], color: 'rgba(240, 227, 200, 0.85)', letterSpacing: '2px' },
                        { bind: 'orgCaps', x: 62.5, y: 1640, rotate: -90, font: ['sans', 700, 16], color: 'rgba(240, 227, 200, 0.85)', letterSpacing: '2px' },
                        { bind: 'orgCaps', x: 1017.5, y: 280, rotate: 90, font: ['sans', 700, 16], color: 'rgba(240, 227, 200, 0.85)', letterSpacing: '2px' },
                        { bind: 'orgCaps', x: 1017.5, y: 1640, rotate: 90, font: ['sans', 700, 16], color: 'rgba(240, 227, 200, 0.85)', letterSpacing: '2px' },
                        { bind: 'caption', x: 540, y: 1830, font: ['display', 400, 44], color: '#4A2A17', maxWidth: 760 },
                        { bind: 'date', x: 540, y: 1882, yNoCaption: 1843, font: ['sans', 700, 20], color: '#5F5F23', letterSpacing: '2px' }
                    ]
                },
                {
                    id: 'single-wide', name: 'Kartu Natal', poses: 1, renderer: 'spec',
                    canvas: [1200, 1500], background: '#F3EDE6',
                    underlay: null, overlay: null,
                    // Puncak lengkung seperti jendela gereja.
                    slots: [[90, 90, 1020, 960]], slotShape: 'arch',
                    fallbackShapes: [
                        { type: 'slotStroke', stroke: '#C78A27', width: 3 },
                        { type: 'rect', x: 0, y: 1460, w: 1200, h: 40, fill: '#6E1F1C' }
                    ],
                    texts: [
                        { bind: 'title', x: 600, y: 1135, font: ['display', 400, 64], color: '#4A2A17' },
                        { bind: 'caption', x: 600, y: 1215, font: ['sans', 600, 34], color: '#4A2A17', maxWidth: 1020 },
                        { bind: 'verse', x: 600, y: 1290, font: ['display', 400, 28], color: '#5F5F23', maxWidth: 1020 },
                        { bind: 'date', x: 600, y: 1395, font: ['sans', 700, 20], color: '#5F5F23', letterSpacing: '2px' }
                    ]
                },
                {
                    id: '2x2-grid', name: 'Empat Jendela', poses: 4, renderer: 'spec',
                    canvas: [1600, 2000], background: '#2C3F3C',
                    underlay: null, overlay: null,
                    slots: [[60, 260, 728, 640], [812, 260, 728, 640], [60, 924, 728, 640], [812, 924, 728, 640]],
                    fallbackShapes: [
                        { type: 'slotStroke', stroke: '#C78A27', width: 2 },
                        { type: 'line', x1: 740, y1: 1850, x2: 860, y2: 1850, stroke: '#C78A27', width: 2 }
                    ],
                    // Kontras di petrol: gading 9.5, krem 7.5.
                    texts: [
                        { bind: 'title', x: 800, y: 120, font: ['display', 400, 84], color: '#F0E3C8' },
                        { bind: 'orgCaps', x: 800, y: 195, font: ['sans', 700, 22], color: '#E8D3A8', letterSpacing: '3px' },
                        { bind: 'caption', x: 800, y: 1680, font: ['display', 400, 56], color: '#F0E3C8', maxWidth: 1480 },
                        { bind: 'date', x: 800, y: 1760, yNoCaption: 1700, font: ['sans', 700, 24], color: '#E8D3A8', letterSpacing: '2px' }
                    ]
                }
            ],
            // Warna untuk GIF dan QR (bingkai strip ada di `frames`).
            // Kontras: gading di pita anggur 8.81, cokelat di kertas 11.05, zaitun di kertas 5.74.
            output: {
                paper: '#F3EDE6',
                band: '#6E1F1C',
                onBand: '#F0E3C8',
                onBandMuted: 'rgba(240, 227, 200, 0.85)',
                caption: '#4A2A17',
                ink: '#5F5F23',
                qrDark: '#1C120B',
                fonts: {
                    display: '"DM Serif Display", Georgia, serif',
                    sans: '"Plus Jakarta Sans", sans-serif',
                    mono: '"Plus Jakarta Sans", sans-serif'
                },
                weights: { display: 400 }
            },
            ui: { showKioskLink: false }
        },
        // Natal Pemuda 2026 "Solace": album foto keluarga lama. Rencana:
        // docs/v3/PLAN_PHOTOBOOTH_SOLACE.md. Renderer, filter film, panggung latar, dan
        // animasi cetak ada di js/solace/ dan didaftarkan lewat kait di bawah.
        'solace': {
            id: 'solace',
            label: 'Natal Pemuda 2026: Solace',
            css: ASSET + '/solace/theme.css',
            extraCss: ['/static/css/solace-print.css', '/static/css/solace-result.css', '/static/css/solace-capture.css'],
            scripts: ['/static/js/solace/film.js', '/static/js/solace/layouts.js', '/static/js/solace/scene.js', '/static/js/solace/print.js', '/static/js/solace/capture.js'],
            // Huruf mengikuti poster Solace: sans geometris tebal (Urbanist) untuk judul dan teks,
            // huruf tangan garis tipis (Coming Soon) untuk subjudul berjarak lebar.
            fontsHref: 'https://fonts.googleapis.com/css2?family=Urbanist:wght@400;500;600;700;800;900&family=Coming+Soon&family=Nothing+You+Could+Do&display=swap',
            brand: {
                pageTitle: 'Solace — Photobooth Natal Pemuda 2026, Komisi Pemuda GKI Bromo',
                badge: 'KP',
                mark: 'Solace',
                heading: 'Solace',
                studioTitle: 'Yuk, isi album fotomu',
                studioSub: '',
                org: 'Komisi Pemuda GKI Bromo Malang',
                orgCaps: 'KOMISI PEMUDA GKI BROMO MALANG',
                city: 'MALANG',
                // Ucapan tampil di kepala layar hasil (resultSub), bukan di bawah foto,
                // supaya selalu terlihat tanpa menggulir.
                thanks: '',
                // Kalimat atau ayat tema: tunggu panitia (maks. ±60 karakter). Kosong = tidak digambar.
                verse: '',
                filePrefix: 'Solace_NatalPemuda2026',
                resultTitle: 'Foto albummu sudah jadi',
                resultSub: 'Selamat Natal dari Komisi Pemuda GKI Bromo.',
                qrTitle: 'Scan untuk simpan',
                qrBadge: '',
                qrHint: '',
                captionLabel: 'Pesan custom',
                captionPlaceholder: 'Tulis pesan custom...',
                downloadLabel: 'Download foto',
                downloadSub: '',
                downloadGifLabel: 'Download GIF',
                newSessionLabel: 'Sesi berikutnya',
                stripLabel: 'Foto',
                gifLabel: 'GIF'
            },
            eventDate: '2026-12-12',
            fontsLoad: ['800 64px "Urbanist"', '700 20px "Urbanist"', '500 20px "Urbanist"', '400 24px "Coming Soon"', '400 40px "Nothing You Could Do"'],
            frames: [
                { id: 'solace-dinding', name: 'Dinding Figura', poses: 4, renderer: 'solace-dinding', canvas: [1200, 1500] },
                { id: 'solace-album', name: 'Halaman Album', poses: 3, renderer: 'solace-album', canvas: [1200, 1500] }
            ],
            // Retake tanpa jatah: tamu dipercaya mengulang seperlunya.
            retakeLimit: null,
            // Renderer GIF dari js/solace/layouts.js
            gifRenderer: 'solace-gif',
            gifSize: [432, 540],
            // Promise yang ditunggu sebelum render pertama (tekstur dan font).
            readyGlobal: 'PBSolace.ready',
            // Objek dengan play({ poses, resultUrl }) -> Promise
            printAnimation: 'PBSolace.print',
            output: {
                paper: '#E9DCC0',
                band: '#6B1E24',
                onBand: '#F3EAD6',
                onBandMuted: 'rgba(243, 234, 214, 0.85)',
                caption: '#4A2E1C',
                ink: '#4A2E1C',
                qrDark: '#2A1A10',
                fonts: {
                    display: '"Urbanist", "Century Gothic", sans-serif',
                    sans: '"Urbanist", "Century Gothic", sans-serif',
                    mono: '"Urbanist", "Century Gothic", sans-serif',
                    accent: '"Coming Soon", "Comic Neue", sans-serif',
                    hand: '"Nothing You Could Do", "Segoe Script", cursive'
                },
                weights: {}
            },
            ui: { showKioskLink: false, confetti: false, previewFilterGlobal: 'PBSolace.film.previewFilter' }
        }
    };


    var DEFAULT_THEME = 'solace';

    var requested = null;
    try {
        requested = new URLSearchParams(window.location.search).get('tema');
    } catch (e) { /* URLSearchParams tidak ada: pakai bawaan */ }

    var id = DEFAULT_THEME;
    if (requested && Object.prototype.hasOwnProperty.call(THEMES, requested)) {
        id = requested;
    } else if (requested) {
        console.warn('[photobooth] Tema "' + requested + '" tidak dikenal, memakai "' + DEFAULT_THEME + '".');
    }

    var theme = THEMES[id];
    window.PB_THEMES = THEMES;
    window.PB_DEFAULT_THEME = DEFAULT_THEME;
    window.PB_THEME = theme;

    document.documentElement.setAttribute('data-pb-theme', theme.id);
    document.title = theme.brand.pageTitle;

    // Ditulis selagi parser masih di <head>: stylesheet ikut memblok render pertama,
    // jadi tidak ada kedipan tema lain sebelum token terpasang.
    var head = '<link rel="stylesheet" href="' + theme.fontsHref + '">' +
        '<link rel="stylesheet" href="' + theme.css + '">';
    (theme.extraCss || []).forEach(function (href) {
        head += '<link rel="stylesheet" href="' + href + '">';
    });
    // Modul tema dimuat sinkron supaya sudah terdaftar sebelum photobooth.js jalan.
    (theme.scripts || []).forEach(function (src) {
        head += '<script src="' + src + '"><\/script>';
    });
    document.write(head);
})();
