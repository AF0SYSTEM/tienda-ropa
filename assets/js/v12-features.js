window.initRopaV12 = () => {

    const { get, post, toast, esc, openModal, closeModal } = window.AppAPI;
    const isAdminPortal = window.APP_BOOT?.portal === 'admin' && (window.APP_BOOT?.user?.rol === 'ADMIN' || window.APP_BOOT?.user?.es_admin_principal);
    const progressBar = document.getElementById('topProgressBar');
    let activeReqs = 0;

    const origFetch = window.fetch.bind(window);
    window.fetch = async (...args) => {
        const urlStr = typeof args[0] === 'string' ? args[0] : (args[0]?.url || '');
        const isSilent = /api\/(realtime|presencia|camara_pos|notificaciones)\.php/i.test(urlStr) && (!args[1] || (args[1].method || 'GET').toUpperCase() === 'GET');
        if (!isSilent) {
            activeReqs++;
            if (progressBar) { progressBar.classList.add('active'); progressBar.style.width = '72%'; }
        }
        try {
            return await origFetch(...args);
        } finally {
            if (!isSilent) {
                activeReqs = Math.max(0, activeReqs - 1);
                if (activeReqs === 0 && progressBar) {
                    progressBar.style.width = '100%';
                    setTimeout(() => { progressBar.classList.remove('active'); progressBar.style.width = '0%'; }, 260);
                }
            }
        }
    };

    const syncChannel = ('BroadcastChannel' in window) ? new BroadcastChannel('ropa_sync_live') : null;
    function broadcastSync(kind = 'activity') {
        try { syncChannel?.postMessage({ kind, ts: Date.now() }); } catch (_) {}
    }

    const SVG_AI = window.AppIcons ? window.AppIcons.get('ai', 17) : '';
    const SVG_BELL = window.AppIcons ? window.AppIcons.get('bell', 17) : '';
    const SVG_FS_IN = window.AppIcons ? window.AppIcons.get('fullscreen_in', 17) : '';
    const SVG_FS_OUT = window.AppIcons ? window.AppIcons.get('fullscreen_out', 17) : '';

    const btnAI = document.getElementById('btnOpenAI');
    const btnNotif = document.getElementById('btnOpenNotif');
    const bellWrap = document.getElementById('notifBellIcon');
    const btnFS = document.getElementById('btnFullscreen');
    const drawerBackdrop = document.getElementById('drawerBackdrop');

    if (btnAI) btnAI.innerHTML = SVG_AI;
    if (bellWrap) bellWrap.innerHTML = SVG_BELL;

    function updateFsIcon() {
        if (!btnFS) return;
        const isFs = Boolean(document.fullscreenElement);
        btnFS.innerHTML = isFs ? SVG_FS_OUT : SVG_FS_IN;
        btnFS.title = isFs ? 'Salir de pantalla completa (Esc)' : 'Pantalla completa (Alt+F)';
        document.body.classList.toggle('is-fullscreen', isFs);
    }

    async function toggleFullscreen() {
        try {
            if (!document.fullscreenElement) await document.documentElement.requestFullscreen();
            else await document.exitFullscreen();
        } catch (_) {
            toast('Tu navegador bloqueo el modo pantalla completa.', 'info');
        }
    }

    btnFS?.addEventListener('click', toggleFullscreen);
    document.addEventListener('fullscreenchange', updateFsIcon);
    document.addEventListener('keydown', (e) => {
        if (e.altKey && e.key.toLowerCase() === 'f') { e.preventDefault(); toggleFullscreen(); }
        if (e.key === 'Escape') closeDrawers();
    });
    updateFsIcon();

    const aiDrawer = document.getElementById('aiDrawer');
    const notifDrawer = document.getElementById('notifDrawer');
    const aiMessages = document.getElementById('aiMessages');
    const aiInput = document.getElementById('aiInput');
    const aiForm = document.getElementById('aiForm');
    let aiHistory = [];
    let aiCtx = {};
    let aiStreaming = false;

    function closeDrawers() {
        aiDrawer?.classList.remove('open');
        notifDrawer?.classList.remove('open');
        drawerBackdrop?.classList.remove('open');
    }
    drawerBackdrop?.addEventListener('click', closeDrawers);

    function formatMd(text) {
        return esc(text).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>').replace(/\*(.+?)\*/g, '<em>$1</em>').replace(/\n/g, '<br>');
    }

    function appendSuggestions(containerDiv, suggestions) {
        if (!Array.isArray(suggestions) || !suggestions.length) return;
        const wrap = document.createElement('div');
        wrap.className = 'ai-inline-sugs';
        suggestions.forEach((s) => {
            const b = document.createElement('button');
            b.type = 'button';
            b.className = 'ai-chip';
            b.textContent = s;
            b.addEventListener('click', () => askAI(s));
            wrap.appendChild(b);
        });
        containerDiv.appendChild(wrap);
        aiMessages.scrollTop = aiMessages.scrollHeight;
    }

    function appendAiMsg(role, text, suggestions = null) {
        if (!aiMessages) return;
        const div = document.createElement('div');
        div.className = 'ai-bubble ' + role;
        div.innerHTML = formatMd(text);
        if (suggestions) appendSuggestions(div, suggestions);
        aiMessages.appendChild(div);
        aiMessages.scrollTop = aiMessages.scrollHeight;
    }

    function streamAiMsg(text, suggestions = null) {
        return new Promise((resolve) => {
            if (!aiMessages) { resolve(); return; }
            const div = document.createElement('div');
            div.className = 'ai-bubble bot';
            const textSpan = document.createElement('span');
            div.appendChild(textSpan);
            aiMessages.appendChild(div);

            const words = String(text || '').split(/(\s+)/);
            let idx = 0;
            let acc = '';
            const step = () => {
                if (idx >= words.length) {
                    textSpan.innerHTML = formatMd(text);
                    appendSuggestions(div, suggestions);
                    aiMessages.scrollTop = aiMessages.scrollHeight;
                    resolve();
                    return;
                }
                acc += words[idx++];
                if (idx < words.length && words[idx].trim() === '') {
                    acc += words[idx++];
                }
                textSpan.innerHTML = formatMd(acc);
                aiMessages.scrollTop = aiMessages.scrollHeight;
                setTimeout(step, 24);
            };
            step();
        });
    }

    function appendAiTyping() {
        const div = document.createElement('div');
        div.className = 'ai-bubble bot ai-typing';
        div.innerHTML = '<span></span><span></span><span></span>';
        aiMessages.appendChild(div);
        aiMessages.scrollTop = aiMessages.scrollHeight;
        return div;
    }

    function friendlyFirstName() {
        const raw = String(window.APP_BOOT?.user?.apodo || window.APP_BOOT?.user?.nombre || '').trim();
        if (!raw || /^administrador/i.test(raw)) return 'jefe';
        return raw.split(/\s+/)[0] || raw;
    }

    function resetAiWelcome() {
        if (!aiMessages) return;
        aiHistory = [];
        aiCtx = {};
        aiMessages.innerHTML = '';
        const nombreUsu = friendlyFirstName();
        const botName = window.APP_BOOT?.ui?.ia_config?.nombre_ia || 'Asistente de Moda';
        appendAiMsg(
            'bot',
            `¡Hola **${nombreUsu}**! Soy **${botName}**, háblame nomás sobre ropa, tallas o lo que pasa en tu tienda.`,
            ['¿Cómo vamos hoy?', '¿Qué prenda sale más?', '¿Qué combina con negro?']
        );
    }

    async function askAI(question) {
        const q = String(question || '').trim();
        if (!q || aiStreaming) return;
        aiStreaming = true;
        appendAiMsg('user', q);
        if (aiInput) aiInput.value = '';
        const loader = appendAiTyping();
        const startedAt = Date.now();
        try {
            const data = await post('api/ia.php', {
                pregunta: q,
                historial: aiHistory.slice(-10),
                ctx: aiCtx
            });
            const elapsed = Date.now() - startedAt;
            if (elapsed < 320) {
                await new Promise(r => setTimeout(r, 320 - elapsed));
            }
            loader.remove();
            const reply = data.respuesta || 'Sin respuesta.';
            aiCtx = data.ctx || {};
            aiHistory.push({ role: 'user', text: q });
            aiHistory.push({ role: 'bot', text: reply });
            if (aiHistory.length > 18) aiHistory = aiHistory.slice(-18);
            await streamAiMsg(reply, data.sugerencias || null);
        } catch (err) {
            loader.remove();
            appendAiMsg('bot', 'No pude leer los datos: ' + err.message);
        } finally {
            aiStreaming = false;
        }
    }

    resetAiWelcome();
    document.getElementById('btnClearAiChat')?.addEventListener('click', resetAiWelcome);

    btnAI?.addEventListener('click', () => {
        const wasOpen = aiDrawer.classList.contains('open');
        closeDrawers();
        if (!wasOpen) { aiDrawer.classList.add('open'); drawerBackdrop?.classList.add('open'); setTimeout(() => aiInput?.focus(), 200); }
    });
    document.getElementById('btnCloseAI')?.addEventListener('click', closeDrawers);
    aiForm?.addEventListener('submit', (e) => { e.preventDefault(); askAI(aiInput?.value); });
    document.querySelectorAll('#aiQuickChips .ai-chip').forEach((chip) => chip.addEventListener('click', () => askAI(chip.dataset.q)));

    let swReg = null;
    let notifCfg = window.APP_BOOT?.ui?.notif_config || {
        silenciar_todo: false, segundo_plano: true, sonido: true,
        ventas: true, stock_bajo: true, vencimientos: true, caja: true, fiados: true
    };
    let lastNotifId = 0;

    async function initServiceWorker() {
        if (!isAdminPortal || !('serviceWorker' in navigator)) return;
        try {
            swReg = await navigator.serviceWorker.register('./sw.js');
            if ('periodicSync' in swReg) {
                try { await swReg.periodicSync.register('bodega-notif-sync', { minInterval: 15 * 60 * 1000 }); } catch (_) {}
            }
            const worker = swReg.active || swReg.waiting || swReg.installing;
            if (worker) worker.postMessage({ type: notifCfg.segundo_plano && !notifCfg.silenciar_todo ? 'START_BG_POLL' : 'STOP_BG_POLL' });
        } catch (_) {}
    }

    function playNotifTone() {
        if (!isAdminPortal || !notifCfg.sonido || notifCfg.silenciar_todo) return;
        try {
            const ctx = new (window.AudioContext || window.webkitAudioContext)();
            const osc = ctx.createOscillator();
            const gain = ctx.createGain();
            osc.type = 'sine';
            osc.frequency.setValueAtTime(880, ctx.currentTime);
            gain.gain.setValueAtTime(0.05, ctx.currentTime);
            gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.22);
            osc.connect(gain); gain.connect(ctx.destination);
            osc.start(); osc.stop(ctx.currentTime + 0.22);
        } catch (_) {}
    }

    async function notifySystem(titulo, mensaje, modulo = 'dashboard', id = Date.now()) {
        if (!isAdminPortal || notifCfg.silenciar_todo) return;
        playNotifTone();
        if ('Notification' in window && Notification.permission === 'granted') {
            if (swReg && swReg.active) swReg.active.postMessage({ type: 'SHOW_LOCAL_NOTIF', payload: { titulo, mensaje, modulo, id } });
            else new Notification(titulo, { body: mensaje, icon: 'assets/img/favicon-pos.svg' });
        }
    }

    const NOTIF_OPTIONS = [
        ['silenciar_todo', 'Silenciar todas las notificaciones'],
        ['segundo_plano', 'Notificar con programa cerrado (segundo plano)'],
        ['sonido', 'Reproducir sonido de alerta'],
        ['ventas', 'Nuevas ventas y anulaciones'],
        ['stock_bajo', 'Productos con stock bajo o agotado'],
        ['vencimientos', 'Productos vencidos o por vencer'],
        ['caja', 'Apertura, cierre y movimientos de caja'],
        ['fiados', 'Fiados, abonos y alertas de clientes']
    ];

    async function saveNotifConfig(nextCfg) {
        if (!isAdminPortal) return;
        notifCfg = { ...notifCfg, ...nextCfg };
        if (window.APP_BOOT?.ui) window.APP_BOOT.ui.notif_config = notifCfg;
        await post('api/notificaciones.php?action=config', notifCfg);
        if (swReg && swReg.active) swReg.active.postMessage({ type: notifCfg.segundo_plano && !notifCfg.silenciar_todo ? 'START_BG_POLL' : 'STOP_BG_POLL' });
        loadNotifications(true);
    }

    async function requestPushPermission() {
        if (!isAdminPortal) return;
        if (!('Notification' in window)) { toast('Este navegador no soporta notificaciones nativas.', 'error'); return; }
        const perm = await Notification.requestPermission();
        if (perm === 'granted') { toast('Notificaciones activadas.', 'success'); initServiceWorker(); }
        else toast('Permiso de notificaciones bloqueado en el navegador.', 'error');
    }

    async function loadNotifications(silent = true) {
        if (!isAdminPortal) return;
        try {
            const data = await get('api/notificaciones.php');
            notifCfg = data.cfg || notifCfg;
            const badge = document.getElementById('notifBadge');
            const st = document.getElementById('notifSubStatus');
            if (st) st.textContent = notifCfg.silenciar_todo ? 'Silenciadas' : '';
            if (badge) {
                const count = notifCfg.silenciar_todo ? 0 : (data.unread || 0);
                badge.textContent = count > 99 ? '99+' : String(count);
                badge.style.display = count > 0 ? 'flex' : 'none';
            }

            const items = data.items || [];
            if (items.length > 0) {
                const newest = Number(items[0].id || 0);
                if (lastNotifId > 0 && newest > lastNotifId && !notifCfg.silenciar_todo) {
                    const n = items[0];
                    if (notifCfg[n.tipo] !== false) notifySystem(n.titulo, n.mensaje, n.modulo, n.id);
                }
                lastNotifId = Math.max(lastNotifId, newest);
            }

            const list = document.getElementById('notifList');
            if (list && (!silent || notifDrawer?.classList.contains('open'))) {
                list.innerHTML = items.length ? items.map((it) => `
                    <div class="notif-item ${it.leida ? '' : 'unread'}" data-nid="${it.id}">
                        <div class="notif-item-head">
                            <strong>${esc(it.titulo)}</strong>
                            <div style="display:flex;align-items:center;gap:6px;">
                                <small>${esc((it.creado_en || '').slice(5, 16))}</small>
                                <button type="button" class="notif-del-btn" data-id="${it.id}" title="Eliminar">&times;</button>
                            </div>
                        </div>
                        <p>${esc(it.mensaje)}</p>
                    </div>
                `).join('') : '<div class="notif-empty">Sin notificaciones.</div>';

                list.querySelectorAll('.notif-del-btn').forEach(btn => {
                    btn.addEventListener('click', async (e) => {
                        e.stopPropagation();
                        try {
                            await post('api/notificaciones.php?action=delete_one', { id: Number(btn.dataset.id) });
                            btn.closest('.notif-item')?.remove();
                            loadNotifications(false);
                        } catch (err) { toast(err.message, 'error'); }
                    });
                });
            }
        } catch (_) {}
    }

    if (isAdminPortal) {
        btnNotif?.addEventListener('click', () => {
            const wasOpen = notifDrawer.classList.contains('open');
            closeDrawers();
            if (!wasOpen) { notifDrawer.classList.add('open'); drawerBackdrop?.classList.add('open'); loadNotifications(false); }
        });
        document.getElementById('btnCloseNotif')?.addEventListener('click', closeDrawers);
        document.getElementById('btnNotifReadAll')?.addEventListener('click', async () => {
            await post('api/notificaciones.php?action=read_all', {});
            loadNotifications(false);
        });
        document.getElementById('btnNotifClearAll')?.addEventListener('click', async () => {
            if (!confirm('¿Vaciar todas las notificaciones?')) return;
            try {
                await post('api/notificaciones.php?action=delete_all', {});
                toast('Notificaciones eliminadas.', 'success');
                loadNotifications(false);
            } catch (err) { toast(err.message, 'error'); }
        });
        initServiceWorker();
        loadNotifications(true);
    }

    // Instant realtime pulse (every 1.5s, non-blocking) + 0ms BroadcastChannel
    let pulseBusy = false;
    let lastStoreRev = '';
    let lastPendingReqs = -1;
    async function realtimePulse() {
        if (pulseBusy || document.hidden) return;
        pulseBusy = true;
        try {
            const res = await fetch('api/realtime.php?in_store=1', { method: 'GET', credentials: 'include', cache: 'no-store' });
            const json = await res.json().catch(() => null);
            if (!json || !json.ok || !json.data) return;
            const d = json.data;
            if (d.store_blocked) {
                window.location.href = 'tiendas_empleado.html?blocked=1';
                return;
            }

            if (window.APP_BOOT?.ui) {
                if (typeof d.yape_qr_url === 'string') window.APP_BOOT.ui.yape_qr_url = d.yape_qr_url;
                if (d.nombre_bodega) window.APP_BOOT.ui.nombre_bodega = d.nombre_bodega;
            }

            const revChanged = Boolean(d.store_rev) && lastStoreRev !== '' && d.store_rev !== lastStoreRev;
            if (d.store_rev) lastStoreRev = d.store_rev;

            if (isAdminPortal) {
                const maxId = Number(d.notif_max_id || 0);
                const unread = Number(d.notif_unread || 0);
                const badge = document.getElementById('notifBadge');
                if (badge && !notifCfg.silenciar_todo) {
                    badge.textContent = unread > 99 ? '99+' : String(unread);
                    badge.style.display = unread > 0 ? 'flex' : 'none';
                }
                if (maxId > lastNotifId) {
                    await loadNotifications(!notifDrawer?.classList.contains('open'));
                }
                const monTab = document.getElementById('usrTabMonitor');
                if (monTab && monTab.style.display !== 'none') {
                    document.getElementById('btnRefreshMonitor')?.click();
                }
                const pendNow = Number(d.pending_requests || 0);
                if (lastPendingReqs !== -1 && pendNow !== lastPendingReqs) {
                    const solTab = document.getElementById('optTabSolicitudes');
                    if (solTab && solTab.style.display !== 'none') {
                        document.getElementById('btnRefreshOptReqs')?.click();
                    }
                }
                lastPendingReqs = pendNow;
            }

            if (revChanged) {
                window.dispatchEvent(new CustomEvent('bodega:realtime', { detail: d }));
            }
        } catch (_) {
        } finally {
            pulseBusy = false;
        }
    }

    realtimePulse();
    setInterval(realtimePulse, 1500);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) realtimePulse(); });
    window.addEventListener('focus', realtimePulse);
    syncChannel?.addEventListener('message', () => { realtimePulse(); });
    window.addEventListener('pagehide', () => {
        broadcastSync('offline');
        
    });

    async function openMyProfileModal() {
        try {
            const data = await get('api/presencia.php?action=mi_perfil');
            const p = data.perfil || window.APP_BOOT.user || {};
            const cambios = data.cambios || [];
            const avatarHtml = p.google_foto
                ? `<img src="${esc(p.google_foto)}" referrerpolicy="no-referrer" class="profile-modal-avatar">`
                : `<div class="profile-modal-avatar fallback">${esc((p.apodo || p.nombre || 'U').slice(0, 2).toUpperCase())}</div>`;

            openModal('MI PERFIL', `
                <div class="profile-modal-head">
                    ${avatarHtml}
                    <div>
                        <div style="display:flex;align-items:center;gap:8px;">
                            <strong style="font-size:17px;">${esc(p.apodo || p.nombre)}</strong>
                            <span class="online-pill"><span class="online-dot"></span> En linea</span>
                        </div>
                        <div class="mono" style="font-size:12px;color:var(--ui-muted);">@${esc(p.username)} &bull; ${esc(p.rol)}</div>
                        ${p.email ? `<div style="font-size:12px;color:var(--ui-primary);margin-top:2px;">${esc(p.email)}</div>` : ''}
                    </div>
                </div>
                <form id="formMyProfile" style="margin-top:14px;">
                    <div class="form-grid">
                        <div class="form-group">
                            <label>Apodo</label>
                            <input type="text" id="mpApodo" class="ui-input" value="${esc(p.apodo || p.nombre || '')}" required minlength="2" maxlength="80">
                        </div>
                        <div class="form-group">
                            <label>Usuario (@user)</label>
                            <input type="text" id="mpUser" class="ui-input mono" value="${esc(p.username || '')}" required minlength="3" maxlength="40">
                        </div>
                        <div class="form-group" style="grid-column:1 / -1;">
                            <label>Nueva contraseña (opcional)</label>
                            <input type="password" id="mpPass" class="ui-input mono" placeholder="Mínimo 6 caracteres" minlength="6">
                        </div>
                    </div>
                    <button type="submit" class="ui-btn primary full" style="margin-top:10px;">Guardar</button>
                </form>
                ${cambios.length ? `
                    <div style="margin-top:14px;border-top:1px solid var(--ui-border);padding-top:10px;">
                        <div style="display:flex;flex-direction:column;gap:6px;max-height:130px;overflow-y:auto;">
                            ${cambios.map(c => `
                                <div class="mono" style="font-size:11.5px;display:flex;justify-content:space-between;gap:8px;padding:6px 8px;border-radius:8px;background:rgba(148,163,184,0.08);">
                                    <span><b>${esc(c.campo)}:</b> ${esc(c.valor_anterior)} &rarr; <b>${esc(c.valor_nuevo)}</b></span>
                                    <span style="color:var(--ui-muted);">${esc((c.creado_en || '').slice(5, 16))}</span>
                                </div>
                            `).join('')}
                        </div>
                    </div>
                ` : ''}
            `, () => {
                document.getElementById('formMyProfile')?.addEventListener('submit', async (e) => {
                    e.preventDefault();
                    try {
                        const res = await post('api/presencia.php?action=perfil', {
                            apodo: document.getElementById('mpApodo').value.trim(),
                            username: document.getElementById('mpUser').value.trim(),
                            password: document.getElementById('mpPass')?.value || ''
                        });
                        if (res.user) {
                            window.APP_BOOT.user = res.user;
                            const topAp = document.getElementById('topEmpApodo');
                            const topUs = document.getElementById('topEmpUser');
                            const sbAp = document.getElementById('sidebarUserApodo');
                            const sbUs = document.getElementById('sidebarUserHandle');
                            if (topAp) topAp.textContent = res.user.apodo || res.user.nombre;
                            if (topUs) topUs.textContent = '@' + res.user.username;
                            if (sbAp) sbAp.textContent = res.user.apodo || res.user.nombre;
                            if (sbUs) sbUs.textContent = '@' + res.user.username + ' • ' + res.user.rol;
                        }
                        broadcastSync('perfil');
                        toast('Perfil actualizado.', 'success');
                        closeModal();
                    } catch (err) {
                        toast(err.message, 'error');
                    }
                });
            });
        } catch (err) {
            toast(err.message, 'error');
        }
    }

    document.getElementById('btnOpenMyProfile')?.addEventListener('click', openMyProfileModal);
    document.getElementById('sidebarUserChip')?.addEventListener('click', openMyProfileModal);

    window.BodegaV12 = {
        getNotifConfig: () => ({ ...notifCfg }),
        saveNotifConfig,
        requestPushPermission,
        refreshNotifications: () => loadNotifications(true),
        broadcastSync,
        optionsList: NOTIF_OPTIONS,
        openMyProfileModal,
        notifyTest: async () => {
            if (!isAdminPortal) return;
            await post('api/notificaciones.php?action=create', {
                tipo: 'ventas', titulo: 'Alerta de Prueba',
                mensaje: 'Las notificaciones están activas.', modulo: 'dashboard'
            });
            notifySystem('Alerta de Prueba', 'Las notificaciones están activas.');
            loadNotifications(true);
        }
    };

    // -------------------------------------------------------------------------
    // Welcome animation on login + Spotlight Tutorial (once per Gmail / user)
    // -------------------------------------------------------------------------
    function playWelcomeSplash() {
        return new Promise((resolve) => {
            if (!window.APP_BOOT?.showWelcome) {
                resolve();
                return;
            }
            const u = window.APP_BOOT.user || {};
            const ui = window.APP_BOOT.ui || {};
            const nombre = friendlyFirstName();
            const tienda = ui.nombre_bodega || window.APP_BOOT.tienda?.nombre || 'Tu Tienda';
            const avatar = u.google_foto
                ? `<img src="${esc(u.google_foto)}" referrerpolicy="no-referrer" alt="Perfil">`
                : (ui.logo_url
                    ? `<img src="${esc(ui.logo_url)}" alt="Logo">`
                    : `<span>${esc(nombre.slice(0, 2).toUpperCase())}</span>`);

            const splash = document.createElement('div');
            splash.id = 'welcomeSplash';
            splash.className = 'welcome-splash';
            splash.innerHTML = `
                <div class="welcome-card">
                    <div class="welcome-ring">
                        <div class="welcome-avatar">${avatar}</div>
                    </div>
                    <div class="welcome-kicker">Bienvenido de vuelta</div>
                    <h2 class="welcome-name">¡Hola, ${esc(nombre)}!</h2>
                    <div class="welcome-store">${esc(tienda)}</div>
                    <div class="welcome-bar"><span></span></div>
                </div>
            `;
            document.body.appendChild(splash);

            let closed = false;
            const finish = () => {
                if (closed) return;
                closed = true;
                splash.classList.add('out');
                setTimeout(() => {
                    splash.remove();
                    resolve();
                }, 420);
            };

            splash.addEventListener('click', finish);
            setTimeout(finish, 1750);
        });
    }

    // -------------------------------------------------------------------------
    // Corner Info (`i`) Popover System — explains every option in 1-2 crisp lines
    // -------------------------------------------------------------------------
    const INFO_COPY = {
        dashboard: {
            title: 'Inicio (Panel General)',
            desc: 'Resumen en vivo de tus ventas del día, ganancia neta, gráfica comparativa (Ventas vs Costo vs Ganancia) y accesos rápidos.'
        },
        ventas: {
            title: 'Vender (Caja POS)',
            desc: 'Cobra prendas buscando o escaneando su QR desde el celular, divide pagos (Efectivo, Yape con QR en pantalla, Plin, BCP, Tarjeta o Fiado) e imprime o descarga la boleta.'
        },
        caja: {
            title: 'Caja del día',
            desc: 'Abre tu turno con el efectivo inicial, anota gastos/ingresos de caja chica y realiza el cierre para comprobar si el cajón cuadró exacto.'
        },
        clientes_credito: {
            title: 'Fiados y Abonos',
            desc: 'Registra clientes que compran al crédito, controla sus límites y anota sus abonos en Efectivo, Yape o Plin.'
        },
        productos: {
            title: 'Prendas (Catálogo)',
            desc: 'Crea y edita ropa con foto, talla, color, marca, precio y código QR numérico para escanearla rápido desde el celular.'
        },
        inventario: {
            title: 'Stock (Inventario)',
            desc: 'Mira cuántas unidades quedan por talla/color, filtra agotados, exporta PDF/Excel y agrega nuevos ingresos de stock.'
        },
        categorias: {
            title: 'Categorías',
            desc: 'Organiza tu ropa por tipos (Polos, Jeans, Casacas, Vestidos, Calzado, Accesorios) con color propio.'
        },
        lotes: {
            title: 'Ingresos y Colecciones',
            desc: 'Historial detallado de lotes o colecciones ingresadas con costos unitarios y proveedores.'
        },
        kardex: {
            title: 'Kardex',
            desc: 'Registro cronológico de cada entrada y salida de prendas (ventas, ingresos de stock y anulaciones).'
        },
        reportes: {
            title: 'Reportes',
            desc: 'Consulta ventas por rango de fechas, ranking de prendas más vendidas y exporta reportes a PDF o Excel.'
        },
        modulos: {
            title: 'Elegir menú',
            desc: 'Activa u oculta apartados del menú lateral para dejar tu panel limpio solo con lo que usas diario.'
        },
        personalizacion: {
            title: 'Opciones de Tienda',
            desc: 'Cambia colores, moneda (Soles, Euros, Dólares, etc.), sube tu logo y QR de Yape, aprueba solicitudes de vendedores y configura tu Asistente IA.'
        },
        usuarios: {
            title: 'Usuarios y Equipo',
            desc: 'Revisa qué vendedores están conectados en vivo, ajusta sus permisos por módulo y consulta cambios de perfil.'
        },
        opt_basico: {
            title: 'Opciones y UI',
            desc: 'Elige tema oscuro/claro, paleta de colores, fondo, moneda automática (S/, €, $, etc.) y sube tu QR de Yape.'
        },
        opt_solicitudes: {
            title: 'Solicitudes y Acceso',
            desc: 'Copia o cambia el ID especial de tu tienda, activa aprobación obligatoria y acepta o quita cuentas de Google.'
        },
        opt_notificaciones: {
            title: 'Notificaciones',
            desc: 'Elige qué alertas recibir (ventas, stock bajo, caja, fiados) o siléncialas cuando necesites.'
        },
        opt_ia: {
            title: 'Asistente IA',
            desc: 'Cambia el nombre de tu asistente de moda interno que responde sobre ventas, tallas, permisos y combinaciones.'
        },
        opt_historial: {
            title: 'Historial y Limpieza',
            desc: 'Borra selectivamente historiales antiguos (ventas, kardex, cierres, auditoría) confirmando con tu clave.'
        },
        opt_seguridad: {
            title: 'Seguridad y Cifrado E2EE',
            desc: 'Verifica el cifrado AES-256-GCM en vivo, configura tu clave maestra estilo WhatsApp y vincula tu base Supabase + Google Auth.'
        },
        opt_avanzado: {
            title: 'Opciones Avanzadas',
            desc: 'Edita datos fiscales para boletas (RUC, dirección, lema), densidad de interfaz y logotipo interno de la tienda.'
        }
    };

    let activeInfoPop = null;
    let activeInfoKey = '';

    function closeInfoPopover() {
        if (activeInfoPop) {
            activeInfoPop.classList.add('out');
            const el = activeInfoPop;
            activeInfoPop = null;
            activeInfoKey = '';
            setTimeout(() => el.remove(), 180);
        }
    }

    function openInfoPopover(triggerEl, key) {
        const meta = INFO_COPY[key];
        if (!meta) return;
        if (activeInfoPop && activeInfoKey === key) {
            closeInfoPopover();
            return;
        }
        closeInfoPopover();

        const pop = document.createElement('div');
        pop.className = 'info-popover';
        pop.innerHTML = `
            <div class="info-popover-head">
                <strong>${esc(meta.title)}</strong>
                <button type="button" class="info-popover-x" aria-label="Cerrar">&times;</button>
            </div>
            <p>${esc(meta.desc)}</p>
        `;
        document.body.appendChild(pop);
        activeInfoPop = pop;
        activeInfoKey = key;

        const r = triggerEl.getBoundingClientRect();
        const pw = Math.min(285, window.innerWidth - 24);
        pop.style.width = pw + 'px';
        const ph = pop.offsetHeight || 96;

        let left = r.right + 12;
        let top = r.top + r.height / 2 - ph / 2;
        if (left + pw > window.innerWidth - 12) {
            left = Math.max(12, r.left - pw - 12);
        }
        if (left < 12) {
            left = Math.max(12, Math.min(window.innerWidth - pw - 12, r.left + r.width / 2 - pw / 2));
            top = r.bottom + 10;
        }
        top = Math.max(12, Math.min(window.innerHeight - ph - 12, top));
        pop.style.left = left + 'px';
        pop.style.top = top + 'px';

        pop.querySelector('.info-popover-x')?.addEventListener('click', (e) => {
            e.stopPropagation();
            closeInfoPopover();
        });
    }

    document.addEventListener('click', (e) => {
        const infoBtn = e.target.closest?.('.opt-info-btn');
        if (infoBtn) {
            e.preventDefault();
            e.stopPropagation();
            openInfoPopover(infoBtn, infoBtn.dataset.infoKey || '');
            return;
        }
        if (activeInfoPop && !activeInfoPop.contains(e.target)) {
            closeInfoPopover();
        }
    }, true);

    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') closeInfoPopover();
    });

    // -------------------------------------------------------------------------
    // Upgraded Spotlight Tutorial (once per Gmail automatically, replayable anytime)
    // -------------------------------------------------------------------------
    function startSpotlightTutorial(forceReplay = false) {
        const portal = window.APP_BOOT?.portal === 'admin' ? 'admin' : 'empleado';
        const u = window.APP_BOOT?.user || {};
        const identKey = (u.email || u.username || String(u.id || '0')).toLowerCase().trim();
        const lsKey = `ropa_tut_v1_${portal}_${identKey}`;

        let seenLocal = false;
        try { seenLocal = localStorage.getItem(lsKey) === '1'; } catch (_) {}

        if (!forceReplay && (!window.APP_BOOT?.showTutorial || seenLocal)) {
            return;
        }

        const existing = document.getElementById('tourLayer');
        if (existing) existing.remove();
        closeInfoPopover();

        const stepsAdmin = [
            {
                sel: '#btnOpenAI',
                badge: 'INTELIGENCIA INTERNA',
                title: 'Tu Asistente IA',
                desc: 'Muy importante: háblale como a una persona normal sobre ventas, calificaciones del día, tallas, combinaciones de ropa o cómo usar cualquier función.',
                circle: true
            },
            {
                sel: '#mainNav .nav-item[data-module="ventas"]',
                badge: 'DÍA A DÍA',
                title: 'Vender',
                desc: 'Aquí cobras prendas, escaneas QR con el celular, muestras tu QR de Yape y divides pagos entre Efectivo, Yape, Plin, BCP o Tarjeta.'
            },
            {
                sel: '#mainNav .nav-item[data-module="productos"]',
                badge: 'CATÁLOGO',
                title: 'Prendas',
                desc: 'Sube tu ropa con foto, talla, color y un código QR numérico para agregarla a la canasta al instante desde tu celular.'
            },
            {
                sel: '#mainNav .nav-item[data-module="inventario"]',
                badge: 'CONTROL',
                title: 'Stock',
                desc: 'Revisa existencias por talla y color, detecta prendas agotadas y registra nuevos ingresos en un clic.'
            },
            {
                sel: '#mainNav .nav-item[data-module="personalizacion"]',
                badge: 'CONFIGURACIÓN',
                title: 'Opciones',
                desc: 'Elige tu moneda (Soles, Euros, Dólares, etc.), sube tu QR de Yape, cambia colores y aprueba solicitudes de vendedores.'
            },
            {
                sel: '#mainNav .nav-item .opt-info-btn',
                badge: 'AYUDA RÁPIDA',
                title: 'Íconos de Información (i)',
                desc: 'Cada opción tiene un pequeño ícono "i" en la esquina: tócalo cuando quieras para saber exactamente qué hace ese apartado.',
                circle: true
            }
        ];

        const stepsEmpleado = [
            {
                sel: '#btnOpenAI',
                badge: 'INTELIGENCIA INTERNA',
                title: 'Tu Asistente IA',
                desc: 'Muy importante: pregúntale por tallas disponibles, combinaciones de ropa, tus permisos, vueltos rápidos o dudas mientras atiendes.',
                circle: true
            },
            {
                sel: '#mainNav .nav-item[data-module="ventas"]',
                badge: 'MOSTRADOR',
                title: 'Vender',
                desc: 'Toca o escanea prendas, cobra con Efectivo, Yape (con el QR en pantalla), Plin o Tarjeta e imprime la boleta.'
            },
            {
                sel: '#mainNav .nav-item[data-module="caja"]',
                badge: 'TURNO',
                title: 'Caja del día',
                desc: 'Abre tu turno con el efectivo inicial antes de cobrar y realiza el cierre al terminar.'
            },
            {
                sel: '#mainNav .nav-item[data-module="productos"]',
                badge: 'CATÁLOGO',
                title: 'Prendas',
                desc: 'Busca cualquier prenda por nombre, talla, color o código QR para confirmar disponibilidad.'
            },
            {
                sel: '#mainNav .nav-item .opt-info-btn',
                badge: 'AYUDA RÁPIDA',
                title: 'Íconos de Información (i)',
                desc: 'Toca el pequeño ícono "i" en la esquina de cualquier opción para recordar qué hace sin salir de tu pantalla.',
                circle: true
            }
        ];

        const rawSteps = portal === 'admin' ? stepsAdmin : stepsEmpleado;
        const steps = rawSteps.filter((st) => {
            const el = document.querySelector(st.sel);
            return el && el.style.display !== 'none';
        });
        if (!steps.length) return;

        let idx = 0;
        let marked = false;
        const markSeen = () => {
            if (marked) return;
            marked = true;
            try { localStorage.setItem(lsKey, '1'); } catch (_) {}
            post('api/presencia.php?action=tutorial_visto', { portal }).catch(() => {});
        };

        const layer = document.createElement('div');
        layer.id = 'tourLayer';
        layer.className = 'tour-layer';
        layer.innerHTML = `
            <button type="button" class="tour-close-x" id="tourCloseBtn" title="Omitir tutorial">&times;</button>
            <div class="tour-ring" id="tourRing"></div>
            <div class="tour-card" id="tourCard">
                <div class="tour-prog-track"><span class="tour-prog-fill" id="tourProgFill"></span></div>
                <div class="tour-meta-row">
                    <span class="tour-badge mono" id="tourBadge"></span>
                    <span class="tour-step-tag mono" id="tourStepTag">1 / ${steps.length}</span>
                </div>
                <h3 class="tour-title" id="tourTitle"></h3>
                <p class="tour-desc" id="tourDesc"></p>
                <div class="tour-footer">
                    <div class="tour-dots" id="tourDots"></div>
                    <div class="tour-actions">
                        <button type="button" class="ui-btn ghost xs" id="tourPrevBtn">Atrás</button>
                        <button type="button" class="ui-btn primary sm" id="tourNextBtn">Siguiente</button>
                    </div>
                </div>
            </div>
        `;
        document.body.appendChild(layer);

        const ring = layer.querySelector('#tourRing');
        const card = layer.querySelector('#tourCard');
        const sidebar = document.getElementById('sidebar');
        const sidebarBackdrop = document.getElementById('sidebarBackdrop');

        const onKey = (e) => {
            if (e.key === 'Escape') closeTour();
            else if (e.key === 'ArrowRight' || e.key === 'Enter') {
                e.preventDefault();
                if (idx < steps.length - 1) { idx++; renderStep(); }
                else closeTour();
            } else if (e.key === 'ArrowLeft' && idx > 0) {
                e.preventDefault();
                idx--; renderStep();
            }
        };

        const closeTour = () => {
            markSeen();
            window.removeEventListener('resize', positionStep);
            window.removeEventListener('keydown', onKey);
            if (window.innerWidth <= 960 && sidebar) {
                sidebar.classList.remove('open');
                sidebarBackdrop?.classList.remove('open');
            }
            layer.classList.add('out');
            setTimeout(() => layer.remove(), 260);
        };

        const positionStep = () => {
            const st = steps[idx];
            if (!st) return;
            const target = document.querySelector(st.sel);
            if (!target) return;

            const isInSidebar = Boolean(target.closest('#sidebar'));
            if (window.innerWidth <= 960 && sidebar) {
                sidebar.classList.toggle('open', isInSidebar);
                sidebarBackdrop?.classList.toggle('open', isInSidebar);
            }

            target.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'nearest' });

            const place = () => {
                const rect = target.getBoundingClientRect();
                const pad = st.circle ? 12 : 8;
                const w = Math.max(rect.width + pad * 2, st.circle ? 46 : 80);
                const h = Math.max(rect.height + pad * 2, st.circle ? 46 : 38);
                const left = Math.max(8, rect.left + rect.width / 2 - w / 2);
                const top = Math.max(8, rect.top + rect.height / 2 - h / 2);

                ring.style.width = w + 'px';
                ring.style.height = h + 'px';
                ring.style.left = left + 'px';
                ring.style.top = top + 'px';
                ring.style.borderRadius = st.circle ? '999px' : '14px';

                const cardW = Math.min(350, window.innerWidth - 28);
                card.style.width = cardW + 'px';
                const cardH = card.offsetHeight || 190;

                let cLeft = left + w / 2 - cardW / 2;
                let cTop = top + h + 18;

                if (isInSidebar && window.innerWidth > 960) {
                    cLeft = left + w + 22;
                    cTop = Math.max(20, Math.min(window.innerHeight - cardH - 20, top + h / 2 - cardH / 2));
                } else {
                    if (cTop + cardH > window.innerHeight - 18) {
                        cTop = Math.max(18, top - cardH - 18);
                    }
                    cLeft = Math.max(14, Math.min(window.innerWidth - cardW - 14, cLeft));
                }

                card.style.left = cLeft + 'px';
                card.style.top = cTop + 'px';
            };

            setTimeout(place, isInSidebar && window.innerWidth <= 960 ? 220 : 40);
        };

        const renderStep = () => {
            const st = steps[idx];
            layer.querySelector('#tourBadge').textContent = st.badge || 'GUÍA';
            layer.querySelector('#tourStepTag').textContent = `${idx + 1} / ${steps.length}`;
            layer.querySelector('#tourTitle').textContent = st.title;
            layer.querySelector('#tourDesc').textContent = st.desc;
            const pct = Math.round(((idx + 1) / steps.length) * 100);
            layer.querySelector('#tourProgFill').style.width = pct + '%';

            const prevBtn = layer.querySelector('#tourPrevBtn');
            const nextBtn = layer.querySelector('#tourNextBtn');
            prevBtn.style.display = idx === 0 ? 'none' : 'inline-flex';
            nextBtn.textContent = idx === steps.length - 1 ? '¡Empezar!' : 'Siguiente →';

            layer.querySelector('#tourDots').innerHTML = steps.map((_, i) =>
                `<span class="tour-dot ${i === idx ? 'on' : ''}"></span>`
            ).join('');

            positionStep();
        };

        layer.querySelector('#tourCloseBtn').addEventListener('click', closeTour);
        layer.querySelector('#tourPrevBtn').addEventListener('click', () => {
            if (idx > 0) { idx--; renderStep(); }
        });
        layer.querySelector('#tourNextBtn').addEventListener('click', () => {
            if (idx < steps.length - 1) { idx++; renderStep(); }
            else closeTour();
        });
        window.addEventListener('resize', positionStep);
        window.addEventListener('keydown', onKey);

        renderStep();
    }

    if (window.BodegaV12) {
        window.BodegaV12.replayTutorial = () => startSpotlightTutorial(true);
    }

    setTimeout(async () => {
        await playWelcomeSplash();
        setTimeout(() => startSpotlightTutorial(false), 260);
    }, 120);

};
