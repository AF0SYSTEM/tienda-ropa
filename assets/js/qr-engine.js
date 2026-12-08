window.QREngine = (() => {
    let html5Instance = null;
    let nativeStream = null;
    let nativeLoopId = null;
    let audioCtx = null;

    function beep(ok = true) {
        try {
            const AudioContext = window.AudioContext || window.webkitAudioContext;
            if (!AudioContext) return;
            if (!audioCtx) audioCtx = new AudioContext();
            if (audioCtx.state === 'suspended') audioCtx.resume();
            const osc = audioCtx.createOscillator();
            const gain = audioCtx.createGain();
            osc.connect(gain);
            gain.connect(audioCtx.destination);
            osc.type = ok ? 'sine' : 'sawtooth';
            osc.frequency.setValueAtTime(ok ? 1180 : 280, audioCtx.currentTime);
            gain.gain.setValueAtTime(0.18, audioCtx.currentTime);
            gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + (ok ? 0.14 : 0.24));
            osc.start();
            osc.stop(audioCtx.currentTime + (ok ? 0.14 : 0.24));
            if (navigator.vibrate) navigator.vibrate(ok ? 80 : [70, 50, 70]);
        } catch (_) {}
    }

    function randomCode(prefix = 'BOD-QR') {
        const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
        let out = '';
        for (let i = 0; i < 6; i++) {
            out += chars[Math.floor(Math.random() * chars.length)];
        }
        return `${prefix}-${out}`;
    }

    function generateDataUrl(text, size = 340) {
        const value = String(text || '').trim();
        if (!value) throw new Error('Codigo QR vacio.');

        if (typeof window.qrcode === 'function') {
            const qr = window.qrcode(0, 'M');
            qr.addData(value);
            qr.make();
            const count = qr.getModuleCount();
            const quiet = 4;
            const totalModules = count + quiet * 2;
            const cell = Math.max(4, Math.floor(size / totalModules));
            const dim = cell * totalModules;

            const canvas = document.createElement('canvas');
            canvas.width = dim;
            canvas.height = dim;
            const ctx = canvas.getContext('2d');
            ctx.fillStyle = '#FFFFFF';
            ctx.fillRect(0, 0, dim, dim);
            ctx.fillStyle = '#000000';
            for (let r = 0; r < count; r++) {
                for (let c = 0; c < count; c++) {
                    if (qr.isDark(r, c)) {
                        ctx.fillRect((c + quiet) * cell, (r + quiet) * cell, cell, cell);
                    }
                }
            }
            return canvas.toDataURL('image/png');
        }

        throw new Error('Libreria de generacion QR no cargada. Verifica conexion o recarga la pagina.');
    }

    async function tryDecodeSingleBlob(blob) {
        if ('BarcodeDetector' in window) {
            try {
                const detector = new window.BarcodeDetector({
                    formats: ['qr_code', 'ean_13', 'ean_8', 'code_128', 'code_39', 'upc_a']
                });
                const bitmap = await createImageBitmap(blob);
                const codes = await detector.detect(bitmap);
                if (bitmap.close) bitmap.close();
                if (codes && codes.length > 0 && codes[0].rawValue) {
                    return codes[0].rawValue.trim();
                }
            } catch (_) {}
        }
        if (window.Html5Qrcode) {
            const tempId = 'qr-temp-file-decoder';
            let tempEl = document.getElementById(tempId);
            if (!tempEl) {
                tempEl = document.createElement('div');
                tempEl.id = tempId;
                tempEl.style.display = 'none';
                document.body.appendChild(tempEl);
            }
            const scanner = new window.Html5Qrcode(tempId, false);
            try {
                const fileObj = blob instanceof File ? blob : new File([blob], 'crop.png', { type: 'image/png' });
                const decoded = await scanner.scanFile(fileObj, false);
                try { scanner.clear(); } catch (_) {}
                if (decoded) return String(decoded).trim();
            } catch (_) {
                try { scanner.clear(); } catch (_) {}
            }
        }
        return null;
    }

    async function decodeImageFile(file) {
        // Pass 1: Direct full image
        const direct = await tryDecodeSingleBlob(file);
        if (direct) return direct;

        // Pass 2: Center crops (handles Yape "Mi QR" screenshots with purple borders/text)
        try {
            const img = await new Promise((resolve, reject) => {
                const url = URL.createObjectURL(file);
                const i = new Image();
                i.onload = () => { URL.revokeObjectURL(url); resolve(i); };
                i.onerror = () => { URL.revokeObjectURL(url); reject(new Error('img')); };
                i.src = url;
            });
            const crops = [
                [0.10, 0.12, 0.80, 0.72],
                [0.15, 0.18, 0.70, 0.56],
                [0.05, 0.20, 0.90, 0.60]
            ];
            for (const [rx, ry, rw, rh] of crops) {
                const c = document.createElement('canvas');
                const sx = Math.round(img.width * rx);
                const sy = Math.round(img.height * ry);
                const sw = Math.max(100, Math.round(img.width * rw));
                const sh = Math.max(100, Math.round(img.height * rh));
                c.width = sw;
                c.height = sh;
                const ctx = c.getContext('2d');
                ctx.fillStyle = '#ffffff';
                ctx.fillRect(0, 0, sw, sh);
                ctx.drawImage(img, sx, sy, sw, sh, 0, 0, sw, sh);
                const blob = await new Promise(res => c.toBlob(res, 'image/png'));
                if (blob) {
                    const found = await tryDecodeSingleBlob(blob);
                    if (found) return found;
                }
            }
        } catch (_) {}

        throw new Error('No se detecto un codigo QR legible en la imagen. Recorta solo el cuadrado del QR o enfoca mas cerca.');
    }

    async function stopLiveScanner() {
        if (nativeLoopId) {
            cancelAnimationFrame(nativeLoopId);
            nativeLoopId = null;
        }
        if (nativeStream) {
            nativeStream.getTracks().forEach(t => t.stop());
            nativeStream = null;
        }
        if (html5Instance) {
            try {
                if (html5Instance.isScanning) {
                    await html5Instance.stop();
                }
                html5Instance.clear();
            } catch (_) {}
            html5Instance = null;
        }
    }

    async function startLiveScanner(elementId, onDecode, onError) {
        await stopLiveScanner();

        if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
            throw new Error('HTTP_BLOCKED');
        }

        // Prefer Html5Qrcode (handles rear camera selection + QR/barcode smoothly)
        if (window.Html5Qrcode) {
            html5Instance = new window.Html5Qrcode(elementId, { verbose: false });
            try {
                await html5Instance.start(
                    { facingMode: 'environment' },
                    { fps: 12, qrbox: { width: 230, height: 230 }, aspectRatio: 1.0 },
                    (decodedText) => {
                        if (decodedText) onDecode(String(decodedText).trim());
                    },
                    () => {}
                );
                return 'html5';
            } catch (err) {
                try { html5Instance.clear(); } catch (_) {}
                html5Instance = null;
                if (onError) onError(err);
                throw err;
            }
        }

        // Offline fallback using native BarcodeDetector (Android Chrome)
        if ('BarcodeDetector' in window) {
            const box = document.getElementById(elementId);
            if (!box) throw new Error('Contenedor de escaneo no encontrado');
            box.innerHTML = '<video id="nativeQrVideo" autoplay playsinline muted style="width:100%;max-height:300px;border-radius:10px;object-fit:cover;"></video>';
            const video = box.querySelector('#nativeQrVideo');
            nativeStream = await navigator.mediaDevices.getUserMedia({
                video: { facingMode: { ideal: 'environment' } },
                audio: false
            });
            video.srcObject = nativeStream;
            const detector = new window.BarcodeDetector({ formats: ['qr_code', 'ean_13', 'code_128'] });
            const tick = async () => {
                if (!nativeStream) return;
                if (video.readyState >= 2) {
                    try {
                        const found = await detector.detect(video);
                        if (found && found.length > 0 && found[0].rawValue) {
                            onDecode(String(found[0].rawValue).trim());
                        }
                    } catch (_) {}
                }
                nativeLoopId = requestAnimationFrame(tick);
            };
            nativeLoopId = requestAnimationFrame(tick);
            return 'native';
        }

        throw new Error('No hay motor de camara disponible. Usa el boton de foto QR.');
    }

    return {
        beep,
        randomCode,
        generateDataUrl,
        decodeImageFile,
        startLiveScanner,
        stopLiveScanner
    };
})();
