window.PhoneFormatter = (() => {
    const COUNTRIES = {
        PE: { code: '+51',  max: 9,  groups: [3, 3, 3],    placeholder: '+51 344 918 398',    label: 'PE +51' },
        CL: { code: '+56',  max: 9,  groups: [1, 4, 4],    placeholder: '+56 9 3020 8345',    label: 'CL +56' },
        CO: { code: '+57',  max: 10, groups: [3, 3, 4],    placeholder: '+57 300 123 4567',   label: 'CO +57' },
        MX: { code: '+52',  max: 10, groups: [2, 4, 4],    placeholder: '+52 55 1234 5678',   label: 'MX +52' },
        AR: { code: '+54',  max: 11, groups: [1, 2, 4, 4], placeholder: '+54 9 11 1234 5678', label: 'AR +54' },
        EC: { code: '+593', max: 9,  groups: [2, 3, 4],    placeholder: '+593 99 123 4567',   label: 'EC +593' },
        BO: { code: '+591', max: 8,  groups: [1, 3, 4],    placeholder: '+591 7 123 4567',    label: 'BO +591' },
        BR: { code: '+55',  max: 11, groups: [2, 5, 4],    placeholder: '+55 11 91234 5678',  label: 'BR +55' },
        VE: { code: '+58',  max: 10, groups: [3, 3, 4],    placeholder: '+58 412 123 4567',   label: 'VE +58' },
        UY: { code: '+598', max: 8,  groups: [2, 3, 3],    placeholder: '+598 99 123 456',    label: 'UY +598' },
        PY: { code: '+595', max: 9,  groups: [3, 3, 3],    placeholder: '+595 981 123 456',   label: 'PY +595' },
        US: { code: '+1',   max: 10, groups: [3, 3, 4],    placeholder: '+1 415 555 0199',    label: 'US +1' },
        ES: { code: '+34',  max: 9,  groups: [3, 2, 2, 2], placeholder: '+34 612 34 56 78',   label: 'ES +34' },
        GB: { code: '+44',  max: 10, groups: [4, 6],       placeholder: '+44 7700 900123',    label: 'UK +44' }
    };

    const CURRENCY_TO_COUNTRY = {
        PEN: 'PE', CLP: 'CL', COP: 'CO', MXN: 'MX', ARS: 'AR',
        BOB: 'BO', BRL: 'BR', USD: 'US', EUR: 'ES', GBP: 'GB'
    };

    function countryFromCurrency(moneda) {
        return CURRENCY_TO_COUNTRY[String(moneda || 'PEN').toUpperCase()] || 'PE';
    }

    function detectCountry(raw, fallback = 'PE') {
        const s = String(raw || '').trim();
        if (!s.startsWith('+')) return COUNTRIES[fallback] ? fallback : 'PE';
        const digits = s.replace(/\D/g, '');
        const entries = Object.entries(COUNTRIES).sort((a, b) => b[1].code.length - a[1].code.length);
        for (const [key, cfg] of entries) {
            const cd = cfg.code.replace(/\D/g, '');
            if (digits.startsWith(cd)) return key;
        }
        return COUNTRIES[fallback] ? fallback : 'PE';
    }

    function extractLocalDigits(raw, countryKey) {
        const cfg = COUNTRIES[countryKey] || COUNTRIES.PE;
        const codeDigits = cfg.code.replace(/\D/g, '');
        const trimmed = String(raw || '').trim();
        let digits = trimmed.replace(/\D/g, '');
        if (trimmed.startsWith('+') && digits.startsWith(codeDigits)) {
            digits = digits.slice(codeDigits.length);
        } else if (digits.length > cfg.max && digits.startsWith(codeDigits)) {
            digits = digits.slice(codeDigits.length);
        }
        return digits.slice(0, cfg.max);
    }

    function format(raw, countryKey) {
        const cfg = COUNTRIES[countryKey] || COUNTRIES.PE;
        const local = extractLocalDigits(raw, countryKey);
        if (!local) return '';
        let out = cfg.code;
        let idx = 0;
        for (const g of cfg.groups) {
            if (idx >= local.length) break;
            out += ' ' + local.slice(idx, idx + g);
            idx += g;
        }
        return out;
    }

    function isValid(raw, countryKey, allowEmpty = true) {
        const cfg = COUNTRIES[countryKey] || COUNTRIES.PE;
        const local = extractLocalDigits(raw, countryKey);
        if (!local.length) return allowEmpty;
        return local.length === cfg.max;
    }

    function validationMessage(countryKey) {
        const cfg = COUNTRIES[countryKey] || COUNTRIES.PE;
        return `El número para ${cfg.label} debe tener exactamente ${cfg.max} dígitos (ej: ${cfg.placeholder}).`;
    }

    function renderCountryOptions(selected = 'PE') {
        const sel = COUNTRIES[selected] ? selected : 'PE';
        return Object.entries(COUNTRIES)
            .map(([k, c]) => `<option value="${k}" ${k === sel ? 'selected' : ''}>${c.label}</option>`)
            .join('');
    }

    function bindInput(inputEl, getCountryFn, countrySelectEl = null) {
        if (!inputEl) return;
        const getKey = () => {
            if (countrySelectEl && COUNTRIES[countrySelectEl.value]) return countrySelectEl.value;
            const k = typeof getCountryFn === 'function' ? getCountryFn() : getCountryFn;
            return COUNTRIES[k] ? k : 'PE';
        };

        const apply = (preserveEmpty = true) => {
            const cKey = getKey();
            const cfg = COUNTRIES[cKey] || COUNTRIES.PE;
            inputEl.placeholder = cfg.placeholder;
            const raw = inputEl.value;
            if (!raw.trim() && preserveEmpty) return;
            const formatted = format(raw, cKey);
            if (inputEl.value !== formatted) {
                inputEl.value = formatted;
            }
        };

        if (inputEl.dataset.phoneBound !== '1') {
            inputEl.dataset.phoneBound = '1';
            inputEl.addEventListener('input', () => apply(true));
            inputEl.addEventListener('blur', () => apply(true));
            inputEl.addEventListener('paste', () => setTimeout(() => apply(true), 0));
        }

        if (countrySelectEl && countrySelectEl.dataset.phoneSelBound !== '1') {
            countrySelectEl.dataset.phoneSelBound = '1';
            countrySelectEl.addEventListener('change', () => {
                const prevDigits = inputEl.value.replace(/^\+\d+\s*/, '').replace(/\D/g, '');
                inputEl.value = prevDigits;
                apply(true);
            });
        }

        apply(true);
    }

    return {
        COUNTRIES,
        countryFromCurrency,
        detectCountry,
        extractLocalDigits,
        format,
        isValid,
        validationMessage,
        renderCountryOptions,
        bindInput
    };
})();
