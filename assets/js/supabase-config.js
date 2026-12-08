/*
 * CONFIGURACION DE SUPABASE + GOOGLE AUTH (OPCIONAL EDITAR AQUI O DESDE LA PANTALLA DE LOGIN)
 * 1. Crea tu proyecto gratis en https://supabase.com
 * 2. Ejecuta sql/supabase_schema.sql en el SQL Editor de Supabase
 * 3. Activa Google en Authentication -> Providers -> Google
 * 4. Pega aqui tu Project URL y tu anon public key (o configuralo desde el boton "Conectar Nube" en el login)
 */
window.ROPA_CLOUD_CONFIG = {
    SUPABASE_URL: '',
    SUPABASE_ANON_KEY: '',
    APP_NAME: 'TIENDA DE ROPA // POS'
};

window.RopaConfig = (() => {
    const LS_URL = 'ropa_e2ee_sb_url';
    const LS_KEY = 'ropa_e2ee_sb_key';

    function getSupabaseUrl() {
        const hardcoded = (window.ROPA_CLOUD_CONFIG?.SUPABASE_URL || '').trim();
        if (hardcoded) return hardcoded.replace(/\/+$/, '');
        try { return (localStorage.getItem(LS_URL) || '').trim().replace(/\/+$/, ''); } catch (_) { return ''; }
    }

    function getSupabaseKey() {
        const hardcoded = (window.ROPA_CLOUD_CONFIG?.SUPABASE_ANON_KEY || '').trim();
        if (hardcoded) return hardcoded;
        try { return (localStorage.getItem(LS_KEY) || '').trim(); } catch (_) { return ''; }
    }

    function isCloudConfigured() {
        const u = getSupabaseUrl();
        const k = getSupabaseKey();
        return /^https:\/\/[a-z0-9.-]+\.supabase\.co$/i.test(u) && k.length > 20;
    }

    function saveLocalCloudConfig(url, key) {
        const cleanUrl = String(url || '').trim().replace(/\/+$/, '');
        const cleanKey = String(key || '').trim();
        if (!cleanUrl || !cleanKey) {
            localStorage.removeItem(LS_URL);
            localStorage.removeItem(LS_KEY);
            return false;
        }
        if (!/^https:\/\/[a-z0-9.-]+\.supabase\.co$/i.test(cleanUrl)) {
            throw new Error('La URL debe tener el formato https://tu-proyecto.supabase.co');
        }
        if (cleanKey.length < 20) {
            throw new Error('La Anon Key de Supabase parece incompleta.');
        }
        localStorage.setItem(LS_URL, cleanUrl);
        localStorage.setItem(LS_KEY, cleanKey);
        return true;
    }

    return { getSupabaseUrl, getSupabaseKey, isCloudConfigured, saveLocalCloudConfig };
})();
