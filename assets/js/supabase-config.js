/*
 * CONFIGURACION FIJA DE SUPABASE.
 * La URL debe ser la URL base del proyecto (sin /rest/v1).
 * La publishable key está diseñada para usarse en el navegador; nunca pongas aquí una service_role/secret key.
 */
window.ROPA_CLOUD_CONFIG = {
    SUPABASE_URL: 'https://hljlhiebuumpbrnopvxi.supabase.co',
    SUPABASE_ANON_KEY: 'sb_publishable_Y5aXbo8EyC64hW-paBNZmQ_wUUHJx7V',
    APP_NAME: 'TIENDA DE ROPA // POS'
};

window.RopaConfig = (() => {
    const LS_URL = 'ropa_e2ee_sb_url';
    const LS_KEY = 'ropa_e2ee_sb_key';

    function normalizeSupabaseUrl(value) {
        return String(value || '').trim().replace(/\/+$/, '').replace(/\/rest\/v1$/i, '');
    }

    function getSupabaseUrl() {
        const hardcoded = normalizeSupabaseUrl(window.ROPA_CLOUD_CONFIG?.SUPABASE_URL || '');
        if (hardcoded) return hardcoded;
        try { return normalizeSupabaseUrl(localStorage.getItem(LS_URL) || ''); } catch (_) { return ''; }
    }

    function getSupabaseKey() {
        const hardcoded = String(window.ROPA_CLOUD_CONFIG?.SUPABASE_ANON_KEY || '').trim();
        if (hardcoded) return hardcoded;
        try { return (localStorage.getItem(LS_KEY) || '').trim(); } catch (_) { return ''; }
    }

    function isCloudConfigured() {
        const u = getSupabaseUrl();
        const k = getSupabaseKey();
        return /^https:\/\/[a-z0-9.-]+\.supabase\.co$/i.test(u) && k.length > 20;
    }

    function saveLocalCloudConfig(url, key) {
        const cleanUrl = normalizeSupabaseUrl(url);
        const cleanKey = String(key || '').trim();
        if (!cleanUrl || !cleanKey) {
            try { localStorage.removeItem(LS_URL); localStorage.removeItem(LS_KEY); } catch (_) {}
            return false;
        }
        if (!/^https:\/\/[a-z0-9.-]+\.supabase\.co$/i.test(cleanUrl)) {
            throw new Error('La URL debe tener el formato https://tu-proyecto.supabase.co');
        }
        if (cleanKey.length < 20) throw new Error('La publishable key de Supabase parece incompleta.');
        try { localStorage.setItem(LS_URL, cleanUrl); localStorage.setItem(LS_KEY, cleanKey); } catch (_) {
            throw new Error('El navegador no permitió guardar la configuración.');
        }
        return true;
    }

    return { getSupabaseUrl, getSupabaseKey, isCloudConfigured, saveLocalCloudConfig };
})();
