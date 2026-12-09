window.PdfExport = (() => {
    function pdfEscape(str) {
        return String(str ?? '')
            .normalize('NFD')
            .replace(/[\u0300-\u036f]/g, '')
            .replace(/[^\x20-\x7E]/g, ' ')
            .replace(/\\/g, '\\\\')
            .replace(/\(/g, '\\(')
            .replace(/\)/g, '\\)');
    }

    function wrapLine(text, maxChars = 40) {
        const clean = String(text ?? '').replace(/\s+/g, ' ').trim();
        if (!clean) return [''];
        const words = clean.split(' ');
        const lines = [];
        let cur = '';
        for (const w of words) {
            if (!cur) cur = w;
            else if ((cur.length + 1 + w.length) <= maxChars) cur += ' ' + w;
            else { lines.push(cur); cur = w; }
        }
        if (cur) lines.push(cur);
        return lines;
    }

    function buildBoletaPdfBlob(venta, ui) {
        const sym = ui?.simbolo_moneda || 'S/';
        const fmt = (n) => `${sym} ${Number(n || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
        const nombre = String(ui?.nombre_bodega || 'AF SYSTEM').toUpperCase();

        const lines = [];
        const add = (t, b = false, c = false, s = 9) => lines.push({ t, b, c, s });

        for (const l of wrapLine(nombre, 28)) add(l, true, true, 11);
        if (ui?.ruc) add('RUC: ' + ui.ruc, false, true, 8);
        if (ui?.direccion) for (const l of wrapLine(ui.direccion, 36)) add(l, false, true, 8);
        if (ui?.telefono) add('Tel: ' + ui.telefono, false, true, 8);

        add('----------------------------------------', false, true, 8);
        add('BOLETA DE VENTA', true, true, 10);
        add(String(venta.codigo_venta || 'VTA'), true, true, 9);
        add('Fecha: ' + String(venta.creado_en || '').slice(0, 16).replace('T', ' '), false, true, 8);
        add('----------------------------------------', false, true, 8);

        const cli = venta.clientes_credito?.nombre_completo || 'Publico general';
        const vend = venta.usuarios?.apodo || venta.usuarios?.nombre || 'Operador';
        add('Cliente: ' + cli, false, false, 8);
        add('Atendio: ' + vend, false, false, 8);
        add('----------------------------------------', false, true, 8);
        add('CANT  PRENDA                      SUBTOT', true, false, 8);

        for (const d of (venta.venta_detalles || [])) {
            let pName = d.productos?.nombre || d.nombre || 'Prenda';
            const meta = [d.productos?.talla, d.productos?.color].filter(Boolean);
            if (meta.length) pName += ` (${meta.join('/')})`;
            const qty = String(Number(d.cantidad || 1)).padEnd(5, ' ');
            const sub = fmt(d.subtotal);
            const wrapped = wrapLine(pName, 24);
            add(qty + wrapped[0].padEnd(24, ' ') + sub.padStart(11, ' '), false, false, 8);
            for (let i = 1; i < wrapped.length; i++) add('      ' + wrapped[i], false, false, 8);
        }

        add('----------------------------------------', false, true, 8);
        const padRow = (k, v) => k.padEnd(26, ' ') + v.padStart(14, ' ');
        if (Number(venta.descuento || 0) > 0) {
            add(padRow('Subtotal:', fmt(venta.subtotal)), false, false, 8);
            add(padRow('Descuento:', '-' + fmt(venta.descuento)), false, false, 8);
        }
        add(padRow('TOTAL A PAGAR:', fmt(venta.total)), true, false, 10);

        const payMap = { EFECTIVO: 'Efectivo', YAPE: 'Yape', PLIN: 'Plin', YAPE_PLIN: 'Yape / Plin', BCP: 'BCP', TARJETA: 'Tarjeta', MIXTO: 'Combinado', FIADO: 'Fiado' };
        if (Array.isArray(venta.pagos) && venta.pagos.length) {
            for (const pg of venta.pagos) add(padRow('Pago ' + (payMap[pg.metodo] || pg.metodo) + ':', fmt(pg.monto)), false, false, 8);
        } else {
            add(padRow('Pago:', payMap[venta.tipo_pago] || venta.tipo_pago || 'Efectivo'), false, false, 8);
        }
        if (Number(venta.vuelto || 0) > 0) add(padRow('Vuelto:', fmt(venta.vuelto)), false, false, 8);
        add('----------------------------------------', false, true, 8);
        add('Gracias por su compra!', true, true, 9);
        if (ui?.lema) for (const l of wrapLine(ui.lema, 36)) add(l, false, true, 7);

        const pageW = 226.77;
        const lineH = 12.2;
        const pageH = Math.max(250, 36 + lines.length * lineH);
        let stream = '';
        let y = pageH - 22;
        for (const ln of lines) {
            const font = ln.b ? '/F2' : '/F1';
            const txt = pdfEscape(ln.t);
            const estW = txt.length * (ln.s * 0.54);
            const x = ln.c ? Math.max(8, (pageW - estW) / 2) : 10;
            stream += `BT ${font} ${ln.s} Tf ${x.toFixed(2)} ${y.toFixed(2)} Td (${txt}) Tj ET\n`;
            y -= lineH;
        }

        const objs = [
            '1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj',
            '2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj',
            `3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageW.toFixed(2)} ${pageH.toFixed(2)}] /Resources << /Font << /F1 4 0 R /F2 5 0 R >> >> /Contents 6 0 R >> endobj`,
            '4 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Courier >> endobj',
            '5 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Courier-Bold >> endobj',
            `6 0 obj << /Length ${stream.length} >>\nstream\n${stream}endstream\nendobj`
        ];

        let pdf = '%PDF-1.4\n';
        const offsets = [0];
        for (const obj of objs) {
            offsets.push(pdf.length);
            pdf += obj + '\n';
        }
        const xrefPos = pdf.length;
        pdf += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n`;
        for (let i = 1; i <= objs.length; i++) {
            pdf += String(offsets[i]).padStart(10, '0') + ' 00000 n \n';
        }
        pdf += `trailer << /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xrefPos}\n%%EOF`;

        return new Blob([pdf], { type: 'application/pdf' });
    }

    function downloadBlob(blob, filename) {
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        setTimeout(() => { a.remove(); URL.revokeObjectURL(url); }, 1500);
    }

    function openPrintableReport(title, headers, rows, ui) {
        const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
        const w = window.open('', '_blank', 'width=980,height=720');
        if (!w) return;
        w.document.write(`<!DOCTYPE html><html lang="es"><head><meta charset="UTF-8"><title>${esc(title)}</title>
            <style>
                body { font-family: Arial, sans-serif; color: #0f172a; padding: 24px; }
                h1 { font-size: 18px; margin: 0 0 4px; }
                .sub { color: #64748b; font-size: 12px; margin-bottom: 16px; }
                table { width: 100%; border-collapse: collapse; font-size: 12px; }
                th, td { border: 1px solid #cbd5e1; padding: 7px 9px; text-align: left; }
                th { background: #f1f5f9; font-weight: 700; }
                tr:nth-child(even) td { background: #f8fafc; }
                @media print { .no-print { display: none; } }
            </style></head><body>
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px;">
                <div>
                    <h1>${esc(ui?.nombre_bodega || 'AF SYSTEM')} — ${esc(title)}</h1>
                    <div class="sub">Generado: ${new Date().toLocaleString('es-PE')} · AF SYSTEM</div>
                </div>
                <button class="no-print" onclick="window.print()" style="padding:8px 14px;cursor:pointer;">Imprimir / Guardar PDF</button>
            </div>
            <table>
                <thead><tr>${headers.map(h => `<th>${esc(h)}</th>`).join('')}</tr></thead>
                <tbody>${rows.length ? rows.map(r => `<tr>${r.map(c => `<td>${esc(c)}</td>`).join('')}</tr>`).join('') : `<tr><td colspan="${headers.length}">Sin registros.</td></tr>`}</tbody>
            </table>
            <script>setTimeout(() => window.print(), 250);<\/script>
        </body></html>`);
        w.document.close();
    }

    function downloadExcel(filename, title, headers, rows) {
        const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
        const html = `<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel"><head><meta charset="UTF-8"></head><body>
            <h3>${esc(title)}</h3>
            <table border="1">
                <thead><tr>${headers.map(h => `<th style="background:#0f172a;color:#fff;">${esc(h)}</th>`).join('')}</tr></thead>
                <tbody>${rows.map(r => `<tr>${r.map(c => `<td>${esc(c)}</td>`).join('')}</tr>`).join('')}</tbody>
            </table></body></html>`;
        downloadBlob(new Blob(['\ufeff' + html], { type: 'application/vnd.ms-excel;charset=utf-8' }), filename.endsWith('.xls') ? filename : (filename + '.xls'));
    }

    async function handleExportLink(href) {
        if (!window.CloudEngine) return;
        const u = new URL(href, location.href);
        const path = u.pathname;

        if (path.endsWith('boleta_pdf.php')) {
            const vid = u.searchParams.get('id');
            const res = await window.CloudEngine.request('api/ventas.php?id=' + encodeURIComponent(vid), 'GET');
            if (!res?.venta) return;
            const ui = window.APP_BOOT?.ui || {};
            const blob = buildBoletaPdfBlob(res.venta, ui);
            downloadBlob(blob, `boleta_${res.venta.codigo_venta || vid}.pdf`);
            return;
        }

        if (path.endsWith('exportar.php')) {
            const tipo = u.searchParams.get('tipo') || 'inventario';
            const formato = u.searchParams.get('formato') || 'pdf';
            const desde = u.searchParams.get('desde') || '';
            const hasta = u.searchParams.get('hasta') || '';
            const ui = window.APP_BOOT?.ui || {};
            const sym = ui.simbolo_moneda || 'S/';
            const m = (n) => `${sym} ${Number(n || 0).toFixed(2)}`;

            let title = 'Reporte';
            let headers = [];
            let rows = [];

            if (tipo === 'inventario') {
                const d = await window.CloudEngine.request('api/productos.php?mode=inventario', 'GET');
                title = 'Inventario Valorizado';
                headers = ['Código', 'Prenda', 'Talla', 'Color', 'Categoría', 'Compra', 'Venta', 'Stock', 'Valor Venta', 'Estado'];
                rows = (d.inventario || []).map(i => [i.codigo_barras, i.nombre, i.talla || 'Única', i.color || '-', i.categoria || 'General', m(i.precio_compra), m(i.precio_venta), i.stock_actual, m(i.valor_inventario_venta), i.estado_stock]);
            } else if (tipo === 'lotes') {
                const d = await window.CloudEngine.request('api/lotes.php', 'GET');
                title = 'Ingresos y Colecciones';
                headers = ['Código', 'Prenda', 'Inicial', 'Actual', 'Costo Unit.', 'Proveedor', 'Estado'];
                rows = (d.lotes || []).map(l => [l.codigo_lote, l.productos?.nombre || '', l.cantidad_inicial, l.cantidad_actual, m(l.costo_unitario), l.proveedor || '-', l.estado]);
            } else if (tipo === 'kardex') {
                const d = await window.CloudEngine.request(`api/kardex.php?desde=${encodeURIComponent(desde)}&hasta=${encodeURIComponent(hasta)}`, 'GET');
                title = 'Kardex de Movimientos';
                headers = ['Fecha', 'Prenda', 'Movimiento', 'Cantidad', 'Stock Ant.', 'Stock Post.', 'Motivo'];
                rows = (d.movimientos || []).map(k => [String(k.creado_en || '').slice(0, 16), k.productos?.nombre || '', k.tipo_movimiento, k.cantidad, k.stock_anterior, k.stock_posterior, k.motivo || '']);
            } else if (tipo === 'caja_historial') {
                const d = await window.CloudEngine.request('api/caja.php', 'GET');
                title = 'Historial de Cierres de Caja';
                headers = ['Apertura', 'Cierre', 'Efectivo', 'Digital', 'Fiado', 'Ganancia', 'Declarado', 'Diferencia'];
                rows = (d.historial || []).map(h => [String(h.fecha_apertura || '').slice(0, 16), String(h.fecha_cierre || '').slice(0, 16), m(h.total_ventas_efectivo), m(h.total_ventas_digital), m(h.total_ventas_credito), m(h.ganancia_bruta_dia), m(h.monto_cierre_declarado), m(h.diferencia_caja)]);
            } else if (tipo.startsWith('fiados')) {
                const d = await window.CloudEngine.request('api/clientes.php', 'GET');
                title = 'Cartera de Fiados';
                headers = ['Cliente', 'Teléfono', 'Documento', 'Límite', 'Deuda Actual'];
                rows = (d.clientes || []).map(c => [c.nombre_completo, c.telefono || '-', c.documento_identidad || '-', m(c.limite_credito), m(c.deuda_actual)]);
            } else {
                const d = await window.CloudEngine.request(`api/ventas.php?desde=${encodeURIComponent(desde)}&hasta=${encodeURIComponent(hasta)}`, 'GET');
                title = 'Reporte de Ventas';
                headers = ['Boleta', 'Fecha', 'Pago', 'Subtotal', 'Descuento', 'Total', 'Ganancia', 'Estado'];
                rows = (d.ventas || []).map(v => [v.codigo_venta, String(v.creado_en || '').slice(0, 16), v.tipo_pago, m(v.subtotal), m(v.descuento), m(v.total), m(v.ganancia_venta), v.estado]);
            }

            if (formato === 'excel') {
                downloadExcel(`${tipo}_${new Date().toISOString().slice(0, 10)}.xls`, title, headers, rows);
            } else {
                openPrintableReport(title, headers, rows, ui);
            }
        }
    }

    document.addEventListener('click', (e) => {
        const a = e.target?.closest?.('a[href]');
        if (!a) return;
        const href = a.getAttribute('href') || '';
        if (href.includes('api/boleta_pdf.php') || href.includes('api/exportar.php')) {
            e.preventDefault();
            handleExportLink(href).catch((err) => window.AppAPI?.toast?.(err.message || 'Error exportando', 'error'));
        }
    });

    return { buildBoletaPdfBlob, downloadBlob, openPrintableReport, downloadExcel, handleExportLink };
})();
