window.AppAPI = (() => {
    let csrf = window.APP_BOOT?.csrf || 'e2ee';

    function toast(msg, type = 'info') {
        const box = document.getElementById('toastContainer');
        if (!box) return;
        const el = document.createElement('div');
        el.className = 'ui-toast ' + type;
        el.textContent = msg;
        box.appendChild(el);
        setTimeout(() => el.remove(), 3800);
    }

    async function request(url, method = 'GET', body = null) {
        try {
            return await window.CloudEngine.request(url, method, body);
        } catch (err) {
            if (err && err.status === 401) {
                window.location.href = (window.APP_BOOT?.portal === 'admin' ? 'login_admin.html' : 'login_empleado.html');
            } else if (err && err.status === 423) {
                window.location.href = 'tiendas_empleado.html?blocked=1';
            }
            throw err;
        }
    }

    function esc(str) {
        return String(str ?? '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    function money(val) {
        const sym = window.APP_BOOT?.ui?.simbolo_moneda || 'S/';
        const num = Number(val || 0);
        return sym + ' ' + num.toLocaleString('es-PE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    }

    function dt(iso) {
        if (!iso) return '-';
        const d = new Date(iso);
        if (isNaN(d.getTime())) return iso;
        return d.toLocaleString('es-PE', {
            year: 'numeric', month: '2-digit', day: '2-digit',
            hour: '2-digit', minute: '2-digit'
        });
    }

    function openModal(title, html, onReady = null) {
        document.getElementById('modalTitle').textContent = title;
        document.getElementById('modalBody').innerHTML = html;
        document.getElementById('modalOverlay').style.display = 'flex';
        if (typeof onReady === 'function') onReady(document.getElementById('modalBody'));
    }

    function closeModal() {
        if (window.CameraOptimizer) window.CameraOptimizer.stopAll();
        if (window.QREngine) window.QREngine.stopLiveScanner();
        document.getElementById('modalOverlay').style.display = 'none';
        document.getElementById('modalBody').innerHTML = '';
    }

    return {
        get: (url) => request(url, 'GET'),
        post: (url, body) => request(url, 'POST', body),
        put: (url, body) => request(url, 'PUT', body),
        del: (url, body = null) => request(url, 'DELETE', body),
        toast, esc, money, dt, openModal, closeModal,
        setCsrf: (token) => { csrf = token; }
    };
})();
