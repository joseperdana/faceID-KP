// --- Solace: filter film lama + cap tanggal oranye ---
// Semua kerja di canvas browser (tanpa server). Kontrak: PLAN_PHOTOBOOTH_SOLACE.md §5.
//
//   PBSolace.film.develop(srcCanvas, { seed, strength })  -> canvas baru, ukuran sama
//   PBSolace.film.drawDateStamp(ctx, text, x, y, digitHeight)  // x = tepi kanan, y = dasar angka
//   PBSolace.film.dateStampText(date)  -> "12 12 '26"
//   PBSolace.film.previewFilter  // string CSS filter untuk <video> pratinjau
(function () {
    'use strict';

    var PBSolace = window.PBSolace = window.PBSolace || {};

    // Angka acak deterministik dari seed, supaya foto yang sama selalu "dicetak" sama.
    function rng(seed) {
        var s = (seed >>> 0) || 0x9E3779B9;
        return function () {
            s ^= s << 13; s >>>= 0;
            s ^= s >>> 17;
            s ^= s << 5; s >>>= 0;
            return s / 4294967296;
        };
    }

    function clamp255(v) { return v < 0 ? 0 : (v > 255 ? 255 : v); }

    // --- LUT tone curve, dibangun sekali per kekuatan (dibulatkan 0,05) ---
    // Karakter cetakan konsumen 80-an: hitam terangkat dan sedikit dingin (split-tone), highlight
    // pecah ke krem (bukan putih), nada tengah bergeser hangat kuning-hijau, biru turun.
    var lutCache = {};

    function smooth(x) { return x * x * (3 - 2 * x); }

    function buildLuts(strength) {
        var key = Math.round(strength * 20);
        if (lutCache[key]) return lutCache[key];
        var k = key / 20;
        var L = new Uint8ClampedArray(256 * 3);
        // [lantai hitam, plafon putih, gamma] per kanal R, G, B
        var spec = [
            [30, 250, 0.90],
            [29, 240, 0.95],
            [33, 212, 1.10]
        ];
        for (var c = 0; c < 3; c++) {
            var lo = spec[c][0], hi = spec[c][1], g = spec[c][2];
            for (var i = 0; i < 256; i++) {
                var x = i / 255;
                // Kontras S lembut, lalu bahu highlight yang dilunakkan.
                var s = x + (smooth(x) - x) * 0.35;
                s = Math.pow(s, g);
                if (s > 0.82) s = 0.82 + (s - 0.82) * 0.78;
                s = s / (0.82 + 0.18 * 0.78);
                var filmV = lo + (hi - lo) * s;
                // Nada tengah kuning-hijau: puncak di x≈0,5
                var mid = Math.sin(Math.PI * x);
                if (c === 1) filmV += 4 * mid;
                if (c === 2) filmV -= 6 * mid;
                L[c * 256 + i] = clamp255(i + (filmV - i) * k);
            }
        }
        lutCache[key] = L;
        return L;
    }

    // --- Grain: satu tile noise 256×256 dibuat sekali, dipakai ulang sebagai pola ---
    var grainTile = null;
    function getGrainTile() {
        if (grainTile) return grainTile;
        var n = 256;
        var cv = document.createElement('canvas');
        cv.width = n; cv.height = n;
        var cx = cv.getContext('2d');
        var img = cx.createImageData(n, n);
        var d = img.data;
        var r = rng(1337);
        for (var p = 0; p < d.length; p += 4) {
            // Jumlah tiga acak: sebaran mendekati Gauss, butir film tidak terlihat seperti noise digital.
            var v = 128 + ((r() + r() + r()) - 1.5) * 120;
            d[p] = d[p + 1] = d[p + 2] = clamp255(v);
            d[p + 3] = 255;
        }
        cx.putImageData(img, 0, 0);
        // Sedikit dilembutkan supaya butir punya "badan", bukan piksel tunggal.
        var soft = document.createElement('canvas');
        soft.width = n; soft.height = n;
        var sx = soft.getContext('2d');
        sx.filter = 'blur(0.45px)';
        // Gambar 3×3 supaya blur di tepi tetap menyambung saat diulang.
        for (var gy = -1; gy <= 1; gy++) {
            for (var gx = -1; gx <= 1; gx++) sx.drawImage(cv, gx * n, gy * n);
        }
        sx.filter = 'none';
        grainTile = soft;
        return grainTile;
    }

    // --- develop: cuci-cetak digital ---
    function develop(srcCanvas, opts) {
        opts = opts || {};
        var strength = opts.strength == null ? 1 : Math.max(0, Math.min(1.5, opts.strength));
        var rand = rng((opts.seed == null ? 7 : opts.seed) * 2654435761);
        var W = srcCanvas.width || srcCanvas.videoWidth;
        var H = srcCanvas.height || srcCanvas.videoHeight;

        var out = document.createElement('canvas');
        out.width = W; out.height = H;
        var ctx = out.getContext('2d', { willReadFrequently: true });

        // Lensa kamera saku tidak setajam ponsel: sedikit lunak.
        var soft = Math.max(W, H) > 700 ? 0.7 : 0.45;
        ctx.filter = 'blur(' + (soft * strength).toFixed(2) + 'px)';
        ctx.drawImage(srcCanvas, 0, 0, W, H);
        ctx.filter = 'none';

        // 1. Per piksel: desaturasi ringan, lalu LUT
        var L = buildLuts(strength);
        var img = ctx.getImageData(0, 0, W, H);
        var d = img.data;
        var sat = 1 - 0.24 * strength;
        for (var p = 0, n = d.length; p < n; p += 4) {
            var r = d[p], g = d[p + 1], b = d[p + 2];
            var l = 0.299 * r + 0.587 * g + 0.114 * b;
            r = l + (r - l) * sat;
            g = l + (g - l) * sat;
            b = l + (b - l) * sat;
            d[p] = L[r | 0];
            d[p + 1] = L[256 + (g | 0)];
            d[p + 2] = L[512 + (b | 0)];
        }
        ctx.putImageData(img, 0, 0);

        // 2. Vignet: tepi cetakan sedikit lebih gelap dan cokelat
        var diag = Math.sqrt(W * W + H * H) / 2;
        var vg = ctx.createRadialGradient(W / 2, H * 0.46, diag * 0.35, W / 2, H / 2, diag * 1.02);
        vg.addColorStop(0, 'rgba(255,255,255,0)');
        vg.addColorStop(0.7, 'rgba(120,80,45,' + (0.10 * strength).toFixed(3) + ')');
        vg.addColorStop(1, 'rgba(70,40,20,' + (0.38 * strength).toFixed(3) + ')');
        ctx.globalCompositeOperation = 'multiply';
        ctx.fillStyle = vg;
        ctx.fillRect(0, 0, W, H);

        // 3. Kebocoran cahaya samar di satu tepi, berbeda per seed (kadang tidak ada).
        var leakRoll = rand();
        if (leakRoll < 0.8 && strength > 0) {
            var edge = Math.floor(rand() * 4);
            var along = 0.2 + rand() * 0.6;
            var lx, ly;
            if (edge === 0) { lx = -W * 0.08; ly = H * along; }
            else if (edge === 1) { lx = W * 1.08; ly = H * along; }
            else if (edge === 2) { lx = W * along; ly = -H * 0.1; }
            else { lx = W * along; ly = H * 1.1; }
            var lr = Math.max(W, H) * (0.35 + rand() * 0.2);
            var a = (0.16 + rand() * 0.14) * strength;
            var lg = ctx.createRadialGradient(lx, ly, 0, lx, ly, lr);
            lg.addColorStop(0, 'rgba(255,128,48,' + a.toFixed(3) + ')');
            lg.addColorStop(0.45, 'rgba(255,92,40,' + (a * 0.45).toFixed(3) + ')');
            lg.addColorStop(1, 'rgba(255,80,40,0)');
            ctx.globalCompositeOperation = 'screen';
            ctx.fillStyle = lg;
            ctx.fillRect(0, 0, W, H);
        }

        // 4. Grain: overlay di sekitar abu-abu 50% tidak mengubah kecerahan rata-rata.
        var tile = getGrainTile();
        var pat = ctx.createPattern(tile, 'repeat');
        if (pat && pat.setTransform && window.DOMMatrix) {
            pat.setTransform(new DOMMatrix().translate(Math.floor(rand() * 256), Math.floor(rand() * 256)));
        }
        ctx.globalCompositeOperation = 'overlay';
        ctx.globalAlpha = Math.min(1, 0.22 * strength);
        ctx.fillStyle = pat;
        ctx.fillRect(0, 0, W, H);

        // 5. Lapisan emulsi: sedikit kabut hangat di atas segalanya
        ctx.globalCompositeOperation = 'source-over';
        ctx.globalAlpha = 0.05 * strength;
        ctx.fillStyle = '#F4D9A8';
        ctx.fillRect(0, 0, W, H);

        ctx.globalAlpha = 1;
        ctx.globalCompositeOperation = 'source-over';
        return out;
    }

    // --- Cap tanggal 7 segmen ---
    //   aaa
    //  f   b
    //   ggg
    //  e   c
    //   ddd
    var SEGMENTS = {
        '0': 'abcdef', '1': 'bc', '2': 'abged', '3': 'abgcd', '4': 'fgbc',
        '5': 'afgcd', '6': 'afgedc', '7': 'abc', '8': 'abcdefg', '9': 'abcdfg', '-': 'g'
    };

    // Satu segmen sebagai heksagon memanjang (ujung lancip seperti LCD kamera).
    function segPath(ctx, x0, y0, x1, y1, t) {
        var dx = x1 - x0, dy = y1 - y0;
        var len = Math.sqrt(dx * dx + dy * dy);
        var ux = dx / len, uy = dy / len;
        var nx = -uy * t / 2, ny = ux * t / 2;
        var tip = t / 2;
        ctx.moveTo(x0 + ux * 0, y0 + uy * 0);
        ctx.lineTo(x0 + ux * tip + nx, y0 + uy * tip + ny);
        ctx.lineTo(x1 - ux * tip + nx, y1 - uy * tip + ny);
        ctx.lineTo(x1, y1);
        ctx.lineTo(x1 - ux * tip - nx, y1 - uy * tip - ny);
        ctx.lineTo(x0 + ux * tip - nx, y0 + uy * tip - ny);
        ctx.closePath();
    }

    function digitPath(ctx, ch, ox, oy, h) {
        var segs = SEGMENTS[ch];
        if (!segs) return;
        var w = h * 0.52;
        var t = h * 0.13;
        var gap = t * 0.22;
        var half = h / 2;
        // Koordinat ujung segmen, oy = dasar angka (y ke bawah positif)
        var top = oy - h, mid = oy - half, bot = oy;
        var L = ox, R = ox + w;
        var map = {
            a: [L + gap, top, R - gap, top],
            b: [R, top + gap, R, mid - gap],
            c: [R, mid + gap, R, bot - gap],
            d: [L + gap, bot, R - gap, bot],
            e: [L, mid + gap, L, bot - gap],
            f: [L, top + gap, L, mid - gap],
            g: [L + gap, mid, R - gap, mid]
        };
        for (var i = 0; i < segs.length; i++) {
            var s = map[segs[i]];
            segPath(ctx, s[0], s[1], s[2], s[3], t);
        }
    }

    function stampAdvance(ch, h) {
        if (ch === ' ') return h * 0.42;
        if (ch === "'") return h * 0.3;
        return h * 0.52 + h * 0.2;
    }

    function buildStampPath(ctx, text, x, y, h) {
        // Total lebar dulu supaya rata kanan di x
        var total = 0, i;
        for (i = 0; i < text.length; i++) total += stampAdvance(text[i], h);
        total -= h * 0.2;
        var cx = x - total;
        ctx.beginPath();
        for (i = 0; i < text.length; i++) {
            var ch = text[i];
            if (ch === "'") {
                // Apostrof: satu segmen pendek miring di bagian atas
                var t = h * 0.12;
                segPath(ctx, cx + h * 0.16, y - h, cx + h * 0.08, y - h * 0.68, t);
            } else if (ch !== ' ') {
                digitPath(ctx, ch, cx, y, h);
            }
            cx += stampAdvance(ch, h);
        }
    }

    function drawDateStamp(ctx, text, x, y, digitHeight) {
        var h = digitHeight || 28;
        text = String(text == null ? '' : text);
        ctx.save();
        // Miring sedikit ke kanan seperti cap kamera saku; geser balik supaya titik
        // jangkar (x, y) tetap di dasar angka.
        ctx.translate(x, y);
        ctx.transform(1, 0, -0.1, 1, 0, 0);
        ctx.translate(-x, -y);

        // Lapisan 1: pendaran lebar (bloom), ditambahkan ke foto
        ctx.globalCompositeOperation = 'screen';
        buildStampPath(ctx, text, x, y, h);
        ctx.shadowColor = 'rgba(255,96,16,0.9)';
        ctx.shadowBlur = h * 0.6;
        ctx.fillStyle = 'rgba(255,100,20,0.45)';
        ctx.fill();
        // Lapisan 2: badan angka oranye, sedikit tembus pandang
        ctx.globalCompositeOperation = 'source-over';
        ctx.shadowBlur = h * 0.1;
        ctx.shadowColor = 'rgba(255,120,30,0.8)';
        ctx.fillStyle = 'rgba(255,138,31,0.84)';
        ctx.fill();
        // Lapisan 3: inti sedikit lebih terang (terbakar di emulsi)
        ctx.shadowBlur = 0;
        ctx.globalCompositeOperation = 'screen';
        ctx.globalAlpha = 0.22;
        ctx.fillStyle = '#FFD08A';
        ctx.fill();
        ctx.restore();
    }

    function pad2(n) { return n < 10 ? '0' + n : String(n); }

    function dateStampText(date) {
        var d = (date instanceof Date && !isNaN(date)) ? date : new Date();
        return pad2(d.getDate()) + ' ' + pad2(d.getMonth() + 1) + " '" + pad2(d.getFullYear() % 100);
    }

    // Pendekatan CSS untuk pratinjau langsung (tidak persis sama dengan develop).
    var previewFilter = 'sepia(0.22) saturate(0.82) contrast(0.9) brightness(1.06) hue-rotate(-5deg)';

    PBSolace.film = {
        develop: develop,
        drawDateStamp: drawDateStamp,
        dateStampText: dateStampText,
        previewFilter: previewFilter,
        _rng: rng,
        _grainTile: getGrainTile
    };
})();
