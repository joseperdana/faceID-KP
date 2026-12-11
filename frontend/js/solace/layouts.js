// --- Solace: renderer Dinding Figura, Halaman Album, dan bingkai GIF ---
// Butuh film.js dimuat lebih dulu. Semua renderer sinkron dan tetap menggambar
// walau tekstur belum termuat (dinding dan kertas punya pola prosedural cadangan).
//
//   window.PB_RENDERERS['solace-dinding'](ctx, W, H, poses, caption, dateStr, env)  // 4 pose
//   window.PB_RENDERERS['solace-album'](ctx, W, H, poses, caption, dateStr, env)    // 3 pose
//   window.PB_RENDERERS['solace-gif'](poseCanvas, idx, total, caption, dateStr, env) -> canvas 1080×1350
//   PBSolace.ready  // Promise: tekstur (dan font tulisan tangan) siap, maks. 2 dtk
//
// env = { brand, theme, fonts, canvasFont(role, weight, px), date: Date }
// Pose: canvas 960×720 (4:3), tidak tercermin.
(function () {
    'use strict';

    var PBSolace = window.PBSolace = window.PBSolace || {};
    var RENDERERS = window.PB_RENDERERS = window.PB_RENDERERS || {};

    var C = {
        wall: '#E9DCC0',
        albumPaper: '#D9C7A3',
        wood: '#4A2E1C',
        velvet: '#6B1E24',
        gold: '#B8913F',
        ink: '#1F3A7A'
    };

    // --- Tekstur ---
    // Bisa ditimpa sebelum skrip dimuat: window.PBSolace.textureBase = '/jalur/lain/'
    var TEX_BASE = PBSolace.textureBase || '/static/assets/photobooth/themes/solace/img/';
    // kraft-paper.webp (karton gelap) sengaja tidak dipakai: teks di atasnya kurang kontras.
    var TEX_FILES = { wallpaper: 'wallpaper.webp', album: 'album-paper.webp' };
    var textures = {};

    function loadImage(src) {
        return new Promise(function (resolve) {
            var img = new Image();
            img.decoding = 'async';
            img.onload = function () { resolve(img); };
            img.onerror = function () {
                console.warn('[solace] Tekstur gagal dimuat, memakai pola cadangan: ' + src);
                resolve(null);
            };
            img.src = src;
        });
    }

    function tex(name) {
        var img = textures[name];
        return (img && img.complete && img.naturalWidth > 0) ? img : null;
    }

    var loads = Object.keys(TEX_FILES).map(function (k) {
        return loadImage(TEX_BASE + TEX_FILES[k]).then(function (img) { if (img) textures[k] = img; });
    });
    // Font tulisan tangan: hanya berhasil kalau @font-face sudah dideklarasikan halaman.
    if (document.fonts && document.fonts.load) {
        ['400 40px "Nothing You Could Do"', '400 40px "Homemade Apple"', '800 60px "Urbanist"', '700 14px "Urbanist"', '400 19px "Coming Soon"'].forEach(function (f) {
            loads.push(document.fonts.load(f).catch(function () { return null; }));
        });
    }
    PBSolace.ready = Promise.race([
        Promise.all(loads),
        new Promise(function (resolve) { setTimeout(resolve, 2000); })
    ]).then(function () { return true; });

    // --- Utilitas ---
    var film = PBSolace.film;
    function rng(seed) { return film._rng(seed); }
    function deg(d) { return d * Math.PI / 180; }

    function makeCanvas(w, h) {
        var c = document.createElement('canvas');
        c.width = Math.max(1, Math.round(w));
        c.height = Math.max(1, Math.round(h));
        return c;
    }

    // Potong "cover" lalu skala ke ukuran jendela. focusY < 0,5 = condong ke atas,
    // karena wajah biasanya di sepertiga atas bingkai kamera.
    function coverCrop(src, w, h, focusY) {
        var sw0 = src.width || src.videoWidth || 960;
        var sh0 = src.height || src.videoHeight || 720;
        var fy = focusY == null ? 0.42 : focusY;
        var tr = w / h, ir = sw0 / sh0;
        var sx = 0, sy = 0, sw = sw0, sh = sh0;
        if (ir > tr) { sw = sh0 * tr; sx = (sw0 - sw) / 2; }
        else { sh = sw0 / tr; sy = (sh0 - sh) * fy; }
        var out = makeCanvas(w, h);
        var x = out.getContext('2d');
        x.imageSmoothingQuality = 'high';
        x.drawImage(src, sx, sy, sw, sh, 0, 0, out.width, out.height);
        return out;
    }

    // Foto jadi: potong -> cuci film -> cap tanggal di pojok kanan bawah.
    // stampAt: [fraksi x tepi kanan, fraksi y dasar angka], untuk jendela oval.
    function printedPhoto(pose, w, h, seed, env, focusY, stampAt) {
        var crop = coverCrop(pose, w, h, focusY);
        var dev = film.develop(crop, { seed: seed, strength: 1 });
        var x = dev.getContext('2d');
        var dh = Math.max(12, Math.round(Math.min(w, h) * (stampAt ? 0.058 : 0.07)));
        var sxp = stampAt ? w * stampAt[0] : w - dh * 1.1;
        var syp = stampAt ? h * stampAt[1] : h - dh * 0.85;
        film.drawDateStamp(x, film.dateStampText(envDate(env)), sxp, syp, dh);
        return dev;
    }

    function envDate(env) {
        return (env && env.date instanceof Date && !isNaN(env.date)) ? env.date : new Date();
    }

    function dateInWords(env) {
        try {
            return new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'long', year: 'numeric' }).format(envDate(env));
        } catch (e) {
            return envDate(env).toDateString();
        }
    }

    function brandOf(env) { return (env && env.brand) || {}; }

    function font(env, role, weight, px) {
        if (role === 'hand') {
            if (env && env.fonts && env.fonts.hand && env.canvasFont) return env.canvasFont('hand', weight, px);
            return weight + ' ' + px + 'px "Nothing You Could Do", "Homemade Apple", "Segoe Script", "Bradley Hand", "Snell Roundhand", cursive';
        }
        if (env && env.canvasFont && env.fonts && env.fonts[role]) return env.canvasFont(role, weight, px);
        var fb = { display: '"Urbanist", "Century Gothic", Arial, sans-serif', sans: '"Urbanist", "Century Gothic", Arial, sans-serif', mono: '"Urbanist", Arial, sans-serif', accent: '"Coming Soon", "Comic Neue", Arial, sans-serif' };
        return weight + ' ' + px + 'px ' + (fb[role] || fb.sans);
    }

    // Pecah teks jadi baris yang muat di lebar maks.
    function wrapLines(ctx, text, maxW, maxLines) {
        var words = String(text).split(/\s+/).filter(Boolean);
        var lines = [], line = '';
        for (var i = 0; i < words.length; i++) {
            var test = line ? line + ' ' + words[i] : words[i];
            if (ctx.measureText(test).width > maxW && line) { lines.push(line); line = words[i]; }
            else line = test;
        }
        if (line) lines.push(line);
        if (maxLines && lines.length > maxLines) {
            lines = lines.slice(0, maxLines);
            lines[maxLines - 1] = lines[maxLines - 1].replace(/\s*\S*$/, '') + '…';
        }
        return lines;
    }

    // Tulisan pulpen: tinta biru, tiap baris sedikit miring dan bergeser.
    function handwrite(ctx, env, lines, x, y, px, opts) {
        opts = opts || {};
        var r = rng(opts.seed || 11);
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(deg(opts.angle || 0));
        ctx.font = font(env, 'hand', 400, px);
        ctx.textAlign = opts.align || 'left';
        ctx.textBaseline = 'alphabetic';
        ctx.fillStyle = opts.color || C.ink;
        var lh = px * (opts.lineHeight || 1.25);
        for (var i = 0; i < lines.length; i++) {
            ctx.save();
            ctx.translate((r() - 0.5) * px * 0.3 + (opts.indent || 0) * i, i * lh);
            ctx.rotate(deg((r() - 0.5) * 2.2));
            // Tinta pulpen tidak rata: dua lapis tipis dengan sedikit geseran.
            ctx.globalAlpha = 0.82;
            ctx.fillText(lines[i], 0, 0);
            ctx.globalAlpha = 0.25;
            ctx.fillText(lines[i], 0.6, 0.4);
            ctx.restore();
        }
        ctx.restore();
    }

    // Bayangan lembut di dinding: dua lapis (bayangan kontak rapat + bayangan jatuh lebar).
    function wallShadow(ctx, pathFn, depth) {
        ctx.save();
        ctx.fillStyle = 'rgba(60,40,22,1)';
        ctx.shadowColor = 'rgba(45,28,12,0.42)';
        ctx.shadowBlur = 26 * depth;
        ctx.shadowOffsetX = 8 * depth;
        ctx.shadowOffsetY = 16 * depth;
        pathFn(); ctx.fill();
        ctx.shadowColor = 'rgba(30,18,8,0.45)';
        ctx.shadowBlur = 5;
        ctx.shadowOffsetX = 1.5;
        ctx.shadowOffsetY = 3;
        pathFn(); ctx.fill();
        ctx.restore();
    }

    // --- Pola prosedural (dibuat sekali, disimpan) ---
    var patternCache = {};

    function noiseTile(alpha, key) {
        if (patternCache['noise' + key]) return patternCache['noise' + key];
        var n = 192, c = makeCanvas(n, n), x = c.getContext('2d');
        var img = x.createImageData(n, n), d = img.data, r = rng(404 + key);
        for (var p = 0; p < d.length; p += 4) {
            var v = r() < 0.5 ? 0 : 255;
            d[p] = d[p + 1] = d[p + 2] = v;
            d[p + 3] = Math.floor(r() * alpha * 255);
        }
        x.putImageData(img, 0, 0);
        patternCache['noise' + key] = c;
        return c;
    }

    // Wallpaper krem bermotif ranting kecil yang sudah pudar (cadangan wallpaper.webp).
    function wallTile() {
        if (patternCache.wall) return patternCache.wall;
        var s = 150, c = makeCanvas(s, s), x = c.getContext('2d');
        x.fillStyle = C.wall;
        x.fillRect(0, 0, s, s);
        function sprig(cx, cy, rot, sc) {
            x.save();
            x.translate(cx, cy); x.rotate(rot); x.scale(sc, sc);
            x.strokeStyle = 'rgba(150,112,70,0.20)';
            x.fillStyle = 'rgba(160,118,74,0.16)';
            x.lineWidth = 1.4;
            x.beginPath(); x.moveTo(0, 18); x.bezierCurveTo(-4, 6, 4, -6, 0, -20); x.stroke();
            for (var i = 0; i < 4; i++) {
                var yy = 12 - i * 9, side = i % 2 ? 1 : -1;
                x.save(); x.translate(0, yy); x.rotate(side * 0.9);
                x.beginPath(); x.ellipse(side * 5, 0, 6, 2.6, 0, 0, Math.PI * 2); x.fill();
                x.restore();
            }
            x.beginPath(); x.arc(0, -22, 3.2, 0, Math.PI * 2);
            x.fillStyle = 'rgba(170,110,80,0.20)'; x.fill();
            x.restore();
        }
        // Pola setengah-langkah supaya tidak terlihat seperti grid
        sprig(37, 40, -0.3, 1); sprig(112, 112, 0.35, 1);
        sprig(112 - s, 112, 0.35, 1); sprig(112, 112 - s, 0.35, 1); sprig(112 - s, 112 - s, 0.35, 1);
        sprig(37 + s, 40, -0.3, 1); sprig(37, 40 + s, -0.3, 1);
        // Titik kecil pengisi
        x.fillStyle = 'rgba(150,110,70,0.14)';
        [[75, 80], [150, 5], [0, 5], [5, 150], [150, 150]].forEach(function (p) {
            x.beginPath(); x.arc(p[0], p[1], 2, 0, Math.PI * 2); x.fill();
        });
        patternCache.wall = c;
        return c;
    }

    // Kertas album 70-an bergaris diagonal timbul (cadangan album-paper.webp).
    function albumTile() {
        if (patternCache.album) return patternCache.album;
        var P = 14, c = makeCanvas(P, P), x = c.getContext('2d');
        x.fillStyle = '#E9DCC4';
        x.fillRect(0, 0, P, P);
        x.lineCap = 'butt';
        for (var k = -P; k <= 2 * P; k += P) {
            x.strokeStyle = 'rgba(176,122,96,0.55)';
            x.lineWidth = 4.2;
            x.beginPath(); x.moveTo(k - P, P); x.lineTo(k, 0); x.stroke();
            x.strokeStyle = 'rgba(255,250,238,0.75)';
            x.lineWidth = 1.6;
            x.beginPath(); x.moveTo(k - P + 3.4, P); x.lineTo(k + 3.4, 0); x.stroke();
        }
        patternCache.album = c;
        return c;
    }

    function fillPattern(ctx, tile, x, y, w, h, alpha, comp) {
        var pat = ctx.createPattern(tile, 'repeat');
        ctx.save();
        ctx.globalAlpha = alpha == null ? 1 : alpha;
        if (comp) ctx.globalCompositeOperation = comp;
        ctx.fillStyle = pat;
        ctx.fillRect(x, y, w, h);
        ctx.restore();
    }

    function drawCoverImage(ctx, img, x, y, w, h) {
        var iw = img.naturalWidth || img.width, ih = img.naturalHeight || img.height;
        var s = Math.max(w / iw, h / ih);
        var dw = iw * s, dh = ih * s;
        ctx.drawImage(img, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh);
    }

    // --- Figura bersudut miter ---
    // profile: daftar [posisi 0..1 dari tepi luar ke dalam, warna] (penampang molding).
    // Tiap sisi digambar terpisah dengan gradien tegak lurus tepi, lalu diberi cahaya
    // dari kiri atas, jadi sambungan miter di sudut terlihat seperti figura sungguhan.
    function moldingFrame(ctx, x, y, w, h, b, profile, opts) {
        opts = opts || {};
        var sides = [
            { pts: [[x, y], [x + w, y], [x + w - b, y + b], [x + b, y + b]], g: [x, y, x, y + b], light: 0.16 },
            { pts: [[x + w, y], [x + w, y + h], [x + w - b, y + h - b], [x + w - b, y + b]], g: [x + w, y, x + w - b, y], light: -0.12 },
            { pts: [[x + w, y + h], [x, y + h], [x + b, y + h - b], [x + w - b, y + h - b]], g: [x, y + h, x, y + h - b], light: -0.22 },
            { pts: [[x, y + h], [x, y], [x + b, y + b], [x + b, y + h - b]], g: [x, y, x + b, y], light: 0.07 }
        ];
        sides.forEach(function (s, i) {
            ctx.save();
            ctx.beginPath();
            ctx.moveTo(s.pts[0][0], s.pts[0][1]);
            for (var k = 1; k < 4; k++) ctx.lineTo(s.pts[k][0], s.pts[k][1]);
            ctx.closePath();
            ctx.clip();
            var g = ctx.createLinearGradient(s.g[0], s.g[1], s.g[2], s.g[3]);
            profile.forEach(function (st) { g.addColorStop(st[0], st[1]); });
            ctx.fillStyle = g;
            ctx.fillRect(x, y, w, h);
            if (opts.grain) opts.grain(ctx, i, x, y, w, h, b);
            if (opts.ornament) opts.ornament(ctx, i, x, y, w, h, b);
            // Patina: debu dan aus tidak rata, supaya tidak terlihat seperti plastik.
            fillPattern(ctx, noiseTile(0.22, 7), x, y, w, h, opts.patina == null ? 0.55 : opts.patina);
            ctx.fillStyle = s.light > 0 ? 'rgba(255,246,220,' + s.light + ')' : 'rgba(20,10,0,' + (-s.light) + ')';
            ctx.fillRect(x, y, w, h);
            ctx.restore();
        });
        // Garis sambungan miter
        ctx.save();
        ctx.strokeStyle = 'rgba(0,0,0,0.22)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(x, y); ctx.lineTo(x + b, y + b);
        ctx.moveTo(x + w, y); ctx.lineTo(x + w - b, y + b);
        ctx.moveTo(x + w, y + h); ctx.lineTo(x + w - b, y + h - b);
        ctx.moveTo(x, y + h); ctx.lineTo(x + b, y + h - b);
        ctx.stroke();
        // Tepi luar gelap tipis
        ctx.strokeStyle = 'rgba(30,18,6,0.5)';
        ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
        ctx.restore();
    }

    // Emas antik: lekukan gelap kecokelatan, puncak tidak kuning menyala.
    var GOLD_PROFILE = [
        [0, '#4A3410'], [0.06, '#B38E44'], [0.12, '#E3C57E'], [0.2, '#8A6526'],
        [0.3, '#5E4216'], [0.42, '#BE9A50'], [0.52, '#E8CF8A'], [0.62, '#9A7530'],
        [0.74, '#563C12'], [0.82, '#B08A40'], [0.9, '#DCC07A'], [1, '#4E3510']
    ];
    var GOLD_SMALL = [
        [0, '#4E3612'], [0.12, '#BE9A50'], [0.3, '#E6CC88'], [0.5, '#8E6A2A'],
        [0.7, '#C9A75E'], [0.88, '#73561F'], [1, '#432E0E']
    ];
    var WOOD_PROFILE = [
        [0, '#1E120A'], [0.1, '#5A3823'], [0.22, '#3E2616'], [0.45, '#4A2E1C'],
        [0.62, '#6A4428'], [0.78, '#3A2314'], [0.9, '#2A190D'], [1, '#B8913F']
    ];
    var BLACK_PROFILE = [
        [0, '#0C0C0C'], [0.25, '#2A2A2A'], [0.5, '#151515'], [0.72, '#0A0A0A'],
        [0.8, '#B9B9B4'], [0.88, '#EDEDE8'], [1, '#6F6F6A']
    ];

    // Ornamen emas timbul: deretan manik dan daun "C" di jalur tengah molding.
    function goldOrnament(seed, beadPos, leafPos) {
        return function (ctx, side, x, y, w, h, b) {
            var horizontal = side === 0 || side === 2;
            var len = horizontal ? w : h;
            function at(t, d) {
                // t sepanjang sisi, d = jarak dari tepi luar
                if (side === 0) return [x + t, y + d];
                if (side === 2) return [x + t, y + h - d];
                if (side === 1) return [x + w - d, y + t];
                return [x + d, y + t];
            }
            // Manik-manik
            var bd = b * beadPos, br = Math.max(1.6, b * 0.045);
            for (var t = 0; t < len; t += br * 3.1) {
                var p = at(t, bd);
                var g = ctx.createRadialGradient(p[0] - br * 0.35, p[1] - br * 0.35, br * 0.1, p[0], p[1], br);
                g.addColorStop(0, '#F3DFA0'); g.addColorStop(0.5, '#B08A40'); g.addColorStop(1, '#4A3210');
                ctx.fillStyle = g;
                ctx.beginPath(); ctx.arc(p[0], p[1], br, 0, Math.PI * 2); ctx.fill();
            }
            if (leafPos == null) return;
            // Daun gulung: busur berulang dengan highlight + bayangan
            var ld = b * leafPos, lr = b * 0.09, step = lr * 2.6;
            ctx.lineWidth = Math.max(1.2, b * 0.035);
            for (var u = 0; u < len; u += step) {
                var q = at(u, ld);
                var ang = horizontal ? 0 : Math.PI / 2;
                ctx.strokeStyle = 'rgba(70,46,12,0.55)';
                ctx.beginPath(); ctx.arc(q[0] + 1, q[1] + 1, lr, ang + 0.3, ang + Math.PI * 1.6); ctx.stroke();
                ctx.strokeStyle = 'rgba(255,238,180,0.85)';
                ctx.beginPath(); ctx.arc(q[0], q[1], lr, ang + 0.3, ang + Math.PI * 1.6); ctx.stroke();
                ctx.fillStyle = 'rgba(255,236,170,0.55)';
                ctx.beginPath(); ctx.arc(q[0] + lr * 0.4, q[1] - lr * 0.2, lr * 0.32, 0, Math.PI * 2); ctx.fill();
            }
        };
    }

    // Serat kayu: garis tipis acak sejajar sisi.
    function woodGrain(seed) {
        return function (ctx, side, x, y, w, h, b) {
            var r = rng(seed + side * 31);
            var horizontal = side === 0 || side === 2;
            ctx.lineWidth = 1;
            for (var i = 0; i < 28; i++) {
                var d = r() * b;
                var a = 0.05 + r() * 0.12;
                ctx.strokeStyle = r() < 0.5 ? 'rgba(10,5,0,' + a + ')' : 'rgba(150,100,60,' + (a * 0.7) + ')';
                ctx.beginPath();
                var wob = (r() - 0.5) * 3;
                if (side === 0) { ctx.moveTo(x, y + d); ctx.bezierCurveTo(x + w * 0.3, y + d + wob, x + w * 0.7, y + d - wob, x + w, y + d); }
                else if (side === 2) { ctx.moveTo(x, y + h - d); ctx.bezierCurveTo(x + w * 0.3, y + h - d + wob, x + w * 0.7, y + h - d - wob, x + w, y + h - d); }
                else if (side === 1) { ctx.moveTo(x + w - d, y); ctx.bezierCurveTo(x + w - d + wob, y + h * 0.3, x + w - d - wob, y + h * 0.7, x + w - d, y + h); }
                else { ctx.moveTo(x + d, y); ctx.bezierCurveTo(x + d + wob, y + h * 0.3, x + d - wob, y + h * 0.7, x + d, y + h); }
                ctx.stroke();
            }
            if (!horizontal) return;
        };
    }

    // Kaca figura: kilap diagonal sangat samar di atas passe-partout dan foto.
    function glassSheen(ctx, x, y, w, h, alpha) {
        ctx.save();
        var g = ctx.createLinearGradient(x, y, x + w, y + h);
        g.addColorStop(0, 'rgba(255,255,255,0)');
        g.addColorStop(0.32, 'rgba(255,255,255,0)');
        g.addColorStop(0.4, 'rgba(255,252,240,' + alpha + ')');
        g.addColorStop(0.5, 'rgba(255,252,240,' + (alpha * 0.35) + ')');
        g.addColorStop(0.56, 'rgba(255,255,255,0)');
        g.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = g;
        ctx.fillRect(x, y, w, h);
        ctx.restore();
    }

    // Bayangan ke dalam di tepi jendela (foto duduk di bawah passe-partout).
    // shape: { rect: [x, y, w, h] } atau { ellipse: [cx, cy, rx, ry] }
    function shapePath(ctx, shape) {
        if (shape.rect) ctx.rect(shape.rect[0], shape.rect[1], shape.rect[2], shape.rect[3]);
        else ctx.ellipse(shape.ellipse[0], shape.ellipse[1], shape.ellipse[2], shape.ellipse[3], 0, 0, Math.PI * 2);
    }

    function innerShadow(ctx, shape, blur, alpha) {
        var bx = shape.rect ? shape.rect : [shape.ellipse[0] - shape.ellipse[2], shape.ellipse[1] - shape.ellipse[3], shape.ellipse[2] * 2, shape.ellipse[3] * 2];
        var pad = blur * 4;
        ctx.save();
        ctx.beginPath(); shapePath(ctx, shape); ctx.clip();
        // Bidang besar berlubang bentuk jendela: hanya bayangannya yang jatuh ke dalam.
        ctx.beginPath();
        ctx.rect(bx[0] - pad, bx[1] - pad, bx[2] + pad * 2, bx[3] + pad * 2);
        shapePath(ctx, shape);
        ctx.shadowColor = 'rgba(30,18,6,' + alpha + ')';
        ctx.shadowBlur = blur;
        ctx.shadowOffsetX = blur * 0.25;
        ctx.shadowOffsetY = blur * 0.45;
        ctx.fillStyle = 'rgba(30,18,6,1)';
        ctx.fill('evenodd');
        ctx.restore();
    }

    // Passe-partout krem dengan potongan miring (bevel) di tepi jendela.
    function matBoard(ctx, x, y, w, h, wx, wy, ww, wh, color) {
        ctx.save();
        ctx.fillStyle = color;
        ctx.fillRect(x, y, w, h);
        fillPattern(ctx, noiseTile(0.05, 1), x, y, w, h, 1);
        var bv = 5;
        // bevel: atas & kiri terang (kena cahaya), kanan & bawah agak gelap
        ctx.fillStyle = '#FBF6EA';
        ctx.beginPath(); ctx.moveTo(wx - bv, wy - bv); ctx.lineTo(wx + ww + bv, wy - bv); ctx.lineTo(wx + ww, wy); ctx.lineTo(wx, wy); ctx.closePath(); ctx.fill();
        ctx.beginPath(); ctx.moveTo(wx - bv, wy - bv); ctx.lineTo(wx, wy); ctx.lineTo(wx, wy + wh); ctx.lineTo(wx - bv, wy + wh + bv); ctx.closePath(); ctx.fill();
        ctx.fillStyle = '#D9CDB2';
        ctx.beginPath(); ctx.moveTo(wx + ww + bv, wy - bv); ctx.lineTo(wx + ww + bv, wy + wh + bv); ctx.lineTo(wx + ww, wy + wh); ctx.lineTo(wx + ww, wy); ctx.closePath(); ctx.fill();
        ctx.beginPath(); ctx.moveTo(wx - bv, wy + wh + bv); ctx.lineTo(wx + ww + bv, wy + wh + bv); ctx.lineTo(wx + ww, wy + wh); ctx.lineTo(wx, wy + wh); ctx.closePath(); ctx.fill();
        // bayangan figura jatuh ke passe-partout
        var g = ctx.createLinearGradient(x, y, x, y + 18);
        g.addColorStop(0, 'rgba(40,24,8,0.28)'); g.addColorStop(1, 'rgba(40,24,8,0)');
        ctx.fillStyle = g; ctx.fillRect(x, y, w, 18);
        g = ctx.createLinearGradient(x, y, x + 14, y);
        g.addColorStop(0, 'rgba(40,24,8,0.2)'); g.addColorStop(1, 'rgba(40,24,8,0)');
        ctx.fillStyle = g; ctx.fillRect(x, y, 14, h);
        ctx.restore();
    }

    function velvet(ctx, x, y, w, h) {
        ctx.save();
        ctx.fillStyle = C.velvet;
        ctx.fillRect(x, y, w, h);
        // Beludru: kilau lembut di tengah, gelap ke tepi, serat halus
        var g = ctx.createRadialGradient(x + w * 0.42, y + h * 0.38, 10, x + w / 2, y + h / 2, Math.max(w, h) * 0.7);
        g.addColorStop(0, 'rgba(200,70,80,0.30)');
        g.addColorStop(0.55, 'rgba(120,30,40,0.05)');
        g.addColorStop(1, 'rgba(20,0,4,0.55)');
        ctx.fillStyle = g;
        ctx.fillRect(x, y, w, h);
        fillPattern(ctx, noiseTile(0.18, 2), x, y, w, h, 0.6);
        var e = ctx.createLinearGradient(x, y, x, y + 22);
        e.addColorStop(0, 'rgba(10,0,2,0.55)'); e.addColorStop(1, 'rgba(10,0,2,0)');
        ctx.fillStyle = e; ctx.fillRect(x, y, w, 22);
        ctx.restore();
    }

    function nailAndWire(ctx, nx, ny, ax, ay, bx, by) {
        ctx.save();
        // Kawat: sedikit melengkung, abu-abu logam
        ctx.strokeStyle = 'rgba(70,64,56,0.85)';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(ax, ay); ctx.quadraticCurveTo((ax + nx) / 2, (ay + ny) / 2 + 3, nx, ny + 2);
        ctx.quadraticCurveTo((bx + nx) / 2, (by + ny) / 2 + 3, bx, by);
        ctx.stroke();
        // bayangan kawat di dinding
        ctx.strokeStyle = 'rgba(60,40,20,0.18)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(ax + 4, ay + 7); ctx.quadraticCurveTo((ax + nx) / 2 + 4, (ay + ny) / 2 + 10, nx + 4, ny + 9);
        ctx.quadraticCurveTo((bx + nx) / 2 + 4, (by + ny) / 2 + 10, bx + 4, by + 7);
        ctx.stroke();
        // Paku
        ctx.fillStyle = 'rgba(50,30,15,0.35)';
        ctx.beginPath(); ctx.arc(nx + 2.5, ny + 4, 5.5, 0, Math.PI * 2); ctx.fill();
        var g = ctx.createRadialGradient(nx - 1.5, ny - 1.5, 0.5, nx, ny, 5);
        g.addColorStop(0, '#E8E2D4'); g.addColorStop(0.5, '#8C8578'); g.addColorStop(1, '#3E3a33');
        ctx.fillStyle = g;
        ctx.beginPath(); ctx.arc(nx, ny, 5, 0, Math.PI * 2); ctx.fill();
        ctx.restore();
    }

    // Gambar fungsi di sistem koordinat lokal figura (titik tengah, rotasi kecil).
    function atFrame(ctx, cx, cy, angle, fn) {
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(deg(angle));
        fn();
        ctx.restore();
    }

    // ------------------------------------------------------------------
    // Figura 1: emas berukir besar + passe-partout krem ("foto keluarga")
    function frameOrnateGold(ctx, w, h, photo) {
        var x = -w / 2, y = -h / 2, b = 58, m = 44;
        wallShadow(ctx, function () { ctx.beginPath(); ctx.rect(x, y, w, h); }, 1.15);
        var wx = x + b + m, wy = y + b + m, ww = w - 2 * (b + m), wh = h - 2 * (b + m);
        matBoard(ctx, x + b, y + b, w - 2 * b, h - 2 * b, wx, wy, ww, wh, '#EFE5CF');
        ctx.drawImage(photo, wx, wy, ww, wh);
        innerShadow(ctx, { rect: [wx, wy, ww, wh] }, 6, 0.35);
        glassSheen(ctx, x + b, y + b, w - 2 * b, h - 2 * b, 0.10);
        moldingFrame(ctx, x, y, w, h, b, GOLD_PROFILE, { ornament: goldOrnament(3, 0.24, 0.56) });
        // Mawar di keempat sudut
        [[x + b * 0.42, y + b * 0.42], [x + w - b * 0.42, y + b * 0.42], [x + w - b * 0.42, y + h - b * 0.42], [x + b * 0.42, y + h - b * 0.42]].forEach(function (p) {
            rosette(ctx, p[0], p[1], b * 0.36);
        });
    }

    function rosette(ctx, cx, cy, r) {
        ctx.save();
        ctx.translate(cx, cy);
        ctx.fillStyle = 'rgba(60,40,10,0.45)';
        ctx.beginPath(); ctx.arc(1.5, 2, r * 1.02, 0, Math.PI * 2); ctx.fill();
        for (var i = 0; i < 8; i++) {
            ctx.save();
            ctx.rotate(i * Math.PI / 4);
            var g = ctx.createLinearGradient(0, -r, 0, 0);
            g.addColorStop(0, '#E6CC88'); g.addColorStop(1, '#6E5018');
            ctx.fillStyle = g;
            ctx.beginPath(); ctx.ellipse(0, -r * 0.55, r * 0.26, r * 0.48, 0, 0, Math.PI * 2); ctx.fill();
            ctx.restore();
        }
        var c = ctx.createRadialGradient(-r * 0.15, -r * 0.15, 1, 0, 0, r * 0.35);
        c.addColorStop(0, '#F0DCA0'); c.addColorStop(1, '#6A4B1A');
        ctx.fillStyle = c;
        ctx.beginPath(); ctx.arc(0, 0, r * 0.32, 0, Math.PI * 2); ctx.fill();
        ctx.restore();
    }

    // Figura 2: kayu gelap dengan list emas tipis, foto langsung tanpa passe-partout
    function frameDarkWood(ctx, w, h, photo) {
        var x = -w / 2, y = -h / 2, b = 34;
        wallShadow(ctx, function () { ctx.beginPath(); ctx.rect(x, y, w, h); }, 0.9);
        ctx.drawImage(photo, x + b, y + b, w - 2 * b, h - 2 * b);
        innerShadow(ctx, { rect: [x + b, y + b, w - 2 * b, h - 2 * b] }, 7, 0.5);
        glassSheen(ctx, x + b, y + b, w - 2 * b, h - 2 * b, 0.09);
        moldingFrame(ctx, x, y, w, h, b, WOOD_PROFILE, { grain: woodGrain(77) });
    }

    // Figura 3: emas kecil, beludru merah tua, jendela oval berlis emas
    function frameOvalVelvet(ctx, w, h, photo, ow, oh) {
        var x = -w / 2, y = -h / 2, b = 30;
        wallShadow(ctx, function () { ctx.beginPath(); ctx.rect(x, y, w, h); }, 1);
        velvet(ctx, x + b, y + b, w - 2 * b, h - 2 * b);
        var rx = ow / 2, ry = oh / 2;
        function oval() { ctx.beginPath(); ctx.ellipse(0, 4, rx, ry, 0, 0, Math.PI * 2); }
        ctx.save();
        oval(); ctx.clip();
        ctx.drawImage(photo, -rx, 4 - ry, ow, oh);
        ctx.restore();
        innerShadow(ctx, { ellipse: [0, 4, rx, ry] }, 8, 0.45);
        // List oval emas (cincin bergradien)
        ctx.save();
        var g = ctx.createLinearGradient(-rx, -ry, rx, ry);
        g.addColorStop(0, '#F6E2A0'); g.addColorStop(0.35, '#B8913F'); g.addColorStop(0.6, '#E9CD84'); g.addColorStop(1, '#6A4B1A');
        ctx.shadowColor = 'rgba(20,0,0,0.55)'; ctx.shadowBlur = 6; ctx.shadowOffsetY = 2;
        ctx.strokeStyle = g; ctx.lineWidth = 9;
        ctx.beginPath(); ctx.ellipse(0, 4, rx + 4, ry + 4, 0, 0, Math.PI * 2); ctx.stroke();
        ctx.shadowColor = 'transparent';
        ctx.strokeStyle = 'rgba(255,240,190,0.7)'; ctx.lineWidth = 1.2;
        ctx.beginPath(); ctx.ellipse(0, 4, rx + 1, ry + 1, 0, Math.PI * 0.9, Math.PI * 1.6); ctx.stroke();
        ctx.restore();
        glassSheen(ctx, x + b, y + b, w - 2 * b, h - 2 * b, 0.08);
        moldingFrame(ctx, x, y, w, h, b, GOLD_SMALL, { ornament: goldOrnament(9, 0.5, null) });
    }

    // Figura 4: hitam tipis berlis perak, passe-partout putih
    function frameThinBlack(ctx, w, h, photo) {
        var x = -w / 2, y = -h / 2, b = 15, m = 40;
        wallShadow(ctx, function () { ctx.beginPath(); ctx.rect(x, y, w, h); }, 0.8);
        var wx = x + b + m, wy = y + b + m, ww = w - 2 * (b + m), wh = h - 2 * (b + m);
        matBoard(ctx, x + b, y + b, w - 2 * b, h - 2 * b, wx, wy, ww, wh, '#F3EEE3');
        ctx.drawImage(photo, wx, wy, ww, wh);
        innerShadow(ctx, { rect: [wx, wy, ww, wh] }, 5, 0.3);
        glassSheen(ctx, x + b, y + b, w - 2 * b, h - 2 * b, 0.12);
        moldingFrame(ctx, x, y, w, h, b, BLACK_PROFILE, {});
    }

    // Label kertas yang ditusuk paku payung kuningan: judul, keterangan, tanggal.
    function paperLabel(ctx, env, w, h, caption, dateStr) {
        var x = -w / 2, y = -h / 2;
        var brand = brandOf(env);
        // kertas sedikit melengkung: bayangan lebih tebal di sudut bawah
        ctx.save();
        ctx.shadowColor = 'rgba(45,28,12,0.35)'; ctx.shadowBlur = 14; ctx.shadowOffsetX = 4; ctx.shadowOffsetY = 8;
        ctx.fillStyle = '#E8DCC2';
        ctx.fillRect(x, y, w, h);
        ctx.restore();
        ctx.save();
        ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip();
        // Kartu krem tipis (kertas album di-tint), bukan karton kraft gelap: teks harus kontras.
        ctx.fillStyle = '#F1E6CF'; ctx.fillRect(x, y, w, h);
        fillPattern(ctx, noiseTile(0.07, 3), x, y, w, h, 1);
        var g = ctx.createLinearGradient(x, y, x + w, y + h);
        g.addColorStop(0, 'rgba(255,248,230,0.25)'); g.addColorStop(1, 'rgba(90,60,30,0.16)');
        ctx.fillStyle = g; ctx.fillRect(x, y, w, h);
        ctx.restore();

        // Isi
        var cx = 0;
        ctx.save();
        ctx.textAlign = 'center';
        ctx.textBaseline = 'alphabetic';
        ctx.fillStyle = C.wood;
        ctx.font = font(env, 'display', 800, 60);
        ctx.letterSpacing = '2px';
        ctx.fillText(String(brand.mark || 'Solace').toUpperCase(), cx, y + 100, w - 50);
        ctx.letterSpacing = '0px';
        // garis tipis
        ctx.strokeStyle = 'rgba(74,46,28,0.55)'; ctx.lineWidth = 1.2;
        ctx.beginPath(); ctx.moveTo(-46, y + 122); ctx.lineTo(46, y + 122); ctx.stroke();
        var cap = (caption || '').trim();
        if (cap) {
            ctx.font = font(env, 'hand', 400, 27);
            var lines = wrapLines(ctx, cap, w - 56, 2);
            handwrite(ctx, env, lines, cx, y + 170, 27, { align: 'center', seed: 21, angle: -0.8, lineHeight: 1.22 });
        } else {
            ctx.font = font(env, 'accent', 400, 19);
            ctx.fillStyle = 'rgba(74,46,28,0.9)';
            ctx.letterSpacing = '3px';
            ctx.fillText(String(brand.org || 'Komisi Pemuda GKI Bromo Malang').toUpperCase(), cx, y + 172, w - 50);
            ctx.letterSpacing = '0px';
        }
        ctx.font = font(env, 'sans', 700, 14);
        ctx.fillStyle = 'rgba(74,46,28,0.9)';
        ctx.letterSpacing = '3px';
        var dl = String(dateStr || '').toUpperCase() + (brand.city ? '  ·  ' + String(brand.city).toUpperCase() : '');
        ctx.fillText(dl, cx, y + h - 26, w - 40);
        ctx.letterSpacing = '0px';
        ctx.restore();

        // Paku payung kuningan
        ctx.save();
        ctx.fillStyle = 'rgba(40,24,8,0.35)';
        ctx.beginPath(); ctx.arc(4, y + 22, 11, 0, Math.PI * 2); ctx.fill();
        var pg = ctx.createRadialGradient(-3, y + 13, 1, 0, y + 18, 11);
        pg.addColorStop(0, '#FFF0B8'); pg.addColorStop(0.45, '#C79B40'); pg.addColorStop(1, '#5C3F12');
        ctx.fillStyle = pg;
        ctx.beginPath(); ctx.arc(0, y + 18, 10.5, 0, Math.PI * 2); ctx.fill();
        ctx.restore();
    }

    function drawWall(ctx, W, H) {
        var wp = tex('wallpaper');
        if (wp) {
            // wallpaper.webp bisa di-tile; diperkecil supaya motif bunga seukuran dinding asli.
            var pat = ctx.createPattern(wp, 'repeat');
            if (pat.setTransform && window.DOMMatrix) pat.setTransform(new DOMMatrix().scale(0.62));
            ctx.fillStyle = pat;
            ctx.fillRect(0, 0, W, H);
        } else {
            fillPattern(ctx, wallTile(), 0, 0, W, H, 1);
            fillPattern(ctx, noiseTile(0.05, 4), 0, 0, W, H, 1);
        }
    }

    // Cahaya sore dari jendela (seperti referensi tangga): berkas hangat diagonal.
    function wallLight(ctx, W, H) {
        ctx.save();
        ctx.globalCompositeOperation = 'soft-light';
        var g = ctx.createLinearGradient(0, H * 0.1, W, H * 0.55);
        g.addColorStop(0, 'rgba(255,214,150,0)');
        g.addColorStop(0.35, 'rgba(255,214,150,0.55)');
        g.addColorStop(0.55, 'rgba(255,214,150,0.15)');
        g.addColorStop(0.75, 'rgba(255,214,150,0.45)');
        g.addColorStop(1, 'rgba(255,214,150,0)');
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, W, H);
        ctx.restore();
    }

    function vignette(ctx, W, H, a) {
        ctx.save();
        ctx.globalCompositeOperation = 'multiply';
        var g = ctx.createRadialGradient(W * 0.5, H * 0.42, Math.min(W, H) * 0.3, W * 0.5, H * 0.5, Math.max(W, H) * 0.78);
        g.addColorStop(0, 'rgba(255,255,255,1)');
        g.addColorStop(1, 'rgba(150,115,80,' + a + ')');
        ctx.fillStyle = g;
        ctx.globalAlpha = 1;
        ctx.fillRect(0, 0, W, H);
        ctx.restore();
    }

    // Lis kursi + lambrisering kayu di bawah dinding
    function wainscot(ctx, W, H, top) {
        ctx.save();
        ctx.shadowColor = 'rgba(40,24,10,0.35)'; ctx.shadowBlur = 14; ctx.shadowOffsetY = -3;
        ctx.fillStyle = '#3E2616';
        ctx.fillRect(0, top, W, H - top);
        ctx.restore();
        var g = ctx.createLinearGradient(0, top, 0, top + 34);
        g.addColorStop(0, '#7A5232'); g.addColorStop(0.25, '#5A3A22'); g.addColorStop(0.5, '#8A6040'); g.addColorStop(0.8, '#4A2E1C'); g.addColorStop(1, '#24150A');
        ctx.fillStyle = g; ctx.fillRect(0, top, W, 34);
        var pTop = top + 54, pw = 260, gap = 28;
        for (var px = -40; px < W; px += pw + gap) {
            var pg = ctx.createLinearGradient(px, pTop, px + pw, H);
            pg.addColorStop(0, '#53351F'); pg.addColorStop(1, '#3A2314');
            ctx.fillStyle = pg;
            ctx.fillRect(px, pTop, pw, H - pTop + 10);
            ctx.strokeStyle = 'rgba(160,110,70,0.35)'; ctx.lineWidth = 2;
            ctx.beginPath(); ctx.moveTo(px, H + 10); ctx.lineTo(px, pTop); ctx.lineTo(px + pw, pTop); ctx.stroke();
            ctx.strokeStyle = 'rgba(10,5,0,0.5)';
            ctx.beginPath(); ctx.moveTo(px + pw, pTop); ctx.lineTo(px + pw, H + 10); ctx.stroke();
        }
        woodGrain(5)(ctx, 0, 0, top + 40, W, H - top - 40, H - top - 40);
    }

    // Sentuhan akhir seluruh halaman: butir halus yang sama dengan foto, supaya dinding,
    // figura, dan foto terasa satu jepretan, bukan tempelan digital.
    function filmFinish(ctx, W, H) {
        var tile = film._grainTile && film._grainTile();
        if (!tile) return;
        ctx.save();
        ctx.globalCompositeOperation = 'overlay';
        ctx.globalAlpha = 0.09;
        ctx.fillStyle = ctx.createPattern(tile, 'repeat');
        ctx.fillRect(0, 0, W, H);
        ctx.restore();
    }

    // ------------------------------------------------------------------
    // Layout 1: Dinding Figura (4 pose)
    RENDERERS['solace-dinding'] = function (ctx, W, H, poses, caption, dateStr, env) {
        var sx = W / 1200, sy = H / 1500;
        ctx.save();
        ctx.scale(sx, sy);
        var w0 = 1200, h0 = 1500;
        drawWall(ctx, w0, h0);
        wallLight(ctx, w0, h0);

        // [cx, cy, sudut, w, h] ; ukuran jendela foto diturunkan dari tebal bingkai
        var F1 = [380, 368, -0.7, 640, 540];
        var F2 = [952, 300, 1.3, 360, 300];
        var F4 = [930, 735, -1.1, 400, 336];
        var F3 = [372, 968, 0.9, 560, 476];

        var p = poses || [];
        function ph(i, w, h, fy, st) { return p[i] ? printedPhoto(p[i], w, h, 101 + i * 17, env, fy, st) : blankPhoto(w, h); }

        // Kawat + paku dulu (di belakang figura)
        nailAndWire(ctx, F2[0] + 6, F2[1] - F2[4] / 2 - 58, F2[0] - 110, F2[1] - F2[4] / 2 + 34, F2[0] + 118, F2[1] - F2[4] / 2 + 38);
        nailAndWire(ctx, F4[0] - 4, F4[1] - F4[4] / 2 - 44, F4[0] - 120, F4[1] - F4[4] / 2 + 30, F4[0] + 116, F4[1] - F4[4] / 2 + 26);

        atFrame(ctx, F1[0], F1[1], F1[2], function () {
            frameOrnateGold(ctx, F1[3], F1[4], ph(0, F1[3] - 204, F1[4] - 204, 0.4));
        });
        atFrame(ctx, F2[0], F2[1], F2[2], function () {
            frameDarkWood(ctx, F2[3], F2[4], ph(1, F2[3] - 68, F2[4] - 68, 0.4));
        });
        atFrame(ctx, F4[0], F4[1], F4[2], function () {
            frameThinBlack(ctx, F4[3], F4[4], ph(3, F4[3] - 110, F4[4] - 110, 0.4));
        });
        atFrame(ctx, F3[0], F3[1], F3[2], function () {
            var ow = 428, oh = 342;
            frameOvalVelvet(ctx, F3[3], F3[4], ph(2, ow, oh, 0.38, [0.85, 0.79]), ow, oh);
        });
        atFrame(ctx, 932, 1140, -1.8, function () {
            paperLabel(ctx, env, 372, 276, caption, dateStr);
        });

        wainscot(ctx, w0, h0, 1352);
        filmFinish(ctx, w0, h0);
        vignette(ctx, w0, h0, 0.55);
        ctx.restore();
    };

    function blankPhoto(w, h) {
        var c = makeCanvas(w, h), x = c.getContext('2d');
        x.fillStyle = '#CDBB98'; x.fillRect(0, 0, w, h);
        return c;
    }

    // ------------------------------------------------------------------
    // Halaman album
    function drawAlbumPaper(ctx, x, y, w, h) {
        var a = tex('album');
        if (a) drawCoverImage(ctx, a, x, y, w, h);
        else {
            fillPattern(ctx, albumTile(), x, y, w, h, 1);
            fillPattern(ctx, noiseTile(0.06, 5), x, y, w, h, 1);
        }
        // kertas menua: tepi lebih kuning-cokelat
        ctx.save();
        var g = ctx.createRadialGradient(x + w / 2, y + h / 2, Math.min(w, h) * 0.35, x + w / 2, y + h / 2, Math.max(w, h) * 0.75);
        g.addColorStop(0, 'rgba(255,240,210,0)');
        g.addColorStop(1, 'rgba(170,120,60,0.22)');
        ctx.fillStyle = g; ctx.fillRect(x, y, w, h);
        ctx.restore();
    }

    // Strip lubang ring binder di tepi kanan (seperti referensi album 70-an)
    function binderStrip(ctx, x, y, w, h) {
        ctx.save();
        var g = ctx.createLinearGradient(x, 0, x + w, 0);
        g.addColorStop(0, '#E6DDCB'); g.addColorStop(0.12, '#F4EEE2'); g.addColorStop(1, '#EDE5D5');
        ctx.fillStyle = g; ctx.fillRect(x, y, w, h);
        fillPattern(ctx, noiseTile(0.05, 6), x, y, w, h, 1);
        // lipatan/tepi kertas album
        ctx.fillStyle = 'rgba(90,60,30,0.28)'; ctx.fillRect(x, y, 2, h);
        ctx.fillStyle = 'rgba(255,255,255,0.6)'; ctx.fillRect(x + 2, y, 1.5, h);
        var r = 15, cx = x + w * 0.56, step = 70;
        for (var yy = y + 40; yy < y + h - 20; yy += step) {
            ctx.fillStyle = '#5B4A38';
            ctx.beginPath(); ctx.arc(cx, yy, r, 0, Math.PI * 2); ctx.fill();
            // dalam lubang: halaman berikutnya yang lebih terang di bawah, bayangan di atas
            var hg = ctx.createLinearGradient(0, yy - r, 0, yy + r);
            hg.addColorStop(0, 'rgba(40,28,16,0.9)'); hg.addColorStop(0.45, 'rgba(190,176,150,0.9)'); hg.addColorStop(1, 'rgba(225,214,192,1)');
            ctx.fillStyle = hg;
            ctx.beginPath(); ctx.arc(cx, yy + 1.5, r - 1.5, 0, Math.PI * 2); ctx.fill();
            ctx.strokeStyle = 'rgba(255,255,255,0.7)'; ctx.lineWidth = 1.2;
            ctx.beginPath(); ctx.arc(cx, yy, r + 0.8, Math.PI * 0.15, Math.PI * 0.85); ctx.stroke();
        }
        ctx.restore();
    }

    // Cetakan berbingkai putih + sudut foto hitam
    function albumPrint(ctx, photo, cx, cy, angle, border, corners) {
        var w = photo.width + border * 2, h = photo.height + border * 2;
        atFrame(ctx, cx, cy, angle, function () {
            var x = -w / 2, y = -h / 2;
            ctx.save();
            ctx.shadowColor = 'rgba(50,30,12,0.38)'; ctx.shadowBlur = 7; ctx.shadowOffsetX = 2; ctx.shadowOffsetY = 4;
            ctx.fillStyle = '#F1EADB';
            ctx.fillRect(x, y, w, h);
            ctx.restore();
            // kertas foto menguning di tepi
            var g = ctx.createLinearGradient(x, y, x + w, y + h);
            g.addColorStop(0, 'rgba(230,214,180,0.0)'); g.addColorStop(1, 'rgba(200,170,120,0.25)');
            ctx.fillStyle = g; ctx.fillRect(x, y, w, h);
            ctx.drawImage(photo, x + border, y + border);
            // pinggir emulsi sedikit gelap
            ctx.strokeStyle = 'rgba(60,40,20,0.25)'; ctx.lineWidth = 1;
            ctx.strokeRect(x + border + 0.5, y + border + 0.5, photo.width - 1, photo.height - 1);
            if (corners) photoCorners(ctx, x, y, w, h, corners);
        });
    }

    function photoCorners(ctx, x, y, w, h, color) {
        var s = 48;
        var pts = [
            [[x - 6, y - 6], [x - 6 + s, y - 6], [x - 6, y - 6 + s]],
            [[x + w + 6, y - 6], [x + w + 6, y - 6 + s], [x + w + 6 - s, y - 6]],
            [[x + w + 6, y + h + 6], [x + w + 6 - s, y + h + 6], [x + w + 6, y + h + 6 - s]],
            [[x - 6, y + h + 6], [x - 6, y + h + 6 - s], [x - 6 + s, y + h + 6]]
        ];
        pts.forEach(function (t) {
            ctx.save();
            ctx.shadowColor = 'rgba(30,18,6,0.45)'; ctx.shadowBlur = 4; ctx.shadowOffsetX = 1; ctx.shadowOffsetY = 2;
            ctx.fillStyle = color;
            ctx.beginPath(); ctx.moveTo(t[0][0], t[0][1]); ctx.lineTo(t[1][0], t[1][1]); ctx.lineTo(t[2][0], t[2][1]); ctx.closePath(); ctx.fill();
            ctx.restore();
            // tepi diagonal kantong: kilap tipis
            ctx.save();
            ctx.strokeStyle = color === '#151210' ? 'rgba(255,255,255,0.22)' : 'rgba(255,255,255,0.7)';
            ctx.lineWidth = 1.2;
            ctx.beginPath(); ctx.moveTo(t[1][0], t[1][1]); ctx.lineTo(t[2][0], t[2][1]); ctx.stroke();
            ctx.restore();
        });
    }

    // Kilap plastik pelindung halaman album
    function sleeveSheen(ctx, x, y, w, h) {
        ctx.save();
        ctx.globalCompositeOperation = 'screen';
        var g = ctx.createLinearGradient(x, y, x + w * 0.9, y + h);
        g.addColorStop(0, 'rgba(255,255,255,0)');
        g.addColorStop(0.18, 'rgba(255,255,255,0.10)');
        g.addColorStop(0.24, 'rgba(255,255,255,0.02)');
        g.addColorStop(0.52, 'rgba(255,255,255,0)');
        g.addColorStop(0.62, 'rgba(255,253,245,0.13)');
        g.addColorStop(0.66, 'rgba(255,253,245,0.05)');
        g.addColorStop(0.7, 'rgba(255,255,255,0)');
        g.addColorStop(1, 'rgba(255,255,255,0.05)');
        ctx.fillStyle = g; ctx.fillRect(x, y, w, h);
        ctx.restore();
    }

    // Layout 2: Halaman Album (3 pose)
    RENDERERS['solace-album'] = function (ctx, W, H, poses, caption, dateStr, env) {
        var sx = W / 1200, sy = H / 1500;
        ctx.save();
        ctx.scale(sx, sy);
        var w0 = 1200, h0 = 1500, stripX = 1086;
        ctx.fillStyle = '#2B2118'; ctx.fillRect(0, 0, w0, h0);
        drawAlbumPaper(ctx, 0, 0, stripX, h0);
        binderStrip(ctx, stripX, 0, w0 - stripX, h0);

        var p = poses || [];
        var brand = brandOf(env);
        var cap = (caption || '').trim();
        var words = dateInWords(env);
        function ph(i, w, h) { return p[i] ? printedPhoto(p[i], w, h, 211 + i * 23, env, 0.4) : blankPhoto(w, h); }

        var B = 16, BLACK = '#151210';
        // Foto: [cx, cy, sudut, lebar foto, tinggi foto]
        var P1 = [350, 292, -1.6, 580, 435];
        var P2 = [750, 772, 1.3, 540, 405];
        var P3 = [340, 1228, -0.9, 540, 405];
        albumPrint(ctx, ph(0, P1[3], P1[4]), P1[0], P1[1], P1[2], B, BLACK);
        albumPrint(ctx, ph(1, P2[3], P2[4]), P2[0], P2[1], P2[2], B, BLACK);
        albumPrint(ctx, ph(2, P3[3], P3[4]), P3[0], P3[1], P3[2], B, BLACK);

        // Tulisan tangan pulpen biru
        ctx.save();
        ctx.font = font(env, 'hand', 400, 38);
        var l1 = wrapLines(ctx, cap || (brand.mark || 'Solace'), 330, 3);
        ctx.restore();
        handwrite(ctx, env, l1, 708, 205, 38, { seed: 5, angle: -6, indent: 8 });

        ctx.save();
        ctx.font = font(env, 'hand', 400, 34);
        var l2 = wrapLines(ctx, words, 290, 3);
        ctx.restore();
        handwrite(ctx, env, l2, 92, 660, 34, { seed: 9, angle: -4, indent: 6 });

        var l3 = [];
        if (cap) l3.push(brand.mark || 'Solace');
        l3.push('Natal, ' + (brand.city ? cap1(brand.city) : 'Malang'));
        handwrite(ctx, env, l3, 680, 1170, 34, { seed: 13, angle: -5, indent: 10 });

        // Tahun di pojok kanan atas, seperti referensi "1977"
        handwrite(ctx, env, [String(envDate(env).getFullYear())], 958, 104, 46, { seed: 3, angle: -3 });

        sleeveSheen(ctx, 0, 0, stripX, h0);
        filmFinish(ctx, w0, h0);
        ctx.restore();
    };

    function cap1(s) {
        s = String(s).toLowerCase();
        return s.replace(/(^|\s)\S/g, function (m) { return m.toUpperCase(); });
    }

    // ------------------------------------------------------------------
    // Bingkai GIF: satu cetakan di kertas album + "1 / 3" tulisan tangan
    RENDERERS['solace-gif'] = function (poseCanvas, idx, total, caption, dateStr, env) {
        var W = 1080, H = 1350;
        var c = makeCanvas(W, H), ctx = c.getContext('2d');
        drawAlbumPaper(ctx, 0, 0, W, H);
        var tilt = [-1.4, 1.1, -0.6, 1.5][idx % 4];
        var photo = poseCanvas ? printedPhoto(poseCanvas, 880, 660, 211 + idx * 23, env, 0.4) : blankPhoto(880, 660);
        albumPrint(ctx, photo, W / 2, 545, tilt, 22, '#151210');
        var brand = brandOf(env);
        var cap = (caption || '').trim();
        ctx.save();
        ctx.font = font(env, 'hand', 400, 44);
        var lines = wrapLines(ctx, cap || (brand.mark || 'Solace'), 640, 2);
        ctx.restore();
        handwrite(ctx, env, lines, 110, 1040, 44, { seed: 31 + idx, angle: -3 });
        handwrite(ctx, env, [dateInWords(env)], 118, 1040 + lines.length * 56 + 24, 34, { seed: 41, angle: -2.5 });
        handwrite(ctx, env, [(idx + 1) + ' / ' + total], 960, 1080, 52, { seed: 51 + idx, angle: -4, align: 'right' });
        sleeveSheen(ctx, 0, 0, W, H);
        filmFinish(ctx, W, H);
        return c;
    };
})();
