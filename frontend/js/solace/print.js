/*
 * Solace: animasi cetak "kamera kotak tua" (Agen D).
 *
 * API:
 *   PBSolace.print.play({ poses, resultUrl, sound = true, keepPrint = false }) -> Promise<{
 *       previewRect: DOMRect,   // kotak hasil cetak (tanpa rotasi), koordinat viewport
 *       rotation: number,       // derajat rotasi hasil cetak (-1.5)
 *       skipped: boolean,       // true kalau tamu mengetuk atau batas 5 dtk tercapai
 *       dispose: () => void     // buang overlay (hanya perlu kalau keepPrint: true)
 *   }>
 *   PBSolace.print.targetRect(aspect?) -> DOMRect   // posisi akhir hasil, bisa dihitung lebih dulu
 *   PBSolace.print.skip()                            // lewati animasi yang sedang jalan
 *   PBSolace.print.isPlaying() -> boolean
 *   PBSolace.print.TIMELINE                          // jadwal fase (ms), untuk referensi
 *
 * Urutan: kamera muncul -> bunyi rana -> gulungan film keluar dari celah samping ->
 * bingkai negatif berubah positif bergelombang -> hasil cetak naik dan diam di separuh
 * kiri layar sambil overlay memudar. Ketuk atau tekan tombol apa pun = langsung selesai.
 * Hanya transform dan opacity yang dianimasikan.
 *
 * Membutuhkan frontend/css/solace-print.css.
 */
(function () {
    'use strict';

    var NS = (window.PBSolace = window.PBSolace || {});

    // Jadwal fase dalam milidetik sejak animasi mulai (setelah gambar siap).
    var T = {
        enter: { at: 0, dur: 520 },        // latar dan kamera masuk
        shutter: { at: 520, dur: 240 },     // getar "klak" rana + kilau lensa
        unroll: { at: 720, dur: 1100 },     // film keluar dari celah samping
        develop: { at: 1000, step: 170, dur: 560 }, // negatif -> positif, per bingkai
        print: { at: 2000, dur: 1000 },      // hasil cetak naik ke separuh kiri
        exit: { at: 1920, dur: 480 },       // kamera dan film memudar
        fade: { at: 2320, dur: 680 },       // latar memudar
        total: 3000
    };
    var HARD_CAP_MS = 5000;
    var PRINT_ROT = -1.5;
    var EASE_OUT = 'cubic-bezier(0.22, 0.61, 0.36, 1)';
    var EASE_FEED = 'cubic-bezier(0.30, 0.05, 0.20, 1)';
    var EASE_SETTLE = 'cubic-bezier(0.20, 0.70, 0.20, 1)';

    var current = null; // sesi yang sedang jalan

    // ------------------------------------------------------------------
    // Geometri
    // ------------------------------------------------------------------

    // Posisi akhir hasil cetak: tengah separuh kiri layar (lanskap) atau
    // bagian atas tengah (potret sempit). Rasio default 4:5 (1200 x 1500).
    function targetRect(aspect) {
        var a = aspect > 0 ? aspect : 0.8; // lebar / tinggi
        var vw = window.innerWidth, vh = window.innerHeight;
        var w, h, x, y;
        if (vw >= vh * 0.9) {
            h = Math.min(vh * 0.8, (vw * 0.5 * 0.82) / a);
            w = h * a;
            x = vw * 0.25 - w / 2;
            y = (vh - h) / 2;
            if (x < vw * 0.03) x = vw * 0.03;
        } else {
            h = Math.min(vh * 0.52, (vw * 0.86) / a);
            w = h * a;
            x = (vw - w) / 2;
            y = vh * 0.05;
        }
        return new DOMRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
    }

    function layout(nFrames) {
        var vw = window.innerWidth, vh = window.innerHeight;
        var portrait = vw < vh * 0.9;
        var camH = Math.max(180, Math.min(vh * (portrait ? 0.32 : 0.46), 460, vw * (portrait ? 0.5 : 0.34)));
        var camW = camH * (420 / 400);
        var camCx = vw * (portrait ? 0.3 : 0.40);
        var camCy = vh * 0.45;
        var camX = camCx - camW / 2;
        var camY = camCy - camH / 2;
        // Celah film di SVG: x 353, tengah y 233 (viewBox 420 x 400)
        var filmH = camH * 0.34;
        var filmX = camX + camW * (350 / 420);
        var filmY = camY + camH * (233 / 400) - filmH / 2;
        var frameH = filmH * 0.62;
        var frameW = frameH * 1.5;
        var gap = filmH * 0.14;
        var leadIn = filmH * 0.5;  // ujung depan film (kanan)
        var tail = filmH * 0.9;    // sisa film yang masih di dalam kamera (kiri)
        var filmW = tail + nFrames * frameW + (nFrames - 1) * gap + leadIn;
        return {
            vw: vw, vh: vh, camW: camW, camH: camH, camX: camX, camY: camY, camCx: camCx, camCy: camCy,
            filmX: filmX, filmY: filmY, filmH: filmH, filmW: filmW,
            frameW: frameW, frameH: frameH, gap: gap, leadIn: leadIn, tail: tail
        };
    }

    // ------------------------------------------------------------------
    // Kamera kotak (SVG). Generik, tanpa merek atau tulisan apa pun.
    // viewBox 420 x 400: muka depan x 60-300, samping kanan miring ke belakang.
    // ------------------------------------------------------------------
    function cameraSVG() {
        // Garis gerigi pada kenop putar
        var knurl = '';
        for (var k = 0; k < 9; k++) {
            var ky = 94 + k * 4.2;
            knurl += '<line x1="337" y1="' + ky + '" x2="357" y2="' + ky + '" stroke="#5A4120" stroke-width="1" opacity="0.7"/>';
        }
        // Alur dekoratif di pelat depan (art deco)
        var grooves = '';
        for (var g = 0; g < 6; g++) {
            var gy = 152 + g * 5;
            grooves += '<rect x="112" y="' + gy + '" width="136" height="1.6" fill="#6E5126" opacity="0.55"/>';
            grooves += '<rect x="112" y="' + (gy + 1.6) + '" width="136" height="0.8" fill="#F4DFA6" opacity="0.35"/>';
        }
        var ribs = '';
        for (var r = 0; r < 13; r++) {
            var rx = 116 + r * 10;
            ribs += '<rect x="' + rx + '" y="298" width="1.4" height="22" fill="#6E5126" opacity="0.5"/>';
            ribs += '<rect x="' + (rx + 1.4) + '" y="298" width="0.8" height="22" fill="#F4DFA6" opacity="0.3"/>';
        }

        return '' +
'<svg viewBox="0 0 420 400" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" focusable="false">' +
'<defs>' +
  // Tekstur kulit sintetis: bintik terang dan gelap, dipotong ke bentuknya
  '<filter id="pbsp-lea-lt" x="0" y="0" width="100%" height="100%">' +
    '<feTurbulence type="fractalNoise" baseFrequency="1.15" numOctaves="2" seed="4" result="n"/>' +
    '<feColorMatrix in="n" type="matrix" values="0 0 0 0 1  0 0 0 0 0.86  0 0 0 0 0.68  1.6 0 0 0 -0.78"/>' +
    '<feComposite in2="SourceGraphic" operator="in"/>' +
  '</filter>' +
  '<filter id="pbsp-lea-dk" x="0" y="0" width="100%" height="100%">' +
    '<feTurbulence type="fractalNoise" baseFrequency="0.42" numOctaves="3" seed="11" result="n"/>' +
    '<feColorMatrix in="n" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 1.5 0 0 -0.6"/>' +
    '<feComposite in2="SourceGraphic" operator="in"/>' +
  '</filter>' +
  '<filter id="pbsp-soft" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="2.2"/></filter>' +
  '<filter id="pbsp-soft2" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="0.8"/></filter>' +

  '<linearGradient id="pbsp-front" x1="0" y1="0" x2="1" y2="1">' +
    '<stop offset="0" stop-color="#3A2A1E"/><stop offset="0.45" stop-color="#241911"/><stop offset="1" stop-color="#130D09"/>' +
  '</linearGradient>' +
  '<linearGradient id="pbsp-side" x1="0" y1="0" x2="1" y2="0">' +
    '<stop offset="0" stop-color="#1A120C"/><stop offset="1" stop-color="#0C0806"/>' +
  '</linearGradient>' +
  '<linearGradient id="pbsp-top" x1="0" y1="1" x2="0.3" y2="0">' +
    '<stop offset="0" stop-color="#4A3524"/><stop offset="1" stop-color="#2C1F15"/>' +
  '</linearGradient>' +
  '<linearGradient id="pbsp-brass" x1="0" y1="0" x2="0.35" y2="1">' +
    '<stop offset="0" stop-color="#E9CD8C"/><stop offset="0.28" stop-color="#C9A45C"/>' +
    '<stop offset="0.55" stop-color="#9C7A3A"/><stop offset="0.78" stop-color="#D8B878"/><stop offset="1" stop-color="#7A5C2C"/>' +
  '</linearGradient>' +
  '<linearGradient id="pbsp-brass-v" x1="0" y1="0" x2="0" y2="1">' +
    '<stop offset="0" stop-color="#F0D9A0"/><stop offset="0.45" stop-color="#B8913F"/><stop offset="1" stop-color="#6C5024"/>' +
  '</linearGradient>' +
  '<radialGradient id="pbsp-chrome" cx="0.38" cy="0.32" r="0.75">' +
    '<stop offset="0" stop-color="#F6ECD8"/><stop offset="0.35" stop-color="#C8B595"/>' +
    '<stop offset="0.7" stop-color="#7C6A50"/><stop offset="1" stop-color="#3E3226"/>' +
  '</radialGradient>' +
  '<radialGradient id="pbsp-barrel" cx="0.5" cy="0.5" r="0.5">' +
    '<stop offset="0.6" stop-color="#1A140F"/><stop offset="0.9" stop-color="#3A2E22"/><stop offset="1" stop-color="#0E0B08"/>' +
  '</radialGradient>' +
  '<radialGradient id="pbsp-glass" cx="0.4" cy="0.36" r="0.7">' +
    '<stop offset="0" stop-color="#3B4656"/><stop offset="0.35" stop-color="#1A2029"/>' +
    '<stop offset="0.75" stop-color="#07090C"/><stop offset="1" stop-color="#020203"/>' +
  '</radialGradient>' +
  '<radialGradient id="pbsp-vf" cx="0.35" cy="0.3" r="0.8">' +
    '<stop offset="0" stop-color="#4C5662"/><stop offset="0.5" stop-color="#151A20"/><stop offset="1" stop-color="#050607"/>' +
  '</radialGradient>' +
  '<linearGradient id="pbsp-strap" x1="0" y1="0" x2="0" y2="1">' +
    '<stop offset="0" stop-color="#5A3A24"/><stop offset="1" stop-color="#2E1D12"/>' +
  '</linearGradient>' +
  // Cahaya hangat dari kiri atas di muka depan
  '<radialGradient id="pbsp-key" cx="0.2" cy="0.1" r="0.9">' +
    '<stop offset="0" stop-color="#FFC98A" stop-opacity="0.22"/><stop offset="0.6" stop-color="#FFC98A" stop-opacity="0.04"/><stop offset="1" stop-color="#FFC98A" stop-opacity="0"/>' +
  '</radialGradient>' +
'</defs>' +

// --- Tali kulit di atas ---
'<path d="M128 58 C 150 6, 270 6, 292 50" fill="none" stroke="url(#pbsp-strap)" stroke-width="15" stroke-linecap="butt"/>' +
'<path d="M128 58 C 150 6, 270 6, 292 50" fill="none" stroke="#C9A878" stroke-width="0.9" stroke-dasharray="3 3" opacity="0.45" transform="translate(0 -4.6)"/>' +
'<path d="M128 58 C 150 6, 270 6, 292 50" fill="none" stroke="#C9A878" stroke-width="0.9" stroke-dasharray="3 3" opacity="0.3" transform="translate(0 4.6)"/>' +
'<path d="M134 46 C 158 4, 262 4, 286 40" fill="none" stroke="#FFDDB0" stroke-width="1.2" opacity="0.18"/>' +

// --- Sisi atas ---
'<path d="M60 70 L120 40 L360 40 L300 70 Z" fill="url(#pbsp-top)"/>' +
'<path d="M60 70 L120 40 L360 40 L300 70 Z" fill="#fff" opacity="0.05" filter="url(#pbsp-lea-lt)"/>' +
// Gesper tali
'<path d="M118 52 L140 41 L148 41 L126 52 Z" fill="url(#pbsp-brass-v)"/>' +
'<path d="M280 52 L302 41 L310 41 L288 52 Z" fill="url(#pbsp-brass-v)"/>' +

// --- Sisi kanan ---
'<path d="M300 70 L360 40 L360 330 L300 360 Z" fill="url(#pbsp-side)"/>' +
'<path d="M300 70 L360 40 L360 330 L300 360 Z" fill="#fff" opacity="0.6" filter="url(#pbsp-lea-dk)"/>' +
'<path d="M300 70 L360 40 L360 330 L300 360 Z" fill="#fff" opacity="0.035" filter="url(#pbsp-lea-lt)"/>' +
// Celah film (miring mengikuti perspektif sisi)
'<path d="M343 168 L355 162 L355 298 L343 304 Z" fill="#050302"/>' +
'<path d="M340.5 169.2 L343 168 L343 304 L340.5 305.2 Z" fill="url(#pbsp-brass-v)" opacity="0.9"/>' +
'<path d="M355 162 L357 161 L357 297 L355 298 Z" fill="#8C6C34" opacity="0.8"/>' +
// Kenop putar film (kuningan, bergerigi)
'<rect x="333" y="90" width="7" height="40" rx="2" fill="#2A1E12"/>' +
'<rect x="337" y="92" width="20" height="36" rx="3" fill="url(#pbsp-brass-v)"/>' +
knurl +
'<ellipse cx="357" cy="110" rx="5" ry="18" fill="url(#pbsp-brass)" stroke="#5A4120" stroke-width="0.8"/>' +
'<ellipse cx="357.5" cy="104" rx="1.6" ry="7" fill="#FFF3D2" opacity="0.55" filter="url(#pbsp-soft2)"/>' +
// Tuas rana di sisi
'<path d="M318 300 L338 290 L340 296 L320 306 Z" fill="url(#pbsp-chrome)"/>' +
'<circle cx="318.5" cy="303" r="4" fill="url(#pbsp-chrome)" stroke="#3E3226" stroke-width="0.6"/>' +

// --- Muka depan ---
'<rect x="60" y="70" width="240" height="290" fill="url(#pbsp-front)"/>' +
'<rect x="60" y="70" width="240" height="290" fill="#fff" opacity="0.55" filter="url(#pbsp-lea-dk)"/>' +
'<rect x="60" y="70" width="240" height="290" fill="#fff" opacity="0.07" filter="url(#pbsp-lea-lt)"/>' +
'<rect x="60" y="70" width="240" height="290" fill="url(#pbsp-key)"/>' +
// Lis logam di tepi
'<path d="M60 70 L300 70" stroke="#C9A878" stroke-width="1.4" opacity="0.55"/>' +
'<path d="M300 70 L300 360" stroke="#8C7050" stroke-width="1.2" opacity="0.5"/>' +
'<path d="M300 70 L360 40" stroke="#C9A878" stroke-width="1" opacity="0.35"/>' +
'<path d="M60 70 L60 360" stroke="#000" stroke-width="1" opacity="0.4"/>' +
// Sudut pelindung logam
'<path d="M60 70 L74 70 L74 74 L64 74 L64 84 L60 84 Z" fill="url(#pbsp-brass-v)" opacity="0.85"/>' +
'<path d="M300 70 L286 70 L286 74 L296 74 L296 84 L300 84 Z" fill="url(#pbsp-brass-v)" opacity="0.85"/>' +
'<path d="M60 360 L74 360 L74 356 L64 356 L64 346 L60 346 Z" fill="url(#pbsp-brass-v)" opacity="0.7"/>' +
'<path d="M300 360 L286 360 L286 356 L296 356 L296 346 L300 346 Z" fill="url(#pbsp-brass-v)" opacity="0.7"/>' +

// Jendela bidik kiri dan kanan
'<rect x="86" y="88" width="46" height="34" rx="5" fill="url(#pbsp-chrome)"/>' +
'<rect x="90" y="92" width="38" height="26" rx="3" fill="url(#pbsp-vf)"/>' +
'<path d="M94 96 L108 96 L96 110 Z" fill="#E8EEF5" opacity="0.18"/>' +
'<rect x="228" y="88" width="46" height="34" rx="5" fill="url(#pbsp-chrome)"/>' +
'<rect x="232" y="92" width="38" height="26" rx="3" fill="url(#pbsp-vf)"/>' +
'<path d="M236 96 L250 96 L238 110 Z" fill="#E8EEF5" opacity="0.18"/>' +

// Pelat kuningan berukir
'<rect x="104" y="140" width="152" height="188" rx="10" fill="url(#pbsp-brass)"/>' +
'<rect x="104" y="140" width="152" height="188" rx="10" fill="none" stroke="#4E3A1C" stroke-width="1.2" opacity="0.7"/>' +
'<rect x="107.5" y="143.5" width="145" height="181" rx="8" fill="none" stroke="#F6E3B0" stroke-width="0.8" opacity="0.45"/>' +
grooves + ribs +
// Ceruk gelap di sekitar lensa
'<circle cx="180" cy="240" r="56" fill="#2A1E10" opacity="0.55"/>' +
'<circle cx="180" cy="240" r="55" fill="none" stroke="#F4DFA6" stroke-width="0.9" opacity="0.45" transform="translate(0.8 1)"/>' +

// --- Lensa ---
'<circle cx="180" cy="240" r="50" fill="url(#pbsp-chrome)"/>' +
'<circle cx="180" cy="240" r="46" fill="none" stroke="#2E2418" stroke-width="4" stroke-dasharray="1.3 1.9" opacity="0.8"/>' +
'<circle cx="180" cy="240" r="42" fill="url(#pbsp-barrel)"/>' +
'<circle cx="180" cy="240" r="34" fill="none" stroke="#B8913F" stroke-width="1.4" opacity="0.65"/>' +
'<circle cx="180" cy="240" r="31" fill="url(#pbsp-glass)"/>' +
'<circle cx="180" cy="240" r="20" fill="none" stroke="#6F8FB4" stroke-width="1" opacity="0.22"/>' +
'<circle cx="180" cy="240" r="11" fill="none" stroke="#B48CE0" stroke-width="0.8" opacity="0.18"/>' +
// Pantulan hangat bawah kanan
'<path d="M201 248 A 22 22 0 0 1 186 262" fill="none" stroke="#FFB36A" stroke-width="3" stroke-linecap="round" opacity="0.38" filter="url(#pbsp-soft2)"/>' +
// Kilap utama
'<ellipse cx="168" cy="227" rx="10" ry="5.5" transform="rotate(-35 168 227)" fill="#FFF7E8" opacity="0.85" filter="url(#pbsp-soft)"/>' +
'<ellipse cx="166" cy="226" rx="3.6" ry="2" transform="rotate(-35 166 226)" fill="#FFFFFF" opacity="0.95"/>' +
'<circle cx="193" cy="254" r="1.8" fill="#FFF1DC" opacity="0.5"/>' +
// Kilap pada cincin krom
'<path d="M146 214 A 44 44 0 0 1 170 198" fill="none" stroke="#FFF6E2" stroke-width="2.4" stroke-linecap="round" opacity="0.6" filter="url(#pbsp-soft2)"/>' +

// Tombol rana kecil di depan kanan atas pelat
'<rect x="268" y="146" width="18" height="10" rx="2" fill="url(#pbsp-chrome)"/>' +
'</svg>';
    }

    // ------------------------------------------------------------------
    // Bingkai film: positif dan negatif dari kanvas pose (crop "cover" 3:2)
    // ------------------------------------------------------------------
    function drawCover(src, w, h) {
        var c = document.createElement('canvas');
        c.width = w; c.height = h;
        var ctx = c.getContext('2d');
        ctx.fillStyle = '#1A120C';
        ctx.fillRect(0, 0, w, h);
        try {
            var sw = src.width || src.naturalWidth || 0;
            var sh = src.height || src.naturalHeight || 0;
            if (sw > 0 && sh > 0) {
                var s = Math.max(w / sw, h / sh);
                var dw = sw * s, dh = sh * s;
                ctx.drawImage(src, (w - dw) / 2, (h - dh) / 2, dw, dh);
            }
        } catch (e) { /* sumber rusak: biarkan bingkai gelap */ }
        return c;
    }

    // Negatif berwarna: dibalik lalu dikalikan topeng jingga khas film warna.
    function makeNegative(pos) {
        var w = pos.width, h = pos.height;
        var c = document.createElement('canvas');
        c.width = w; c.height = h;
        var ctx = c.getContext('2d');
        try {
            var img = pos.getContext('2d').getImageData(0, 0, w, h);
            var d = img.data;
            for (var i = 0; i < d.length; i += 4) {
                var r = 255 - d[i], g = 255 - d[i + 1], b = 255 - d[i + 2];
                d[i] = 70 + r * 0.72;
                d[i + 1] = 28 + g * 0.50;
                d[i + 2] = 8 + b * 0.30;
            }
            ctx.putImageData(img, 0, 0);
        } catch (e) {
            // Kanvas tercemar (lintas asal): pakai filter CSS sebagai cadangan
            ctx.filter = 'invert(1) sepia(1) saturate(2.6) hue-rotate(-14deg) brightness(0.78)';
            ctx.drawImage(pos, 0, 0);
            c.dataset.fallback = '1';
        }
        return c;
    }

    // ------------------------------------------------------------------
    // Suara mekanis lembut (dibangkitkan, tanpa berkas)
    // ------------------------------------------------------------------
    function makeSound() {
        var AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return null;
        var ac;
        try { ac = new AC(); } catch (e) { return null; }
        try { if (ac.state === 'suspended') ac.resume().catch(function () {}); } catch (e) { /* diblokir */ }
        var master = ac.createGain();
        master.gain.value = 0.32;
        master.connect(ac.destination);

        var noiseBuf = (function () {
            var len = Math.floor(ac.sampleRate * 0.25);
            var b = ac.createBuffer(1, len, ac.sampleRate);
            var ch = b.getChannelData(0);
            for (var i = 0; i < len; i++) ch[i] = Math.random() * 2 - 1;
            return b;
        })();

        function burst(t, dur, freq, q, gain) {
            var src = ac.createBufferSource();
            src.buffer = noiseBuf;
            var bp = ac.createBiquadFilter();
            bp.type = 'bandpass'; bp.frequency.value = freq; bp.Q.value = q;
            var g = ac.createGain();
            g.gain.setValueAtTime(0.0001, t);
            g.gain.exponentialRampToValueAtTime(gain, t + 0.003);
            g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
            src.connect(bp); bp.connect(g); g.connect(master);
            src.start(t); src.stop(t + dur + 0.02);
        }
        function thump(t, f0, dur, gain) {
            var o = ac.createOscillator();
            o.type = 'sine';
            o.frequency.setValueAtTime(f0, t);
            o.frequency.exponentialRampToValueAtTime(f0 * 0.45, t + dur);
            var g = ac.createGain();
            g.gain.setValueAtTime(0.0001, t);
            g.gain.exponentialRampToValueAtTime(gain, t + 0.004);
            g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
            o.connect(g); g.connect(master);
            o.start(t); o.stop(t + dur + 0.02);
        }

        return {
            // Rana: klik logam tajam, pegas, lalu klik penutup
            shutter: function (delayMs) {
                try {
                    var t = ac.currentTime + delayMs / 1000;
                    burst(t, 0.035, 3200, 2.2, 0.55);
                    thump(t, 180, 0.07, 0.35);
                    burst(t + 0.045, 0.05, 1800, 3, 0.22);
                    burst(t + 0.11, 0.03, 2600, 2.5, 0.4);
                    thump(t + 0.11, 140, 0.06, 0.25);
                } catch (e) { /* abaikan */ }
            },
            // Putaran film: deretan klik ratchet yang melambat
            winding: function (delayMs, durMs) {
                try {
                    var t0 = ac.currentTime + delayMs / 1000;
                    var n = 16;
                    for (var i = 0; i < n; i++) {
                        var p = i / (n - 1);
                        var tt = t0 + (durMs / 1000) * (1 - Math.pow(1 - p, 1.6));
                        burst(tt, 0.018, 4200 + (i % 2) * 600, 4, 0.16 * (1 - p * 0.5));
                    }
                } catch (e) { /* abaikan */ }
            },
            close: function () {
                try { master.gain.setTargetAtTime(0.0001, ac.currentTime, 0.03); } catch (e) { /* abaikan */ }
                setTimeout(function () { try { ac.close(); } catch (e) { /* abaikan */ } }, 400);
            }
        };
    }

    // ------------------------------------------------------------------
    // Utilitas
    // ------------------------------------------------------------------
    function el(tag, cls, parent) {
        var e = document.createElement(tag);
        if (cls) e.className = cls;
        if (parent) parent.appendChild(e);
        return e;
    }
    function px(n) { return Math.round(n * 100) / 100 + 'px'; }
    function wait(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
    function prefersReducedMotion() {
        try { return window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) { return false; }
    }

    function loadImage(url) {
        return new Promise(function (resolve) {
            if (!url) return resolve(null);
            var img = new Image();
            img.decoding = 'async';
            img.alt = '';
            img.onerror = function () { resolve(img); };
            img.src = url;
            var p = img.decode ? img.decode() : new Promise(function (r) { img.onload = r; });
            Promise.race([p, wait(1500)]).then(function () { resolve(img); }, function () { resolve(img); });
        });
    }

    // ------------------------------------------------------------------
    // play()
    // ------------------------------------------------------------------
    function play(opts) {
        opts = opts || {};
        if (current) current.finish(true);

        var poses = (opts.poses || []).filter(Boolean).slice(0, 4);
        var soundOn = opts.sound !== false;
        var keepPrint = !!opts.keepPrint;
        var reduced = prefersReducedMotion();

        var session = {
            done: false,
            anims: [],
            timers: [],
            overlay: null,
            printEl: null,
            rect: null,
            audio: null,
            listeners: []
        };
        current = session;

        var resolveFn;
        var promise = new Promise(function (r) { resolveFn = r; });

        function on(target, type, fn, o) {
            target.addEventListener(type, fn, o);
            session.listeners.push([target, type, fn, o]);
        }
        function offAll() {
            session.listeners.forEach(function (l) { l[0].removeEventListener(l[1], l[2], l[3]); });
            session.listeners = [];
        }

        // Geser cetakan yang sedang diam ke kotak tujuan (koordinat viewport, tanpa
        // rotasi), mis. kotak gambar pratinjau di layar hasil. Dipakai sebelum dispose()
        // supaya pergantian dari animasi ke layar hasil tidak melompat.
        function settleTo(target, ms) {
            ms = ms || 520;
            return new Promise(function (resolve) {
                var p = session.printEl, r = session.rect;
                if (!p || !r || !target || !target.width || typeof p.animate !== 'function') { resolve(); return; }
                var dx = (target.x + target.width / 2) - (r.x + r.width / 2);
                var dy = (target.y + target.height / 2) - (r.y + r.height / 2);
                var sx = target.width / r.width, sy = target.height / r.height;
                var rot = 'rotate(' + PRINT_ROT + 'deg)';
                var done = false;
                var end = function () { if (!done) { done = true; resolve(); } };
                try {
                    var a = p.animate([
                        { transform: rot, opacity: 1 },
                        { transform: 'translate(' + dx + 'px, ' + dy + 'px) ' + rot + ' scale(' + sx + ', ' + sy + ')', opacity: 1, boxShadow: '0 0 0 rgba(0,0,0,0)' }
                    ], { duration: ms, easing: 'cubic-bezier(0.2, 0.7, 0.2, 1)', fill: 'forwards' });
                    a.onfinish = end;
                    a.oncancel = end;
                } catch (e) { end(); }
                setTimeout(end, ms + 200);
            });
        }

        function dispose() {
            if (session.overlay && session.overlay.parentNode) session.overlay.parentNode.removeChild(session.overlay);
            session.overlay = null;
            session.printEl = null;
        }

        // Tutup sesi: hentikan semua animasi, taruh hasil di posisi akhir, resolve.
        function finish(skipped) {
            if (session.done) return;
            session.done = true;
            if (current === session) current = null;
            session.timers.forEach(clearTimeout);
            offAll();
            session.anims.forEach(function (a) { try { a.cancel(); } catch (e) { /* abaikan */ } });
            session.anims = [];
            if (session.audio) session.audio.close();

            var rect = session.rect || targetRect(0.8);
            if (session.overlay) {
                session.overlay.classList.add('pbsp-overlay--done');
                var bd = session.overlay.querySelector('.pbsp-backdrop');
                var stage = session.overlay.querySelector('.pbsp-stage');
                if (bd) bd.style.opacity = '0';
                if (stage) stage.style.opacity = '0';
                if (session.printEl) session.printEl.classList.add('pbsp-print--rest');
            }

            resolveFn({
                previewRect: rect,
                rotation: PRINT_ROT,
                skipped: !!skipped,
                settleTo: settleTo,
                dispose: dispose
            });

            if (!keepPrint) {
                // Dibuang setelah handler .then() pemanggil sempat menampilkan layar hasil.
                var removed = false;
                var rm = function () { if (!removed) { removed = true; dispose(); } };
                try { requestAnimationFrame(function () { requestAnimationFrame(rm); }); } catch (e) { /* abaikan */ }
                setTimeout(rm, 120);
            } else if (session.overlay) {
                session.overlay.classList.add('pbsp-overlay--keep');
            }
        }
        session.finish = finish;

        // Batas keras: apa pun yang macet, selesai di 5 dtk sejak play() dipanggil.
        session.timers.push(setTimeout(function () { finish(true); }, HARD_CAP_MS));

        // Ketukan / tombol = lewati. Klik susulan ditelan supaya tidak menekan tombol di bawahnya.
        function onSkip(ev) {
            if (session.done) return;
            try { ev.preventDefault(); ev.stopPropagation(); } catch (e) { /* abaikan */ }
            var swallow = function (e2) { e2.stopPropagation(); e2.preventDefault(); };
            window.addEventListener('click', swallow, true);
            setTimeout(function () { window.removeEventListener('click', swallow, true); }, 450);
            finish(true);
        }
        on(window, 'pointerdown', onSkip, true);
        on(window, 'keydown', onSkip, true);

        loadImage(opts.resultUrl).then(function (img) {
            if (session.done) return;
            try {
                build(img);
            } catch (e) {
                if (window.console) console.warn('[PBSolace.print] gagal membangun animasi:', e);
                finish(true);
            }
        });

        function build(img) {
            var aspect = (img && img.naturalWidth && img.naturalHeight) ? img.naturalWidth / img.naturalHeight : 0.8;
            var rect = targetRect(aspect);
            session.rect = rect;

            var L = layout(Math.max(1, poses.length));
            var ov = el('div', 'pbsp-overlay');
            ov.setAttribute('role', 'dialog');
            ov.setAttribute('aria-label', 'Mencetak foto');
            var s = ov.style;
            s.setProperty('--pbsp-cam-x', px(L.camX));
            s.setProperty('--pbsp-cam-y', px(L.camY));
            s.setProperty('--pbsp-cam-w', px(L.camW));
            s.setProperty('--pbsp-cam-h', px(L.camH));
            s.setProperty('--pbsp-cam-cx', (L.camCx / L.vw * 100).toFixed(1) + '%');
            s.setProperty('--pbsp-cam-cy', (L.camCy / L.vh * 100).toFixed(1) + '%');
            s.setProperty('--pbsp-film-x', px(L.filmX));
            s.setProperty('--pbsp-film-y', px(L.filmY));
            s.setProperty('--pbsp-film-h', px(L.filmH));
            s.setProperty('--pbsp-film-w', px(L.filmW));
            s.setProperty('--pbsp-frame-w', px(L.frameW));
            s.setProperty('--pbsp-frame-h', px(L.frameH));
            s.setProperty('--pbsp-perf-h', px(L.filmH * 0.085));
            s.setProperty('--pbsp-edge-fs', px(Math.max(8, L.filmH * 0.07)));
            s.setProperty('--pbsp-print-x', px(rect.x));
            s.setProperty('--pbsp-print-y', px(rect.y));
            s.setProperty('--pbsp-print-w', px(rect.width));
            s.setProperty('--pbsp-print-h', px(rect.height));
            s.setProperty('--pbsp-print-rot', PRINT_ROT + 'deg');

            var backdrop = el('div', 'pbsp-backdrop', ov);
            el('div', 'pbsp-grain', backdrop);
            var stage = el('div', 'pbsp-stage', ov);
            stage.style.position = 'absolute';
            stage.style.inset = '0';

            var sr = el('div', 'pbsp-sr', ov);
            sr.setAttribute('role', 'status');
            sr.setAttribute('aria-live', 'polite');
            sr.textContent = 'Fotomu sedang dicetak. Ketuk layar untuk melewati.';

            var printEl = el('img', 'pbsp-print', ov);
            printEl.alt = '';
            printEl.decoding = 'async';
            if (img && img.src) printEl.src = img.src;
            session.printEl = printEl;

            if (reduced) {
                document.body.appendChild(ov);
                session.overlay = ov;
                runReduced(backdrop, stage, printEl);
                return;
            }

            // --- Panggung: lantai, film, kamera, kilau ---
            var floor = el('div', 'pbsp-floor', stage);
            var filmWin = el('div', 'pbsp-filmwin', stage);
            var film = el('div', 'pbsp-film', filmWin);
            el('div', 'pbsp-film-base pbsp-film-base--neg', film);
            var basePos = el('div', 'pbsp-film-base pbsp-film-base--pos', film);
            el('div', 'pbsp-perf pbsp-perf--top', film);
            el('div', 'pbsp-perf pbsp-perf--bot', film);

            // Pose 1 di ujung depan (kanan), karena bingkai pertama keluar lebih dulu.
            var n = poses.length;
            var frameRes = Math.min(2, window.devicePixelRatio || 1);
            var fw = Math.round(L.frameW * frameRes), fh = Math.round(L.frameH * frameRes);
            var frames = [];
            var edgeTop = L.filmH * 0.06 + L.filmH * 0.085 + L.filmH * 0.012;
            for (var i = 0; i < n; i++) {
                var xRight = L.filmW - L.leadIn - i * (L.frameW + L.gap);
                var fx = xRight - L.frameW;
                var fr = el('div', 'pbsp-frame', film);
                fr.style.left = px(fx);
                var pos = drawCover(poses[i], fw, fh);
                var neg = makeNegative(pos);
                pos.className = 'pbsp-frame-pos';
                neg.className = 'pbsp-frame-neg';
                fr.appendChild(pos);
                fr.appendChild(neg);
                var wash = el('div', 'pbsp-frame-wash', fr);
                frames.push({ neg: neg, wash: wash });

                // Cetakan tepi: nomor bingkai di bawah, tulisan generik di atas
                var num = el('div', 'pbsp-edge', film);
                num.textContent = String(i + 1) + '  ' + String(i + 1) + 'A';
                num.style.left = px(fx + L.frameW * 0.08);
                num.style.bottom = px(edgeTop - L.filmH * 0.012);
                var tag = el('div', 'pbsp-edge', film);
                tag.textContent = i % 2 === 0 ? 'SAFETY FILM' : '▸ ' + (24 - i * 2);
                tag.style.left = px(fx + L.frameW * 0.5);
                tag.style.top = px(edgeTop - L.filmH * 0.012);
            }

            var camera = el('div', 'pbsp-camera', stage);
            camera.innerHTML = cameraSVG();
            var glint = el('div', 'pbsp-glint', stage);

            var cap = el('div', 'pbsp-caption', stage);
            cap.setAttribute('aria-hidden', 'true');
            el('div', 'pbsp-caption-title', cap).textContent = 'Mencetak kenanganmu';
            el('div', 'pbsp-caption-hint', cap).textContent = 'Ketuk untuk lewati';

            document.body.appendChild(ov);
            session.overlay = ov;

            var A = function (node, kf, o) {
                var a = node.animate(kf, Object.assign({ fill: 'both' }, o));
                session.anims.push(a);
                return a;
            };

            // 1. Masuk
            A(backdrop, [{ opacity: 0 }, { opacity: 1 }], { duration: 420, easing: 'ease-out' });
            A(camera, [
                { opacity: 0, transform: 'translateY(28px) scale(0.97)' },
                { opacity: 1, transform: 'translateY(0) scale(1)' }
            ], { duration: T.enter.dur, easing: EASE_OUT });
            A(floor, [{ opacity: 0 }, { opacity: 1 }], { duration: T.enter.dur, easing: EASE_OUT });
            A(cap, [{ opacity: 0 }, { opacity: 1 }], { duration: 500, delay: 200, easing: 'ease-out' });

            // 2. Rana "klak": getaran kecil, redam
            A(camera, [
                { transform: 'translate(0, 0) rotate(0deg)' },
                { transform: 'translate(-1.5px, 1.5px) rotate(-0.5deg)', offset: 0.18 },
                { transform: 'translate(1.5px, -0.5px) rotate(0.35deg)', offset: 0.42 },
                { transform: 'translate(-0.5px, 0.5px) rotate(-0.12deg)', offset: 0.7 },
                { transform: 'translate(0, 0) rotate(0deg)' }
            ], { duration: T.shutter.dur, delay: T.shutter.at, easing: 'ease-out', fill: 'none', composite: 'add' });
            A(glint, [
                { opacity: 0, transform: 'scale(0.6)' },
                { opacity: 0.6, transform: 'scale(1)', offset: 0.22 },
                { opacity: 0, transform: 'scale(1.15)' }
            ], { duration: 420, delay: T.shutter.at + 20, easing: 'ease-out' });

            // 3. Film keluar dari celah: bagian kanan film muncul lebih dulu
            // Mulai seluruhnya di dalam kamera; berhenti saat ujung depan hampir di tepi kanan.
            var hidden = L.filmW;
            var endX = Math.min(-L.tail * 0.6, (L.vw - L.filmX - L.vw * 0.04) - L.filmW);
            A(film, [
                { transform: 'translateX(' + px(-hidden) + ')' },
                { transform: 'translateX(' + px(endX) + ')' }
            ], { duration: T.unroll.dur, delay: T.unroll.at, easing: EASE_FEED });

            // 4. Negatif -> positif bergelombang dari ujung depan
            frames.forEach(function (f, idx) {
                var d = T.develop.at + idx * T.develop.step;
                A(f.neg, [{ opacity: 1 }, { opacity: 0 }], { duration: T.develop.dur, delay: d, easing: 'ease-in-out' });
                A(f.wash, [
                    { opacity: 0, transform: 'translateX(-60%)' },
                    { opacity: 1, transform: 'translateX(0)', offset: 0.5 },
                    { opacity: 0, transform: 'translateX(60%)' }
                ], { duration: T.develop.dur, delay: d, easing: 'ease-in-out' });
            });
            A(basePos, [{ opacity: 0 }, { opacity: 1 }], {
                duration: T.develop.dur + T.develop.step * Math.max(0, n - 1),
                delay: T.develop.at, easing: 'ease-in-out'
            });

            // 5. Hasil cetak naik dari film ke separuh kiri; panggung memudar
            var filmVisibleL = L.filmX;
            var filmVisibleR = Math.min(L.vw, L.filmX + L.filmW + endX);
            var sCx = (filmVisibleL + filmVisibleR) / 2 + L.frameW * 0.3;
            var sCy = L.filmY + L.filmH / 2;
            var sH = L.frameH * 1.15;
            var scale = sH / rect.height;
            var tCx = rect.x + rect.width / 2, tCy = rect.y + rect.height / 2;
            var dx = sCx - tCx, dy = sCy - tCy;
            // Dua segmen: naik pelan dari film (masih kecil), lalu membesar dan diam di kiri.
            var midS = scale + (1 - scale) * 0.12;
            A(printEl, [
                { opacity: 0, transform: 'translate(' + px(dx) + ',' + px(dy) + ') scale(' + scale.toFixed(4) + ') rotate(0deg)', easing: EASE_OUT },
                { opacity: 1, transform: 'translate(' + px(dx * 0.9) + ',' + px(dy * 0.9 - L.filmH * 0.9) + ') scale(' + midS.toFixed(4) + ') rotate(1.2deg)', offset: 0.3, easing: EASE_SETTLE },
                { opacity: 1, transform: 'translate(0, 0) scale(1) rotate(' + PRINT_ROT + 'deg)' }
            ], { duration: T.print.dur, delay: T.print.at, easing: 'linear' });

            A(camera, [{ opacity: 1, transform: 'translateY(0)' }, { opacity: 0, transform: 'translateY(18px)' }],
                { duration: T.exit.dur, delay: T.exit.at, easing: 'ease-in', fill: 'forwards', composite: 'replace' });
            A(filmWin, [{ opacity: 1, transform: 'translateY(0)' }, { opacity: 0, transform: 'translateY(18px)' }],
                { duration: T.exit.dur, delay: T.exit.at, easing: 'ease-in', fill: 'forwards' });
            A(floor, [{ opacity: 1 }, { opacity: 0 }], { duration: T.exit.dur, delay: T.exit.at, fill: 'forwards' });
            A(cap, [{ opacity: 1 }, { opacity: 0 }], { duration: 300, delay: T.exit.at, fill: 'forwards' });
            A(backdrop, [{ opacity: 1 }, { opacity: 0 }], { duration: T.fade.dur, delay: T.fade.at, easing: 'ease-in-out', fill: 'forwards' });

            // Suara
            if (soundOn) {
                try { session.audio = makeSound(); } catch (e) { session.audio = null; }
                if (session.audio) {
                    session.audio.shutter(T.shutter.at);
                    session.audio.winding(T.unroll.at + 60, T.unroll.dur - 200);
                }
            }

            // Jadwal dihitung dari saat build(), bukan dari play(); batas keras tetap 5 dtk.
            session.timers.push(setTimeout(function () { finish(false); }, T.total + 30));
        }

        // Versi gerak dikurangi: hasil langsung muncul di posisinya dengan crossfade singkat.
        function runReduced(backdrop, stage, printEl) {
            var A = function (node, kf, o) {
                var a = node.animate(kf, Object.assign({ fill: 'both' }, o));
                session.anims.push(a);
                return a;
            };
            A(backdrop, [{ opacity: 0 }, { opacity: 1 }, { opacity: 1 }, { opacity: 0 }], { duration: 1100, easing: 'linear' });
            A(printEl, [
                { opacity: 0, transform: 'rotate(' + PRINT_ROT + 'deg)' },
                { opacity: 1, transform: 'rotate(' + PRINT_ROT + 'deg)' }
            ], { duration: 350, delay: 150, easing: 'ease-out' });
            void stage;
            session.timers.push(setTimeout(function () { finish(false); }, 1100));
        }

        return promise;
    }

    NS.print = {
        play: play,
        targetRect: targetRect,
        skip: function () { if (current) current.finish(true); },
        isPlaying: function () { return !!current; },
        TIMELINE: T
    };
})();
