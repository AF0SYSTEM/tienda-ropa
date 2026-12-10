window.CloudEngine = (() => {
    const LS_VAULT_DB = 'ropa_e2ee_vault_db_v1';
    const LS_SESSION = 'ropa_e2ee_session_v1';
    const CURRENCY_MAP = {
        PEN: 'S/', USD: '$', EUR: '€', CLP: 'CLP$', MXN: 'MX$',
        COP: 'COP$', ARS: 'ARS$', BOB: 'Bs', BRL: 'R$', GBP: '£'
    };
    const ALL_MODULES = {
        modulos: 'Modulos (Acceso Rapido)',
        dashboard: 'Dashboard BI',
        ventas: 'Punto de Venta (POS)',
        productos: 'Productos & Camara',
        inventario: 'Stock de Prendas',
        lotes: 'Gestion de Lotes',
        kardex: 'Kardex Valorizado',
        categorias: 'Categorias',
        clientes_credito: 'Clientes Fiado & Abonos',
        caja: 'Caja (Apertura / Cierre)',
        reportes: 'Reportes & Exportacion',
        personalizacion: 'Opciones y UI',
        usuarios: 'Usuarios & Permisos'
    };
    const EMPLOYEE_MODULES = ['ventas', 'caja', 'clientes_credito', 'productos', 'inventario', 'categorias'];
    const DEFAULT_EMP_PERMS = {
        modulos: true, dashboard: false, ventas: true, productos: true, inventario: true,
        lotes: false, kardex: false, categorias: true, clientes_credito: true, caja: true,
        reportes: false, personalizacion: false, usuarios: false
    };
    const FULL_ADMIN_PERMS = Object.fromEntries(Object.keys(ALL_MODULES).map(k => [k, true]));

    const E2EE_CLIENTE_FIELDS = ['nombre_completo', 'telefono', 'documento_identidad', 'direccion', 'notas'];
    const E2EE_STORE_FIELDS = ['ruc', 'direccion', 'telefono'];

    let sbClient = null;
    let memDb = null;
    let dbLoading = null;

    function nowIso() {
        const d = new Date();
        const pad = (n) => String(n).padStart(2, '0');
        return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
    }

    function genCode(prefix = 'ROP', len = 6) {
        const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
        const arr = new Uint8Array(len);
        window.crypto.getRandomValues(arr);
        let s = '';
        for (let i = 0; i < len; i++) s += chars[arr[i] % chars.length];
        return `${prefix}-${s}`;
    }

    function formatRemainingDHM(venceIso, fallbackSecs = null) {
        let totalSec = 0;
        if (venceIso) {
            const ms = new Date(venceIso).getTime() - Date.now();
            totalSec = Math.max(0, Math.floor(ms / 1000));
        } else if (fallbackSecs !== null && fallbackSecs !== undefined) {
            totalSec = Math.max(0, Math.floor(Number(fallbackSecs) || 0));
        }
        const dias = Math.floor(totalSec / 86400);
        const horas = Math.floor((totalSec % 86400) / 3600);
        const minutos = Math.floor((totalSec % 3600) / 60);
        const segundos = totalSec % 60;
        const shortText = `${dias}d ${horas}h ${minutos}m`;
        const longText = `${dias} día${dias === 1 ? '' : 's'}, ${horas} hora${horas === 1 ? '' : 's'} y ${minutos} min`;
        return { totalSec, dias, horas, minutos, segundos, shortText, longText };
    }

    function getSb() {
        if (!window.RopaConfig?.isCloudConfigured() || !window.supabase?.createClient) return null;
        if (!sbClient) {
            sbClient = window.supabase.createClient(
                window.RopaConfig.getSupabaseUrl(),
                window.RopaConfig.getSupabaseKey(),
                { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true } }
            );
        }
        return sbClient;
    }

    function isCloudMode() {
        return Boolean(getSb());
    }

    // Uploads compressed image to Supabase Storage ('tienda-media' bucket) so it never consumes the 500 MB database
    async function uploadImageToStorage(sb, dataUri, folder = 'productos', prefix = 'img') {
        const raw = String(dataUri || '').trim();
        if (!raw) return '';
        if (!raw.startsWith('data:image/')) return raw;
        try {
            const match = raw.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
            if (!match) return raw;
            const mime = match[1].toLowerCase();
            const ext = mime.includes('png') ? 'png' : (mime.includes('webp') ? 'webp' : 'jpg');
            const bin = atob(match[2]);
            const bytes = new Uint8Array(bin.length);
            for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
            const blob = new Blob([bytes], { type: mime });
            const rand = Math.random().toString(36).slice(2, 8);
            const path = `${folder}/${prefix}_${Date.now()}_${rand}.${ext}`;
            const { error } = await sb.storage.from('tienda-media').upload(path, blob, {
                contentType: mime,
                upsert: true,
                cacheControl: '31536000'
            });
            if (error) {
                console.warn('[Storage] Fallback inline:', error.message);
                return raw;
            }
            const { data } = sb.storage.from('tienda-media').getPublicUrl(path);
            return data?.publicUrl || raw;
        } catch (err) {
            console.warn('[Storage] Fallback inline:', err);
            return raw;
        }
    }

    // Legacy local database intentionally kept empty; the application now requires Supabase.
    function createEmptyLocalDb() {
        return {
            seq: 0, usuarios: [], tiendas: [], tienda_miembros: [], configuracion_sistema: [],
            categorias: [], productos: [], lotes: [], clientes_credito: [], caja_sesiones: [],
            caja_movimientos_extra: [], ventas: [], abonos_credito: [], kardex_movimientos: [],
            pos_camara_cola: [], notificaciones_sistema: [], auditoria_sistema: [],
            usuario_historial_cambios: [], tutorial_vistos_email: [], licencias_temporales: [],
            proveedor_pin_sha: ''
        };
    }

    async function loadLocalDb() {
        if (memDb) return memDb;
        if (dbLoading) return dbLoading;
        dbLoading = (async () => {
            try {
                const raw = localStorage.getItem(LS_VAULT_DB);
                if (raw) {
                    const parsed = await window.CryptoVault.decryptLocalBlob(raw);
                    if (parsed && Array.isArray(parsed.tiendas)) {
                        memDb = parsed;
                        return memDb;
                    }
                }
            } catch (_) {}
            memDb = createEmptyLocalDb();
            await saveLocalDb();
            return memDb;
        })();
        const res = await dbLoading;
        dbLoading = null;
        return res;
    }

    async function saveLocalDb() {
        if (!memDb) return;
        const encStr = await window.CryptoVault.encryptLocalBlob(memDb);
        localStorage.setItem(LS_VAULT_DB, encStr);
    }

    function nextId(db) {
        db.seq = (db.seq || 100) + 1;
        return db.seq;
    }

    function getSession() {
        try {
            const raw = sessionStorage.getItem(LS_SESSION) || localStorage.getItem(LS_SESSION);
            return raw ? JSON.parse(raw) : null;
        } catch (_) {
            return null;
        }
    }

    function setSession(sess) {
        if (!sess) {
            sessionStorage.removeItem(LS_SESSION);
            localStorage.removeItem(LS_SESSION);
            return;
        }
        const str = JSON.stringify(sess);
        sessionStorage.setItem(LS_SESSION, str);
        localStorage.setItem(LS_SESSION, str);
    }

    // -------------------------------------------------------------------------
    // Authentication (Google OAuth via Supabase + Local Encrypted Mode)
    // -------------------------------------------------------------------------
    async function signInWithGoogle(portal = 'empleado') {
        const sb = getSb();
        if (!sb) {
            throw new Error('La conexión fija de Supabase no está disponible. Comprueba Internet y recarga la página.');
        }
        localStorage.setItem('ropa_oauth_portal', portal === 'admin' ? 'admin' : 'empleado');
        const targetPage = portal === 'admin' ? 'tiendas_admin.html' : 'tiendas_empleado.html';
        const redirectTo = new URL(targetPage, location.href).href;
        const { error } = await sb.auth.signInWithOAuth({
            provider: 'google',
            options: { redirectTo, queryParams: { prompt: 'select_account' } }
        });
        if (error) throw new Error(error.message);
    }

    async function syncSupabaseSession(expectedPortal = null) {
        const sb = getSb();
        if (!sb) return null;
        const { data: { session } } = await sb.auth.getSession();
        if (!session?.user) {
            setSession(null);
            return null;
        }
        const au = session.user;
        const portal = expectedPortal || localStorage.getItem('ropa_oauth_portal') || 'empleado';

        let { data: prof } = await sb.from('profiles').select('*').eq('id', au.id).maybeSingle();
        if (!prof) {
            const email = (au.email || '').toLowerCase();
            const name = au.user_metadata?.full_name || au.user_metadata?.name || email.split('@')[0] || 'Usuario';
            const uname = (email.split('@')[0].replace(/[^a-z0-9_]/g, '').slice(0, 18) || 'user') + '_' + au.id.slice(0, 4);
            const insertRow = {
                id: au.id,
                nombre: name,
                apodo: name,
                username: uname,
                email: email || null,
                google_foto: au.user_metadata?.avatar_url || au.user_metadata?.picture || '',
                rol: 'VENDEDOR',
                permisos_modulos: { ...DEFAULT_EMP_PERMS },
                en_linea: true,
                ultimo_latido: new Date().toISOString()
            };
            await sb.from('profiles').upsert(insertRow);
            prof = insertRow;
        }

        if (prof.activo === false) throw new Error('Esta cuenta está desactivada. Contacta al administrador de la tienda.');

        if (portal === 'admin' && prof.rol !== 'ADMIN') {
            const claim = await sb.rpc('rpc_claim_initial_admin');
            if (!claim.error && claim.data?.claimed) {
                const refreshed = await sb.from('profiles').select('*').eq('id', au.id).maybeSingle();
                prof = refreshed.data || prof;
            }
        }
        if (portal === 'admin' && prof.rol !== 'ADMIN') {
            throw new Error('Esta cuenta de Google no tiene permisos de administrador.');
        }

        const isAdminPortal = portal === 'admin';
        const existing = getSession();
        const venceMs = prof.licencia_vence_en ? new Date(prof.licencia_vence_en).getTime() : 0;
        const licVigente = Boolean(prof.licencia_activa && venceMs > Date.now());
        const rem = licVigente ? formatRemainingDHM(prof.licencia_vence_en) : { totalSec: 0, dias: 0, horas: 0, minutos: 0 };
        const diasRest = rem.dias;
        const userObj = {
            id: prof.id,
            nombre: prof.nombre,
            apodo: prof.apodo || prof.nombre,
            username: prof.username,
            email: prof.email || au.email || '',
            google_foto: prof.google_foto || au.user_metadata?.avatar_url || '',
            rol: isAdminPortal ? 'ADMIN' : 'VENDEDOR',
            es_admin_principal: isAdminPortal,
            auth_provider: 'google',
            licencia_activa: licVigente,
            licencia_vence_en: prof.licencia_vence_en || null,
            licencia_plan: prof.licencia_plan || '',
            dias_restantes: diasRest,
            horas_restantes: rem.horas,
            minutos_restantes: rem.minutos,
            segundos_restantes: rem.totalSec,
            permisos: isAdminPortal ? { ...FULL_ADMIN_PERMS } : { ...DEFAULT_EMP_PERMS, ...(prof.permisos_modulos || {}) }
        };
        const nextSess = {
            portal,
            user: userObj,
            tiendaId: existing?.user?.id === userObj.id && existing?.portal === portal ? existing.tiendaId : null,
            showWelcome: !existing || existing.user?.id !== userObj.id || existing.portal !== portal
        };
        setSession(nextSess);
        return nextSess;
    }

    async function loginLocalPassword(username, password, portal = 'admin') {
        const sb = getSb();
        if (!sb) throw new Error('No hay conexión con Supabase. Recarga la página e inténtalo nuevamente.');
        const email = username.includes('@') ? username : `${username}@boutique.local`;
        const { error } = await sb.auth.signInWithPassword({ email, password });
        if (error) throw new Error('Credenciales incorrectas en Supabase. Usa Google para entrar con tu Gmail.');
        const sess = await syncSupabaseSession(portal);
        return { user: sess.user, redirect: portal === 'admin' ? 'tiendas_admin.html' : 'tiendas_empleado.html' };

    }

    async function logout() {
        const sess = getSession();
        const wasAdmin = sess?.portal === 'admin';
        const sb = getSb();
        if (sb) {
            try {
                if (sess?.user?.id) {
                    await sb.from('profiles').update({ en_linea: false, tienda_actual_id: null }).eq('id', sess.user.id);
                }
                await sb.auth.signOut();
            } catch (_) {}
        }
        try {
            Object.keys(sessionStorage).forEach(k => { if (k.startsWith('af_store_unlocked_')) sessionStorage.removeItem(k); });
        } catch (_) {}
        setSession(null);
        return wasAdmin ? 'login_admin.html' : 'login_empleado.html';
    }

    // -------------------------------------------------------------------------
    // Portal Bootstrap for index_admin.html & index_empleado.html
    // -------------------------------------------------------------------------
    async function bootPortal(portalMode) {
        const loginPage = portalMode === 'admin' ? 'login_admin.html' : 'login_empleado.html';
        const storesPage = portalMode === 'admin' ? 'tiendas_admin.html' : 'tiendas_empleado.html';

        if (!isCloudMode()) {
            setSession(null);
            location.href = loginPage;
            return null;
        }
        await syncSupabaseSession(portalMode);
        const sess = getSession();
        if (!sess?.user) { location.href = loginPage; return null; }
        const isAdm = sess.portal === 'admin' && sess.user.rol === 'ADMIN';
        if (portalMode === 'admin' && !isAdm) { location.href = loginPage; return null; }
        if (!sess.tiendaId) { location.href = storesPage; return null; }

        const tid = sess.tiendaId;
        const sbBoot = getSb();
        const accesoChk = await sbBoot.rpc('rpc_estado_acceso_tienda', { p_tienda_id: Number(tid) });
        if (accesoChk.error || !accesoChk.data?.permitido) {
            sess.tiendaId = null; setSession(sess);
            const reason = accesoChk.data?.licencia_vigente === false ? 'lic_blocked=1' : 'blocked=1';
            location.href = `${storesPage}?${reason}`;
            return null;
        }
        if (portalMode === 'admin' && sessionStorage.getItem('af_store_unlocked_' + tid) !== '1') {
            sess.tiendaId = null; setSession(sess);
            location.href = `${storesPage}?pass_req=1`;
            return null;
        }
        const uiRes = await request('api/personalizacion.php', 'GET');
        const ui = uiRes.config || {};
        const storesRes = await request('api/tiendas.php', 'GET');
        const tienda = (storesRes.tiendas || []).find(t => String(t.id) === String(tid));
        if (!tienda || tienda.licencia_vigente === false) {
            sess.tiendaId = null; setSession(sess);
            location.href = `${storesPage}?lic_blocked=1`;
            return null;
        }
        if (portalMode === 'empleado' && !isAdm && (tienda.suspendida || tienda.mi_estado !== 'APROBADO')) {
            sess.tiendaId = null; setSession(sess);
            location.href = 'tiendas_empleado.html?blocked=1';
            return null;
        }

        await window.CryptoVault.ensureStoreKey(tid, tienda.e2ee_salt || '');

        const showWelcome = Boolean(sess.showWelcome);
        if (showWelcome) { sess.showWelcome = false; setSession(sess); }

        // Check tutorial status
        let showTutorial = true;
        const emailLow = (sess.user.email || '').toLowerCase();
        if (!isCloudMode()) {
            const db = await loadLocalDb();
            const u = db.usuarios.find(x => String(x.id) === String(sess.user.id));
            const seenU = u && (portalMode === 'admin' ? u.tutorial_admin_visto : u.tutorial_empleado_visto);
            const seenE = emailLow && db.tutorial_vistos_email.some(t => t.email === emailLow && t.portal === portalMode);
            showTutorial = !(seenU || seenE);
        } else {
            const sb = getSb();
            const { data: uRow } = await sb.from('profiles').select('tutorial_admin_visto, tutorial_empleado_visto').eq('id', sess.user.id).maybeSingle();
            const seenU = uRow && (portalMode === 'admin' ? uRow.tutorial_admin_visto : uRow.tutorial_empleado_visto);
            let seenE = false;
            if (!seenU && emailLow) {
                const { data: eRow } = await sb.from('tutorial_vistos_email').select('id').eq('email', emailLow).eq('portal', portalMode).maybeSingle();
                seenE = Boolean(eRow);
            }
            showTutorial = !(seenU || seenE);
        }

        const allNav = [
            { id: 'dashboard', label: 'Inicio', group: 'INICIO' },
            { id: 'ventas', label: 'Vender', group: 'DIA A DIA' },
            { id: 'caja', label: 'Caja del dia', group: 'DIA A DIA' },
            { id: 'clientes_credito', label: 'Fiados', group: 'DIA A DIA' },
            { id: 'productos', label: 'Prendas', group: 'MI TIENDA' },
            { id: 'inventario', label: 'Stock', group: 'MI TIENDA' },
            { id: 'categorias', label: 'Categorias', group: 'MI TIENDA' },
            { id: 'lotes', label: 'Ingresos y colecciones', group: 'AVANZADO' },
            { id: 'kardex', label: 'Kardex', group: 'AVANZADO' },
            { id: 'reportes', label: 'Reportes', group: 'AVANZADO' },
            { id: 'modulos', label: 'Elegir menu', group: 'AJUSTES' },
            { id: 'personalizacion', label: 'Opciones', group: 'AJUSTES' },
            { id: 'usuarios', label: 'Usuarios y Equipo', group: 'AJUSTES' }
        ];
        const perms = sess.user.permisos || {};
        const can = (m) => m === 'modulos' || isAdm || Boolean(perms[m]);
        const allowedNav = portalMode === 'empleado'
            ? allNav.filter(it => EMPLOYEE_MODULES.includes(it.id) && can(it.id))
            : allNav.filter(it => can(it.id));
        const defaultModule = portalMode === 'empleado'
            ? (can('ventas') ? 'ventas' : (allowedNav[0]?.id || 'ventas'))
            : (can('dashboard') ? 'dashboard' : (allowedNav[0]?.id || 'modulos'));

        const celUrl = new URL(`celular.html?t=${tid}&k=${encodeURIComponent(tienda.camara_token || '')}`, location.href).href;

        return {
            portal: portalMode,
            csrf: 'e2ee-static-token',
            user: sess.user,
            tienda,
            tiendaId: tid,
            ui,
            allowedNav,
            defaultModule,
            modulesCatalog: ALL_MODULES,
            celularUrl: celUrl,
            celularPath: `celular.html?t=${tid}&k=${encodeURIComponent(tienda.camara_token || '')}`,
            camaraToken: tienda.camara_token || '',
            lanHost: location.hostname,
            lanPort: location.port ? (':' + location.port) : '',
            lanScheme: location.protocol.replace(':', ''),
            lanIps: [location.hostname],
            showWelcome,
            showTutorial,
            cloudMode: isCloudMode()
        };
    }

    // -------------------------------------------------------------------------
    // UNIFIED API ROUTER (Handles EVERY `api/*.php` endpoint!)
    // Supabase + AES-256-GCM only. No local/demo fallback.
    // -------------------------------------------------------------------------
    async function request(rawUrl, method = 'GET', body = null) {
        const u = new URL(rawUrl, location.href);
        const file = u.pathname.split('/').pop() || '';
        const q = Object.fromEntries(u.searchParams.entries());
        const m = String(method || 'GET').toUpperCase();
        const b = body || {};

        if (!isCloudMode()) {
            throw new Error('No se pudo conectar con Supabase. Comprueba Internet y vuelve a cargar la página.');
        }
        return handleCloud(file, m, q, b);
    }

    // =========================================================================
    // A. ENCRYPTED LOCAL VAULT ENGINE (100% feature parity + AES-256-GCM)
    // =========================================================================
    async function handleLocal(file, method, q, b) {
        const db = await loadLocalDb();
        const sess = getSession();
        const uid = sess?.user?.id;
        const isAdm = sess?.portal === 'admin' && sess?.user?.rol === 'ADMIN';
        const tid = Number(sess?.tiendaId || q.t || b.t || 1);
        const act = q.action || '';

        const requireAuth = () => { if (!sess?.user) throw Object.assign(new Error('Sesión expirada'), { status: 401 }); };
        const requireAdm = () => { requireAuth(); if (!isAdm) throw new Error('Solo administradores.'); };
        const getCfg = (storeId) => {
            let c = db.configuracion_sistema.find(x => Number(x.id) === Number(storeId));
            if (!c) {
                const t = db.tiendas.find(x => Number(x.id) === Number(storeId));
                c = {
                    id: Number(storeId), nombre_bodega: t?.nombre || 'MI BOUTIQUE', ruc: t?.ruc || '', direccion: t?.direccion || '', telefono: t?.telefono || '',
                    lema: 'MODA, TALLAS Y CONTROL DE VENTAS', moneda: 'PEN', simbolo_moneda: 'S/',
                    modo_tema: 'dark', color_primario: '#f43f5e', color_secundario: '#a855f7',
                    color_fondo: '#09090b', color_panel: '#141418', color_texto: '#f1f5f9',
                    grid_visible: true, patron_fondo: 'cuadricula', densidad_ui: 'normal', modulos_visibles: null,
                    notif_config: { silenciar_todo: false, segundo_plano: true, sonido: true, ventas: true, stock_bajo: true, vencimientos: false, caja: true, fiados: true },
                    ia_config: { nombre_ia: 'Asistente de Moda' }, logo_url: '', yape_qr_url: '', alerta_vencimiento_dias: 30, alerta_stock_minimo: 3, actualizado_en: nowIso()
                };
                db.configuracion_sistema.push(c);
            }
            return c;
        };

        const decCfg = async (c) => window.CryptoVault.decryptObjectFields(c.id, c, E2EE_STORE_FIELDS);
        const decCli = async (cl) => window.CryptoVault.decryptObjectFields(cl.tienda_id, cl, E2EE_CLIENTE_FIELDS);

        const pushNotif = (storeId, tipo, titulo, mensaje, modulo = 'dashboard') => {
            db.notificaciones_sistema.unshift({ id: nextId(db), tienda_id: Number(storeId), tipo, titulo, mensaje, modulo, leida: false, creado_en: nowIso() });
            if (db.notificaciones_sistema.length > 150) db.notificaciones_sistema.length = 150;
        };

        // --- AUTH ---
        if (file === 'auth.php') {
            if (act === 'login') return loginLocalPassword(b.username, b.password, b.portal || 'admin');
            if (act === 'logout') return { logged_out: true, redirect: await logout() };
            if (act === 'update_account') {
                requireAdm();
                const u = db.usuarios.find(x => Number(x.id) === Number(uid));
                if (!u) throw new Error('Cuenta no encontrada.');
                const newUser = String(b.username || u.username).toLowerCase().replace(/[^a-z0-9._-]/g, '');
                if (newUser.length < 3) throw new Error('Usuario mínimo 3 caracteres.');
                if (db.usuarios.some(x => x.id !== u.id && x.username.toLowerCase() === newUser)) throw new Error('Usuario ocupado.');
                u.username = newUser;
                u.nombre = String(b.nombre || u.nombre).trim() || u.nombre;
                u.apodo = u.nombre;
                if (b.new_password) {
                    if (String(b.new_password).length < 6) throw new Error('Contraseña mínimo 6 caracteres.');
                    u.password_sha = await window.CryptoVault.sha256Hex(b.new_password);
                }
                await saveLocalDb();
                sess.user = { ...sess.user, nombre: u.nombre, apodo: u.apodo, username: u.username };
                setSession(sess);
                return { user: sess.user, message: 'Cuenta actualizada (Gmail protegido).' };
            }
        }

        // --- TIENDAS ---
        if (file === 'tiendas.php') {
            requireAuth();
            if (method === 'GET' && !act) {
                let rows = isAdm
                    ? db.tiendas.filter(t => t.activo && Number(t.creado_por) === Number(uid))
                    : db.tienda_miembros
                        .filter(m => Number(m.usuario_id) === Number(uid) && ['APROBADO', 'PENDIENTE'].includes(m.estado))
                        .map(m => {
                            const t = db.tiendas.find(x => Number(x.id) === Number(m.tienda_id) && x.activo);
                            return t ? { ...t, mi_estado: m.estado, unido_en: m.creado_en } : null;
                        }).filter(Boolean);

                const out = [];
                let totalPend = 0;
                for (const t of rows) {
                    const c = await decCfg(getCfg(t.id));
                    const td = await window.CryptoVault.decryptObjectFields(t.id, t, E2EE_STORE_FIELDS);
                    const pends = db.tienda_miembros.filter(m => Number(m.tienda_id) === Number(t.id) && m.estado === 'PENDIENTE').length;
                    const mems = db.tienda_miembros.filter(m => Number(m.tienda_id) === Number(t.id) && m.estado === 'APROBADO').length;
                    const activeU = db.usuarios.filter(u => u.en_linea && Number(u.tienda_actual_id) === Number(t.id)).map(u => u.apodo || u.nombre);
                    totalPend += pends;
                    out.push({
                        ...td,
                        lema: c.lema, moneda: c.moneda, simbolo_moneda: c.simbolo_moneda,
                        modo_tema: c.modo_tema, color_primario: c.color_primario,
                        logo_url: c.logo_url || '', yape_qr_url: c.yape_qr_url || '',
                        alerta_stock_minimo: c.alerta_stock_minimo,
                        total_productos: db.productos.filter(p => Number(p.tienda_id) === Number(t.id) && p.activo).length,
                        total_ventas: db.ventas.filter(v => Number(v.tienda_id) === Number(t.id) && v.estado === 'COMPLETADA').length,
                        pendientes_count: pends, miembros_count: mems,
                        usuarios_activos: isAdm ? activeU : [], en_uso: activeU.length > 0
                    });
                }
                return { tiendas: out, tienda_actual_id: sess.tiendaId || null, total_pendientes: totalPend };
            }
            if (method === 'GET' && act === 'solicitudes') {
                requireAdm();
                const ownIds = db.tiendas.filter(t => t.activo && Number(t.creado_por) === Number(uid)).map(t => Number(t.id));
                const filterId = q.tienda_id ? Number(q.tienda_id) : null;
                const targetIds = filterId ? (ownIds.includes(filterId) ? [filterId] : []) : ownIds;
                const list = db.tienda_miembros
                    .filter(m => targetIds.includes(Number(m.tienda_id)) && ['PENDIENTE', 'APROBADO'].includes(m.estado))
                    .map(m => {
                        const u = db.usuarios.find(x => Number(x.id) === Number(m.usuario_id)) || {};
                        const t = db.tiendas.find(x => Number(x.id) === Number(m.tienda_id)) || {};
                        return {
                            id: m.id, tienda_id: m.tienda_id, tienda_nombre: t.nombre || '', usuario_id: m.usuario_id,
                            estado: m.estado, creado_en: m.creado_en,
                            google_nombre: u.nombre || 'Usuario', google_email: u.email || '', google_foto: u.google_foto || ''
                        };
                    });
                const tMeta = filterId ? db.tiendas.find(t => Number(t.id) === filterId) : null;
                return {
                    tienda: tMeta ? { id: tMeta.id, nombre: tMeta.nombre, codigo_acceso: tMeta.codigo_acceso, requiere_aprobacion: Boolean(tMeta.requiere_aprobacion) } : null,
                    pendientes: list.filter(x => x.estado === 'PENDIENTE'),
                    aprobados: list.filter(x => x.estado === 'APROBADO'),
                    total_pendientes: list.filter(x => x.estado === 'PENDIENTE').length
                };
            }
            if (method === 'POST' && act === 'unirse') {
                const code = String(b.codigo_acceso || '').trim().toUpperCase();
                const t = db.tiendas.find(x => x.activo && String(x.codigo_acceso || '').toUpperCase() === code);
                if (!t) throw new Error('No se encontró ninguna tienda con ese ID.');
                let mem = db.tienda_miembros.find(m => Number(m.tienda_id) === Number(t.id) && Number(m.usuario_id) === Number(uid));
                const newSt = t.requiere_aprobacion ? 'PENDIENTE' : 'APROBADO';
                if (mem) mem.estado = mem.estado === 'APROBADO' ? 'APROBADO' : newSt;
                else db.tienda_miembros.push({ id: nextId(db), tienda_id: t.id, usuario_id: uid, estado: newSt, creado_en: nowIso() });
                pushNotif(t.id, 'usuarios', newSt === 'PENDIENTE' ? 'Nueva solicitud de acceso' : 'Nuevo vendedor unido', `${sess.user.nombre} usó el ID de ${t.nombre}`, 'personalizacion');
                await saveLocalDb();
                return { estado: newSt, tienda_id: t.id, tienda_nombre: t.nombre, message: newSt === 'PENDIENTE' ? `Solicitud enviada a ${t.nombre}. Queda pendiente.` : `¡Listo! Acceso directo a ${t.nombre}.` };
            }
            if (method === 'POST' && act === 'responder_solicitud') {
                requireAdm();
                const idx = db.tienda_miembros.findIndex(m => Number(m.id) === Number(b.id));
                if (idx === -1) throw new Error('Solicitud no encontrada.');
                const dec = String(b.decision || '').toUpperCase();
                if (dec === 'APROBADO') db.tienda_miembros[idx].estado = 'APROBADO';
                else db.tienda_miembros.splice(idx, 1);
                await saveLocalDb();
                return { ok: true, message: dec === 'APROBADO' ? 'Acceso aprobado.' : 'Acceso removido.' };
            }
            if (method === 'POST' && act === 'salir_tienda_vendedor') {
                db.tienda_miembros = db.tienda_miembros.filter(m => !(Number(m.tienda_id) === Number(b.id) && Number(m.usuario_id) === Number(uid)));
                await saveLocalDb();
                return { removed: true };
            }
            if (method === 'POST' && act === 'toggle_aprobacion') {
                requireAdm();
                const t = db.tiendas.find(x => Number(x.id) === Number(b.tienda_id || tid));
                if (!t) throw new Error('Tienda no encontrada.');
                t.requiere_aprobacion = Boolean(b.requiere_aprobacion);
                await saveLocalDb();
                return { requiere_aprobacion: t.requiere_aprobacion, message: t.requiere_aprobacion ? 'Aprobación activada.' : 'Acceso directo activado.' };
            }
            if (method === 'POST' && act === 'regenerar_codigo') {
                requireAdm();
                const t = db.tiendas.find(x => Number(x.id) === Number(b.tienda_id || tid));
                if (!t) throw new Error('Tienda no encontrada.');
                t.codigo_acceso = genCode('ROP', 6);
                await saveLocalDb();
                return { codigo_acceso: t.codigo_acceso, message: 'Nuevo ID: ' + t.codigo_acceso };
            }
            if (method === 'POST' && act === 'seleccionar') {
                const t = db.tiendas.find(x => Number(x.id) === Number(b.id) && x.activo);
                if (!t) throw new Error('Tienda no encontrada.');
                if (!isAdm) {
                    const mem = db.tienda_miembros.find(m => Number(m.tienda_id) === Number(t.id) && Number(m.usuario_id) === Number(uid));
                    if (!mem || mem.estado !== 'APROBADO') throw new Error('Acceso pendiente o no autorizado.');
                    if (t.suspendida) throw new Error('Tienda suspendida.');
                }
                sess.tiendaId = t.id;
                setSession(sess);
                const u = db.usuarios.find(x => Number(x.id) === Number(uid));
                if (u) { u.en_linea = true; u.tienda_actual_id = t.id; u.ultimo_latido = nowIso(); }
                await saveLocalDb();
                return { tienda: t, config: await decCfg(getCfg(t.id)), redirect: isAdm ? 'index_admin.html' : 'index_empleado.html' };
            }
            if (method === 'POST' && act === 'suspender') {
                requireAdm();
                const t = db.tiendas.find(x => Number(x.id) === Number(b.id));
                if (!t) throw new Error('Tienda no encontrada.');
                t.suspendida = Boolean(b.suspendida);
                await saveLocalDb();
                return { id: t.id, suspendida: t.suspendida, message: t.suspendida ? 'Tienda suspendida.' : 'Tienda reactivada.' };
            }
            if (method === 'POST' && !act) {
                requireAdm();
                const ownerU = db.usuarios.find(x => Number(x.id) === Number(uid));
                if (!ownerU || !ownerU.licencia_activa) {
                    throw new Error('Tu cuenta requiere activación con clave de producto antes de crear tiendas.');
                }
                const id = nextId(db);
                const mon = CURRENCY_MAP[b.moneda] ? b.moneda : 'PEN';
                const sym = CURRENCY_MAP[mon];
                const code = genCode('ROP', 6);
                const encStore = await window.CryptoVault.encryptObjectFields(id, { ruc: b.ruc || '', direccion: b.direccion || '', telefono: b.telefono || '' }, E2EE_STORE_FIELDS);
                const newT = {
                    id, nombre: String(b.nombre || '').trim(), ...encStore,
                    camara_token: genCode('CAM', 10), codigo_acceso: code,
                    requiere_aprobacion: Boolean(b.requiere_aprobacion), creado_por: uid,
                    activo: true, suspendida: false, e2ee_salt: '', e2ee_check: '', creado_en: nowIso()
                };
                db.tiendas.push(newT);
                db.configuracion_sistema.push({
                    id, nombre_bodega: newT.nombre, ...encStore,
                    lema: b.lema || 'MODA, TALLAS Y CONTROL DE VENTAS', moneda: mon, simbolo_moneda: sym,
                    modo_tema: b.modo_tema || 'dark', color_primario: b.color_primario || '#f43f5e',
                    color_secundario: '#a855f7', color_fondo: '#09090b', color_panel: '#141418', color_texto: '#f1f5f9',
                    grid_visible: true, patron_fondo: 'cuadricula', densidad_ui: 'normal', modulos_visibles: null,
                    notif_config: { silenciar_todo: false, segundo_plano: true, sonido: true, ventas: true, stock_bajo: true, vencimientos: false, caja: true, fiados: true },
                    ia_config: { nombre_ia: 'Asistente de Moda' }, logo_url: b.logo_base64 || '', yape_qr_url: b.yape_qr_base64 || '',
                    alerta_vencimiento_dias: 30, alerta_stock_minimo: Number(b.alerta_stock_minimo ?? 3), actualizado_en: nowIso()
                });
                ['Polos y Camisetas', 'Pantalones y Jeans', 'Poleras y Casacas', 'Vestidos y Faldas', 'Calzado', 'Accesorios'].forEach((cn, i) => {
                    db.categorias.push({ id: nextId(db), tienda_id: id, nombre: cn, descripcion: '', color_hex: ['#f43f5e','#38bdf8','#a855f7','#ec4899','#f59e0b','#10b981'][i], icono: 'package', activo: true });
                });
                if (b.auto_select) { sess.tiendaId = id; setSession(sess); }
                await saveLocalDb();
                return { tienda: newT, redirect: 'index_admin.html' };
            }
            if (method === 'PUT') {
                requireAdm();
                const t = db.tiendas.find(x => Number(x.id) === Number(b.id));
                if (!t) throw new Error('Tienda no encontrada.');
                const c = getCfg(t.id);
                const mon = CURRENCY_MAP[b.moneda] ? b.moneda : (c.moneda || 'PEN');
                const encStore = await window.CryptoVault.encryptObjectFields(t.id, { ruc: b.ruc ?? '', direccion: b.direccion ?? '', telefono: b.telefono ?? '' }, E2EE_STORE_FIELDS);
                t.nombre = String(b.nombre || t.nombre).trim();
                Object.assign(t, encStore);
                t.requiere_aprobacion = Boolean(b.requiere_aprobacion);
                Object.assign(c, { nombre_bodega: t.nombre, ...encStore, lema: b.lema ?? c.lema, moneda: mon, simbolo_moneda: CURRENCY_MAP[mon], modo_tema: b.modo_tema || c.modo_tema, color_primario: b.color_primario || c.color_primario, alerta_stock_minimo: Number(b.alerta_stock_minimo ?? c.alerta_stock_minimo), actualizado_en: nowIso() });
                if (b.logo_base64) c.logo_url = b.logo_base64;
                if (b.yape_qr_base64) c.yape_qr_url = b.yape_qr_base64;
                else if (b.remove_yape_qr) c.yape_qr_url = '';
                await saveLocalDb();
                return { tienda: t };
            }
            if (method === 'DELETE') {
                requireAdm();
                const t = db.tiendas.find(x => Number(x.id) === Number(q.id || b.id));
                if (t) t.activo = false;
                await saveLocalDb();
                return { deleted: true };
            }
        }

        // --- PERSONALIZACION ---
        if (file === 'personalizacion.php') {
            requireAuth();
            const c = getCfg(tid);
            if (method === 'GET') return { config: await decCfg(c) };
            if (act === 'modulos') {
                c.modulos_visibles = b.modulos_visibles || {};
                c.actualizado_en = nowIso();
                await saveLocalDb();
                return { modulos_visibles: c.modulos_visibles };
            }
            if (act === 'integraciones') {
                c.ia_config = { nombre_ia: String(b.ia_config?.nombre_ia || 'Asistente de Moda').trim() };
                c.actualizado_en = nowIso();
                await saveLocalDb();
                return { config: await decCfg(c) };
            }
            requireAdm();
            const mon = CURRENCY_MAP[b.moneda] ? b.moneda : (c.moneda || 'PEN');
            const encStore = await window.CryptoVault.encryptObjectFields(tid, { ruc: b.ruc ?? '', direccion: b.direccion ?? '', telefono: b.telefono ?? '' }, E2EE_STORE_FIELDS);
            Object.assign(c, {
                nombre_bodega: b.nombre_bodega || c.nombre_bodega,
                ...encStore,
                lema: b.lema ?? c.lema,
                moneda: mon,
                simbolo_moneda: CURRENCY_MAP[mon],
                modo_tema: b.modo_tema || c.modo_tema,
                densidad_ui: b.densidad_ui || c.densidad_ui,
                patron_fondo: b.patron_fondo || c.patron_fondo,
                grid_visible: b.patron_fondo !== 'ninguno',
                color_primario: b.color_primario || c.color_primario,
                color_secundario: b.color_secundario || c.color_secundario,
                color_fondo: b.color_fondo || c.color_fondo,
                color_panel: b.color_panel || c.color_panel,
                color_texto: b.color_texto || c.color_texto,
                actualizado_en: nowIso()
            });
            if (b.logo_base64) c.logo_url = b.logo_base64;
            if (b.yape_qr_base64) c.yape_qr_url = b.yape_qr_base64;
            else if (b.remove_yape_qr) c.yape_qr_url = '';
            const t = db.tiendas.find(x => Number(x.id) === tid);
            if (t) { t.nombre = c.nombre_bodega; Object.assign(t, encStore); }
            await saveLocalDb();
            return { config: await decCfg(c) };
        }

        // --- CATEGORIAS ---
        if (file === 'categorias.php') {
            requireAuth();
            if (method === 'GET') return { categorias: db.categorias.filter(c => Number(c.tienda_id) === tid && c.activo) };
            if (method === 'POST') {
                const cat = { id: nextId(db), tienda_id: tid, nombre: String(b.nombre || '').trim(), descripcion: b.descripcion || '', color_hex: b.color_hex || '#f43f5e', icono: 'package', activo: true };
                db.categorias.push(cat);
                await saveLocalDb();
                return { categoria: cat };
            }
            if (method === 'PUT') {
                const c = db.categorias.find(x => Number(x.id) === Number(b.id) && Number(x.tienda_id) === tid);
                if (c) Object.assign(c, { nombre: b.nombre || c.nombre, descripcion: b.descripcion ?? c.descripcion, color_hex: b.color_hex || c.color_hex });
                await saveLocalDb();
                return { categoria: c };
            }
            if (method === 'DELETE') {
                const c = db.categorias.find(x => Number(x.id) === Number(q.id || b.id) && Number(x.tienda_id) === tid);
                if (c) c.activo = false;
                await saveLocalDb();
                return { deleted: true };
            }
        }

        // --- PRODUCTOS & INVENTARIO ---
        if (file === 'productos.php') {
            requireAuth();
            const prods = db.productos.filter(p => Number(p.tienda_id) === tid);
            if (method === 'GET') {
                if (q.mode === 'inventario') {
                    const inv = prods.filter(p => p.activo).map(p => {
                        const cat = db.categorias.find(c => Number(c.id) === Number(p.categoria_id));
                        const pc = Number(p.precio_compra || 0), pv = Number(p.precio_venta || 0), st = Number(p.stock_actual || 0);
                        return {
                            ...p, categoria: cat?.nombre || 'General',
                            margen_porcentaje: pv > 0 ? +(((pv - pc) / pv) * 100).toFixed(2) : 0,
                            valor_inventario_costo: +(st * pc).toFixed(2),
                            valor_inventario_venta: +(st * pv).toFixed(2),
                            estado_vencimiento: 'OPTIMO',
                            estado_stock: st <= 0 ? 'SIN_STOCK' : (st <= Number(p.stock_minimo || 3) ? 'STOCK_BAJO' : 'NORMAL')
                        };
                    });
                    return { inventario: inv };
                }
                const list = prods.map(p => {
                    const cat = db.categorias.find(c => Number(c.id) === Number(p.categoria_id));
                    return { ...p, categorias: cat ? { id: cat.id, nombre: cat.nombre, color_hex: cat.color_hex } : null };
                });
                return { productos: list };
            }
            if (method === 'POST') {
                const qr = String(b.qr_code || b.codigo_barras || '').trim() || String(Math.floor(100000 + Math.random() * 900000));
                if (prods.some(p => p.activo && (String(p.qr_code).toLowerCase() === qr.toLowerCase() || String(p.codigo_barras).toLowerCase() === qr.toLowerCase()))) {
                    throw new Error('Ese código QR ya está asignado a otra prenda.');
                }
                const stIni = Math.max(0, Number(b.stock_inicial || 0));
                const np = {
                    id: nextId(db), tienda_id: tid, codigo_barras: qr, qr_code: qr,
                    nombre: String(b.nombre || '').trim(), descripcion: b.descripcion || '',
                    categoria_id: b.categoria_id ? Number(b.categoria_id) : null,
                    talla: b.talla || 'Única', color: b.color || '', marca: b.marca || '',
                    unidad_medida: b.unidad_medida || 'PRENDA',
                    precio_compra: Number(b.precio_compra || 0), precio_venta: Number(b.precio_venta || 0),
                    stock_actual: stIni, stock_minimo: Number(b.stock_minimo ?? 3),
                    foto_url: b.foto_base64 || '', requiere_lote: true, activo: true, actualizado_en: nowIso()
                };
                db.productos.push(np);
                if (stIni > 0) {
                    const lId = nextId(db);
                    db.lotes.push({ id: lId, tienda_id: tid, producto_id: np.id, codigo_lote: 'COL-' + np.id, fecha_fabricacion: nowIso().slice(0, 10), fecha_vencimiento: null, cantidad_inicial: stIni, cantidad_actual: stIni, costo_unitario: np.precio_compra, proveedor: b.proveedor || 'Stock Inicial', estado: 'ACTIVO', creado_en: nowIso() });
                    db.kardex_movimientos.unshift({ id: nextId(db), tienda_id: tid, producto_id: np.id, lote_id: lId, tipo_movimiento: 'ENTRADA_COMPRA', cantidad: stIni, costo_unitario: np.precio_compra, valor_total: +(stIni * np.precio_compra).toFixed(2), stock_anterior: 0, stock_posterior: stIni, motivo: 'Stock inicial', usuario_id: uid, creado_en: nowIso() });
                }
                await saveLocalDb();
                return { producto: np };
            }
            if (method === 'PUT') {
                const p = prods.find(x => Number(x.id) === Number(b.id));
                if (!p) throw new Error('Prenda no encontrada.');
                Object.assign(p, {
                    nombre: b.nombre ?? p.nombre,
                    categoria_id: b.categoria_id !== undefined ? (b.categoria_id ? Number(b.categoria_id) : null) : p.categoria_id,
                    qr_code: b.qr_code !== undefined ? String(b.qr_code).trim() : p.qr_code,
                    codigo_barras: b.codigo_barras || p.codigo_barras,
                    talla: b.talla ?? p.talla, color: b.color ?? p.color, marca: b.marca ?? p.marca,
                    unidad_medida: b.unidad_medida ?? p.unidad_medida,
                    precio_compra: b.precio_compra !== undefined ? Number(b.precio_compra) : p.precio_compra,
                    precio_venta: b.precio_venta !== undefined ? Number(b.precio_venta) : p.precio_venta,
                    stock_minimo: b.stock_minimo !== undefined ? Number(b.stock_minimo) : p.stock_minimo,
                    activo: b.activo !== undefined ? Boolean(b.activo) : p.activo,
                    actualizado_en: nowIso()
                });
                if (isAdm && b.stock_actual !== undefined) p.stock_actual = Number(b.stock_actual);
                if (b.foto_base64) p.foto_url = b.foto_base64;
                await saveLocalDb();
                return { producto: p };
            }
            if (method === 'DELETE') {
                const p = prods.find(x => Number(x.id) === Number(q.id || b.id));
                if (p) p.activo = false;
                await saveLocalDb();
                return { deleted: true, message: 'Prenda eliminada.' };
            }
        }

        // --- LOTES / INGRESO STOCK ---
        if (file === 'lotes.php') {
            requireAuth();
            if (method === 'GET') {
                const lotes = db.lotes.filter(l => Number(l.tienda_id) === tid).map(l => {
                    const p = db.productos.find(x => Number(x.id) === Number(l.producto_id));
                    return { ...l, productos: p ? { id: p.id, nombre: p.nombre, codigo_barras: p.codigo_barras, unidad_medida: p.unidad_medida } : null };
                });
                return { lotes };
            }
            if (method === 'POST') {
                const p = db.productos.find(x => Number(x.id) === Number(b.producto_id) && Number(x.tienda_id) === tid);
                if (!p) throw new Error('Prenda no encontrada.');
                const cant = Number(b.cantidad || 0);
                if (cant <= 0) throw new Error('Cantidad inválida.');
                const costo = Number(b.costo_unitario || p.precio_compra || 0);
                const lId = nextId(db);
                const ant = Number(p.stock_actual || 0);
                p.stock_actual = +(ant + cant).toFixed(3);
                if (costo > 0) p.precio_compra = costo;
                p.actualizado_en = nowIso();
                db.lotes.unshift({ id: lId, tienda_id: tid, producto_id: p.id, codigo_lote: b.codigo_lote || genCode('COL', 4), fecha_fabricacion: nowIso().slice(0, 10), fecha_vencimiento: b.fecha_vencimiento || null, cantidad_inicial: cant, cantidad_actual: cant, costo_unitario: costo, proveedor: b.proveedor || '', estado: 'ACTIVO', creado_en: nowIso() });
                db.kardex_movimientos.unshift({ id: nextId(db), tienda_id: tid, producto_id: p.id, lote_id: lId, tipo_movimiento: 'ENTRADA_COMPRA', cantidad: cant, costo_unitario: costo, valor_total: +(cant * costo).toFixed(2), stock_anterior: ant, stock_posterior: p.stock_actual, motivo: 'Ingreso de stock', usuario_id: uid, creado_en: nowIso() });
                await saveLocalDb();
                return { lote_id: lId, stock_actual: p.stock_actual };
            }
            if (method === 'PUT') {
                const l = db.lotes.find(x => Number(x.id) === Number(b.id) && Number(x.tienda_id) === tid);
                if (l && b.estado) l.estado = b.estado;
                await saveLocalDb();
                return { lote: l };
            }
            if (method === 'DELETE') {
                db.lotes = db.lotes.filter(x => !(Number(x.id) === Number(q.id || b.id) && Number(x.tienda_id) === tid));
                await saveLocalDb();
                return { deleted: true };
            }
        }

        // --- KARDEX ---
        if (file === 'kardex.php') {
            requireAuth();
            if (method === 'GET') {
                const movs = db.kardex_movimientos.filter(k => Number(k.tienda_id) === tid).map(k => {
                    const p = db.productos.find(x => Number(x.id) === Number(k.producto_id));
                    return { ...k, productos: p ? { nombre: p.nombre } : { nombre: 'Prenda' } };
                });
                return { movimientos: movs.slice(0, 150) };
            }
            if (method === 'DELETE') {
                db.kardex_movimientos = db.kardex_movimientos.filter(x => Number(x.id) !== Number(q.id || b.id));
                await saveLocalDb();
                return { deleted: true };
            }
        }

        // --- CLIENTES FIADO (E2EE AES-256-GCM ENCRYPTED PII!) ---
        if (file === 'clientes.php') {
            requireAuth();
            const storeClis = db.clientes_credito.filter(c => Number(c.tienda_id) === tid && c.activo);
            if (method === 'GET') {
                if (act === 'historial') {
                    const cid = Number(q.id);
                    const cl = storeClis.find(x => Number(x.id) === cid);
                    const vts = db.ventas.filter(v => Number(v.cliente_credito_id) === cid && v.tipo_pago === 'FIADO');
                    const abs = db.abonos_credito.filter(a => Number(a.cliente_credito_id) === cid);
                    return { cliente: cl ? await decCli(cl) : null, ventas_fiado: vts, abonos: abs };
                }
                const decList = [];
                for (const cl of storeClis) decList.push(await decCli(cl));
                return { clientes: decList };
            }
            if (method === 'POST' && act === 'abono') {
                const cl = storeClis.find(x => Number(x.id) === Number(b.cliente_credito_id));
                if (!cl) throw new Error('Cliente no encontrado.');
                const monto = Math.min(Number(cl.deuda_actual || 0), Math.max(0, Number(b.monto_abono || 0)));
                if (monto <= 0) throw new Error('Monto inválido.');
                const caja = db.caja_sesiones.find(c => Number(c.tienda_id) === tid && c.estado === 'ABIERTA');
                const sAnt = Number(cl.deuda_actual || 0);
                cl.deuda_actual = +(sAnt - monto).toFixed(2);
                const obsEnc = await window.CryptoVault.encryptField(tid, b.observaciones || '');
                db.abonos_credito.unshift({ id: nextId(db), tienda_id: tid, cliente_credito_id: cl.id, caja_sesion_id: caja?.id || null, usuario_id: uid, monto_abono: monto, metodo_pago: b.metodo_pago || 'EFECTIVO', saldo_anterior: sAnt, saldo_posterior: cl.deuda_actual, observaciones: obsEnc, creado_en: nowIso() });
                await saveLocalDb();
                return { deuda_actual: cl.deuda_actual };
            }
            if (method === 'POST') {
                const enc = await window.CryptoVault.encryptObjectFields(tid, {
                    nombre_completo: String(b.nombre_completo || '').trim(),
                    telefono: b.telefono || '', documento_identidad: b.documento_identidad || '',
                    direccion: b.direccion || '', notas: b.notas || ''
                }, E2EE_CLIENTE_FIELDS);
                const nc = { id: nextId(db), tienda_id: tid, codigo_cliente: genCode('CLI', 4), ...enc, limite_credito: Number(b.limite_credito || 500), deuda_actual: 0, dia_corte_mes: Number(b.dia_corte_mes || 30), activo: true, creado_en: nowIso() };
                db.clientes_credito.push(nc);
                await saveLocalDb();
                return { cliente: await decCli(nc) };
            }
            if (method === 'PUT') {
                const cl = storeClis.find(x => Number(x.id) === Number(b.id));
                if (!cl) throw new Error('Cliente no encontrado.');
                const enc = await window.CryptoVault.encryptObjectFields(tid, {
                    nombre_completo: b.nombre_completo ?? cl.nombre_completo,
                    telefono: b.telefono ?? cl.telefono,
                    documento_identidad: b.documento_identidad ?? cl.documento_identidad,
                    direccion: b.direccion ?? cl.direccion,
                    notas: b.notas ?? cl.notas
                }, E2EE_CLIENTE_FIELDS);
                Object.assign(cl, enc, { limite_credito: Number(b.limite_credito ?? cl.limite_credito) });
                await saveLocalDb();
                return { cliente: await decCli(cl) };
            }
            if (method === 'DELETE') {
                const cl = storeClis.find(x => Number(x.id) === Number(q.id || b.id));
                if (cl) cl.activo = false;
                await saveLocalDb();
                return { deleted: true };
            }
        }

        // --- CAJA ---
        if (file === 'caja.php') {
            requireAuth();
            const openS = db.caja_sesiones.find(c => Number(c.tienda_id) === tid && c.estado === 'ABIERTA');
            const calcResumen = (s) => {
                const vts = db.ventas.filter(v => Number(v.caja_sesion_id) === Number(s.id) && v.estado === 'COMPLETADA');
                let vEf = 0, vDig = 0, vCred = 0, cogs = 0, gan = 0;
                for (const v of vts) {
                    cogs += Number(v.costo_total_venta || 0);
                    gan += Number(v.ganancia_venta || 0);
                    if (v.tipo_pago === 'FIADO') vCred += Number(v.total || 0);
                    else if (v.tipo_pago === 'MIXTO' && Array.isArray(v.pagos)) {
                        for (const p of v.pagos) {
                            if (p.metodo === 'EFECTIVO') vEf += Number(p.monto || 0);
                            else vDig += Number(p.monto || 0);
                        }
                    } else if (v.tipo_pago === 'EFECTIVO') vEf += Number(v.total || 0);
                    else vDig += Number(v.total || 0);
                }
                const abs = db.abonos_credito.filter(a => Number(a.caja_sesion_id) === Number(s.id));
                const abEf = abs.filter(a => a.metodo_pago === 'EFECTIVO').reduce((a, x) => a + Number(x.monto_abono || 0), 0);
                const abDig = abs.filter(a => a.metodo_pago !== 'EFECTIVO').reduce((a, x) => a + Number(x.monto_abono || 0), 0);
                const movs = db.caja_movimientos_extra.filter(m => Number(m.caja_sesion_id) === Number(s.id));
                const ingEx = movs.filter(m => m.tipo === 'INGRESO').reduce((a, x) => a + Number(x.monto || 0), 0);
                const egrEx = movs.filter(m => m.tipo === 'EGRESO').reduce((a, x) => a + Number(x.monto || 0), 0);
                const vTot = +(vEf + vDig + vCred).toFixed(2);
                const esp = +(Number(s.monto_apertura || 0) + vEf + abEf + ingEx - egrEx).toFixed(2);
                return {
                    num_ventas: vts.length, monto_apertura: Number(s.monto_apertura || 0),
                    ventas_efectivo: +vEf.toFixed(2), ventas_digital: +vDig.toFixed(2), ventas_credito: +vCred.toFixed(2),
                    ventas_totales: vTot, costo_mercaderia: +cogs.toFixed(2), ganancia_dia: +gan.toFixed(2),
                    margen_dia: vTot > 0 ? +((gan / vTot) * 100).toFixed(1) : 0,
                    abonos_efectivo: +abEf.toFixed(2), abonos_digital: +abDig.toFixed(2),
                    ingresos_extra: +ingEx.toFixed(2), egresos_extra: +egrEx.toFixed(2),
                    monto_esperado_efectivo: esp
                };
            };
            if (method === 'GET') {
                let live = null;
                if (openS) {
                    const movsRaw = db.caja_movimientos_extra.filter(m => Number(m.caja_sesion_id) === Number(openS.id));
                    const movs = [];
                    for (const mv of movsRaw) movs.push({ ...mv, concepto: await window.CryptoVault.decryptField(tid, mv.concepto) });
                    live = { sesion: openS, resumen: calcResumen(openS), movimientos_extra: movs };
                }
                const hist = db.caja_sesiones.filter(c => Number(c.tienda_id) === tid && c.estado === 'CERRADA').slice(0, 30);
                return { caja_abierta: live, historial: hist };
            }
            if (act === 'abrir') {
                if (openS) throw new Error('Ya hay una caja abierta.');
                const ns = {
                    id: nextId(db), tienda_id: tid, usuario_apertura_id: uid, fecha_apertura: nowIso(),
                    monto_apertura: Number(b.monto_apertura || 0),
                    observaciones_apertura: await window.CryptoVault.encryptField(tid, b.observaciones || ''),
                    estado: 'ABIERTA'
                };
                db.caja_sesiones.unshift(ns);
                pushNotif(tid, 'caja', 'Caja abierta', `${sess.user.apodo} abrió caja con ${getCfg(tid).simbolo_moneda} ${ns.monto_apertura.toFixed(2)}`, 'caja');
                await saveLocalDb();
                return { sesion: ns };
            }
            if (act === 'movimiento') {
                if (!openS) throw new Error('Abre la caja primero.');
                const mv = { id: nextId(db), caja_sesion_id: openS.id, tienda_id: tid, usuario_id: uid, tipo: b.tipo === 'INGRESO' ? 'INGRESO' : 'EGRESO', monto: Number(b.monto || 0), concepto: await window.CryptoVault.encryptField(tid, b.concepto || ''), creado_en: nowIso() };
                db.caja_movimientos_extra.unshift(mv);
                await saveLocalDb();
                return { movimiento: mv };
            }
            if (act === 'delete_movimiento') {
                db.caja_movimientos_extra = db.caja_movimientos_extra.filter(m => Number(m.id) !== Number(q.id || b.id));
                await saveLocalDb();
                return { deleted: true };
            }
            if (act === 'cerrar') {
                if (!openS) throw new Error('No hay caja abierta.');
                const r = calcResumen(openS);
                const decl = Number(b.monto_cierre_declarado ?? r.monto_esperado_efectivo);
                Object.assign(openS, {
                    usuario_cierre_id: uid, fecha_cierre: nowIso(), estado: 'CERRADA',
                    monto_esperado_efectivo: r.monto_esperado_efectivo, monto_cierre_declarado: decl,
                    diferencia_caja: +(decl - r.monto_esperado_efectivo).toFixed(2),
                    total_ventas_efectivo: r.ventas_efectivo, total_ventas_digital: r.ventas_digital,
                    total_ventas_credito: r.ventas_credito, total_costo_vendido: r.costo_mercaderia,
                    ganancia_bruta_dia: r.ganancia_dia,
                    observaciones_cierre: await window.CryptoVault.encryptField(tid, b.observaciones || '')
                });
                await saveLocalDb();
                return { cierre: openS };
            }
        }

        // --- VENTAS ---
        if (file === 'ventas.php') {
            requireAuth();
            if (method === 'GET') {
                if (q.id) {
                    const v = db.ventas.find(x => Number(x.id) === Number(q.id) && Number(x.tienda_id) === tid);
                    if (!v) throw new Error('Venta no encontrada.');
                    const cl = v.cliente_credito_id ? db.clientes_credito.find(c => Number(c.id) === Number(v.cliente_credito_id)) : null;
                    return { venta: { ...v, clientes_credito: cl ? await decCli(cl) : null } };
                }
                let list = db.ventas.filter(v => Number(v.tienda_id) === tid);
                if (q.desde) list = list.filter(v => String(v.creado_en).slice(0, 10) >= q.desde);
                if (q.hasta) list = list.filter(v => String(v.creado_en).slice(0, 10) <= q.hasta);
                return { ventas: list };
            }
            if ((method === 'POST' || method === 'PUT') && act === 'anular') {
                requireAdm();
                const v = db.ventas.find(x => Number(x.id) === Number(b.venta_id || b.id) && Number(x.tienda_id) === tid);
                if (!v || v.estado === 'ANULADA') throw new Error('Venta ya anulada o no encontrada.');
                v.estado = 'ANULADA';
                for (const d of (v.venta_detalles || [])) {
                    const p = db.productos.find(x => Number(x.id) === Number(d.producto_id));
                    if (p) p.stock_actual = +(Number(p.stock_actual || 0) + Number(d.cantidad || 0)).toFixed(3);
                }
                await saveLocalDb();
                return { anulada: true };
            }
            if (method === 'POST') {
                const openS = db.caja_sesiones.find(c => Number(c.tienda_id) === tid && c.estado === 'ABIERTA');
                if (!openS) throw new Error('Debes abrir Caja del día antes de cobrar.');
                const items = Array.isArray(b.items) ? b.items : [];
                if (!items.length) throw new Error('Agrega al menos una prenda.');
                let subtotal = 0, costoTot = 0;
                const detalles = [];
                for (const it of items) {
                    const p = db.productos.find(x => Number(x.id) === Number(it.producto_id) && Number(x.tienda_id) === tid && x.activo);
                    if (!p) throw new Error('Prenda no encontrada.');
                    const qty = Number(it.cantidad || 1);
                    if (qty <= 0 || qty > Number(p.stock_actual || 0)) throw new Error(`Stock insuficiente para ${p.nombre}.`);
                    const pv = Number(p.precio_venta || 0);
                    const pc = Number(p.precio_compra || 0);
                    const sub = +(qty * pv).toFixed(2);
                    subtotal += sub;
                    costoTot += +(qty * pc).toFixed(2);
                    const ant = Number(p.stock_actual);
                    p.stock_actual = +(ant - qty).toFixed(3);
                    p.actualizado_en = nowIso();
                    detalles.push({ producto_id: p.id, cantidad: qty, precio_unitario: pv, costo_unitario: pc, subtotal: sub, productos: { nombre: p.nombre, talla: p.talla, color: p.color } });
                    db.kardex_movimientos.unshift({ id: nextId(db), tienda_id: tid, producto_id: p.id, tipo_movimiento: 'SALIDA_VENTA', cantidad: -qty, costo_unitario: pc, valor_total: +(qty * pc).toFixed(2), stock_anterior: ant, stock_posterior: p.stock_actual, motivo: 'Venta POS', usuario_id: uid, creado_en: nowIso() });
                }
                const desc = Math.min(subtotal, Math.max(0, Number(b.descuento || 0)));
                const total = +(subtotal - desc).toFixed(2);
                const gan = +(total - costoTot).toFixed(2);
                const vId = nextId(db);
                const cod = 'VTA-' + nowIso().slice(2, 10).replace(/-/g, '') + '-' + String(vId).slice(-4);
                const tipoPago = b.tipo_pago || 'EFECTIVO';
                const pagos = Array.isArray(b.pagos) && b.pagos.length ? b.pagos : (tipoPago !== 'FIADO' ? [{ metodo: tipoPago, monto: total }] : []);
                if (tipoPago === 'FIADO' && b.cliente_credito_id) {
                    const cl = db.clientes_credito.find(c => Number(c.id) === Number(b.cliente_credito_id));
                    if (cl) cl.deuda_actual = +(Number(cl.deuda_actual || 0) + total).toFixed(2);
                }
                const nv = {
                    id: vId, tienda_id: tid, codigo_venta: cod, caja_sesion_id: openS.id, usuario_id: uid,
                    cliente_credito_id: b.cliente_credito_id ? Number(b.cliente_credito_id) : null,
                    tipo_pago: tipoPago, subtotal: +subtotal.toFixed(2), descuento: +desc.toFixed(2),
                    total, costo_total_venta: +costoTot.toFixed(2), ganancia_venta: gan,
                    monto_recibido: Number(b.monto_recibido || total),
                    vuelto: Math.max(0, +(Number(b.monto_recibido || total) - total).toFixed(2)),
                    estado: 'COMPLETADA', creado_en: nowIso(),
                    venta_detalles: detalles, pagos,
                    usuarios: { nombre: sess.user.nombre, apodo: sess.user.apodo }
                };
                db.ventas.unshift(nv);
                pushNotif(tid, 'ventas', 'Nueva venta ' + cod, `${sess.user.apodo} vendió ${getCfg(tid).simbolo_moneda} ${total.toFixed(2)}`, 'ventas');
                await saveLocalDb();
                return { venta_id: vId, codigo_venta: cod, total };
            }
        }

        // --- DASHBOARD ---
        if (file === 'dashboard.php') {
            requireAuth();
            const today = nowIso().slice(0, 10);
            const okSales = db.ventas.filter(v => Number(v.tienda_id) === tid && v.estado === 'COMPLETADA');
            const byDay = new Map();
            for (const v of okSales) {
                const f = String(v.creado_en).slice(0, 10);
                const cur = byDay.get(f) || { fecha: f, num_transacciones: 0, ventas_totales: 0, costo_mercaderia: 0, ganancia_neta: 0, ventas_efectivo: 0, ventas_digital: 0, ventas_fiado: 0 };
                cur.num_transacciones++;
                cur.ventas_totales = +(cur.ventas_totales + Number(v.total || 0)).toFixed(2);
                cur.costo_mercaderia = +(cur.costo_mercaderia + Number(v.costo_total_venta || 0)).toFixed(2);
                cur.ganancia_neta = +(cur.ganancia_neta + Number(v.ganancia_venta || 0)).toFixed(2);
                if (v.tipo_pago === 'FIADO') cur.ventas_fiado += Number(v.total || 0);
                else if (v.tipo_pago === 'MIXTO' && Array.isArray(v.pagos)) {
                    for (const p of v.pagos) {
                        if (p.metodo === 'EFECTIVO') cur.ventas_efectivo += Number(p.monto || 0);
                        else cur.ventas_digital += Number(p.monto || 0);
                    }
                } else if (v.tipo_pago === 'EFECTIVO') cur.ventas_efectivo += Number(v.total || 0);
                else cur.ventas_digital += Number(v.total || 0);
                byDay.set(f, cur);
            }
            const hoy = byDay.get(today) || { fecha: today, num_transacciones: 0, ventas_totales: 0, costo_mercaderia: 0, ganancia_neta: 0, ventas_efectivo: 0, ventas_digital: 0, ventas_fiado: 0 };
            hoy.margen_porcentaje = hoy.ventas_totales > 0 ? +((hoy.ganancia_neta / hoy.ventas_totales) * 100).toFixed(2) : 0;
            const prods = db.productos.filter(p => Number(p.tienda_id) === tid && p.activo);
            const clis = db.clientes_credito.filter(c => Number(c.tienda_id) === tid && c.activo && Number(c.deuda_actual) > 0);
            const topDeud = [];
            for (const c of clis.sort((a, b) => b.deuda_actual - a.deuda_actual).slice(0, 6)) topDeud.push(await decCli(c));
            return {
                hoy,
                serie_diaria: Array.from(byDay.values()).sort((a, b) => a.fecha.localeCompare(b.fecha)).slice(-14),
                kpis: {
                    deuda_total_fiado: clis.reduce((a, x) => a + Number(x.deuda_actual || 0), 0),
                    clientes_con_deuda: clis.length,
                    valor_inventario_costo: prods.reduce((a, p) => a + Number(p.stock_actual || 0) * Number(p.precio_compra || 0), 0),
                    valor_inventario_venta: prods.reduce((a, p) => a + Number(p.stock_actual || 0) * Number(p.precio_venta || 0), 0),
                    total_alertas_vencimiento: 0,
                    total_alertas_stock: prods.filter(p => Number(p.stock_actual || 0) <= Number(p.stock_minimo || 3)).length
                },
                alertas_vencimiento: [],
                top_deudores: topDeud
            };
        }

        // --- CAMARA POS (celular.html) ---
        if (file === 'camara_pos.php') {
            const reqTid = Number(q.t || b.t || tid);
            if (act === 'catalogo') {
                const t = db.tiendas.find(x => Number(x.id) === reqTid && x.activo);
                return {
                    tienda: t || { id: reqTid, nombre: 'Tienda' },
                    productos: db.productos.filter(p => Number(p.tienda_id) === reqTid && p.activo),
                    categorias: db.categorias.filter(c => Number(c.tienda_id) === reqTid && c.activo)
                };
            }
            if (act === 'pendientes') {
                const pend = db.pos_camara_cola.filter(c => Number(c.tienda_id) === tid && c.estado === 'PENDIENTE');
                pend.forEach(c => { c.estado = 'PROCESADO'; });
                if (pend.length) await saveLocalDb();
                return { items: pend };
            }
            if (act === 'enviar') {
                const code = String(b.codigo || '').trim().toLowerCase();
                const p = b.producto_id
                    ? db.productos.find(x => Number(x.id) === Number(b.producto_id) && Number(x.tienda_id) === reqTid && x.activo)
                    : db.productos.find(x => Number(x.tienda_id) === reqTid && x.activo && (String(x.qr_code || '').toLowerCase() === code || String(x.codigo_barras || '').toLowerCase() === code));
                if (!p) throw new Error('Prenda no encontrada para ese código.');
                if (Number(p.stock_actual || 0) <= 0) throw new Error('Sin stock para ' + p.nombre);
                db.pos_camara_cola.push({ id: nextId(db), tienda_id: reqTid, producto_id: p.id, p_nombre: p.nombre, nombre_producto: p.nombre, cantidad: Number(b.cantidad || 1), estado: 'PENDIENTE', creado_en: nowIso() });
                await saveLocalDb();
                return { queued: true, producto: p };
            }
            if (act === 'nuevo_producto') {
                return handleLocal('productos.php', 'POST', {}, { ...b, stock_inicial: b.stock || 0 });
            }
        }

        // --- NOTIFICACIONES ---
        if (file === 'notificaciones.php') {
            requireAuth();
            const c = getCfg(tid);
            if (method === 'GET') {
                const items = db.notificaciones_sistema.filter(n => Number(n.tienda_id) === tid);
                return { items, unread: items.filter(n => !n.leida).length, cfg: c.notif_config };
            }
            if (act === 'config') { c.notif_config = { ...c.notif_config, ...b }; await saveLocalDb(); return { cfg: c.notif_config }; }
            if (act === 'read_all') { db.notificaciones_sistema.filter(n => Number(n.tienda_id) === tid).forEach(n => { n.leida = true; }); await saveLocalDb(); return { ok: true }; }
            if (act === 'delete_one') { db.notificaciones_sistema = db.notificaciones_sistema.filter(n => Number(n.id) !== Number(b.id)); await saveLocalDb(); return { ok: true }; }
            if (act === 'delete_all') { db.notificaciones_sistema = db.notificaciones_sistema.filter(n => Number(n.tienda_id) !== tid); await saveLocalDb(); return { ok: true }; }
            if (act === 'create') { pushNotif(tid, b.tipo || 'ventas', b.titulo || 'Alerta', b.mensaje || '', b.modulo || 'dashboard'); await saveLocalDb(); return { ok: true }; }
        }

        // --- USUARIOS ---
        if (file === 'usuarios.php') {
            requireAdm();
            const ownStoreIds = db.tiendas.filter(t => t.activo && Number(t.creado_por) === Number(uid)).map(t => Number(t.id));
            const memUserIds = new Set(db.tienda_miembros.filter(m => ownStoreIds.includes(Number(m.tienda_id)) && m.estado === 'APROBADO').map(m => Number(m.usuario_id)));
            if (method === 'GET') {
                const list = db.usuarios
                    .filter(u => Number(u.id) === Number(uid) || memUserIds.has(Number(u.id)))
                    .map(u => ({ ...u, esta_en_linea: u.en_linea ? 1 : 0, es_admin_principal: Number(u.id) === Number(uid) }));
                return { usuarios: list, main_admin_id: uid, modulos_catalogo: ALL_MODULES };
            }
            if (method === 'POST') {
                const uname = String(b.username || '').trim().toLowerCase();
                if (!uname || String(b.password || '').length < 6) throw new Error('Usuario y clave (mín. 6) requeridos.');
                if (db.usuarios.some(x => x.username.toLowerCase() === uname)) throw new Error('Usuario ya existe.');
                const id = nextId(db);
                const nu = { id, nombre: b.nombre || uname, apodo: b.nombre || uname, username: uname, email: b.email || '', google_foto: '', rol: 'VENDEDOR', password_sha: await window.CryptoVault.sha256Hex(b.password), permisos_modulos: { ...DEFAULT_EMP_PERMS, ...(b.permisos_modulos || {}) }, activo: true, en_linea: false, tienda_actual_id: null, creado_en: nowIso() };
                db.usuarios.push(nu);
                db.tienda_miembros.push({ id: nextId(db), tienda_id: tid, usuario_id: id, estado: 'APROBADO', creado_en: nowIso() });
                await saveLocalDb();
                return { usuario: nu };
            }
            if (method === 'PUT') {
                const u = db.usuarios.find(x => Number(x.id) === Number(b.id));
                if (!u) throw new Error('Usuario no encontrado.');
                u.nombre = b.nombre || u.nombre;
                if (Number(u.id) !== Number(uid)) {
                    u.permisos_modulos = { ...DEFAULT_EMP_PERMS, ...(b.permisos_modulos || {}) };
                    u.activo = b.activo !== undefined ? Boolean(b.activo) : u.activo;
                }
                if (b.password && String(b.password).length >= 6) u.password_sha = await window.CryptoVault.sha256Hex(b.password);
                await saveLocalDb();
                return { usuario: u };
            }
            if (method === 'DELETE') {
                const targetId = Number(q.id || b.id);
                if (targetId === Number(uid)) throw new Error('No puedes eliminarte.');
                db.tienda_miembros = db.tienda_miembros.filter(m => !(ownStoreIds.includes(Number(m.tienda_id)) && Number(m.usuario_id) === targetId));
                await saveLocalDb();
                return { deleted: true, message: 'Vendedor removido de tus tiendas.' };
            }
        }

        // --- PRESENCIA ---
        if (file === 'presencia.php') {
            requireAuth();
            const u = db.usuarios.find(x => Number(x.id) === Number(uid));
            if (act === 'mi_perfil') return { perfil: u || sess.user, cambios: db.usuario_historial_cambios.filter(h => Number(h.usuario_id) === Number(uid)).slice(0, 20) };
            if (act === 'monitor') {
                const usrs = (await handleLocal('usuarios.php', 'GET', {}, {})).usuarios;
                return { usuarios: usrs, cambios: db.usuario_historial_cambios.slice(0, 40), server_time: nowIso() };
            }
            if (act === 'offline') { if (u) { u.en_linea = false; u.tienda_actual_id = null; await saveLocalDb(); } return { ok: true }; }
            if (act === 'tutorial_visto') {
                const pMode = b.portal === 'admin' ? 'admin' : 'empleado';
                if (u) { if (pMode === 'admin') u.tutorial_admin_visto = true; else u.tutorial_empleado_visto = true; }
                const em = (sess.user.email || '').toLowerCase();
                if (em && !db.tutorial_vistos_email.some(x => x.email === em && x.portal === pMode)) {
                    db.tutorial_vistos_email.push({ email: em, portal: pMode });
                }
                await saveLocalDb();
                return { saved: true };
            }
            if (act === 'perfil') {
                if (u) {
                    const oldA = u.apodo || u.nombre, oldU = u.username;
                    u.apodo = String(b.apodo || oldA).trim();
                    u.username = String(b.username || oldU).toLowerCase().replace(/[^a-z0-9._-]/g, '');
                    if (b.password && String(b.password).length >= 6) u.password_sha = await window.CryptoVault.sha256Hex(b.password);
                    if (u.apodo !== oldA) db.usuario_historial_cambios.unshift({ id: nextId(db), usuario_id: u.id, campo: 'apodo', valor_anterior: oldA, valor_nuevo: u.apodo, creado_en: nowIso() });
                    if (u.username !== oldU) db.usuario_historial_cambios.unshift({ id: nextId(db), usuario_id: u.id, campo: 'username', valor_anterior: oldU, valor_nuevo: u.username, creado_en: nowIso() });
                    sess.user = { ...sess.user, apodo: u.apodo, username: u.username };
                    setSession(sess);
                    await saveLocalDb();
                }
                return { user: sess.user };
            }
        }

        // --- REALTIME PULSE ---
        if (file === 'realtime.php') {
            if (!sess?.user) throw Object.assign(new Error('No auth'), { status: 401 });
            const c = getCfg(tid);
            const openS = db.caja_sesiones.find(x => Number(x.tienda_id) === tid && x.estado === 'ABIERTA');
            const notifs = db.notificaciones_sistema.filter(n => Number(n.tienda_id) === tid);
            const out = {
                store_blocked: false,
                ts: Math.floor(Date.now() / 1000),
                caja_abierta: Boolean(openS),
                yape_qr_url: c.yape_qr_url || '',
                nombre_bodega: c.nombre_bodega || '',
                moneda: c.moneda || 'PEN',
                simbolo_moneda: c.simbolo_moneda || 'S/',
                store_rev: `${db.ventas.length}|${db.productos.reduce((a, p) => a + Number(p.stock_actual || 0), 0)}|${openS?.id || 0}|${c.actualizado_en}`,
                online_count: db.usuarios.filter(u => u.en_linea).length,
                pending_requests: db.tienda_miembros.filter(m => m.estado === 'PENDIENTE').length,
                notif_max_id: notifs[0]?.id || 0,
                notif_unread: notifs.filter(n => !n.leida).length
            };
            if (q.with_stores) {
                const st = await handleLocal('tiendas.php', 'GET', {}, {});
                out.stores = (st.tiendas || []).map(s => ({ id: s.id, suspendida: s.suspendida, en_uso: s.en_uso, mi_estado: s.mi_estado, pendientes_count: s.pendientes_count }));
            }
            return out;
        }

        // --- HISTORIAL & RESET ---
        if (file === 'historial.php') {
            requireAdm();
            const targets = Array.isArray(b.targets) ? b.targets : [];
            if (targets.includes('ventas')) db.ventas = db.ventas.filter(v => Number(v.tienda_id) !== tid);
            if (targets.includes('kardex')) db.kardex_movimientos = db.kardex_movimientos.filter(k => Number(k.tienda_id) !== tid);
            if (targets.includes('caja')) db.caja_sesiones = db.caja_sesiones.filter(c => Number(c.tienda_id) !== tid || c.estado === 'ABIERTA');
            if (targets.includes('notificaciones')) db.notificaciones_sistema = db.notificaciones_sistema.filter(n => Number(n.tienda_id) !== tid);
            await saveLocalDb();
            return { message: 'Historiales seleccionados borrados.' };
        }
        if (file === 'reset_fabrica.php') {
            requireAdm();
            memDb = createEmptyLocalDb();
            await saveLocalDb();
            return { reset: true, message: 'Sistema restablecido limpio.' };
        }

        // --- LICENCIAS Y CLAVES TEMPORALES DE 5 MINUTOS (PROVEEDOR) ---
        if (file === 'licencias.php') {
            if (!Array.isArray(db.licencias_temporales)) db.licencias_temporales = [];
            const verifyProvPin = async (pin) => {
                const rawPin = String(pin || '').trim();
                const h = await window.CryptoVault.sha256Hex(rawPin);
                const ok = Boolean(db.proveedor_pin_sha) && db.proveedor_pin_sha === h;
                if (!ok) throw new Error('PIN de proveedor incorrecto.');
            };
            if (act === 'estado') {
                requireAuth();
                const u = db.usuarios.find(x => Number(x.id) === Number(uid));
                const active = Boolean(u?.licencia_activa);
                if (sess?.user) { sess.user.licencia_activa = active; setSession(sess); }
                return { licencia_activa: active, email: u?.email || '', activada_en: u?.licencia_activada_en || null };
            }
            if (act === 'activar') {
                requireAuth();
                const u = db.usuarios.find(x => Number(x.id) === Number(uid));
                if (!u) throw new Error('Usuario no encontrado.');
                if (u.licencia_activa) return { activada: true, message: 'Tu cuenta ya está activada de por vida.' };
                const code = String(b.clave || '').trim().toUpperCase();
                const nowMs = Date.now();
                const lic = db.licencias_temporales.find(l => l.activa && !l.usada_por && String(l.clave).toUpperCase() === code && Number(l.expira_ms) > nowMs);
                if (!lic) throw new Error('Clave inválida, ya usada o vencida (duran solo 5 minutos). Pide una nueva al proveedor.');
                lic.activa = false;
                lic.usada_por = u.id;
                lic.usada_email = u.email || u.username;
                lic.usada_en = nowIso();
                u.licencia_activa = true;
                u.licencia_activada_en = nowIso();
                u.licencia_clave_usada = lic.clave;
                sess.user.licencia_activa = true;
                setSession(sess);
                await saveLocalDb();
                return { activada: true, message: `¡Licencia activada de por vida para ${u.email || u.username}!` };
            }
            if (act === 'generar_clave') {
                await verifyProvPin(b.pin);
                const nowMs = Date.now();
                if (!b.forzar) {
                    const cur = db.licencias_temporales.find(l => l.activa && !l.usada_por && Number(l.expira_ms) > nowMs);
                    if (cur) {
                        return { clave: cur.clave, expira_en: cur.expira_en, segundos_restantes: Math.max(0, Math.floor((cur.expira_ms - nowMs) / 1000)) };
                    }
                }
                db.licencias_temporales.forEach(l => { if (!l.usada_por) l.activa = false; });
                const newKey = `ROPA-${genCode('', 4).slice(1)}-${genCode('', 4).slice(1)}`;
                const expMs = nowMs + 5 * 60 * 1000;
                const expIso = new Date(expMs).toISOString();
                db.licencias_temporales.unshift({ id: nextId(db), clave: newKey, expira_en: expIso, expira_ms: expMs, usada_por: null, usada_email: '', usada_en: null, activa: true, creado_en: nowIso() });
                if (db.licencias_temporales.length > 40) db.licencias_temporales.length = 40;
                await saveLocalDb();
                return { clave: newKey, expira_en: expIso, segundos_restantes: 300 };
            }
            if (act === 'listar') {
                await verifyProvPin(b.pin);
                return {
                    cuentas: db.usuarios.map(u => ({ id: u.id, nombre: u.nombre, email: u.email, username: u.username, rol: u.rol, licencia_activa: Boolean(u.licencia_activa), licencia_activada_en: u.licencia_activada_en, licencia_clave_usada: u.licencia_clave_usada || '' })),
                    historial_claves: db.licencias_temporales.slice(0, 25)
                };
            }
            if (act === 'toggle_usuario') {
                await verifyProvPin(b.pin);
                const u = db.usuarios.find(x => String(x.id) === String(b.user_id));
                if (!u) throw new Error('Cuenta no encontrada.');
                u.licencia_activa = Boolean(b.activar);
                u.licencia_activada_en = u.licencia_activa ? (u.licencia_activada_en || nowIso()) : null;
                if (sess?.user && String(sess.user.id) === String(u.id)) { sess.user.licencia_activa = u.licencia_activa; setSession(sess); }
                await saveLocalDb();
                return { ok: true, licencia_activa: u.licencia_activa };
            }
            if (act === 'cambiar_pin') {
                await verifyProvPin(b.pin_actual);
                const np = String(b.pin_nuevo || '').trim();
                if (np.length < 6) throw new Error('El nuevo PIN debe tener al menos 6 caracteres.');
                db.proveedor_pin_sha = await window.CryptoVault.sha256Hex(np);
                await saveLocalDb();
                return { ok: true, message: 'PIN de proveedor actualizado.' };
            }
        }

        // --- IA ENGINE (LOCAL NLU) ---
        if (file === 'ia.php') {
            requireAuth();
            const c = await decCfg(getCfg(tid));
            const t = db.tiendas.find(x => Number(x.id) === tid);
            const cajaRes = await handleLocal('caja.php', 'GET', {}, {});
            const clisDec = [];
            for (const cl of db.clientes_credito.filter(x => Number(x.tienda_id) === tid && x.activo)) clisDec.push(await decCli(cl));
            return window.IAEngine.answer(b, {
                user: sess.user, isAdmin: isAdm, tienda: t, ui: c,
                productos: db.productos.filter(p => Number(p.tienda_id) === tid),
                ventas: db.ventas.filter(v => Number(v.tienda_id) === tid),
                clientes: clisDec,
                cajaAbierta: cajaRes.caja_abierta,
                onlineUsers: db.usuarios.filter(u => u.en_linea)
            });
        }

        throw new Error('Ruta no soportada: ' + file);
    }

    // =========================================================================
    // B. SUPABASE CLOUD ENGINE (PostgreSQL + RLS + Google Auth + AES-256-GCM E2EE)
    // =========================================================================
    async function handleCloud(file, method, q, b) {
        const sb = getSb();
        let sess = getSession();
        const isPublicCall = file === 'camara_pos.php' || (file === 'licencias.php' && ['generar_clave','listar','toggle_usuario','cambiar_pin'].includes(q.action || ''));
        if (!isPublicCall) {
            const { data: { session: liveAuth } } = await sb.auth.getSession();
            if (!liveAuth?.user) {
                setSession(null);
                throw Object.assign(new Error('Tu sesión de Google expiró. Vuelve a iniciar sesión.'), { status: 401 });
            }
            if (!sess?.user || String(sess.user.id) !== String(liveAuth.user.id)) {
                sess = await syncSupabaseSession(sess?.portal || null);
            }
        }
        const uid = sess?.user?.id;
        const isAdm = sess?.portal === 'admin' && sess?.user?.rol === 'ADMIN';
        const tid = Number(sess?.tiendaId || q.t || b.t || 0);
        const act = q.action || '';
        const assertOk = ({ data, error }) => { if (error) throw new Error(error.message); return data; };
        const decCli = async (cl) => window.CryptoVault.decryptObjectFields(cl.tienda_id || tid, cl, E2EE_CLIENTE_FIELDS);
        const decCfg = async (c) => window.CryptoVault.decryptObjectFields(c.id || tid, c, E2EE_STORE_FIELDS);

        if (file === 'auth.php') {
            if (act === 'login') return loginLocalPassword(b.username, b.password, b.portal || 'admin');
            if (act === 'logout') return { logged_out: true, redirect: await logout() };
            if (act === 'update_account') {
                const newUser = String(b.username || sess.user.username).toLowerCase().replace(/[^a-z0-9._-]/g, '');
                const newNom = String(b.nombre || sess.user.nombre).trim();
                assertOk(await sb.from('profiles').update({ username: newUser, nombre: newNom, apodo: newNom }).eq('id', uid));
                if (b.new_password && String(b.new_password).length >= 6) {
                    assertOk(await sb.auth.updateUser({ password: b.new_password }));
                }
                sess.user = { ...sess.user, username: newUser, nombre: newNom, apodo: newNom };
                setSession(sess);
                return { user: sess.user, message: 'Cuenta actualizada (Gmail bloqueado).' };
            }
        }

        if (file === 'tiendas.php') {
            if (!uid) throw Object.assign(new Error('No autenticado'), { status: 401 });
            if (method === 'GET' && !act) {
                let rows = [];
                if (isAdm) {
                    rows = assertOk(await sb.from('tiendas').select('*').eq('creado_por', uid).eq('activo', true).order('id'));
                } else {
                    const mems = assertOk(await sb.from('tienda_miembros').select('estado, creado_en, tiendas(*)').eq('usuario_id', uid).in('estado', ['APROBADO', 'PENDIENTE']));
                    rows = mems.filter(m => m.tiendas && m.tiendas.activo).map(m => ({ ...m.tiendas, mi_estado: m.estado, unido_en: m.creado_en }));
                }
                const ids = rows.map(r => r.id);
                const cfgs = ids.length ? assertOk(await sb.from('configuracion_sistema').select('*').in('id', ids)) : [];
                const memAll = (isAdm && ids.length) ? assertOk(await sb.from('tienda_miembros').select('tienda_id, estado').in('tienda_id', ids)) : [];
                let licMap = {};
                if (ids.length) {
                    const lmRes = await sb.rpc('rpc_licencias_tiendas', { p_tids: ids });
                    if (!lmRes.error && lmRes.data) licMap = lmRes.data;
                }
                const out = [];
                let totPend = 0;
                for (const t of rows) {
                    const c = await decCfg(cfgs.find(x => x.id === t.id) || { id: t.id });
                    const td = await window.CryptoVault.decryptObjectFields(t.id, t, E2EE_STORE_FIELDS);
                    const pends = memAll.filter(m => m.tienda_id === t.id && m.estado === 'PENDIENTE').length;
                    const memsC = memAll.filter(m => m.tienda_id === t.id && m.estado === 'APROBADO').length;
                    const lInfo = licMap[String(t.id)] || {};
                    totPend += pends;
                    out.push({
                        ...td, password_hash: undefined,
                        tiene_password: Boolean(lInfo.tiene_password || (String(t.password_hash || '').trim().length >= 4)),
                        licencia_vigente: typeof lInfo.licencia_vigente === 'boolean' ? lInfo.licencia_vigente : Boolean(sess.user?.licencia_activa),
                        dias_restantes: Number(lInfo.dias_restantes || 0),
                        licencia_vence_en: lInfo.licencia_vence_en || null,
                        lema: c.lema || '', moneda: c.moneda || 'PEN', simbolo_moneda: c.simbolo_moneda || 'S/',
                        modo_tema: c.modo_tema || 'dark', color_primario: c.color_primario || '#f43f5e',
                        logo_url: c.logo_url || '', yape_qr_url: c.yape_qr_url || '',
                        total_productos: 0, total_ventas: 0, pendientes_count: pends, miembros_count: memsC, usuarios_activos: [], en_uso: false
                    });
                }
                return { tiendas: out, tienda_actual_id: sess.tiendaId || null, total_pendientes: totPend };
            }
            if (method === 'GET' && act === 'solicitudes') {
                const own = assertOk(await sb.from('tiendas').select('id, nombre, codigo_acceso, requiere_aprobacion').eq('creado_por', uid).eq('activo', true));
                const ids = q.tienda_id ? own.filter(x => Number(x.id) === Number(q.tienda_id)).map(x => x.id) : own.map(x => x.id);
                const list = ids.length ? assertOk(await sb.from('tienda_miembros').select('id, tienda_id, usuario_id, estado, creado_en, profiles(nombre, email, google_foto)').in('tienda_id', ids).in('estado', ['PENDIENTE', 'APROBADO'])) : [];
                const mapped = list.map(m => ({
                    id: m.id, tienda_id: m.tienda_id, tienda_nombre: (own.find(o => o.id === m.tienda_id) || {}).nombre || '',
                    usuario_id: m.usuario_id, estado: m.estado, creado_en: m.creado_en,
                    google_nombre: m.profiles?.nombre || 'Google User', google_email: m.profiles?.email || '', google_foto: m.profiles?.google_foto || ''
                }));
                const tMeta = q.tienda_id ? own.find(o => Number(o.id) === Number(q.tienda_id)) : null;
                return { tienda: tMeta || null, pendientes: mapped.filter(x => x.estado === 'PENDIENTE'), aprobados: mapped.filter(x => x.estado === 'APROBADO'), total_pendientes: mapped.filter(x => x.estado === 'PENDIENTE').length };
            }
            if (method === 'POST' && act === 'unirse') {
                return assertOk(await sb.rpc('rpc_join_store_by_code', { p_code: String(b.codigo_acceso || '').trim() }));
            }
            if (method === 'POST' && act === 'responder_solicitud') {
                const dec = String(b.decision || '').toUpperCase();
                if (dec === 'APROBADO') assertOk(await sb.from('tienda_miembros').update({ estado: 'APROBADO' }).eq('id', b.id));
                else assertOk(await sb.from('tienda_miembros').delete().eq('id', b.id));
                return { ok: true, message: dec === 'APROBADO' ? 'Acceso aprobado.' : 'Acceso removido.' };
            }
            if (method === 'POST' && act === 'salir_tienda_vendedor') {
                assertOk(await sb.from('tienda_miembros').delete().eq('tienda_id', b.id).eq('usuario_id', uid));
                return { removed: true };
            }
            if (method === 'POST' && act === 'toggle_aprobacion') {
                assertOk(await sb.from('tiendas').update({ requiere_aprobacion: Boolean(b.requiere_aprobacion) }).eq('id', b.tienda_id || tid));
                return { requiere_aprobacion: Boolean(b.requiere_aprobacion), message: 'Ajuste guardado.' };
            }
            if (method === 'POST' && act === 'regenerar_codigo') {
                const newCode = genCode('ROP', 6);
                assertOk(await sb.from('tiendas').update({ codigo_acceso: newCode }).eq('id', b.tienda_id || tid));
                return { codigo_acceso: newCode, message: 'Nuevo ID: ' + newCode };
            }
            if (method === 'POST' && act === 'seleccionar') {
                const targetId = Number(b.id);
                const chk = assertOk(await sb.rpc('rpc_estado_acceso_tienda', { p_tienda_id: targetId }));
                if (!chk?.permitido) {
                    throw new Error(chk?.motivo || 'No puedes ingresar: la licencia está vencida o revocada.');
                }
                if (isAdm) {
                    if (!chk?.tiene_password) {
                        throw new Error('Esta tienda aún no tiene contraseña. Configura una contraseña primero.');
                    }
                    const rawP = String(b.password || '').trim();
                    if (!rawP) throw new Error('Ingresa la contraseña de la tienda para entrar.');
                    const pHash = await window.CryptoVault.sha256Hex(rawP);
                    assertOk(await sb.rpc('rpc_verificar_password_tienda', { p_tienda_id: targetId, p_password_hash: pHash }));
                    sessionStorage.setItem('af_store_unlocked_' + targetId, '1');
                }
                sess.tiendaId = targetId;
                setSession(sess);
                await sb.from('profiles').update({ en_linea: true, tienda_actual_id: targetId, ultimo_latido: new Date().toISOString() }).eq('id', uid);
                return { redirect: isAdm ? 'index_admin.html' : 'index_empleado.html' };
            }
            if (method === 'POST' && act === 'suspender') {
                assertOk(await sb.from('tiendas').update({ suspendida: Boolean(b.suspendida) }).eq('id', b.id));
                return { id: b.id, suspendida: Boolean(b.suspendida), message: b.suspendida ? 'Suspendida.' : 'Reactivada.' };
            }
            if (method === 'POST' && !act) {
                const rawPass = String(b.password || '').trim();
                if (rawPass.length < 4) {
                    throw new Error('Debes ingresar una contraseña obligatoria (mínimo 4 caracteres) para crear la tienda.');
                }
                const passHash = await window.CryptoVault.sha256Hex(rawPass);
                const mon = CURRENCY_MAP[b.moneda] ? b.moneda : 'PEN';
                const sym = CURRENCY_MAP[mon];
                const newT = assertOk(await sb.rpc('rpc_crear_tienda', {
                    p_nombre: String(b.nombre || '').trim(),
                    p_password_hash: passHash,
                    p_moneda: mon,
                    p_simbolo: sym,
                    p_color: b.color_primario || '#f43f5e',
                    p_requiere_aprobacion: Boolean(b.requiere_aprobacion),
                    p_codigo_acceso: genCode('ROP', 6),
                    p_camara_token: genCode('CAM', 10),
                    p_lema: b.lema || 'MODA, TALLAS Y CONTROL DE VENTAS',
                    p_modo_tema: b.modo_tema || 'dark',
                    p_alerta_stock_minimo: Number(b.alerta_stock_minimo ?? 3)
                }));
                const encStore = await window.CryptoVault.encryptObjectFields(newT.id, { ruc: b.ruc || '', direccion: b.direccion || '', telefono: b.telefono || '' }, E2EE_STORE_FIELDS);
                const logoUrl = b.logo_base64 ? await uploadImageToStorage(sb, b.logo_base64, `tienda_${newT.id}`, 'logo') : '';
                const yapeUrl = b.yape_qr_base64 ? await uploadImageToStorage(sb, b.yape_qr_base64, `tienda_${newT.id}`, 'yape') : '';
                await sb.from('tiendas').update(encStore).eq('id', newT.id);
                await sb.from('configuracion_sistema').update({
                    ...encStore,
                    ...(logoUrl ? { logo_url: logoUrl } : {}),
                    ...(yapeUrl ? { yape_qr_url: yapeUrl } : {})
                }).eq('id', newT.id);
                if (b.auto_select) { sess.tiendaId = newT.id; setSession(sess); }
                return { tienda: newT, redirect: 'index_admin.html' };
            }
            if (method === 'PUT') {
                const mon = CURRENCY_MAP[b.moneda] ? b.moneda : 'PEN';
                const encStore = await window.CryptoVault.encryptObjectFields(b.id, { ruc: b.ruc || '', direccion: b.direccion || '', telefono: b.telefono || '' }, E2EE_STORE_FIELDS);
                const tPatch = { nombre: b.nombre, ...encStore, requiere_aprobacion: Boolean(b.requiere_aprobacion) };
                if (b.password && String(b.password).trim().length > 0) {
                    if (String(b.password).trim().length < 4) throw new Error('La nueva contraseña debe tener al menos 4 caracteres.');
                    tPatch.password_hash = await window.CryptoVault.sha256Hex(String(b.password).trim());
                }
                assertOk(await sb.from('tiendas').update(tPatch).eq('id', b.id));
                const cfgPatch = { nombre_bodega: b.nombre, ...encStore, lema: b.lema, moneda: mon, simbolo_moneda: CURRENCY_MAP[mon], modo_tema: b.modo_tema, color_primario: b.color_primario, alerta_stock_minimo: Number(b.alerta_stock_minimo ?? 3), actualizado_en: new Date().toISOString() };
                if (b.logo_base64) cfgPatch.logo_url = await uploadImageToStorage(sb, b.logo_base64, `tienda_${b.id}`, 'logo');
                if (b.yape_qr_base64) cfgPatch.yape_qr_url = await uploadImageToStorage(sb, b.yape_qr_base64, `tienda_${b.id}`, 'yape');
                else if (b.remove_yape_qr) cfgPatch.yape_qr_url = '';
                assertOk(await sb.from('configuracion_sistema').update(cfgPatch).eq('id', b.id));
                return { tienda: { id: b.id, nombre: b.nombre } };
            }
            if (method === 'DELETE') {
                assertOk(await sb.from('tiendas').update({ activo: false }).eq('id', q.id || b.id));
                return { deleted: true };
            }
        }

        if (file === 'personalizacion.php') {
            if (method === 'GET') {
                const c = assertOk(await sb.from('configuracion_sistema').select('*').eq('id', tid).maybeSingle()) || { id: tid };
                return { config: await decCfg(c) };
            }
            if (act === 'modulos') {
                assertOk(await sb.from('configuracion_sistema').update({ modulos_visibles: b.modulos_visibles }).eq('id', tid));
                return { modulos_visibles: b.modulos_visibles };
            }
            if (act === 'integraciones') {
                assertOk(await sb.from('configuracion_sistema').update({ ia_config: b.ia_config }).eq('id', tid));
                const c = assertOk(await sb.from('configuracion_sistema').select('*').eq('id', tid).single());
                return { config: await decCfg(c) };
            }
            const mon = CURRENCY_MAP[b.moneda] ? b.moneda : 'PEN';
            const encStore = await window.CryptoVault.encryptObjectFields(tid, { ruc: b.ruc || '', direccion: b.direccion || '', telefono: b.telefono || '' }, E2EE_STORE_FIELDS);
            const patch = {
                nombre_bodega: b.nombre_bodega, ...encStore, lema: b.lema, moneda: mon, simbolo_moneda: CURRENCY_MAP[mon],
                modo_tema: b.modo_tema, densidad_ui: b.densidad_ui, patron_fondo: b.patron_fondo,
                grid_visible: b.patron_fondo !== 'ninguno', color_primario: b.color_primario, color_secundario: b.color_secundario,
                color_fondo: b.color_fondo, color_panel: b.color_panel, color_texto: b.color_texto, actualizado_en: new Date().toISOString()
            };
            if (b.logo_base64) patch.logo_url = await uploadImageToStorage(sb, b.logo_base64, `tienda_${tid}`, 'logo');
            if (b.yape_qr_base64) patch.yape_qr_url = await uploadImageToStorage(sb, b.yape_qr_base64, `tienda_${tid}`, 'yape');
            else if (b.remove_yape_qr) patch.yape_qr_url = '';
            assertOk(await sb.from('configuracion_sistema').update(patch).eq('id', tid));
            const tiendaPatch = { nombre: b.nombre_bodega, ...encStore };
            if (b.store_password && String(b.store_password).trim().length >= 4) {
                tiendaPatch.password_hash = await window.CryptoVault.sha256Hex(String(b.store_password).trim());
            }
            await sb.from('tiendas').update(tiendaPatch).eq('id', tid);
            const c = assertOk(await sb.from('configuracion_sistema').select('*').eq('id', tid).single());
            return { config: await decCfg(c) };
        }

        if (file === 'categorias.php') {
            if (method === 'GET') return { categorias: assertOk(await sb.from('categorias').select('*').eq('tienda_id', tid).eq('activo', true).order('nombre')) };
            if (method === 'POST') return { categoria: assertOk(await sb.from('categorias').insert({ tienda_id: tid, nombre: b.nombre, descripcion: b.descripcion || '', color_hex: b.color_hex || '#f43f5e' }).select().single()) };
            if (method === 'PUT') return { categoria: assertOk(await sb.from('categorias').update({ nombre: b.nombre, descripcion: b.descripcion || '', color_hex: b.color_hex || '#f43f5e' }).eq('id', b.id).select().single()) };
            if (method === 'DELETE') { assertOk(await sb.from('categorias').update({ activo: false }).eq('id', q.id || b.id)); return { deleted: true }; }
        }

        if (file === 'productos.php') {
            if (method === 'GET') {
                const rows = assertOk(await sb.from('productos').select('*, categorias(id, nombre, color_hex)').eq('tienda_id', tid).order('nombre'));
                if (q.mode === 'inventario') {
                    return {
                        inventario: rows.filter(p => p.activo).map(p => {
                            const pc = Number(p.precio_compra || 0), pv = Number(p.precio_venta || 0), st = Number(p.stock_actual || 0);
                            return { ...p, categoria: p.categorias?.nombre || 'General', margen_porcentaje: pv > 0 ? +(((pv - pc) / pv) * 100).toFixed(2) : 0, valor_inventario_costo: +(st * pc).toFixed(2), valor_inventario_venta: +(st * pv).toFixed(2), estado_vencimiento: 'OPTIMO', estado_stock: st <= 0 ? 'SIN_STOCK' : (st <= Number(p.stock_minimo || 3) ? 'STOCK_BAJO' : 'NORMAL') };
                        })
                    };
                }
                return { productos: rows };
            }
            if (method === 'POST') {
                const qr = String(b.qr_code || b.codigo_barras || '').trim() || String(Math.floor(100000 + Math.random() * 900000));
                const stIni = Math.max(0, Number(b.stock_inicial || 0));
                const np = assertOk(await sb.from('productos').insert({
                    tienda_id: tid, codigo_barras: qr, qr_code: qr, nombre: b.nombre, categoria_id: b.categoria_id || null,
                    talla: b.talla || 'Única', color: b.color || '', marca: b.marca || '', unidad_medida: b.unidad_medida || 'PRENDA',
                    precio_compra: Number(b.precio_compra || 0), precio_venta: Number(b.precio_venta || 0),
                    stock_actual: stIni, stock_minimo: Number(b.stock_minimo ?? 3), foto_url: b.foto_base64 ? await uploadImageToStorage(sb, b.foto_base64, `tienda_${tid}/prendas`, 'prenda') : ''
                }).select().single());
                return { producto: np };
            }
            if (method === 'PUT') {
                const patch = {
                    nombre: b.nombre, categoria_id: b.categoria_id || null, qr_code: b.qr_code, codigo_barras: b.codigo_barras || b.qr_code,
                    talla: b.talla || 'Única', color: b.color || '', marca: b.marca || '', unidad_medida: b.unidad_medida || 'PRENDA',
                    precio_compra: Number(b.precio_compra || 0), precio_venta: Number(b.precio_venta || 0),
                    stock_minimo: Number(b.stock_minimo ?? 3), activo: b.activo !== undefined ? Boolean(b.activo) : true, actualizado_en: new Date().toISOString()
                };
                if (isAdm && b.stock_actual !== undefined) patch.stock_actual = Number(b.stock_actual);
                if (b.foto_base64) patch.foto_url = await uploadImageToStorage(sb, b.foto_base64, `tienda_${tid}/prendas`, 'prenda');
                return { producto: assertOk(await sb.from('productos').update(patch).eq('id', b.id).select().single()) };
            }
            if (method === 'DELETE') { assertOk(await sb.from('productos').update({ activo: false }).eq('id', q.id || b.id)); return { deleted: true }; }
        }

        if (file === 'lotes.php') {
            if (method === 'GET') return { lotes: assertOk(await sb.from('lotes').select('*, productos(id, nombre, codigo_barras, unidad_medida)').eq('tienda_id', tid).order('id', { ascending: false })) };
            if (method === 'POST') {
                const prod = assertOk(await sb.from('productos').select('*').eq('id', b.producto_id).single());
                const cant = Number(b.cantidad || 0);
                const newSt = +(Number(prod.stock_actual || 0) + cant).toFixed(3);
                const l = assertOk(await sb.from('lotes').insert({ tienda_id: tid, producto_id: prod.id, codigo_lote: b.codigo_lote || genCode('COL', 4), cantidad_inicial: cant, cantidad_actual: cant, costo_unitario: Number(b.costo_unitario || prod.precio_compra || 0), proveedor: b.proveedor || '' }).select().single());
                await sb.from('productos').update({ stock_actual: newSt, precio_compra: Number(b.costo_unitario || prod.precio_compra || 0), actualizado_en: new Date().toISOString() }).eq('id', prod.id);
                await sb.from('kardex_movimientos').insert({ tienda_id: tid, producto_id: prod.id, lote_id: l.id, tipo_movimiento: 'ENTRADA_COMPRA', cantidad: cant, costo_unitario: Number(b.costo_unitario || prod.precio_compra || 0), stock_anterior: prod.stock_actual, stock_posterior: newSt, motivo: 'Ingreso stock', usuario_id: uid });
                return { lote_id: l.id, stock_actual: newSt };
            }
            if (method === 'DELETE') { assertOk(await sb.from('lotes').delete().eq('id', q.id || b.id)); return { deleted: true }; }
        }

        if (file === 'kardex.php') {
            if (method === 'GET') return { movimientos: assertOk(await sb.from('kardex_movimientos').select('*, productos(nombre)').eq('tienda_id', tid).order('id', { ascending: false }).limit(150)) };
            if (method === 'DELETE') { assertOk(await sb.from('kardex_movimientos').delete().eq('id', q.id || b.id)); return { deleted: true }; }
        }

        if (file === 'clientes.php') {
            if (method === 'GET') {
                if (act === 'historial') {
                    const cl = assertOk(await sb.from('clientes_credito').select('*').eq('id', q.id).maybeSingle());
                    const vts = assertOk(await sb.from('ventas').select('*').eq('cliente_credito_id', q.id).eq('tipo_pago', 'FIADO'));
                    const abs = assertOk(await sb.from('abonos_credito').select('*').eq('cliente_credito_id', q.id));
                    return { cliente: cl ? await decCli(cl) : null, ventas_fiado: vts, abonos: abs };
                }
                const rows = assertOk(await sb.from('clientes_credito').select('*').eq('tienda_id', tid).eq('activo', true).order('id', { ascending: false }));
                return { clientes: await Promise.all(rows.map(decCli)) };
            }
            if (method === 'POST' && act === 'abono') {
                const cl = assertOk(await sb.from('clientes_credito').select('*').eq('id', b.cliente_credito_id).single());
                const monto = Math.min(Number(cl.deuda_actual || 0), Number(b.monto_abono || 0));
                const nextD = +(Number(cl.deuda_actual || 0) - monto).toFixed(2);
                const openS = assertOk(await sb.from('caja_sesiones').select('id').eq('tienda_id', tid).eq('estado', 'ABIERTA').maybeSingle());
                await sb.from('clientes_credito').update({ deuda_actual: nextD }).eq('id', cl.id);
                await sb.from('abonos_credito').insert({ tienda_id: tid, cliente_credito_id: cl.id, caja_sesion_id: openS?.id || null, usuario_id: uid, monto_abono: monto, metodo_pago: b.metodo_pago || 'EFECTIVO', saldo_anterior: cl.deuda_actual, saldo_posterior: nextD, observaciones: await window.CryptoVault.encryptField(tid, b.observaciones || '') });
                return { deuda_actual: nextD };
            }
            if (method === 'POST') {
                const enc = await window.CryptoVault.encryptObjectFields(tid, { nombre_completo: b.nombre_completo, telefono: b.telefono || '', documento_identidad: b.documento_identidad || '', direccion: b.direccion || '', notas: b.notas || '' }, E2EE_CLIENTE_FIELDS);
                const nc = assertOk(await sb.rpc('rpc_crear_cliente', {
                    p_tienda_id: tid,
                    p_codigo_cliente: genCode('CLI', 4),
                    p_nombre_completo: enc.nombre_completo || '',
                    p_telefono: enc.telefono || '',
                    p_documento_identidad: enc.documento_identidad || '',
                    p_direccion: enc.direccion || '',
                    p_notas: enc.notas || '',
                    p_limite_credito: Number(b.limite_credito ?? 500)
                }));
                return { cliente: await decCli(nc) };
            }
            if (method === 'PUT') {
                const enc = await window.CryptoVault.encryptObjectFields(tid, { nombre_completo: b.nombre_completo, telefono: b.telefono || '', documento_identidad: b.documento_identidad || '', direccion: b.direccion || '', notas: b.notas || '' }, E2EE_CLIENTE_FIELDS);
                const uc = assertOk(await sb.from('clientes_credito').update({ ...enc, limite_credito: Number(b.limite_credito || 500) }).eq('id', b.id).select().single());
                return { cliente: await decCli(uc) };
            }
            if (method === 'DELETE') { assertOk(await sb.from('clientes_credito').update({ activo: false }).eq('id', q.id || b.id)); return { deleted: true }; }
        }

        if (file === 'caja.php') {
            const openS = assertOk(await sb.from('caja_sesiones').select('*').eq('tienda_id', tid).eq('estado', 'ABIERTA').order('id', { ascending: false }).limit(1).maybeSingle());
            const buildRes = async (s) => {
                const vts = assertOk(await sb.from('ventas').select('*, venta_pagos(*)').eq('caja_sesion_id', s.id).eq('estado', 'COMPLETADA'));
                let vEf = 0, vDig = 0, vCred = 0, cogs = 0, gan = 0;
                for (const v of vts) {
                    cogs += Number(v.costo_total_venta || 0); gan += Number(v.ganancia_venta || 0);
                    if (v.tipo_pago === 'FIADO') vCred += Number(v.total || 0);
                    else if (v.tipo_pago === 'MIXTO' && v.venta_pagos?.length) {
                        for (const p of v.venta_pagos) { if (p.metodo === 'EFECTIVO') vEf += Number(p.monto); else vDig += Number(p.monto); }
                    } else if (v.tipo_pago === 'EFECTIVO') vEf += Number(v.total || 0);
                    else vDig += Number(v.total || 0);
                }
                const abs = assertOk(await sb.from('abonos_credito').select('*').eq('caja_sesion_id', s.id));
                const abEf = abs.filter(a => a.metodo_pago === 'EFECTIVO').reduce((a, x) => a + Number(x.monto_abono), 0);
                const abDig = abs.filter(a => a.metodo_pago !== 'EFECTIVO').reduce((a, x) => a + Number(x.monto_abono), 0);
                const movs = assertOk(await sb.from('caja_movimientos_extra').select('*').eq('caja_sesion_id', s.id).order('id', { ascending: false }));
                const decMovs = await Promise.all(movs.map(async m => ({ ...m, concepto: await window.CryptoVault.decryptField(tid, m.concepto) })));
                const ingEx = movs.filter(m => m.tipo === 'INGRESO').reduce((a, x) => a + Number(x.monto), 0);
                const egrEx = movs.filter(m => m.tipo === 'EGRESO').reduce((a, x) => a + Number(x.monto), 0);
                const vTot = +(vEf + vDig + vCred).toFixed(2);
                const esp = +(Number(s.monto_apertura || 0) + vEf + abEf + ingEx - egrEx).toFixed(2);
                return {
                    resumen: { num_ventas: vts.length, monto_apertura: Number(s.monto_apertura || 0), ventas_efectivo: +vEf.toFixed(2), ventas_digital: +vDig.toFixed(2), ventas_credito: +vCred.toFixed(2), ventas_totales: vTot, costo_mercaderia: +cogs.toFixed(2), ganancia_dia: +gan.toFixed(2), margen_dia: vTot > 0 ? +((gan / vTot) * 100).toFixed(1) : 0, abonos_efectivo: +abEf.toFixed(2), abonos_digital: +abDig.toFixed(2), ingresos_extra: +ingEx.toFixed(2), egresos_extra: +egrEx.toFixed(2), monto_esperado_efectivo: esp },
                    movimientos_extra: decMovs
                };
            };
            if (method === 'GET') {
                const hist = assertOk(await sb.from('caja_sesiones').select('*').eq('tienda_id', tid).eq('estado', 'CERRADA').order('id', { ascending: false }).limit(30));
                if (!openS) return { caja_abierta: null, historial: hist };
                const br = await buildRes(openS);
                return { caja_abierta: { sesion: openS, resumen: br.resumen, movimientos_extra: br.movimientos_extra }, historial: hist };
            }
            if (act === 'abrir') {
                if (openS) throw new Error('Ya hay una caja abierta.');
                const ns = assertOk(await sb.from('caja_sesiones').insert({ tienda_id: tid, usuario_apertura_id: uid, monto_apertura: Number(b.monto_apertura || 0), observaciones_apertura: await window.CryptoVault.encryptField(tid, b.observaciones || '') }).select().single());
                return { sesion: ns };
            }
            if (act === 'movimiento') {
                if (!openS) throw new Error('Abre la caja primero.');
                return { movimiento: assertOk(await sb.from('caja_movimientos_extra').insert({ caja_sesion_id: openS.id, tienda_id: tid, usuario_id: uid, tipo: b.tipo === 'INGRESO' ? 'INGRESO' : 'EGRESO', monto: Number(b.monto || 0), concepto: await window.CryptoVault.encryptField(tid, b.concepto || '') }).select().single()) };
            }
            if (act === 'delete_movimiento') { assertOk(await sb.from('caja_movimientos_extra').delete().eq('id', q.id || b.id)); return { deleted: true }; }
            if (act === 'cerrar') {
                if (!openS) throw new Error('No hay caja abierta.');
                const { resumen: r } = await buildRes(openS);
                const decl = Number(b.monto_cierre_declarado ?? r.monto_esperado_efectivo);
                return { cierre: assertOk(await sb.from('caja_sesiones').update({ usuario_cierre_id: uid, fecha_cierre: new Date().toISOString(), estado: 'CERRADA', monto_esperado_efectivo: r.monto_esperado_efectivo, monto_cierre_declarado: decl, diferencia_caja: +(decl - r.monto_esperado_efectivo).toFixed(2), total_ventas_efectivo: r.ventas_efectivo, total_ventas_digital: r.ventas_digital, total_ventas_credito: r.ventas_credito, total_costo_vendido: r.costo_mercaderia, ganancia_bruta_dia: r.ganancia_dia, observaciones_cierre: await window.CryptoVault.encryptField(tid, b.observaciones || '') }).eq('id', openS.id).select().single()) };
            }
        }

        if (file === 'ventas.php') {
            if (method === 'GET') {
                if (q.id) {
                    const v = assertOk(await sb.from('ventas').select('*, venta_detalles(*, productos(nombre, talla, color)), venta_pagos(*), clientes_credito(*), profiles:usuario_id(nombre, apodo)').eq('id', q.id).single());
                    return { venta: { ...v, pagos: v.venta_pagos || [], usuarios: v.profiles || {}, clientes_credito: v.clientes_credito ? await decCli(v.clientes_credito) : null } };
                }
                let qr = sb.from('ventas').select('*, venta_detalles(*, productos(nombre, talla, color)), venta_pagos(*)').eq('tienda_id', tid).order('id', { ascending: false }).limit(200);
                const rows = assertOk(await qr);
                let out = rows.map(v => ({ ...v, pagos: v.venta_pagos || [] }));
                if (q.desde) out = out.filter(v => String(v.creado_en).slice(0, 10) >= q.desde);
                if (q.hasta) out = out.filter(v => String(v.creado_en).slice(0, 10) <= q.hasta);
                return { ventas: out };
            }
            if ((method === 'POST' || method === 'PUT') && act === 'anular') {
                assertOk(await sb.from('ventas').update({ estado: 'ANULADA' }).eq('id', b.venta_id || b.id));
                return { anulada: true };
            }
            if (method === 'POST') {
                const openS = assertOk(await sb.from('caja_sesiones').select('id').eq('tienda_id', tid).eq('estado', 'ABIERTA').maybeSingle());
                if (!openS) throw new Error('Abre la Caja del día antes de cobrar.');
                const items = Array.isArray(b.items) ? b.items : [];
                if (!items.length) throw new Error('Agrega al menos una prenda.');
                const prods = assertOk(await sb.from('productos').select('*').in('id', items.map(i => i.producto_id)));
                let sub = 0, cogs = 0;
                const detRows = [];
                for (const it of items) {
                    const p = prods.find(x => Number(x.id) === Number(it.producto_id));
                    if (!p) throw new Error('Prenda no encontrada.');
                    const qty = Number(it.cantidad || 1);
                    if (qty > Number(p.stock_actual || 0)) throw new Error(`Stock insuficiente para ${p.nombre}.`);
                    const s = +(qty * Number(p.precio_venta)).toFixed(2);
                    sub += s; cogs += +(qty * Number(p.precio_compra)).toFixed(2);
                    detRows.push({ producto_id: p.id, cantidad: qty, precio_unitario: Number(p.precio_venta), costo_unitario: Number(p.precio_compra), subtotal: s, _newStock: +(Number(p.stock_actual) - qty).toFixed(3), _oldStock: Number(p.stock_actual) });
                }
                const desc = Math.min(sub, Math.max(0, Number(b.descuento || 0)));
                const total = +(sub - desc).toFixed(2);
                const cod = 'VTA-' + nowIso().slice(2, 10).replace(/-/g, '') + '-' + Math.floor(1000 + Math.random() * 9000);
                const nv = assertOk(await sb.from('ventas').insert({
                    tienda_id: tid, codigo_venta: cod, caja_sesion_id: openS.id, usuario_id: uid,
                    cliente_credito_id: b.cliente_credito_id || null, tipo_pago: b.tipo_pago || 'EFECTIVO',
                    subtotal: +sub.toFixed(2), descuento: +desc.toFixed(2), total,
                    costo_total_venta: +cogs.toFixed(2), ganancia_venta: +(total - cogs).toFixed(2),
                    monto_recibido: Number(b.monto_recibido || total), vuelto: Math.max(0, +(Number(b.monto_recibido || total) - total).toFixed(2))
                }).select().single());
                await sb.from('venta_detalles').insert(detRows.map(d => ({ venta_id: nv.id, producto_id: d.producto_id, cantidad: d.cantidad, precio_unitario: d.precio_unitario, costo_unitario: d.costo_unitario, subtotal: d.subtotal })));
                const pagos = Array.isArray(b.pagos) && b.pagos.length ? b.pagos : (nv.tipo_pago !== 'FIADO' ? [{ metodo: nv.tipo_pago, monto: total }] : []);
                if (pagos.length) await sb.from('venta_pagos').insert(pagos.map(p => ({ venta_id: nv.id, metodo: p.metodo, monto: Number(p.monto) })));
                for (const d of detRows) {
                    await sb.from('productos').update({ stock_actual: d._newStock, actualizado_en: new Date().toISOString() }).eq('id', d.producto_id);
                    await sb.from('kardex_movimientos').insert({ tienda_id: tid, producto_id: d.producto_id, tipo_movimiento: 'SALIDA_VENTA', cantidad: -d.cantidad, costo_unitario: d.costo_unitario, stock_anterior: d._oldStock, stock_posterior: d._newStock, motivo: 'Venta ' + cod, usuario_id: uid });
                }
                if (nv.tipo_pago === 'FIADO' && nv.cliente_credito_id) {
                    const cl = assertOk(await sb.from('clientes_credito').select('deuda_actual').eq('id', nv.cliente_credito_id).single());
                    await sb.from('clientes_credito').update({ deuda_actual: +(Number(cl.deuda_actual || 0) + total).toFixed(2) }).eq('id', nv.cliente_credito_id);
                }
                return { venta_id: nv.id, codigo_venta: cod, total };
            }
        }

        if (file === 'dashboard.php') {
            const vRes = await handleCloud('ventas.php', 'GET', {}, {});
            const pRes = await handleCloud('productos.php', 'GET', {}, {});
            const cRes = await handleCloud('clientes.php', 'GET', {}, {});
            const today = new Date().toISOString().slice(0, 10);
            const byDay = new Map();
            for (const v of (vRes.ventas || []).filter(x => x.estado === 'COMPLETADA')) {
                const f = String(v.creado_en).slice(0, 10);
                const cur = byDay.get(f) || { fecha: f, num_transacciones: 0, ventas_totales: 0, costo_mercaderia: 0, ganancia_neta: 0, ventas_efectivo: 0, ventas_digital: 0, ventas_fiado: 0 };
                cur.num_transacciones++; cur.ventas_totales += Number(v.total || 0); cur.costo_mercaderia += Number(v.costo_total_venta || 0); cur.ganancia_neta += Number(v.ganancia_venta || 0);
                if (v.tipo_pago === 'FIADO') cur.ventas_fiado += Number(v.total || 0);
                else if (v.tipo_pago === 'EFECTIVO') cur.ventas_efectivo += Number(v.total || 0);
                else cur.ventas_digital += Number(v.total || 0);
                byDay.set(f, cur);
            }
            const hoy = byDay.get(today) || { fecha: today, num_transacciones: 0, ventas_totales: 0, costo_mercaderia: 0, ganancia_neta: 0, ventas_efectivo: 0, ventas_digital: 0, ventas_fiado: 0 };
            hoy.margen_porcentaje = hoy.ventas_totales > 0 ? +((hoy.ganancia_neta / hoy.ventas_totales) * 100).toFixed(2) : 0;
            const prods = (pRes.productos || []).filter(p => p.activo);
            const deuds = (cRes.clientes || []).filter(c => Number(c.deuda_actual) > 0);
            return {
                hoy,
                serie_diaria: Array.from(byDay.values()).sort((a, b) => a.fecha.localeCompare(b.fecha)).slice(-14),
                kpis: {
                    deuda_total_fiado: deuds.reduce((a, x) => a + Number(x.deuda_actual), 0),
                    clientes_con_deuda: deuds.length,
                    valor_inventario_costo: prods.reduce((a, p) => a + Number(p.stock_actual) * Number(p.precio_compra), 0),
                    valor_inventario_venta: prods.reduce((a, p) => a + Number(p.stock_actual) * Number(p.precio_venta), 0),
                    total_alertas_vencimiento: 0,
                    total_alertas_stock: prods.filter(p => Number(p.stock_actual) <= Number(p.stock_minimo || 3)).length
                },
                alertas_vencimiento: [],
                alertas_stock_bajo: prods.filter(p => Number(p.stock_actual || 0) <= Number(p.stock_minimo || 3)).sort((a, b) => Number(a.stock_actual || 0) - Number(b.stock_actual || 0)).slice(0, 10),
                top_deudores: deuds.sort((a, b) => Number(b.deuda_actual || 0) - Number(a.deuda_actual || 0)).slice(0, 8)
            };
        }

        if (file === 'camara_pos.php') {
            const reqTid = Number(q.t || b.t || tid);
            const reqTok = String(q.k || b.k || '');
            if (act === 'catalogo') return assertOk(await sb.rpc('rpc_camara_catalogo', { p_tid: reqTid, p_tok: reqTok }));
            if (act === 'enviar') return assertOk(await sb.rpc('rpc_camara_enviar', { p_tid: reqTid, p_tok: reqTok, p_prod_id: b.producto_id || null, p_codigo: b.codigo || '', p_cantidad: Number(b.cantidad || 1), p_foto: b.foto_base64 || '' }));
            if (act === 'pendientes') {
                const items = assertOk(await sb.from('pos_camara_cola').select('*').eq('tienda_id', tid).eq('estado', 'PENDIENTE').order('id'));
                if (items.length) await sb.from('pos_camara_cola').update({ estado: 'PROCESADO' }).in('id', items.map(i => i.id));
                return { items };
            }
        }

        if (file === 'notificaciones.php') {
            if (method === 'GET') {
                const items = assertOk(await sb.from('notificaciones_sistema').select('*').eq('tienda_id', tid).order('id', { ascending: false }).limit(50));
                const cfg = assertOk(await sb.from('configuracion_sistema').select('notif_config').eq('id', tid).maybeSingle());
                return { items, unread: items.filter(x => !x.leida).length, cfg: cfg?.notif_config || {} };
            }
            if (act === 'config') { assertOk(await sb.from('configuracion_sistema').update({ notif_config: b }).eq('id', tid)); return { cfg: b }; }
            if (act === 'read_all') { assertOk(await sb.from('notificaciones_sistema').update({ leida: true }).eq('tienda_id', tid)); return { ok: true }; }
            if (act === 'delete_one') { assertOk(await sb.from('notificaciones_sistema').delete().eq('id', b.id)); return { ok: true }; }
            if (act === 'delete_all') { assertOk(await sb.from('notificaciones_sistema').delete().eq('tienda_id', tid)); return { ok: true }; }
            if (act === 'create') { assertOk(await sb.from('notificaciones_sistema').insert({ tienda_id: tid, tipo: b.tipo || 'ventas', titulo: b.titulo, mensaje: b.mensaje, modulo: b.modulo || 'dashboard' })); return { ok: true }; }
        }

        if (file === 'usuarios.php') {
            if (!uid) throw Object.assign(new Error('Inicia sesión para continuar.'), { status: 401 });
            if (method === 'GET') {
                let storeIds = tid ? [tid] : [];
                if (!tid && isAdm) {
                    const owned = assertOk(await sb.from('tiendas').select('id').eq('creado_por', uid).eq('activo', true));
                    storeIds = owned.map(x => x.id);
                }
                let memberIds = [uid];
                if (storeIds.length) {
                    const members = assertOk(await sb.from('tienda_miembros').select('usuario_id').in('tienda_id', storeIds).eq('estado', 'APROBADO'));
                    memberIds = [...new Set([...memberIds, ...members.map(m => m.usuario_id)])];
                }
                const rows = assertOk(await sb.from('profiles').select('*').in('id', memberIds));
                return { usuarios: rows.map(u => ({ ...u, esta_en_linea: u.en_linea ? 1 : 0, es_admin_principal: u.id === uid })), main_admin_id: uid, modulos_catalogo: ALL_MODULES };
            }
            if (method === 'POST' && act === 'agregar') {
                if (!isAdm) throw new Error('Solo el administrador de la tienda puede agregar cuentas.');
                const storeId = Number(b.tienda_id || tid);
                if (!storeId) throw new Error('Selecciona una tienda.');
                const email = String(b.email || '').trim().toLowerCase();
                if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error('Escribe un correo válido.');
                return assertOk(await sb.rpc('rpc_admin_agregar_cuenta', { p_tienda_id: storeId, p_email: email }));
            }
            if (method === 'PUT') {
                if (!uid) throw new Error('Inicia sesión para continuar.');
                if (String(b.id) === String(uid)) {
                    const name = String(b.nombre || '').trim();
                    if (!name) throw new Error('Escribe un nombre válido.');
                    assertOk(await sb.from('profiles').update({ nombre: name, apodo: name }).eq('id', uid));
                    if (sess?.user) { sess.user.nombre = name; sess.user.apodo = name; setSession(sess); }
                    return { ok: true };
                }
                if (!isAdm || !tid) throw new Error('Solo el administrador puede editar cuentas de su tienda.');
                return assertOk(await sb.rpc('rpc_admin_actualizar_cuenta', {
                    p_tienda_id: tid,
                    p_usuario_id: b.id,
                    p_nombre: String(b.nombre || '').trim(),
                    p_permisos: b.permisos_modulos || {},
                    p_activo: Boolean(b.activo)
                }));
            }
            if (method === 'DELETE') {
                if (!isAdm) throw new Error('Solo el administrador puede quitar cuentas.');
                const targetId = String(q.id || b.id || '');
                if (!targetId || targetId === String(uid)) throw new Error('No puedes quitar tu propia cuenta.');
                if (tid) {
                    assertOk(await sb.from('tienda_miembros').delete().eq('tienda_id', tid).eq('usuario_id', targetId));
                } else {
                    const owned = assertOk(await sb.from('tiendas').select('id').eq('creado_por', uid));
                    const storeIds = owned.map(x => x.id);
                    if (storeIds.length) assertOk(await sb.from('tienda_miembros').delete().eq('usuario_id', targetId).in('tienda_id', storeIds));
                }
                return { deleted: true, message: 'Cuenta retirada de la tienda.' };
            }
        }

        if (file === 'presencia.php') {
            if (act === 'mi_perfil') return { perfil: sess.user, cambios: [] };
            if (act === 'monitor') return { usuarios: (await handleCloud('usuarios.php', 'GET', {}, {})).usuarios, cambios: [], server_time: nowIso() };
            if (act === 'offline') { await sb.from('profiles').update({ en_linea: false, tienda_actual_id: null }).eq('id', uid); return { ok: true }; }
            if (act === 'tutorial_visto') {
                const pMode = b.portal === 'admin' ? 'admin' : 'empleado';
                await sb.from('profiles').update(pMode === 'admin' ? { tutorial_admin_visto: true } : { tutorial_empleado_visto: true }).eq('id', uid);
                if (sess.user.email) await sb.from('tutorial_vistos_email').upsert({ email: sess.user.email.toLowerCase(), portal: pMode }, { onConflict: 'email,portal' });
                return { saved: true };
            }
            if (act === 'perfil') {
                const np = { apodo: b.apodo, username: String(b.username || sess.user.username).toLowerCase().replace(/[^a-z0-9._-]/g, '') };
                assertOk(await sb.from('profiles').update(np).eq('id', uid));
                if (b.password && String(b.password).length >= 6) await sb.auth.updateUser({ password: b.password });
                sess.user = { ...sess.user, ...np }; setSession(sess);
                return { user: sess.user };
            }
        }

        if (file === 'realtime.php') {
            if (uid) await sb.from('profiles').update({ en_linea: true, tienda_actual_id: q.in_store === '1' ? tid : null, ultimo_latido: new Date().toISOString() }).eq('id', uid);
            let storeBlocked = false;
            let licenseBlocked = false;
            if (q.in_store === '1' && tid > 0) {
                const chk = await sb.rpc('rpc_estado_acceso_tienda', { p_tienda_id: tid });
                if (chk.error || !chk.data?.permitido) {
                    storeBlocked = true;
                    licenseBlocked = chk.data?.licencia_vigente === false;
                }
            }
            const out = { store_blocked: storeBlocked, license_blocked: licenseBlocked, ts: Math.floor(Date.now() / 1000) };
            if (q.with_stores) {
                const st = await handleCloud('tiendas.php', 'GET', {}, {});
                out.stores = (st.tiendas || []).map(s => ({ id: s.id, suspendida: s.suspendida, licencia_vigente: s.licencia_vigente, en_uso: s.en_uso, mi_estado: s.mi_estado, pendientes_count: s.pendientes_count }));
                out.pending_requests = st.total_pendientes || 0;
            }
            return out;
        }

        if (file === 'licencias.php') {
            if (act === 'estado') {
                if (!uid) throw Object.assign(new Error('No autenticado'), { status: 401 });
                let data = null;
                const rpcRes = await sb.rpc('rpc_mi_licencia');
                if (!rpcRes.error && rpcRes.data) {
                    data = rpcRes.data;
                } else {
                    const prof = assertOk(await sb.from('profiles').select('licencia_activa, email, licencia_activada_en, licencia_vence_en, licencia_plan').eq('id', uid).maybeSingle());
                    const venceMs = prof?.licencia_vence_en ? new Date(prof.licencia_vence_en).getTime() : 0;
                    const activeFallback = Boolean(prof?.licencia_activa && venceMs > Date.now());
                    const rem = activeFallback ? formatRemainingDHM(prof.licencia_vence_en) : { totalSec: 0, dias: 0, horas: 0, minutos: 0 };
                    data = {
                        licencia_activa: activeFallback,
                        email: prof?.email || sess?.user?.email || '',
                        activada_en: prof?.licencia_activada_en || null,
                        vence_en: prof?.licencia_vence_en || null,
                        plan: prof?.licencia_plan || '',
                        segundos_restantes: rem.totalSec,
                        dias_restantes: rem.dias,
                        horas_restantes: rem.horas,
                        minutos_restantes: rem.minutos
                    };
                }
                const active = Boolean(data?.licencia_activa);
                if (sess?.user) {
                    sess.user.licencia_activa = active;
                    sess.user.licencia_vence_en = data?.vence_en || null;
                    sess.user.licencia_plan = data?.plan || '';
                    sess.user.dias_restantes = Number(data?.dias_restantes || 0);
                    sess.user.horas_restantes = Number(data?.horas_restantes || 0);
                    sess.user.minutos_restantes = Number(data?.minutos_restantes || 0);
                    sess.user.segundos_restantes = Number(data?.segundos_restantes || 0);
                    setSession(sess);
                }
                return data;
            }
            if (act === 'activar') {
                const res = assertOk(await sb.rpc('rpc_activar_licencia', { p_clave: String(b.clave || '').trim() }));
                if (sess?.user && res?.activada) {
                    sess.user.licencia_activa = true;
                    sess.user.licencia_vence_en = res.licencia_vence_en || null;
                    sess.user.licencia_plan = res.plan_tipo || '';
                    sess.user.dias_restantes = Number(res.dias_restantes || 0);
                    setSession(sess);
                }
                return res;
            }
            if (act === 'generar_clave') {
                return assertOk(await sb.rpc('rpc_generar_clave_5min', {
                    p_pin: String(b.pin || ''),
                    p_forzar: Boolean(b.forzar),
                    p_plan: String(b.plan || 'MENSUAL').toUpperCase()
                }));
            }
            if (act === 'listar') {
                return assertOk(await sb.rpc('rpc_listar_licencias', { p_pin: String(b.pin || '') }));
            }
            if (act === 'toggle_usuario') {
                return assertOk(await sb.rpc('rpc_toggle_licencia_usuario', {
                    p_pin: String(b.pin || ''),
                    p_user_id: b.user_id,
                    p_activar: Boolean(b.activar),
                    p_dias: Number(b.dias || 30)
                }));
            }
            if (act === 'cambiar_pin') {
                return assertOk(await sb.rpc('rpc_cambiar_pin_proveedor', { p_pin_actual: String(b.pin_actual || ''), p_pin_nuevo: String(b.pin_nuevo || '') }));
            }
        }

        if (file === 'ia.php') {
            const [pRes, vRes, cRes, cfgRes, cajaRes] = await Promise.all([
                handleCloud('productos.php', 'GET', {}, {}),
                handleCloud('ventas.php', 'GET', {}, {}),
                handleCloud('clientes.php', 'GET', {}, {}),
                handleCloud('personalizacion.php', 'GET', {}, {}),
                handleCloud('caja.php', 'GET', {}, {})
            ]);
            return window.IAEngine.answer(b, {
                user: sess.user, isAdmin: isAdm, tienda: { id: tid, nombre: cfgRes.config?.nombre_bodega },
                ui: cfgRes.config, productos: pRes.productos, ventas: vRes.ventas, clientes: cRes.clientes,
                cajaAbierta: cajaRes.caja_abierta, onlineUsers: [sess.user]
            });
        }

        return { ok: true };
    }

    // Intercept direct `fetch('api/...')` calls from legacy polling scripts so everything stays 100% static HTML!
    const nativeFetch = window.fetch.bind(window);
    window.fetch = async (input, init = {}) => {
        const urlStr = typeof input === 'string' ? input : (input?.url || '');
        if (/^(\.\/)?api\/[a-z0-9_]+\.php/i.test(urlStr)) {
            try {
                const method = (init.method || 'GET').toUpperCase();
                let parsedBody = null;
                if (init.body && typeof init.body === 'string') {
                    try { parsedBody = JSON.parse(init.body); } catch (_) {}
                }
                const data = await request(urlStr, method, parsedBody);
                return new Response(JSON.stringify({ ok: true, data }), { status: 200, headers: { 'Content-Type': 'application/json' } });
            } catch (err) {
                const status = err?.status || 400;
                return new Response(JSON.stringify({ ok: false, error: err.message || 'Error' }), { status, headers: { 'Content-Type': 'application/json' } });
            }
        }
        return nativeFetch(input, init);
    };

    return {
        isCloudMode,
        getSession,
        setSession,
        signInWithGoogle,
        syncSupabaseSession,
        loginLocalPassword,
        logout,
        bootPortal,
        request,
        formatRemainingDHM,
        reencryptStoreData: async (storeId, newPassphrase) => {
            const sb = getSb();
            if (!sb) throw new Error('Supabase no está disponible.');
            const res = await window.CryptoVault.setStorePassphrase(storeId, newPassphrase);
            const { error } = await sb.from('tiendas').update({ e2ee_salt: res.saltB64, e2ee_check: res.checkToken }).eq('id', storeId);
            if (error) throw new Error(error.message);
            return res;
        }
    };
})();
