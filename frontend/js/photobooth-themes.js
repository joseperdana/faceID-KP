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
            layouts: ['3-strip', '4-strip', '2x2-grid', 'single-wide'],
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
                filePrefix: 'NatalPemuda2026'
            },
            eventDate: '2026-12-12',
            // 4-strip tidak dipakai: rasionya tidak cocok untuk media sosial mana pun.
            layouts: ['3-strip', '2x2-grid', 'single-wide'],
            // Bingkai versi kode (cadangan sampai bingkai PNG dari multimedia siap).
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
        }
    };

    var DEFAULT_THEME = 'kp45';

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
    document.write(
        '<link rel="stylesheet" href="' + theme.fontsHref + '">' +
        '<link rel="stylesheet" href="' + theme.css + '">'
    );
})();
