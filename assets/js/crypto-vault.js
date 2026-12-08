window.CryptoVault = (() => {
    const PREFIX = 'e2ee:v1:';
    const ITERATIONS = 250000;
    const LS_SALT_PREFIX = 'ropa_vault_salt_';
    const LS_KEY_PREFIX = 'ropa_vault_dk_';
    const LS_MODE_PREFIX = 'ropa_vault_mode_';
    const LS_LOCAL_MASTER = 'ropa_local_aes_master_v1';

    const subtle = (window.crypto && window.crypto.subtle) ? window.crypto.subtle : null;
    const enc = new TextEncoder();
    const dec = new TextDecoder();

    const activeKeys = new Map(); // storeId -> { key: CryptoKey, mode: 'auto'|'passphrase', saltB64: string }

    function toB64(bytes) {
        let bin = '';
        const arr = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
        for (let i = 0; i < arr.length; i++) bin += String.fromCharCode(arr[i]);
        return btoa(bin);
    }

    function fromB64(b64) {
        const bin = atob(b64);
        const out = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
        return out;
    }

    function randomBytes(len) {
        const arr = new Uint8Array(len);
        window.crypto.getRandomValues(arr);
        return arr;
    }

    function isAvailable() {
        return Boolean(subtle);
    }

    function isEncrypted(val) {
        return typeof val === 'string' && val.startsWith(PREFIX);
    }

    async function deriveKeyFromPassphrase(passphrase, saltBytes) {
        const baseKey = await subtle.importKey(
            'raw',
            enc.encode(String(passphrase)),
            { name: 'PBKDF2' },
            false,
            ['deriveKey']
        );
        return subtle.deriveKey(
            {
                name: 'PBKDF2',
                salt: saltBytes,
                iterations: ITERATIONS,
                hash: 'SHA-256'
            },
            baseKey,
            { name: 'AES-GCM', length: 256 },
            false,
            ['encrypt', 'decrypt']
        );
    }

    async function importRawAesKey(rawBytes) {
        return subtle.importKey(
            'raw',
            rawBytes,
            { name: 'AES-GCM', length: 256 },
            false,
            ['encrypt', 'decrypt']
        );
    }

    async function getLocalStorageKey() {
        if (!subtle) return null;
        let b64 = '';
        try { b64 = localStorage.getItem(LS_LOCAL_MASTER) || ''; } catch (_) {}
        if (!b64) {
            const raw = randomBytes(32);
            b64 = toB64(raw);
            try { localStorage.setItem(LS_LOCAL_MASTER, b64); } catch (_) {}
        }
        return importRawAesKey(fromB64(b64));
    }

    async function ensureStoreKey(storeId, externalSaltB64 = '') {
        if (!subtle) return null;
        const sid = String(storeId || 'global');
        if (activeKeys.has(sid)) return activeKeys.get(sid);

        let saltB64 = externalSaltB64 || '';
        try {
            if (!saltB64) saltB64 = localStorage.getItem(LS_SALT_PREFIX + sid) || '';
            if (!saltB64) {
                saltB64 = toB64(randomBytes(16));
                localStorage.setItem(LS_SALT_PREFIX + sid, saltB64);
            }
            const savedPass = sessionStorage.getItem(LS_KEY_PREFIX + 'pass_' + sid);
            if (savedPass) {
                const key = await deriveKeyFromPassphrase(savedPass, fromB64(saltB64));
                const rec = { key, mode: 'passphrase', saltB64 };
                activeKeys.set(sid, rec);
                return rec;
            }
            let autoRawB64 = localStorage.getItem(LS_KEY_PREFIX + sid) || '';
            if (!autoRawB64) {
                autoRawB64 = toB64(randomBytes(32));
                localStorage.setItem(LS_KEY_PREFIX + sid, autoRawB64);
                localStorage.setItem(LS_MODE_PREFIX + sid, 'auto');
            }
            const key = await importRawAesKey(fromB64(autoRawB64));
            const mode = localStorage.getItem(LS_MODE_PREFIX + sid) || 'auto';
            const rec = { key, mode, saltB64 };
            activeKeys.set(sid, rec);
            return rec;
        } catch (_) {
            const raw = randomBytes(32);
            const key = await importRawAesKey(raw);
            const rec = { key, mode: 'auto', saltB64: saltB64 || toB64(randomBytes(16)) };
            activeKeys.set(sid, rec);
            return rec;
        }
    }

    async function setStorePassphrase(storeId, passphrase, saltB64 = '') {
        if (!subtle) throw new Error('Web Crypto API requiere HTTPS o localhost.');
        const sid = String(storeId || 'global');
        const pass = String(passphrase || '').trim();
        if (pass.length < 6) throw new Error('La clave maestra E2EE debe tener al menos 6 caracteres.');
        const useSalt = saltB64 || toB64(randomBytes(16));
        const key = await deriveKeyFromPassphrase(pass, fromB64(useSalt));
        const checkToken = await encryptWithKey(key, 'ROPA_E2EE_VERIFIED_OK');
        try {
            localStorage.setItem(LS_SALT_PREFIX + sid, useSalt);
            localStorage.setItem(LS_MODE_PREFIX + sid, 'passphrase');
            sessionStorage.setItem(LS_KEY_PREFIX + 'pass_' + sid, pass);
        } catch (_) {}
        activeKeys.set(sid, { key, mode: 'passphrase', saltB64: useSalt });
        return { saltB64: useSalt, checkToken };
    }

    async function unlockStorePassphrase(storeId, passphrase, saltB64, expectedCheckToken = '') {
        if (!subtle) throw new Error('Web Crypto API no disponible.');
        const sid = String(storeId || 'global');
        const key = await deriveKeyFromPassphrase(String(passphrase || ''), fromB64(saltB64));
        if (expectedCheckToken) {
            const plain = await decryptWithKey(key, expectedCheckToken);
            if (plain !== 'ROPA_E2EE_VERIFIED_OK') {
                throw new Error('Clave maestra incorrecta.');
            }
        }
        try {
            localStorage.setItem(LS_SALT_PREFIX + sid, saltB64);
            localStorage.setItem(LS_MODE_PREFIX + sid, 'passphrase');
            sessionStorage.setItem(LS_KEY_PREFIX + 'pass_' + sid, String(passphrase || ''));
        } catch (_) {}
        activeKeys.set(sid, { key, mode: 'passphrase', saltB64 });
        return true;
    }

    async function encryptWithKey(key, plaintext) {
        const text = String(plaintext ?? '');
        if (!text || !key || !subtle) return text;
        if (isEncrypted(text)) return text;
        const iv = randomBytes(12);
        const cipherBuf = await subtle.encrypt(
            { name: 'AES-GCM', iv, tagLength: 128 },
            key,
            enc.encode(text)
        );
        return PREFIX + toB64(iv) + ':' + toB64(new Uint8Array(cipherBuf));
    }

    async function decryptWithKey(key, ciphertext) {
        const text = String(ciphertext ?? '');
        if (!isEncrypted(text) || !key || !subtle) return text;
        try {
            const rest = text.slice(PREFIX.length);
            const sep = rest.indexOf(':');
            if (sep === -1) return text;
            const iv = fromB64(rest.slice(0, sep));
            const data = fromB64(rest.slice(sep + 1));
            const plainBuf = await subtle.decrypt(
                { name: 'AES-GCM', iv, tagLength: 128 },
                key,
                data
            );
            return dec.decode(plainBuf);
        } catch (_) {
            return '🔒 [Cifrado — requiere clave maestra]';
        }
    }

    async function encryptField(storeId, value) {
        const text = String(value ?? '');
        if (!text || !subtle || isEncrypted(text)) return text;
        const rec = await ensureStoreKey(storeId);
        return encryptWithKey(rec?.key, text);
    }

    async function decryptField(storeId, value) {
        const text = String(value ?? '');
        if (!isEncrypted(text) || !subtle) return text;
        const rec = await ensureStoreKey(storeId);
        return decryptWithKey(rec?.key, text);
    }

    async function encryptObjectFields(storeId, obj, fields) {
        if (!obj || typeof obj !== 'object') return obj;
        const copy = { ...obj };
        for (const f of fields) {
            if (copy[f] !== undefined && copy[f] !== null && String(copy[f]) !== '') {
                copy[f] = await encryptField(storeId, String(copy[f]));
            }
        }
        return copy;
    }

    async function decryptObjectFields(storeId, obj, fields) {
        if (!obj || typeof obj !== 'object') return obj;
        const copy = { ...obj };
        for (const f of fields) {
            if (typeof copy[f] === 'string' && isEncrypted(copy[f])) {
                copy[f] = await decryptField(storeId, copy[f]);
            }
        }
        return copy;
    }

    async function encryptLocalBlob(jsonObj) {
        const raw = JSON.stringify(jsonObj);
        if (!subtle) return raw;
        const key = await getLocalStorageKey();
        return encryptWithKey(key, raw);
    }

    async function decryptLocalBlob(storedStr) {
        if (!storedStr) return null;
        if (!isEncrypted(storedStr)) {
            try { return JSON.parse(storedStr); } catch (_) { return null; }
        }
        if (!subtle) return null;
        const key = await getLocalStorageKey();
        const plain = await decryptWithKey(key, storedStr);
        try { return JSON.parse(plain); } catch (_) { return null; }
    }

    async function sha256Hex(str) {
        if (!subtle) return String(str);
        const buf = await subtle.digest('SHA-256', enc.encode(String(str)));
        return Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2, '0')).join('');
    }

    async function getStatus(storeId) {
        const sid = String(storeId || 'global');
        const rec = subtle ? await ensureStoreKey(sid) : null;
        return {
            available: Boolean(subtle),
            algorithm: 'AES-256-GCM',
            kdf: 'PBKDF2-SHA256 (250,000 iter)',
            ivBits: 96,
            tagBits: 128,
            mode: rec?.mode || 'unavailable',
            saltB64: rec?.saltB64 || ''
        };
    }

    async function runSelfTest(storeId, sampleText = 'Cliente Confidencial • Tel: 999888777') {
        if (!subtle) throw new Error('Requiere HTTPS o localhost para Web Crypto API.');
        const t0 = performance.now();
        const cipher = await encryptField(storeId, sampleText);
        const plain = await decryptField(storeId, cipher);
        const ms = +(performance.now() - t0).toFixed(2);
        return { sampleText, cipher, plain, verified: plain === sampleText, ms };
    }

    return {
        PREFIX,
        isAvailable,
        isEncrypted,
        ensureStoreKey,
        setStorePassphrase,
        unlockStorePassphrase,
        encryptField,
        decryptField,
        encryptObjectFields,
        decryptObjectFields,
        encryptLocalBlob,
        decryptLocalBlob,
        sha256Hex,
        getStatus,
        runSelfTest
    };
})();
