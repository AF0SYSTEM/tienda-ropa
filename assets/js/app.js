window.initRopaApp = () => {

    const boot = window.APP_BOOT;
    const isAdmin = boot.user?.rol === 'ADMIN';
    const { get, post, put, del, toast, esc, money, dt, openModal, closeModal } = window.AppAPI;
    const ico = (name, size = 16, cls = '') => window.AppIcons.get(name, size, cls);

    const state = {
        module: boot.defaultModule || 'dashboard',
        ui: boot.ui || {},
        charts: [],
        posCart: [],
        posProducts: [],
        posCategories: [],
        posClients: [],
        posSelectedClientId: '',
        cajaAbierta: null,
        posCamTimer: null
    };

    const storeDefaultCountry = () => window.PhoneFormatter
        ? window.PhoneFormatter.countryFromCurrency(state.ui?.moneda || window.APP_BOOT?.ui?.moneda || 'PEN')
        : 'PE';

    function openQuickClientModal(onSaved) {
        const defC = storeDefaultCountry();
        openModal('Nuevo cliente rápido (opcional)', `
            <form id="formQuickClientPos">
                <div class="form-grid">
                    <div class="form-group">
                        <label>Nombre completo *</label>
                        <input type="text" id="qcNombre" class="ui-input" placeholder="Ej: Ana Torres" required autofocus>
                    </div>
                    <div class="form-group">
                        <label>Teléfono (opcional)</label>
                        <div class="phone-input-group">
                            <select id="qcTelCountry" class="ui-select mono phone-country-sel">${window.PhoneFormatter ? window.PhoneFormatter.renderCountryOptions(defC) : '<option value="PE">PE +51</option>'}</select>
                            <input type="tel" id="qcTel" class="ui-input mono" autocomplete="tel">
                        </div>
                    </div>
                    <div class="form-group">
                        <label>DNI / Documento (opcional)</label>
                        <input type="text" id="qcDoc" class="ui-input mono" placeholder="Opcional">
                    </div>
                    <div class="form-group">
                        <label>Límite de crédito (opcional)</label>
                        <input type="number" id="qcLimite" class="ui-input mono" value="500" min="0" step="10">
                    </div>
                </div>
                <button type="submit" class="ui-btn primary full" style="margin-top:10px;">${ico('check', 15)} Guardar y seleccionar</button>
            </form>
        `, () => {
            const telEl = document.getElementById('qcTel');
            const selEl = document.getElementById('qcTelCountry');
            window.PhoneFormatter?.bindInput(telEl, () => selEl.value, selEl);
            document.getElementById('formQuickClientPos').addEventListener('submit', async (e) => {
                e.preventDefault();
                const telVal = telEl.value.trim();
                if (window.PhoneFormatter && !window.PhoneFormatter.isValid(telVal, selEl.value, true)) {
                    toast(window.PhoneFormatter.validationMessage(selEl.value), 'error');
                    telEl.focus();
                    return;
                }
                const submitBtn = e.currentTarget.querySelector('[type="submit"]');
                submitBtn.disabled = true;
                try {
                    const res = await post('api/clientes.php', {
                        nombre_completo: document.getElementById('qcNombre').value.trim(),
                        telefono: telVal,
                        documento_identidad: document.getElementById('qcDoc').value.trim(),
                        limite_credito: Number(document.getElementById('qcLimite').value || 0),
                        dia_corte_mes: 30
                    });
                    const created = res.cliente || res;
                    toast('Cliente registrado correctamente.', 'success');
                    closeModal();
                    if (typeof onSaved === 'function') await onSaved(created);
                } catch (err) {
                    toast(err.message, 'error');
                    submitBtn.disabled = false;
                }
            });
        });
    }

    const THEME_MODES = {
        dark: { modo_tema: 'dark', color_fondo: '#09090b', color_panel: '#141418', color_texto: '#f1f5f9' },
        light: { modo_tema: 'light', color_fondo: '#f8fafc', color_panel: '#ffffff', color_texto: '#0f172a' }
    };

    const THEME_PRESETS = [
        { id: 'carmesi',   nombre: 'Carmesí Dark',   modo_tema: 'dark',  color_primario: '#f43f5e', color_fondo: '#09090b', color_panel: '#141418', color_texto: '#f1f5f9' },
        { id: 'zafiro',    nombre: 'Zafiro Pro',     modo_tema: 'dark',  color_primario: '#3b82f6', color_fondo: '#090d16', color_panel: '#111827', color_texto: '#f1f5f9' },
        { id: 'esmeralda', nombre: 'Esmeralda POS',  modo_tema: 'dark',  color_primario: '#10b981', color_fondo: '#07110e', color_panel: '#0f1d18', color_texto: '#ecfdf5' },
        { id: 'violeta',   nombre: 'Violeta Neon',   modo_tema: 'dark',  color_primario: '#a855f7', color_fondo: '#0b0814', color_panel: '#161126', color_texto: '#f5f3ff' },
        { id: 'ambar',     nombre: 'Ámbar Boutique', modo_tema: 'dark',  color_primario: '#f59e0b', color_fondo: '#100d08', color_panel: '#1b160e', color_texto: '#fef3c7' },
        { id: 'grafito',   nombre: 'Grafito Minimal',modo_tema: 'dark',  color_primario: '#e4e4e7', color_fondo: '#09090b', color_panel: '#18181b', color_texto: '#fafafa' },
        { id: 'claro',     nombre: 'Blanco Minimal', modo_tema: 'light', color_primario: '#e11d48', color_fondo: '#f8fafc', color_panel: '#ffffff', color_texto: '#0f172a' },
        { id: 'azul_claro',nombre: 'Azul Claro',     modo_tema: 'light', color_primario: '#2563eb', color_fondo: '#f1f5f9', color_panel: '#ffffff', color_texto: '#0f172a' }
    ];

    const CLOTHING_SIZES = ['Única', 'XS', 'S', 'M', 'L', 'XL', 'XXL', '26', '28', '30', '32', '34', '36', '38', '40', '42', '44'];
    const CURRENCIES = [
        { code: 'PEN', symbol: 'S/',   label: 'S/ — Soles Peruanos (PEN)' },
        { code: 'USD', symbol: '$',    label: '$ — Dólares (USD)' },
        { code: 'EUR', symbol: '€',    label: '€ — Euros (EUR)' },
        { code: 'CLP', symbol: 'CLP$', label: 'CLP$ — Pesos Chilenos (CLP)' },
        { code: 'MXN', symbol: 'MX$',  label: 'MX$ — Pesos Mexicanos (MXN)' },
        { code: 'COP', symbol: 'COP$', label: 'COP$ — Pesos Colombianos (COP)' },
        { code: 'ARS', symbol: 'ARS$', label: 'ARS$ — Pesos Argentinos (ARS)' },
        { code: 'BOB', symbol: 'Bs',   label: 'Bs — Bolivianos (BOB)' },
        { code: 'BRL', symbol: 'R$',   label: 'R$ — Reales Brasileños (BRL)' },
        { code: 'GBP', symbol: '£',    label: '£ — Libras Esterlinas (GBP)' }
    ];
    const currencySymbolOf = (code) => (CURRENCIES.find(x => x.code === code) || CURRENCIES[0]).symbol;

    const MODULE_META = {
        modulos: ['Menú', ''],
        dashboard: ['Inicio', ''],
        ventas: ['Vender', ''],
        caja: ['Caja', ''],
        clientes_credito: ['Fiados', ''],
        productos: ['Prendas', ''],
        inventario: ['Stock', ''],
        lotes: ['Ingresos', ''],
        kardex: ['Kardex', ''],
        categorias: ['Categorías', ''],
        reportes: ['Reportes', ''],
        personalizacion: ['Opciones', ''],
        usuarios: ['Usuarios', '']
    };

    const STORE_MODS_KEY = 'ropa_modulos_t' + (boot.tiendaId || 1);

    function loadVisibleModules() {
        const defaults = {};
        const advancedHidden = ['lotes', 'kardex', 'reportes'];
        (boot.allowedNav || []).forEach(it => { defaults[it.id] = !advancedHidden.includes(it.id); });
        let saved = null;
        if (boot.ui && boot.ui.modulos_visibles && typeof boot.ui.modulos_visibles === 'object') {
            saved = boot.ui.modulos_visibles;
        } else {
            try {
                const raw = localStorage.getItem(STORE_MODS_KEY);
                if (raw) saved = JSON.parse(raw);
            } catch (_) {}
        }
        const merged = { ...defaults, ...(saved || {}) };
        merged.modulos = true;
        if (defaults.personalizacion) merged.personalizacion = true;
        return merged;
    }

    state.visibleModules = loadVisibleModules();

    function applyVisibleModules() {
        const vis = state.visibleModules || {};
        document.querySelectorAll('#mainNav .nav-item').forEach(btn => {
            const mod = btn.dataset.module;
            const alwaysShow = mod === 'modulos' || mod === 'personalizacion';
            const show = alwaysShow || vis[mod] !== false;
            btn.style.display = show ? 'flex' : 'none';
        });
        document.querySelectorAll('#mainNav .nav-group-label').forEach(lbl => {
            const grp = lbl.dataset.navGroup;
            const anyVisible = Array.from(document.querySelectorAll(`#mainNav .nav-item[data-group="${grp}"]`))
                .some(el => el.style.display !== 'none');
            lbl.style.display = anyVisible ? 'block' : 'none';
        });
    }

    function stopPosPollers() {
        if (state.posCamTimer) {
            clearInterval(state.posCamTimer);
            state.posCamTimer = null;
        }
    }

    function mountStaticIcons() {
        document.querySelectorAll('[data-nav-icon]').forEach(el => {
            el.innerHTML = ico(el.dataset.navIcon, 16);
        });
        document.querySelectorAll('[data-mbn-icon]').forEach(el => {
            el.innerHTML = ico(el.dataset.mbnIcon, 20);
        });
        const btnLogout = document.getElementById('btnLogout');
        if (btnLogout) btnLogout.innerHTML = `${ico('logout', 15)} CERRAR SESION`;
        const btnSw = document.getElementById('btnSwitchStore');
        if (btnSw) btnSw.innerHTML = `${ico('store', 14)} Cambiar Local / Tienda`;
        const btnCam = document.getElementById('btnCameraPermQuick');
        if (btnCam) btnCam.innerHTML = ico('camera', 17);
        updateQuickThemeIcon();
        applyVisibleModules();
    }

    function updateQuickThemeIcon() {
        const btn = document.getElementById('btnQuickTheme');
        if (!btn) return;
        const isDark = (state.ui.modo_tema || 'dark') === 'dark';
        btn.innerHTML = isDark ? ico('sun', 17) : ico('moon', 17);
        btn.title = isDark ? 'Cambiar a modo claro' : 'Cambiar a modo oscuro';
    }

    function clearCharts() {
        state.charts.forEach(c => { try { c.destroy(); } catch (_) {} });
        state.charts = [];
    }

    function applyTheme(cfg) {
        state.ui = { ...state.ui, ...cfg };
        window.APP_BOOT.ui = state.ui;
        document.documentElement.setAttribute('data-theme', state.ui.modo_tema || 'dark');
        document.documentElement.setAttribute('data-density', state.ui.densidad_ui || 'normal');
        document.body.classList.remove('tech-grid');
        document.body.setAttribute('data-pattern', state.ui.patron_fondo || 'cuadricula');

        const styleEl = document.getElementById('dynamicThemeStyle');
        if (styleEl) {
            const buttonColor = state.ui.color_primario || '#f43f5e';
            const hex = buttonColor.replace('#', '');
            const rgb = hex.length === 6 ? [0, 2, 4].map(i => parseInt(hex.slice(i, i + 2), 16) / 255) : [0.95, 0.25, 0.37];
            const linear = rgb.map(v => v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
            const luminance = 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2];
            const buttonText = luminance > 0.48 ? '#111827' : '#ffffff';
            styleEl.textContent = `:root {
                --ui-primary: ${buttonColor};
                --ui-secondary: ${buttonColor};
                --ui-button-text: ${buttonText};
                --ui-bg: ${state.ui.color_fondo || '#09090b'};
                --ui-panel: ${state.ui.color_panel || '#141418'};
                --ui-text: ${state.ui.color_texto || '#f1f5f9'};
            }`;
        }
        const bn = document.getElementById('brandName');
        if (bn) bn.textContent = state.ui.nombre_bodega || 'AF SYSTEM';
        const logoBox = document.getElementById('brandLogoBox');
        if (logoBox && state.ui.logo_url) {
            logoBox.innerHTML = `<img src="${esc(state.ui.logo_url)}" alt="Logo">`;
        }

        updateQuickThemeIcon();
    }

    async function refreshCajaBadge() {
        try {
            const data = await get('api/caja.php');
            state.cajaAbierta = data.caja_abierta;
            const badge = document.getElementById('cajaStatusBadge');
            if (!badge) return;
            if (state.cajaAbierta) {
                badge.innerHTML = `<span class="led-dot online"></span> Caja abierta`;
            } else {
                badge.innerHTML = `<span class="led-dot offline"></span> Caja cerrada`;
            }
        } catch (_) {}
    }

    function setActiveNav(mod) {
        document.querySelectorAll('#mainNav .nav-item').forEach(btn => {
            btn.classList.toggle('active', btn.dataset.module === mod);
        });
        document.querySelectorAll('#mobileBottomNav .mbn-item[data-mbn]').forEach(btn => {
            btn.classList.toggle('active', btn.dataset.mbn === mod);
        });
        const meta = MODULE_META[mod] || [mod.toUpperCase(), ''];
        document.getElementById('moduleTitle').textContent = meta[0];
        document.getElementById('moduleSub').textContent = meta[1];
        const mIco = document.getElementById('moduleIcon');
        if (mIco) mIco.innerHTML = ico(mod, 19);
    }

    async function navigate(mod) {
        clearCharts();
        stopPosPollers();
        state.module = mod;
        setActiveNav(mod);
        closeSidebarMobile();
        const container = document.getElementById('viewContainer');
        container.classList.remove('view-anim');
        container.innerHTML = `
            <div class="v12-skeleton-wrap">
                <div class="v12-skel-header">
                    <div class="v12-skel-bar w40"></div>
                    <div class="v12-skel-bar w20"></div>
                </div>
                <div class="v12-skel-grid">
                    <div class="v12-skel-card"></div>
                    <div class="v12-skel-card"></div>
                    <div class="v12-skel-card"></div>
                </div>
                <div class="v12-skel-card tall"></div>
            </div>
        `;
        try {
            const handlers = {
                modulos: renderModulos,
                dashboard: renderDashboard,
                ventas: renderVentas,
                caja: renderCaja,
                clientes_credito: renderClientes,
                productos: renderProductos,
                inventario: renderInventario,
                lotes: renderLotes,
                kardex: renderKardex,
                categorias: renderCategorias,
                reportes: renderReportes,
                personalizacion: renderPersonalizacion,
                usuarios: renderUsuarios
            };
            if (handlers[mod]) {
                await handlers[mod](container);
                void container.offsetWidth;
                container.classList.add('view-anim');
            } else {
                container.innerHTML = `<div class="ui-alert danger">Modulo no reconocido.</div>`;
            }
        } catch (err) {
            container.innerHTML = `<div class="ui-alert danger"><strong>ERROR:</strong> ${esc(err.message)}</div>`;
        }
    }

    async function renderModulos(container) {
        const selectable = (boot.allowedNav || []).filter(it => it.id !== 'modulos');
        const vis = state.visibleModules || {};

        const saveVis = async (silent = false) => {
            state.visibleModules = { ...vis, modulos: true };
            try { localStorage.setItem(STORE_MODS_KEY, JSON.stringify(state.visibleModules)); } catch (_) {}
            applyVisibleModules();
            try {
                await post('api/personalizacion.php?action=modulos', { modulos_visibles: state.visibleModules });
                if (!silent) toast('Modulos de acceso rapido guardados.', 'success');
            } catch (err) {
                if (!silent) toast('Guardado en este dispositivo.', 'info');
            }
        };

        const renderHub = () => {
            const activeCards = selectable.filter(it => it.id === 'personalizacion' || vis[it.id] !== false);
            container.innerHTML = `
                <div class="ui-card">
                    <div class="toolbar">
                        <div>
                            <h3 style="display:flex;align-items:center;gap:8px;">${ico('modulos', 17)} ACCESO RAPIDO A TUS MODULOS</h3>
                            
                        </div>
                        <div class="toolbar-group">
                            <a href="tiendas_admin.html" class="ui-btn ghost sm">${ico('store', 14)} Cambiar Local</a>
                            <button type="button" class="ui-btn sm" id="btnCamHelperHub">${ico('camera', 14)} Permisos Camara</button>
                        </div>
                    </div>
                    <div class="quick-actions">
                        ${activeCards.map(it => `
                            <button type="button" class="quick-tile" data-open-mod="${esc(it.id)}">
                                <span class="qt-ico">${ico(it.id, 18)}</span>
                                <span>${esc(it.label)}</span>
                                <span class="opt-info-btn corner" data-info-key="${esc(it.id)}" role="button" tabindex="0" title="¿Qué hace esto?">${ico('info', 12)}</span>
                            </button>
                        `).join('')}
                    </div>
                </div>

                <div class="ui-card">
                    <div class="toolbar">
                        <div>
                            <h3 style="display:flex;align-items:center;gap:8px;">${ico('sliders', 16)} MARCAR APARTADOS VISIBLES EN MENU</h3>
                            
                        </div>
                        <div class="toolbar-group">
                            <button type="button" class="ui-btn xs" id="btnModsAll">Marcar Todos</button>
                            <button type="button" class="ui-btn xs ghost" id="btnModsPos">Modo Caja Rapida</button>
                            <button type="button" class="ui-btn xs ghost" id="btnModsAlmacen">Modo Almacen</button>
                            <button type="button" class="ui-btn sm primary" id="btnModsSave">${ico('check', 14)} Guardar Vista</button>
                        </div>
                    </div>

                    <div class="modulos-grid">
                        ${selectable.map(it => {
                            const locked = it.id === 'personalizacion';
                            const checked = locked || vis[it.id] !== false;
                            const desc = (MODULE_META[it.id]?.[1] || '').toLowerCase();
                            return `
                                <div class="modulo-card ${checked ? 'is-checked' : ''}">
                                    <div class="modulo-card-top">
                                        <div class="modulo-card-title">
                                            <span class="modulo-ico">${ico(it.id, 18)}</span>
                                            <div style="min-width:0;">
                                                <strong style="font-size:13.5px;display:block;">${esc(it.label)}</strong>
                                                <small class="mono" style="font-size:10px;color:var(--ui-muted);">${esc(it.group)}</small>
                                            </div>
                                        </div>
                                        <input type="checkbox" class="switch-check mod-check" data-mod="${esc(it.id)}" ${checked ? 'checked' : ''} ${locked ? 'disabled title="Opciones siempre visible"' : ''}>
                                    </div>
                                    <p style="font-size:12px;color:var(--ui-muted);text-transform:capitalize;">${esc(desc)}</p>
                                    <button type="button" class="ui-btn sm ${checked ? 'primary' : 'ghost'} full btn-go-mod" data-open-mod="${esc(it.id)}">Abrir ${esc(it.label)}</button>
                                </div>
                            `;
                        }).join('')}
                    </div>
                </div>
            `;

            container.querySelectorAll('[data-open-mod]').forEach(btn => {
                btn.addEventListener('click', () => navigate(btn.dataset.openMod));
            });

            container.querySelector('#btnCamHelperHub')?.addEventListener('click', () => {
                window.CameraOptimizer.openPermissionSettings();
            });

            container.querySelectorAll('.mod-check').forEach(cb => {
                cb.addEventListener('change', () => {
                    vis[cb.dataset.mod] = cb.checked;
                    saveVis(true);
                    renderHub();
                });
            });

            container.querySelector('#btnModsAll')?.addEventListener('click', () => {
                selectable.forEach(it => { vis[it.id] = true; });
                saveVis(false);
                renderHub();
            });

            container.querySelector('#btnModsPos')?.addEventListener('click', () => {
                const keep = ['ventas', 'caja', 'clientes_credito', 'productos', 'personalizacion'];
                selectable.forEach(it => { vis[it.id] = keep.includes(it.id); });
                saveVis(false);
                renderHub();
            });

            container.querySelector('#btnModsAlmacen')?.addEventListener('click', () => {
                const keep = ['productos', 'inventario', 'lotes', 'kardex', 'categorias', 'personalizacion'];
                selectable.forEach(it => { vis[it.id] = keep.includes(it.id); });
                saveVis(false);
                renderHub();
            });

            container.querySelector('#btnModsSave')?.addEventListener('click', () => saveVis(false));
        };

        renderHub();
    }

    async function renderDashboard(container) {
        const d = await get('api/dashboard.php');
        const hoy = d.hoy || {};
        const k = d.kpis || {};
        const perms = boot.user?.permisos || {};
        const shortcuts = [
            ['ventas', 'Nueva Venta POS', 'ventas'],
            ['caja', 'Abrir / Cerrar Caja', 'caja'],
            ['clientes_credito', 'Fiado y Abonos', 'clientes_credito'],
            ['productos', 'Registrar Prenda', 'productos'],
            ['inventario', 'Inventario PDF/Excel', 'inventario']
        ].filter(([m]) => isAdmin || perms[m]);

        container.innerHTML = `
            <div class="quick-actions">
                ${shortcuts.map(([mod, lbl, ic]) => `
                    <button class="quick-tile" data-jump="${mod}">
                        <span class="qt-ico">${ico(ic, 17)}</span>
                        <span>${lbl}</span>
                        <span class="opt-info-btn corner" data-info-key="${mod}" role="button" tabindex="0" title="¿Qué hace esto?">${ico('info', 12)}</span>
                    </button>
                `).join('')}
            </div>

            <div class="kpi-grid">
                <div class="kpi-card">
                    <div class="kpi-top">
                        <span class="kpi-label mono">Ventas Hoy (${hoy.num_transacciones || 0} ops)</span>
                        <span class="kpi-icon">${ico('ventas', 17)}</span>
                    </div>
                    <span class="kpi-value mono">${money(hoy.ventas_totales)}</span>
                    <span class="kpi-sub">Ef: ${money(hoy.ventas_efectivo)} | Dig: ${money(hoy.ventas_digital)} | Fiado: ${money(hoy.ventas_fiado)}</span>
                </div>
                <div class="kpi-card success">
                    <div class="kpi-top">
                        <span class="kpi-label mono">Ganancia Neta Hoy</span>
                        <span class="kpi-icon">${ico('trending', 17)}</span>
                    </div>
                    <span class="kpi-value mono">${money(hoy.ganancia_neta)}</span>
                    <span class="kpi-sub">Costo COGS: ${money(hoy.costo_mercaderia)} | Margen: ${hoy.margen_porcentaje || 0}%</span>
                </div>
                <div class="kpi-card warn">
                    <div class="kpi-top">
                        <span class="kpi-label mono">Cartera Fiado Por Cobrar</span>
                        <span class="kpi-icon">${ico('wallet', 17)}</span>
                    </div>
                    <span class="kpi-value mono">${money(k.deuda_total_fiado)}</span>
                    <span class="kpi-sub">${k.clientes_con_deuda || 0} clientes con saldo pendiente</span>
                </div>
                <div class="kpi-card ${k.total_alertas_stock > 0 ? 'danger' : ''}">
                    <div class="kpi-top">
                        <span class="kpi-label mono">Inventario Valorizado</span>
                        <span class="kpi-icon">${ico(k.total_alertas_stock > 0 ? 'alert' : 'inventario', 17)}</span>
                    </div>
                    <span class="kpi-value mono">${money(k.valor_inventario_venta)}</span>
                    <span class="kpi-sub">Costo: ${money(k.valor_inventario_costo)} | Stock bajo: ${k.total_alertas_stock}</span>
                </div>
            </div>

            <div class="grid-2">
                <div class="ui-card">
                    <div class="card-head"><h3>${ico('reportes', 16)} VENTAS VS COSTO VS GANANCIA</h3></div>
                    <div class="chart-box"><canvas id="chartVentasGanancia"></canvas></div>
                </div>
                <div class="ui-card">
                    <div class="card-head"><h3>${ico('caja', 16)} COMPOSICION DE PAGOS HOY</h3></div>
                    <div class="chart-box"><canvas id="chartPagosHoy"></canvas></div>
                </div>
            </div>

            <div class="grid-2">
                <div class="ui-card">
                    <div class="card-head"><h3>${ico('alert', 16)} PRENDAS CON STOCK BAJO / AGOTADO</h3></div>
                    <div class="table-wrap">
                        <table class="ui-table">
                            <thead><tr><th>Prenda</th><th>Talla</th><th>Stock</th><th>Estado</th></tr></thead>
                            <tbody>
                                ${(d.alertas_stock_bajo || []).length ? d.alertas_stock_bajo.map(a => `
                                    <tr>
                                        <td>${esc(a.nombre)}</td>
                                        <td><span class="size-pill">${esc(a.talla || 'Única')}</span></td>
                                        <td class="mono">${a.stock_actual}</td>
                                        <td><span class="badge ${Number(a.stock_actual) <= 0 ? 'danger' : 'warn'}">${Number(a.stock_actual) <= 0 ? 'AGOTADO' : 'STOCK BAJO'}</span></td>
                                    </tr>
                                `).join('') : '<tr><td colspan="4" class="mono">Todas las prendas tienen stock suficiente.</td></tr>'}
                            </tbody>
                        </table>
                    </div>
                </div>
                <div class="ui-card">
                    <div class="card-head"><h3>${ico('clientes_credito', 16)} MAYORES DEUDAS FIADO</h3></div>
                    <div class="table-wrap">
                        <table class="ui-table">
                            <thead><tr><th>Cliente</th><th>Telefono</th><th>Compras Mes</th><th>Deuda Total</th></tr></thead>
                            <tbody>
                                ${(d.top_deudores || []).length ? d.top_deudores.map(c => `
                                    <tr>
                                        <td>${esc(c.nombre_completo)}</td>
                                        <td class="mono">${esc(c.telefono)}</td>
                                        <td class="mono">${money(c.compras_mes_actual)}</td>
                                        <td class="mono" style="color:var(--ui-warn);font-weight:700;">${money(c.deuda_actual)}</td>
                                    </tr>
                                `).join('') : '<tr><td colspan="4" class="mono">Sin saldos pendientes.</td></tr>'}
                            </tbody>
                        </table>
                    </div>
                </div>
            </div>
        `;

        container.querySelectorAll('[data-jump]').forEach(btn => {
            btn.addEventListener('click', () => navigate(btn.dataset.jump));
        });

        const serie = d.serie_diaria || [];
        const ctx1 = document.getElementById('chartVentasGanancia');
        if (ctx1 && window.Chart) {
            const symCur = state.ui.simbolo_moneda || 'S/';
            state.charts.push(new Chart(ctx1, {
                type: 'bar',
                data: {
                    labels: serie.map(r => r.fecha),
                    datasets: [
                        {
                            label: 'Ventas',
                            data: serie.map(r => Number(r.ventas_totales || 0)),
                            backgroundColor: 'rgba(56, 189, 248, 0.70)',
                            hoverBackgroundColor: 'rgba(56, 189, 248, 0.94)',
                            borderColor: '#38bdf8',
                            borderWidth: 1.5,
                            borderRadius: 8,
                            borderSkipped: false,
                            maxBarThickness: 64
                        },
                        {
                            label: 'Costo',
                            data: serie.map(r => Number(r.costo_mercaderia || 0)),
                            backgroundColor: 'rgba(244, 63, 94, 0.62)',
                            hoverBackgroundColor: 'rgba(244, 63, 94, 0.88)',
                            borderColor: '#f43f5e',
                            borderWidth: 1.5,
                            borderRadius: 8,
                            borderSkipped: false,
                            maxBarThickness: 64
                        },
                        {
                            label: 'Ganancia',
                            data: serie.map(r => Number(r.ganancia_neta || 0)),
                            backgroundColor: 'rgba(16, 185, 129, 0.74)',
                            hoverBackgroundColor: 'rgba(16, 185, 129, 0.96)',
                            borderColor: '#10b981',
                            borderWidth: 1.5,
                            borderRadius: 8,
                            borderSkipped: false,
                            maxBarThickness: 64
                        }
                    ]
                },
                options: {
                    responsive: true,
                    maintainAspectRatio: false,
                    animation: { duration: 750, easing: 'easeOutQuart' },
                    interaction: { mode: 'index', intersect: false },
                    plugins: {
                        legend: { labels: { color: '#94a3b8', usePointStyle: true, pointStyle: 'rectRounded', padding: 14 } },
                        tooltip: {
                            callbacks: {
                                label: (ctx) => ` ${ctx.dataset.label}: ${symCur} ${Number(ctx.parsed.y || 0).toLocaleString('es-PE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
                            }
                        }
                    },
                    scales: {
                        x: { grid: { color: 'rgba(148,163,184,0.08)' }, ticks: { color: '#94a3b8' } },
                        y: {
                            beginAtZero: true,
                            grid: { color: 'rgba(148,163,184,0.08)' },
                            ticks: {
                                color: '#94a3b8',
                                callback: (v) => symCur + ' ' + v
                            }
                        }
                    }
                }
            }));
        }

        const ctx2 = document.getElementById('chartPagosHoy');
        if (ctx2 && window.Chart) {
            const symCur = state.ui.simbolo_moneda || 'S/';
            state.charts.push(new Chart(ctx2, {
                type: 'doughnut',
                data: {
                    labels: ['Efectivo', 'Digital (Yape, Plin, BCP, Tarjeta)', 'Fiado (Crédito)'],
                    datasets: [{
                        data: [Number(hoy.ventas_efectivo || 0), Number(hoy.ventas_digital || 0), Number(hoy.ventas_fiado || 0)],
                        backgroundColor: ['#10b981', '#38bdf8', '#f59e0b'],
                        hoverOffset: 8,
                        borderWidth: 0
                    }]
                },
                options: {
                    responsive: true,
                    maintainAspectRatio: false,
                    cutout: '64%',
                    animation: { animateRotate: true, animateScale: true, duration: 750 },
                    plugins: {
                        legend: { position: 'bottom', labels: { color: '#94a3b8', usePointStyle: true, padding: 14 } },
                        tooltip: {
                            callbacks: {
                                label: (ctx) => ` ${ctx.label}: ${symCur} ${Number(ctx.parsed || 0).toLocaleString('es-PE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
                            }
                        }
                    }
                }
            }));
        }
    }

    const PAY_LABELS = {
        EFECTIVO: 'Efectivo',
        YAPE: 'Yape',
        PLIN: 'Plin',
        YAPE_PLIN: 'Yape / Plin',
        BCP: 'BCP',
        TARJETA: 'Tarjeta',
        MIXTO: 'Combinado',
        FIADO: 'Fiado'
    };
    const PAY_SINGLE = ['EFECTIVO', 'YAPE', 'PLIN', 'BCP', 'TARJETA'];

    function printHtmlInFrame(title, bodyHtml) {
        const old = document.getElementById('printFrame');
        if (old) old.remove();
        const frame = document.createElement('iframe');
        frame.id = 'printFrame';
        frame.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;';
        document.body.appendChild(frame);
        const doc = frame.contentWindow.document;
        doc.open();
        doc.write(`<!DOCTYPE html><html><head><meta charset="utf-8"><title>${esc(title)}</title><style>
            @page { margin: 6mm; }
            body{font-family:Arial,Helvetica,sans-serif;font-size:12px;color:#000;background:#fff;margin:0;padding:0;width:72mm;}
            h3{margin:0 0 2px;font-size:15px;text-align:center;}
            table{width:100%;border-collapse:collapse;margin-top:6px;}
            th,td{padding:3px 2px;border-bottom:1px dashed #888;text-align:left;font-size:11.5px;}
            .r{text-align:right;} .c{text-align:center;}
            .head{text-align:center;border-bottom:1px dashed #000;padding-bottom:6px;margin-bottom:6px;}
            .tot{font-size:15px;font-weight:bold;border-top:1px solid #000;margin-top:6px;padding-top:4px;text-align:right;}
            .line{display:flex;justify-content:space-between;}
            .foot{text-align:center;margin-top:10px;font-size:11px;}
        </style></head><body>${bodyHtml}</body></html>`);
        doc.close();
        setTimeout(() => {
            try { frame.contentWindow.focus(); frame.contentWindow.print(); } catch (_) { window.print(); }
        }, 250);
    }

    function openPairCelularModal() {
        const savedIp = (() => { try { return localStorage.getItem('bodega_lan_ip') || ''; } catch (_) { return ''; } })();
        const scheme = boot.lanScheme || location.protocol.replace(':', '') || 'http';
        const port = boot.lanPort || '';
        const relPath = boot.celularPath || (location.pathname.replace(/index_[a-z]+\.html.*$/, '') + `celular.html?t=${boot.tiendaId}&k=${encodeURIComponent(boot.camaraToken || '')}`);
        const detectedList = Array.isArray(boot.lanIps) ? boot.lanIps : [];
        const defaultIp = savedIp || boot.lanHost || detectedList[0] || '';

        const buildUrl = (ipVal) => {
            const clean = String(ipVal || '').trim().replace(/^https?:\/\//i, '').replace(/\/.*$/, '');
            const hostPart = clean.includes(':') ? clean : (clean + port);
            return `${scheme}://${hostPart}${relPath}`;
        };

        const initialUrl = buildUrl(defaultIp);

        openModal('Conectar mi celular', `
            <div style="text-align:center;display:flex;flex-direction:column;align-items:center;gap:12px;">
                <p style="font-size:14px;color:var(--ui-muted);">
                    Con la camara de tu celular, escanea este cuadro. Se abrira la pagina para subir fotos de tus productos. El celular y esta computadora deben usar el mismo Wi-Fi.
                </p>
                <div style="background:#fff;padding:12px;border-radius:14px;">
                    <img id="pairCelQrImg" src="" style="width:215px;height:215px;display:block;" alt="Cuadro para conectar el celular">
                </div>
                <div style="width:100%;text-align:left;">
                    <label style="font-size:12px;color:var(--ui-muted);display:block;margin-bottom:5px;">Direccion de esta computadora en tu red (cambiala si cambia tu Wi-Fi):</label>
                    <div style="display:flex;gap:8px;">
                        <input type="text" id="pairIpInput" class="ui-input mono" value="${esc(defaultIp)}" placeholder="192.168.1.10">
                        <button type="button" class="ui-btn primary sm" id="btnApplyPairIp">Actualizar</button>
                    </div>
                    ${detectedList.length ? `<div class="toolbar-group" style="margin-top:8px;">${detectedList.map(ip => `<button type="button" class="ui-btn xs ghost btn-pick-ip" data-ip="${esc(ip)}">${esc(ip)}</button>`).join('')}</div>` : ''}
                </div>
                <div id="pairCelUrlBox" class="ui-input mono" style="font-size:11.5px;word-break:break-all;text-align:center;">${esc(initialUrl)}</div>
                <div class="toolbar-group" style="justify-content:center;width:100%;">
                    <button type="button" class="ui-btn primary" id="btnCopyCelUrl">${ico('check', 14)} Copiar enlace</button>
                </div>
            </div>
        `, (body) => {
            let currentUrl = initialUrl;
            const qrEl = body.querySelector('#pairCelQrImg');
            const ipInp = body.querySelector('#pairIpInput');
            const urlBox = body.querySelector('#pairCelUrlBox');

            const refreshQr = (ipVal) => {
                const clean = String(ipVal || '').trim();
                if (!clean) return;
                currentUrl = buildUrl(clean);
                try { localStorage.setItem('bodega_lan_ip', clean); } catch (_) {}
                urlBox.textContent = currentUrl;
                if (window.QREngine) {
                    try { qrEl.src = window.QREngine.generateDataUrl(currentUrl, 280); } catch (_) {}
                }
            };
            refreshQr(defaultIp);

            body.querySelector('#btnApplyPairIp').addEventListener('click', () => {
                refreshQr(ipInp.value);
                toast('Listo, cuadro actualizado.', 'success');
            });
            ipInp.addEventListener('keydown', (e) => {
                if (e.key === 'Enter') { e.preventDefault(); refreshQr(ipInp.value); }
            });
            body.querySelectorAll('.btn-pick-ip').forEach(b => {
                b.addEventListener('click', () => { ipInp.value = b.dataset.ip; refreshQr(b.dataset.ip); });
            });
            body.querySelector('#btnCopyCelUrl').addEventListener('click', async () => {
                try {
                    await navigator.clipboard.writeText(currentUrl);
                    toast('Enlace copiado.', 'success');
                } catch (_) {
                    toast('Copia el enlace del recuadro.', 'info');
                }
            });
        });
    }

    async function renderVentas(container) {
        stopPosPollers();
        const hoy = new Date().toISOString().slice(0, 10);
        const [prodRes, catRes, cliRes, vtaRes] = await Promise.all([
            get('api/productos.php'),
            get('api/categorias.php'),
            get('api/clientes.php'),
            get('api/ventas.php?desde=' + hoy + '&hasta=' + hoy)
        ]);
        await refreshCajaBadge();

        state.posProducts = (prodRes.productos || []).filter(p => p.activo);
        state.posCategories = catRes.categorias || [];
        state.posClients = cliRes.clientes || [];
        const ventasRecientes = vtaRes.ventas || [];

        let paySlots = [
            { metodo: 'EFECTIVO', monto: '', auto: true }
        ];
        const MAX_PAY_SLOTS = 5;
        const PAY_SLOT_SINGLE_OPTS = ['EFECTIVO', 'YAPE', 'PLIN', 'BCP', 'TARJETA', 'FIADO'];
        const PAY_SLOT_MULTI_OPTS = ['EFECTIVO', 'YAPE', 'PLIN', 'BCP', 'TARJETA'];

        container.innerHTML = `
            ${!state.cajaAbierta ? `<div class="ui-alert danger">${ico('alert', 16)} <strong>La caja esta cerrada.</strong> Primero abre la caja en <b>Caja del dia</b> para poder vender.</div>` : ''}
            <div class="pos-grid">
                <div class="ui-card">
                    <div class="pos-step">Prendas</div>
                    <div class="toolbar">
                        <input type="text" id="posSearch" class="ui-input" placeholder="Buscar prenda, talla o color..." style="flex:1;min-width:170px;">
                        <select id="posCatFilter" class="ui-select" style="width:150px;">
                            <option value="">Categoría</option>
                            ${state.posCategories.map(c => `<option value="${esc(c.id)}">${esc(c.nombre)}</option>`).join('')}
                        </select>
                        <select id="posSizeFilter" class="ui-select" style="width:105px;">
                            <option value="">Talla</option>
                            ${Array.from(new Set(state.posProducts.map(p => p.talla || 'Única'))).map(sz => `<option value="${esc(sz)}">${esc(sz)}</option>`).join('')}
                        </select>
                        <button type="button" class="ui-btn ghost" id="btnPairCelular">${ico('phone', 15)} Celular</button>
                    </div>
                    <div class="pos-catalog" id="posCatalog"></div>
                </div>

                <div class="ui-card pos-ticket">
                    <div class="card-head">
                        <h3>Venta</h3>
                        <button class="ui-btn danger sm" id="btnClearCart">${ico('trash', 13)} Vaciar</button>
                    </div>
                    <div class="cart-list" id="posCartList"></div>

                    <div class="pos-total-box">
                        <div class="pos-total-line"><span>Descuento (${esc(state.ui.simbolo_moneda || 'S/')})</span><input type="number" id="posDiscount" class="ui-input mono" value="0" min="0" step="0.10" style="width:90px;padding:5px 8px;text-align:right;"></div>
                        <div class="pos-total-big"><span>TOTAL</span><strong id="posTotal">S/ 0.00</strong></div>
                    </div>

                    <div class="pos-step" style="margin-top:14px;display:flex;justify-content:space-between;align-items:center;">
                        <span>Pago</span>
                        <span class="mono" id="paySlotsCounter" style="font-size:11px;color:var(--ui-muted);">1/5</span>
                    </div>

                    <div id="paySlotsContainer" class="pay-slots-wrap"></div>

                    <button type="button" class="ui-btn ghost sm full" id="btnAddPaySlot" style="margin-top:6px;">
                        ${ico('plus', 14)} Otro pago
                    </button>

                    <div id="payCashSingle" class="pay-panel" style="margin-top:8px;">
                        <label>Paga con</label>
                        <input type="number" id="posCashReceived" class="ui-input mono" value="" min="0" step="0.10" placeholder="Ej: 50">
                        <div class="pay-hint">Vuelto: <strong id="posChange">S/ 0.00</strong></div>
                    </div>

                    <div id="payMultiSummary" class="pay-hint" style="display:none;margin-top:8px;"></div>

                    <div id="payYapeQrBox" class="yape-qr-checkout" style="display:none;"></div>

                    <div id="posClientBox" class="pos-client-quick">
                        <div class="pos-client-quick-head">
                            <label for="posClientSelect" id="posClientLabel">Cliente (opcional · acceso rápido)</label>
                            <button type="button" class="ui-btn ghost xs" id="btnPosNewClient">${ico('plus', 12)} Nuevo cliente</button>
                        </div>
                        <input type="search" id="posClientSearch" class="ui-input sm" placeholder="Buscar cliente registrado o deudor..." autocomplete="off">
                        <div id="posClientChips" class="pos-client-chips"></div>
                        <select id="posClientSelect" class="ui-select">
                            <option value="">Público general (sin cliente)</option>
                        </select>
                        <div id="posClientDebtBanner" class="pos-client-debt-banner" style="display:none;"></div>
                    </div>
                    <div id="payFiado" class="pay-panel" style="display:none;margin-top:6px;">
                        <div class="mono" style="font-size:11.5px;color:var(--ui-warn);">Venta al fiado: selecciona o crea un cliente arriba para sumar la deuda.</div>
                    </div>

                    <button class="ui-btn primary full pos-cobrar" id="btnConfirmSale" ${!state.cajaAbierta ? 'disabled' : ''}>${ico('printer', 18)} Cobrar e imprimir</button>
                </div>
            </div>

            <div class="ui-card">
                <div class="card-head"><h3>Ventas de hoy</h3></div>
                <div class="table-wrap">
                    <table class="ui-table">
                        <thead><tr><th>Boleta</th><th>Hora</th><th>Pago</th><th>Total</th><th></th></tr></thead>
                        <tbody>
                            ${ventasRecientes.length ? ventasRecientes.map(v => `
                                <tr style="${v.estado === 'ANULADA' ? 'opacity:0.55;' : ''}">
                                    <td class="mono">${esc(v.codigo_venta)}${v.estado === 'ANULADA' ? ' <span class="badge danger">ANULADA</span>' : ''}</td>
                                    <td class="mono">${dt(v.creado_en)}</td>
                                    <td>${esc(PAY_LABELS[v.tipo_pago] || v.tipo_pago)}</td>
                                    <td class="mono" style="font-weight:700;">${money(v.total)}</td>
                                    <td>
                                        <div class="toolbar-group">
                                            <button class="ui-btn xs ghost btn-view-ticket" data-id="${esc(v.id)}">${ico('printer', 13)} Ver / Imprimir</button>
                                            ${isAdmin && v.estado === 'COMPLETADA' ? `<button class="ui-btn xs danger btn-anular-venta" data-id="${esc(v.id)}">${ico('ban', 13)} Anular</button>` : ''}
                                        </div>
                                    </td>
                                </tr>
                            `).join('') : `<tr><td colspan="5" style="text-align:center;color:var(--ui-muted);padding:16px;">Todavia no hay ventas hoy.</td></tr>`}
                        </tbody>
                    </table>
                </div>
            </div>
        `;

        const renderCatalog = () => {
            const q = document.getElementById('posSearch').value.toLowerCase().trim();
            const cat = document.getElementById('posCatFilter').value;
            const sz = document.getElementById('posSizeFilter')?.value || '';
            const list = state.posProducts.filter(p => {
                const hay = `${p.nombre || ''} ${p.talla || ''} ${p.color || ''} ${p.marca || ''} ${p.qr_code || ''} ${p.codigo_barras || ''}`.toLowerCase();
                const matchText = !q || hay.includes(q);
                const matchCat = !cat || String(p.categoria_id) === String(cat);
                const matchSz = !sz || String(p.talla || 'Única') === sz;
                return matchText && matchCat && matchSz;
            });
            const catEl = document.getElementById('posCatalog');
            catEl.innerHTML = list.length ? list.map(p => `
                <div class="pos-item" data-id="${esc(p.id)}">
                    ${p.foto_url ? `<img src="${esc(p.foto_url)}" alt="${esc(p.nombre)}">` : `<div style="height:96px;border-radius:8px;background:rgba(148,163,184,0.08);display:flex;align-items:center;justify-content:center;color:var(--ui-muted);">${ico('productos', 24)}</div>`}
                    <div class="pos-item-name">${esc(p.nombre)}</div>
                    <div class="fashion-tags">
                        <span class="size-pill">${esc(p.talla || 'Única')}</span>
                        ${p.color ? `<span class="color-pill">${esc(p.color)}</span>` : ''}
                    </div>
                    <div class="pos-item-price mono">${money(p.precio_venta)}</div>
                    <div class="pos-item-stock">Stock: ${Number(p.stock_actual)}</div>
                </div>
            `).join('') : '<div style="padding:18px;color:var(--ui-muted);">Sin prendas que coincidan.</div>';

            catEl.querySelectorAll('.pos-item').forEach(card => {
                card.addEventListener('click', () => addToCart(card.dataset.id, 1));
            });
        };

        const addToCart = (prodId, qtyToAdd = 1) => {
            const prod = state.posProducts.find(p => String(p.id) === String(prodId));
            if (!prod) return false;
            if (Number(prod.stock_actual) <= 0) {
                toast('Este producto no tiene stock.', 'error');
                return false;
            }
            const addQ = Math.max(0.1, Number(qtyToAdd || 1));
            const existing = state.posCart.find(i => String(i.producto_id) === String(prodId));
            if (existing) {
                if (existing.cantidad + addQ > Number(prod.stock_actual)) {
                    toast('No hay mas stock de este producto.', 'error');
                    return false;
                }
                existing.cantidad = +(existing.cantidad + addQ).toFixed(3);
            } else {
                state.posCart.push({
                    producto_id: prod.id,
                    nombre: prod.nombre,
                    talla: prod.talla || 'Única',
                    color: prod.color || '',
                    precio_unitario: Number(prod.precio_venta),
                    stock_max: Number(prod.stock_actual),
                    cantidad: Math.min(addQ, Number(prod.stock_actual))
                });
            }
            renderCart();
            return true;
        };

        const getTotals = () => {
            const sub = state.posCart.reduce((acc, it) => acc + it.cantidad * it.precio_unitario, 0);
            const disc = Math.max(0, Number(document.getElementById('posDiscount').value || 0));
            const tot = Math.max(0, +(sub - disc).toFixed(2));
            return { sub, disc, tot };
        };

        const updatePaySummary = () => {
            const { tot } = getTotals();
            document.getElementById('posTotal').textContent = money(tot);
            const isSingle = paySlots.length === 1;
            const singleMethod = paySlots[0].metodo;

            document.getElementById('payCashSingle').style.display = (isSingle && singleMethod === 'EFECTIVO') ? 'block' : 'none';
            document.getElementById('payFiado').style.display = (isSingle && singleMethod === 'FIADO') ? 'block' : 'none';
            const multiEl = document.getElementById('payMultiSummary');
            multiEl.style.display = isSingle ? 'none' : 'block';

            if (isSingle) {
                const cash = Number(document.getElementById('posCashReceived').value || 0);
                const change = singleMethod === 'EFECTIVO' ? Math.max(0, cash - tot) : 0;
                document.getElementById('posChange').textContent = money(change);
            } else {
                const sum = +paySlots.reduce((a, r) => a + Number(r.monto || 0), 0).toFixed(2);
                const diff = +(tot - sum).toFixed(2);
                if (Math.abs(diff) < 0.01) {
                    multiEl.innerHTML = `<span style="color:var(--ui-secondary);">${ico('check', 13)} Los ${paySlots.length} metodos cuadran con el total (${money(tot)}).</span>`;
                } else if (diff > 0) {
                    multiEl.innerHTML = `<span style="color:var(--ui-warn);">Faltan ${money(diff)} para completar el total (${money(tot)}).</span>`;
                } else {
                    multiEl.innerHTML = `<span style="color:var(--ui-danger);">Se pasa por ${money(-diff)} del total (${money(tot)}).</span>`;
                }
            }

            const yapeBox = document.getElementById('payYapeQrBox');
            if (yapeBox) {
                const yapeSlots = paySlots.filter(s => s.metodo === 'YAPE');
                if (yapeSlots.length > 0) {
                    const yapeAmt = isSingle
                        ? tot
                        : +yapeSlots.reduce((a, r) => a + Number(r.monto || 0), 0).toFixed(2);
                    const yapeUrl = (state.ui && state.ui.yape_qr_url) ? state.ui.yape_qr_url : '';
                    yapeBox.style.display = 'block';
                    if (yapeUrl) {
                        yapeBox.innerHTML = `
                            <div class="yape-qr-inner">
                                <img src="${esc(yapeUrl)}" alt="QR Yape" class="yape-qr-thumb" id="btnZoomYapeQrImg" title="Toca para agrandar">
                                <div class="yape-qr-meta">
                                    <span class="yape-pill">YAPE</span>
                                    <strong class="mono">${money(yapeAmt)}</strong>
                                    <button type="button" class="ui-btn xs ghost" id="btnZoomYapeQr">Agrandar QR</button>
                                </div>
                            </div>
                        `;
                        const openBigQr = () => {
                            openModal('Pagar con Yape', `
                                <div style="text-align:center;display:flex;flex-direction:column;align-items:center;gap:12px;padding:6px 0;">
                                    <span class="yape-pill" style="font-size:13px;padding:4px 14px;">YAPE · ${esc(state.ui.nombre_bodega || '')}</span>
                                    <div style="background:#fff;padding:12px;border-radius:16px;box-shadow:0 12px 32px rgba(0,0,0,0.4);">
                                        <img src="${esc(yapeUrl)}" alt="QR Yape" style="width:min(280px,74vw);height:auto;max-height:320px;object-fit:contain;display:block;border-radius:8px;">
                                    </div>
                                    <div class="mono" style="font-size:22px;font-weight:700;color:var(--ui-secondary);">${money(yapeAmt)}</div>
                                    <button type="button" class="ui-btn primary" onclick="AppAPI.closeModal()">Listo</button>
                                </div>
                            `);
                        };
                        yapeBox.querySelector('#btnZoomYapeQr')?.addEventListener('click', openBigQr);
                        yapeBox.querySelector('#btnZoomYapeQrImg')?.addEventListener('click', openBigQr);
                    } else {
                        yapeBox.innerHTML = `
                            <div class="yape-qr-empty">
                                <span class="yape-pill">YAPE</span>
                                <span style="font-size:12px;color:var(--ui-muted);">${isAdmin ? 'Sube tu QR de Yape en Opciones para mostrarlo aquí.' : 'QR de Yape aún no configurado por el administrador.'}</span>
                            </div>
                        `;
                    }
                } else {
                    yapeBox.style.display = 'none';
                }
            }
        };

        const renderPaySlots = () => {
            const box = document.getElementById('paySlotsContainer');
            const isMulti = paySlots.length > 1;
            const opts = isMulti ? PAY_SLOT_MULTI_OPTS : PAY_SLOT_SINGLE_OPTS;
            const { tot } = getTotals();

            document.getElementById('paySlotsCounter').textContent = `${paySlots.length}/${MAX_PAY_SLOTS}`;
            const addBtn = document.getElementById('btnAddPaySlot');
            if (addBtn) {
                const canAdd = paySlots.length < MAX_PAY_SLOTS && !(paySlots.length === 1 && paySlots[0].metodo === 'FIADO');
                addBtn.disabled = !canAdd;
                addBtn.style.display = paySlots.length >= MAX_PAY_SLOTS ? 'none' : 'flex';
            }

            box.innerHTML = paySlots.map((slot, idx) => `
                <div class="pay-slot-row">
                    <span class="pay-slot-num mono">#${idx + 1}</span>
                    <select class="ui-select pay-slot-method" data-i="${idx}">
                        ${opts.map(m => `<option value="${m}" ${slot.metodo === m ? 'selected' : ''}>${PAY_LABELS[m]}</option>`).join('')}
                    </select>
                    ${isMulti
                        ? `<input type="number" class="ui-input mono pay-slot-amount" data-i="${idx}" value="${esc(slot.monto)}" min="0" step="0.10" placeholder="0.00" style="width:110px;">`
                        : `<span class="mono pay-slot-full-amt">${money(tot)}</span>`}
                    ${isMulti ? `<button type="button" class="icon-btn pay-slot-del" data-i="${idx}" title="Quitar slot" style="color:var(--ui-danger);">&times;</button>` : ''}
                </div>
            `).join('');

            box.querySelectorAll('.pay-slot-method').forEach(sel => {
                sel.addEventListener('change', () => {
                    const i = Number(sel.dataset.i);
                    paySlots[i].metodo = sel.value;
                    if (paySlots.length === 1 && sel.value === 'FIADO') {
                        document.getElementById('btnAddPaySlot').disabled = true;
                    } else {
                        document.getElementById('btnAddPaySlot').disabled = paySlots.length >= MAX_PAY_SLOTS;
                    }
                    updatePaySummary();
                });
            });

            box.querySelectorAll('.pay-slot-amount').forEach(inp => {
                inp.addEventListener('input', () => {
                    const i = Number(inp.dataset.i);
                    paySlots[i].monto = inp.value;
                    paySlots[i].auto = false;
                    if (paySlots.length === 2) {
                        const other = i === 0 ? 1 : 0;
                        const rest = Math.max(0, +(getTotals().tot - Number(inp.value || 0)).toFixed(2));
                        paySlots[other].monto = rest > 0 ? rest.toFixed(2) : '';
                        const otherEl = box.querySelector(`.pay-slot-amount[data-i="${other}"]`);
                        if (otherEl) otherEl.value = paySlots[other].monto;
                    }
                    updatePaySummary();
                });
            });

            box.querySelectorAll('.pay-slot-del').forEach(btn => {
                btn.addEventListener('click', () => {
                    paySlots.splice(Number(btn.dataset.i), 1);
                    if (paySlots.length === 1) {
                        paySlots[0].monto = '';
                        paySlots[0].auto = true;
                    }
                    renderPaySlots();
                });
            });

            updatePaySummary();
        };

        const updateTotals = () => {
            renderPaySlots();
        };

        const renderCart = () => {
            const listEl = document.getElementById('posCartList');
            if (!state.posCart.length) {
                listEl.innerHTML = `<div style="padding:18px;text-align:center;color:var(--ui-muted);">Toca un producto para agregarlo a la venta</div>`;
            } else {
                listEl.innerHTML = state.posCart.map((it, idx) => `
                    <div class="cart-row">
                        <div>
                            <div style="font-size:13px;font-weight:600;">${esc(it.nombre)} <span class="size-pill" style="margin-left:4px;">${esc(it.talla || 'Única')}</span></div>
                            <div class="mono" style="font-size:11px;color:var(--ui-muted);">${it.color ? esc(it.color) + ' · ' : ''}${money(it.precio_unitario)} c/u</div>
                        </div>
                        <input type="number" class="ui-input mono cart-qty" data-idx="${idx}" value="${it.cantidad}" min="0.1" max="${it.stock_max}" step="1" style="width:68px;padding:5px 7px;">
                        <div class="mono" style="font-weight:700;">${money(it.cantidad * it.precio_unitario)}</div>
                        <button class="icon-btn cart-del" data-idx="${idx}" style="width:28px;height:28px;color:var(--ui-danger);">&times;</button>
                    </div>
                `).join('');
            }
            listEl.querySelectorAll('.cart-qty').forEach(inp => {
                inp.addEventListener('change', () => {
                    const idx = Number(inp.dataset.idx);
                    const val = Math.max(0.1, Number(inp.value || 1));
                    if (val > state.posCart[idx].stock_max) {
                        toast('No hay tanto stock.', 'error');
                        inp.value = state.posCart[idx].stock_max;
                        state.posCart[idx].cantidad = state.posCart[idx].stock_max;
                    } else {
                        state.posCart[idx].cantidad = val;
                    }
                    renderCart();
                });
            });
            listEl.querySelectorAll('.cart-del').forEach(btn => {
                btn.addEventListener('click', () => {
                    state.posCart.splice(Number(btn.dataset.idx), 1);
                    renderCart();
                });
            });
            updateTotals();
        };

        document.getElementById('btnPairCelular').addEventListener('click', openPairCelularModal);
        document.getElementById('posSearch').addEventListener('input', renderCatalog);
        document.getElementById('posSearch').addEventListener('keydown', (e) => {
            if (e.key === 'Enter') {
                e.preventDefault();
                const val = e.target.value.trim().toLowerCase();
                if (!val) return;
                const found = state.posProducts.find(p =>
                    (p.qr_code || '').toLowerCase() === val || (p.codigo_barras || '').toLowerCase() === val || p.nombre.toLowerCase() === val
                ) || (() => {
                    const matches = state.posProducts.filter(p => p.nombre.toLowerCase().includes(val));
                    return matches.length === 1 ? matches[0] : null;
                })();
                if (found && addToCart(found.id, 1)) {
                    e.target.value = '';
                    renderCatalog();
                } else if (!found) {
                    toast('Toca el producto de la lista.', 'info');
                }
            }
        });
        document.getElementById('posCatFilter').addEventListener('change', renderCatalog);
        document.getElementById('posSizeFilter')?.addEventListener('change', renderCatalog);
        document.getElementById('posDiscount').addEventListener('input', updateTotals);
        document.getElementById('posCashReceived').addEventListener('input', updatePaySummary);



        document.getElementById('btnAddPaySlot').addEventListener('click', () => {
            if (paySlots.length >= MAX_PAY_SLOTS) {
                toast('Maximo 5 metodos de pago por venta.', 'info');
                return;
            }
            if (paySlots.length === 1 && paySlots[0].metodo === 'FIADO') {
                paySlots[0].metodo = 'EFECTIVO';
            }
            const { tot } = getTotals();
            if (paySlots.length === 1) {
                const half = tot > 0 ? +(tot / 2).toFixed(2) : '';
                const rest = tot > 0 ? +(tot - Number(half)).toFixed(2) : '';
                paySlots[0].monto = half !== '' ? half.toFixed(2) : '';
                paySlots[0].auto = false;
                paySlots.push({ metodo: 'YAPE', monto: rest !== '' ? rest.toFixed(2) : '', auto: true });
            } else {
                const covered = paySlots.reduce((a, r) => a + Number(r.monto || 0), 0);
                const rem = Math.max(0, +(tot - covered).toFixed(2));
                const nextMethods = ['YAPE', 'PLIN', 'BCP', 'TARJETA', 'EFECTIVO'];
                const nextM = nextMethods[(paySlots.length - 1) % nextMethods.length];
                paySlots.push({ metodo: nextM, monto: rem > 0 ? rem.toFixed(2) : '', auto: false });
            }
            renderPaySlots();
        });

        document.getElementById('btnClearCart').addEventListener('click', () => { state.posCart = []; renderCart(); });

        document.getElementById('btnConfirmSale').addEventListener('click', async () => {
            if (!state.posCart.length) {
                toast('Agrega al menos un producto.', 'error');
                return;
            }
            const { tot } = getTotals();
            if (tot <= 0) {
                toast('El total debe ser mayor a 0.', 'error');
                return;
            }

            const payload = {
                tipo_pago: paySlots.length > 1 ? 'MIXTO' : paySlots[0].metodo,
                cliente_credito_id: null,
                descuento: Number(document.getElementById('posDiscount').value || 0),
                monto_recibido: Number(document.getElementById('posCashReceived').value || 0),
                items: state.posCart.map(i => ({ producto_id: i.producto_id, cantidad: i.cantidad, precio_unitario: i.precio_unitario }))
            };

            const chosenClientId = document.getElementById('posClientSelect')?.value || '';
            payload.cliente_credito_id = chosenClientId ? Number(chosenClientId) : null;

            if (payload.tipo_pago === 'FIADO' && !payload.cliente_credito_id) {
                toast('Elige o crea un cliente arriba para vender al fiado.', 'error');
                document.getElementById('posClientSelect')?.focus();
                return;
            }

            if (payload.tipo_pago === 'MIXTO') {
                const pagos = paySlots
                    .filter(r => Number(r.monto || 0) > 0)
                    .map(r => ({ metodo: r.metodo, monto: +Number(r.monto).toFixed(2) }));
                const sum = +pagos.reduce((a, r) => a + r.monto, 0).toFixed(2);
                if (pagos.length < 1) {
                    toast('Ingresa los montos en tus slots de pago.', 'error');
                    return;
                }
                if (Math.abs(sum - tot) >= 0.01) {
                    toast(`Los montos suman ${money(sum)} y el total es ${money(tot)}.`, 'error');
                    return;
                }
                if (pagos.length === 1) {
                    payload.tipo_pago = pagos[0].metodo;
                } else {
                    payload.pagos = pagos;
                }
            }

            const btn = document.getElementById('btnConfirmSale');
            btn.disabled = true;
            try {
                const res = await post('api/ventas.php', payload);
                toast(`Venta ${res.codigo_venta} guardada.`, 'success'); window.BodegaV12?.broadcastSync?.('venta');
                state.posCart = [];
                await showAutoBoletaModal(res.venta_id, { autoPrint: true });
                await renderVentas(container);
            } catch (err) {
                toast(err.message, 'error');
                btn.disabled = false;
            }
        });

        container.querySelectorAll('.btn-view-ticket').forEach(btn => {
            btn.addEventListener('click', () => showAutoBoletaModal(btn.dataset.id, {}));
        });

        container.querySelectorAll('.btn-anular-venta').forEach(btn => {
            btn.addEventListener('click', async () => {
                if (!confirm('¿Anular esta venta? Los productos vuelven al stock.')) return;
                try {
                    await put('api/ventas.php?action=anular', { id: btn.dataset.id });
                    toast('Venta anulada.', 'success');
                    await refreshCajaBadge();
                    await renderVentas(container);
                } catch (err) { toast(err.message, 'error'); }
            });
        });

        // Productos enviados desde el celular (auto-agrega a la canasta en tiempo real)
        state.posCamTimer = setInterval(async () => {
            if (state.module !== 'ventas') return;
            try {
                const res = await get('api/camara_pos.php?action=pendientes');
                const incoming = res.items || [];
                if (!incoming.length) return;
                const retryItems = [];
                for (const item of incoming) {
                    if (!item.producto_id) continue;
                    const existsLocally = state.posProducts.some(p => String(p.id) === String(item.producto_id));
                    if (!existsLocally) {
                        retryItems.push(item);
                    } else if (addToCart(item.producto_id, Number(item.cantidad || 1))) {
                        toast(`Escaneado: +${item.cantidad || 1} ${item.p_nombre || item.nombre_producto}`, 'success');
                    }
                }
                if (retryItems.length) {
                    const fresh = await get('api/productos.php');
                    state.posProducts = (fresh.productos || []).filter(p => p.activo);
                    renderCatalog();
                    for (const item of retryItems) {
                        if (addToCart(item.producto_id, Number(item.cantidad || 1))) {
                            toast(`Escaneado: +${item.cantidad || 1} ${item.p_nombre || item.nombre_producto}`, 'success');
                        }
                    }
                }
            } catch (_) {}
        }, 1000);

        const clientSelectEl = document.getElementById('posClientSelect');
        const clientSearchEl = document.getElementById('posClientSearch');
        const clientChipsEl = document.getElementById('posClientChips');
        const clientDebtEl = document.getElementById('posClientDebtBanner');

        const renderPosClientsUI = () => {
            if (!clientSelectEl) return;
            const q = (clientSearchEl?.value || '').trim().toLowerCase();
            const currentVal = String(state.posSelectedClientId || clientSelectEl.value || '');
            const sorted = [...(state.posClients || [])].sort((a, b) => {
                const da = Number(a.deuda_actual || 0), db = Number(b.deuda_actual || 0);
                if ((db > 0) !== (da > 0)) return (db > 0 ? 1 : 0) - (da > 0 ? 1 : 0);
                if (db !== da) return db - da;
                return String(a.nombre_completo || '').localeCompare(String(b.nombre_completo || ''));
            });
            const filtered = sorted.filter(c => {
                if (!q) return true;
                return `${c.nombre_completo || ''} ${c.telefono || ''} ${c.documento_identidad || ''}`.toLowerCase().includes(q);
            });

            clientSelectEl.innerHTML = `<option value="">Público general (sin cliente)</option>` + filtered.map(c => {
                const deuda = Number(c.deuda_actual || 0);
                const debtTxt = deuda > 0 ? ` — DEBE ${money(deuda)}` : '';
                return `<option value="${esc(c.id)}" ${String(c.id) === currentVal ? 'selected' : ''}>${esc(c.nombre_completo)}${debtTxt}</option>`;
            }).join('');

            if (currentVal && filtered.some(c => String(c.id) === currentVal)) {
                clientSelectEl.value = currentVal;
            }

            if (clientChipsEl) {
                const quickList = filtered.slice(0, 6);
                clientChipsEl.innerHTML = quickList.length ? quickList.map(c => {
                    const deuda = Number(c.deuda_actual || 0);
                    const active = String(c.id) === String(clientSelectEl.value);
                    return `<button type="button" class="pos-client-chip ${deuda > 0 ? 'has-debt' : ''} ${active ? 'active' : ''}" data-cid="${esc(c.id)}">
                        <span>${esc(c.nombre_completo)}</span>
                        ${deuda > 0 ? `<small class="mono">Debe ${money(deuda)}</small>` : ''}
                    </button>`;
                }).join('') : '';
                clientChipsEl.querySelectorAll('.pos-client-chip').forEach(btn => {
                    btn.addEventListener('click', () => {
                        const nextId = String(clientSelectEl.value) === String(btn.dataset.cid) ? '' : String(btn.dataset.cid);
                        state.posSelectedClientId = nextId;
                        clientSelectEl.value = nextId;
                        renderPosClientsUI();
                    });
                });
            }

            const selCli = (state.posClients || []).find(c => String(c.id) === String(clientSelectEl.value));
            if (clientDebtEl) {
                if (selCli) {
                    const deuda = Number(selCli.deuda_actual || 0);
                    clientDebtEl.style.display = 'flex';
                    clientDebtEl.innerHTML = `
                        <div>
                            <strong>${esc(selCli.nombre_completo)}</strong>
                            ${selCli.telefono ? `<span class="mono" style="margin-left:6px;color:var(--ui-muted);">${esc(selCli.telefono)}</span>` : ''}
                            <div class="mono" style="font-size:11.5px;color:${deuda > 0 ? 'var(--ui-warn)' : 'var(--ui-secondary)'};">
                                ${deuda > 0 ? `Deuda pendiente: ${money(deuda)}` : 'Sin deuda pendiente'}
                            </div>
                        </div>
                        <div style="display:flex;gap:5px;align-items:center;">
                            ${deuda > 0 ? `<button type="button" class="ui-btn xs success" id="btnPosQuickAbono">Abonar</button>` : ''}
                            <button type="button" class="icon-btn" id="btnPosClearClient" title="Quitar cliente" style="width:26px;height:26px;">&times;</button>
                        </div>
                    `;
                    clientDebtEl.querySelector('#btnPosClearClient')?.addEventListener('click', () => {
                        state.posSelectedClientId = '';
                        clientSelectEl.value = '';
                        renderPosClientsUI();
                    });
                    clientDebtEl.querySelector('#btnPosQuickAbono')?.addEventListener('click', () => {
                        openAbonoModal(selCli, null, async () => {
                            const refreshed = await get('api/clientes.php');
                            state.posClients = refreshed.clientes || [];
                            renderPosClientsUI();
                        });
                    });
                } else {
                    clientDebtEl.style.display = 'none';
                }
            }
        };

        clientSearchEl?.addEventListener('input', renderPosClientsUI);
        clientSelectEl?.addEventListener('change', () => {
            state.posSelectedClientId = clientSelectEl.value || '';
            renderPosClientsUI();
        });
        document.getElementById('btnPosNewClient')?.addEventListener('click', () => {
            openQuickClientModal(async (created) => {
                if (created?.id) {
                    state.posClients.unshift(created);
                    state.posSelectedClientId = String(created.id);
                    renderPosClientsUI();
                }
            });
        });

        renderPosClientsUI();
        renderPaySlots();
        renderCatalog();
        renderCart();
    }

    async function showAutoBoletaModal(ventaId, opts = {}) {
        try {
            const { venta } = await get('api/ventas.php?id=' + encodeURIComponent(ventaId));
            if (!venta) return;
            const dets = venta.venta_detalles || [];
            const pagos = (venta.pagos && venta.pagos.length) ? venta.pagos : [];
            const nombreBodega = state.ui.nombre_bodega || 'BODEGA';

            const pagoLines = (venta.tipo_pago === 'MIXTO' || pagos.length > 1)
                ? pagos.map(p => `<div class="line"><span>${esc(PAY_LABELS[p.metodo] || p.metodo)}</span><span>${money(p.monto)}</span></div>`).join('')
                : `<div class="line"><span>Pago</span><span>${esc(PAY_LABELS[venta.tipo_pago] || venta.tipo_pago)}</span></div>`;

            const rows = dets.map(d => `
                <tr>
                    <td>${esc(d.productos?.nombre || '')}${d.productos?.talla ? ` <small>(${esc(d.productos.talla)}${d.productos.color ? '/' + esc(d.productos.color) : ''})</small>` : ''}</td>
                    <td class="c">${d.cantidad}</td>
                    <td class="r">${money(d.precio_unitario)}</td>
                    <td class="r"><b>${money(d.subtotal)}</b></td>
                </tr>
            `).join('');

            const ticketHtml = `
                <div class="head">
                    <h3>${esc(nombreBodega)}</h3>
                    ${state.ui.ruc ? `<div>RUC: ${esc(state.ui.ruc)}</div>` : ''}
                    ${state.ui.direccion ? `<div>${esc(state.ui.direccion)}</div>` : ''}
                    ${state.ui.telefono ? `<div>Tel: ${esc(state.ui.telefono)}</div>` : ''}
                    <div style="font-weight:bold;margin-top:6px;">BOLETA DE VENTA</div>
                    <div>${esc(venta.codigo_venta)}</div>
                    <div>${dt(venta.creado_en)}</div>
                </div>
                <div>Cliente: ${venta.clientes_credito ? esc(venta.clientes_credito.nombre_completo) : 'Publico general'}</div>
                <div>Atendio: ${esc(venta.usuarios?.nombre || '')}</div>
                <table>
                    <thead><tr><th>Producto</th><th class="c">Cant</th><th class="r">P.U.</th><th class="r">Importe</th></tr></thead>
                    <tbody>${rows}</tbody>
                </table>
                ${Number(venta.descuento) > 0 ? `<div class="line" style="margin-top:6px;"><span>Subtotal</span><span>${money(venta.subtotal)}</span></div><div class="line"><span>Descuento</span><span>-${money(venta.descuento)}</span></div>` : ''}
                <div class="tot">TOTAL: ${money(venta.total)}</div>
                <div style="margin-top:6px;">${pagoLines}</div>
                ${venta.tipo_pago === 'EFECTIVO' && Number(venta.vuelto) > 0 ? `<div class="line"><span>Recibido</span><span>${money(venta.monto_recibido)}</span></div><div class="line"><span>Vuelto</span><span>${money(venta.vuelto)}</span></div>` : ''}
                ${venta.estado === 'ANULADA' ? `<div class="foot"><b>*** VENTA ANULADA ***</b></div>` : ''}
                <div class="foot">¡Gracias por su compra!</div>
            `;

            openModal(`Boleta ${venta.codigo_venta}`, `
                <div class="boleta-paper" id="printableBoleta" style="font-family:Arial,Helvetica,sans-serif;">
                    <style>
                        #printableBoleta .head{text-align:center;border-bottom:2px dashed #94a3b8;padding-bottom:10px;margin-bottom:10px;}
                        #printableBoleta .tot{font-size:18px;font-weight:700;border-top:1px solid #0f172a;margin-top:8px;padding-top:6px;text-align:right;}
                        #printableBoleta .line{display:flex;justify-content:space-between;}
                        #printableBoleta .r{text-align:right;} #printableBoleta .c{text-align:center;}
                        #printableBoleta .foot{text-align:center;margin-top:12px;font-size:12px;color:#475569;}
                    </style>
                    ${ticketHtml}
                </div>
                <div class="toolbar-group" style="margin-top:16px;justify-content:center;flex-wrap:wrap;">
                    <button type="button" class="ui-btn primary" id="btnPrintBoleta" style="font-size:15px;padding:10px 20px;">${ico('printer', 16)} Imprimir boleta</button>
                    <a href="api/boleta_pdf.php?id=${encodeURIComponent(venta.id)}&download=1" class="ui-btn ghost">${ico('pdf', 15)} Descargar PDF</a>
                    <button type="button" class="ui-btn ghost" onclick="AppAPI.closeModal()">Cerrar</button>
                </div>
            `, (body) => {
                const doPrint = () => printHtmlInFrame('Boleta ' + venta.codigo_venta, ticketHtml);
                body.querySelector('#btnPrintBoleta').addEventListener('click', doPrint);
                if (opts.autoPrint) {
                    doPrint();
                }
            });
        } catch (err) {
            toast(err.message, 'error');
        }
    }

    async function renderCaja(container) {
        const [data, cliRes] = await Promise.all([
            get('api/caja.php'),
            get('api/clientes.php').catch(() => ({ clientes: [] }))
        ]);
        state.cajaAbierta = data.caja_abierta;
        await refreshCajaBadge();
        const historial = data.historial || [];
        let cajaClientes = cliRes.clientes || [];

        let activeHtml = '';
        if (!state.cajaAbierta) {
            activeHtml = `
                <div class="ui-card">
                    <div class="card-head"><h3>${ico('caja', 16)} APERTURA DE CAJA</h3><span class="badge danger">CERRADA</span></div>
                    <form id="formAbrirCaja" class="form-grid" style="align-items:end;">
                        <div class="form-group">
                            <label>Monto Inicial en Efectivo</label>
                            <input type="number" id="cajaMontoApertura" class="ui-input mono" value="100.00" min="0" step="0.10" required>
                        </div>
                        <div class="form-group">
                            <label>Observacion de Turno</label>
                            <input type="text" id="cajaObsApertura" class="ui-input" placeholder="Ej. Turno manana">
                        </div>
                        <div class="form-group">
                            <button type="submit" class="ui-btn primary full">${ico('check', 15)} ABRIR CAJA AHORA</button>
                        </div>
                    </form>
                </div>
            `;
        } else {
            const r = state.cajaAbierta.resumen;
            const s = state.cajaAbierta.sesion;
            const movs = state.cajaAbierta.movimientos_extra || [];
            activeHtml = `
                <div class="kpi-grid">
                    ${isAdmin ? `
                    <div class="kpi-card success">
                        <div class="kpi-top"><span class="kpi-label mono">GANANCIA NETA DEL DIA</span><span class="kpi-icon">${ico('trending', 17)}</span></div>
                        <span class="kpi-value mono">${money(r.ganancia_dia)}</span>
                        <span class="kpi-sub">Margen real: ${r.margen_dia}% | Costo COGS: ${money(r.costo_mercaderia)}</span>
                    </div>` : ''}
                    <div class="kpi-card">
                        <div class="kpi-top"><span class="kpi-label mono">VENTAS TOTALES (${r.num_ventas})</span><span class="kpi-icon">${ico('ventas', 17)}</span></div>
                        <span class="kpi-value mono">${money(r.ventas_totales)}</span>
                        <span class="kpi-sub">Ef: ${money(r.ventas_efectivo)} | Dig: ${money(r.ventas_digital)} | Fiado: ${money(r.ventas_credito)}</span>
                    </div>
                    <div class="kpi-card warn">
                        <div class="kpi-top"><span class="kpi-label mono">EFECTIVO ESPERADO</span><span class="kpi-icon">${ico('caja', 17)}</span></div>
                        <span class="kpi-value mono">${money(r.monto_esperado_efectivo)}</span>
                        <span class="kpi-sub">Apertura: ${money(r.monto_apertura)} + Abonos Ef: ${money(r.abonos_efectivo)}</span>
                    </div>
                    <div class="kpi-card">
                        <div class="kpi-top"><span class="kpi-label mono">ABONOS COBRADOS</span><span class="kpi-icon">${ico('wallet', 17)}</span></div>
                        <span class="kpi-value mono">${money(r.abonos_efectivo + r.abonos_digital)}</span>
                        <span class="kpi-sub">Efectivo: ${money(r.abonos_efectivo)} | Digital: ${money(r.abonos_digital)}</span>
                    </div>
                </div>

                <div class="grid-2">
                    <div class="ui-card">
                        <div class="card-head"><h3>${ico('wallet', 16)} MOVIMIENTOS DE CAJA CHICA</h3><span class="mono" style="font-size:11px;color:var(--ui-muted);">Abierta: ${dt(s.fecha_apertura)}</span></div>
                        <form id="formMovCaja" class="form-grid" style="align-items:end;margin-bottom:14px;">
                            <div class="form-group">
                                <label>Tipo</label>
                                <select id="movTipo" class="ui-select">
                                    <option value="EGRESO">EGRESO (Gasto)</option>
                                    <option value="INGRESO">INGRESO (Extra)</option>
                                </select>
                            </div>
                            <div class="form-group">
                                <label>Monto</label>
                                <input type="number" id="movMonto" class="ui-input mono" min="0.1" step="0.10" required>
                            </div>
                            <div class="form-group">
                                <label>Concepto</label>
                                <input type="text" id="movConcepto" class="ui-input" placeholder="Ej. Bolsas / Hielo" required>
                            </div>
                            <div class="form-group">
                                <button type="submit" class="ui-btn full">${ico('plus', 14)} Registrar</button>
                            </div>
                        </form>
                        <div class="table-wrap">
                            <table class="ui-table">
                                <thead><tr><th>Fecha</th><th>Tipo</th><th>Concepto</th><th>Monto</th>${isAdmin ? '<th>Acciones</th>' : ''}</tr></thead>
                                <tbody>
                                    ${movs.length ? movs.map(m => `
                                        <tr>
                                            <td class="mono">${dt(m.creado_en)}</td>
                                            <td><span class="badge ${m.tipo === 'INGRESO' ? 'ok' : 'danger'}">${m.tipo}</span></td>
                                            <td>${esc(m.concepto)}</td>
                                            <td class="mono">${money(m.monto)}</td>
                                            ${isAdmin ? `<td><div class="toolbar-group"><button class="ui-btn xs btn-edit-mov" data-id="${esc(m.id)}">${ico('edit', 12)}</button><button class="ui-btn xs danger btn-del-mov" data-id="${esc(m.id)}">${ico('trash', 12)}</button></div></td>` : ''}
                                        </tr>
                                    `).join('') : `<tr><td colspan="${isAdmin ? 5 : 4}" class="mono">Sin movimientos extra en este turno.</td></tr>`}
                                </tbody>
                            </table>
                        </div>
                    </div>

                    <div class="ui-card">
                        <div class="card-head"><h3>${ico('caja', 16)} CIERRE DE CAJA & ARQUEO</h3><span class="badge ok">TURNO ACTIVO</span></div>
                        <div class="mono" style="font-size:12.5px;margin-bottom:12px;display:flex;flex-direction:column;gap:5px;">
                            <div>(+) Monto Apertura: <strong>${money(r.monto_apertura)}</strong></div>
                            <div>(+) Ventas Efectivo: <strong>${money(r.ventas_efectivo)}</strong></div>
                            <div>(+) Abonos Fiado Efectivo: <strong>${money(r.abonos_efectivo)}</strong></div>
                            <div>(+) Ingresos Extra: <strong>${money(r.ingresos_extra)}</strong></div>
                            <div>(-) Egresos Caja: <strong>${money(r.egresos_extra)}</strong></div>
                            <div style="border-top:1px solid var(--ui-border);padding-top:6px;color:var(--ui-primary);">(=) Efectivo Esperado: <strong>${money(r.monto_esperado_efectivo)}</strong></div>
                            ${isAdmin ? `<div style="color:var(--ui-secondary);">(*) GANANCIA REAL DEL DIA: <strong>${money(r.ganancia_dia)}</strong></div>` : ''}
                        </div>
                        <form id="formCerrarCaja">
                            <div class="form-group">
                                <label>Efectivo Contado Fisicamente (Arqueo)</label>
                                <input type="number" id="cajaDeclarado" class="ui-input mono" value="${r.monto_esperado_efectivo}" min="0" step="0.10" required>
                            </div>
                            <div class="form-group">
                                <label>Observaciones de Cierre</label>
                                <input type="text" id="cajaObsCierre" class="ui-input" placeholder="Cuadre conforme / notas...">
                            </div>
                            <button type="submit" class="ui-btn danger full">${ico('check', 15)} EJECUTAR CIERRE DE CAJA</button>
                        </form>
                    </div>
                </div>
            `;
        }

        const quickClientsCajaHtml = `
            <div class="ui-card" id="cajaQuickClientsCard">
                <div class="card-head" style="flex-wrap:wrap;gap:8px;">
                    <h3>${ico('clientes_credito', 16)} ACCESO RÁPIDO: CLIENTES Y DEUDORES</h3>
                    <div class="toolbar-group">
                        <input type="search" id="cajaCliSearch" class="ui-input sm" placeholder="Buscar cliente o teléfono..." style="width:210px;">
                        <select id="cajaCliFilter" class="ui-select sm" style="width:140px;">
                            <option value="ALL">Todos</option>
                            <option value="DEBT">Solo con deuda</option>
                        </select>
                        <button type="button" class="ui-btn primary sm" id="btnCajaNewClient">${ico('plus', 14)} Nuevo cliente (opcional)</button>
                    </div>
                </div>
                <div class="table-wrap">
                    <table class="ui-table">
                        <thead><tr><th>Cliente</th><th>Teléfono</th><th>Deuda</th><th>Acciones rápidas</th></tr></thead>
                        <tbody id="cajaCliBody"></tbody>
                    </table>
                </div>
            </div>
        `;

        container.innerHTML = `
            ${activeHtml}
            ${quickClientsCajaHtml}
            ${isAdmin ? `
            <div class="ui-card">
                <div class="card-head">
                    <h3>${ico('reportes', 16)} HISTORIAL DE CIERRES Y GANANCIA DIARIA</h3>
                    <div class="toolbar-group">
                        <a class="ui-btn sm" target="_blank" href="api/exportar.php?tipo=caja_historial&formato=pdf">${ico('pdf', 14)} PDF</a>
                        <a class="ui-btn sm success" href="api/exportar.php?tipo=caja_historial&formato=excel">${ico('excel', 14)} Excel</a>
                    </div>
                </div>
                <div class="table-wrap">
                    <table class="ui-table">
                        <thead><tr><th>Apertura</th><th>Cierre</th><th>Ventas Totales</th><th>Costo COGS</th><th>GANANCIA DIA</th><th>Esperado Ef.</th><th>Declarado</th><th>Diferencia</th><th>Editar</th></tr></thead>
                        <tbody>
                            ${historial.length ? historial.map(h => {
                                const vt = Number(h.total_ventas_efectivo) + Number(h.total_ventas_digital) + Number(h.total_ventas_credito);
                                const diff = Number(h.diferencia_caja || 0);
                                return `
                                    <tr>
                                        <td class="mono">${dt(h.fecha_apertura)}</td>
                                        <td class="mono">${dt(h.fecha_cierre)}</td>
                                        <td class="mono">${money(vt)}</td>
                                        <td class="mono">${money(h.total_costo_vendido)}</td>
                                        <td class="mono" style="color:var(--ui-secondary);font-weight:700;">${money(h.ganancia_bruta_dia)}</td>
                                        <td class="mono">${money(h.monto_esperado_efectivo)}</td>
                                        <td class="mono">${money(h.monto_cierre_declarado)}</td>
                                        <td><span class="badge ${diff === 0 ? 'ok' : (diff < 0 ? 'danger' : 'warn')}">${money(diff)}</span></td>
                                        <td><button class="ui-btn xs btn-edit-cierre" data-id="${esc(h.id)}">${ico('edit', 12)} Editar</button></td>
                                    </tr>
                                `;
                            }).join('') : `<tr><td colspan="9" class="mono">Aun no hay cierres registrados.</td></tr>`}
                        </tbody>
                    </table>
                </div>
            </div>` : ''}
        `;

        const fAbrir = document.getElementById('formAbrirCaja');
        if (fAbrir) {
            fAbrir.addEventListener('submit', async (e) => {
                e.preventDefault();
                try {
                    await post('api/caja.php?action=abrir', {
                        monto_apertura: Number(document.getElementById('cajaMontoApertura').value || 0),
                        observaciones: document.getElementById('cajaObsApertura').value
                    });
                    toast('Caja abierta correctamente.', 'success');
                    await renderCaja(container);
                } catch (err) { toast(err.message, 'error'); }
            });
        }

        const fMov = document.getElementById('formMovCaja');
        if (fMov) {
            fMov.addEventListener('submit', async (e) => {
                e.preventDefault();
                try {
                    await post('api/caja.php?action=movimiento', {
                        tipo: document.getElementById('movTipo').value,
                        monto: Number(document.getElementById('movMonto').value),
                        concepto: document.getElementById('movConcepto').value
                    });
                    toast('Movimiento registrado.', 'success');
                    await renderCaja(container);
                } catch (err) { toast(err.message, 'error'); }
            });
        }

        const fCerrar = document.getElementById('formCerrarCaja');
        if (fCerrar) {
            fCerrar.addEventListener('submit', async (e) => {
                e.preventDefault();
                if (!confirm('Confirma cerrar la caja actual y consolidar la ganancia del dia?')) return;
                try {
                    const res = await post('api/caja.php?action=cerrar', {
                        monto_cierre_declarado: Number(document.getElementById('cajaDeclarado').value || 0),
                        observaciones: document.getElementById('cajaObsCierre').value
                    });
                    toast(`Caja cerrada. Ganancia real del dia: ${money(res.ganancia_dia)}`, 'success');
                    await renderCaja(container);
                } catch (err) { toast(err.message, 'error'); }
            });
        }

        if (isAdmin && state.cajaAbierta) {
            const movs = state.cajaAbierta.movimientos_extra || [];
            container.querySelectorAll('.btn-edit-mov').forEach(btn => {
                btn.addEventListener('click', () => {
                    const m = movs.find(x => String(x.id) === String(btn.dataset.id));
                    if (!m) return;
                    openModal('EDITAR MOVIMIENTO DE CAJA', `
                        <form id="formEditMov">
                            <div class="form-grid">
                                <div class="form-group">
                                    <label>Tipo</label>
                                    <select id="emTipo" class="ui-select">
                                        <option value="EGRESO" ${m.tipo === 'EGRESO' ? 'selected' : ''}>EGRESO</option>
                                        <option value="INGRESO" ${m.tipo === 'INGRESO' ? 'selected' : ''}>INGRESO</option>
                                    </select>
                                </div>
                                <div class="form-group">
                                    <label>Monto</label>
                                    <input type="number" id="emMonto" class="ui-input mono" value="${m.monto}" min="0.1" step="0.10" required>
                                </div>
                            </div>
                            <div class="form-group">
                                <label>Concepto</label>
                                <input type="text" id="emConcepto" class="ui-input" value="${esc(m.concepto)}" required>
                            </div>
                            <button type="submit" class="ui-btn primary full">GUARDAR CAMBIOS</button>
                        </form>
                    `, () => {
                        document.getElementById('formEditMov').addEventListener('submit', async (e) => {
                            e.preventDefault();
                            try {
                                await put('api/caja.php?action=edit_movimiento', {
                                    id: m.id,
                                    tipo: document.getElementById('emTipo').value,
                                    monto: Number(document.getElementById('emMonto').value),
                                    concepto: document.getElementById('emConcepto').value.trim()
                                });
                                toast('Movimiento actualizado.', 'success');
                                closeModal();
                                await renderCaja(container);
                            } catch (err) { toast(err.message, 'error'); }
                        });
                    });
                });
            });
            container.querySelectorAll('.btn-del-mov').forEach(btn => {
                btn.addEventListener('click', async () => {
                    if (!confirm('Eliminar este movimiento de caja chica?')) return;
                    try {
                        await del('api/caja.php?action=delete_movimiento&id=' + encodeURIComponent(btn.dataset.id));
                        toast('Movimiento eliminado.', 'success');
                        await renderCaja(container);
                    } catch (err) { toast(err.message, 'error'); }
                });
            });
        }

        if (isAdmin) {
            container.querySelectorAll('.btn-edit-cierre').forEach(btn => {
                btn.addEventListener('click', () => {
                    const h = historial.find(x => String(x.id) === String(btn.dataset.id));
                    if (!h) return;
                    openModal('EDITAR ARQUEO DE CIERRE', `
                        <form id="formEditCierre">
                            <div class="ui-alert ok mono">Efectivo esperado en sistema: <strong>${money(h.monto_esperado_efectivo)}</strong></div>
                            <div class="form-group">
                                <label>Monto Declarado en Arqueo</label>
                                <input type="number" id="ecDeclarado" class="ui-input mono" value="${h.monto_cierre_declarado}" min="0" step="0.10" required>
                            </div>
                            <div class="form-group">
                                <label>Observaciones</label>
                                <input type="text" id="ecObs" class="ui-input" value="${esc(h.observaciones || '')}">
                            </div>
                            <button type="submit" class="ui-btn primary full">ACTUALIZAR CIERRE</button>
                        </form>
                    `, () => {
                        document.getElementById('formEditCierre').addEventListener('submit', async (e) => {
                            e.preventDefault();
                            try {
                                await put('api/caja.php?action=edit_cierre', {
                                    id: h.id,
                                    monto_cierre_declarado: Number(document.getElementById('ecDeclarado').value),
                                    observaciones: document.getElementById('ecObs').value.trim()
                                });
                                toast('Cierre de caja actualizado.', 'success');
                                closeModal();
                                await renderCaja(container);
                            } catch (err) { toast(err.message, 'error'); }
                        });
                    });
                });
            });
        }

        const drawCajaClientes = () => {
            const tbody = document.getElementById('cajaCliBody');
            if (!tbody) return;
            const q = (document.getElementById('cajaCliSearch')?.value || '').trim().toLowerCase();
            const fMode = document.getElementById('cajaCliFilter')?.value || 'ALL';
            const list = [...cajaClientes]
                .sort((a, b) => Number(b.deuda_actual || 0) - Number(a.deuda_actual || 0))
                .filter(c => {
                    if (fMode === 'DEBT' && Number(c.deuda_actual || 0) <= 0) return false;
                    if (!q) return true;
                    return `${c.nombre_completo || ''} ${c.telefono || ''} ${c.documento_identidad || ''}`.toLowerCase().includes(q);
                });
            tbody.innerHTML = list.length ? list.map(c => {
                const deuda = Number(c.deuda_actual || 0);
                return `
                    <tr>
                        <td><strong>${esc(c.nombre_completo)}</strong>${c.documento_identidad ? `<br><small class="mono" style="color:var(--ui-muted);">${esc(c.documento_identidad)}</small>` : ''}</td>
                        <td class="mono">${esc(c.telefono || '-')}</td>
                        <td class="mono" style="color:${deuda > 0 ? 'var(--ui-warn)' : 'var(--ui-secondary)'};font-weight:700;">${deuda > 0 ? money(deuda) : 'Al día'}</td>
                        <td>
                            <div class="toolbar-group">
                                <button type="button" class="ui-btn xs primary btn-caja-sell-cli" data-id="${esc(c.id)}">${ico('ventas', 12)} Vender</button>
                                ${deuda > 0 ? `<button type="button" class="ui-btn xs success btn-caja-abono-cli" data-id="${esc(c.id)}">${ico('wallet', 12)} Abonar</button>` : ''}
                            </div>
                        </td>
                    </tr>`;
            }).join('') : `<tr><td colspan="4" class="mono" style="text-align:center;color:var(--ui-muted);">No hay clientes registrados que coincidan.</td></tr>`;

            tbody.querySelectorAll('.btn-caja-sell-cli').forEach(btn => {
                btn.addEventListener('click', () => {
                    state.posSelectedClientId = String(btn.dataset.id);
                    navigate('ventas');
                });
            });
            tbody.querySelectorAll('.btn-caja-abono-cli').forEach(btn => {
                btn.addEventListener('click', () => {
                    const cli = cajaClientes.find(x => String(x.id) === String(btn.dataset.id));
                    if (cli) openAbonoModal(cli, null, () => renderCaja(container));
                });
            });
        };

        document.getElementById('cajaCliSearch')?.addEventListener('input', drawCajaClientes);
        document.getElementById('cajaCliFilter')?.addEventListener('change', drawCajaClientes);
        document.getElementById('btnCajaNewClient')?.addEventListener('click', () => {
            openQuickClientModal(async (created) => {
                if (created?.id) {
                    cajaClientes.unshift(created);
                    drawCajaClientes();
                }
            });
        });
        drawCajaClientes();
    }

    async function renderClientes(container) {
        const { clientes } = await get('api/clientes.php');
        const list = clientes || [];
        const totalDeuda = list.reduce((a, c) => a + Number(c.deuda_actual || 0), 0);
        const totalMes = list.reduce((a, c) => a + Number(c.compras_mes_actual || 0), 0);
        const totalAbonosMes = list.reduce((a, c) => a + Number(c.abonos_mes_actual || 0), 0);
        const today = new Date().toISOString().slice(0, 10);
        const firstDay = today.slice(0, 8) + '01';

        container.innerHTML = `
            <div class="kpi-grid">
                <div class="kpi-card warn"><div class="kpi-top"><span class="kpi-label mono">DEUDA TOTAL ACUMULADA</span><span class="kpi-icon">${ico('wallet', 17)}</span></div><span class="kpi-value mono">${money(totalDeuda)}</span><span class="kpi-sub">Saldo exigible a fin de mes</span></div>
                <div class="kpi-card"><div class="kpi-top"><span class="kpi-label mono">FIADO DEL MES ACTUAL</span><span class="kpi-icon">${ico('ventas', 17)}</span></div><span class="kpi-value mono">${money(totalMes)}</span><span class="kpi-sub">Consumos registrados este mes</span></div>
                <div class="kpi-card success"><div class="kpi-top"><span class="kpi-label mono">ABONOS RECIBIDOS MES</span><span class="kpi-icon">${ico('check', 17)}</span></div><span class="kpi-value mono">${money(totalAbonosMes)}</span><span class="kpi-sub">Descontados automaticamente</span></div>
                <div class="kpi-card"><div class="kpi-top"><span class="kpi-label mono">CLIENTES REGISTRADOS</span><span class="kpi-icon">${ico('clientes_credito', 17)}</span></div><span class="kpi-value mono">${list.length}</span><span class="kpi-sub">Con numero telefonico activo</span></div>
            </div>

            <div class="tabs-bar">
                <button class="tab-btn active" data-tab="cartera">${ico('clientes_credito', 15)} Cartera & Saldos</button>
                <button class="tab-btn" data-tab="fechas">${ico('reportes', 15)} Compras por Fechas</button>
                <button class="tab-btn" data-tab="abonos">${ico('wallet', 15)} Reporte por Abonos</button>
            </div>

            <div id="tabCartera" class="ui-card">
                <div class="toolbar">
                    <input type="text" id="cliSearch" class="ui-input" placeholder="Buscar por nombre o telefono..." style="max-width:300px;">
                    <div class="toolbar-group">
                        <button class="ui-btn primary" id="btnNewClient">${ico('plus', 15)} Registrar Cliente Fiado</button>
                        <a class="ui-btn sm" target="_blank" href="api/exportar.php?tipo=fiados_cartera&formato=pdf">${ico('pdf', 14)} PDF</a>
                        <a class="ui-btn sm success" href="api/exportar.php?tipo=fiados_cartera&formato=excel">${ico('excel', 14)} Excel</a>
                    </div>
                </div>
                <div class="table-wrap">
                    <table class="ui-table">
                        <thead><tr><th>Codigo</th><th>Cliente</th><th>Telefono</th><th>Compras Mes</th><th>Abonos Mes</th><th>Deuda / Limite</th><th>Corte</th><th>Acciones</th></tr></thead>
                        <tbody id="cliTableBody"></tbody>
                    </table>
                </div>
            </div>

            <div id="tabFechas" class="ui-card" style="display:none;">
                <div class="toolbar">
                    <div class="toolbar-group">
                        <input type="date" id="repFDesde" class="ui-input mono" value="${firstDay}" style="width:155px;">
                        <input type="date" id="repFHasta" class="ui-input mono" value="${today}" style="width:155px;">
                        <select id="repFCliente" class="ui-select" style="width:200px;">
                            <option value="">Todos los clientes</option>
                            ${list.map(c => `<option value="${esc(c.id)}">${esc(c.nombre_completo)}</option>`).join('')}
                        </select>
                        <button class="ui-btn primary" id="btnLoadRepFechas">${ico('search', 14)} Consultar</button>
                    </div>
                    <div class="toolbar-group">
                        <button class="ui-btn sm" id="btnPdfFiadoFechas">${ico('pdf', 14)} PDF</button>
                        <button class="ui-btn sm success" id="btnXlsFiadoFechas">${ico('excel', 14)} Excel</button>
                    </div>
                </div>
                <div id="repFechasOut"></div>
            </div>

            <div id="tabAbonos" class="ui-card" style="display:none;">
                <div class="toolbar">
                    <div class="toolbar-group">
                        <input type="date" id="repADesde" class="ui-input mono" value="${firstDay}" style="width:155px;">
                        <input type="date" id="repAHasta" class="ui-input mono" value="${today}" style="width:155px;">
                        <select id="repACliente" class="ui-select" style="width:200px;">
                            <option value="">Todos los clientes</option>
                            ${list.map(c => `<option value="${esc(c.id)}">${esc(c.nombre_completo)}</option>`).join('')}
                        </select>
                        <button class="ui-btn primary" id="btnLoadRepAbonos">${ico('search', 14)} Consultar</button>
                    </div>
                    <div class="toolbar-group">
                        <button class="ui-btn sm" id="btnPdfAbonos">${ico('pdf', 14)} PDF</button>
                        <button class="ui-btn sm success" id="btnXlsAbonos">${ico('excel', 14)} Excel</button>
                    </div>
                </div>
                <div id="repAbonosOut"></div>
            </div>
        `;

        const drawClients = () => {
            const q = document.getElementById('cliSearch').value.toLowerCase().trim();
            const rows = list.filter(c => !q || c.nombre_completo.toLowerCase().includes(q) || (c.telefono || '').includes(q));
            document.getElementById('cliTableBody').innerHTML = rows.length ? rows.map(c => {
                const digits = (c.telefono || '').replace(/\D/g, '');
                const waText = encodeURIComponent(`Hola ${c.nombre_completo}, le recordamos su estado de cuenta en ${state.ui.nombre_bodega}: deuda acumulada ${money(c.deuda_actual)}.`);
                const pct = Math.min(100, Math.max(0, Number(c.porcentaje_credito_usado || 0)));
                const barCls = pct >= 90 ? 'danger' : (pct >= 65 ? 'warn' : 'ok');
                return `
                    <tr>
                        <td class="mono">${esc(c.codigo_cliente)}</td>
                        <td><strong>${esc(c.nombre_completo)}</strong><br><small class="mono" style="color:var(--ui-muted);">Lim: ${money(c.limite_credito)}</small></td>
                        <td class="mono">${ico('phone', 12)} ${esc(c.telefono)}</td>
                        <td class="mono">${money(c.compras_mes_actual)}</td>
                        <td class="mono" style="color:var(--ui-secondary);">${money(c.abonos_mes_actual)}</td>
                        <td style="min-width:135px;">
                            <div class="mono" style="font-weight:700;color:${Number(c.deuda_actual) > 0 ? 'var(--ui-warn)' : 'var(--ui-secondary)'};">${money(c.deuda_actual)}</div>
                            <div class="progress-track"><div class="progress-fill ${barCls}" style="width:${pct}%"></div></div>
                        </td>
                        <td class="mono">Dia ${c.dia_corte_mes || 30}</td>
                        <td>
                            <div class="toolbar-group">
                                <button class="ui-btn xs success btn-abono" data-id="${esc(c.id)}" ${Number(c.deuda_actual) <= 0 ? 'disabled' : ''}>${ico('wallet', 12)} Abonar</button>
                                <button class="ui-btn xs btn-hist" data-id="${esc(c.id)}">${ico('kardex', 12)} Historial</button>
                                <a class="ui-btn xs ghost" target="_blank" href="https://wa.me/${digits}?text=${waText}">WA</a>
                                <button class="ui-btn xs ghost btn-edit-cli" data-id="${esc(c.id)}">${ico('edit', 12)}</button>
                                ${isAdmin ? `<button class="ui-btn xs danger btn-del-cli" data-id="${esc(c.id)}">${ico('trash', 12)}</button>` : ''}
                            </div>
                        </td>
                    </tr>
                `;
            }).join('') : '<tr><td colspan="8" class="mono">No hay clientes registrados.</td></tr>';

            container.querySelectorAll('.btn-abono').forEach(b => b.addEventListener('click', () => openAbonoModal(list.find(x => String(x.id) === String(b.dataset.id)), container)));
            container.querySelectorAll('.btn-hist').forEach(b => b.addEventListener('click', () => openClienteHistorial(b.dataset.id, container)));
            container.querySelectorAll('.btn-edit-cli').forEach(b => b.addEventListener('click', () => openClientModal(list.find(x => String(x.id) === String(b.dataset.id)), container)));
            container.querySelectorAll('.btn-del-cli').forEach(b => b.addEventListener('click', async () => {
                if (!confirm('Desactivar este cliente de la cartera activa?')) return;
                try {
                    await del('api/clientes.php?id=' + encodeURIComponent(b.dataset.id));
                    toast('Cliente desactivado.', 'success');
                    await renderClientes(container);
                } catch (err) { toast(err.message, 'error'); }
            }));
        };

        document.getElementById('cliSearch').addEventListener('input', drawClients);
        document.getElementById('btnNewClient').addEventListener('click', () => openClientModal(null, container));
        drawClients();

        container.querySelectorAll('.tab-btn').forEach(btn => {
            btn.addEventListener('click', () => {
                container.querySelectorAll('.tab-btn').forEach(x => x.classList.remove('active'));
                btn.classList.add('active');
                document.getElementById('tabCartera').style.display = btn.dataset.tab === 'cartera' ? 'block' : 'none';
                document.getElementById('tabFechas').style.display = btn.dataset.tab === 'fechas' ? 'block' : 'none';
                document.getElementById('tabAbonos').style.display = btn.dataset.tab === 'abonos' ? 'block' : 'none';
                if (btn.dataset.tab === 'fechas') loadRepFechas();
                if (btn.dataset.tab === 'abonos') loadRepAbonos();
            });
        });

        const loadRepFechas = async () => {
            const desde = document.getElementById('repFDesde').value;
            const hasta = document.getElementById('repFHasta').value;
            const cid = document.getElementById('repFCliente').value;
            const res = await get(`api/clientes.php?action=reporte_fechas&desde=${desde}&hasta=${hasta}&cliente_id=${cid}`);
            const rows = res.compras_fiado || [];
            document.getElementById('repFechasOut').innerHTML = `
                <div class="ui-alert ok mono">TOTAL FIADO EN PERIODO (${desde} al ${hasta}): <strong>${money(res.total_fiado_periodo)}</strong> (${rows.length} ventas)</div>
                <div class="table-wrap">
                    <table class="ui-table">
                        <thead><tr><th>Fecha</th><th>Codigo</th><th>Cliente</th><th>Telefono</th><th>Monto Fiado</th><th>Vendedor</th></tr></thead>
                        <tbody>
                            ${rows.length ? rows.map(r => `
                                <tr>
                                    <td class="mono">${dt(r.creado_en)}</td>
                                    <td class="mono">${esc(r.codigo_venta)}</td>
                                    <td>${esc(r.clientes_credito?.nombre_completo || '')}</td>
                                    <td class="mono">${esc(r.clientes_credito?.telefono || '')}</td>
                                    <td class="mono" style="color:var(--ui-warn);font-weight:700;">${money(r.total)}</td>
                                    <td>${esc(r.usuarios?.nombre || '')}</td>
                                </tr>
                            `).join('') : '<tr><td colspan="6" class="mono">Sin compras fiadas en el rango.</td></tr>'}
                        </tbody>
                    </table>
                </div>
            `;
        };

        const loadRepAbonos = async () => {
            const desde = document.getElementById('repADesde').value;
            const hasta = document.getElementById('repAHasta').value;
            const cid = document.getElementById('repACliente').value;
            const res = await get(`api/clientes.php?action=reporte_abonos&desde=${desde}&hasta=${hasta}&cliente_id=${cid}`);
            const rows = res.abonos || [];
            document.getElementById('repAbonosOut').innerHTML = `
                <div class="ui-alert ok mono">TOTAL ABONOS RECIBIDOS (${desde} al ${hasta}): <strong>${money(res.total_abonado_periodo)}</strong> (${rows.length} abonos)</div>
                <div class="table-wrap">
                    <table class="ui-table">
                        <thead><tr><th>Fecha</th><th>Codigo</th><th>Cliente</th><th>Metodo</th><th>Saldo Ant.</th><th>Abono</th><th>Saldo Nuevo</th><th>Usuario</th></tr></thead>
                        <tbody>
                            ${rows.length ? rows.map(r => `
                                <tr>
                                    <td class="mono">${dt(r.creado_en)}</td>
                                    <td class="mono">${esc(r.codigo_abono)}</td>
                                    <td>${esc(r.clientes_credito?.nombre_completo || '')}</td>
                                    <td><span class="badge info">${esc(r.metodo_pago)}</span></td>
                                    <td class="mono">${money(r.saldo_anterior)}</td>
                                    <td class="mono" style="color:var(--ui-secondary);font-weight:700;">-${money(r.monto_abono)}</td>
                                    <td class="mono">${money(r.saldo_nuevo)}</td>
                                    <td>${esc(r.usuarios?.nombre || '')}</td>
                                </tr>
                            `).join('') : '<tr><td colspan="8" class="mono">Sin abonos registrados en el rango.</td></tr>'}
                        </tbody>
                    </table>
                </div>
            `;
        };

        document.getElementById('btnLoadRepFechas').addEventListener('click', loadRepFechas);
        document.getElementById('btnLoadRepAbonos').addEventListener('click', loadRepAbonos);
        document.getElementById('btnPdfFiadoFechas').addEventListener('click', () => window.open(`api/exportar.php?tipo=fiados_fechas&formato=pdf&desde=${document.getElementById('repFDesde').value}&hasta=${document.getElementById('repFHasta').value}`, '_blank'));
        document.getElementById('btnXlsFiadoFechas').addEventListener('click', () => { window.location.href = `api/exportar.php?tipo=fiados_fechas&formato=excel&desde=${document.getElementById('repFDesde').value}&hasta=${document.getElementById('repFHasta').value}`; });
        document.getElementById('btnPdfAbonos').addEventListener('click', () => window.open(`api/exportar.php?tipo=fiados_abonos&formato=pdf&desde=${document.getElementById('repADesde').value}&hasta=${document.getElementById('repAHasta').value}`, '_blank'));
        document.getElementById('btnXlsAbonos').addEventListener('click', () => { window.location.href = `api/exportar.php?tipo=fiados_abonos&formato=excel&desde=${document.getElementById('repADesde').value}&hasta=${document.getElementById('repAHasta').value}`; });
    }

    function openClientModal(cli, container) {
        const defCountry = window.PhoneFormatter
            ? window.PhoneFormatter.detectCountry(cli?.telefono || '', storeDefaultCountry())
            : 'PE';
        openModal(cli ? 'EDITAR CLIENTE A CREDITO' : 'NUEVO CLIENTE A CREDITO (FIADO)', `
            <form id="formClient">
                <div class="form-grid">
                    <div class="form-group">
                        <label>Nombre Completo *</label>
                        <input type="text" id="fcNombre" class="ui-input" value="${esc(cli?.nombre_completo || '')}" required>
                    </div>
                    <div class="form-group">
                        <label>Numero de Telefono * (Obligatorio)</label>
                        <div class="phone-input-group">
                            <select id="fcTelCountry" class="ui-select mono phone-country-sel">${window.PhoneFormatter ? window.PhoneFormatter.renderCountryOptions(defCountry) : '<option value="PE">PE +51</option>'}</select>
                            <input type="tel" id="fcTelefono" class="ui-input mono" value="${esc(cli?.telefono || '')}" autocomplete="tel" required>
                        </div>
                    </div>
                    <div class="form-group">
                        <label>DNI / Documento</label>
                        <input type="text" id="fcDoc" class="ui-input mono" value="${esc(cli?.documento_identidad || '')}">
                    </div>
                    <div class="form-group">
                        <label>Limite de Credito</label>
                        <input type="number" id="fcLimite" class="ui-input mono" value="${cli ? cli.limite_credito : 500}" min="0" step="10">
                    </div>
                    <div class="form-group">
                        <label>Dia de Corte Mensual</label>
                        <input type="number" id="fcCorte" class="ui-input mono" value="${cli ? cli.dia_corte_mes : 30}" min="1" max="31">
                    </div>
                    <div class="form-group">
                        <label>Direccion</label>
                        <input type="text" id="fcDir" class="ui-input" value="${esc(cli?.direccion || '')}">
                    </div>
                    ${cli && isAdmin ? `
                    <div class="form-group">
                        <label>Ajuste Directo Deuda Actual (Admin)</label>
                        <input type="number" id="fcDeuda" class="ui-input mono" value="${cli.deuda_actual}" min="0" step="0.10">
                    </div>` : ''}
                </div>
                <div class="form-group">
                    <label>Notas</label>
                    <input type="text" id="fcNotas" class="ui-input" value="${esc(cli?.notas || '')}">
                </div>
                <button type="submit" class="ui-btn primary full">${cli ? 'GUARDAR CAMBIOS' : 'REGISTRAR CLIENTE'}</button>
            </form>
        `, () => {
            const fcTelEl = document.getElementById('fcTelefono');
            const fcSelEl = document.getElementById('fcTelCountry');
            window.PhoneFormatter?.bindInput(fcTelEl, () => fcSelEl.value, fcSelEl);
            document.getElementById('formClient').addEventListener('submit', async (e) => {
                e.preventDefault();
                const telVal = fcTelEl.value.trim();
                if (window.PhoneFormatter && !window.PhoneFormatter.isValid(telVal, fcSelEl.value, false)) {
                    toast(window.PhoneFormatter.validationMessage(fcSelEl.value), 'error');
                    fcTelEl.focus();
                    return;
                }
                const payload = {
                    id: cli?.id,
                    nombre_completo: document.getElementById('fcNombre').value.trim(),
                    telefono: telVal,
                    documento_identidad: document.getElementById('fcDoc').value.trim(),
                    limite_credito: Number(document.getElementById('fcLimite').value || 0),
                    dia_corte_mes: Number(document.getElementById('fcCorte').value || 30),
                    direccion: document.getElementById('fcDir').value.trim(),
                    notas: document.getElementById('fcNotas').value.trim()
                };
                if (cli && isAdmin && document.getElementById('fcDeuda')) {
                    payload.deuda_actual = Number(document.getElementById('fcDeuda').value || 0);
                }
                try {
                    if (cli) await put('api/clientes.php', payload);
                    else await post('api/clientes.php', payload);
                    toast('Cliente guardado correctamente.', 'success');
                    closeModal();
                    if (typeof onDone === 'function') await onDone();
                    else if (container) await renderClientes(container);
                } catch (err) { toast(err.message, 'error'); }
            });
        });
    }

    function openAbonoModal(cli, container, onDone = null) {
        if (!cli) return;
        openModal(`REGISTRAR ABONO // ${cli.nombre_completo}`, `
            <div class="ui-alert ok mono">
                DEUDA ACTUAL TOTAL: <strong>${money(cli.deuda_actual)}</strong><br>
                TELEFONO: ${esc(cli.telefono)}
            </div>
            <form id="formAbono">
                <div class="form-grid">
                    <div class="form-group">
                        <label>Monto del Abono *</label>
                        <input type="number" id="abMonto" class="ui-input mono" value="${cli.deuda_actual}" max="${cli.deuda_actual}" min="0.10" step="0.10" required>
                    </div>
                    <div class="form-group">
                        <label>Metodo de Pago</label>
                        <select id="abMetodo" class="ui-select">
                            <option value="EFECTIVO">EFECTIVO</option>
                            <option value="YAPE">YAPE</option>
                            <option value="PLIN">PLIN</option>
                            <option value="TRANSFERENCIA">TRANSFERENCIA</option>
                        </select>
                    </div>
                </div>
                <div class="form-group">
                    <label>Observacion</label>
                    <input type="text" id="abObs" class="ui-input" placeholder="Ej. Abono quincenal / cancelacion total">
                </div>
                <button type="submit" class="ui-btn success full">${ico('check', 15)} DESCONTAR DE DEUDA TOTAL</button>
            </form>
        `, () => {
            document.getElementById('formAbono').addEventListener('submit', async (e) => {
                e.preventDefault();
                try {
                    const res = await post('api/clientes.php?action=abono', {
                        cliente_credito_id: cli.id,
                        monto_abono: Number(document.getElementById('abMonto').value),
                        metodo_pago: document.getElementById('abMetodo').value,
                        observacion: document.getElementById('abObs').value
                    });
                    toast(`Abono ${res.codigo_abono} aplicado. Nuevo saldo: ${money(res.saldo_nuevo)}`, 'success');
                    closeModal();
                    await refreshCajaBadge();
                    await renderClientes(container);
                } catch (err) { toast(err.message, 'error'); }
            });
        });
    }

    async function openClienteHistorial(clienteId, container) {
        try {
            const res = await get('api/clientes.php?action=historial&id=' + encodeURIComponent(clienteId));
            const c = res.cliente;
            const compras = res.compras || [];
            const abonos = res.abonos || [];

            openModal(`ESTADO DE CUENTA // ${c.nombre_completo}`, `
                <div class="kpi-grid" style="margin-bottom:14px;">
                    <div class="kpi-card warn"><span class="kpi-label mono">Deuda Total Actual</span><span class="kpi-value mono">${money(c.deuda_actual)}</span></div>
                    <div class="kpi-card"><span class="kpi-label mono">Compras Mes</span><span class="kpi-value mono">${money(c.compras_mes_actual)}</span></div>
                    <div class="kpi-card success"><span class="kpi-label mono">Abonos Mes</span><span class="kpi-value mono">${money(c.abonos_mes_actual)}</span></div>
                </div>
                <h4 class="mono" style="color:var(--ui-primary);margin:10px 0 6px;">HISTORIAL DE COMPRAS AL FIADO (${compras.length})</h4>
                <div class="table-wrap" style="margin-bottom:14px;">
                    <table class="ui-table">
                        <thead><tr><th>Fecha</th><th>Codigo</th><th>Detalle Productos</th><th>Total</th></tr></thead>
                        <tbody>
                            ${compras.length ? compras.map(v => `
                                <tr>
                                    <td class="mono">${dt(v.creado_en)}</td>
                                    <td class="mono">${esc(v.codigo_venta)}</td>
                                    <td>${(v.venta_detalles || []).map(d => `${esc(d.productos?.nombre || '')} x${d.cantidad}`).join(', ')}</td>
                                    <td class="mono" style="color:var(--ui-warn);font-weight:700;">${money(v.total)}</td>
                                </tr>
                            `).join('') : '<tr><td colspan="4" class="mono">Sin compras fiadas.</td></tr>'}
                        </tbody>
                    </table>
                </div>
                <h4 class="mono" style="color:var(--ui-secondary);margin:10px 0 6px;">HISTORIAL DE ABONOS (${abonos.length})</h4>
                <div class="table-wrap">
                    <table class="ui-table">
                        <thead><tr><th>Fecha</th><th>Codigo</th><th>Metodo</th><th>Abono</th><th>Saldo Restante</th>${isAdmin ? '<th>Accion</th>' : ''}</tr></thead>
                        <tbody>
                            ${abonos.length ? abonos.map(a => `
                                <tr>
                                    <td class="mono">${dt(a.creado_en)}</td>
                                    <td class="mono">${esc(a.codigo_abono)}</td>
                                    <td>${esc(a.metodo_pago)}</td>
                                    <td class="mono" style="color:var(--ui-secondary);font-weight:700;">-${money(a.monto_abono)}</td>
                                    <td class="mono">${money(a.saldo_nuevo)}</td>
                                    ${isAdmin ? `<td><button class="ui-btn xs danger btn-rev-abono" data-id="${esc(a.id)}">${ico('trash', 12)} Revertir</button></td>` : ''}
                                </tr>
                            `).join('') : `<tr><td colspan="${isAdmin ? 6 : 5}" class="mono">Sin abonos registrados.</td></tr>`}
                        </tbody>
                    </table>
                </div>
            `, (body) => {
                if (isAdmin) {
                    body.querySelectorAll('.btn-rev-abono').forEach(btn => {
                        btn.addEventListener('click', async () => {
                            if (!confirm('Revertir este abono? El monto volvera a sumarse a la deuda del cliente.')) return;
                            try {
                                await del('api/clientes.php?action=delete_abono&id=' + encodeURIComponent(btn.dataset.id));
                                toast('Abono revertido.', 'success');
                                closeModal();
                                if (container) await renderClientes(container);
                            } catch (err) { toast(err.message, 'error'); }
                        });
                    });
                }
            });
        } catch (err) { toast(err.message, 'error'); }
    }

    async function renderProductos(container) {
        const [prodRes, catRes] = await Promise.all([get('api/productos.php'), get('api/categorias.php')]);
        const productos = prodRes.productos || [];
        const categorias = catRes.categorias || [];

        container.innerHTML = `
            <div class="ui-card">
                <div class="toolbar">
                    <div class="toolbar-group">
                        <input type="text" id="prodSearch" class="ui-input" placeholder="Buscar prenda, talla, color..." style="width:260px;">
                        ${isAdmin ? `<label class="perm-toggle" style="padding:7px 10px;"><input type="checkbox" id="prodShowArchived"> Ver archivados</label>` : ''}
                    </div>
                    <div class="toolbar-group">
                        <button class="ui-btn ghost" id="btnProdCelular">${ico('phone', 15)} Registrar desde mi celular</button>
                        <button class="ui-btn primary" id="btnNewProd">${ico('plus', 15)} Nueva prenda</button>
                    </div>
                </div>
                <div class="table-wrap">
                    <table class="ui-table">
                        <thead><tr><th>Foto</th><th>Prenda</th><th>Talla / Color</th><th>Categoría</th><th>Compra</th><th>Venta</th><th>Stock</th><th>Acciones</th></tr></thead>
                        <tbody id="prodTableBody"></tbody>
                    </table>
                </div>
            </div>
        `;

        const draw = () => {
            const q = document.getElementById('prodSearch').value.toLowerCase().trim();
            const showArch = document.getElementById('prodShowArchived')?.checked || false;
            const rows = productos.filter(p => (showArch || p.activo) && (!q || `${p.nombre || ''} ${p.talla || ''} ${p.color || ''} ${p.marca || ''} ${p.qr_code || ''} ${p.codigo_barras || ''}`.toLowerCase().includes(q)));
            document.getElementById('prodTableBody').innerHTML = rows.length ? rows.map(p => `
                <tr style="${!p.activo ? 'opacity:0.55;' : ''}">
                    <td>${p.foto_url ? `<img class="prod-thumb" src="${esc(p.foto_url)}" alt="">` : `<div class="prod-thumb" style="display:flex;align-items:center;justify-content:center;color:var(--ui-muted);">${ico('productos', 17)}</div>`}</td>
                    <td><strong>${esc(p.nombre)}</strong> ${!p.activo ? '<span class="badge danger">ARCHIVADO</span>' : ''}<br><small class="mono" style="color:var(--ui-muted);">${p.marca ? esc(p.marca) + ' · ' : ''}QR: ${esc(p.qr_code || p.codigo_barras || '-')}</small></td>
                    <td><span class="size-pill">${esc(p.talla || 'Única')}</span> ${p.color ? `<span class="color-pill">${esc(p.color)}</span>` : ''}</td>
                    <td><span class="badge info">${esc(p.categorias?.nombre || 'General')}</span></td>
                    <td class="mono">${money(p.precio_compra)}</td>
                    <td class="mono" style="color:var(--ui-secondary);font-weight:700;">${money(p.precio_venta)}</td>
                    <td class="mono"><span class="badge ${Number(p.stock_actual) <= Number(p.stock_minimo) ? 'danger' : 'ok'}">${p.stock_actual}</span></td>
                    <td>
                        <div class="toolbar-group">
                            <button class="ui-btn xs btn-edit-prod" data-id="${esc(p.id)}">${ico('edit', 12)} Editar</button>
                            ${p.activo
                                ? `<button class="ui-btn xs danger btn-del-prod" data-id="${esc(p.id)}">${ico('trash', 12)} ${isAdmin ? 'Eliminar' : 'Archivar'}</button>`
                                : `<button class="ui-btn xs success btn-restore-prod" data-id="${esc(p.id)}">${ico('refresh', 12)} Activar</button>`
                            }
                        </div>
                    </td>
                </tr>
            `).join('') : '<tr><td colspan="8" style="padding:16px;color:var(--ui-muted);">Todavia no hay productos. Usa el boton Registrar producto.</td></tr>';

            container.querySelectorAll('.btn-edit-prod').forEach(b => b.addEventListener('click', () => openProductModal(productos.find(x => String(x.id) === String(b.dataset.id)), categorias, container)));
            container.querySelectorAll('.btn-restore-prod').forEach(b => b.addEventListener('click', async () => {
                try {
                    await put('api/productos.php', { id: b.dataset.id, activo: true });
                    toast('Producto reactivado.', 'success');
                    await renderProductos(container);
                } catch (err) { toast(err.message, 'error'); }
            }));
            container.querySelectorAll('.btn-del-prod').forEach(b => b.addEventListener('click', async () => {
                if (!confirm(isAdmin ? 'Eliminar este producto? (Si tiene ventas historicas se archivara automaticamente)' : 'Archivar este producto?')) return;
                try {
                    const res = await del(`api/productos.php?id=${encodeURIComponent(b.dataset.id)}${isAdmin ? '&hard=1' : ''}`);
                    toast(res.message || 'Producto eliminado.', 'success');
                    await renderProductos(container);
                } catch (err) { toast(err.message, 'error'); }
            }));
        };

        document.getElementById('prodSearch').addEventListener('input', draw);
        document.getElementById('prodShowArchived')?.addEventListener('change', draw);
        document.getElementById('btnNewProd').addEventListener('click', () => openProductModal(null, categorias, container));
        document.getElementById('btnProdCelular').addEventListener('click', openPairCelularModal);
        draw();
    }

    function openProductModal(prod, categorias, container, onSaved = null) {
        let fotoBase64 = '';
        const initialQr = prod?.qr_code || prod?.codigo_barras || '';
        openModal(prod ? 'Editar prenda' : 'Nueva prenda', `
            <form id="formProd">
                <div class="form-group">
                    <label>Foto de la prenda</label>
                    <div id="prodCamMount"></div>
                </div>
                <div class="form-grid">
                    <div class="form-group">
                        <label>Nombre de la prenda *</label>
                        <input type="text" id="fpNombre" class="ui-input" value="${esc(prod?.nombre || '')}" placeholder="Ej: Polo Oversize Heavy" required>
                    </div>
                    <div class="form-group">
                        <label>Categoría</label>
                        <select id="fpCat" class="ui-select">
                            <option value="">Sin categoría</option>
                            ${categorias.map(c => `<option value="${esc(c.id)}" ${String(prod?.categoria_id ?? '') === String(c.id) ? 'selected' : ''}>${esc(c.nombre)}</option>`).join('')}
                        </select>
                    </div>
                    <div class="form-group" style="grid-column:1 / -1;">
                        <label>Código QR / N° de producto (para escanear desde el celular)</label>
                        <div style="display:flex;gap:8px;align-items:center;">
                            <input type="text" id="fpQrCode" class="ui-input mono" value="${esc(initialQr)}" placeholder="Ej: 10025 o 7750001000011" maxlength="120" style="flex:1;">
                            <button type="button" class="ui-btn ghost sm" id="btnGenQrNum">Generar N°</button>
                        </div>
                        <div id="fpQrPreviewBox" style="display:none;align-items:center;gap:12px;margin-top:8px;padding:8px 10px;border-radius:10px;border:1px solid var(--ui-border);background:color-mix(in srgb, var(--ui-bg) 55%, transparent);">
                            <img id="fpQrImg" src="" alt="QR" style="width:76px;height:76px;border-radius:8px;background:#fff;padding:4px;">
                            <div style="flex:1;min-width:0;">
                                <div class="mono" style="font-size:12px;font-weight:700;color:var(--ui-primary);" id="fpQrTxt"></div>
                                <small style="color:var(--ui-muted);display:block;margin:2px 0 6px;">Al escanear este QR con el celular se agrega directo a la canasta.</small>
                                <a id="fpQrDownload" download="qr_prenda.png" href="#" class="ui-btn ghost xs">Descargar QR</a>
                            </div>
                        </div>
                    </div>
                    <div class="form-group">
                        <label>Talla *</label>
                        <select id="fpTalla" class="ui-select">
                            ${CLOTHING_SIZES.map(sz => `<option value="${esc(sz)}" ${(prod?.talla || 'M') === sz ? 'selected' : ''}>${esc(sz)}</option>`).join('')}
                        </select>
                    </div>
                    <div class="form-group">
                        <label>Color</label>
                        <input type="text" id="fpColor" class="ui-input" value="${esc(prod?.color || '')}" placeholder="Ej: Negro, Blanco, Azul" maxlength="40">
                    </div>
                    <div class="form-group">
                        <label>Precio de venta (${esc(state.ui.simbolo_moneda || 'S/')}) *</label>
                        <input type="number" id="fpVenta" class="ui-input mono" value="${prod ? prod.precio_venta : ''}" min="0" step="0.01" required>
                    </div>
                    <div class="form-group">
                        <label>Precio de compra (${esc(state.ui.simbolo_moneda || 'S/')})</label>
                        <input type="number" id="fpCompra" class="ui-input mono" value="${prod ? prod.precio_compra : 0}" min="0" step="0.01">
                    </div>
                    ${!prod ? `
                    <div class="form-group">
                        <label>Stock inicial</label>
                        <input type="number" id="fpStockIni" class="ui-input mono" value="1" min="0" step="1">
                    </div>` : ''}
                    ${prod && isAdmin ? `
                    <div class="form-group">
                        <label>Stock actual</label>
                        <input type="number" id="fpStockAct" class="ui-input mono" value="${prod.stock_actual}" min="0" step="1">
                    </div>` : ''}
                </div>
                <details style="margin-top:6px;">
                    <summary style="cursor:pointer;color:var(--ui-primary);font-size:13.5px;">Más datos (opcional)</summary>
                    <div class="form-grid" style="margin-top:10px;">
                        <div class="form-group">
                            <label>Marca / Colección</label>
                            <input type="text" id="fpMarca" class="ui-input" value="${esc(prod?.marca || '')}" placeholder="Ej: Urban, Verano 2026" maxlength="60">
                        </div>
                        <div class="form-group">
                            <label>Tipo de unidad</label>
                            <select id="fpUnidad" class="ui-select">
                                ${['PRENDA', 'PAR', 'CONJUNTO', 'PACK', 'UND'].map(u => `<option value="${u}" ${(prod?.unidad_medida || 'PRENDA') === u ? 'selected' : ''}>${u}</option>`).join('')}
                            </select>
                        </div>
                        <div class="form-group">
                            <label>Stock mínimo de alerta</label>
                            <input type="number" id="fpMin" class="ui-input mono" value="${prod ? prod.stock_minimo : 3}" min="0" step="1">
                        </div>
                        ${!prod ? `
                        <div class="form-group"><label>Proveedor</label><input type="text" id="fpProv" class="ui-input" placeholder="Ej: Taller / Proveedor"></div>` : ''}
                    </div>
                </details>
                <button type="submit" class="ui-btn primary full" style="margin-top:14px;">${ico('check', 15)} ${prod ? 'Guardar cambios' : 'Guardar prenda'}</button>
            </form>
        `, () => {
            window.CameraOptimizer.mountWidget(document.getElementById('prodCamMount'), {
                initialUrl: prod?.foto_url || '',
                maxDim: 800,
                onChange: (b64) => { fotoBase64 = b64; }
            });

            const qrInp = document.getElementById('fpQrCode');
            const qrBox = document.getElementById('fpQrPreviewBox');
            const qrImg = document.getElementById('fpQrImg');
            const qrTxt = document.getElementById('fpQrTxt');
            const qrDl = document.getElementById('fpQrDownload');

            const refreshQrPreview = () => {
                const val = (qrInp?.value || '').trim();
                if (!val || !window.QREngine) {
                    if (qrBox) qrBox.style.display = 'none';
                    return;
                }
                try {
                    const url = window.QREngine.generateDataUrl(val, 240);
                    qrImg.src = url;
                    qrTxt.textContent = val;
                    qrDl.href = url;
                    qrDl.download = 'qr_' + val.replace(/[^a-zA-Z0-9_-]/g, '') + '.png';
                    qrBox.style.display = 'flex';
                } catch (_) {
                    if (qrBox) qrBox.style.display = 'none';
                }
            };
            qrInp?.addEventListener('input', refreshQrPreview);
            document.getElementById('btnGenQrNum')?.addEventListener('click', () => {
                const num = String(Math.floor(10000000 + Math.random() * 90000000));
                qrInp.value = num;
                refreshQrPreview();
            });
            refreshQrPreview();

            document.getElementById('formProd').addEventListener('submit', async (e) => {
                e.preventDefault();
                const qrVal = (document.getElementById('fpQrCode')?.value || '').trim();
                const payload = {
                    id: prod?.id,
                    nombre: document.getElementById('fpNombre').value.trim(),
                    categoria_id: document.getElementById('fpCat').value || null,
                    qr_code: qrVal,
                    codigo_barras: qrVal || (prod?.codigo_barras || ''),
                    talla: document.getElementById('fpTalla').value || 'Única',
                    color: document.getElementById('fpColor').value.trim(),
                    marca: document.getElementById('fpMarca').value.trim(),
                    unidad_medida: document.getElementById('fpUnidad').value,
                    precio_compra: Number(document.getElementById('fpCompra').value || 0),
                    precio_venta: Number(document.getElementById('fpVenta').value || 0),
                    stock_minimo: Number(document.getElementById('fpMin').value || 3),
                    foto_base64: fotoBase64
                };
                if (prod && isAdmin && document.getElementById('fpStockAct')) {
                    payload.stock_actual = Number(document.getElementById('fpStockAct').value || 0);
                }
                if (!prod) {
                    payload.stock_inicial = Number(document.getElementById('fpStockIni').value || 0);
                    payload.proveedor = document.getElementById('fpProv')?.value.trim() || '';
                }
                try {
                    if (prod) await put('api/productos.php', payload);
                    else await post('api/productos.php', payload);
                    toast('Prenda guardada.', 'success');
                    closeModal();
                    if (onSaved) await onSaved();
                    else await renderProductos(container);
                } catch (err) { toast(err.message, 'error'); }
            });
        });
    }

    async function renderInventario(container) {
        const [invRes, prodRes, catRes] = await Promise.all([
            get('api/productos.php?mode=inventario'),
            isAdmin ? get('api/productos.php') : Promise.resolve({ productos: [] }),
            isAdmin ? get('api/categorias.php') : Promise.resolve({ categorias: [] })
        ]);
        const list = invRes.inventario || [];
        const allProds = prodRes.productos || [];
        const allCats = catRes.categorias || [];
        const totCosto = list.reduce((a, i) => a + Number(i.valor_inventario_costo || 0), 0);
        const totVenta = list.reduce((a, i) => a + Number(i.valor_inventario_venta || 0), 0);
        const bajosCnt = list.filter(i => ['SIN_STOCK', 'STOCK_BAJO'].includes(i.estado_stock)).length;

        container.innerHTML = `
            <div class="kpi-grid">
                <div class="kpi-card"><div class="kpi-top"><span class="kpi-label mono">VALOR EN COSTO</span><span class="kpi-icon">${ico('inventario', 17)}</span></div><span class="kpi-value mono">${money(totCosto)}</span></div>
                <div class="kpi-card"><div class="kpi-top"><span class="kpi-label mono">VALOR EN VENTA</span><span class="kpi-icon">${ico('ventas', 17)}</span></div><span class="kpi-value mono">${money(totVenta)}</span></div>
                <div class="kpi-card success"><div class="kpi-top"><span class="kpi-label mono">GANANCIA PROYECTADA</span><span class="kpi-icon">${ico('trending', 17)}</span></div><span class="kpi-value mono">${money(totVenta - totCosto)}</span></div>
                <div class="kpi-card ${bajosCnt > 0 ? 'danger' : ''}"><div class="kpi-top"><span class="kpi-label mono">STOCK BAJO / AGOTADO</span><span class="kpi-icon">${ico('alert', 17)}</span></div><span class="kpi-value mono">${bajosCnt}</span></div>
            </div>

            <div class="ui-card">
                <div class="toolbar">
                    <div class="toolbar-group">
                        <input type="text" id="invSearch" class="ui-input" placeholder="Buscar prenda, talla o color..." style="width:230px;">
                        <select id="invFilterStock" class="ui-select" style="width:165px;">
                            <option value="">Todo el stock</option>
                            <option value="SIN_STOCK">Agotados</option>
                            <option value="STOCK_BAJO">Stock bajo</option>
                            <option value="NORMAL">Normal</option>
                        </select>
                    </div>
                    <div class="toolbar-group">
                        ${isAdmin ? `<button type="button" class="ui-btn primary" id="btnAddStockInv">${ico('plus', 15)} Agregar stock</button>` : ''}
                        <a class="ui-btn ghost" target="_blank" href="api/exportar.php?tipo=inventario&formato=pdf">${ico('pdf', 15)} PDF</a>
                        <a class="ui-btn success" href="api/exportar.php?tipo=inventario&formato=excel">${ico('excel', 15)} Excel</a>
                    </div>
                </div>
                <div class="table-wrap">
                    <table class="ui-table">
                        <thead><tr><th>Código</th><th>Prenda</th><th>Talla / Color</th><th>Categoría</th><th>Compra</th><th>Venta</th><th>Margen</th><th>Stock</th><th>Estado</th>${isAdmin ? '<th>Acciones</th>' : ''}</tr></thead>
                        <tbody id="invBody"></tbody>
                    </table>
                </div>
            </div>
        `;

        const draw = () => {
            const q = document.getElementById('invSearch').value.toLowerCase().trim();
            const fs = document.getElementById('invFilterStock').value;
            const rows = list.filter(i => {
                const hay = `${i.nombre || ''} ${i.talla || ''} ${i.color || ''} ${i.marca || ''} ${i.categoria || ''}`.toLowerCase();
                return (!q || hay.includes(q)) && (!fs || i.estado_stock === fs);
            });
            document.getElementById('invBody').innerHTML = rows.length ? rows.map(i => {
                const stCls = i.estado_stock === 'SIN_STOCK' ? 'danger' : (i.estado_stock === 'STOCK_BAJO' ? 'warn' : 'ok');
                const stLbl = i.estado_stock === 'SIN_STOCK' ? 'AGOTADO' : (i.estado_stock === 'STOCK_BAJO' ? 'BAJO' : 'OK');
                return `
                    <tr>
                        <td class="mono">${esc(i.codigo_barras)}</td>
                        <td><strong>${esc(i.nombre)}</strong>${i.marca ? `<br><small style="color:var(--ui-muted);">${esc(i.marca)}</small>` : ''}</td>
                        <td><span class="size-pill">${esc(i.talla || 'Única')}</span> ${i.color ? `<span class="color-pill">${esc(i.color)}</span>` : ''}</td>
                        <td>${esc(i.categoria || 'General')}</td>
                        <td class="mono">${money(i.precio_compra)}</td>
                        <td class="mono">${money(i.precio_venta)}</td>
                        <td class="mono" style="color:var(--ui-secondary);">${Number(i.margen_porcentaje || 0).toFixed(1)}%</td>
                        <td class="mono"><strong>${i.stock_actual}</strong></td>
                        <td><span class="badge ${stCls}">${stLbl}</span></td>
                        ${isAdmin ? `<td><div class="toolbar-group"><button class="ui-btn xs primary btn-inv-addstock" data-id="${esc(i.id)}">${ico('plus', 12)} Stock</button><button class="ui-btn xs ghost btn-inv-edit" data-id="${esc(i.id)}">${ico('edit', 12)}</button></div></td>` : ''}
                    </tr>
                `;
            }).join('') : `<tr><td colspan="${isAdmin ? 10 : 9}" class="mono">Sin resultados.</td></tr>`;

            if (isAdmin) {
                container.querySelectorAll('.btn-inv-edit').forEach(btn => {
                    btn.addEventListener('click', () => {
                        const prod = allProds.find(p => String(p.id) === String(btn.dataset.id));
                        if (prod) openProductModal(prod, allCats, container, () => renderInventario(container));
                    });
                });
                container.querySelectorAll('.btn-inv-addstock').forEach(btn => {
                    btn.addEventListener('click', () => openAddStockModal(btn.dataset.id));
                });
            }
        };

        const openAddStockModal = (preselectId = '') => {
            const activeProds = allProds.filter(p => p.activo);
            if (!activeProds.length) {
                toast('Primero registra al menos una prenda.', 'error');
                return;
            }
            const todayStr = new Date().toISOString().slice(0, 10);
            const autoLot = 'COL-' + todayStr.replace(/-/g, '') + '-' + Math.floor(100 + Math.random() * 900);
            const initialProd = activeProds.find(p => String(p.id) === String(preselectId)) || activeProds[0];

            openModal('Agregar Stock de Prenda', `
                <form id="formAddStockInv">
                    <div class="form-grid">
                        <div class="form-group" style="grid-column:1 / -1;">
                            <label>Prenda *</label>
                            <select id="asProdId" class="ui-select" required>
                                ${activeProds.map(p => `<option value="${esc(p.id)}" data-costo="${esc(p.precio_compra)}" ${String(p.id) === String(initialProd.id) ? 'selected' : ''}>${esc(p.nombre)} · Talla ${esc(p.talla || 'Única')}${p.color ? ' · ' + esc(p.color) : ''} (Stock: ${p.stock_actual})</option>`).join('')}
                            </select>
                        </div>
                        <div class="form-group">
                            <label>Cantidad a ingresar *</label>
                            <input type="number" id="asCant" class="ui-input mono" min="1" step="1" placeholder="Ej: 12" required autofocus>
                        </div>
                        <div class="form-group">
                            <label>Costo unitario (${esc(state.ui.simbolo_moneda || 'S/')})</label>
                            <input type="number" id="asCosto" class="ui-input mono" min="0" step="0.01" value="${esc(initialProd.precio_compra || 0)}">
                        </div>
                        <div class="form-group">
                            <label>Código de colección / ingreso</label>
                            <input type="text" id="asLote" class="ui-input mono" value="${autoLot}" required>
                        </div>
                        <div class="form-group">
                            <label>Proveedor / Taller (opcional)</label>
                            <input type="text" id="asProv" class="ui-input" placeholder="Ej: Gamarra / Taller Norte">
                        </div>
                    </div>
                    <button type="submit" class="ui-btn primary full" style="margin-top:12px;">${ico('check', 15)} Guardar ingreso</button>
                </form>
            `, () => {
                document.getElementById('asProdId').addEventListener('change', (e) => {
                    const opt = e.target.selectedOptions?.[0];
                    if (opt && opt.dataset.costo !== undefined) {
                        document.getElementById('asCosto').value = opt.dataset.costo;
                    }
                });
                document.getElementById('formAddStockInv').addEventListener('submit', async (e) => {
                    e.preventDefault();
                    try {
                        await post('api/lotes.php', {
                            producto_id: document.getElementById('asProdId').value,
                            cantidad: Number(document.getElementById('asCant').value || 0),
                            costo_unitario: Number(document.getElementById('asCosto').value || 0),
                            codigo_lote: document.getElementById('asLote').value.trim(),
                            proveedor: document.getElementById('asProv').value.trim()
                        });
                        toast('Stock actualizado.', 'success');
                        window.BodegaV12?.broadcastSync?.('stock');
                        closeModal();
                        await renderInventario(container);
                    } catch (err) {
                        toast(err.message, 'error');
                    }
                });
            });
        };

        document.getElementById('btnAddStockInv')?.addEventListener('click', () => openAddStockModal(''));
        document.getElementById('invSearch').addEventListener('input', draw);
        document.getElementById('invFilterStock').addEventListener('change', draw);
        draw();
    }

    async function renderLotes(container) {
        const [lotesRes, prodRes] = await Promise.all([get('api/lotes.php'), get('api/productos.php')]);
        const lotes = lotesRes.lotes || [];
        const productos = (prodRes.productos || []).filter(p => p.activo);

        container.innerHTML = `
            <div class="ui-card">
                <div class="toolbar">
                    <h3>${ico('lotes', 16)} INGRESOS Y COLECCIONES DE PRENDAS</h3>
                    <div class="toolbar-group">
                        <button class="ui-btn primary" id="btnNewLote">${ico('plus', 15)} Ingresar Mercadería</button>
                        <a class="ui-btn sm" target="_blank" href="api/exportar.php?tipo=lotes&formato=pdf">${ico('pdf', 14)} PDF</a>
                        <a class="ui-btn sm success" href="api/exportar.php?tipo=lotes&formato=excel">${ico('excel', 14)} Excel</a>
                    </div>
                </div>
                <div class="table-wrap">
                    <table class="ui-table">
                        <thead><tr><th>Código</th><th>Prenda</th><th>Fecha Ingreso</th><th>Inicial</th><th>Actual</th><th>Costo Unit.</th><th>Proveedor</th><th>Estado</th><th>Acciones</th></tr></thead>
                        <tbody>
                            ${lotes.length ? lotes.map(l => {
                                const cls = l.estado === 'ACTIVO' ? 'ok' : 'warn';
                                return `
                                    <tr>
                                        <td class="mono"><strong>${esc(l.codigo_lote)}</strong></td>
                                        <td>${esc(l.productos?.nombre || '')}</td>
                                        <td class="mono">${esc(l.fecha_fabricacion || String(l.creado_en || '').slice(0, 10) || '-')}</td>
                                        <td class="mono">${l.cantidad_inicial}</td>
                                        <td class="mono" style="font-weight:700;">${l.cantidad_actual}</td>
                                        <td class="mono">${money(l.costo_unitario)}</td>
                                        <td>${esc(l.proveedor || '-')}</td>
                                        <td><span class="badge ${cls}">${esc(l.estado)}</span></td>
                                        <td>
                                            <div class="toolbar-group">
                                                ${isAdmin ? `<button class="ui-btn xs btn-edit-lote" data-id="${esc(l.id)}">${ico('edit', 12)} Editar</button>` : ''}
                                                ${l.estado !== 'RETIRADO' ? `<button class="ui-btn xs warn btn-retirar-lote" data-id="${esc(l.id)}">Retirar</button>` : ''}
                                                ${isAdmin ? `<button class="ui-btn xs danger btn-del-lote" data-id="${esc(l.id)}">${ico('trash', 12)}</button>` : ''}
                                            </div>
                                        </td>
                                    </tr>
                                `;
                            }).join('') : '<tr><td colspan="9" class="mono">Sin ingresos registrados.</td></tr>'}
                        </tbody>
                    </table>
                </div>
            </div>
        `;

        document.getElementById('btnNewLote').addEventListener('click', () => {
            openModal('INGRESAR LOTE DE MERCADERIA (SUMA STOCK + KARDEX)', `
                <form id="formLote">
                    <div class="form-grid">
                        <div class="form-group">
                            <label>Producto *</label>
                            <select id="flProd" class="ui-select" required>
                                <option value="">-- Seleccione --</option>
                                ${productos.map(p => `<option value="${esc(p.id)}" data-cost="${p.precio_compra}">${esc(p.nombre)} (Stock: ${p.stock_actual})</option>`).join('')}
                            </select>
                        </div>
                        <div class="form-group">
                            <label>Codigo de Lote *</label>
                            <input type="text" id="flCodigo" class="ui-input mono" value="LT-${new Date().toISOString().slice(0,10).replace(/-/g,'')}-${Math.floor(100+Math.random()*900)}" required>
                        </div>
                        <div class="form-group">
                            <label>Cantidad Ingresada *</label>
                            <input type="number" id="flCant" class="ui-input mono" min="0.1" step="1" required>
                        </div>
                        <div class="form-group">
                            <label>Costo Unitario Compra *</label>
                            <input type="number" id="flCosto" class="ui-input mono" min="0" step="0.01" required>
                        </div>
                        <div class="form-group">
                            <label>Fecha de Ingreso / Colección</label>
                            <input type="date" id="flFab" class="ui-input mono" value="${new Date().toISOString().slice(0,10)}">
                        </div>
                        <div class="form-group">
                            <label>Proveedor / Taller</label>
                            <input type="text" id="flProv" class="ui-input" placeholder="Ej. Gamarra / Taller Textil / Mayorista">
                        </div>
                    </div>
                    <button type="submit" class="ui-btn primary full">${ico('check', 15)} REGISTRAR INGRESO DE LOTE</button>
                </form>
            `, () => {
                document.getElementById('flProd').addEventListener('change', (e) => {
                    const opt = e.target.selectedOptions[0];
                    if (opt && opt.dataset.cost) document.getElementById('flCosto').value = opt.dataset.cost;
                });
                document.getElementById('formLote').addEventListener('submit', async (e) => {
                    e.preventDefault();
                    try {
                        await post('api/lotes.php', {
                            producto_id: document.getElementById('flProd').value,
                            codigo_lote: document.getElementById('flCodigo').value.trim(),
                            cantidad: Number(document.getElementById('flCant').value),
                            costo_unitario: Number(document.getElementById('flCosto').value),
                            fecha_fabricacion: document.getElementById('flFab').value || null,
                            fecha_vencimiento: null,
                            proveedor: document.getElementById('flProv').value.trim()
                        });
                        toast('Lote ingresado y Kardex actualizado.', 'success');
                        closeModal();
                        await renderLotes(container);
                    } catch (err) { toast(err.message, 'error'); }
                });
            });
        });

        container.querySelectorAll('.btn-edit-lote').forEach(btn => {
            btn.addEventListener('click', () => {
                const l = lotes.find(x => String(x.id) === String(btn.dataset.id));
                if (!l) return;
                openModal(`EDITAR LOTE // ${l.codigo_lote}`, `
                    <form id="formEditLote">
                        <div class="form-grid">
                            <div class="form-group"><label>Codigo Lote</label><input type="text" id="elCodigo" class="ui-input mono" value="${esc(l.codigo_lote)}" required></div>
                            <div class="form-group"><label>Estado</label>
                                <select id="elEstado" class="ui-select">
                                    ${['ACTIVO', 'AGOTADO', 'RETIRADO'].map(s => `<option value="${s}" ${l.estado === s ? 'selected' : ''}>${s}</option>`).join('')}
                                </select>
                            </div>
                            <div class="form-group"><label>Cantidad Inicial</label><input type="number" id="elIni" class="ui-input mono" value="${l.cantidad_inicial}" min="0" step="0.1"></div>
                            <div class="form-group"><label>Cantidad Actual (Sync Stock)</label><input type="number" id="elAct" class="ui-input mono" value="${l.cantidad_actual}" min="0" step="0.1"></div>
                            <div class="form-group"><label>Costo Unitario</label><input type="number" id="elCosto" class="ui-input mono" value="${l.costo_unitario}" min="0" step="0.01"></div>
                            <div class="form-group"><label>Proveedor</label><input type="text" id="elProv" class="ui-input" value="${esc(l.proveedor || '')}"></div>
                            <div class="form-group"><label>Fecha de Ingreso</label><input type="date" id="elFab" class="ui-input mono" value="${esc(l.fecha_fabricacion || '')}"></div>
                        </div>
                        <button type="submit" class="ui-btn primary full">GUARDAR CAMBIOS DEL LOTE</button>
                    </form>
                `, () => {
                    document.getElementById('formEditLote').addEventListener('submit', async (e) => {
                        e.preventDefault();
                        try {
                            await put('api/lotes.php', {
                                id: l.id,
                                codigo_lote: document.getElementById('elCodigo').value.trim(),
                                estado: document.getElementById('elEstado').value,
                                cantidad_inicial: Number(document.getElementById('elIni').value),
                                cantidad_actual: Number(document.getElementById('elAct').value),
                                costo_unitario: Number(document.getElementById('elCosto').value),
                                proveedor: document.getElementById('elProv').value.trim(),
                                fecha_fabricacion: document.getElementById('elFab').value || null,
                                fecha_vencimiento: null
                            });
                            toast('Lote actualizado.', 'success');
                            closeModal();
                            await renderLotes(container);
                        } catch (err) { toast(err.message, 'error'); }
                    });
                });
            });
        });

        container.querySelectorAll('.btn-retirar-lote').forEach(btn => {
            btn.addEventListener('click', async () => {
                if (!confirm('Marcar este lote como RETIRADO para que no se despache en ventas?')) return;
                try {
                    await put('api/lotes.php', { id: btn.dataset.id, estado: 'RETIRADO' });
                    toast('Lote marcado como retirado.', 'success');
                    await renderLotes(container);
                } catch (err) { toast(err.message, 'error'); }
            });
        });

        container.querySelectorAll('.btn-del-lote').forEach(btn => {
            btn.addEventListener('click', async () => {
                if (!confirm('Eliminar este lote? Si tiene saldo restante se descontara del stock del producto.')) return;
                try {
                    await del('api/lotes.php?id=' + encodeURIComponent(btn.dataset.id));
                    toast('Lote eliminado.', 'success');
                    await renderLotes(container);
                } catch (err) { toast(err.message, 'error'); }
            });
        });
    }

    async function renderKardex(container) {
        const today = new Date().toISOString().slice(0, 10);
        const firstDay = today.slice(0, 8) + '01';
        const [prodRes, kRes] = await Promise.all([
            get('api/productos.php'),
            get(`api/kardex.php?desde=${firstDay}&hasta=${today}`)
        ]);
        const productos = prodRes.productos || [];
        let currentMovs = kRes.movimientos || [];

        container.innerHTML = `
            <div class="ui-card">
                <div class="toolbar">
                    <div class="toolbar-group">
                        <select id="kxProd" class="ui-select" style="width:200px;">
                            <option value="">Todos los productos</option>
                            ${productos.map(p => `<option value="${esc(p.id)}">${esc(p.nombre)}</option>`).join('')}
                        </select>
                        <select id="kxTipo" class="ui-select" style="width:175px;">
                            <option value="">Todos los tipos</option>
                            <option value="ENTRADA_COMPRA">ENTRADA_COMPRA</option>
                            <option value="SALIDA_VENTA">SALIDA_VENTA</option>
                            <option value="AJUSTE_POSITIVO">AJUSTE_POSITIVO</option>
                            <option value="AJUSTE_NEGATIVO">AJUSTE_NEGATIVO</option>
                            <option value="MERMA_VENCIMIENTO">MERMA / PRENDA DAÑADA</option>
                            <option value="DEVOLUCION">DEVOLUCION</option>
                        </select>
                        <input type="date" id="kxDesde" class="ui-input mono" value="${firstDay}" style="width:145px;">
                        <input type="date" id="kxHasta" class="ui-input mono" value="${today}" style="width:145px;">
                        <button class="ui-btn primary" id="btnKxFilter">${ico('search', 14)} Filtrar</button>
                    </div>
                    <div class="toolbar-group">
                        <button class="ui-btn warn" id="btnKxAjuste">${ico('plus', 14)} Ajuste / Merma</button>
                        <button class="ui-btn sm" id="btnKxPdf">${ico('pdf', 14)} PDF</button>
                        <button class="ui-btn sm success" id="btnKxXls">${ico('excel', 14)} Excel</button>
                    </div>
                </div>
                <div class="table-wrap">
                    <table class="ui-table">
                        <thead><tr><th>Fecha/Hora</th><th>Producto</th><th>Lote</th><th>Movimiento</th><th>Cant.</th><th>Costo U.</th><th>Valor</th><th>Ant.</th><th>Saldo</th><th>Motivo</th>${isAdmin ? '<th>Admin</th>' : ''}</tr></thead>
                        <tbody id="kxBody"></tbody>
                    </table>
                </div>
            </div>
        `;

        const renderRows = (movs) => {
            currentMovs = movs;
            document.getElementById('kxBody').innerHTML = movs.length ? movs.map(m => {
                const isIn = ['ENTRADA_COMPRA', 'AJUSTE_POSITIVO', 'DEVOLUCION'].includes(m.tipo_movimiento);
                return `
                    <tr>
                        <td class="mono">${dt(m.creado_en)}</td>
                        <td><strong>${esc(m.productos?.nombre || '')}</strong></td>
                        <td class="mono">${esc(m.lotes?.codigo_lote || '-')}</td>
                        <td><span class="badge ${isIn ? 'ok' : 'danger'}">${esc(m.tipo_movimiento)}</span></td>
                        <td class="mono" style="font-weight:700;">${isIn ? '+' : '-'}${m.cantidad}</td>
                        <td class="mono">${money(m.costo_unitario)}</td>
                        <td class="mono">${money(m.valor_total)}</td>
                        <td class="mono">${m.stock_anterior}</td>
                        <td class="mono" style="color:var(--ui-primary);font-weight:700;">${m.stock_posterior}</td>
                        <td>${esc(m.motivo || '')}</td>
                        ${isAdmin ? `<td><div class="toolbar-group"><button class="ui-btn xs btn-edit-kx" data-id="${esc(m.id)}">${ico('edit', 12)}</button><button class="ui-btn xs danger btn-del-kx" data-id="${esc(m.id)}">${ico('trash', 12)}</button></div></td>` : ''}
                    </tr>
                `;
            }).join('') : `<tr><td colspan="${isAdmin ? 11 : 10}" class="mono">Sin movimientos en el periodo.</td></tr>`;

            if (isAdmin) {
                container.querySelectorAll('.btn-edit-kx').forEach(btn => {
                    btn.addEventListener('click', () => {
                        const m = currentMovs.find(x => String(x.id) === String(btn.dataset.id));
                        if (!m) return;
                        openModal('EDITAR REGISTRO DE KARDEX', `
                            <form id="formEditKx">
                                <div class="form-group"><label>Costo Unitario</label><input type="number" id="ekCosto" class="ui-input mono" value="${m.costo_unitario}" min="0" step="0.01" required></div>
                                <div class="form-group"><label>Motivo / Observacion</label><input type="text" id="ekMotivo" class="ui-input" value="${esc(m.motivo || '')}" required></div>
                                <button type="submit" class="ui-btn primary full">ACTUALIZAR KARDEX</button>
                            </form>
                        `, () => {
                            document.getElementById('formEditKx').addEventListener('submit', async (e) => {
                                e.preventDefault();
                                try {
                                    await put('api/kardex.php', {
                                        id: m.id,
                                        costo_unitario: Number(document.getElementById('ekCosto').value),
                                        motivo: document.getElementById('ekMotivo').value.trim()
                                    });
                                    toast('Registro de Kardex actualizado.', 'success');
                                    closeModal();
                                    await reloadKx();
                                } catch (err) { toast(err.message, 'error'); }
                            });
                        });
                    });
                });
                container.querySelectorAll('.btn-del-kx').forEach(btn => {
                    btn.addEventListener('click', async () => {
                        if (!confirm('Eliminar esta linea del historial Kardex?')) return;
                        try {
                            await del('api/kardex.php?id=' + encodeURIComponent(btn.dataset.id));
                            toast('Registro eliminado.', 'success');
                            await reloadKx();
                        } catch (err) { toast(err.message, 'error'); }
                    });
                });
            }
        };

        const reloadKx = async () => {
            const p = document.getElementById('kxProd').value;
            const t = document.getElementById('kxTipo').value;
            const d = document.getElementById('kxDesde').value;
            const h = document.getElementById('kxHasta').value;
            const res = await get(`api/kardex.php?producto_id=${p}&tipo=${t}&desde=${d}&hasta=${h}`);
            renderRows(res.movimientos || []);
        };

        renderRows(currentMovs);
        document.getElementById('btnKxFilter').addEventListener('click', reloadKx);
        document.getElementById('btnKxPdf').addEventListener('click', () => window.open(`api/exportar.php?tipo=kardex&formato=pdf&desde=${document.getElementById('kxDesde').value}&hasta=${document.getElementById('kxHasta').value}`, '_blank'));
        document.getElementById('btnKxXls').addEventListener('click', () => { window.location.href = `api/exportar.php?tipo=kardex&formato=excel&desde=${document.getElementById('kxDesde').value}&hasta=${document.getElementById('kxHasta').value}`; });

        document.getElementById('btnKxAjuste').addEventListener('click', () => {
            openModal('AJUSTE MANUAL DE KARDEX / MERMA', `
                <form id="formAjusteKx">
                    <div class="form-grid">
                        <div class="form-group">
                            <label>Producto *</label>
                            <select id="akProd" class="ui-select" required>
                                <option value="">-- Seleccione --</option>
                                ${productos.filter(p => p.activo).map(p => `<option value="${esc(p.id)}">${esc(p.nombre)} (Stock: ${p.stock_actual})</option>`).join('')}
                            </select>
                        </div>
                        <div class="form-group">
                            <label>Tipo de Movimiento *</label>
                            <select id="akTipo" class="ui-select">
                                <option value="MERMA_VENCIMIENTO">MERMA / PRENDA DAÑADA O FALLA</option>
                                <option value="AJUSTE_NEGATIVO">AJUSTE NEGATIVO (Faltante)</option>
                                <option value="AJUSTE_POSITIVO">AJUSTE POSITIVO (Sobrante)</option>
                                <option value="DEVOLUCION">DEVOLUCION DE CLIENTE</option>
                            </select>
                        </div>
                        <div class="form-group">
                            <label>Cantidad *</label>
                            <input type="number" id="akCant" class="ui-input mono" min="0.1" step="1" required>
                        </div>
                        <div class="form-group">
                            <label>Costo Unitario (opcional)</label>
                            <input type="number" id="akCosto" class="ui-input mono" value="0" min="0" step="0.01">
                        </div>
                    </div>
                    <div class="form-group">
                        <label>Motivo / Justificacion *</label>
                        <input type="text" id="akMotivo" class="ui-input" placeholder="Ej. Prenda con falla de costura o daño" required>
                    </div>
                    <button type="submit" class="ui-btn warn full">APLICAR MOVIMIENTO EN KARDEX</button>
                </form>
            `, () => {
                document.getElementById('formAjusteKx').addEventListener('submit', async (e) => {
                    e.preventDefault();
                    try {
                        await post('api/kardex.php', {
                            producto_id: document.getElementById('akProd').value,
                            tipo_movimiento: document.getElementById('akTipo').value,
                            cantidad: Number(document.getElementById('akCant').value),
                            costo_unitario: Number(document.getElementById('akCosto').value || 0),
                            motivo: document.getElementById('akMotivo').value.trim()
                        });
                        toast('Ajuste registrado en Kardex.', 'success');
                        closeModal();
                        await reloadKx();
                    } catch (err) { toast(err.message, 'error'); }
                });
            });
        });
    }

    async function renderCategorias(container) {
        const { categorias } = await get('api/categorias.php');
        const list = categorias || [];
        container.innerHTML = `
            <div class="grid-2">
                <div class="ui-card">
                    <div class="card-head"><h3>${ico('plus', 16)} NUEVA CATEGORIA</h3></div>
                    <form id="formCat">
                        <div class="form-group"><label>Nombre *</label><input type="text" id="catNombre" class="ui-input" required></div>
                        <div class="form-group"><label>Descripcion</label><input type="text" id="catDesc" class="ui-input"></div>
                        <div class="form-group"><label>Color Identificador</label><input type="color" id="catColor" class="ui-input" value="#38bdf8" style="height:42px;padding:4px;"></div>
                        <button type="submit" class="ui-btn primary full">${ico('check', 15)} CREAR CATEGORIA</button>
                    </form>
                </div>
                <div class="ui-card">
                    <div class="card-head"><h3>${ico('categorias', 16)} CATEGORIAS ACTIVAS (${list.length})</h3></div>
                    <div class="table-wrap">
                        <table class="ui-table">
                            <thead><tr><th>Color</th><th>Nombre</th><th>Descripcion</th><th>Acciones</th></tr></thead>
                            <tbody>
                                ${list.map(c => `
                                    <tr>
                                        <td><span style="display:inline-block;width:18px;height:18px;border-radius:6px;background:${esc(c.color_hex)};"></span></td>
                                        <td><strong>${esc(c.nombre)}</strong></td>
                                        <td>${esc(c.descripcion || '')}</td>
                                        <td>
                                            <div class="toolbar-group">
                                                <button class="ui-btn xs btn-edit-cat" data-id="${esc(c.id)}">${ico('edit', 12)} Editar</button>
                                                <button class="ui-btn xs danger btn-del-cat" data-id="${esc(c.id)}">${ico('trash', 12)}</button>
                                            </div>
                                        </td>
                                    </tr>
                                `).join('')}
                            </tbody>
                        </table>
                    </div>
                </div>
            </div>
        `;

        document.getElementById('formCat').addEventListener('submit', async (e) => {
            e.preventDefault();
            try {
                await post('api/categorias.php', {
                    nombre: document.getElementById('catNombre').value.trim(),
                    descripcion: document.getElementById('catDesc').value.trim(),
                    color_hex: document.getElementById('catColor').value
                });
                toast('Categoria creada.', 'success');
                await renderCategorias(container);
            } catch (err) { toast(err.message, 'error'); }
        });

        container.querySelectorAll('.btn-edit-cat').forEach(btn => {
            btn.addEventListener('click', () => {
                const c = list.find(x => String(x.id) === String(btn.dataset.id));
                if (!c) return;
                openModal(`EDITAR CATEGORIA // ${c.nombre}`, `
                    <form id="formEditCat">
                        <div class="form-group"><label>Nombre *</label><input type="text" id="ecNombre" class="ui-input" value="${esc(c.nombre)}" required></div>
                        <div class="form-group"><label>Descripcion</label><input type="text" id="ecDesc" class="ui-input" value="${esc(c.descripcion || '')}"></div>
                        <div class="form-group"><label>Color Identificador</label><input type="color" id="ecColor" class="ui-input" value="${esc(c.color_hex || '#38bdf8')}" style="height:42px;padding:4px;"></div>
                        <button type="submit" class="ui-btn primary full">GUARDAR CAMBIOS</button>
                    </form>
                `, () => {
                    document.getElementById('formEditCat').addEventListener('submit', async (e) => {
                        e.preventDefault();
                        try {
                            await put('api/categorias.php', {
                                id: c.id,
                                nombre: document.getElementById('ecNombre').value.trim(),
                                descripcion: document.getElementById('ecDesc').value.trim(),
                                color_hex: document.getElementById('ecColor').value,
                                activo: true
                            });
                            toast('Categoria actualizada.', 'success');
                            closeModal();
                            await renderCategorias(container);
                        } catch (err) { toast(err.message, 'error'); }
                    });
                });
            });
        });

        container.querySelectorAll('.btn-del-cat').forEach(btn => {
            btn.addEventListener('click', async () => {
                if (!confirm('Eliminar esta categoria?')) return;
                try {
                    await del('api/categorias.php?id=' + encodeURIComponent(btn.dataset.id));
                    toast('Categoria eliminada.', 'success');
                    await renderCategorias(container);
                } catch (err) { toast(err.message, 'error'); }
            });
        });
    }

    async function renderReportes(container) {
        const today = new Date().toISOString().slice(0, 10);
        const firstDay = today.slice(0, 8) + '01';
        const cards = [
            ['inventario', 'inventario', 'Inventario Valorizado de Prendas', 'Stock actual, tallas, colores, precios compra/venta y margen.'],
            ['lotes', 'lotes', 'Ingresos y Colecciones', 'Trazabilidad por ingreso, proveedor, fecha y costo unitario.'],
            ['kardex', 'kardex', 'Kardex Valorizado por Fechas', 'Todas las entradas, salidas por venta, ajustes y mermas.'],
            ['fiados_cartera', 'clientes_credito', 'Cartera Fiado (Saldos Fin de Mes)', 'Deuda total acumulada por cliente, consumos y abonos del mes.'],
            ['fiados_fechas', 'ventas', 'Compras al Fiado por Fechas', 'Detalle cronologico de creditos otorgados en el periodo.'],
            ['fiados_abonos', 'wallet', 'Reporte de Abonos de Clientes', 'Pagos parciales y cancelaciones descontadas de deuda.'],
            ['caja_historial', 'caja', 'Cierres de Caja y Ganancia Diaria', 'Ventas, COGS, ganancia real del dia y arqueos de efectivo.']
        ];

        container.innerHTML = `
            <div class="ui-card">
                <div class="toolbar">
                    <h3>${ico('reportes', 16)} RANGO DE FECHAS PARA REPORTES PERIODICOS</h3>
                    <div class="toolbar-group">
                        <input type="date" id="biDesde" class="ui-input mono" value="${firstDay}" style="width:160px;">
                        <input type="date" id="biHasta" class="ui-input mono" value="${today}" style="width:160px;">
                    </div>
                </div>
            </div>
            <div class="grid-3">
                ${cards.map(([id, iconName, title, desc]) => `
                    <div class="ui-card">
                        <div class="card-head" style="margin-bottom:8px;"><h3>${ico(iconName, 16)} ${title}</h3></div>
                        <p style="font-size:12.5px;color:var(--ui-muted);margin-bottom:14px;">${desc}</p>
                        <div class="toolbar-group">
                            <button class="ui-btn sm primary btn-exp" data-tipo="${id}" data-fmt="pdf">${ico('pdf', 14)} PDF</button>
                            <button class="ui-btn sm success btn-exp" data-tipo="${id}" data-fmt="excel">${ico('excel', 14)} Excel</button>
                        </div>
                    </div>
                `).join('')}
            </div>
            <div class="ui-card">
                <div class="card-head"><h3>${ico('dashboard', 16)} CONEXION DIRECTA CON POWER BI DESKTOP</h3></div>
                <p style="font-size:13px;color:var(--ui-muted);">Su base de datos MySQL en XAMPP ya incluye vistas analiticas optimizadas para Power BI (Conector MySQL): <code class="mono">vw_bi_ventas_diarias</code>, <code class="mono">vw_bi_inventario_valorizado</code> y <code class="mono">vw_bi_cartera_fiado</code>.</p>
            </div>
        `;

        container.querySelectorAll('.btn-exp').forEach(btn => {
            btn.addEventListener('click', () => {
                const d = document.getElementById('biDesde').value;
                const h = document.getElementById('biHasta').value;
                const url = `api/exportar.php?tipo=${btn.dataset.tipo}&formato=${btn.dataset.fmt}&desde=${d}&hasta=${h}`;
                if (btn.dataset.fmt === 'pdf') window.open(url, '_blank');
                else window.location.href = url;
            });
        });
    }

    async function renderPersonalizacion(container) {
        const { config } = await get('api/personalizacion.php');
        const c = config || state.ui;
        let logoBase64 = '';
        let yapeQrBase64 = '';
        let removeYapeQr = false;

        container.innerHTML = `
            <div class="tabs-bar" style="flex-wrap:wrap;">
                <button type="button" class="tab-btn active" data-opt-tab="basico">${ico('personalizacion', 15)} Opciones y UI</button>
                <button type="button" class="tab-btn" data-opt-tab="solicitudes">${ico('usuarios', 15)} Solicitudes</button>
                <button type="button" class="tab-btn" data-opt-tab="notificaciones">${ico('alert', 15)} Notificaciones</button>
                <button type="button" class="tab-btn" data-opt-tab="integraciones">${ico('sliders', 15)} Asistente IA</button>
                <button type="button" class="tab-btn" data-opt-tab="historial">${ico('trash', 15)} Historial y Limpieza</button>
                <button type="button" class="tab-btn" data-opt-tab="avanzado">${ico('sliders', 15)} Avanzado</button>
            </div>

            <form id="formPersonalizacion">
                <div id="optTabBasico" style="display:flex;flex-direction:column;gap:16px;">
                    <div class="ui-card">
                        <div class="card-head">
                            <h3>${ico('personalizacion', 16)} ASPECTO Y TEMAS</h3>
                            <button type="button" class="ui-btn ghost xs" id="btnResetTheme">${ico('refresh', 13)} Restaurar predeterminado</button>
                        </div>

                        <div class="ui-section-label mono">Temas rápidos</div>
                        <div class="theme-presets-grid" id="themePresetsGrid">
                            ${THEME_PRESETS.map(p => `
                                <button type="button" class="theme-preset-card" data-preset="${esc(p.id)}">
                                    <div class="theme-preset-preview" style="background:${p.color_fondo};">
                                        <span class="theme-preset-bar" style="background:${p.color_panel};border:1px solid rgba(148,163,184,0.28);"></span>
                                        <div class="theme-preset-dots">
                                            <span style="background:${p.color_primario};"></span>
                                            <span style="background:${p.color_panel};"></span>
                                        </div>
                                    </div>
                                    <div class="theme-preset-meta">
                                        <strong>${esc(p.nombre)}</strong>
                                        <small class="mono">${p.modo_tema === 'light' ? 'Claro' : 'Oscuro'}</small>
                                    </div>
                                </button>
                            `).join('')}
                        </div>

                        <div class="ui-section-label mono">Ajuste manual de colores</div>
                        <div class="color-picker-grid">
                            <label class="color-picker-tile">
                                <input type="color" id="uiC1" value="${esc(c.color_primario || '#f43f5e')}">
                                <div class="color-picker-meta">
                                    <span>Color de botones</span>
                                    <code class="mono" id="hexC1">${esc((c.color_primario || '#f43f5e').toUpperCase())}</code>
                                </div>
                            </label>
                            <label class="color-picker-tile">
                                <input type="color" id="uiPanel" value="${esc(c.color_panel || '#141418')}">
                                <div class="color-picker-meta">
                                    <span>Color de paneles</span>
                                    <code class="mono" id="hexPanel">${esc((c.color_panel || '#141418').toUpperCase())}</code>
                                </div>
                            </label>
                            <label class="color-picker-tile">
                                <input type="color" id="uiFondo" value="${esc(c.color_fondo || '#09090b')}">
                                <div class="color-picker-meta">
                                    <span>Fondo general</span>
                                    <code class="mono" id="hexFondo">${esc((c.color_fondo || '#09090b').toUpperCase())}</code>
                                </div>
                            </label>
                        </div>
                    </div>

                    <div class="ui-card">
                        <div class="card-head">
                            <h3>${ico('wallet', 16)} Moneda de la tienda</h3>
                            <button type="button" class="ui-btn ghost xs" id="btnReplayTutorial">${ico('info', 13)} Ver tutorial</button>
                        </div>
                        <div class="form-group">
                            <label>Moneda de la tienda</label>
                            <select id="uiMonedaSelect" class="ui-select">
                                ${CURRENCIES.map(cur => `<option value="${cur.code}" ${(c.moneda || 'PEN') === cur.code ? 'selected' : ''}>${esc(cur.label)}</option>`).join('')}
                            </select>
                        </div>
                    </div>

                    <div class="ui-card">
                        <div class="card-head">
                            <h3>${ico('qr', 16)} QR de Yape (se muestra en Vender)</h3>
                            ${c.yape_qr_url ? '<button type="button" class="ui-btn xs danger" id="btnRemoveUiYape">Quitar QR</button>' : ''}
                        </div>
                        <div class="form-group">
                            <div id="uiYapeQrMount"></div>
                        </div>
                    </div>

                    <button type="submit" class="ui-btn primary full">${ico('check', 16)} GUARDAR OPCIONES Y UI</button>

                    <div class="ui-card danger-zone">
                        <div class="card-head">
                            <h3 style="color:var(--ui-danger);">${ico('alert', 17)} RESTABLECER TODO A FABRICA</h3>
                            <span class="badge danger">CLAVE ADMIN PRINCIPAL</span>
                        </div>
                        <p style="font-size:13px;color:var(--ui-muted);margin-bottom:14px;">
                            Borra <strong>todos los datos agregados por cualquiera</strong> (productos, lotes, ventas, fiados, cajas y locales extra).
                            <strong>NO elimina los usuarios con acceso al programa.</strong>
                        </p>
                        <button type="button" class="ui-btn danger full" id="btnOpenFactoryReset">${ico('trash', 15)} RESTABLECER SISTEMA A FABRICA</button>
                    </div>
                </div>

                <div id="optTabAvanzado" style="display:none;flex-direction:column;gap:16px;">
                    <div class="ui-card">
                        <div class="card-head"><h3>${ico('sliders', 16)} PERSONALIZACION DETALLADA (OPCIONES AVANZADAS)</h3></div>
                        <div class="form-grid">
                            <div class="form-group">
                                <label>Modo de Tema</label>
                                <select id="uiTema" class="ui-select">
                                    <option value="dark" ${c.modo_tema !== 'light' ? 'selected' : ''}>Modo Oscuro</option>
                                    <option value="light" ${c.modo_tema === 'light' ? 'selected' : ''}>Modo Claro</option>
                                </select>
                            </div>
                            <div class="form-group">
                                <label>Densidad Interfaz</label>
                                <select id="uiDensidad" class="ui-select">
                                    <option value="compact" ${c.densidad_ui === 'compact' ? 'selected' : ''}>Compacta</option>
                                    <option value="normal" ${c.densidad_ui === 'normal' ? 'selected' : ''}>Normal</option>
                                    <option value="spacious" ${c.densidad_ui === 'spacious' ? 'selected' : ''}>Amplia</option>
                                </select>
                            </div>
                        </div>

                        <div style="border-top:1px solid var(--ui-border);padding-top:14px;margin-top:10px;">
                            <div class="mono" style="font-size:11px;color:var(--ui-primary);margin-bottom:10px;">DATOS DETALLADOS DEL NEGOCIO PARA BOLETAS</div>
                            <div class="form-grid">
                                <div class="form-group"><label>Nombre de Local / Bodega</label><input type="text" id="uiNombre" class="ui-input" value="${esc(c.nombre_bodega || '')}"></div>
                                <div class="form-group"><label>RUC</label><input type="text" id="uiRuc" class="ui-input mono" value="${esc(c.ruc || '')}"></div>
                                <div class="form-group"><label>Teléfono</label><div class="phone-input-group"><select id="uiTelCountry" class="ui-select mono phone-country-sel">${window.PhoneFormatter ? window.PhoneFormatter.renderCountryOptions(window.PhoneFormatter.detectCountry(c.telefono || '', window.PhoneFormatter.countryFromCurrency(c.moneda || 'PEN'))) : '<option value="PE">PE +51</option>'}</select><input type="tel" id="uiTel" class="ui-input mono" value="${esc(c.telefono || '')}" autocomplete="tel"></div></div>
                                <div class="form-group"><label>Direccion</label><input type="text" id="uiDir" class="ui-input" value="${esc(c.direccion || '')}"></div>
                                <div class="form-group"><label>Lema</label><input type="text" id="uiLema" class="ui-input" value="${esc(c.lema || '')}"></div>
                                <div class="form-group"><label>Moneda activa</label><select id="uiMonedaAdv" class="ui-select">${CURRENCIES.map(cur => `<option value="${cur.code}" ${(c.moneda || 'PEN') === cur.code ? 'selected' : ''}>${esc(cur.label)}</option>`).join('')}</select></div>
                                <div class="form-group"><label>Cambiar contraseña de esta tienda (opcional)</label><input type="password" id="uiStorePass" class="ui-input mono" placeholder="Mínimo 4 caracteres" minlength="4" autocomplete="new-password"></div>
                            </div>
                        </div>

                        <div class="form-group" style="margin-top:8px;">
                            <label>Logotipo de Bodega (Opcional)</label>
                            <div id="uiLogoMount"></div>
                        </div>

                        <button type="submit" class="ui-btn primary full" style="margin-top:10px;">${ico('check', 16)} GUARDAR OPCIONES AVANZADAS</button>
                    </div>
                </div>

                <div id="optTabNotificaciones" style="display:none;flex-direction:column;gap:16px;">
                    <div class="ui-card">
                        <div class="card-head">
                            <h3>${ico('alert', 16)} Notificaciones</h3>
                            
                        </div>

                        <div id="optNotifMount" class="notif-admin-settings-grid"></div>
                        <div style="display:flex;flex-wrap:wrap;gap:10px;margin-top:16px;">
                            <button type="button" class="ui-btn primary" id="optBtnAllowPush">${ico('check', 15)} Activar notificaciones en este equipo</button>
                            <button type="button" class="ui-btn ghost" id="optBtnTestPush">${ico('alert', 15)} Enviar notificación de prueba</button>
                        </div>
                    </div>
                </div>

                <div id="optTabIntegraciones" style="display:none;flex-direction:column;gap:16px;">
                    <div class="ui-card">
                        <div class="card-head">
                            <h3>${ico('sliders', 16)} Asistente IA</h3>
                        </div>
                        <div class="form-group">
                            <label>Nombre del bot</label>
                            <input type="text" id="intIaNombre" class="ui-input" value="${esc(c.ia_config?.nombre_ia || 'Asistente de Moda')}" placeholder="Ej: Mi Asistente Bodega">
                        </div>
                        <button type="button" class="ui-btn primary full" id="btnSaveIntegraciones" style="margin-top:10px;">${ico('check', 16)} Guardar</button>
                    </div>
                </div>

                <div id="optTabHistorial" style="display:none;flex-direction:column;gap:16px;">
                    <div class="ui-card">
                        <div class="card-head">
                            <h3>${ico('trash', 16)} Borrar historial</h3>
                            
                        </div>

                        <div class="history-clean-grid">
                            <label class="notif-setting-card"><input type="checkbox" class="hist-cb" value="ventas"><span>Historial de Ventas y Boletas</span></label>
                            <label class="notif-setting-card"><input type="checkbox" class="hist-cb" value="kardex"><span>Historial de Kardex</span></label>
                            <label class="notif-setting-card"><input type="checkbox" class="hist-cb" value="caja"><span>Cierres de Caja cerrados</span></label>
                            <label class="notif-setting-card"><input type="checkbox" class="hist-cb" value="auditoria"><span>Auditoria del Sistema</span></label>
                            <label class="notif-setting-card"><input type="checkbox" class="hist-cb" value="notificaciones"><span>Historial de Notificaciones</span></label>
                            <label class="notif-setting-card"><input type="checkbox" class="hist-cb" value="cambios_apodo"><span>Cambios de Apodo / User</span></label>
                            <label class="notif-setting-card"><input type="checkbox" class="hist-cb" value="boletas_pdf"><span>Archivos PDF de Boletas</span></label>
                        </div>
                        <div class="form-group" style="max-width:340px;margin-top:10px;">
                            <label>Contrasena de Administrador *</label>
                            <input type="password" id="histAdminPass" class="ui-input mono" placeholder="Ingresa tu clave para confirmar">
                        </div>
                        <button type="button" class="ui-btn danger" id="btnDeleteHistoryNow" style="margin-top:8px;">${ico('trash', 15)} BORRAR HISTORIAL SELECCIONADO</button>
                    </div>
                </div>

                <div id="optTabSolicitudes" style="display:none;flex-direction:column;gap:16px;">
                    <div class="ui-card">
                        <div class="card-head">
                            <h3>${ico('usuarios', 16)} Acceso y solicitudes de esta tienda</h3>
                            <button type="button" class="ui-btn ghost xs" id="btnRefreshOptReqs">${ico('refresh', 13)} Actualizar</button>
                        </div>

                        <div class="store-code-banner" style="margin-bottom:12px;">
                            <div>
                                <small style="color:var(--ui-muted);display:block;font-size:11px;">ID especial de esta tienda</small>
                                <strong class="mono" id="optStoreAccessCode" style="font-size:17px;letter-spacing:0.08em;color:var(--ui-primary);">${esc(boot.tienda?.codigo_acceso || '---')}</strong>
                            </div>
                            <div style="display:flex;gap:6px;">
                                <button type="button" class="ui-btn ghost xs" id="btnCopyOptCode">Copiar ID</button>
                                <button type="button" class="ui-btn ghost xs" id="btnRegenOptCode">Cambiar ID</button>
                            </div>
                        </div>

                        <label class="notif-setting-card" style="margin-bottom:14px;">
                            <input type="checkbox" id="optReqAprobChk" ${boot.tienda?.requiere_aprobacion ? 'checked' : ''}>
                            <span>Recibir solicitudes (aprobar vendedores antes de que puedan entrar)</span>
                        </label>

                        <div id="optReqsMount" style="display:flex;flex-direction:column;gap:14px;">
                            <div class="mono" style="text-align:center;padding:18px;color:var(--ui-muted);">Cargando solicitudes...</div>
                        </div>
                    </div>
                </div>
            </form>
        `;

        container.querySelectorAll('[data-opt-tab]').forEach(btn => {
            btn.addEventListener('click', () => {
                container.querySelectorAll('[data-opt-tab]').forEach(x => x.classList.remove('active'));
                btn.classList.add('active');
                const tab = btn.dataset.optTab;
                document.getElementById('optTabBasico').style.display = tab === 'basico' ? 'flex' : 'none';
                document.getElementById('optTabAvanzado').style.display = tab === 'avanzado' ? 'flex' : 'none';
                const notifTabEl = document.getElementById('optTabNotificaciones');
                if (notifTabEl) notifTabEl.style.display = tab === 'notificaciones' ? 'flex' : 'none';
                const intTabEl = document.getElementById('optTabIntegraciones');
                if (intTabEl) intTabEl.style.display = tab === 'integraciones' ? 'flex' : 'none';
                const histTabEl = document.getElementById('optTabHistorial');
                if (histTabEl) histTabEl.style.display = tab === 'historial' ? 'flex' : 'none';
                const solTabEl = document.getElementById('optTabSolicitudes');
                if (solTabEl) solTabEl.style.display = tab === 'solicitudes' ? 'flex' : 'none';
                if (tab === 'solicitudes') loadOptSolicitudes();
            });
        });
        document.getElementById('btnTestE2ee')?.addEventListener('click', async () => {
            const out = document.getElementById('e2eeTestOut');
            try {
                const r = await window.CryptoVault.runSelfTest(boot.tiendaId);
                out.style.display = 'block';
                out.innerHTML = `
                    <div><strong>Texto original:</strong> ${esc(r.sampleText)}</div>
                    <div style="color:var(--ui-primary);margin:4px 0;"><strong>Cifrado en BD (${r.ms} ms):</strong> ${esc(r.cipher)}</div>
                    <div style="color:var(--ui-secondary);"><strong>Descifrado verificado:</strong> ${esc(r.plain)} (${r.verified ? 'OK ✓' : 'ERROR'})</div>
                `;
            } catch (err) { toast(err.message, 'error'); }
        });
        const loadOptSolicitudes = async () => {
            const mount = document.getElementById('optReqsMount');
            if (!mount) return;
            try {
                const data = await get('api/tiendas.php?action=solicitudes&tienda_id=' + encodeURIComponent(boot.tiendaId));
                if (data.tienda) {
                    const codeEl = document.getElementById('optStoreAccessCode');
                    const chkEl = document.getElementById('optReqAprobChk');
                    if (codeEl) codeEl.textContent = data.tienda.codigo_acceso || '---';
                    if (chkEl) chkEl.checked = Boolean(data.tienda.requiere_aprobacion);
                    if (boot.tienda) {
                        boot.tienda.codigo_acceso = data.tienda.codigo_acceso;
                        boot.tienda.requiere_aprobacion = data.tienda.requiere_aprobacion;
                    }
                }
                const pend = data.pendientes || [];
                const aprob = data.aprobados || [];

                const renderGoogleRow = (it, isPend) => `
                    <div class="monitor-user-card">
                        <div class="emp-avatar-wrap" style="width:40px;height:40px;">
                            ${it.google_foto
                                ? `<img src="${esc(it.google_foto)}" referrerpolicy="no-referrer" style="width:40px;height:40px;">`
                                : `<span class="emp-avatar-fallback" style="width:40px;height:40px;font-size:13px;">${esc((it.google_nombre || 'G').slice(0,2).toUpperCase())}</span>`}
                        </div>
                        <div style="flex:1;min-width:0;">
                            <strong style="font-size:13.5px;display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${esc(it.google_nombre)}</strong>
                            <div style="font-size:12px;color:var(--ui-primary);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${esc(it.google_email || 'Cuenta de Google')}</div>
                            <div class="mono" style="font-size:10.5px;color:var(--ui-muted);margin-top:2px;">${esc((it.creado_en || '').slice(5, 16))}</div>
                        </div>
                        <div style="display:flex;gap:6px;flex-shrink:0;">
                            ${isPend ? `
                                <button type="button" class="ui-btn success xs btn-opt-req-act" data-id="${it.id}" data-dec="APROBADO">Aceptar</button>
                                <button type="button" class="ui-btn danger xs btn-opt-req-act" data-id="${it.id}" data-dec="RECHAZADO">Rechazar</button>
                            ` : `
                                <button type="button" class="ui-btn danger xs btn-opt-req-act" data-id="${it.id}" data-dec="REVOCAR">Quitar</button>
                            `}
                        </div>
                    </div>
                `;

                mount.innerHTML = `
                    <div>
                        <div class="mono" style="font-size:11px;color:var(--ui-primary);margin-bottom:8px;">SOLICITUDES PENDIENTES (${pend.length})</div>
                        <div class="users-modal-list">
                            ${pend.length ? pend.map(it => renderGoogleRow(it, true)).join('') : '<div style="padding:14px;text-align:center;color:var(--ui-muted);font-size:13px;">Sin solicitudes pendientes.</div>'}
                        </div>
                    </div>
                    <div style="border-top:1px solid var(--ui-border);padding-top:12px;">
                        <div class="mono" style="font-size:11px;color:var(--ui-muted);margin-bottom:8px;">CUENTAS DE GOOGLE CON ACCESO (${aprob.length})</div>
                        <div class="users-modal-list">
                            ${aprob.length ? aprob.map(it => renderGoogleRow(it, false)).join('') : '<div style="padding:14px;text-align:center;color:var(--ui-muted);font-size:13px;">Ninguna cuenta de Google vinculada todavía.</div>'}
                        </div>
                    </div>
                `;

                mount.querySelectorAll('.btn-opt-req-act').forEach(b => {
                    b.addEventListener('click', async () => {
                        const dec = b.dataset.dec;
                        if (dec === 'REVOCAR' && !confirm('¿Quitar el acceso a esta cuenta de Google?')) return;
                        b.disabled = true;
                        try {
                            const r = await post('api/tiendas.php?action=responder_solicitud', { id: Number(b.dataset.id), decision: dec });
                            toast(r.message || 'Actualizado.', 'success');
                            window.BodegaV12?.broadcastSync?.('req_updated');
                            await loadOptSolicitudes();
                        } catch (err) {
                            toast(err.message, 'error');
                            b.disabled = false;
                        }
                    });
                });
            } catch (err) {
                mount.innerHTML = `<div class="ui-alert danger">${esc(err.message)}</div>`;
            }
        };

        document.getElementById('btnRefreshOptReqs')?.addEventListener('click', loadOptSolicitudes);
        document.getElementById('btnCopyOptCode')?.addEventListener('click', async () => {
            const code = document.getElementById('optStoreAccessCode')?.textContent?.trim() || '';
            try { await navigator.clipboard.writeText(code); toast('ID copiado: ' + code, 'success'); }
            catch (_) { toast('ID: ' + code, 'info'); }
        });
        document.getElementById('btnRegenOptCode')?.addEventListener('click', async () => {
            if (!confirm('¿Generar un nuevo ID especial para esta tienda? Los vendedores ya aprobados conservan su acceso.')) return;
            try {
                const r = await post('api/tiendas.php?action=regenerar_codigo', { tienda_id: boot.tiendaId });
                document.getElementById('optStoreAccessCode').textContent = r.codigo_acceso;
                if (boot.tienda) boot.tienda.codigo_acceso = r.codigo_acceso;
                toast(r.message || 'Nuevo ID generado.', 'success');
            } catch (err) { toast(err.message, 'error'); }
        });
        document.getElementById('optReqAprobChk')?.addEventListener('change', async (e) => {
            try {
                const r = await post('api/tiendas.php?action=toggle_aprobacion', {
                    tienda_id: boot.tiendaId,
                    requiere_aprobacion: e.target.checked
                });
                if (boot.tienda) boot.tienda.requiere_aprobacion = r.requiere_aprobacion;
                toast(r.message || 'Ajuste guardado.', 'success');
            } catch (err) {
                toast(err.message, 'error');
                e.target.checked = !e.target.checked;
            }
        });

        document.getElementById('btnSaveIntegraciones')?.addEventListener('click', async () => {
            try {
                const payload = {
                    ia_config: {
                        nombre_ia: document.getElementById('intIaNombre').value.trim() || 'Asistente de Moda'
                    }
                };
                const res = await post('api/personalizacion.php?action=integraciones', payload);
                if (res.config) {
                    state.ui = { ...state.ui, ...res.config };
                    window.APP_BOOT.ui = state.ui;
                    const aiT = document.getElementById('aiDrawerTitle');
                    if (aiT) aiT.textContent = res.config.ia_config?.nombre_ia || 'Asistente de Moda';
                }
                toast('Nombre del asistente guardado.', 'success');
            } catch (err) {
                toast(err.message, 'error');
            }
        });

        document.getElementById('btnDeleteHistoryNow')?.addEventListener('click', async () => {
            const targets = Array.from(document.querySelectorAll('.hist-cb:checked')).map(x => x.value);
            const pass = document.getElementById('histAdminPass').value;
            if (!targets.length) return toast('Selecciona al menos un historial para borrar.', 'error');
            if (!pass) return toast('Ingresa tu contrasena de administrador.', 'error');
            if (!confirm('¿Seguro que deseas borrar permanentemente los historiales seleccionados?')) return;
            try {
                const res = await post('api/historial.php', { targets, admin_password: pass });
                document.getElementById('histAdminPass').value = '';
                document.querySelectorAll('.hist-cb').forEach(x => { x.checked = false; });
                toast(res.message || 'Historial eliminado.', 'success');
                window.BodegaV12?.refreshNotifications();
            } catch (err) {
                toast(err.message, 'error');
            }
        });

        const optNotifMount = document.getElementById('optNotifMount');
        if (optNotifMount && window.BodegaV12) {
            const nc = window.BodegaV12.getNotifConfig();
            optNotifMount.innerHTML = window.BodegaV12.optionsList.map(([k, lbl]) => `
                <label class="notif-setting-card">
                    <input type="checkbox" class="opt-notif-cb" data-k="${k}" ${nc[k] ? 'checked' : ''} ${!isAdmin ? 'disabled' : ''}>
                    <span>${esc(lbl)}</span>
                </label>
            `).join('');
            optNotifMount.querySelectorAll('.opt-notif-cb').forEach(cb => {
                cb.addEventListener('change', async () => {
                    try {
                        await window.BodegaV12.saveNotifConfig({ [cb.dataset.k]: cb.checked });
                        toast('Configuración de notificaciones actualizada.', 'success');
                    } catch (err) {
                        toast(err.message, 'error');
                    }
                });
            });
            document.getElementById('optBtnAllowPush')?.addEventListener('click', () => window.BodegaV12.requestPushPermission());
            document.getElementById('optBtnTestPush')?.addEventListener('click', () => window.BodegaV12.notifyTest());
        }

        window.CameraOptimizer.mountWidget(document.getElementById('uiLogoMount'), {
            initialUrl: c.logo_url || '',
            maxDim: 400,
            onChange: (b64) => { logoBase64 = b64; }
        });

        window.CameraOptimizer.mountWidget(document.getElementById('uiYapeQrMount'), {
            initialUrl: c.yape_qr_url || '',
            maxDim: 600,
            onChange: (b64) => { yapeQrBase64 = b64; removeYapeQr = false; }
        });

        document.getElementById('btnRemoveUiYape')?.addEventListener('click', (e) => {
            removeYapeQr = true;
            yapeQrBase64 = '';
            const m = document.getElementById('uiYapeQrMount');
            if (m) m.innerHTML = '<div class="mono" style="font-size:12px;color:var(--ui-muted);padding:10px;">QR de Yape se eliminará al guardar.</div>';
            e.target.style.display = 'none';
        });

        const syncColorReadouts = () => {
            const c1 = (document.getElementById('uiC1')?.value || '#f43f5e').toLowerCase();
            const pan = (document.getElementById('uiPanel')?.value || '#141418').toLowerCase();
            const bg = (document.getElementById('uiFondo')?.value || '#09090b').toLowerCase();
            const mode = document.getElementById('uiTema')?.value || 'dark';
            const h1 = document.getElementById('hexC1');
            const hp = document.getElementById('hexPanel');
            const hb = document.getElementById('hexFondo');
            if (h1) h1.textContent = c1.toUpperCase();
            if (hp) hp.textContent = pan.toUpperCase();
            if (hb) hb.textContent = bg.toUpperCase();
            container.querySelectorAll('.theme-preset-card').forEach(card => {
                const pr = THEME_PRESETS.find(x => x.id === card.dataset.preset);
                const isMatch = pr && pr.modo_tema === mode
                    && pr.color_primario.toLowerCase() === c1
                    && pr.color_panel.toLowerCase() === pan
                    && pr.color_fondo.toLowerCase() === bg;
                card.classList.toggle('active', Boolean(isMatch));
            });
        };

        const collect = () => {
            const mode = document.getElementById('uiTema').value;
            const fallbackMode = mode === 'light' ? THEME_MODES.light : THEME_MODES.dark;
            return {
                nombre_bodega: document.getElementById('uiNombre').value.trim(),
                ruc: document.getElementById('uiRuc').value.trim(),
                telefono: document.getElementById('uiTel').value.trim(),
                direccion: document.getElementById('uiDir').value.trim(),
                lema: document.getElementById('uiLema').value.trim(),
                moneda: document.getElementById('uiMonedaSelect')?.value || 'PEN',
                simbolo_moneda: currencySymbolOf(document.getElementById('uiMonedaSelect')?.value || 'PEN'),
                modo_tema: mode,
                densidad_ui: document.getElementById('uiDensidad').value,
                color_primario: document.getElementById('uiC1').value,
                color_secundario: document.getElementById('uiC1').value,
                color_fondo: document.getElementById('uiFondo')?.value || fallbackMode.color_fondo,
                color_panel: document.getElementById('uiPanel').value,
                color_texto: state.ui.color_texto || fallbackMode.color_texto,
                alerta_vencimiento_dias: 0,
                store_password: (document.getElementById('uiStorePass')?.value || '').trim(),
                logo_base64: logoBase64,
                yape_qr_base64: yapeQrBase64,
                remove_yape_qr: removeYapeQr
            };
        };

        const applyPreset = (preset) => {
            if (!preset) return;
            document.getElementById('uiTema').value = preset.modo_tema;
            document.getElementById('uiC1').value = preset.color_primario;
            document.getElementById('uiPanel').value = preset.color_panel;
            const bgInp = document.getElementById('uiFondo');
            if (bgInp) bgInp.value = preset.color_fondo;
            state.ui = { ...state.ui, ...preset };
            syncColorReadouts();
            applyTheme(collect());
        };

        const applyMode = (mode) => {
            const selected = mode === 'light' ? THEME_MODES.light : THEME_MODES.dark;
            document.getElementById('uiTema').value = selected.modo_tema;
            document.getElementById('uiPanel').value = selected.color_panel;
            const bgInp = document.getElementById('uiFondo');
            if (bgInp) bgInp.value = selected.color_fondo;
            state.ui = { ...state.ui, ...selected };
            syncColorReadouts();
            applyTheme(collect());
        };

        container.querySelectorAll('.theme-preset-card').forEach(card => {
            card.addEventListener('click', () => {
                const pr = THEME_PRESETS.find(x => x.id === card.dataset.preset);
                if (pr) applyPreset(pr);
            });
        });

        document.getElementById('btnResetTheme')?.addEventListener('click', () => {
            applyPreset(THEME_PRESETS[0]);
            toast('Tema predeterminado aplicado. Pulsa Guardar para conservarlo.', 'info');
        });

        const monSel1 = document.getElementById('uiMonedaSelect');
        const monSel2 = document.getElementById('uiMonedaAdv');
        const uiTelEl = document.getElementById('uiTel');
        const uiTelCountryEl = document.getElementById('uiTelCountry');
        window.PhoneFormatter?.bindInput(uiTelEl, () => uiTelCountryEl?.value || storeDefaultCountry(), uiTelCountryEl);

        const syncMon = (val) => {
            if (monSel1) monSel1.value = val;
            if (monSel2) monSel2.value = val;
            state.ui.moneda = val;
            state.ui.simbolo_moneda = currencySymbolOf(val);
            if (window.APP_BOOT?.ui) {
                window.APP_BOOT.ui.moneda = val;
                window.APP_BOOT.ui.simbolo_moneda = state.ui.simbolo_moneda;
            }
            if (window.PhoneFormatter && uiTelCountryEl) {
                const mapped = window.PhoneFormatter.countryFromCurrency(val);
                if (uiTelCountryEl.value !== mapped) {
                    uiTelCountryEl.value = mapped;
                    uiTelCountryEl.dispatchEvent(new Event('change'));
                }
            }
        };
        monSel1?.addEventListener('change', (e) => syncMon(e.target.value));
        monSel2?.addEventListener('change', (e) => syncMon(e.target.value));
        document.getElementById('btnReplayTutorial')?.addEventListener('click', () => {
            window.BodegaV12?.replayTutorial?.();
        });

        ['uiDensidad', 'uiC1', 'uiPanel', 'uiFondo', 'uiNombre'].forEach(id => {
            const el = document.getElementById(id);
            const onUpdate = () => {
                syncColorReadouts();
                applyTheme(collect());
            };
            el?.addEventListener('input', onUpdate);
            el?.addEventListener('change', onUpdate);
        });
        document.getElementById('uiTema')?.addEventListener('change', (e) => applyMode(e.target.value));
        syncColorReadouts();

        document.getElementById('formPersonalizacion').addEventListener('submit', async (e) => {
            e.preventDefault();
            if (window.PhoneFormatter && uiTelEl && uiTelCountryEl && !window.PhoneFormatter.isValid(uiTelEl.value.trim(), uiTelCountryEl.value, true)) {
                toast(window.PhoneFormatter.validationMessage(uiTelCountryEl.value), 'error');
                uiTelEl.focus();
                return;
            }
            const newPassVal = (document.getElementById('uiStorePass')?.value || '').trim();
            if (newPassVal.length > 0 && newPassVal.length < 4) {
                toast('La nueva contraseña de tienda debe tener al menos 4 caracteres.', 'error');
                return;
            }
            try {
                const res = await post('api/personalizacion.php', collect());
                applyTheme(res.config || collect());
                const passInp = document.getElementById('uiStorePass');
                if (passInp) passInp.value = '';
                toast(newPassVal ? 'Opciones y contraseña de tienda actualizadas.' : 'Opciones guardadas correctamente.', 'success');
            } catch (err) { toast(err.message, 'error'); }
        });

        document.getElementById('btnOpenFactoryReset').addEventListener('click', () => {
            openModal('CONFIRMAR RESTABLECIMIENTO A FABRICA', `
                <div class="ui-alert danger">
                    <strong>ACCION IRREVERSIBLE:</strong> Se borraran todos los productos, stock, lotes, kardex, ventas, clientes fiado, cajas y locales adicionales agregados por cualquier usuario.<br>
                    <strong>Los usuarios con acceso al sistema NO seran eliminados.</strong>
                </div>
                <form id="formFactoryReset">
                    <div class="form-group">
                        <label>Contrasena del Administrador Principal *</label>
                        <input type="password" id="resetAdminPass" class="ui-input mono" placeholder="Ingresa la clave del admin principal" required autofocus>
                    </div>
                    <div style="display:flex;gap:10px;">
                        <button type="submit" class="ui-btn danger full" id="btnConfirmReset">${ico('trash', 15)} BORRAR DATOS Y RESTABLECER</button>
                        <button type="button" class="ui-btn ghost" onclick="AppAPI.closeModal()">Cancelar</button>
                    </div>
                </form>
            `, () => {
                document.getElementById('formFactoryReset').addEventListener('submit', async (e) => {
                    e.preventDefault();
                    const pass = document.getElementById('resetAdminPass').value;
                    const btn = document.getElementById('btnConfirmReset');
                    btn.disabled = true;
                    btn.textContent = 'RESTABLECIENDO...';
                    try {
                        const res = await post('api/reset_fabrica.php', { admin_password: pass });
                        Object.keys(localStorage).forEach(k => { if (k.startsWith('bodega_modulos_')) localStorage.removeItem(k); });
                        toast(res.message || 'Sistema restablecido a fabrica.', 'success');
                        closeModal();
                        setTimeout(() => { window.location.href = 'tiendas_admin.html'; }, 900);
                    } catch (err) {
                        toast(err.message, 'error');
                        btn.disabled = false;
                        btn.innerHTML = `${ico('trash', 15)} BORRAR DATOS Y RESTABLECER`;
                    }
                });
            });
        });
    }

    async function renderUsuarios(container) {
        const res = await get('api/usuarios.php');
        const usuarios = res.usuarios || [];
        const mainAdminId = Number(res.main_admin_id || 1);
        const catalog = res.modulos_catalogo || boot.modulesCatalog;
        const iAmMainAdmin = Boolean(boot.user?.es_admin_principal) || Number(boot.user?.id) === mainAdminId;

        container.innerHTML = `
            <div class="tabs-bar">
                <button type="button" class="tab-btn active" data-usr-tab="permisos">${ico('usuarios', 15)} Usuarios y Permisos</button>
                <button type="button" class="tab-btn" data-usr-tab="monitor">${ico('shield', 15)} En Línea &amp; Cambios de Apodo</button>
            </div>
            <div id="usrTabPermisos">
            <div class="ui-card">
                <div class="toolbar">
                    <h3>${ico('usuarios', 16)} CUENTAS DE ESTA TIENDA</h3>
                    <button class="ui-btn primary" id="btnAddAccount">${ico('plus', 15)} Agregar cuenta</button>
                </div>
                <div class="table-wrap">
                    <table class="ui-table">
                        <thead><tr><th>Usuario</th><th>Nombre</th><th>Rol</th><th>Modulos Habilitados</th><th>Estado</th><th>Acciones</th></tr></thead>
                        <tbody>
                            ${usuarios.map(u => {
                                const isMain = Boolean(u.es_admin_principal) || Number(u.id) === mainAdminId;
                                const enabled = u.rol === 'ADMIN'
                                    ? 'ACCESO TOTAL'
                                    : Object.entries(u.permisos_modulos || {}).filter(([, v]) => v).map(([k]) => k).join(', ') || 'Ninguno';
                                const canEditThis = !isMain || iAmMainAdmin;
                                return `
                                    <tr>
                                        <td class="mono">
                                            <div style="display:flex;align-items:center;gap:8px;">
                                                ${u.google_foto ? `<img src="${esc(u.google_foto)}" referrerpolicy="no-referrer" style="width:28px;height:28px;border-radius:50%;object-fit:cover;border:1px solid var(--ui-border);">` : ''}
                                                <div>
                                                    <strong>@${esc(u.username)}</strong>
                                                    ${u.esta_en_linea ? `<span class="online-pill" style="margin-left:6px;"><span class="online-dot"></span> En linea</span>` : `<span class="offline-pill" style="margin-left:6px;">Offline</span>`}
                                                    ${isMain ? `<br><span class="badge warn" style="margin-top:3px;">${ico('shield', 11)} ADMIN PRINCIPAL</span>` : ''}
                                                </div>
                                            </div>
                                        </td>
                                        <td>
                                            <strong>${esc(u.apodo || u.nombre)}</strong>
                                            ${u.email ? `<div style="font-size:11px;color:var(--ui-muted);">${esc(u.email)}</div>` : ''}
                                        </td>
                                        <td><span class="badge ${u.rol === 'ADMIN' ? 'info' : 'ok'}">${esc(u.rol)}</span></td>
                                        <td style="font-size:11.5px;max-width:340px;">${esc(enabled)}</td>
                                        <td><span class="badge ${u.activo ? 'ok' : 'danger'}">${isMain ? 'SIEMPRE ACTIVO' : (u.activo ? 'ACTIVO' : 'INACTIVO')}</span></td>
                                        <td>
                                            <div class="toolbar-group">
                                                ${canEditThis
                                                    ? `<button class="ui-btn xs btn-edit-usr" data-id="${esc(u.id)}">${ico('edit', 12)} ${isMain ? 'Mi Perfil' : 'Permisos'}</button>`
                                                    : `<span class="badge info">${ico('shield', 11)} Protegido</span>`
                                                }
                                                ${(!isMain && String(u.id) !== String(boot.user.id)) ? `<button class="ui-btn xs danger btn-del-usr" data-id="${esc(u.id)}">${ico('trash', 12)}</button>` : ''}
                                            </div>
                                        </td>
                                    </tr>
                                `;
                            }).join('')}
                        </tbody>
                    </table>
                </div>
            </div>
            </div>
            <div id="usrTabMonitor" style="display:none;flex-direction:column;gap:16px;">
                <div class="ui-card">
                    <div class="toolbar">
                        <h3>${ico('shield', 16)} EMPLEADOS EN LINEA EN TIEMPO REAL</h3>
                        <button type="button" class="ui-btn ghost sm" id="btnRefreshMonitor">${ico('refresh', 14)} Actualizar ahora</button>
                    </div>
                    <div id="monitorOnlineGrid" class="monitor-user-grid">Cargando estado en vivo...</div>
                </div>
                <div class="ui-card">
                    <div class="card-head">
                        <h3>${ico('edit', 16)} HISTORIAL DE CAMBIOS DE APODO Y USUARIO</h3>
                        <span class="badge info">AUDITORIA AUTOMATICA</span>
                    </div>
                    <div class="table-wrap" id="monitorCambiosWrap">Cargando historial...</div>
                </div>
            </div>
        `;

        const openUserModal = (usr) => {
            if (!usr) return;
            const isTargetMain = Boolean(usr.es_admin_principal) || String(usr.id) === String(mainAdminId);
            const perms = usr.permisos_modulos || { dashboard: true, ventas: true, productos: true, inventario: true, clientes_credito: true, caja: true };
            openModal(isTargetMain ? 'Mi cuenta' : `Permisos de ${usr.nombre || usr.email}`, `
                <form id="formUser">
                    <div class="form-grid">
                        <div class="form-group"><label>Nombre</label><input type="text" id="fuNombre" class="ui-input" value="${esc(usr.nombre || '')}" required></div>
                        <div class="form-group"><label>Cuenta Google</label><input type="email" class="ui-input" value="${esc(usr.email || '')}" disabled readonly></div>
                        ${!isTargetMain ? `<div class="form-group"><label>Estado</label><select id="fuActivo" class="ui-select"><option value="1" ${usr.activo ? 'selected' : ''}>ACTIVO</option><option value="0" ${!usr.activo ? 'selected' : ''}>INACTIVO</option></select></div>` : ''}
                    </div>
                    ${!isTargetMain ? `
                    <div id="fuPermsSection" style="margin:12px 0;">
                        <label class="mono" style="display:block;margin-bottom:8px;">MÓDULOS PERMITIDOS</label>
                        <div class="perm-grid">
                            ${Object.entries(catalog).filter(([k]) => k !== 'usuarios' && k !== 'modulos').map(([k, lbl]) => `
                                <label class="perm-toggle">
                                    <input type="checkbox" class="fu-perm" data-mod="${esc(k)}" ${perms[k] ? 'checked' : ''}>
                                    <span>${ico(k, 14)} ${esc(lbl)}</span>
                                </label>
                            `).join('')}
                        </div>
                    </div>` : ''}
                    <button type="submit" class="ui-btn primary full">GUARDAR CAMBIOS</button>
                </form>
            `, () => {
                document.getElementById('formUser').addEventListener('submit', async (e) => {
                    e.preventDefault();
                    const permisos_modulos = {};
                    document.querySelectorAll('.fu-perm').forEach(cb => { permisos_modulos[cb.dataset.mod] = cb.checked; });
                    const payload = {
                        id: usr.id,
                        nombre: document.getElementById('fuNombre').value.trim(),
                        activo: isTargetMain ? true : (document.getElementById('fuActivo').value === '1'),
                        permisos_modulos
                    };
                    try {
                        await put('api/usuarios.php', payload);
                        toast('Cuenta actualizada.', 'success');
                        closeModal();
                        await renderUsuarios(container);
                    } catch (err) { toast(err.message, 'error'); }
                });
            });
        };

        const openAddAccountModal = () => {
            openModal('Agregar cuenta a esta tienda', `
                <form id="formAddStoreAccount">
                    <div class="form-group">
                        <label>Correo de Google del empleado</label>
                        <input type="email" id="addAccountEmail" class="ui-input" placeholder="empleado@gmail.com" required>
                    </div>
                    <button type="submit" class="ui-btn primary full">${ico('plus', 15)} Agregar cuenta</button>
                </form>
            `, () => {
                document.getElementById('formAddStoreAccount').addEventListener('submit', async (e) => {
                    e.preventDefault();
                    const email = document.getElementById('addAccountEmail').value.trim().toLowerCase();
                    const submit = e.currentTarget.querySelector('[type="submit"]');
                    submit.disabled = true;
                    try {
                        const result = await post('api/usuarios.php?action=agregar', { email, tienda_id: Number(boot.tiendaId) });
                        toast(result.message || 'Cuenta añadida a la tienda.', 'success');
                        closeModal();
                        await renderUsuarios(container);
                    } catch (err) {
                        toast(err.message, 'error');
                        submit.disabled = false;
                    }
                });
            });
        };

        const loadMonitor = async () => {
            try {
                const mon = await get('api/presencia.php?action=monitor');
                const grid = document.getElementById('monitorOnlineGrid');
                const wrap = document.getElementById('monitorCambiosWrap');
                if (grid) {
                    grid.innerHTML = (mon.usuarios || []).map(u => `
                        <div class="monitor-user-card ${u.esta_en_linea ? 'is-online' : ''}">
                            <div class="emp-avatar-wrap" style="width:42px;height:42px;">
                                ${u.google_foto
                                    ? `<img src="${esc(u.google_foto)}" referrerpolicy="no-referrer" style="width:42px;height:42px;">`
                                    : `<span class="emp-avatar-fallback" style="width:42px;height:42px;font-size:14px;">${esc((u.apodo || u.nombre || 'U').slice(0,2).toUpperCase())}</span>`}
                                ${u.esta_en_linea ? '<span class="online-dot-corner"></span>' : ''}
                            </div>
                            <div style="min-width:0;flex:1;">
                                <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;">
                                    <strong style="font-size:13.5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${esc(u.apodo || u.nombre)}</strong>
                                    ${u.esta_en_linea ? '<span class="online-pill"><span class="online-dot"></span> En linea</span>' : '<span class="offline-pill">Desconectado</span>'}
                                </div>
                                <div class="mono" style="font-size:11.5px;color:var(--ui-muted);">@${esc(u.username)} &bull; ${esc(u.rol)}</div>
                                ${u.email ? `<div style="font-size:11px;color:var(--ui-primary);overflow:hidden;text-overflow:ellipsis;">${esc(u.email)}</div>` : ''}
                                <div class="mono" style="font-size:10.5px;color:var(--ui-muted);margin-top:2px;">Ult. actividad: ${u.ultimo_latido ? esc(u.ultimo_latido.slice(5, 16)) : 'Sin registro'} ${u.ultima_ip ? '• IP ' + esc(u.ultima_ip) : ''}</div>
                            </div>
                        </div>
                    `).join('');
                }
                if (wrap) {
                    const ch = mon.cambios || [];
                    wrap.innerHTML = ch.length ? `
                        <table class="ui-table">
                            <thead><tr><th>Fecha</th><th>Empleado (Google)</th><th>Campo</th><th>Antes</th><th>Ahora</th><th>IP</th></tr></thead>
                            <tbody>
                                ${ch.map(c => `
                                    <tr>
                                        <td class="mono">${esc((c.creado_en || '').slice(0, 16))}</td>
                                        <td>
                                            <strong>${esc(c.nombre_real)}</strong>
                                            ${c.email_usuario ? `<div style="font-size:11px;color:var(--ui-muted);">${esc(c.email_usuario)}</div>` : ''}
                                        </td>
                                        <td><span class="badge info">${esc(c.campo.toUpperCase())}</span></td>
                                        <td class="mono" style="color:var(--ui-muted);">${esc(c.valor_anterior)}</td>
                                        <td class="mono"><strong>${esc(c.valor_nuevo)}</strong></td>
                                        <td class="mono">${esc(c.ip_address || '-')}</td>
                                    </tr>
                                `).join('')}
                            </tbody>
                        </table>
                    ` : '<div style="padding:20px;text-align:center;color:var(--ui-muted);">Aún no hay cambios de apodo o usuario registrados.</div>';
                }
            } catch (err) {
                toast(err.message, 'error');
            }
        };

        container.querySelectorAll('[data-usr-tab]').forEach(btn => {
            btn.addEventListener('click', () => {
                container.querySelectorAll('[data-usr-tab]').forEach(x => x.classList.remove('active'));
                btn.classList.add('active');
                const isMon = btn.dataset.usrTab === 'monitor';
                document.getElementById('usrTabPermisos').style.display = isMon ? 'none' : 'block';
                document.getElementById('usrTabMonitor').style.display = isMon ? 'flex' : 'none';
                if (isMon) loadMonitor();
            });
        });
        document.getElementById('btnRefreshMonitor')?.addEventListener('click', loadMonitor);

        document.getElementById('btnAddAccount')?.addEventListener('click', openAddAccountModal);
        container.querySelectorAll('.btn-edit-usr').forEach(btn => {
            btn.addEventListener('click', () => openUserModal(usuarios.find(u => String(u.id) === String(btn.dataset.id))));
        });
        container.querySelectorAll('.btn-del-usr').forEach(btn => {
            btn.addEventListener('click', async () => {
                if (!confirm('Eliminar este usuario? (Si tiene ventas registradas solo se desactivara)')) return;
                try {
                    const res = await del('api/usuarios.php?id=' + encodeURIComponent(btn.dataset.id));
                    toast(res.message || 'Usuario eliminado.', 'success');
                    await renderUsuarios(container);
                } catch (err) { toast(err.message, 'error'); }
            });
        });
    }

    function closeSidebarMobile() {
        document.getElementById('sidebar').classList.remove('open');
        document.getElementById('sidebarBackdrop').classList.remove('open');
    }

    document.getElementById('btnQuickTheme')?.addEventListener('click', async () => {
        const nextMode = (state.ui.modo_tema || 'dark') === 'dark' ? 'light' : 'dark';
        const nextCfg = { ...state.ui, ...THEME_MODES[nextMode] };
        applyTheme(nextCfg);
        if (isAdmin || boot.user?.permisos?.personalizacion) {
            try { await post('api/personalizacion.php', nextCfg); } catch (_) {}
        }
    });

    document.getElementById('btnToggleSidebar')?.addEventListener('click', () => {
        document.getElementById('sidebar').classList.toggle('open');
        document.getElementById('sidebarBackdrop').classList.toggle('open');
    });
    document.getElementById('btnCloseSidebar')?.addEventListener('click', closeSidebarMobile);
    document.getElementById('sidebarBackdrop')?.addEventListener('click', closeSidebarMobile);
    document.getElementById('modalClose')?.addEventListener('click', closeModal);
    document.getElementById('modalOverlay')?.addEventListener('click', (e) => {
        if (e.target.id === 'modalOverlay') closeModal();
    });

    document.querySelectorAll('#mainNav .nav-item').forEach(btn => {
        btn.addEventListener('click', () => navigate(btn.dataset.module));
    });

    document.querySelectorAll('#mobileBottomNav .mbn-item[data-mbn]').forEach(btn => {
        btn.addEventListener('click', () => navigate(btn.dataset.mbn));
    });

    document.getElementById('mbnOpenMenu')?.addEventListener('click', () => {
        document.getElementById('sidebar').classList.toggle('open');
        document.getElementById('sidebarBackdrop').classList.toggle('open');
    });

    document.getElementById('btnCameraPermQuick')?.addEventListener('click', () => {
        window.CameraOptimizer.openPermissionSettings();
    });



    // Real-time synchronization across all connected admins and vendors
    let rtRefreshBusy = false;
    window.addEventListener('bodega:realtime', async (ev) => {
        const d = ev.detail || {};
        if (typeof d.yape_qr_url === 'string') {
            state.ui.yape_qr_url = d.yape_qr_url;
        }
        if (d.nombre_bodega) {
            state.ui.nombre_bodega = d.nombre_bodega;
            const bn = document.getElementById('brandName');
            if (bn) bn.textContent = d.nombre_bodega;
        }
        if (d.simbolo_moneda) {
            state.ui.simbolo_moneda = d.simbolo_moneda;
            state.ui.moneda = d.moneda || state.ui.moneda;
            if (window.APP_BOOT?.ui) {
                window.APP_BOOT.ui.simbolo_moneda = d.simbolo_moneda;
                window.APP_BOOT.ui.moneda = state.ui.moneda;
            }
        }

        const modalEl = document.getElementById('modalOverlay');
        const isModalOpen = modalEl && modalEl.style.display !== 'none';
        const activeTag = (document.activeElement?.tagName || '').toUpperCase();
        const isTyping = ['INPUT', 'TEXTAREA', 'SELECT'].includes(activeTag) && Boolean(document.activeElement?.closest('#viewContainer'));

        if (rtRefreshBusy || isModalOpen || isTyping) return;

        // If on ventas and cart has items, only refresh product stock & caja status silently without wiping cart
        if (state.module === 'ventas' && state.posCart.length > 0) {
            rtRefreshBusy = true;
            try {
                const fresh = await get('api/productos.php');
                state.posProducts = (fresh.productos || []).filter(p => p.activo);
                state.posCart.forEach(it => {
                    const p = state.posProducts.find(x => String(x.id) === String(it.producto_id));
                    if (p) it.stock_max = Number(p.stock_actual);
                });
                const btnSale = document.getElementById('btnConfirmSale');
                if (btnSale && typeof d.caja_abierta === 'boolean') {
                    btnSale.disabled = !d.caja_abierta;
                }
            } catch (_) {
            } finally {
                rtRefreshBusy = false;
            }
            return;
        }

        const liveModules = ['dashboard', 'ventas', 'inventario', 'productos', 'caja', 'clientes_credito'];
        if (liveModules.includes(state.module)) {
            rtRefreshBusy = true;
            try {
                await navigate(state.module);
            } catch (_) {
            } finally {
                rtRefreshBusy = false;
            }
        }
    });

    applyTheme(state.ui);
    mountStaticIcons();
    refreshCajaBadge();
    navigate(state.module);
};
