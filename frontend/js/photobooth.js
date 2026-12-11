// --- Photo Strip & Animated GIF Engine ---
// Semua teks acara, warna canvas, dan font datang dari tema aktif (js/photobooth-themes.js).
document.addEventListener('DOMContentLoaded', () => {
    const theme = window.PB_THEME;
    if (!theme) {
        throw new Error('[photobooth] photobooth-themes.js belum dimuat.');
    }
    const brand = theme.brand;
    const out = theme.output;

    // Kait modul tema. Tema menyebut nama global (mis. 'PBSolace.print') dan mesin
    // memakainya kalau ada, tanpa tahu nama temanya. Modul yang gagal dimuat = fitur
    // itu dilewati, photobooth tetap jalan.
    function resolveGlobal(path) {
        if (!path) return null;
        return path.split('.').reduce((obj, key) => (obj == null ? null : obj[key]), window);
    }
    function externalRenderer(name) {
        const reg = window.PB_RENDERERS;
        return (reg && typeof reg[name] === 'function') ? reg[name] : null;
    }
    // Langkah alur untuk panggung latar: 'welcome' | 'camera' | 'printing' | 'result'.
    // Peristiwa sesi foto untuk modul tema (mis. kamera tua yang 'memotret'):
    // 'pose' {pose,total} -> 'tick' {n} ... -> 'shutter' {pose,total} -> 'review'
    // -> 'retake' | 'advance'. Juga 'cancel' saat sesi dibatalkan.
    function emitCapture(phase, detail) {
        try { document.dispatchEvent(new CustomEvent('pb:capture', { detail: Object.assign({ phase }, detail || {}) })); } catch (e) { /* abaikan */ }
    }
    function emitStep(step) {
        try { document.dispatchEvent(new CustomEvent('pb:step', { detail: { step } })); } catch (e) { /* abaikan */ }
    }
    function renderEnv() {
        return {
            brand,
            theme,
            fonts: out.fonts,
            canvasFont,
            date: theme.eventDate ? new Date(`${theme.eventDate}T12:00:00`) : new Date()
        };
    }

    // Font canvas per peran ('display' | 'sans' | 'mono'). Tema boleh memaksa bobot,
    // misalnya font yang hanya punya bobot 400.
    function canvasFont(role, weight, px) {
        const w = (out.weights && out.weights[role]) || weight;
        return `${w} ${px}px ${out.fonts[role]}`;
    }

    // Tanggal di foto: tanggal acara kalau tema menetapkannya, selain itu hari ini.
    function eventDateLabel() {
        const date = theme.eventDate ? new Date(`${theme.eventDate}T12:00:00`) : new Date();
        return new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'short', year: 'numeric' }).format(date).toUpperCase();
    }

    function dateLine(dateStr) {
        return `${dateStr} • ${brand.city}`;
    }

    // Bingkai tema, diindeks dengan id kartu tata letak (data-layout).
    const framesById = {};
    theme.frames.forEach(f => { framesById[f.id] = f; });

    // Font canvas ditunggu sebelum render pertama (maks. 1,5 dtk). Tanpa ini, strip
    // pertama setelah halaman dibuka bisa tergambar dengan font cadangan.
    const fontsReady = Promise.race([
        Promise.all((theme.fontsLoad || []).map(f => document.fonts.load(f).catch(() => null))
            .concat([Promise.resolve(resolveGlobal(theme.readyGlobal)).catch(() => null)])),
        new Promise(resolve => setTimeout(resolve, 2000))
    ]);

    // Muat PNG bingkai lebih awal. Gambar yang gagal dimuat diabaikan: renderFromSpec
    // lalu memakai fallbackShapes, jadi foto tetap utuh walau polos.
    const ASSET_BASE = theme.css.replace(/theme\.css$/, '');
    const frameImages = {};
    theme.frames.forEach(f => {
        ['underlay', 'overlay'].forEach(layer => {
            if (!f[layer]) return;
            const img = new Image();
            img.src = ASSET_BASE + f[layer];
            img.onerror = () => console.warn(`[photobooth] Gagal memuat ${layer} bingkai ${f.id}: ${img.src}`);
            frameImages[`${f.id}:${layer}`] = img;
        });
    });

    function frameImage(frame, layer) {
        const img = frameImages[`${frame.id}:${layer}`];
        return (img && img.complete && img.naturalWidth > 0) ? img : null;
    }

    // Teks dan elemen bersyarat di markup
    // Nilai string kosong di tema = elemen itu tidak dipakai tema ini, jadi dihapus.
    document.querySelectorAll('[data-pb-text]').forEach(el => {
        const value = brand[el.getAttribute('data-pb-text')];
        if (value === '') el.remove();
        else if (typeof value === 'string') el.textContent = value;
    });
    document.querySelectorAll('[data-pb-placeholder]').forEach(el => {
        const value = brand[el.getAttribute('data-pb-placeholder')];
        if (typeof value === 'string') el.setAttribute('placeholder', value);
    });
    document.querySelectorAll('[data-pb-show]').forEach(el => {
        if (!theme.ui[el.getAttribute('data-pb-show')]) el.remove();
    });

    // Stages & Layouts
    const welcomeStage = document.getElementById('welcome-stage');
    const cameraStage = document.getElementById('camera-stage');
    // Tata letak yang tidak dipakai tema dibuang dari markup.
    document.querySelectorAll('.layout-card').forEach(card => {
        if (!framesById[card.getAttribute('data-layout')]) card.remove();
    });
    const layoutCards = document.querySelectorAll('.layout-card');
    // Jumlah kolom kartu mengikuti jumlah tata letak tema (tidak ada kolom kosong).
    const layoutGrid = layoutCards[0] && layoutCards[0].parentElement;
    if (layoutGrid && layoutCards.length < 4) {
        layoutGrid.classList.remove('sm:grid-cols-4');
        layoutGrid.classList.add(`sm:grid-cols-${layoutCards.length}`);
    }
    const btnStartSession = document.getElementById('btn-start-session');
    const btnCancelSession = document.getElementById('btn-cancel-session');

    // Camera & Viewfinder Elements
    const previewVideo = document.getElementById('preview-video');
    const video = document.getElementById('video-stream');
    const poseIndicatorText = document.getElementById('pose-indicator-text');
    const centerCountdown = document.getElementById('center-countdown');
    const countdownNumber = document.getElementById('countdown-number');
    const cameraFlash = document.getElementById('camera-flash');
    const poseDotsContainer = document.getElementById('pose-dots-container');

    // Retake Elements
    const retakeQuotaBadge = document.getElementById('retake-quota-badge');
    const retakeCountText = document.getElementById('retake-count-text');
    const poseReviewOverlay = document.getElementById('pose-review-overlay');
    const poseReviewThumb = document.getElementById('pose-review-thumb');
    const poseReviewTitle = document.getElementById('pose-review-title');
    const poseReviewTimerText = document.getElementById('pose-review-timer-text');
    const btnRetakePose = document.getElementById('btn-retake-pose');
    const retakeQuotaBtnText = document.getElementById('retake-quota-btn-text');
    const btnNextPose = document.getElementById('btn-next-pose');

    // Camera & Mirror Controls
    const cameraDeviceSelect = document.getElementById('camera-device-select');
    const btnToggleMirrorWelcome = document.getElementById('btn-toggle-mirror-welcome');
    const btnSwitchCamWelcome = document.getElementById('btn-switch-cam-welcome');
    const btnToggleMirror = document.getElementById('btn-toggle-mirror');
    const btnSwitchCam = document.getElementById('btn-switch-cam');
    const timer3sBtn = document.getElementById('timer-3s');
    const timer5sBtn = document.getElementById('timer-5s');

    // Result Modal & Dispenser Elements
    const resultModal = document.getElementById('result-modal');
    const canvasPhotostripWrapper = document.getElementById('canvas-photostrip-wrapper');
    const gifPreviewWrapper = document.getElementById('gif-preview-wrapper');
    const resultStripImg = document.getElementById('result-strip-img');
    const resultGifImg = document.getElementById('result-gif-img');
    const tabShowStrip = document.getElementById('tab-show-strip');
    const tabShowGif = document.getElementById('tab-show-gif');
    const qrCodeContainer = document.getElementById('qr-code-container');
    const btnDownloadStrip = document.getElementById('btn-download-strip');
    const btnDownloadGif = document.getElementById('btn-download-gif');
    const btnRetake = document.getElementById('btn-retake');
    const btnCloseModal = document.getElementById('btn-close-modal');
    const autoResetTimerEl = document.getElementById('auto-reset-timer');
    const autoResetPill = document.getElementById('auto-reset-pill');
    const modalCustomCaption = document.getElementById('modal-custom-caption');
    const qrStatus = document.getElementById('qr-status');
    const qrStatusText = document.getElementById('qr-status-text');
    const btnQrRetry = document.getElementById('btn-qr-retry');

    // Kamera gagal / terputus (audit PB-06)
    const cameraErrorPanel = document.getElementById('camera-error-panel');
    const cameraErrorTitle = document.getElementById('camera-error-title');
    const cameraErrorHint = document.getElementById('camera-error-hint');
    const btnCameraRetry = document.getElementById('btn-camera-retry');
    const btnStartLabel = document.getElementById('btn-start-label');
    const cameraLiveDot = document.getElementById('camera-live-dot');

    // Layar hasil kembali ke awal setelah sekian detik tanpa sentuhan (audit PB-09).
    const AUTO_RESET_SECONDS = 60;
    // Upload yang menggantung dianggap gagal supaya tombol "Coba lagi" muncul (audit PB-01).
    const UPLOAD_TIMEOUT_MS = 20000;

    // Filter pratinjau langsung dari modul tema, supaya tamu melihat nuansa hasil
    // sejak di depan kamera. Berkas foto tetap mentah; filter final digambar di canvas.
    const livePreviewFilter = resolveGlobal(theme.ui.previewFilterGlobal);
    if (typeof livePreviewFilter === 'string') {
        [previewVideo, video].forEach(v => { if (v) v.style.filter = livePreviewFilter; });
    }
    emitStep('welcome');

    // State Variables
    let currentStream = null;
    let isMirrored = true;
    let currentFacingMode = 'user';
    const initialCard = document.querySelector('.layout-card.layout-card-active') || layoutCards[0];
    if (initialCard) initialCard.classList.add('layout-card-active');
    let selectedLayout = initialCard ? initialCard.getAttribute('data-layout') : theme.frames[0].id;
    let targetPoses = framesById[selectedLayout].poses;
    let timerDuration = 3;
    // Jatah retake per pose dari tema; null = tanpa batas (tamu diberi kepercayaan).
    const RETAKE_LIMIT = (theme.retakeLimit === undefined) ? 2 : theme.retakeLimit;
    const retakeUnlimited = RETAKE_LIMIT === null;
    let remainingRetakes = retakeUnlimited ? Infinity : RETAKE_LIMIT;
    updateRetakeQuotaUI();
    let isSessionRunning = false;
    let capturedPoses = []; // Array of snapshot canvases
    let countdownInterval = null;
    let reviewInterval = null;
    let reviewResolver = null;
    let autoResetInterval = null;
    let qrCodeInstance = null;
    let cameraReady = false;
    let sessionStartTimer = null;
    // Naik setiap kali layar hasil dibuka atau ditutup. Jawaban upload dari sesi
    // sebelumnya diabaikan supaya QR rombongan lama tidak muncul di layar rombongan baru.
    let deliverySeq = 0;
    let pendingUpload = null; // { seq, body } untuk tombol "Coba lagi"
    let qrState = null;       // 'pending' | 'ready' | 'failed' untuk sesi deliverySeq
    let deliveredGif = null;  // GIF sesi ini kalau sudah jadi sebelum layar hasil tampil

    // --- 1. Web Audio API Physical Sound Synthesizer ---
    const audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    
    function playBeep(freq = 880, duration = 0.1) {
        if (audioCtx.state === 'suspended') audioCtx.resume();
        const osc = audioCtx.createOscillator();
        const gain = audioCtx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, audioCtx.currentTime);
        gain.gain.setValueAtTime(0.2, audioCtx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + duration);
        osc.connect(gain);
        gain.connect(audioCtx.destination);
        osc.start();
        osc.stop(audioCtx.currentTime + duration);
    }

    function playShutterSound() {
        if (audioCtx.state === 'suspended') audioCtx.resume();
        const bufferSize = audioCtx.sampleRate * 0.09;
        const buffer = audioCtx.createBuffer(1, bufferSize, audioCtx.sampleRate);
        const data = buffer.getChannelData(0);
        for (let i = 0; i < bufferSize; i++) {
            data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (bufferSize * 0.25));
        }
        const noise = audioCtx.createBufferSource();
        noise.buffer = buffer;
        const filter = audioCtx.createBiquadFilter();
        filter.type = 'bandpass';
        filter.frequency.value = 1400;
        noise.connect(filter);
        filter.connect(audioCtx.destination);
        noise.start();
    }

    function playPrinterSound() {
        if (audioCtx.state === 'suspended') audioCtx.resume();
        const bufferSize = audioCtx.sampleRate * 0.6;
        const buffer = audioCtx.createBuffer(1, bufferSize, audioCtx.sampleRate);
        const data = buffer.getChannelData(0);
        for (let i = 0; i < bufferSize; i++) {
            data[i] = ((Math.random() * 2 - 1) * 0.3) * (1 - i / bufferSize);
        }
        const noise = audioCtx.createBufferSource();
        noise.buffer = buffer;
        const filter = audioCtx.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.value = 800;
        noise.connect(filter);
        filter.connect(audioCtx.destination);
        noise.start();
    }

    // --- 2. Layout Selection Handling ---
    layoutCards.forEach(card => {
        card.addEventListener('click', () => {
            layoutCards.forEach(c => c.classList.remove('layout-card-active'));
            card.classList.add('layout-card-active');
            selectedLayout = card.getAttribute('data-layout');
            targetPoses = framesById[selectedLayout].poses;
        });
    });

    // Timer Selector Buttons (on Welcome Stage)
    const TIMER_ON = "flex-1 py-2 px-3 text-xs font-display font-extrabold rounded-2xl bg-pb-ink text-white border-2 border-pb-ink shadow-pb-sm transition-all cursor-pointer flex items-center justify-center gap-1.5";
    const TIMER_OFF = "flex-1 py-2 px-3 text-xs font-display font-extrabold rounded-2xl bg-pb-surface text-pb-ink border-2 border-pb-ink hover:bg-white transition-all cursor-pointer flex items-center justify-center gap-1.5";

    function selectTimer(seconds) {
        timerDuration = seconds;
        [[timer3sBtn, 3], [timer5sBtn, 5]].forEach(([btn, s]) => {
            if (!btn) return;
            btn.className = (s === seconds) ? TIMER_ON : TIMER_OFF;
            btn.setAttribute('aria-pressed', String(s === seconds));
        });
    }

    if (timer3sBtn) timer3sBtn.addEventListener('click', () => selectTimer(3));
    if (timer5sBtn) timer5sBtn.addEventListener('click', () => selectTimer(5));

    // Camera Controls (Mirror & Switch)
    function applyMirrorState() {
        if (previewVideo) previewVideo.classList.toggle('-scale-x-100', isMirrored);
        if (video) video.classList.toggle('-scale-x-100', isMirrored);
    }

    function toggleMirror() {
        isMirrored = !isMirrored;
        applyMirrorState();
    }

    let availableVideoDevices = [];
    let currentDeviceIndex = 0;

    async function refreshVideoDevices() {
        try {
            const devices = await navigator.mediaDevices.enumerateDevices();
            availableVideoDevices = devices.filter(d => d.kind === 'videoinput');

            if (cameraDeviceSelect) {
                cameraDeviceSelect.innerHTML = '';
                if (availableVideoDevices.length === 0) {
                    const opt = document.createElement('option');
                    opt.value = '';
                    opt.text = 'Kamera Default';
                    cameraDeviceSelect.appendChild(opt);
                } else {
                    availableVideoDevices.forEach((dev, idx) => {
                        const opt = document.createElement('option');
                        opt.value = dev.deviceId;
                        opt.text = dev.label || `Kamera ${idx + 1}`;
                        if (currentStream && currentStream.getVideoTracks()[0]) {
                            const currentTrack = currentStream.getVideoTracks()[0];
                            if (currentTrack.getSettings().deviceId === dev.deviceId) {
                                opt.selected = true;
                            }
                        }
                        cameraDeviceSelect.appendChild(opt);
                    });
                }
            }
        } catch (e) {
            availableVideoDevices = [];
        }
    }

    if (cameraDeviceSelect) {
        cameraDeviceSelect.addEventListener('change', async (e) => {
            const selectedDeviceId = e.target.value;
            if (selectedDeviceId) {
                await startCameraWithDeviceId(selectedDeviceId);
            }
        });
    }

    async function switchCamera() {
        await refreshVideoDevices();
        if (availableVideoDevices.length > 1) {
            currentDeviceIndex = (currentDeviceIndex + 1) % availableVideoDevices.length;
            const targetDevice = availableVideoDevices[currentDeviceIndex];
            await startCameraWithDeviceId(targetDevice.deviceId);
            if (cameraDeviceSelect) cameraDeviceSelect.value = targetDevice.deviceId;
        } else {
            currentFacingMode = currentFacingMode === 'user' ? 'environment' : 'user';
            isMirrored = (currentFacingMode === 'user');
            applyMirrorState();
            await startCamera();
        }
    }

    if (btnToggleMirrorWelcome) btnToggleMirrorWelcome.addEventListener('click', toggleMirror);
    if (btnToggleMirror) btnToggleMirror.addEventListener('click', toggleMirror);
    if (btnSwitchCamWelcome) btnSwitchCamWelcome.addEventListener('click', switchCamera);
    if (btnSwitchCam) btnSwitchCam.addEventListener('click', switchCamera);

    // --- Status kamera (audit PB-06) ---
    // "Mulai Foto" terkunci sampai kamera benar-benar mengirim gambar. Kalau kamera
    // ditolak, tidak ada, atau tercabut, penyebabnya tampil di tempat kamera dengan
    // tombol "Coba lagi", dan sesi yang sedang jalan dihentikan supaya tidak memotret
    // layar hitam.
    const FIRST_FRAME_TIMEOUT_MS = 10000;

    function cameraErrorText(err) {
        const name = (err && err.name) || '';
        switch (name) {
            case 'ended':
                return ['Kamera terputus', 'Periksa kabel atau sambungan kamera, lalu tekan Coba lagi.'];
            case 'NotAllowedError':
            case 'PermissionDeniedError':
            case 'SecurityError':
                return ['Izin kamera ditolak', 'Operator: izinkan kamera untuk situs ini lewat ikon kamera di bilah alamat browser, lalu tekan Coba lagi.'];
            case 'NotFoundError':
            case 'DevicesNotFoundError':
            case 'OverconstrainedError':
                return ['Kamera tidak terdeteksi', 'Pastikan kamera tersambung ke perangkat ini, lalu tekan Coba lagi.'];
            case 'NotReadableError':
            case 'TrackStartError':
                return ['Kamera sedang dipakai aplikasi lain', 'Tutup aplikasi lain yang memakai kamera, lalu tekan Coba lagi.'];
            case 'no-frames':
                return ['Kamera tidak mengirim gambar', 'Cabut lalu pasang lagi kamera, atau pilih kamera lain, lalu tekan Coba lagi.'];
            default:
                return ['Kamera tidak bisa dibuka', 'Tekan Coba lagi. Kalau masih gagal, muat ulang halaman.'];
        }
    }

    function setCameraReady(ready, label) {
        cameraReady = ready;
        if (btnStartSession) btnStartSession.disabled = !ready;
        if (btnStartLabel) btnStartLabel.textContent = label || (ready ? 'Mulai Foto' : 'Menyiapkan kamera...');
        if (cameraLiveDot) {
            cameraLiveDot.classList.toggle('bg-emerald-500', ready);
            cameraLiveDot.classList.toggle('animate-pulse', ready);
            cameraLiveDot.classList.toggle('bg-slate-400', !ready);
        }
    }

    function showCameraError(err) {
        setCameraReady(false, 'Kamera belum siap');
        const [title, hint] = cameraErrorText(err);
        if (cameraErrorTitle) cameraErrorTitle.textContent = title;
        if (cameraErrorHint) cameraErrorHint.textContent = hint;
        if (cameraErrorPanel) cameraErrorPanel.classList.remove('hidden');
        // Dropdown jangan tertahan di "Memuat Kamera...".
        if (cameraDeviceSelect && cameraDeviceSelect.options.length <= 1 && !cameraDeviceSelect.value) {
            cameraDeviceSelect.innerHTML = '<option value="">Kamera tidak tersedia</option>';
        }
    }

    function hideCameraError() {
        if (cameraErrorPanel) cameraErrorPanel.classList.add('hidden');
    }

    // Kamera dianggap siap setelah frame pertama sampai di elemen video, bukan
    // sekadar getUserMedia berhasil.
    function watchFirstFrame(stream) {
        const els = [previewVideo, video].filter(Boolean);
        let done = false;
        const onData = () => {
            if (done || stream !== currentStream) return;
            done = true;
            clearTimeout(timer);
            hideCameraError();
            setCameraReady(true);
        };
        const timer = setTimeout(() => {
            if (!done && stream === currentStream) showCameraError({ name: 'no-frames' });
        }, FIRST_FRAME_TIMEOUT_MS);
        els.forEach(el => el.addEventListener('loadeddata', onData, { once: true }));
        if (els.some(el => el.readyState >= 2)) onData();
    }

    function onCameraLost(stream) {
        if (stream !== currentStream) return; // stream lama yang sengaja dihentikan
        currentStream = null;
        if (isSessionRunning || !cameraStage.classList.contains('hidden')) returnToWelcomeStage();
        showCameraError({ name: 'ended' });
    }

    function attachStream(stream) {
        currentStream = stream;
        if (previewVideo) previewVideo.srcObject = stream;
        if (video) video.srcObject = stream;
        const track = stream.getVideoTracks()[0];
        if (track) track.addEventListener('ended', () => onCameraLost(stream));
        watchFirstFrame(stream);
    }

    function stopCurrentStream() {
        setCameraReady(false);
        if (currentStream) {
            const old = currentStream;
            currentStream = null;
            old.getTracks().forEach(track => track.stop());
        }
    }

    if (btnCameraRetry) {
        btnCameraRetry.addEventListener('click', () => {
            hideCameraError();
            startCamera();
        });
    }

    async function startCameraWithDeviceId(deviceId) {
        stopCurrentStream();
        try {
            const constraints = {
                video: {
                    deviceId: { exact: deviceId },
                    width: { ideal: 1920 },
                    height: { ideal: 1080 }
                },
                audio: false
            };
            attachStream(await navigator.mediaDevices.getUserMedia(constraints));

            const activeTrack = currentStream.getVideoTracks()[0];
            const label = (activeTrack && activeTrack.label) ? activeTrack.label.toLowerCase() : '';
            if (label.includes('back') || label.includes('rear') || label.includes('environment')) {
                isMirrored = false;
            } else if (label.includes('iphone')) {
                isMirrored = false;
            } else {
                isMirrored = true;
            }
            applyMirrorState();
        } catch (err) {
            console.warn("Device switch fallback:", err);
            await startCamera();
        }
    }

    async function startCamera() {
        stopCurrentStream();
        if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
            // Halaman dibuka lewat http biasa (bukan https/localhost): browser menyembunyikan kamera.
            showCameraError({ name: 'SecurityError' });
            return;
        }
        try {
            const constraints = {
                video: {
                    facingMode: currentFacingMode,
                    width: { ideal: 1920 },
                    height: { ideal: 1080 }
                },
                audio: false
            };
            attachStream(await navigator.mediaDevices.getUserMedia(constraints));
            applyMirrorState();
            await refreshVideoDevices();
        } catch (err) {
            console.warn("Camera access error:", err);
            showCameraError(err);
        }
    }

    // --- 3. Stage Navigation & Burst Capture Loop ---
    btnStartSession.addEventListener('click', () => {
        // Tombol sudah terkunci saat kamera belum siap; ini pengaman kalau dipanggil lewat kode.
        if (!cameraReady || !currentStream || !currentStream.active) return;
        welcomeStage.classList.add('hidden');
        cameraStage.classList.remove('hidden');
        emitStep('camera');
        renderPoseDots();
        sessionStartTimer = setTimeout(() => {
            sessionStartTimer = null;
            runMultiPoseCaptureSequence();
        }, 600);
    });

    btnCancelSession.addEventListener('click', returnToWelcomeStage);

    function returnToWelcomeStage() {
        isSessionRunning = false;
        // Batal atau kamera terputus di jeda 600 ms sebelum sesi mulai: jangan sampai
        // sesi tetap jalan di belakang layar sambutan.
        if (sessionStartTimer) { clearTimeout(sessionStartTimer); sessionStartTimer = null; }
        if (countdownInterval) { clearInterval(countdownInterval); countdownInterval = null; }
        if (reviewInterval) { clearInterval(reviewInterval); reviewInterval = null; }
        if (reviewResolver) { reviewResolver('cancel'); reviewResolver = null; }

        if (centerCountdown) centerCountdown.classList.add('hidden');
        if (poseReviewOverlay) poseReviewOverlay.classList.add('hidden');

        cameraStage.classList.add('hidden');
        welcomeStage.classList.remove('hidden');
        emitCapture('cancel');
        emitStep('welcome');
        // Pesan rombongan sebelumnya tidak boleh terbawa ke rombongan berikutnya (audit PB-03).
        if (modalCustomCaption) modalCustomCaption.value = '';
        remainingRetakes = retakeUnlimited ? Infinity : RETAKE_LIMIT;
        updateRetakeQuotaUI();
    }

    function renderPoseDots() {
        poseDotsContainer.innerHTML = '';
        for (let i = 0; i < targetPoses; i++) {
            const dot = document.createElement('span');
            dot.id = `dot-pose-${i}`;
            dot.className = "w-7 h-2.5 rounded-full bg-pb-bg-dim border border-pb-ink/30 transition-all";
            poseDotsContainer.appendChild(dot);
        }
    }

    function updatePoseDot(index, state) {
        const dot = document.getElementById(`dot-pose-${index}`);
        if (!dot) return;
        if (state === 'active') {
            dot.className = "w-9 h-2.5 rounded-full bg-pb-primary shadow-pb-sm transition-all border-2 border-pb-ink";
        } else if (state === 'done') {
            dot.className = "w-7 h-2.5 rounded-full bg-pb-ink shadow-pb-sm transition-all border-2 border-pb-ink";
        }
    }

    function updateRetakeQuotaUI() {
        if (retakeUnlimited) {
            // Tanpa jatah: lencana hitungan dan angka di tombol tidak relevan.
            if (retakeQuotaBadge) retakeQuotaBadge.classList.add('hidden');
            const quotaWrap = retakeQuotaBtnText && retakeQuotaBtnText.closest('[data-pb-retake-quota]');
            if (quotaWrap) quotaWrap.classList.add('hidden');
            if (btnRetakePose) {
                btnRetakePose.disabled = false;
                btnRetakePose.classList.remove('opacity-40', 'cursor-not-allowed');
            }
            return;
        }
        if (retakeCountText) retakeCountText.innerText = `${remainingRetakes}x`;
        if (retakeQuotaBtnText) retakeQuotaBtnText.innerText = `${remainingRetakes}x`;
        if (btnRetakePose) {
            btnRetakePose.disabled = (remainingRetakes <= 0);
            if (remainingRetakes <= 0) {
                btnRetakePose.classList.add('opacity-40', 'cursor-not-allowed');
            } else {
                btnRetakePose.classList.remove('opacity-40', 'cursor-not-allowed');
            }
        }
    }

    function showPoseReview(poseIndex, frameCanvas) {
        return new Promise(resolve => {
            if (reviewInterval) clearInterval(reviewInterval);
            reviewResolver = resolve;

            if (poseReviewThumb) {
                poseReviewThumb.src = frameCanvas.toDataURL('image/jpeg', 0.85);
            }
            if (poseReviewTitle) {
                poseReviewTitle.innerText = `Pose ${poseIndex + 1} Tersimpan`;
            }
            updateRetakeQuotaUI();

            if (poseReviewOverlay) {
                poseReviewOverlay.classList.remove('hidden');
            }

            let reviewRemainingMs = 3500;
            if (poseReviewTimerText) {
                poseReviewTimerText.innerText = `Lanjut otomatis (${(reviewRemainingMs / 1000).toFixed(1)}s)`;
            }

            reviewInterval = setInterval(() => {
                reviewRemainingMs -= 100;
                if (poseReviewTimerText) {
                    poseReviewTimerText.innerText = `Lanjut otomatis (${Math.max(0, reviewRemainingMs / 1000).toFixed(1)}s)`;
                }

                if (reviewRemainingMs <= 0) {
                    clearInterval(reviewInterval);
                    reviewInterval = null;
                    if (poseReviewOverlay) poseReviewOverlay.classList.add('hidden');
                    reviewResolver = null;
                    resolve('proceed');
                }
            }, 100);
        });
    }

    if (btnRetakePose) {
        btnRetakePose.addEventListener('click', () => {
            if (remainingRetakes > 0 && reviewResolver) {
                if (reviewInterval) clearInterval(reviewInterval);
                reviewInterval = null;
                if (poseReviewOverlay) poseReviewOverlay.classList.add('hidden');
                const resolver = reviewResolver;
                reviewResolver = null;
                resolver('retake');
            }
        });
    }

    if (btnNextPose) {
        btnNextPose.addEventListener('click', () => {
            if (reviewResolver) {
                if (reviewInterval) clearInterval(reviewInterval);
                reviewInterval = null;
                if (poseReviewOverlay) poseReviewOverlay.classList.add('hidden');
                const resolver = reviewResolver;
                reviewResolver = null;
                resolver('proceed');
            }
        });
    }

    async function runMultiPoseCaptureSequence() {
        if (isSessionRunning) return;
        isSessionRunning = true;
        capturedPoses = [];

        for (let i = 0; i < targetPoses; i++) {
            let currentPoseIndex = i;
            let poseAccepted = false;
            
            // Jatah retake 2x per ronde pose (restart setiap pose baru)
            remainingRetakes = retakeUnlimited ? Infinity : RETAKE_LIMIT;
            updateRetakeQuotaUI();

            while (!poseAccepted && isSessionRunning) {
                poseIndicatorText.innerText = `Pose ${currentPoseIndex + 1} dari ${targetPoses}`;
                updatePoseDot(currentPoseIndex, 'active');

                // 1. Center Floating Non-Intrusive Countdown (VIEWFINDER 100% CLEAR)
                emitCapture('pose', { pose: currentPoseIndex, total: targetPoses });
                const countdownSuccess = await runCenterCountdown(timerDuration);
                if (!countdownSuccess || !isSessionRunning) return;

                // 2. Flash & Mechanical Shutter
                emitCapture('shutter', { pose: currentPoseIndex, total: targetPoses });
                triggerFlash();
                playShutterSound();
                const poseCanvas = captureSingleFrame();
                capturedPoses.push(poseCanvas);
                updatePoseDot(currentPoseIndex, 'done');

                // 3. Per-Pose Review Overlay (3.5s review with retake quota)
                emitCapture('review', { pose: currentPoseIndex, total: targetPoses });
                const reviewAction = await showPoseReview(currentPoseIndex, poseCanvas);
                emitCapture(reviewAction === 'retake' ? 'retake' : 'advance', { pose: currentPoseIndex, total: targetPoses });

                if (reviewAction === 'retake') {
                    remainingRetakes--;
                    updateRetakeQuotaUI();
                    capturedPoses.pop(); // Discard the retaken pose
                    poseAccepted = false;
                    updatePoseDot(currentPoseIndex, 'active');
                    await new Promise(r => setTimeout(r, 400));
                } else if (reviewAction === 'proceed') {
                    poseAccepted = true;
                    if (i < targetPoses - 1) {
                        await new Promise(r => setTimeout(r, 600));
                    }
                } else {
                    // Session canceled
                    return;
                }
            }
        }

        if (!isSessionRunning) return;

        poseIndicatorText.innerText = "Merangkai Foto...";
        await new Promise(r => setTimeout(r, 400));

        // 4. Generate Composite Strip & Animated GIF
        await processAndDeliverOutputs();

        isSessionRunning = false;
    }

    function runCenterCountdown(seconds) {
        return new Promise(resolve => {
            if (countdownInterval) clearInterval(countdownInterval);
            if (!centerCountdown || !countdownNumber) {
                resolve(true);
                return;
            }

            centerCountdown.classList.remove('hidden');
            let remaining = seconds;
            countdownNumber.innerText = remaining;
            emitCapture('tick', { n: remaining });
            playBeep(660, 0.1);

            countdownInterval = setInterval(() => {
                remaining--;
                if (!isSessionRunning) {
                    clearInterval(countdownInterval);
                    countdownInterval = null;
                    centerCountdown.classList.add('hidden');
                    resolve(false);
                    return;
                }

                if (remaining > 0) {
                    countdownNumber.innerText = remaining;
                    emitCapture('tick', { n: remaining });
                    const badge = countdownNumber.parentElement;
                    if (badge) {
                        badge.classList.remove('animate-bounce');
                        void badge.offsetWidth;
                        badge.classList.add('animate-bounce');
                    }
                    playBeep(660, 0.1);
                } else {
                    clearInterval(countdownInterval);
                    countdownInterval = null;
                    centerCountdown.classList.add('hidden');
                    playBeep(1200, 0.2);
                    resolve(true);
                }
            }, 1000);
        });
    }

    function triggerFlash() {
        cameraFlash.classList.remove('hidden');
        cameraFlash.classList.add('flash-animation');
        setTimeout(() => {
            cameraFlash.classList.remove('flash-animation');
            cameraFlash.classList.add('hidden');
        }, 350);
    }

    // Initialize Camera immediately on Landing Page
    startCamera();

    function captureSingleFrame() {
        const frameCanvas = document.createElement('canvas');
        const vW = video.videoWidth || 1280;
        const vH = video.videoHeight || 960;
        
        // Exact 4:3 Ratio for Crisp Portrait Slots (960x720)
        const targetW = 960;
        const targetH = 720;
        frameCanvas.width = targetW;
        frameCanvas.height = targetH;
        const ctx = frameCanvas.getContext('2d');

        let srcX = 0, srcY = 0, srcW = vW, srcH = vH;
        const videoRatio = vW / vH;
        const targetRatio = targetW / targetH;

        if (videoRatio > targetRatio) {
            srcW = vH * targetRatio;
            srcX = (vW - srcW) / 2;
        } else {
            srcH = vW / targetRatio;
            srcY = (vH - srcH) / 2;
        }

        // Pratinjau di layar boleh dicerminkan (seperti cermin), tetapi berkas foto
        // selalu disimpan tidak tercermin supaya tulisan di spanduk dan baju terbaca
        // normal (audit PB-04).
        ctx.drawImage(video, srcX, srcY, srcW, srcH, 0, 0, targetW, targetH);

        return frameCanvas;
    }

    function drawImageCover(ctx, img, dx, dy, dw, dh) {
        const imgW = img.width || img.videoWidth || 960;
        const imgH = img.height || img.videoHeight || 720;
        const imgRatio = imgW / imgH;
        const targetRatio = dw / dh;

        let sx = 0, sy = 0, sw = imgW, sh = imgH;

        if (imgRatio > targetRatio) {
            sw = imgH * targetRatio;
            sx = (imgW - sw) / 2;
        } else {
            sh = imgW / targetRatio;
            sy = (imgH - sh) / 2;
        }

        ctx.drawImage(img, sx, sy, sw, sh, dx, dy, dw, dh);
    }

    // --- 4. Canvas Compositor (warna, font, dan teks dari tema aktif) ---
    function getCustomCaption() {
        return (modalCustomCaption ? modalCustomCaption.value : '').trim();
    }

    // Renderer lama KP45 dipanggil apa adanya supaya hasil KP45 tetap identik.
    const LEGACY_RENDERERS = {
        'kp45-3strip': (ctx, W, H, poses, caption, dateStr) => renderVertical3StripStitch(ctx, W, H, poses, caption, dateStr),
        'kp45-4strip': (ctx, W, H, poses, caption, dateStr) => renderVertical4Strip(ctx, W, H, poses, caption, dateStr),
        'kp45-grid': (ctx, W, H, poses, caption, dateStr) => renderBentoEditorialGrid(ctx, W, H, poses, caption, dateStr),
        'kp45-single': (ctx, W, H, poses, caption, dateStr) => renderSingleWideEditorial(ctx, W, H, poses[0], caption, dateStr)
    };

    function renderCompositeStripCanvas() {
        const frame = framesById[selectedLayout];
        const stripCanvas = document.createElement('canvas');
        const customCaption = getCustomCaption();
        const todayStr = eventDateLabel();

        stripCanvas.width = frame.canvas[0];
        stripCanvas.height = frame.canvas[1];
        const ctx = stripCanvas.getContext('2d');

        const ext = externalRenderer(frame.renderer);
        if (ext) {
            ext(ctx, stripCanvas.width, stripCanvas.height, capturedPoses, customCaption, todayStr, renderEnv());
        } else if (frame.renderer === 'spec') {
            renderFromSpec(ctx, frame, capturedPoses, customCaption, todayStr);
        } else if (LEGACY_RENDERERS[frame.renderer]) {
            LEGACY_RENDERERS[frame.renderer](ctx, stripCanvas.width, stripCanvas.height, capturedPoses, customCaption, todayStr);
        } else {
            throw new Error(`[photobooth] Renderer "${frame.renderer}" tidak dikenal untuk bingkai ${frame.id}`);
        }

        return stripCanvas;
    }

    // Jalur bentuk slot: persegi, atau lengkung (puncak setengah lingkaran) untuk 'arch'.
    function slotPath(ctx, shape, x, y, w, h) {
        ctx.beginPath();
        if (shape === 'arch') {
            const r = w / 2;
            ctx.moveTo(x, y + h);
            ctx.lineTo(x, y + r);
            ctx.arc(x + r, y + r, r, Math.PI, 0);
            ctx.lineTo(x + w, y + h);
            ctx.closePath();
        } else {
            ctx.rect(x, y, w, h);
        }
    }

    function specTextValue(bind, caption, dateStr) {
        switch (bind) {
            case 'caption': return caption;
            case 'date': return dateLine(dateStr);
            case 'title': return brand.mark;
            default: return brand[bind] || '';
        }
    }

    // Bingkai deklaratif dari tema: background -> underlay (atau fallbackShapes) ->
    // foto di slot -> overlay -> teks. Lihat komentar `frames` di photobooth-themes.js.
    function renderFromSpec(ctx, frame, poses, caption, dateStr) {
        const [W, H] = frame.canvas;
        const hasCaption = !!(caption && caption.trim());
        caption = hasCaption ? caption.trim() : '';

        ctx.fillStyle = frame.background || out.paper;
        ctx.fillRect(0, 0, W, H);

        const underlay = frameImage(frame, 'underlay');
        if (underlay) {
            ctx.drawImage(underlay, 0, 0, W, H);
        } else {
            (frame.fallbackShapes || []).forEach(shape => {
                if (shape.type === 'rect') {
                    ctx.fillStyle = shape.fill;
                    ctx.fillRect(shape.x, shape.y, shape.w, shape.h);
                }
            });
        }

        frame.slots.forEach(([x, y, w, h], idx) => {
            const pose = poses[idx];
            if (!pose) return;
            ctx.save();
            slotPath(ctx, frame.slotShape, x, y, w, h);
            ctx.clip();
            drawImageCover(ctx, pose, x, y, w, h);
            ctx.restore();
        });

        const overlay = frameImage(frame, 'overlay');
        if (overlay) {
            ctx.drawImage(overlay, 0, 0, W, H);
        } else {
            // Garis dan bingkai slot digambar di atas foto supaya tidak tertutup.
            (frame.fallbackShapes || []).forEach(shape => {
                if (shape.type === 'line') {
                    ctx.strokeStyle = shape.stroke;
                    ctx.lineWidth = shape.width;
                    ctx.beginPath();
                    ctx.moveTo(shape.x1, shape.y1);
                    ctx.lineTo(shape.x2, shape.y2);
                    ctx.stroke();
                } else if (shape.type === 'slotStroke') {
                    ctx.strokeStyle = shape.stroke;
                    ctx.lineWidth = shape.width;
                    frame.slots.forEach(([x, y, w, h]) => {
                        slotPath(ctx, frame.slotShape, x, y, w, h);
                        ctx.stroke();
                    });
                }
            });
        }

        (frame.texts || []).forEach(t => {
            const value = specTextValue(t.bind, caption, dateStr);
            if (!value) return;
            const y = (!hasCaption && t.yNoCaption != null) ? t.yNoCaption : t.y;
            ctx.save();
            ctx.translate(t.x, y);
            if (t.rotate) ctx.rotate(t.rotate * Math.PI / 180);
            ctx.fillStyle = t.color;
            ctx.font = canvasFont(t.font[0], t.font[1], t.font[2]);
            ctx.textAlign = t.align || 'center';
            ctx.textBaseline = 'middle';
            ctx.letterSpacing = t.letterSpacing || '0px';
            if (t.maxWidth) ctx.fillText(value, 0, 0, t.maxWidth);
            else ctx.fillText(value, 0, 0);
            ctx.restore();
        });
    }

    function renderVertical3StripStitch(ctx, W, H, poses, caption, dateStr) {
        // 1. Pure Crisp White Canvas
        ctx.fillStyle = out.paper;
        ctx.fillRect(0, 0, W, H);

        const sideBarW = 125;
        const centerAreaW = W - (sideBarW * 2); // 1080 - 250 = 830
        const photoMarginX = 35;
        const photoW = centerAreaW - (photoMarginX * 2); // 830 - 70 = 760
        const photoH = Math.round(photoW * 0.75); // 760 * 0.75 = 570 (Exact 4:3 Aspect Ratio)
        const gapY = 16;
        const startY = 24;

        // 2. Draw 3 Photos with 4:3 object-fit cover
        poses.forEach((pose, idx) => {
            if (idx < 3) {
                const posY = startY + idx * (photoH + gapY);
                const posX = sideBarW + photoMarginX;
                drawImageCover(ctx, pose, posX, posY, photoW, photoH);
            }
        });

        // 3. Bottom White Footer Area (Generous breathing room)
        const footerY = startY + 3 * (photoH + gapY);
        if (caption && caption.trim().length > 0) {
            ctx.fillStyle = out.caption;
            ctx.font = canvasFont('display', 800, 36);
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(caption.trim(), W / 2, footerY + 45);

            ctx.fillStyle = out.ink;
            ctx.font = canvasFont('mono', 700, 18);
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(dateLine(dateStr), W / 2, footerY + 85);
        } else {
            ctx.fillStyle = out.ink;
            ctx.font = canvasFont('mono', 700, 20);
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(dateLine(dateStr), W / 2, footerY + 65);
        }

        // 4. Left Crimson Red Column with Rotated Typography (Centered with textBaseline = 'middle')
        ctx.fillStyle = out.band;
        ctx.fillRect(0, 0, sideBarW, H);

        // Left Column: Top Subtitle
        ctx.save();
        ctx.translate(sideBarW / 2, 280);
        ctx.rotate(-Math.PI / 2);
        ctx.fillStyle = out.onBandMuted;
        ctx.font = canvasFont('sans', 700, 16);
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.letterSpacing = '2px';
        ctx.fillText(brand.orgCaps, 0, 0);
        ctx.restore();

        // Left Column: Center Logo (True Mathematical Center)
        ctx.save();
        ctx.translate(sideBarW / 2, H / 2);
        ctx.rotate(-Math.PI / 2);
        ctx.fillStyle = out.onBand;
        ctx.font = canvasFont('display', 900, 68);
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(brand.mark, 0, 0);
        ctx.restore();

        // Left Column: Bottom Subtitle
        ctx.save();
        ctx.translate(sideBarW / 2, H - 280);
        ctx.rotate(-Math.PI / 2);
        ctx.fillStyle = out.onBandMuted;
        ctx.font = canvasFont('sans', 700, 16);
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.letterSpacing = '2px';
        ctx.fillText(brand.orgCaps, 0, 0);
        ctx.restore();

        // 5. Right Crimson Red Column with Rotated Typography
        ctx.fillStyle = out.band;
        ctx.fillRect(W - sideBarW, 0, sideBarW, H);

        // Right Column: Top Subtitle
        ctx.save();
        ctx.translate(W - (sideBarW / 2), 280);
        ctx.rotate(Math.PI / 2);
        ctx.fillStyle = out.onBandMuted;
        ctx.font = canvasFont('sans', 700, 16);
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.letterSpacing = '2px';
        ctx.fillText(brand.orgCaps, 0, 0);
        ctx.restore();

        // Right Column: Center Logo (True Mathematical Center)
        ctx.save();
        ctx.translate(W - (sideBarW / 2), H / 2);
        ctx.rotate(Math.PI / 2);
        ctx.fillStyle = out.onBand;
        ctx.font = canvasFont('display', 900, 68);
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(brand.mark, 0, 0);
        ctx.restore();

        // Right Column: Bottom Subtitle
        ctx.save();
        ctx.translate(W - (sideBarW / 2), H - 280);
        ctx.rotate(Math.PI / 2);
        ctx.fillStyle = out.onBandMuted;
        ctx.font = canvasFont('sans', 700, 16);
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.letterSpacing = '2px';
        ctx.fillText(brand.orgCaps, 0, 0);
        ctx.restore();
    }

    function renderVertical4Strip(ctx, W, H, poses, caption, dateStr) {
        // Pure White Canvas & Harmonized Merdeka Theme
        ctx.fillStyle = out.paper;
        ctx.fillRect(0, 0, W, H);

        const sideBarW = 125;
        const centerAreaW = W - (sideBarW * 2);
        const photoMarginX = 35;
        const photoW = centerAreaW - (photoMarginX * 2); // 760
        const photoH = Math.round(photoW * 0.75); // 570 (True 4:3)
        const gapY = 16;
        const startY = 24;

        poses.forEach((pose, idx) => {
            if (idx < 4) {
                const posY = startY + idx * (photoH + gapY);
                const posX = sideBarW + photoMarginX;
                drawImageCover(ctx, pose, posX, posY, photoW, photoH);
            }
        });

        // Bottom Footer
        const footerY = startY + 4 * (photoH + gapY);
        if (caption && caption.trim().length > 0) {
            ctx.fillStyle = out.caption;
            ctx.font = canvasFont('display', 800, 36);
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(caption.trim(), W / 2, footerY + 45);

            ctx.fillStyle = out.ink;
            ctx.font = canvasFont('mono', 700, 18);
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(dateLine(dateStr), W / 2, footerY + 85);
        } else {
            ctx.fillStyle = out.ink;
            ctx.font = canvasFont('mono', 700, 20);
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(dateLine(dateStr), W / 2, footerY + 65);
        }

        // Left Red Sidebar
        ctx.fillStyle = out.band;
        ctx.fillRect(0, 0, sideBarW, H);

        ctx.save();
        ctx.translate(sideBarW / 2, 340);
        ctx.rotate(-Math.PI / 2);
        ctx.fillStyle = out.onBandMuted;
        ctx.font = canvasFont('sans', 700, 16);
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.letterSpacing = '2px';
        ctx.fillText(brand.orgCaps, 0, 0);
        ctx.restore();

        ctx.save();
        ctx.translate(sideBarW / 2, H / 2);
        ctx.rotate(-Math.PI / 2);
        ctx.fillStyle = out.onBand;
        ctx.font = canvasFont('display', 900, 68);
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(brand.mark, 0, 0);
        ctx.restore();

        ctx.save();
        ctx.translate(sideBarW / 2, H - 340);
        ctx.rotate(-Math.PI / 2);
        ctx.fillStyle = out.onBandMuted;
        ctx.font = canvasFont('sans', 700, 16);
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.letterSpacing = '2px';
        ctx.fillText(brand.orgCaps, 0, 0);
        ctx.restore();

        // Right Red Sidebar
        ctx.fillStyle = out.band;
        ctx.fillRect(W - sideBarW, 0, sideBarW, H);

        ctx.save();
        ctx.translate(W - sideBarW / 2, 340);
        ctx.rotate(Math.PI / 2);
        ctx.fillStyle = out.onBandMuted;
        ctx.font = canvasFont('sans', 700, 16);
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.letterSpacing = '2px';
        ctx.fillText(brand.orgCaps, 0, 0);
        ctx.restore();

        ctx.save();
        ctx.translate(W - sideBarW / 2, H / 2);
        ctx.rotate(Math.PI / 2);
        ctx.fillStyle = out.onBand;
        ctx.font = canvasFont('display', 900, 68);
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(brand.mark, 0, 0);
        ctx.restore();

        ctx.save();
        ctx.translate(W - sideBarW / 2, H - 340);
        ctx.rotate(Math.PI / 2);
        ctx.fillStyle = out.onBandMuted;
        ctx.font = canvasFont('sans', 700, 16);
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.letterSpacing = '2px';
        ctx.fillText(brand.orgCaps, 0, 0);
        ctx.restore();
    }

    function renderBentoEditorialGrid(ctx, W, H, poses, caption, dateStr) {
        // Pure White Canvas & Top Merdeka Red Banner
        ctx.fillStyle = out.paper;
        ctx.fillRect(0, 0, W, H);

        // Top Header Banner
        const bannerH = 130;
        ctx.fillStyle = out.band;
        ctx.fillRect(0, 0, W, bannerH);

        ctx.fillStyle = out.onBand;
        ctx.font = canvasFont('sans', 800, 28);
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillText(brand.orgCaps, 50, bannerH / 2);

        ctx.fillStyle = out.onBand;
        ctx.font = canvasFont('display', 900, 64);
        ctx.textAlign = 'right';
        ctx.textBaseline = 'middle';
        ctx.fillText(brand.mark, W - 50, bannerH / 2);

        // 2x2 Photos in True 4:3 Ratio
        const marginX = 50;
        const gapX = 36;
        const gapY = 24;
        const photoW = Math.round((W - (marginX * 2) - gapX) / 2); // 732px
        const photoH = Math.round(photoW * 0.75); // 549px
        const startY = bannerH + 30;

        poses.forEach((pose, idx) => {
            if (idx < 4) {
                const col = idx % 2;
                const row = Math.floor(idx / 2);
                const pX = marginX + col * (photoW + gapX);
                const pY = startY + row * (photoH + gapY);
                drawImageCover(ctx, pose, pX, pY, photoW, photoH);
            }
        });

        // Bottom Footer
        const footerY = startY + 2 * (photoH + gapY) + 10;
        if (caption && caption.trim().length > 0) {
            ctx.fillStyle = out.caption;
            ctx.font = canvasFont('display', 800, 44);
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(caption.trim(), W / 2, footerY + 45);

            ctx.fillStyle = out.ink;
            ctx.font = canvasFont('mono', 700, 22);
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(dateLine(dateStr), W / 2, footerY + 95);
        } else {
            ctx.fillStyle = out.ink;
            ctx.font = canvasFont('mono', 700, 26);
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(dateLine(dateStr), W / 2, footerY + 65);
        }
    }

    function renderSingleWideEditorial(ctx, W, H, pose, caption, dateStr) {
        // Pure White Canvas & Left/Right Merdeka Red Bars
        ctx.fillStyle = out.paper;
        ctx.fillRect(0, 0, W, H);

        const sideBarW = 90;
        const centerW = W - (sideBarW * 2);
        const photoW = centerW - 60; // 960px
        const photoH = Math.round(photoW * 0.75); // 720px
        const photoX = sideBarW + 30;
        const photoY = 60;

        if (pose) {
            drawImageCover(ctx, pose, photoX, photoY, photoW, photoH);
        }

        // Left Red Sidebar
        ctx.fillStyle = out.band;
        ctx.fillRect(0, 0, sideBarW, H);

        ctx.save();
        ctx.translate(sideBarW / 2, H / 2);
        ctx.rotate(-Math.PI / 2);
        ctx.fillStyle = out.onBand;
        ctx.font = canvasFont('display', 900, 54);
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(brand.mark, 0, 0);
        ctx.restore();

        // Right Red Sidebar
        ctx.fillStyle = out.band;
        ctx.fillRect(W - sideBarW, 0, sideBarW, H);

        ctx.save();
        ctx.translate(W - sideBarW / 2, H / 2);
        ctx.rotate(Math.PI / 2);
        ctx.fillStyle = out.onBand;
        ctx.font = canvasFont('display', 900, 54);
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(brand.mark, 0, 0);
        ctx.restore();

        // Bottom Footer
        const footerY = photoY + photoH + 30;
        if (caption && caption.trim().length > 0) {
            ctx.fillStyle = out.caption;
            ctx.font = canvasFont('display', 800, 42);
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(caption.trim(), W / 2, footerY + 50);

            ctx.fillStyle = out.ink;
            ctx.font = canvasFont('mono', 700, 22);
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(dateLine(dateStr), W / 2, footerY + 100);
        } else {
            ctx.fillStyle = out.ink;
            ctx.font = canvasFont('mono', 700, 26);
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(dateLine(dateStr), W / 2, footerY + 70);
        }
    }

    // --- 5. Animated Looping Framed GIF Generator ---
    function renderFramedGifFrame(poseCanvas, poseIdx, totalPoses, caption, dateStr) {
        const W = 600;
        const H = 720;
        const canvas = document.createElement('canvas');
        canvas.width = W;
        canvas.height = H;
        const ctx = canvas.getContext('2d');

        // Pure Crisp White Base
        ctx.fillStyle = out.paper;
        ctx.fillRect(0, 0, W, H);

        const sideBarW = 40;
        const photoMarginX = 14;
        const photoW = W - (sideBarW * 2) - (photoMarginX * 2); // 492px
        const photoH = Math.round(photoW * 0.75); // 369px (True 4:3)
        const photoX = sideBarW + photoMarginX;
        const photoY = 18;

        drawImageCover(ctx, poseCanvas, photoX, photoY, photoW, photoH);

        // Left Red Sidebar
        ctx.fillStyle = out.band;
        ctx.fillRect(0, 0, sideBarW, H);

        ctx.save();
        ctx.translate(sideBarW / 2, H / 2);
        ctx.rotate(-Math.PI / 2);
        ctx.fillStyle = out.onBand;
        ctx.font = canvasFont('display', 900, 24);
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(brand.mark, 0, 0);
        ctx.restore();

        // Right Red Sidebar
        ctx.fillStyle = out.band;
        ctx.fillRect(W - sideBarW, 0, sideBarW, H);

        ctx.save();
        ctx.translate(W - sideBarW / 2, H / 2);
        ctx.rotate(Math.PI / 2);
        ctx.fillStyle = out.onBand;
        ctx.font = canvasFont('display', 900, 24);
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(brand.mark, 0, 0);
        ctx.restore();

        // Footer Area
        const footerY = photoY + photoH + 16;
        
        // Pose Badge (e.g. "POSE 1/3")
        ctx.fillStyle = out.caption;
        ctx.font = canvasFont('mono', 800, 13);
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(`POSE ${poseIdx + 1}/${totalPoses}`, W / 2, footerY + 12);

        if (caption && caption.trim().length > 0) {
            ctx.fillStyle = out.caption;
            ctx.font = canvasFont('display', 800, 22);
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(caption.trim(), W / 2, footerY + 44);

            ctx.fillStyle = out.ink;
            ctx.font = canvasFont('mono', 700, 13);
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(dateLine(dateStr), W / 2, footerY + 76);
        } else {
            ctx.fillStyle = out.ink;
            ctx.font = canvasFont('mono', 700, 14);
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(dateLine(dateStr), W / 2, footerY + 50);
        }

        return canvas;
    }

    function generateAnimatedGif(poses) {
        return new Promise((resolve) => {
            if (typeof gifshot === 'undefined' || !poses || poses.length === 0) {
                resolve(null);
                return;
            }

            // 2.5 second fallback timeout so UI NEVER hangs
            const timeoutId = setTimeout(() => {
                console.warn("GIF generation timed out, continuing without GIF.");
                resolve(null);
            }, 2500);

            try {
                const customCaption = getCustomCaption();
                const todayStr = eventDateLabel();

                // Render each frame inside the theme's GIF frame
                const gifExt = externalRenderer(theme.gifRenderer);
                const gifSize = theme.gifSize || [400, 480];
                const framedFrames = poses.map((poseCanvas, idx) => {
                    const framedCanvas = gifExt
                        ? gifExt(poseCanvas, idx, poses.length, customCaption, todayStr, renderEnv())
                        : renderFramedGifFrame(poseCanvas, idx, poses.length, customCaption, todayStr);
                    return framedCanvas.toDataURL('image/jpeg', 0.85);
                });

                gifshot.createGIF({
                    images: framedFrames,
                    interval: 0.45,
                    gifWidth: gifSize[0],
                    gifHeight: gifSize[1],
                    numWorkers: 2,
                }, (obj) => {
                    clearTimeout(timeoutId);
                    if (obj && !obj.error && obj.image) {
                        resolve(obj.image);
                    } else {
                        console.error("GIF generation error:", obj ? obj.error : 'Unknown error');
                        resolve(null);
                    }
                });
            } catch (err) {
                clearTimeout(timeoutId);
                console.error("GIF generation exception:", err);
                resolve(null);
            }
        });
    }

    // --- 6. Processing & Output Delivery (Instant Presentation & Asynchronous Upload) ---
    async function processAndDeliverOutputs() {
        await fontsReady;
        const customCaption = getCustomCaption();

        // 1. Generate local HD Photo Strip immediately in memory
        let base64Strip = '';
        try {
            const stripCanvas = renderCompositeStripCanvas();
            base64Strip = stripCanvas.toDataURL('image/jpeg', 0.95);
        } catch (canvasErr) {
            console.error("Error creating composite strip canvas:", canvasErr);
            if (capturedPoses.length > 0) {
                base64Strip = capturedPoses[0].toDataURL('image/jpeg', 0.95);
            }
        }

        // 2. Sesi pengiriman baru: jawaban upload sesi lama tidak boleh muncul di sini.
        deliverySeq++;
        pendingUpload = null;
        qrState = null;
        deliveredGif = null;
        const seq = deliverySeq;

        // 3. GIF lalu upload langsung dimulai di latar belakang, berjalan selama animasi
        // cetak. QR hanya boleh menunjuk ke foto yang sudah ada di server (audit PB-01).
        (async () => {
            let base64Gif = '';
            try {
                base64Gif = await generateAnimatedGif(capturedPoses);
                if (seq !== deliverySeq) return; // layar hasil sudah ditutup
                if (base64Gif) {
                    deliveredGif = base64Gif;
                    applyGifResult(base64Gif);
                }
            } catch (gifErr) {
                console.warn("Background GIF generation skipped:", gifErr);
            }

            if (seq !== deliverySeq) return;
            // Isi upload disimpan supaya "Coba lagi" mengirim foto yang sama persis.
            pendingUpload = {
                seq,
                body: JSON.stringify({
                    image: base64Strip,
                    gif_image: base64Gif || '',
                    frame: selectedLayout,
                    caption: customCaption
                })
            };
            uploadForQr(pendingUpload);
        })();

        // 4. Animasi cetak dari tema (kalau ada). Dibatasi 6 dtk dan bisa dilewati
        // tamu; kalau gagal, layar hasil tetap tampil.
        // keepPrint: cetakan dibiarkan di layar sampai layar hasil terbuka di bawahnya,
        // lalu dilepas, supaya tidak ada kedipan kosong di antara keduanya.
        const printer = resolveGlobal(theme.printAnimation);
        let printResult = null;
        // Layar hasil dibuka di bawah animasi saat latar animasi mulai memudar, supaya
        // yang tampak di balik cetakan adalah layar hasil, bukan layar kamera.
        let revealed = false;
        const reveal = () => {
            if (revealed || seq !== deliverySeq) return;
            revealed = true;
            showResultModal({ download_url: base64Strip }, base64Strip, deliveredGif, { keepDelivery: true });
        };
        if (printer && typeof printer.play === 'function') {
            emitStep('printing');
            const revealTimer = setTimeout(reveal, theme.printRevealMs || 2300);
            try {
                printResult = await Promise.race([
                    printer.play({ poses: capturedPoses.slice(), resultUrl: base64Strip, keepPrint: true }),
                    new Promise(resolve => setTimeout(() => resolve(null), 6000))
                ]);
            } catch (printErr) {
                console.warn('Animasi cetak dilewati:', printErr);
            }
            clearTimeout(revealTimer);
            if (seq !== deliverySeq) {
                if (printResult && typeof printResult.dispose === 'function') printResult.dispose();
                return;
            }
        }

        reveal();
        if (printResult && typeof printResult.dispose === 'function') {
            // Cetakan meluncur tepat ke kotak gambar pratinjau, lalu dilepas.
            try {
                if (typeof printResult.settleTo === 'function') {
                    const target = await previewImageRect();
                    if (target && seq === deliverySeq) await printResult.settleTo(target, 520);
                }
            } catch (e) { /* abaikan */ }
            try { printResult.dispose(); } catch (e) { /* abaikan */ }
        }
    }

    // Kotak gambar pratinjau di layar hasil (koordinat viewport, tanpa rotasi, hanya
    // bagian gambar kalau object-fit membuat sisa kosong).
    async function previewImageRect() {
        const img = resultStripImg;
        if (!img) return null;
        try { if (img.decode) await img.decode(); } catch (e) { /* abaikan */ }
        await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
        const box = img.getBoundingClientRect();
        const ow = img.offsetWidth, oh = img.offsetHeight;
        const nw = img.naturalWidth, nh = img.naturalHeight;
        if (!ow || !oh || !nw || !nh) return null;
        const k = Math.min(ow / nw, oh / nh);
        const w = nw * k, h = nh * k;
        const cx = box.left + box.width / 2, cy = box.top + box.height / 2;
        return { x: cx - w / 2, y: cy - h / 2, width: w, height: h };
    }

    function applyGifResult(gifUrl) {
        if (resultGifImg && btnDownloadGif && tabShowGif) {
            resultGifImg.src = gifUrl;
            btnDownloadGif.href = gifUrl;
            btnDownloadGif.classList.remove('opacity-50', 'pointer-events-none');
            tabShowGif.classList.remove('hidden');
        }
    }

    // QR punya tiga keadaan: 'pending' (sedang upload), 'ready' (QR tampil),
    // 'failed' (pesan + tombol Coba lagi). Hitungan kembali-ke-awal hanya jalan saat
    // 'ready': tamu belum sempat memindai apa pun sebelum itu.
    function setQrState(state) {
        qrState = state;
        if (qrStatus) qrStatus.classList.toggle('hidden', state === 'ready');
        if (qrStatusText) qrStatusText.textContent = state === 'failed' ? 'Kode QR belum jadi' : 'Menyiapkan kode QR...';
        if (btnQrRetry) btnQrRetry.classList.toggle('hidden', state !== 'failed');
        if (qrCodeContainer && state !== 'ready') qrCodeContainer.innerHTML = '';
        if (state === 'ready') startAutoResetTimer();
        else stopAutoResetTimer();
    }

    async function uploadForQr(job) {
        setQrState('pending');
        const controller = (typeof AbortController !== 'undefined') ? new AbortController() : null;
        const abortTimer = controller ? setTimeout(() => controller.abort(), UPLOAD_TIMEOUT_MS) : null;
        let data = null;
        try {
            const response = await fetch('/api/photobooth/upload', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: job.body,
                signal: controller ? controller.signal : undefined
            });
            if (response.ok) {
                const json = await response.json();
                if (json && json.status === 'success' && json.qr_url) data = json;
            } else {
                console.warn('Upload photobooth ditolak server:', response.status);
            }
        } catch (uploadErr) {
            console.warn('Upload photobooth gagal:', uploadErr);
        } finally {
            if (abortTimer) clearTimeout(abortTimer);
        }

        if (job.seq !== deliverySeq) return; // sudah ganti rombongan
        if (data) {
            pendingUpload = null;
            updateModalWithServerData(data);
            setQrState('ready');
        } else {
            setQrState('failed');
        }
    }

    if (btnQrRetry) {
        btnQrRetry.addEventListener('click', () => {
            if (pendingUpload && pendingUpload.seq === deliverySeq) uploadForQr(pendingUpload);
        });
    }

    // --- 7. Result Modal Presentation & Skeuomorphic Printing Animation ---
    // opts.keepDelivery: dipanggil dari processAndDeliverOutputs yang sudah membuka sesi
    // pengiriman (upload mungkin sudah selesai selama animasi cetak).
    function showResultModal(uploadData, localStrip, localGif, opts = {}) {
        if (!opts.keepDelivery) {
            deliverySeq++;
            pendingUpload = null;
            qrState = null;
        }
        if (!resolveGlobal(theme.printAnimation)) {
            try { playPrinterSound(); } catch(e) {}
        }

        // Pratinjau = gambar canvas yang sama dengan berkas unduhan dan unggahan.
        if (resultStripImg) resultStripImg.src = localStrip;

        if (btnDownloadStrip) {
            btnDownloadStrip.href = (uploadData && uploadData.download_url) || localStrip || '#';
            btnDownloadStrip.download = `${brand.filePrefix}_PhotoStrip_${(uploadData && uploadData.photo_id) || 'strip'}.jpg`;
        }

        const gifUrl = (uploadData && uploadData.gif_download_url) || localGif;
        if (gifUrl && resultGifImg && btnDownloadGif && tabShowGif) {
            resultGifImg.src = gifUrl;
            btnDownloadGif.href = gifUrl;
            btnDownloadGif.download = `${brand.filePrefix}_Animated_${(uploadData && uploadData.photo_id) || 'gif'}.gif`;
            btnDownloadGif.classList.remove('opacity-50', 'pointer-events-none');
            tabShowGif.classList.remove('hidden');
        } else if (btnDownloadGif && tabShowGif) {
            btnDownloadGif.classList.add('opacity-50', 'pointer-events-none');
            tabShowGif.classList.add('hidden');
        }

        showStripTab();

        if (uploadData && uploadData.qr_url) {
            renderQrCode(uploadData.qr_url);
            setQrState('ready');
        } else if (qrState === 'ready') {
            startAutoResetTimer(); // QR sudah jadi selama animasi: hitungan mulai sekarang
        } else if (qrState !== 'failed') {
            setQrState('pending');
        }

        if (resultModal) {
            resultModal.classList.remove('hidden');
        }
        emitStep('result');

        try {
            if (theme.ui.confetti !== false && typeof confetti === 'function') {
                confetti({
                    particleCount: 85,
                    spread: 80,
                    origin: { y: 0.6 }
                });
            }
        } catch(e) {}
    }

    function renderQrCode(targetUrl) {
        if (!qrCodeContainer) return;
        qrCodeContainer.innerHTML = '';
        try {
            if (typeof QRCode !== 'undefined') {
                qrCodeInstance = new QRCode(qrCodeContainer, {
                    text: targetUrl,
                    width: 135,
                    height: 135,
                    colorDark: out.qrDark,
                    colorLight: "#ffffff",
                    correctLevel: QRCode.CorrectLevel.M
                });
            }
        } catch (qrErr) {
            console.warn("QR code generation warning:", qrErr);
        }
    }

    function updateModalWithServerData(data) {
        if (data.download_url && btnDownloadStrip) {
            btnDownloadStrip.href = data.download_url;
            btnDownloadStrip.download = `${brand.filePrefix}_PhotoStrip_${data.photo_id}.jpg`;
        }
        if (data.gif_download_url && btnDownloadGif && resultGifImg && tabShowGif) {
            resultGifImg.src = data.gif_download_url;
            btnDownloadGif.href = data.gif_download_url;
            btnDownloadGif.download = `${brand.filePrefix}_Animated_${data.photo_id}.gif`;
            btnDownloadGif.classList.remove('opacity-50', 'pointer-events-none');
            tabShowGif.classList.remove('hidden');
        }
        if (data.qr_url) {
            renderQrCode(data.qr_url);
        }
    }

    function showStripTab() {
        if (canvasPhotostripWrapper) canvasPhotostripWrapper.classList.remove('hidden');
        if (gifPreviewWrapper) gifPreviewWrapper.classList.add('hidden');

        if (tabShowStrip) tabShowStrip.className = "py-1.5 px-5 bg-white border-2 border-pb-ink rounded-full text-xs md:text-sm font-display font-extrabold shadow-pb-sm text-pb-primary cursor-pointer";
        if (tabShowGif) tabShowGif.className = "py-1.5 px-5 bg-pb-surface border-2 border-pb-ink rounded-full text-xs md:text-sm font-display font-bold text-pb-text-muted hover:bg-white transition-all cursor-pointer";
    }

    function showGifTab() {
        if (canvasPhotostripWrapper) canvasPhotostripWrapper.classList.add('hidden');
        if (gifPreviewWrapper) gifPreviewWrapper.classList.remove('hidden');

        if (tabShowGif) tabShowGif.className = "py-1.5 px-5 bg-white border-2 border-pb-ink rounded-full text-xs md:text-sm font-display font-extrabold shadow-pb-sm text-pb-ink cursor-pointer";
        if (tabShowStrip) tabShowStrip.className = "py-1.5 px-5 bg-pb-surface border-2 border-pb-ink rounded-full text-xs md:text-sm font-display font-bold text-pb-text-muted hover:bg-white transition-all cursor-pointer";
    }

    if (tabShowStrip) tabShowStrip.addEventListener('click', showStripTab);
    if (tabShowGif) tabShowGif.addEventListener('click', showGifTab);

    // Live Custom Message Event Listener
    if (modalCustomCaption) {
        modalCustomCaption.addEventListener('input', () => {
            // Gambar ulang canvas: pratinjau dan unduhan selalu sama.
            const updatedCanvas = renderCompositeStripCanvas();
            const updatedDataUrl = updatedCanvas.toDataURL('image/jpeg', 0.95);
            if (btnDownloadStrip) btnDownloadStrip.href = updatedDataUrl;
            if (resultStripImg) resultStripImg.src = updatedDataUrl;
        });
    }

    // Kembali ke awal setelah AUTO_RESET_SECONDS tanpa sentuhan. Setiap sentuhan,
    // ketikan, atau gulir di layar hasil mengulang hitungan (audit PB-09).
    function startAutoResetTimer() {
        stopAutoResetTimer();
        let remaining = AUTO_RESET_SECONDS;
        const paint = () => { if (autoResetTimerEl) autoResetTimerEl.textContent = `${remaining} dtk`; };
        paint();
        if (autoResetPill) autoResetPill.classList.remove('hidden');

        autoResetInterval = setInterval(() => {
            remaining--;
            if (remaining > 0) {
                paint();
            } else {
                closeResultModal();
            }
        }, 1000);
    }

    function stopAutoResetTimer() {
        clearInterval(autoResetInterval);
        autoResetInterval = null;
        if (autoResetPill) autoResetPill.classList.add('hidden');
    }

    function restartAutoResetOnActivity() {
        if (autoResetInterval) startAutoResetTimer();
    }

    if (resultModal) {
        ['pointerdown', 'keydown', 'input', 'wheel', 'touchstart'].forEach(evt =>
            resultModal.addEventListener(evt, restartAutoResetOnActivity, { passive: true }));
    }

    function closeResultModal() {
        stopAutoResetTimer();
        // Upload yang masih jalan tetap selesai di server, tapi hasilnya tidak lagi
        // ditampilkan di layar rombongan berikutnya.
        deliverySeq++;
        pendingUpload = null;
        if (resultModal) resultModal.classList.add('hidden');
        returnToWelcomeStage();
    }

    if (btnRetake) btnRetake.addEventListener('click', closeResultModal);
    if (btnCloseModal) btnCloseModal.addEventListener('click', closeResultModal);

    // Global Test Hook for Playwright E2E Automation
    window.__photobooth = {
        processAndDeliverOutputs,
        showResultModal,
        closeResultModal,
        captureSingleFrame,
        getCapturedPoses: () => capturedPoses,
        setCapturedPoses: (poses) => { capturedPoses = poses; },
        // Untuk tes dan template desainer
        frames: theme.frames,
        renderCompositeStripCanvas,
        selectLayout: (id) => { const card = document.querySelector(`.layout-card[data-layout="${id}"]`); if (card) card.click(); }
    };
});
