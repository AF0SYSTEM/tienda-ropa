self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

self.addEventListener('message', (event) => {
    const data = event.data || {};
    if (data.type === 'SHOW_LOCAL_NOTIF' && data.payload) {
        const p = data.payload;
        self.registration.showNotification(p.titulo || 'Tienda de Ropa POS', {
            body: p.mensaje || '',
            icon: './assets/img/favicon-pos.svg',
            badge: './assets/img/favicon-pos.svg',
            tag: 'ropa-notif-' + (p.id || Date.now()),
            data: { modulo: p.modulo || 'dashboard' }
        });
    }
});

self.addEventListener('notificationclick', (event) => {
    event.notification.close();
    event.waitUntil(
        self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
            for (const c of list) {
                if ('focus' in c) return c.focus();
            }
            return self.clients.openWindow('./index_admin.html');
        })
    );
});
