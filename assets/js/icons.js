window.AppIcons = (() => {
    const PATHS = {
        modulos:
            '<rect class="ic-m1" x="3" y="3" width="7" height="7" rx="1.5"/>' +
            '<rect class="ic-m2" x="14" y="3" width="7" height="7" rx="1.5"/>' +
            '<rect class="ic-m3" x="14" y="14" width="7" height="7" rx="1.5"/>' +
            '<rect class="ic-m4" x="3" y="14" width="7" height="7" rx="1.5"/>',

        dashboard:
            '<rect class="ic-tile1" x="3" y="3" width="7" height="9" rx="1.5"/>' +
            '<rect class="ic-tile2" x="14" y="3" width="7" height="5" rx="1.5"/>' +
            '<rect class="ic-tile3" x="14" y="12" width="7" height="9" rx="1.5"/>' +
            '<rect class="ic-tile4" x="3" y="16" width="7" height="5" rx="1.5"/>',

        // Carrito: 2 cajitas caen dentro de la canasta y el carrito amortigua el impacto
        ventas:
            '<rect class="ic-cart-drop1" x="9.8" y="0.5" width="4.2" height="4.2" rx="0.9" fill="currentColor" fill-opacity="0.28"/>' +
            '<rect class="ic-cart-drop2" x="14.8" y="0" width="3.6" height="3.6" rx="0.8" fill="currentColor" fill-opacity="0.28"/>' +
            '<g class="ic-cart-body">' +
                '<path d="M2.05 2.05h2l2.66 12.42a2 2 0 0 0 2 1.58h9.78a2 2 0 0 0 1.95-1.57l1.65-7.43H5.12"/>' +
                '<circle class="ic-cart-w1" cx="8.5" cy="20.5" r="1.2"/>' +
                '<circle class="ic-cart-w2" cx="18.5" cy="20.5" r="1.2"/>' +
            '</g>',

        // Caja del dia: la gaveta inferior se abre hacia abajo y salta una moneda
        caja:
            '<circle class="ic-reg-coin" cx="12" cy="7.5" r="2.2" fill="currentColor" fill-opacity="0.25"/>' +
            '<path class="ic-reg-top" d="M3 10V7a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v3Z"/>' +
            '<g class="ic-reg-drawer">' +
                '<path d="M2 10h20v7a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2v-7Z"/>' +
                '<line x1="9" y1="14.5" x2="15" y2="14.5"/>' +
            '</g>',

        // Fiados / Clientes: el segundo usuario asoma suavemente
        clientes_credito:
            '<g class="ic-user-main">' +
                '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/>' +
                '<circle cx="9" cy="7" r="4"/>' +
            '</g>' +
            '<g class="ic-user-sub">' +
                '<path d="M22 21v-2a4 4 0 0 0-3-3.87"/>' +
                '<path d="M16 3.13a4 4 0 0 1 0 7.75"/>' +
            '</g>',

        // Prendas / Paquete: la tapa superior de la caja se abre y salta un destello/etiqueta
        productos:
            '<path class="ic-box-pop" d="M12 3.2l1.1 2.2 2.2 1.1-2.2 1.1L12 9.8l-1.1-2.2-2.2-1.1 2.2-1.1Z" fill="currentColor" stroke="none"/>' +
            '<g class="ic-box-base">' +
                '<path d="M3 8.5v7.5a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4a2 2 0 0 0 1-1.73V8.5"/>' +
                '<path d="M12 22V12"/>' +
            '</g>' +
            '<g class="ic-box-lid">' +
                '<path d="M21 8.5a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8.5L12 13l9-4.5Z"/>' +
                '<path d="m7.5 4.8 9 5.1"/>' +
            '</g>',

        // Stock (Portapapeles): el clip hace clic y las lineas se dibujan una por una
        inventario:
            '<rect class="ic-inv-clip" width="8" height="4" x="8" y="2" rx="1"/>' +
            '<path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/>' +
            '<path class="ic-inv-l1" d="M11 10.5h5"/>' +
            '<path class="ic-inv-l2" d="M11 14.5h5"/>' +
            '<path class="ic-inv-l3" d="M11 18.5h3.5"/>' +
            '<path class="ic-inv-d1" d="M8 10.5h.01"/>' +
            '<path class="ic-inv-d2" d="M8 14.5h.01"/>' +
            '<path class="ic-inv-d3" d="M8 18.5h.01"/>',

        // Lotes / Ingresos: las 3 capas se separan como ropa apilada y vuelven a acomodarse
        lotes:
            '<polygon class="ic-lay1" points="12 2 2 7 12 12 22 7 12 2"/>' +
            '<polyline class="ic-lay2" points="2 12 12 17 22 12"/>' +
            '<polyline class="ic-lay3" points="2 17 12 22 22 17"/>',

        // Kardex: la flecha gira hacia atras una vuelta y la aguja del reloj avanza
        kardex:
            '<g class="ic-k-arc">' +
                '<path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/>' +
                '<path d="M3 3v5h5"/>' +
            '</g>' +
            '<path class="ic-k-hand" d="M12 7v5l3.8 2"/>',

        // Categorias: etiqueta colgante que balancea desde su agujero
        categorias:
            '<g class="ic-tag-body">' +
                '<path d="M12 2H2v10l9.29 9.29c.94.94 2.48.94 3.42 0l6.58-6.58c.94-.94.94-2.48 0-3.42L12 2Z"/>' +
                '<circle cx="7" cy="7" r="1" fill="currentColor"/>' +
            '</g>',

        // Reportes: las 3 barras crecen escalonadamente desde abajo
        reportes:
            '<line class="ic-bar1" x1="6" x2="6" y1="20" y2="14"/>' +
            '<line class="ic-bar2" x1="12" x2="12" y1="20" y2="4"/>' +
            '<line class="ic-bar3" x1="18" x2="18" y1="20" y2="10"/>',

        // Opciones: engranaje gira limpiamente 120° una sola vez
        personalizacion:
            '<g class="ic-gear-wheel">' +
                '<circle cx="12" cy="12" r="3"/>' +
                '<path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z"/>' +
            '</g>',

        // Usuarios: escudo con check que se dibuja
        usuarios:
            '<path class="ic-sh-body" d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10"/>' +
            '<path class="ic-sh-chk" d="m9 12 2 2 4-4"/>',

        // Tienda: toldo salta y la puerta se abre brevemente
        store:
            '<g class="ic-st-roof">' +
                '<path d="m2 7 4.41-4.41A2 2 0 0 1 7.83 2h8.34a2 2 0 0 1 1.42.59L22 7"/>' +
                '<path d="M2 7h20v3a2 2 0 0 1-2 2 2.7 2.7 0 0 1-1.59-.63.7.7 0 0 0-.82 0A2.7 2.7 0 0 1 16 12a2.7 2.7 0 0 1-1.59-.63.7.7 0 0 0-.82 0A2.7 2.7 0 0 1 12 12a2.7 2.7 0 0 1-1.59-.63.7.7 0 0 0-.82 0A2.7 2.7 0 0 1 8 12a2.7 2.7 0 0 1-1.59-.63.7.7 0 0 0-.82 0A2.7 2.7 0 0 1 4 12a2 2 0 0 1-2-2V7"/>' +
            '</g>' +
            '<path d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8"/>' +
            '<path class="ic-st-door" d="M15 22v-4a2 2 0 0 0-2-2h-2a2 2 0 0 0-2 2v4"/>',

        // IA: estrella principal destella y la estrellita secundaria salta
        ai:
            '<path class="ic-ai-main" d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9L12 3z"/>' +
            '<path class="ic-ai-sub" d="M19 16l.9 2.1L22 19l-2.1.9L19 22l-.9-2.1L16 19l2.1-.9L19 16z"/>' +
            '<circle class="ic-ai-dot" cx="5.5" cy="4.5" r="1" fill="currentColor" stroke="none"/>',

        // Campana: oscila desde arriba y el badajo responde con un ligero retraso
        bell:
            '<path class="ic-bell-dome" d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/>' +
            '<path class="ic-bell-clapper" d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/>',

        // Pantalla completa: las 4 esquinas se expanden hacia afuera
        fullscreen_in:
            '<path class="ic-fs-tl" d="M8 3H5a2 2 0 0 0-2 2v3"/>' +
            '<path class="ic-fs-tr" d="M21 8V5a2 2 0 0 0-2-2h-3"/>' +
            '<path class="ic-fs-bl" d="M3 16v3a2 2 0 0 0 2 2h3"/>' +
            '<path class="ic-fs-br" d="M16 21h3a2 2 0 0 0 2-2v-3"/>',

        fullscreen_out:
            '<path class="ic-fs-tl" d="M8 3v3a2 2 0 0 1-2 2H3"/>' +
            '<path class="ic-fs-tr" d="M21 8h-3a2 2 0 0 1-2-2V3"/>' +
            '<path class="ic-fs-bl" d="M3 16h3a2 2 0 0 1 2 2v3"/>' +
            '<path class="ic-fs-br" d="M16 21v-3a2 2 0 0 1 2-2h3"/>',

        // Camara: el lente hace obturacion y destella el flash
        camera:
            '<path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3z"/>' +
            '<circle class="ic-cam-lens" cx="12" cy="13" r="3"/>' +
            '<circle class="ic-cam-flash" cx="18" cy="10" r="1" fill="currentColor" stroke="none"/>',

        // Papelera: la tapa se abre hacia arriba
        trash:
            '<g class="ic-trash-lid">' +
                '<path d="M3 6h18"/>' +
                '<path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/>' +
            '</g>' +
            '<path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/>',

        // Lapiz: traza un movimiento corto al escribir
        edit:
            '<g class="ic-edit-pen">' +
                '<path d="M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z"/>' +
                '<path d="m15 5 4 4"/>' +
            '</g>',

        // Impresora: la boleta sale hacia abajo por la ranura
        printer:
            '<polyline points="6 9 6 2 18 2 18 9"/>' +
            '<path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/>' +
            '<rect class="ic-prt-paper" width="12" height="8" x="6" y="14"/>',

        // Salir: la flecha se desliza hacia afuera
        logout:
            '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/>' +
            '<g class="ic-out-arrow">' +
                '<polyline points="16 17 21 12 16 7"/>' +
                '<line x1="21" x2="9" y1="12" y2="12"/>' +
            '</g>',

        // Sol y Luna
        sun:
            '<circle class="ic-sun-core" cx="12" cy="12" r="4"/>' +
            '<g class="ic-sun-rays">' +
                '<path d="M12 2v2"/><path d="M12 20v2"/><path d="m4.93 4.93 1.41 1.41"/><path d="m17.66 17.66 1.41 1.41"/>' +
                '<path d="M2 12h2"/><path d="M20 12h2"/><path d="m6.34 17.66-1.41 1.41"/><path d="m19.07 4.93-1.41 1.41"/>' +
            '</g>',
        moon: '<path class="ic-moon-body" d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/>',

        // Plus gira 90° una sola vez
        plus: '<g class="ic-plus-cross"><path d="M5 12h14"/><path d="M12 5v14"/></g>',

        // Check se dibuja
        check: '<polyline class="ic-chk-path" points="20 6 9 17 4 12"/>',

        // Refresh gira 1 vuelta
        refresh:
            '<g class="ic-ref-spin">' +
                '<path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8"/><path d="M21 3v5h-5"/>' +
                '<path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16"/><path d="M8 16H3v5"/>' +
            '</g>',

        // Sliders se deslizan
        sliders:
            '<line x1="4" x2="4" y1="21" y2="14"/><line x1="4" x2="4" y1="10" y2="3"/>' +
            '<line x1="12" x2="12" y1="21" y2="12"/><line x1="12" x2="12" y1="8" y2="3"/>' +
            '<line x1="20" x2="20" y1="21" y2="16"/><line x1="20" x2="20" y1="12" y2="3"/>' +
            '<line class="ic-sl1" x1="2" x2="6" y1="14" y2="14"/>' +
            '<line class="ic-sl2" x1="10" x2="14" y1="8" y2="8"/>' +
            '<line class="ic-sl3" x1="18" x2="22" y1="16" y2="16"/>',

        // Alert parpadea el signo de exclamacion
        alert:
            '<path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z"/>' +
            '<g class="ic-al-mark"><line x1="12" x2="12" y1="9" y2="13"/><line x1="12" x2="12.01" y1="17" y2="17"/></g>',

        share: '<circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><line x1="8.59" x2="15.42" y1="13.51" y2="17.49"/><line x1="15.41" x2="8.59" y1="6.51" y2="10.49"/>',
        menu: '<line x1="4" x2="20" y1="12" y2="12"/><line x1="4" x2="20" y1="6" y2="6"/><line x1="4" x2="20" y1="18" y2="18"/>',
        shield: '<path class="ic-sh-body" d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10"/>',
        search: '<circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/>',
        pdf: '<path d="M14.5 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7.5L14.5 2z"/><polyline points="14 2 14 8 20 8"/><g class="ic-dl-arr"><path d="M12 18v-6"/><path d="m9 15 3 3 3-3"/></g>',
        excel: '<rect width="18" height="18" x="3" y="3" rx="2"/><path d="M3 9h18"/><path d="M3 15h18"/><path d="M9 3v18"/>',
        trending: '<polyline class="ic-trend-line" points="22 7 13.5 15.5 8.5 10.5 2 17"/><polyline points="16 7 22 7 22 13"/>',
        wallet: '<path d="M21 12V7H5a2 2 0 0 1 0-4h14v4"/><path d="M3 5v14a2 2 0 0 0 2 2h16v-5"/><path class="ic-wal-flap" d="M18 12a2 2 0 0 0 0 4h4v-4Z"/>',
        receipt: '<path d="M4 2v20l2-1 2 1 2-1 2 1 2-1 2 1 2-1 2 1V2l-2 1-2-1-2 1-2-1-2 1-2-1-2 1Z"/><path d="M16 8h-6a2 2 0 1 0 0 4h4a2 2 0 1 1 0 4H8"/><path d="M12 17.5v-11"/>',
        ban: '<circle cx="12" cy="12" r="10"/><path d="m4.9 4.9 14.2 14.2"/>',
        phone: '<path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"/>',
        qr: '<rect width="5" height="5" x="3" y="3" rx="1"/><rect width="5" height="5" x="16" y="3" rx="1"/><rect width="5" height="5" x="3" y="16" rx="1"/><path d="M21 16h-3a2 2 0 0 0-2 2v3"/><path d="M21 21v.01"/><path d="M12 7v3a2 2 0 0 1-2 2H7"/><path d="M3 12h.01"/><path d="M12 3h.01"/><path d="M12 16v.01"/><path d="M16 12h1"/><path d="M21 12v.01"/><path d="M12 21v-1"/>',
        scan: '<path d="M3 7V5a2 2 0 0 1 2-2h2"/><path d="M17 3h2a2 2 0 0 1 2 2v2"/><path d="M21 17v2a2 2 0 0 1-2 2h-2"/><path d="M7 21H5a2 2 0 0 1-2-2v-2"/><line class="ic-scan-beam" x1="7" x2="17" y1="12" y2="12"/>',
        upload: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><g class="ic-up-arr"><polyline points="17 8 12 3 7 8"/><line x1="12" x2="12" y1="3" y2="15"/></g>',
        download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><g class="ic-dl-arr"><polyline points="7 10 12 15 17 10"/><line x1="12" x2="12" y1="15" y2="3"/></g>',
        info: '<circle cx="12" cy="12" r="9.5"/><line x1="12" y1="16" x2="12" y2="11.5"/><circle cx="12" cy="8.2" r="0.8" fill="currentColor" stroke="none"/>'
    };

    function get(name, size = 16, cls = '') {
        const p = PATHS[name] || PATHS.dashboard;
        return `<svg class="ui-ico ${cls}" data-ico="${name}" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${p}</svg>`;
    }

    // One-shot trigger per hover entry or click/tap — never infinite!
    const INTERACTIVE_SEL = '.nav-item, .icon-btn, .tab-btn, .mbn-item, .ui-btn, .quick-tile';
    const timers = new WeakMap();

    function playOnce(svg, forceRestart = false) {
        if (!svg) return;
        if (!forceRestart && svg.classList.contains('ico-play')) return;
        const prevTimer = timers.get(svg);
        if (prevTimer) clearTimeout(prevTimer);
        svg.classList.remove('ico-play');
        void svg.getBoundingClientRect();
        svg.classList.add('ico-play');
        const t = setTimeout(() => {
            svg.classList.remove('ico-play');
            timers.delete(svg);
        }, 860);
        timers.set(svg, t);
    }

    if (!window.__icoAnimBound) {
        window.__icoAnimBound = true;
        document.addEventListener('mouseover', (e) => {
            const el = e.target && e.target.closest ? e.target.closest(INTERACTIVE_SEL) : null;
            if (!el) return;
            // Only fire when cursor genuinely enters the button from outside
            if (e.target && e.target.closest && e.target.closest('.opt-info-btn')) return;
            if (e.relatedTarget && el.contains(e.relatedTarget)) return;
            const svg = el.querySelector('svg.ui-ico');
            if (svg) playOnce(svg, false);
        });

        document.addEventListener('click', (e) => {
            const el = e.target && e.target.closest ? e.target.closest(INTERACTIVE_SEL) : null;
            if (!el) return;
            const svg = el.querySelector('svg.ui-ico');
            if (svg) playOnce(svg, true);
        });
    }

    return { get, playOnce };
})();
