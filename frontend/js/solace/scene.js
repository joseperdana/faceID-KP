// Panggung latar tema "Solace": panorama ruang tamu yang bergeser per langkah alur.
//
// Dipasang hanya kalau <html data-pb-theme="solace">. Membuat satu lapisan fixed
// layar penuh di belakang semua konten (z-index -1, pointer-events none):
//
//   #pb-solace-scene
//     .pbs-pan   (geser per langkah, transisi CSS)  > .pbs-par (parallax kursor, rAF)
//                  > .pbs-room-fallback (gradasi) + img.pbs-room (panorama)
//     .pbs-tint  (redup hangat + vignet, diam)
//     .pbs-band  (geser x1.35)  > .pbs-par > .pbs-beam + .pbs-dust   (lapis depan 1)
//     .pbs-par   > .pbs-lace--l + .pbs-lace--r                       (lapis depan 2)
//     .pbs-grain (butir film, diam)
//
// Kait dari mesin (photobooth.js):
//   document.dispatchEvent(new CustomEvent('pb:step', { detail: { step: 'camera' } }))
//   atau langsung PBSolace.scene.go('camera').
//
// Konfigurasi opsional sebelum berkas ini dimuat (dipakai uji):
//   window.PB_SOLACE_SCENE = { src: '...', stops: { welcome: 0.1, ... } }
//
// Kinerja: hanya transform yang dianimasikan; ukuran dihitung ulang saat resize saja;
// loop rAF parallax berhenti sendiri ketika sudah diam. <video> kamera jalan bersamaan.
(function () {
    'use strict';

    var ROOT = document.documentElement;
    var NS = window.PBSolace = window.PBSolace || {};
    var CFG = window.PB_SOLACE_SCENE || {};

    var THEME_ID = 'solace';
    var SRC = CFG.src || '/static/assets/photobooth/themes/solace/img/room-panorama.webp';

    // Posisi tengah layar pada lebar panorama (0 = ujung kiri, 1 = ujung kanan).
    // Sumber: README.md di folder img (agen aset). Bisa ditimpa lewat CFG.stops / setStops().
    // Titik dari README: jendela renda 0.14, gugus figura 0.24, lemari pajangan 0.36,
    // pintu dapur 0.55 (cadangan 0.82: dinding figura oval).
    var STOPS = { welcome: 0.14, camera: 0.24, printing: 0.36, result: 0.55 };
    var ORDER = ['welcome', 'camera', 'printing', 'result'];
    if (CFG.stops) { for (var k in CFG.stops) { if (CFG.stops.hasOwnProperty(k)) STOPS[k] = CFG.stops[k]; } }

    var PAN_MS = 1500;
    // Ease-in-out lambat di awal: seperti dolly yang mulai didorong, lalu mengendap.
    var PAN_EASE = 'cubic-bezier(0.62, 0.02, 0.22, 1)';
    var FG_RATIO = 1.35;      // lapis cahaya/debu bergerak 1.35x ruangan
    // Panorama diperbesar 1.6x tinggi layar. Setinggi layar saja, pada 16:9 hanya ~0.59
    // lebar yang terlihat sehingga titik 0.14 dan 0.24 terjepit di tepi kiri yang sama.
    // Pada 1.6x terlihat ~0.37 lebar; titik tengah bisa 0.19-0.81.
    var OVERSCALE = CFG.scale || 1.6;
    var ANCHOR_Y = 0.52;      // bagian vertikal yang terlihat (0.5 = tengah gambar)
    var MIN_STEP_VW = 0.12;   // tiap langkah maju minimal bergeser 12% lebar layar ke kanan
    var PAR = { room: [7, 5], beam: [16, 9], lace: [28, 12] }; // px maksimal per lapis

    var reduceMQ = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
    function reduced() { return !!(reduceMQ && reduceMQ.matches); }

    var el = null, pan = null, band = null, img = null, parRoom = null, parBeam = null, parLace = null;
    var aspect = 3;           // lebar/tinggi panorama; diperbarui saat gambar termuat
    var W = 0, H = 0, vw = 0, vh = 0;
    var step = 'welcome';
    var mounted = false;
    var resizeRaf = 0;

    // Parallax: target dan posisi sekarang, rentang -1..1.
    var tx = 0, ty = 0, cx = 0, cy = 0, parRaf = 0;

    function div(cls, parent) {
        var d = document.createElement('div');
        d.className = cls;
        parent.appendChild(d);
        return d;
    }

    function build() {
        el = document.createElement('div');
        el.id = 'pb-solace-scene';
        el.setAttribute('aria-hidden', 'true');
        // Gaya penting juga ditulis langsung, kalau-kalau theme.css telat termuat.
        el.style.cssText = 'position:fixed;inset:0;z-index:-1;overflow:hidden;pointer-events:none;';

        pan = div('pbs-pan', el);
        parRoom = div('pbs-par', pan);
        div('pbs-room-fallback', parRoom);

        img = document.createElement('img');
        img.className = 'pbs-room';
        img.alt = '';
        img.decoding = 'async';
        img.draggable = false;
        img.addEventListener('load', onImgLoad);
        img.addEventListener('error', function () {
            el.classList.add('is-fallback');
            console.warn('[solace/scene] Panorama gagal dimuat, memakai latar gradasi.');
        });
        parRoom.appendChild(img);

        div('pbs-tint', el);

        band = div('pbs-band', el);
        parBeam = div('pbs-par', band);
        div('pbs-beam', parBeam);
        div('pbs-dust', parBeam);

        parLace = div('pbs-par', el);
        div('pbs-lace pbs-lace--l', parLace);
        div('pbs-lace pbs-lace--r', parLace);

        div('pbs-grain', el);

        document.body.insertBefore(el, document.body.firstChild);
        img.src = SRC; // setelah listener terpasang
    }

    function onImgLoad() {
        if (img.naturalWidth && img.naturalHeight) aspect = img.naturalWidth / img.naturalHeight;
        var show = function () {
            if (!el) return;
            layout(false);
            el.classList.add('is-loaded');
        };
        // decode() supaya fade-in tidak tersendat oleh dekode gambar besar di thread utama.
        if (img.decode) img.decode().then(show, show); else show();
    }

    // Hitung ukuran panorama dan pita depan. Dipanggil saat pasang, resize, dan gambar termuat.
    function layout(animate) {
        vw = window.innerWidth;
        vh = window.innerHeight;
        H = vh * OVERSCALE;
        W = H * aspect;
        // Layar sangat lebar: panorama harus tetap lebih lebar dari layar supaya bisa digeser.
        if (W < vw * 1.2) { W = vw * 1.2; H = W / aspect; }

        var top = Math.round((vh - H) * ANCHOR_Y);
        pan.style.width = Math.round(W) + 'px';
        pan.style.height = Math.round(H) + 'px';
        pan.style.top = top + 'px';

        var bandW = Math.round((W - vw) * FG_RATIO + vw + 200);
        band.style.width = bandW + 'px';
        band.style.height = vh + 'px';

        apply(animate);
    }

    // Offset tiap langkah dihitung bersama supaya urutan alur selalu menjadi gerak ke
    // kanan yang terlihat, walau titiknya berdekatan atau terjepit di tepi.
    function offsets() {
        var margin = PAR.room[0] + 2;
        var min = vw - W + margin, max = -margin;
        var minD = vw * MIN_STEP_VW;
        var out = {}, i, x, prev;
        for (i = 0; i < ORDER.length; i++) {
            x = Math.max(min, Math.min(max, vw / 2 - STOPS[ORDER[i]] * W));
            if (i > 0 && x > prev - minD) x = prev - minD;
            out[ORDER[i]] = x;
            prev = x;
        }
        // Kalau yang terakhir menembus tepi kanan, dorong mundur dari belakang.
        for (i = ORDER.length - 1; i >= 0; i--) {
            x = out[ORDER[i]];
            if (x < min) x = min;
            if (i < ORDER.length - 1 && x < out[ORDER[i + 1]] + minD) x = Math.min(max, out[ORDER[i + 1]] + minD);
            out[ORDER[i]] = x;
        }
        return out;
    }

    function offsetFor(s) {
        var o = offsets();
        if (o.hasOwnProperty(s)) return o[s];
        var margin = PAR.room[0] + 2;
        var f = STOPS.hasOwnProperty(s) ? STOPS[s] : STOPS.welcome;
        return Math.max(vw - W + margin, Math.min(-margin, vw / 2 - f * W));
    }

    function apply(animate) {
        if (!pan) return;
        var x = offsetFor(step);
        var t = (animate && !reduced()) ? ('transform ' + PAN_MS + 'ms ' + PAN_EASE) : 'none';
        pan.style.transition = t;
        band.style.transition = t;
        pan.style.transform = 'translate3d(' + x.toFixed(1) + 'px,0,0)';
        band.style.transform = 'translate3d(' + (x * FG_RATIO).toFixed(1) + 'px,0,0)';
    }

    // ---- Parallax kursor / sentuhan ---------------------------------------------------

    function onPointer(e) {
        if (reduced() || !vw) return;
        tx = (e.clientX / vw) * 2 - 1;
        ty = (e.clientY / vh) * 2 - 1;
        if (!parRaf) parRaf = requestAnimationFrame(tickParallax);
    }

    function tickParallax() {
        parRaf = 0;
        cx += (tx - cx) * 0.06;
        cy += (ty - cy) * 0.06;
        if (Math.abs(tx - cx) < 0.0015 && Math.abs(ty - cy) < 0.0015) { cx = tx; cy = ty; }
        setPar(parRoom, PAR.room);
        setPar(parBeam, PAR.beam);
        setPar(parLace, PAR.lace);
        if (cx !== tx || cy !== ty) parRaf = requestAnimationFrame(tickParallax);
    }

    function setPar(node, amp) {
        node.style.transform = 'translate3d(' + (-cx * amp[0]).toFixed(2) + 'px,' + (-cy * amp[1]).toFixed(2) + 'px,0)';
    }

    function resetParallax() {
        tx = ty = cx = cy = 0;
        if (parRaf) { cancelAnimationFrame(parRaf); parRaf = 0; }
        if (parRoom) { setPar(parRoom, PAR.room); setPar(parBeam, PAR.beam); setPar(parLace, PAR.lace); }
    }

    function onResize() {
        if (resizeRaf) return;
        resizeRaf = requestAnimationFrame(function () {
            resizeRaf = 0;
            if (mounted) layout(false);
        });
    }

    function onVisibility() {
        // Tab tersembunyi: hentikan loop parallax.
        if (document.hidden && parRaf) { cancelAnimationFrame(parRaf); parRaf = 0; }
    }

    function onReduceChange() {
        if (reduced()) resetParallax();
    }

    // ---- API publik ---------------------------------------------------------------------

    function mount() {
        if (mounted || !document.body) return;
        if (ROOT.getAttribute('data-pb-theme') !== THEME_ID) return;
        mounted = true;
        build();
        layout(false);
        ROOT.setAttribute('data-pbs-step', step);
        window.addEventListener('resize', onResize, { passive: true });
        window.addEventListener('pointermove', onPointer, { passive: true });
        window.addEventListener('pointerdown', onPointer, { passive: true });
        document.addEventListener('visibilitychange', onVisibility);
        if (reduceMQ && reduceMQ.addEventListener) reduceMQ.addEventListener('change', onReduceChange);
    }

    function unmount() {
        if (!mounted) return;
        mounted = false;
        window.removeEventListener('resize', onResize);
        window.removeEventListener('pointermove', onPointer);
        window.removeEventListener('pointerdown', onPointer);
        document.removeEventListener('visibilitychange', onVisibility);
        if (reduceMQ && reduceMQ.removeEventListener) reduceMQ.removeEventListener('change', onReduceChange);
        resetParallax();
        if (el && el.parentNode) el.parentNode.removeChild(el);
        el = pan = band = img = parRoom = parBeam = parLace = null;
        ROOT.removeAttribute('data-pbs-step');
    }

    // Geser ke langkah. opts.instant = tanpa animasi (mis. saat memulihkan state).
    function go(next, opts) {
        if (!next || !STOPS.hasOwnProperty(next)) return;
        var changed = next !== step;
        step = next;
        if (!mounted) return; // diingat; diterapkan saat mount
        ROOT.setAttribute('data-pbs-step', step);
        if (changed || (opts && opts.instant)) apply(!(opts && opts.instant));
    }

    function setStops(map) {
        for (var key in map) { if (map.hasOwnProperty(key) && typeof map[key] === 'number') STOPS[key] = map[key]; }
        if (mounted) apply(false);
    }

    document.addEventListener('pb:step', function (e) {
        go(e && e.detail && e.detail.step);
    });

    NS.scene = {
        go: go,
        mount: mount,
        unmount: unmount,
        setStops: setStops,
        get step() { return step; },
        get mounted() { return mounted; },
        offsets: function () { return mounted ? offsets() : null; },
        stops: STOPS
    };

    // Pasang sekarang kalau tema sudah solace; ikuti juga kalau atribut tema berubah.
    function boot() {
        mount();
        if (window.MutationObserver) {
            new MutationObserver(function () {
                if (ROOT.getAttribute('data-pb-theme') === THEME_ID) mount(); else unmount();
            }).observe(ROOT, { attributes: true, attributeFilter: ['data-pb-theme'] });
        }
    }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
    else boot();
})();
