window.CameraOptimizer = (() => {
    let activeStream = null;

    function stopAll() {
        if (activeStream) {
            activeStream.getTracks().forEach(t => t.stop());
            activeStream = null;
        }
    }

    function compressSource(source, maxDim = 800, quality = 0.78) {
        const w0 = source.videoWidth || source.naturalWidth || source.width;
        const h0 = source.videoHeight || source.naturalHeight || source.height;
        const ratio = Math.min(1, maxDim / Math.max(w0, h0));
        const w = Math.max(1, Math.round(w0 * ratio));
        const h = Math.max(1, Math.round(h0 * ratio));

        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(source, 0, 0, w, h);

        let dataUri = canvas.toDataURL('image/webp', quality);
        if (!dataUri.startsWith('data:image/webp')) {
            dataUri = canvas.toDataURL('image/jpeg', quality);
        }
        const bytes = Math.round((dataUri.length - dataUri.indexOf(',') - 1) * 0.75);
        return {
            dataUri,
            width: w,
            height: h,
            optimizedKB: +(bytes / 1024).toFixed(1)
        };
    }

    async function optimizeFile(file, maxDim = 800, quality = 0.78) {
        const originalKB = +(file.size / 1024).toFixed(1);
        const img = await new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => {
                const i = new Image();
                i.onload = () => resolve(i);
                i.onerror = () => reject(new Error('No se pudo leer la imagen'));
                i.src = reader.result;
            };
            reader.onerror = () => reject(new Error('Error leyendo archivo'));
            reader.readAsDataURL(file);
        });
        const res = compressSource(img, maxDim, quality);
        const savingPct = originalKB > 0 ? Math.max(0, +((1 - res.optimizedKB / originalKB) * 100).toFixed(1)) : 0;
        return { ...res, originalKB, savingPct };
    }

    async function inspectPermissions() {
        const isSecure = window.isSecureContext || location.hostname === 'localhost' || location.hostname === '127.0.0.1';
        let cameraState = 'unknown';
        if (navigator.permissions && navigator.permissions.query) {
            try {
                const st = await navigator.permissions.query({ name: 'camera' });
                cameraState = st.state;
            } catch (_) {
                cameraState = navigator.mediaDevices ? 'prompt' : 'unavailable';
            }
        } else {
            cameraState = navigator.mediaDevices ? 'prompt' : 'unavailable';
        }
        const ua = navigator.userAgent || '';
        const isAndroid = /Android/i.test(ua);
        const isIOS = /iPhone|iPad|iPod/i.test(ua);
        return { isSecure, cameraState, isAndroid, isIOS };
    }

    function openPermissionSettings(onGranted = null) {
        const ico = (n, s = 15) => window.AppIcons ? window.AppIcons.get(n, s) : '';
        const httpsUrl = location.href.replace(/^http:\/\//i, 'https://');
        const isAndroid = /Android/i.test(navigator.userAgent || '');

        let overlay = document.getElementById('permSettingsOverlay');
        if (!overlay) {
            overlay = document.createElement('div');
            overlay.id = 'permSettingsOverlay';
            overlay.className = 'ui-modal-overlay';
            overlay.style.zIndex = '95';
            document.body.appendChild(overlay);
        }

        overlay.style.display = 'flex';
        overlay.innerHTML = `
            <div class="ui-modal" style="max-width:540px;">
                <div class="ui-modal-header">
                    <h3>${ico('camera', 16)} AJUSTES DE CAMARA Y GALERIA</h3>
                    <button type="button" class="icon-btn" id="permCloseBtn">&times;</button>
                </div>
                <div class="ui-modal-body">
                    <div id="permStatusBox" class="ui-alert ok mono" style="font-size:12px;">Verificando estado de camara y galeria...</div>

                    <div style="display:flex;flex-direction:column;gap:10px;margin:14px 0;">
                        <button type="button" class="ui-btn primary full" id="btnTriggerCamPerm">
                            ${ico('camera', 15)} ACTIVAR PERMISO DE CAMARA EN VIVO AHORA
                        </button>

                        ${location.protocol === 'http:' && location.hostname !== 'localhost' && location.hostname !== '127.0.0.1' ? `
                        <a href="${httpsUrl}" class="ui-btn success full">
                            ${ico('shield', 15)} ABRIR EN MODO SEGURO (HTTPS) PARA CAMARA EN VIVO
                        </a>` : ''}

                        ${isAndroid ? `
                        <button type="button" class="ui-btn warn full" id="btnAndroidSettingsIntent">
                            ${ico('personalizacion', 15)} ABRIR AJUSTES DE PERMISOS DEL NAVEGADOR (ANDROID)
                        </button>` : ''}
                    </div>

                    <div class="ui-card" style="padding:14px;background:var(--ui-input-bg);margin-bottom:12px;">
                        <div class="mono" style="font-size:11.5px;color:var(--ui-primary);margin-bottom:8px;font-weight:700;">USO DIRECTO SIN PEDIR PERMISOS WEB:</div>
                        <p style="font-size:12.5px;color:var(--ui-muted);margin-bottom:8px;">
                            Los botones <strong>Tomar Foto (Camara Directa)</strong> y <strong>Subir de Galeria</strong> usan la app nativa de tu celular y funcionan al instante sin pedir permisos web ni HTTPS (tanto para fotos de productos como para escanear QR).
                        </p>
                    </div>

                    <div class="ui-card" style="padding:14px;background:var(--ui-input-bg);">
                        <div class="mono" style="font-size:11.5px;color:var(--ui-secondary);margin-bottom:6px;font-weight:700;">SI LA CAMARA EN VIVO FUE BLOQUEADA:</div>
                        <ol style="font-size:12.5px;color:var(--ui-muted);padding-left:18px;display:flex;flex-direction:column;gap:5px;">
                            <li>Toca el icono de <strong>Ajustes / Candado</strong> a la izquierda de la direccion web arriba.</li>
                            <li>Entra a <strong>Permisos</strong> y activa <strong>Camara</strong> y <strong>Fotos / Archivos</strong>.</li>
                            <li>Si usas IP local (<code>192.168.x.x</code>), entra por <code>https://</code> para video continuo.</li>
                            <li>En Chrome Android tambien puedes pegar en la barra: <code class="mono" id="chromeFlagCode">chrome://settings/content/camera</code> <button type="button" class="ui-btn xs ghost" id="btnCopySettingsUrl">Copiar</button></li>
                        </ol>
                    </div>
                </div>
            </div>
        `;

        const closePerm = () => {
            overlay.style.display = 'none';
            overlay.innerHTML = '';
        };
        overlay.querySelector('#permCloseBtn').addEventListener('click', closePerm);
        overlay.addEventListener('click', (e) => { if (e.target === overlay) closePerm(); });

        const refreshStatus = async () => {
            const info = await inspectPermissions();
            const box = overlay.querySelector('#permStatusBox');
            const labelMap = {
                granted: 'CONCEDIDO (Camara en vivo lista)',
                prompt: 'LISTO PARA SOLICITAR (Toca el boton azul)',
                denied: 'BLOQUEADO POR EL NAVEGADOR (Habilitalo en Ajustes)',
                unavailable: 'MODO HTTP LOCAL (Usa Camara Directa o abre por HTTPS)',
                unknown: 'VERIFICAR CON BOTON AZUL'
            };
            box.className = 'ui-alert mono ' + ((info.cameraState === 'granted' || info.isSecure) ? 'ok' : 'danger');
            box.innerHTML = `
                <div>CONEXION: <strong>${info.isSecure ? 'SEGURA (HTTPS/LOCAL)' : 'HTTP RED LOCAL'}</strong></div>
                <div>CAMARA EN VIVO: <strong>${labelMap[info.cameraState] || info.cameraState}</strong></div>
                <div>CAMARA DIRECTA Y GALERIA: <strong>DISPONIBLE SIN PERMISOS WEB</strong></div>
            `;
        };
        refreshStatus();

        overlay.querySelector('#btnTriggerCamPerm').addEventListener('click', async () => {
            try {
                if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
                    throw new Error('Tu navegador bloquea video en vivo por HTTP. Toca "ABRIR EN MODO SEGURO (HTTPS)" o usa "Tomar Foto (Camara Directa)".');
                }
                const stream = await navigator.mediaDevices.getUserMedia({
                    video: { facingMode: { ideal: 'environment' } },
                    audio: false
                });
                stream.getTracks().forEach(t => t.stop());
                if (window.AppAPI) AppAPI.toast('Permiso de camara activado correctamente.', 'success');
                await refreshStatus();
                if (typeof onGranted === 'function') onGranted();
            } catch (err) {
                if (window.AppAPI) AppAPI.toast(err.message || 'Permiso denegado. Habilitalo en Ajustes del sitio.', 'error');
                await refreshStatus();
            }
        });

        overlay.querySelector('#btnAndroidSettingsIntent')?.addEventListener('click', () => {
            const pkg = /Firefox/i.test(navigator.userAgent) ? 'org.mozilla.firefox' : 'com.android.chrome';
            const intentUrl = `intent:#Intent;action=android.settings.APPLICATION_DETAILS_SETTINGS;data=package:${pkg};end`;
            window.location.href = intentUrl;
            setTimeout(() => {
                if (window.AppAPI) AppAPI.toast('Si no se abrio Ajustes automaticamente, toca el icono junto a la URL arriba -> Permisos.', 'info');
            }, 900);
        });

        overlay.querySelector('#btnCopySettingsUrl')?.addEventListener('click', async () => {
            try {
                await navigator.clipboard.writeText('chrome://settings/content/camera');
                if (window.AppAPI) AppAPI.toast('Copiado: chrome://settings/content/camera (pegalo en la barra de Chrome)', 'success');
            } catch (_) {
                if (window.AppAPI) AppAPI.toast('Escribe chrome://settings/content/camera en la barra de direcciones.', 'info');
            }
        });
    }

    function mountWidget(container, { initialUrl = '', onChange, maxDim = 800 }) {
        let currentBase64 = '';
        const ico = (n, s = 14) => window.AppIcons ? window.AppIcons.get(n, s) : '';

        container.innerHTML = `
            <div class="camera-box">
                <video id="camVideo" autoplay playsinline muted style="display:none;"></video>
                <img id="camPreview" src="${initialUrl || ''}" style="${initialUrl ? '' : 'display:none;'}" alt="Vista previa">
                <div id="camStats" class="mono" style="font-size:11px;color:var(--ui-secondary);text-align:center;"></div>
                <div class="toolbar-group" style="justify-content:center;">
                    <label class="ui-btn primary sm" style="margin:0;cursor:pointer;">
                        ${ico('camera', 14)} Camara Directa (Sin permisos)
                        <input type="file" id="camNativeCapture" accept="image/*" capture="environment" style="display:none;">
                    </label>
                    <label class="ui-btn success sm" style="margin:0;cursor:pointer;">
                        ${ico('upload', 14)} Galeria
                        <input type="file" id="camFileInput" accept="image/*" style="display:none;">
                    </label>
                    <button type="button" class="ui-btn sm" id="btnCamStart">
                        ${ico('camera', 14)} En Vivo
                    </button>
                    <button type="button" class="ui-btn success sm" id="btnCamSnap" style="display:none;">Capturar</button>
                    <button type="button" class="ui-btn danger sm" id="btnCamStop" style="display:none;">Apagar</button>
                    <button type="button" class="ui-btn ghost sm" id="btnCamPermSettings">
                        ${ico('personalizacion', 14)} Ajustes Camara/Galeria
                    </button>
                </div>
            </div>
        `;

        const video = container.querySelector('#camVideo');
        const preview = container.querySelector('#camPreview');
        const stats = container.querySelector('#camStats');
        const btnStart = container.querySelector('#btnCamStart');
        const btnSnap = container.querySelector('#btnCamSnap');
        const btnStop = container.querySelector('#btnCamStop');
        const nativeCapture = container.querySelector('#camNativeCapture');
        const fileInput = container.querySelector('#camFileInput');

        const hideCam = () => {
            stopAll();
            video.style.display = 'none';
            btnSnap.style.display = 'none';
            btnStop.style.display = 'none';
            btnStart.style.display = 'inline-flex';
        };

        const handleFile = async (file) => {
            if (!file) return;
            try {
                const res = await optimizeFile(file, maxDim, 0.78);
                currentBase64 = res.dataUri;
                preview.src = res.dataUri;
                preview.style.display = 'block';
                stats.textContent = `OPTIMIZADA: ${res.originalKB} KB -> ${res.optimizedKB} KB (-${res.savingPct}%) | ${res.width}x${res.height}px`;
                hideCam();
                if (onChange) onChange(currentBase64);
            } catch (err) {
                AppAPI.toast(err.message, 'error');
            }
        };

        btnStart.addEventListener('click', async () => {
            try {
                stopAll();
                if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
                    openPermissionSettings();
                    throw new Error('Camara en vivo requiere HTTPS. Usa "Camara Directa" o abre Ajustes.');
                }
                activeStream = await navigator.mediaDevices.getUserMedia({
                    video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 } },
                    audio: false
                });
                video.srcObject = activeStream;
                video.style.display = 'block';
                btnStart.style.display = 'none';
                btnSnap.style.display = 'inline-flex';
                btnStop.style.display = 'inline-flex';
            } catch (err) {
                AppAPI.toast(err.message, 'error');
            }
        });

        btnSnap.addEventListener('click', () => {
            const res = compressSource(video, maxDim, 0.78);
            currentBase64 = res.dataUri;
            preview.src = res.dataUri;
            preview.style.display = 'block';
            stats.textContent = `CAPTURA OPTIMIZADA: ${res.width}x${res.height}px | ${res.optimizedKB} KB`;
            hideCam();
            if (onChange) onChange(currentBase64);
        });

        btnStop.addEventListener('click', hideCam);
        container.querySelector('#btnCamPermSettings').addEventListener('click', () => openPermissionSettings());
        nativeCapture.addEventListener('change', (e) => handleFile(e.target.files?.[0]));
        fileInput.addEventListener('change', (e) => handleFile(e.target.files?.[0]));

        return { getBase64: () => currentBase64 };
    }

    return { stopAll, optimizeFile, mountWidget, openPermissionSettings, inspectPermissions };
})();
