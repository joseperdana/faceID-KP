/*
 * Solace: "kamera tua yang memotret" selama sesi foto.
 *
 * Kamera kotak generik (bahasa visual sama dengan print.js: kulit sintetis, pelat
 * kuningan, dua jendela bidik, kenop gulung) dipasang di atas figura jendela kamera,
 * kira-kira di tempat webcam asli berada, menghadap tamu. Kotaknya benar-benar 3D
 * (CSS preserve-3d: muka depan, sisi kanan, atas) dan berayun pelan di kepala tripod.
 * Di kirinya ada lampu kilat model lama: bohlam di dalam piringan pemantul perak.
 *
 * Mendengarkan kait mesin (photobooth.js), hanya saat <html data-pb-theme="solace">:
 *   pb:step    { step }                  'camera' -> kamera masuk; lainnya -> keluar
 *   pb:capture { phase: 'pose' }         film digulung (kenop berputar bergerigi), angka
 *                                        penghitung bingkai berganti, bohlam baru dipasang
 *   pb:capture { phase: 'tick', n }      lampu siap amber berkedip; n === 1: iris membuka
 *   pb:capture { phase: 'shutter' }      iris menutup-membuka, badan kamera tersentak,
 *                                        bohlam menyala dengan cahaya hangat
 *   pb:capture { phase: 'review' }       kamera tenang, bohlam bekas berpendar + asap tipis
 *   pb:capture { phase: 'cancel' }       kamera keluar
 *
 * API: PBSolace.capture.show() / hide() / layout() / isShown()
 *
 * Kinerja: tekstur muka kotak dan piringan dirender sekali sebagai <img> SVG (filter
 * turbulensi tidak digambar ulang). Yang dianimasikan hanya transform dan opacity,
 * kecuali bilah iris (SVG kecil, hanya bergerak beberapa ratus milidetik per pose).
 * Semua dekorasi pointer-events: none, jadi tombol di jendela kamera tetap bisa diketuk.
 *
 * Membutuhkan frontend/css/solace-capture.css.
 */
(function () {
    'use strict';

    var NS = (window.PBSolace = window.PBSolace || {});
    var ROOT = document.documentElement;
    var THEME = 'solace';

    var reduceMQ = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
    function reduced() { return !!(reduceMQ && reduceMQ.matches); }
    function active() { return ROOT.getAttribute('data-pb-theme') === THEME; }

    var rig = null;          // elemen akar
    var parts = {};          // rujukan elemen yang dianimasikan
    var shown = false;
    var hideTimer = 0;
    var knobTurns = 0;       // jumlah putaran kenop (terakumulasi)
    var timers = [];

    function later(fn, ms) {
        var id = setTimeout(fn, ms);
        timers.push(id);
        return id;
    }
    function clearLater() {
        for (var i = 0; i < timers.length; i++) clearTimeout(timers[i]);
        timers = [];
    }
    // Mulai ulang animasi CSS satu kelas pada satu elemen.
    function replay(el, cls) {
        if (!el) return;
        el.classList.remove(cls);
        void el.offsetWidth; // paksa reflow kecil supaya animasi bisa diulang
        el.classList.add(cls);
    }
    function svgImg(svg, cls) {
        var img = document.createElement('img');
        img.className = cls;
        img.alt = '';
        img.decoding = 'async';
        img.draggable = false;
        img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
        return img;
    }
    function div(cls, parent) {
        var d = document.createElement('div');
        d.className = cls;
        if (parent) parent.appendChild(d);
        return d;
    }

    // ------------------------------------------------------------------
    // Definisi bersama (gradien kulit, kuningan, krom), disalin dari print.js
    // dengan awalan id sendiri supaya tidak bertabrakan.
    // ------------------------------------------------------------------
    var DEFS = '' +
        '<filter id="lt" x="0" y="0" width="100%" height="100%">' +
          '<feTurbulence type="fractalNoise" baseFrequency="1.15" numOctaves="2" seed="4" result="n"/>' +
          '<feColorMatrix in="n" type="matrix" values="0 0 0 0 1  0 0 0 0 0.86  0 0 0 0 0.68  1.6 0 0 0 -0.78"/>' +
          '<feComposite in2="SourceGraphic" operator="in"/>' +
        '</filter>' +
        '<filter id="dk" x="0" y="0" width="100%" height="100%">' +
          '<feTurbulence type="fractalNoise" baseFrequency="0.42" numOctaves="3" seed="11" result="n"/>' +
          '<feColorMatrix in="n" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 1.5 0 0 -0.6"/>' +
          '<feComposite in2="SourceGraphic" operator="in"/>' +
        '</filter>' +
        '<filter id="soft" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="2.2"/></filter>' +
        '<filter id="soft2" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="0.8"/></filter>' +
        '<linearGradient id="front" x1="0" y1="0" x2="1" y2="1">' +
          '<stop offset="0" stop-color="#3A2A1E"/><stop offset="0.45" stop-color="#241911"/><stop offset="1" stop-color="#130D09"/>' +
        '</linearGradient>' +
        '<linearGradient id="side" x1="0" y1="0" x2="1" y2="0">' +
          '<stop offset="0" stop-color="#1C130D"/><stop offset="1" stop-color="#0B0705"/>' +
        '</linearGradient>' +
        '<linearGradient id="top" x1="0" y1="1" x2="0.3" y2="0">' +
          '<stop offset="0" stop-color="#55402C"/><stop offset="1" stop-color="#33251A"/>' +
        '</linearGradient>' +
        '<linearGradient id="brass" x1="0" y1="0" x2="0.35" y2="1">' +
          '<stop offset="0" stop-color="#E9CD8C"/><stop offset="0.28" stop-color="#C9A45C"/>' +
          '<stop offset="0.55" stop-color="#9C7A3A"/><stop offset="0.78" stop-color="#D8B878"/><stop offset="1" stop-color="#7A5C2C"/>' +
        '</linearGradient>' +
        '<linearGradient id="brassv" x1="0" y1="0" x2="0" y2="1">' +
          '<stop offset="0" stop-color="#F0D9A0"/><stop offset="0.45" stop-color="#B8913F"/><stop offset="1" stop-color="#6C5024"/>' +
        '</linearGradient>' +
        '<radialGradient id="chrome" cx="0.38" cy="0.32" r="0.75">' +
          '<stop offset="0" stop-color="#F6ECD8"/><stop offset="0.35" stop-color="#C8B595"/>' +
          '<stop offset="0.7" stop-color="#7C6A50"/><stop offset="1" stop-color="#3E3226"/>' +
        '</radialGradient>' +
        '<radialGradient id="barrel" cx="0.5" cy="0.5" r="0.5">' +
          '<stop offset="0.6" stop-color="#1A140F"/><stop offset="0.9" stop-color="#3A2E22"/><stop offset="1" stop-color="#0E0B08"/>' +
        '</radialGradient>' +
        '<radialGradient id="glass" cx="0.4" cy="0.36" r="0.7">' +
          '<stop offset="0" stop-color="#2E3846"/><stop offset="0.35" stop-color="#151A22"/>' +
          '<stop offset="0.75" stop-color="#06080A"/><stop offset="1" stop-color="#020203"/>' +
        '</radialGradient>' +
        '<radialGradient id="vf" cx="0.35" cy="0.3" r="0.8">' +
          '<stop offset="0" stop-color="#4C5662"/><stop offset="0.5" stop-color="#151A20"/><stop offset="1" stop-color="#050607"/>' +
        '</radialGradient>' +
        '<radialGradient id="key" cx="0.2" cy="0.1" r="0.9">' +
          '<stop offset="0" stop-color="#FFC98A" stop-opacity="0.24"/><stop offset="0.6" stop-color="#FFC98A" stop-opacity="0.05"/><stop offset="1" stop-color="#FFC98A" stop-opacity="0"/>' +
        '</radialGradient>';

    function wrap(viewBox, body) {
        var vb = viewBox.split(' ');
        return '<svg xmlns="http://www.w3.org/2000/svg" width="' + vb[2] * 4 + '" height="' + vb[3] * 4 + '" viewBox="' + viewBox + '" preserveAspectRatio="none"><defs>' + DEFS + '</defs>' + body + '</svg>';
    }

    // ------------------------------------------------------------------
    // Muka depan (viewBox 240 x 290). Lensa di (120, 170), kaca r 31.
    // Bagian dalam lensa (kaca + iris + kilau) ditumpuk terpisah di atasnya.
    // ------------------------------------------------------------------
    function frontSVG() {
        var grooves = '', ribs = '';
        for (var g = 0; g < 6; g++) {
            var gy = 82 + g * 5;
            grooves += '<rect x="52" y="' + gy + '" width="136" height="1.6" fill="#6E5126" opacity="0.55"/>';
            grooves += '<rect x="52" y="' + (gy + 1.6) + '" width="136" height="0.8" fill="#F4DFA6" opacity="0.35"/>';
        }
        for (var r = 0; r < 13; r++) {
            var rx = 56 + r * 10;
            ribs += '<rect x="' + rx + '" y="228" width="1.4" height="22" fill="#6E5126" opacity="0.5"/>';
            ribs += '<rect x="' + (rx + 1.4) + '" y="228" width="0.8" height="22" fill="#F4DFA6" opacity="0.3"/>';
        }
        return wrap('0 0 240 290',
            '<rect width="240" height="290" fill="url(#front)"/>' +
            '<rect width="240" height="290" fill="#fff" opacity="0.55" filter="url(#dk)"/>' +
            '<rect width="240" height="290" fill="#fff" opacity="0.07" filter="url(#lt)"/>' +
            '<rect width="240" height="290" fill="url(#key)"/>' +
            // lis logam tepi
            '<path d="M0 0.7 L240 0.7" stroke="#C9A878" stroke-width="1.4" opacity="0.6"/>' +
            '<path d="M239.4 0 L239.4 290" stroke="#8C7050" stroke-width="1.2" opacity="0.5"/>' +
            '<path d="M0.5 0 L0.5 290" stroke="#000" stroke-width="1" opacity="0.4"/>' +
            '<path d="M0 289.3 L240 289.3" stroke="#000" stroke-width="1.4" opacity="0.5"/>' +
            // sudut pelindung
            '<path d="M0 0 L14 0 L14 4 L4 4 L4 14 L0 14 Z" fill="url(#brassv)" opacity="0.85"/>' +
            '<path d="M240 0 L226 0 L226 4 L236 4 L236 14 L240 14 Z" fill="url(#brassv)" opacity="0.85"/>' +
            '<path d="M0 290 L14 290 L14 286 L4 286 L4 276 L0 276 Z" fill="url(#brassv)" opacity="0.7"/>' +
            '<path d="M240 290 L226 290 L226 286 L236 286 L236 276 L240 276 Z" fill="url(#brassv)" opacity="0.7"/>' +
            // jendela bidik kiri dan kanan
            '<rect x="16" y="16" width="46" height="34" rx="5" fill="url(#chrome)"/>' +
            '<rect x="20" y="20" width="38" height="26" rx="3" fill="url(#vf)"/>' +
            '<path d="M24 24 L38 24 L26 38 Z" fill="#E8EEF5" opacity="0.18"/>' +
            '<rect x="178" y="16" width="46" height="34" rx="5" fill="url(#chrome)"/>' +
            '<rect x="182" y="20" width="38" height="26" rx="3" fill="url(#vf)"/>' +
            '<path d="M186 24 L200 24 L188 38 Z" fill="#E8EEF5" opacity="0.18"/>' +
            // bezel penghitung bingkai (angka ditumpuk sebagai HTML)
            '<rect x="100" y="17" width="40" height="32" rx="4" fill="url(#brass)"/>' +
            '<rect x="100" y="17" width="40" height="32" rx="4" fill="none" stroke="#4E3A1C" stroke-width="1"/>' +
            '<rect x="106" y="22" width="28" height="22" rx="2" fill="#0B0807"/>' +
            // dudukan lampu siap (lampu ditumpuk sebagai HTML)
            '<circle cx="158" cy="33" r="8" fill="url(#chrome)"/>' +
            '<circle cx="158" cy="33" r="5.6" fill="#2A1608"/>' +
            // tombol rana kecil
            '<circle cx="82" cy="33" r="6.5" fill="url(#chrome)"/>' +
            '<circle cx="82" cy="33" r="4" fill="url(#chrome)" stroke="#3E3226" stroke-width="0.6"/>' +
            // pelat kuningan berukir
            '<rect x="44" y="70" width="152" height="188" rx="10" fill="url(#brass)"/>' +
            '<rect x="44" y="70" width="152" height="188" rx="10" fill="none" stroke="#4E3A1C" stroke-width="1.2" opacity="0.7"/>' +
            '<rect x="47.5" y="73.5" width="145" height="181" rx="8" fill="none" stroke="#F6E3B0" stroke-width="0.8" opacity="0.45"/>' +
            grooves + ribs +
            // ceruk lensa + laras
            '<circle cx="120" cy="170" r="56" fill="#2A1E10" opacity="0.55"/>' +
            '<circle cx="120" cy="170" r="55" fill="none" stroke="#F4DFA6" stroke-width="0.9" opacity="0.45" transform="translate(0.8 1)"/>' +
            '<circle cx="120" cy="170" r="50" fill="url(#chrome)"/>' +
            '<circle cx="120" cy="170" r="46" fill="none" stroke="#2E2418" stroke-width="4" stroke-dasharray="1.3 1.9" opacity="0.8"/>' +
            '<circle cx="120" cy="170" r="42" fill="url(#barrel)"/>' +
            '<circle cx="120" cy="170" r="34" fill="none" stroke="#B8913F" stroke-width="1.4" opacity="0.65"/>' +
            '<circle cx="120" cy="170" r="31.5" fill="url(#glass)"/>' +
            '<path d="M86 144 A 44 44 0 0 1 110 128" fill="none" stroke="#FFF6E2" stroke-width="2.4" stroke-linecap="round" opacity="0.6" filter="url(#soft2)"/>'
        );
    }

    // Kilau di atas iris: pantulan kaca depan yang diam. Kilap utama yang bergeser
    // dibuat sebagai div terpisah (lihat .pbc-spec di CSS).
    function glintSVG() {
        return '<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256" viewBox="-32 -32 64 64"><defs>' +
            '<filter id="s" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="0.9"/></filter>' +
            '<radialGradient id="v" cx="0.5" cy="0.5" r="0.5"><stop offset="0.7" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity="0.55"/></radialGradient>' +
            '</defs>' +
            '<circle r="31" fill="url(#v)"/>' +
            '<circle r="20" fill="none" stroke="#6F8FB4" stroke-width="0.9" opacity="0.25"/>' +
            '<circle r="11" fill="none" stroke="#B48CE0" stroke-width="0.7" opacity="0.2"/>' +
            '<path d="M21 8 A 22 22 0 0 1 6 22" fill="none" stroke="#FFB36A" stroke-width="2.6" stroke-linecap="round" opacity="0.42" filter="url(#s)"/>' +
            '<circle cx="13" cy="14" r="1.6" fill="#FFF1DC" opacity="0.5"/>' +
            '</svg>';
    }

    // Iris enam bilah, SVG langsung (bukan <img>) supaya bilahnya bisa digeser CSS.
    // Tiap bilah = pelat yang tepi dalamnya garis y = -22 (bukaan lebar, apotema 22).
    // translateY positif mendorong bilah ke pusat: 22 = tertutup rapat.
    function irisSVG() {
        var blades = '';
        for (var i = 0; i < 6; i++) {
            blades += '<g transform="rotate(' + (i * 60 + 8) + ')"><g class="pbc-blade">' +
                '<path d="M-12.7 -22 L52 -22 L52 -76 L-44 -76 Z" fill="url(#bl)"/>' +
                '<path d="M-12.7 -22 L52 -22" stroke="#D9C29A" stroke-width="0.8" opacity="0.85"/>' +
                '<path d="M-12.7 -22 L-44 -76" stroke="#000" stroke-width="1.2" opacity="0.55"/>' +
                '</g></g>';
        }
        return '<svg class="pbc-iris" viewBox="-32 -32 64 64" aria-hidden="true" focusable="false">' +
            '<defs>' +
              '<clipPath id="pbc-iris-clip"><circle r="30.6"/></clipPath>' +
              '<linearGradient id="bl" x1="0" y1="1" x2="0.15" y2="0">' +
                '<stop offset="0" stop-color="#7A6C5A"/><stop offset="0.3" stop-color="#4E443A"/><stop offset="1" stop-color="#2A241F"/>' +
              '</linearGradient>' +
            '</defs>' +
            '<g clip-path="url(#pbc-iris-clip)">' + blades + '</g>' +
            '</svg>';
    }

    // Sisi kanan (viewBox 120 x 290): kulit dalam bayangan, lis, gesper tali.
    function sideSVG() {
        return wrap('0 0 120 290',
            '<rect width="120" height="290" fill="url(#side)"/>' +
            '<rect width="120" height="290" fill="#fff" opacity="0.6" filter="url(#dk)"/>' +
            '<rect width="120" height="290" fill="#fff" opacity="0.04" filter="url(#lt)"/>' +
            '<path d="M0 0.7 L120 0.7" stroke="#C9A878" stroke-width="1.2" opacity="0.45"/>' +
            '<path d="M0.5 0 L0.5 290" stroke="#8C7050" stroke-width="1.2" opacity="0.5"/>' +
            '<rect x="48" y="14" width="24" height="12" rx="2" fill="url(#brassv)" opacity="0.8"/>' +
            '<rect x="30" y="226" width="60" height="5" rx="2" fill="url(#chrome)" opacity="0.7"/>'
        );
    }

    // Sisi atas (viewBox 240 x 120): kulit terkena lampu ruangan, pegangan kulit.
    function topSVG() {
        return wrap('0 0 240 120',
            '<rect width="240" height="120" fill="url(#top)"/>' +
            '<rect width="240" height="120" fill="#fff" opacity="0.06" filter="url(#lt)"/>' +
            '<rect width="240" height="120" fill="#fff" opacity="0.35" filter="url(#dk)"/>' +
            '<path d="M0 119.3 L240 119.3" stroke="#E3C58C" stroke-width="1.6" opacity="0.7"/>' +
            '<path d="M0 0.7 L240 0.7" stroke="#000" stroke-width="1.2" opacity="0.4"/>' +
            // pegangan kulit berjahit, tergeletak di atas
            '<rect x="56" y="42" width="128" height="34" rx="12" fill="#5A3A24"/>' +
            '<rect x="56" y="42" width="128" height="34" rx="12" fill="#fff" opacity="0.08" filter="url(#lt)"/>' +
            '<rect x="62" y="47" width="116" height="24" rx="9" fill="none" stroke="#C9A878" stroke-width="1" stroke-dasharray="3 3" opacity="0.5"/>' +
            '<rect x="40" y="48" width="20" height="22" rx="3" fill="url(#brassv)"/>' +
            '<rect x="180" y="48" width="20" height="22" rx="3" fill="url(#brassv)"/>'
        );
    }

    // Piringan pemantul lampu kilat (viewBox -50 -50 100 100), menghadap tamu.
    function dishSVG() {
        var rings = '';
        for (var i = 0; i < 7; i++) {
            var rr = 14 + i * 4.6;
            rings += '<circle r="' + rr + '" fill="none" stroke="#FFFFFF" stroke-width="0.6" opacity="' + (0.22 - i * 0.02) + '"/>';
            rings += '<circle r="' + (rr + 1.2) + '" fill="none" stroke="#4A453E" stroke-width="0.5" opacity="0.22"/>';
        }
        return '<svg xmlns="http://www.w3.org/2000/svg" width="400" height="400" viewBox="-50 -50 100 100"><defs>' +
            '<radialGradient id="d" cx="0.5" cy="0.5" r="0.5">' +
              '<stop offset="0" stop-color="#FBF7EE"/><stop offset="0.25" stop-color="#D9D3C8"/>' +
              '<stop offset="0.55" stop-color="#8E877C"/><stop offset="0.78" stop-color="#E7E1D6"/>' +
              '<stop offset="0.93" stop-color="#9E978B"/><stop offset="1" stop-color="#57514A"/>' +
            '</radialGradient>' +
            '<linearGradient id="sh" x1="0" y1="0" x2="1" y2="1">' +
              '<stop offset="0" stop-color="#FFF3DC" stop-opacity="0.55"/><stop offset="0.5" stop-color="#FFF3DC" stop-opacity="0"/>' +
              '<stop offset="1" stop-color="#000" stop-opacity="0.35"/>' +
            '</linearGradient>' +
            '</defs>' +
            '<circle r="48.5" fill="#3B362F"/>' +
            '<circle r="47" fill="url(#d)"/>' +
            rings +
            '<circle r="47" fill="url(#sh)"/>' +
            '<circle r="47" fill="none" stroke="#F2EDE3" stroke-width="1.2" opacity="0.7"/>' +
            // dudukan bohlam
            '<circle r="9" fill="#2B2722"/><circle r="7" fill="#8A6A34"/><circle r="5" fill="#1B1714"/>' +
            '</svg>';
    }

    // Bohlam kaca bening dengan filamen (viewBox -20 -24 40 48).
    function bulbSVG() {
        return '<svg xmlns="http://www.w3.org/2000/svg" width="160" height="192" viewBox="-20 -24 40 48"><defs>' +
            '<radialGradient id="g" cx="0.38" cy="0.34" r="0.7">' +
              '<stop offset="0" stop-color="#FFFFFF" stop-opacity="0.85"/><stop offset="0.35" stop-color="#E6EEF4" stop-opacity="0.35"/>' +
              '<stop offset="0.85" stop-color="#9FB2C2" stop-opacity="0.28"/><stop offset="1" stop-color="#4E5A66" stop-opacity="0.6"/>' +
            '</radialGradient>' +
            '</defs>' +
            '<rect x="-7" y="10" width="14" height="10" rx="2" fill="#B5A27C"/>' +
            '<path d="M-7 13 L7 13 M-7 16 L7 16" stroke="#6A5A3C" stroke-width="0.8"/>' +
            '<ellipse cx="0" cy="-4" rx="15" ry="17" fill="url(#g)" stroke="#D7E2EA" stroke-width="0.6" stroke-opacity="0.7"/>' +
            '<path d="M-3 9 L-3 -2 L-1 -6 L1 -2 L3 -6 L3 9" fill="none" stroke="#7B6E5E" stroke-width="0.8"/>' +
            '<path d="M-6 -6 C -4 -10, 4 -10, 6 -6" fill="none" stroke="#9AA8B2" stroke-width="0.5" opacity="0.8"/>' +
            '<ellipse cx="-6" cy="-12" rx="3" ry="5" fill="#FFFFFF" opacity="0.7" transform="rotate(-25 -6 -12)"/>' +
            '</svg>';
    }

    // Tuas penyangga lampu kilat: lengan logam dari sisi kiri kamera ke piringan.
    function armSVG() {
        return '<svg xmlns="http://www.w3.org/2000/svg" width="400" height="240" viewBox="0 0 100 60" preserveAspectRatio="none"><defs>' +
            '<linearGradient id="a" x1="0" y1="0" x2="0" y2="1">' +
              '<stop offset="0" stop-color="#E7E0D3"/><stop offset="0.45" stop-color="#8F887C"/><stop offset="1" stop-color="#3E3933"/>' +
            '</linearGradient></defs>' +
            '<path d="M100 44 L30 44 Q18 44 18 32 L18 0 L28 0 L28 30 Q28 34 32 34 L100 34 Z" fill="url(#a)"/>' +
            '<circle cx="23" cy="39" r="4" fill="#5A5348" stroke="#E7E0D3" stroke-width="0.6"/>' +
            '<rect x="90" y="30" width="10" height="18" rx="1.5" fill="#2A221A"/>' +
            '</svg>';
    }

    // Kenop gulung film dilihat dari samping: silinder kuningan bergerigi.
    // Gerigi dibuat dari strip tinggi yang digeser (transform), bayangan silinder diam.
    function knurlSVG() {
        var lines = '';
        for (var k = 0; k < 40; k++) {
            var y = k * 6;
            lines += '<rect x="0" y="' + y + '" width="20" height="2.4" fill="#5A4120" opacity="0.75"/>';
            lines += '<rect x="0" y="' + (y + 2.4) + '" width="20" height="1" fill="#FFF0C8" opacity="0.35"/>';
        }
        return '<svg xmlns="http://www.w3.org/2000/svg" width="80" height="960" viewBox="0 0 20 240" preserveAspectRatio="none">' +
            '<rect width="20" height="240" fill="#B8913F"/>' + lines + '</svg>';
    }

    // ------------------------------------------------------------------
    // Rakitan DOM
    // ------------------------------------------------------------------
    function build() {
        rig = div('pbc-rig');
        rig.setAttribute('aria-hidden', 'true');
        rig.setAttribute('data-pbc', 'off');

        parts.bloom = div('pbc-bloom', rig);
        var enter = parts.enter = div('pbc-enter', rig);

        // Kepala tripod + penjepit di atas figura (2D, diam)
        var mount = div('pbc-mount', enter);
        div('pbc-mount-shadow', mount);
        div('pbc-clamp', mount);
        div('pbc-swivel', mount);

        var persp = div('pbc-persp', enter);
        var recoil = parts.recoil = div('pbc-recoil', persp);
        var sway = parts.sway = div('pbc-sway', recoil);
        var box = parts.box = div('pbc-box', sway);

        var top = div('pbc-face pbc-face--top', box);
        top.appendChild(svgImg(topSVG(), 'pbc-tex'));
        var side = div('pbc-face pbc-face--side', box);
        side.appendChild(svgImg(sideSVG(), 'pbc-tex'));

        // Kenop gulung menempel di sisi kanan
        var knob = div('pbc-knob', box);
        var knobClip = div('pbc-knob-clip', knob);
        parts.knurl = knobClip.appendChild(svgImg(knurlSVG(), 'pbc-knurl'));
        div('pbc-knob-shade', knob);
        div('pbc-knob-cap', knob);

        var front = div('pbc-face pbc-face--front', box);
        front.appendChild(svgImg(frontSVG(), 'pbc-tex'));
        var lens = div('pbc-lens', front);
        lens.insertAdjacentHTML('beforeend', irisSVG());
        parts.iris = lens.firstChild;
        lens.appendChild(svgImg(glintSVG(), 'pbc-glint'));
        parts.spec = div('pbc-spec', lens);
        div('pbc-spec pbc-spec--dot', lens);

        // Penghitung bingkai: gulungan angka 0-9 yang digeser vertikal
        var counter = div('pbc-counter', front);
        var reel = parts.reel = div('pbc-reel', counter);
        for (var n = 0; n <= 9; n++) {
            var s = document.createElement('span');
            s.textContent = String(n);
            reel.appendChild(s);
        }
        // Lampu siap amber
        var lamp = parts.lamp = div('pbc-lamp', front);
        div('pbc-lamp-glow', lamp);

        // Lampu kilat di kiri
        var flash = parts.flash = div('pbc-flash', box);
        flash.appendChild(svgImg(armSVG(), 'pbc-arm'));
        var dish = div('pbc-dish', flash);
        dish.appendChild(svgImg(dishSVG(), 'pbc-tex'));
        var bulb = parts.bulb = div('pbc-bulb', dish);
        bulb.appendChild(svgImg(bulbSVG(), 'pbc-tex'));
        div('pbc-bulb-spent', bulb);
        div('pbc-bulb-fire', bulb);
        parts.ember = div('pbc-ember', dish);
        var puff = parts.puff = div('pbc-puff', dish);
        div('', puff); div('', puff); div('', puff);

        return rig;
    }

    function viewfinder() {
        var v = document.getElementById('video-stream');
        return v ? v.parentElement : null;
    }

    // Letakkan kamera di tengah atas figura jendela kamera. Ukuran mengikuti ruang
    // kosong di atas figura (di tengah header yang memang lowong).
    function layout() {
        if (!rig) return;
        var vf = viewfinder();
        var panel = vf ? vf.parentElement : null;
        if (!vf || !panel) return;
        if (rig.parentElement !== panel) panel.appendChild(rig);
        var root = document.documentElement;
        var cs = getComputedStyle(vf);
        var bt = parseFloat(cs.borderTopWidth) || 0;            // passe-partout
        var ax = vf.offsetLeft + vf.offsetWidth / 2;
        var ay = vf.offsetTop + bt;                              // tepi atas video
        var vw = window.innerWidth, vh = window.innerHeight;
        // Ruang dari tepi atas viewport sampai tepi atas video, tanpa ruang tambahan
        // yang sudah kita sisipkan sebelumnya (--pbc-room).
        var room = parseFloat(root.style.getPropertyValue('--pbc-room')) || 0;
        var space = Math.max(0, panel.getBoundingClientRect().top + ay);
        var base = space - room;
        // Kamera dibuat besar supaya jelas 'dia' yang memotret. Kalau ruang di atas
        // figura kurang, panel kamera digeser turun (--pbc-room) dan jendela video
        // sedikit diperkecil lewat CSS supaya tombol bawah tetap di layar.
        var want = Math.max(120, Math.min(200, vh * 0.2, vw * 0.13));
        var need = 43 + want * 1.24 + 6;
        var nextRoom = Math.round(Math.max(0, need - base));
        if (Math.abs(nextRoom - room) > 1) {
            root.style.setProperty('--pbc-room', nextRoom + 'px');
            // Posisi panel berubah: ukur ulang di frame berikutnya.
            requestAnimationFrame(layout);
            return;
        }
        var h = Math.max(72, Math.min(want, (space - 49) / 1.24));
        rig.style.left = Math.round(ax) + 'px';
        rig.style.top = Math.round(ay) + 'px';
        rig.style.setProperty('--h', Math.round(h) + 'px');
    }

    function mount() {
        if (!rig) build();
        layout();
        return !!rig.parentElement;
    }

    // ------------------------------------------------------------------
    // Keadaan
    // ------------------------------------------------------------------
    function setCounter(n) {
        if (!parts.reel) return;
        var d = Math.max(0, Math.min(9, n | 0));
        parts.reel.style.transform = 'translate3d(0,' + (-d * 10) + '%,0)';
    }
    function setIris(state) { if (rig) rig.setAttribute('data-iris', state); }

    function show() {
        if (!active()) return;
        clearTimeout(hideTimer);
        if (!mount()) return;
        if (shown) return;
        shown = true;
        clearLater();
        setIris('mid');
        rig.classList.remove('is-spent');
        rig.setAttribute('data-pbc', 'in');
        // Hitung ulang setelah panel selesai 'mengendap' (animasi tema 320 + 700 ms)
        later(layout, 60);
        later(layout, 1100);
    }

    function hide() {
        if (!rig || !shown) return;
        shown = false;
        clearLater();
        rig.setAttribute('data-pbc', 'out');
        hideTimer = setTimeout(function () {
            if (!shown && rig) {
                rig.setAttribute('data-pbc', 'off');
                document.documentElement.style.removeProperty('--pbc-room');
                rig.classList.remove('is-spent', 'is-fire', 'is-recoil', 'is-wind', 'is-ember', 'is-puff');
            }
        }, reduced() ? 260 : 520);
    }

    // Film digulung: kenop berputar tiga klik, badan sedikit bergetar, angka berganti.
    function wind(frameNo) {
        knobTurns += 1;
        if (parts.knurl) parts.knurl.style.transform = 'translate3d(0,' + (-(knobTurns % 8) * 12.5) + '%,0)';
        replay(rig, 'is-wind');
        later(function () { setCounter(frameNo); }, reduced() ? 0 : 260);
        ratchet();
    }

    function blinkLamp() { replay(parts.lamp, 'is-blink'); }

    function shutter() {
        rig.classList.remove('is-ember', 'is-puff');
        replay(rig, 'is-snap');
        replay(rig, 'is-fire');
        if (!reduced()) replay(rig, 'is-recoil');
        rig.classList.add('is-spent');
        setIris('mid');
    }

    function settle() {
        rig.classList.remove('is-recoil');
        replay(rig, 'is-ember');
        if (!reduced()) replay(rig, 'is-puff');
    }

    // ------------------------------------------------------------------
    // Bunyi gigi pengunci film (dibangkitkan, tanpa berkas). Tidak pernah melempar.
    // ------------------------------------------------------------------
    var ac = null;
    function ratchet() {
        try {
            var AC = window.AudioContext || window.webkitAudioContext;
            if (!AC) return;
            if (!ac) ac = new AC();
            if (ac.state === 'suspended') ac.resume().catch(function () {});
            var t0 = ac.currentTime + 0.01;
            var len = Math.floor(ac.sampleRate * 0.03);
            var buf = ac.createBuffer(1, len, ac.sampleRate);
            var ch = buf.getChannelData(0);
            for (var i = 0; i < len; i++) ch[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3);
            for (var c = 0; c < 3; c++) {
                var src = ac.createBufferSource();
                src.buffer = buf;
                var bp = ac.createBiquadFilter();
                bp.type = 'bandpass';
                bp.frequency.value = 2600 - c * 180;
                bp.Q.value = 4;
                var g = ac.createGain();
                var t = t0 + c * 0.11;
                g.gain.setValueAtTime(0.0001, t);
                g.gain.exponentialRampToValueAtTime(0.22, t + 0.003);
                g.gain.exponentialRampToValueAtTime(0.0001, t + 0.028);
                src.connect(bp); bp.connect(g); g.connect(ac.destination);
                src.start(t);
                src.stop(t + 0.04);
            }
        } catch (e) { /* audio diblokir: diam saja */ }
    }

    // ------------------------------------------------------------------
    // Kait mesin
    // ------------------------------------------------------------------
    document.addEventListener('pb:step', function (e) {
        try {
            var step = e && e.detail && e.detail.step;
            if (active() && step === 'camera') show();
            else hide();
        } catch (err) { /* jangan pernah mengganggu mesin */ }
    });

    document.addEventListener('pb:capture', function (e) {
        try {
            if (!active()) { hide(); return; }
            var d = (e && e.detail) || {};
            switch (d.phase) {
                case 'pose':
                    if (!shown) show();
                    if (!rig) return;
                    rig.classList.remove('is-ember', 'is-puff', 'is-recoil');
                    if (rig.classList.contains('is-spent')) {
                        rig.classList.remove('is-spent');
                        replay(parts.bulb, 'is-fresh'); // bohlam baru dipasang
                    }
                    setIris('mid');
                    wind((d.pose | 0) + 1);
                    break;
                case 'tick':
                    if (!shown || !rig) return;
                    blinkLamp();
                    if (d.n === 1) setIris('open');
                    break;
                case 'shutter':
                    if (!shown) show();
                    if (rig) shutter();
                    break;
                case 'review':
                    if (rig && shown) settle();
                    break;
                case 'retake':
                case 'advance':
                    if (rig) rig.classList.remove('is-recoil');
                    break;
                case 'cancel':
                    hide();
                    break;
            }
        } catch (err) { /* jangan pernah mengganggu mesin */ }
    });

    var resizeRaf = 0;
    window.addEventListener('resize', function () {
        if (!shown) return;
        cancelAnimationFrame(resizeRaf);
        resizeRaf = requestAnimationFrame(layout);
    });

    NS.capture = {
        show: show,
        hide: hide,
        layout: layout,
        isShown: function () { return shown; }
    };
})();
