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

    function sha256FallbackHex(str) {
        const bytes = enc.encode(String(str));
        const K = [
            0x428a2f98,0x71374491,0xb5c0fbcf,0xe9b5dba5,0x3956c25b,0x59f111f1,0x923f82a4,0xab1c5ed5,
            0xd807aa98,0x12835b01,0x243185be,0x550c7dc3,0x72be5d74,0x80deb1fe,0x9bdc06a7,0xc19bf174,
            0xe49b69c1,0xefbe4786,0x0fc19dc6,0x240ca1cc,0x2de92c6f,0x4a7484aa,0x5cb0a9dc,0x76f988da,
            0x983e5152,0xa831c66d,0xb00327c8,0xbf597fc7,0xc6e00bf3,0xd5a79147,0x06ca6351,0x14292967,
            0x27b70a85,0x2e1b2138,0x4d2c6dfc,0x53380d13,0x650a7354,0x766a0abb,0x81c2c92e,0x92722c85,
            0xa2bfe8a1,0xa81a664b,0xc24b8b70,0xc76c51a3,0xd192e819,0xd6990624,0xf40e3585,0x106aa070,
            0x19a4c116,0x1e376c08,0x2748774c,0x34b0bcb5,0x391c0cb3,0x4ed8aa4a,0x5b9cca4f,0x682e6ff3,
            0x748f82ee,0x78a5636f,0x84c87814,0x8cc70208,0x90befffa,0xa4506ceb,0xbef9a3f7,0xc67178f2
        ];
        const H = [0x6a09e667,0xbb67ae85,0x3c6ef372,0xa54ff53a,0x510e527f,0x9b05688c,0x1f83d9ab,0x5be0cd19];
        const bitLen = bytes.length * 8;
        const totalLen = Math.ceil((bytes.length + 9) / 64) * 64;
        const msg = new Uint8Array(totalLen);
        msg.set(bytes);
        msg[bytes.length] = 0x80;
        const dv = new DataView(msg.buffer);
        dv.setUint32(totalLen - 8, Math.floor(bitLen / 0x100000000), false);
        dv.setUint32(totalLen - 4, bitLen >>> 0, false);
        const w = new Uint32Array(64);
        const rotr = (x, n) => (x >>> n) | (x << (32 - n));
        for (let off = 0; off < totalLen; off += 64) {
            for (let i = 0; i < 16; i++) w[i] = dv.getUint32(off + i * 4, false);
            for (let i = 16; i < 64; i++) {
                const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3);
                const s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
                w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
            }
            let [a, b, c, d, e, f, g, h] = H;
            for (let i = 0; i < 64; i++) {
                const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
                const ch = (e & f) ^ (~e & g);
                const t1 = (h + S1 + ch + K[i] + w[i]) >>> 0;
                const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
                const maj = (a & b) ^ (a & c) ^ (b & c);
                const t2 = (S0 + maj) >>> 0;
                h = g; g = f; f = e; e = (d + t1) >>> 0;
                d = c; c = b; b = a; a = (t1 + t2) >>> 0;
            }
            H[0]=(H[0]+a)>>>0; H[1]=(H[1]+b)>>>0; H[2]=(H[2]+c)>>>0; H[3]=(H[3]+d)>>>0;
            H[4]=(H[4]+e)>>>0; H[5]=(H[5]+f)>>>0; H[6]=(H[6]+g)>>>0; H[7]=(H[7]+h)>>>0;
        }
        return H.map(x => x.toString(16).padStart(8, '0')).join('');
    }

    async function sha256Hex(str) {
        if (!subtle) return sha256FallbackHex(str);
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
