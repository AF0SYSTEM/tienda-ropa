window.IAEngine = (() => {
    function damLev(a, b) {
        const la = a.length, lb = b.length;
        if (a === b) return 0;
        if (Math.abs(la - lb) > 2) return 99;
        const d = Array.from({ length: la + 1 }, () => new Array(lb + 1).fill(0));
        for (let i = 0; i <= la; i++) d[i][0] = i;
        for (let j = 0; j <= lb; j++) d[0][j] = j;
        for (let i = 1; i <= la; i++) {
            for (let j = 1; j <= lb; j++) {
                const cost = a[i - 1] === b[j - 1] ? 0 : 1;
                let v = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + cost);
                if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
                    v = Math.min(v, d[i - 2][j - 2] + cost);
                }
                d[i][j] = v;
            }
        }
        return d[la][lb];
    }

    function normBase(s) {
        return String(s || '')
            .toLowerCase()
            .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
            .replace(/([a-z])\1{2,}/g, '$1')
            .replace(/[^a-z0-9\s%.,+\-/*]/g, ' ')
            .replace(/\s+/g, ' ')
            .trim();
    }

    const SLANG = {
        q: 'que', k: 'que', ke: 'que', qe: 'que', xq: 'porque', pq: 'porque', xque: 'porque',
        tmb: 'tambien', tb: 'tambien', pa: 'para', nd: 'nada', kiero: 'quiero', qiero: 'quiero',
        kuanto: 'cuanto', cnto: 'cuanto', tngo: 'tengo', ay: 'hay', ai: 'hay', toy: 'estoy',
        bn: 'bien', ola: 'hola', qien: 'quien', kien: 'quien', stok: 'stock', stoc: 'stock',
        vntas: 'ventas', vnta: 'venta', ganansia: 'ganancia', ganansias: 'ganancias',
        permizo: 'permiso', permizos: 'permisos', presio: 'precio', taya: 'talla', tayas: 'tallas',
        komo: 'como', hbalo: 'hablo', ablas: 'hablas', ablo: 'hablo', entiends: 'entiendes',
        vnder: 'vender', venddor: 'vendedor', bendedor: 'vendedor', admn: 'admin', buelto: 'vuelto'
    };

    const FILLERS = new Set([
        'xd', 'xdd', 'jaja', 'jajaja', 'jeje', 'jsjs', 'haha', 'lol', 'ga', 'gaa',
        'bro', 'causa', 'mano', 'amigo', 'amiga', 'crack', 'jefe', 'bot', 'ia',
        'porfa', 'oye', 'oe', 'ey', 'hey', 'ps', 'pues', 'nomas', 'weon', 'wey', 'pe'
    ]);

    const VOCAB = [
        'hola', 'buenas', 'buenos', 'tardes', 'noches', 'gracias', 'adios', 'chao',
        'permiso', 'permisos', 'limite', 'limites', 'restriccion', 'puedo', 'hacer', 'acceso',
        'rol', 'vendedor', 'vendedores', 'empleado', 'admin', 'administrador', 'cuenta', 'perfil',
        'hablo', 'hablas', 'dices', 'digo', 'entiendes', 'idea', 'equivocaste', 'tonto', 'tonta', 'chiste',
        'venta', 'ventas', 'vendi', 'vendio', 'vender', 'cobrar', 'ganancia', 'ganancias', 'gane', 'margen', 'costo',
        'puntaje', 'nota', 'califica', 'cuanto', 'cuantos', 'hoy', 'ayer', 'semana', 'mes', 'compara', 'resumen', 'consejo',
        'caja', 'cajon', 'arqueo', 'apertura', 'cierre', 'vuelto', 'yape', 'plin', 'efectivo', 'tarjeta', 'bcp',
        'fiado', 'fiados', 'deuda', 'deudas', 'debe', 'cliente', 'clientes', 'abono',
        'ropa', 'prenda', 'prendas', 'producto', 'catalogo', 'inventario', 'stock', 'agotado', 'falta', 'faltan', 'reponer',
        'talla', 'tallas', 'color', 'colores', 'marca', 'categoria', 'precio', 'cuesta', 'barato', 'caro',
        'descuento', 'rebaja', 'oferta', 'promo', 'liquidar', 'estrella', 'ranking',
        'combina', 'combinar', 'outfit', 'look', 'lavar', 'encoge', 'oversize', 'baggy', 'slim', 'equivalencia',
        'clima', 'frio', 'calor', 'llueve', 'tienda', 'boutique', 'codigo', 'moneda', 'soles', 'euros', 'dolares',
        'celular', 'camara', 'escanear', 'qr', 'solicitud', 'solicitudes', 'aprobar', 'cifrado', 'seguridad', 'seguro',
        'linea', 'conectado', 'equipo', 'quien', 'fisica', 'cuantica', 'programacion', 'python', 'javascript', 'bitcoin',
        'cansado', 'aburrido', 'hambre', 'hora', 'fecha', 'ayuda'
    ];
    const VOCAB_SET = new Set(VOCAB);

    function parseInput(raw) {
        const clean = normBase(raw);
        const parts = clean ? clean.split(' ') : [];
        const corrected = [];
        const core = [];
        let hasLaugh = false;

        for (let tok of parts) {
            if (SLANG[tok]) tok = SLANG[tok];
            if (tok === 'ga' || tok === 'gaa') continue;
            if (['xd', 'xdd', 'jaja', 'jajaja', 'jeje', 'jsjs', 'haha', 'lol'].includes(tok)) {
                hasLaugh = true;
                corrected.push(tok);
                continue;
            }
            if (tok.length >= 4 && /^[a-z]+$/.test(tok) && !VOCAB_SET.has(tok)) {
                let best = tok;
                for (const vw of VOCAB) {
                    if (Math.abs(vw.length - tok.length) > 1) continue;
                    if (damLev(tok, vw) === 1) { best = vw; break; }
                }
                tok = best;
            }
            corrected.push(tok);
            if (!FILLERS.has(tok)) core.push(tok);
        }
        return { clean, text: corrected.join(' '), core: core.join(' '), tokens: core, hasLaugh };
    }

    const pick = (arr, recent = []) => {
        const fresh = arr.filter(x => !recent.includes(x));
        const pool = fresh.length ? fresh : arr;
        return pool[Math.floor(Math.random() * pool.length)];
    };

    const contains = (txt, list) => list.some(p =>
        p.includes(' ') ? txt.includes(p) : new RegExp(`\\b${p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`).test(txt)
    );

    const hasPrefix = (toks, prefs) => toks.some(t => prefs.some(p => t === p || (p.length >= 4 && t.startsWith(p))));

    async function answer({ pregunta, historial = [], ctx = {} }, storeData) {
        const { user, isAdmin, tienda, ui, productos, ventas, clientes, cajaAbierta, onlineUsers } = storeData;
        const botName = ui?.ia_config?.nombre_ia || 'Asistente de Moda';
        const tiendaNombre = ui?.nombre_bodega || tienda?.nombre || 'tu tienda';
        const rawName = String(user?.apodo || user?.nombre || '').trim();
        const apodo = (!rawName || /^administrador/i.test(rawName)) ? 'jefe' : rawName.split(/\s+/)[0];
        const sym = ui?.simbolo_moneda || 'S/';
        const monedaIso = ui?.moneda || 'PEN';
        const fmt = (n) => `${sym} ${Number(n || 0).toLocaleString('es-PE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
        const fmtQ = (n) => String(Number(Number(n || 0).toFixed(2)));

        const recentBot = historial.slice(-8).filter(h => h.role === 'bot').map(h => h.text);
        let parsed = parseInput(pregunta);
        const ctxOut = {
            last_topic: ctx.last_topic || '',
            last_product_id: ctx.last_product_id || null,
            pending_followup: ''
        };

        const done = (msg, sugs = [], patch = {}) => ({
            respuesta: msg,
            sugerencias: sugs,
            ctx: { ...ctxOut, ...patch },
            timestamp: new Date().toTimeString().slice(0, 5)
        });

        const pending = String(ctx.pending_followup || '').trim();
        if (pending && /^(si|dale|ya|claro|a ver|dime|muestra|muestrame|obvio|va|ok|okey|bueno)$/.test(parsed.core)) {
            parsed = parseInput(pending);
        } else if (pending && /^(no|nop|nope|nah|nel|dejalo|luego|nada|tranqui)$/.test(parsed.core)) {
            return done(pick(['Listo, tranqui. Cuando quieras seguimos.', `Perfecto **${apodo}**, aquí sigo atento.`], recentBot));
        }

        const q = parsed.text;
        const qCore = parsed.core;
        const toks = parsed.tokens;
        const hora = new Date().getHours();
        const saludoHora = hora < 12 ? 'buenos días' : (hora < 19 ? 'buenas tardes' : 'buenas noches');

        // 1. Meta apology / frustration
        if (contains(q, ['tienes idea de lo que', 'sabes de lo que te hablo', 'entiendes lo que', 'me entiendes', 'no entendiste', 'te equivocaste', 'respondes cualquier cosa', 'no me entiendes'])) {
            return done(pick([
                `Mala mía **${apodo}** 😅, ahí me desubiqué. Dime directo qué necesitas (tus **permisos**, **ventas**, **tallas**, **cifrado** o **caja**) y te respondo al toque.`,
                `Perdón, ahí me enredé 😅. Repítemelo en corto y te doy el dato exacto sin rodeos.`
            ], recentBot), isAdmin ? ['¿Cómo vamos hoy?', '¿Qué tallas faltan?'] : ['¿Qué permisos tengo?', '¿Cómo vamos hoy?']);
        }

        // 2. Permissions & limits
        if (contains(qCore, ['permiso', 'permisos', 'limite', 'limites', 'restriccion', 'que puedo hacer', 'que no puedo hacer', 'como vendedor', 'siendo vendedor', 'mi rol', 'puedo ver ganancias']) && !contains(qCore, ['quien vendio', 'en linea'])) {
            if (isAdmin) {
                return done(`Eres **Administrador**, tienes **control total** sin límites: ves ganancias y costos, editas prendas y stock, cambias moneda o QR de Yape, gestionas el **cifrado AES-256-GCM**, apruebas solicitudes de vendedores y ves todos los reportes.`, ['¿Cómo vamos hoy?', '¿Cuál es el ID de la tienda?']);
            }
            const perms = user?.permisos || {};
            const map = { ventas: 'Vender y cobrar', caja: 'Caja del día', clientes_credito: 'Fiados y abonos', productos: 'Prendas', inventario: 'Ver Stock', categorias: 'Categorías' };
            const allow = Object.entries(map).filter(([k]) => perms[k]).map(([, v]) => v);
            return done(`Como **Vendedor** tienes acceso a: **${allow.join(', ') || 'consultas básicas'}**.\nTus límites (solo para el Administrador): no ves **ganancias netas, costos ni márgenes**, tampoco **Reportes**, **Opciones**, **eliminar usuarios** ni **aprobar solicitudes**.`, ['¿Cómo vamos hoy?', '¿Cómo está la caja?']);
        }

        // 3. Encryption / Security info
        if (contains(qCore, ['cifrado', 'encriptado', 'seguridad', 'es seguro', 'aes', 'robar datos', 'hackear'])) {
            return done(`Tus datos sensibles (clientes, teléfonos, DNI, RUC, direcciones y notas) se cifran en tu navegador con **AES-256-GCM** y **PBKDF2 (250,000 iteraciones)** antes de salir a internet, igual que los chats cifrados. En **Opciones → Seguridad (E2EE)** puedes poner tu clave maestra personal y probarlo en vivo.`);
        }

        // 4. Identity / Store / ID
        if (contains(qCore, ['quien soy', 'mi cuenta', 'mi correo'])) {
            return done(`Eres **${user?.nombre || apodo}** (@${user?.username || 'user'})${user?.email ? ` · ${user.email}` : ''}, en modo **${isAdmin ? 'Administrador' : 'Vendedor'}** dentro de **${tiendaNombre}**.`);
        }
        if (contains(qCore, ['id de la tienda', 'codigo de la tienda', 'codigo especial', 'id especial', 'en que tienda estoy'])) {
            if (isAdmin && tienda?.codigo_acceso) {
                return done(`Estás en **${tiendaNombre}**. Su ID especial es **\`${tienda.codigo_acceso}\`** y la moneda activa es **${monedaIso} (${sym})**.`);
            }
            return done(`Estás en **${tiendaNombre}** (moneda activa: **${monedaIso} · ${sym}**).`);
        }

        // 5. Pure greetings & human small talk
        if (/^(hola|holi|buenas|buenos dias|buenas tardes|buenas noches|wena|habla|que onda|que tal|saludos|hi)(\s+(que tal|como estas|todo bien))?$/.test(qCore) || (!qCore && /\b(hola|buenas|ey|hey)\b/.test(q))) {
            return done(pick([
                `¡Hola **${apodo}**! ¿Qué revisamos hoy en **${tiendaNombre}**?`,
                `¡Buenas, **${apodo}**! ${saludoHora}. Dime qué necesitas ver.`,
                `¡Hey **${apodo}**! Aquí ando atento al mostrador 😄. ¿Vemos ventas o alguna talla?`
            ], recentBot), ['¿Cómo vamos hoy?', '¿Qué tallas faltan?']);
        }
        if (/^(como estas|como andas|todo bien|que haces|estas ahi|que cuentas)$/.test(qCore)) {
            return done(pick([
                `Todo tranquilo **${apodo}**, cuidando el stock 😄. ¿Tú qué tal?`,
                `Al 100%, sin sueño y atento a la caja. ¿Vemos cómo va el día?`
            ], recentBot), ['¿Cómo vamos hoy?', '¿Qué prenda sale más?']);
        }
        if (/^(gracias|muchas gracias|genial|excelente|perfecto|buenazo|chevere|listo|ok|okey|vale)$/.test(qCore)) {
            return done(pick([`De nada, **${apodo}** 👍.`, '¡A la orden! Aquí sigo si necesitas otro dato.'], recentBot));
        }
        if (!qCore && parsed.hasLaugh) {
            return done(pick(['Jaja 😄 ¿revisamos algo de la tienda?', 'Jajaja dale 🔥. Dime qué chequeamos.'], recentBot));
        }
        if (/^(adios|chao|chau|nos vemos|hasta luego|bye)$/.test(qCore)) {
            return done(`¡Nos vemos, **${apodo}**! Que siga buena la venta 👋.`);
        }
        if (contains(qCore, ['quien eres', 'como te llamas', 'que eres'])) {
            return done(`Soy **${botName}**, el asistente interno de **${tiendaNombre}**. No sé de física ni internet, pero me sé tus ventas, tallas, combinaciones de ropa, permisos y seguridad.`);
        }
        if (contains(qCore, ['fisica', 'cuantica', 'relatividad', 'programacion', 'python', 'javascript', 'bitcoin', 'politica', 'futbol'])) {
            return done(pick([
                `Uy no, de eso soy completamente ignorante 😅. A mí pregúntame de ropa, tallas o lo que pasa en **${tiendaNombre}**.`,
                `Jaja ahí sí me mataste 😂, cero ciencia ni código por aquí. Mejor hablemos de tus prendas o ventas.`
            ], recentBot));
        }
        if (contains(qCore, ['chiste', 'hazme reir'])) {
            return done('¿Cuál es la prenda más segura de la tienda? El **jean**... porque siempre anda bien ajustado a la situación 😄.');
        }
        if (contains(qCore, ['que hora es', 'dime la hora'])) {
            return done(`Son las **${new Date().toLocaleTimeString('es-PE', { hour: '2-digit', minute: '2-digit' })}** ahorita.`);
        }

        // 6. Cashier math
        const vm = q.match(/vuelto\s+de\s+(\d+(?:\.\d+)?)\s+(?:si|con|para|de|cuesta|paga|cobra)?\s*(\d+(?:\.\d+)?)/);
        if (vm) {
            let a = Number(vm[1]), b = Number(vm[2]);
            if (a < b) [a, b] = [b, a];
            return done(`Si paga con ${fmt(a)} y el total es ${fmt(b)}, su vuelto es **${fmt(a - b)}**.`);
        }
        const pm = q.match(/(\d+(?:\.\d+)?)\s*(?:%|por ciento)\s+de\s+(\d+(?:\.\d+)?)/);
        if (pm) {
            const pct = Number(pm[1]), base = Number(pm[2]);
            const desc = +(base * pct / 100).toFixed(2);
            return done(`El **${pct}%** de ${fmt(base)} es **${fmt(desc)}** (con descuento queda en **${fmt(base - desc)}**).`);
        }

        // 7. Compute live sales metrics
        const todayStr = new Date().toISOString().slice(0, 10);
        const yestDate = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
        const monthPrefix = todayStr.slice(0, 7);
        const okSales = (ventas || []).filter(v => v.estado === 'COMPLETADA');
        const salesToday = okSales.filter(v => String(v.creado_en || '').slice(0, 10) === todayStr);
        const salesYest = okSales.filter(v => String(v.creado_en || '').slice(0, 10) === yestDate);
        const salesMonth = okSales.filter(v => String(v.creado_en || '').slice(0, 7) === monthPrefix);

        const sum = (arr, fn) => arr.reduce((a, x) => a + Number(fn(x) || 0), 0);
        const vHoy = sum(salesToday, v => v.total);
        const gHoy = sum(salesToday, v => v.ganancia_venta);
        const mHoy = vHoy > 0 ? +((gHoy / vHoy) * 100).toFixed(1) : 0;
        const vAyer = sum(salesYest, v => v.total);
        const vMes = sum(salesMonth, v => v.total);
        const gMes = sum(salesMonth, v => v.ganancia_venta);

        // 8. Rating 1 to 10
        if (/\b(del\s*1\s*al\s*10|1\s*al\s*10|califica|puntaje|que nota)\b/.test(qCore)) {
            let score = 1;
            if (salesToday.length > 0) {
                score = 5;
                if (salesToday.length >= 3) score += 1;
                if (salesToday.length >= 8) score += 1;
                if (vAyer > 0 && vHoy >= vAyer) score += 2;
                else if (vHoy >= 500) score += 2;
                else if (vHoy >= 150) score += 1;
                if (isAdmin && mHoy >= 35) score += 1;
                score = Math.min(10, Math.max(1, score));
            }
            if (!isAdmin && hasPrefix(toks, ['ganancia', 'ganancias', 'gane', 'margen'])) {
                return done(salesToday.length
                    ? `Las ganancias exactas solo las ve el administrador, pero por el **ritmo de ventas de hoy** (**${fmt(vHoy)}** en ${salesToday.length} ventas) le pongo **${score}/10** 🔥.`
                    : `Las ganancias solo las ve el administrador, y hoy todavía vamos **1/10** porque no cae la primera venta 😅.`);
            }
            if (!salesToday.length) return done('Por ahora **1/10** porque todavía no sale ninguna venta hoy.');
            return done(`Hoy le pongo un **${score}/10** 🔥 (${fmt(vHoy)} en ${salesToday.length} ventas${isAdmin ? `, ganancia **${fmt(gHoy)}** · margen ${mHoy}%` : ''}).`);
        }

        // 9. Fashion combos & sizing
        const colors = ['negro', 'blanco', 'azul', 'rojo', 'verde', 'beige', 'gris', 'rosa', 'marron'];
        const detCol = colors.find(c => new RegExp(`\\b${c}[as]?\\b`).test(qCore)) || null;
        if (contains(qCore, ['combina', 'combinar', 'outfit', 'look', 'pinta'])) {
            const combos = {
                negro: 'El **negro** va con todo: queda brutal con blanco, beige, denim azul claro o verde militar.',
                blanco: 'El **blanco** ilumina cualquier look: combínalo con jean azul, negro, beige o tonos tierra.',
                azul: 'El **azul / denim** luce limpio con polo blanco, negro, gris claro o crema.',
                verde: 'El **verde** combina genial con negro, blanco, beige o denim claro.',
                beige: 'El **beige** da vibra fina con blanco, marrón, negro o verde oliva.',
                rojo: 'El **rojo** destaca balanceado con negro, blanco o jean azul clásico.'
            };
            const inSt = (productos || []).filter(p => p.activo && Number(p.stock_actual) > 0);
            const sug = inSt.length >= 2 ? ` De tu tienda puedes juntar **${inSt[0].nombre}** (${inSt[0].talla}) con **${inSt[1].nombre}** (${inSt[1].talla}).` : '';
            return done((detCol && combos[detCol] ? combos[detCol] : 'Regla segura: **arriba suelto + abajo estructurado** y máximo 2 colores fuertes + 1 neutro.') + sug);
        }
        if (contains(qCore, ['oversize', 'baggy', 'slim', 'equivalencia', 'guia de tallas'])) {
            return done('Jeans a letras: **28** ≈ XS/S · **30** ≈ S/M · **32** ≈ M/L · **34** ≈ L · **36** ≈ XL. **Oversize** es ancho de hombros y cuerpo; **Baggy** es suelto desde la cadera.');
        }

        // 10. Cash box
        if (hasPrefix(toks, ['caja', 'cajon', 'arqueo', 'apertura', 'cierre'])) {
            if (!cajaAbierta) return done('La caja está **cerrada** ahorita. Ábrela en *Caja del día* antes de cobrar.');
            return done(`La caja está **abierta** desde las ${String(cajaAbierta.sesion?.fecha_apertura || '').slice(11, 16)}. Efectivo esperado en cajón: **${fmt(cajaAbierta.resumen?.monto_esperado_efectivo)}**.`);
        }

        // 11. Yape / Plin / Cash breakdown
        if (hasPrefix(toks, ['yape', 'plin', 'bcp', 'tarjeta', 'efectivo', 'digital'])) {
            const payTot = { EFECTIVO: 0, YAPE: 0, PLIN: 0, BCP: 0, TARJETA: 0, FIADO: 0 };
            for (const v of salesToday) {
                if (Array.isArray(v.pagos) && v.pagos.length) {
                    for (const p of v.pagos) payTot[p.metodo] = (payTot[p.metodo] || 0) + Number(p.monto || 0);
                } else {
                    payTot[v.tipo_pago] = (payTot[v.tipo_pago] || 0) + Number(v.total || 0);
                }
            }
            if (toks.includes('yape') && !toks.includes('plin')) {
                return done(`Hoy van **${fmt(payTot.YAPE)}** por **Yape**. ¿Vemos Plin?`, ['Sí'], { pending_followup: 'cuanto entro por plin' });
            }
            if (toks.includes('plin') && !toks.includes('yape')) {
                return done(`Hoy van **${fmt(payTot.PLIN)}** por **Plin**.`);
            }
            const parts = Object.entries(payTot).filter(([, val]) => val > 0).map(([k, val]) => `**${k}:** ${fmt(val)}`);
            return done(parts.length ? `Hoy cobraste así: ${parts.join(' · ')} (Total: **${fmt(vHoy)}**).` : 'Todavía no hay cobros hoy.');
        }

        // 12. Size / Color inventory filter
        const szMatch = qCore.match(/\b(?:talla\s*)?(xxs|xs|xxl|xl|unica|26|28|30|32|34|36|38|40|42|44)\b/i) || qCore.match(/\b(?:talla|en|de)\s+(s|m|l)\b/i);
        const detSize = szMatch ? (szMatch[1].toUpperCase() === 'UNICA' ? 'Única' : szMatch[1].toUpperCase()) : null;
        if (detSize || detCol) {
            const list = (productos || []).filter(p => {
                if (!p.activo) return false;
                if (detSize && normBase(p.talla) !== normBase(detSize)) return false;
                if (detCol && !normBase((p.color || '') + ' ' + p.nombre).includes(detCol)) return false;
                return true;
            });
            const label = `${detSize ? `talla **${detSize}**` : ''} ${detCol ? `color **${detCol}**` : ''}`.trim();
            if (!list.length) return done(`No encontré prendas disponibles en ${label}.`);
            const lines = list.slice(0, 5).map(p => `• **${p.nombre}** (${p.talla}${p.color ? ' · ' + p.color : ''}) — ${fmt(p.precio_venta)}, stock **${fmtQ(p.stock_actual)}**`);
            return done(`En ${label} tienes:\n${lines.join('\n')}`, [], { last_product_id: list[0].id });
        }

        // 13. Low stock / catalog
        if (hasPrefix(toks, ['stock', 'agotad', 'falta', 'faltan', 'inventario', 'catalogo']) || contains(qCore, ['que tallas faltan', 'que ropa'])) {
            const active = (productos || []).filter(p => p.activo);
            const bajos = active.filter(p => Number(p.stock_actual) <= Number(p.stock_minimo || 3)).sort((a, b) => a.stock_actual - b.stock_actual);
            if (!bajos.length) {
                return done(`Todo el stock está parejo (**${active.length} prendas activas**).`, ['¿Cómo vamos hoy?']);
            }
            const lines = bajos.slice(0, 5).map(p => `• **${p.nombre}** (${p.talla}) — ${Number(p.stock_actual) <= 0 ? '**AGOTADO**' : `quedan ${fmtQ(p.stock_actual)}`}`);
            return done(`Esto falta reponer:\n${lines.join('\n')}`);
        }

        // 14. Fiados
        if (hasPrefix(toks, ['fiado', 'fiados', 'deuda', 'deudas', 'debe', 'credito'])) {
            const deud = (clientes || []).filter(c => Number(c.deuda_actual) > 0).sort((a, b) => b.deuda_actual - a.deuda_actual);
            if (!deud.length) return done('Nadie debe nada ahorita, cartera limpia 👌.');
            const totD = sum(deud, c => c.deuda_actual);
            const lines = deud.slice(0, 4).map(c => `• **${c.nombre_completo}**: ${fmt(c.deuda_actual)}`);
            return done(`Hay **${fmt(totD)}** por cobrar en fiados:\n${lines.join('\n')}`);
        }

        // 15. Top selling garment
        if (contains(qCore, ['mas vendid', 'estrella', 'sale mas', 'top', 'ranking'])) {
            const tally = new Map();
            for (const v of okSales) {
                for (const d of (v.venta_detalles || [])) {
                    const key = d.producto_id;
                    const prev = tally.get(key) || { nombre: d.productos?.nombre || 'Prenda', talla: d.productos?.talla || '', cant: 0, tot: 0 };
                    prev.cant += Number(d.cantidad || 0);
                    prev.tot += Number(d.subtotal || 0);
                    tally.set(key, prev);
                }
            }
            const ranked = Array.from(tally.values()).sort((a, b) => b.cant - a.cant).slice(0, 4);
            if (!ranked.length) return done('Todavía no hay ventas para armar el ranking de prendas.');
            return done('Lo que más sale:\n' + ranked.map((r, i) => `${i + 1}. **${r.nombre}** (${r.talla}) — ${fmtQ(r.cant)} und. (${fmt(r.tot)})`).join('\n'));
        }

        // 16. Online team
        if (contains(qCore, ['en linea', 'conectados', 'quien vendio', 'equipo'])) {
            const names = (onlineUsers || []).map(u => `**${u.apodo || u.nombre}**`).join(', ') || 'solo tú';
            return done(`Conectados ahora: ${names}. Hoy van **${salesToday.length}** venta(s) por **${fmt(vHoy)}**.`);
        }

        // 17. Yesterday / Month / Profit / Today
        if (hasPrefix(toks, ['ayer', 'compara', 'comparar'])) {
            const pct = vAyer > 0 ? Math.round(((vHoy - vAyer) / vAyer) * 100) : 0;
            const diffTxt = vAyer > 0 ? (pct >= 0 ? `vas **+${pct}%** arriba 🔥` : `vas **${pct}%** abajo`) : `${salesToday.length} ventas hoy`;
            return done(`Hoy llevas **${fmt(vHoy)}** vs **${fmt(vAyer)}** de ayer (${diffTxt}). ¿Vemos el mes?`, ['Sí'], { pending_followup: 'ventas del mes' });
        }
        if (hasPrefix(toks, ['mes', 'mensual', 'proyeccion'])) {
            const gTxt = isAdmin ? `, ganancia **${fmt(gMes)}**` : '';
            return done(`Este mes sumas **${fmt(vMes)}** (${salesMonth.length} ventas${gTxt}).`);
        }
        if (hasPrefix(toks, ['ganancia', 'ganancias', 'gane', 'margen']) && !hasPrefix(toks, ['venta', 'ventas', 'vendi'])) {
            if (!isAdmin) return done(`Las ganancias y costos solo los ve el administrador, pero hoy llevas **${fmt(vHoy)}** en ventas.`);
            return done(`Hoy llevas **${fmt(gHoy)}** de ganancia neta (margen **${mHoy}%**).`, ['Ventas del mes']);
        }
        if (hasPrefix(toks, ['venta', 'ventas', 'vendi', 'hoy', 'resumen', 'consejo']) || contains(qCore, ['como vamos', 'como voy'])) {
            if (vHoy <= 0) return done(`Hoy todavía no registras ventas en **${tiendaNombre}**. ¿Vemos cómo cerró ayer?`, ['Sí'], { pending_followup: 'ventas de ayer' });
            const gTxt = isAdmin ? `, con **${fmt(gHoy)}** de ganancia neta` : '';
            return done(`Hoy vas **${fmt(vHoy)}** en **${salesToday.length} venta(s)**${gTxt}. ¿Vemos el desglose por Yape, Plin y efectivo?`, ['Sí'], { pending_followup: 'desglose yape plin efectivo' });
        }

        return done(pick([
            `Hmm, no te capté del todo esa, **${apodo}** 😅. Pregúntame por **ventas, tallas, permisos, cifrado E2EE, combinaciones de ropa, caja o fiados**.`,
            `Me perdí un poquito jaja 😅. Dime directo si buscas un dato de **${tiendaNombre}** o ayuda con ropa.`
        ], recentBot), isAdmin ? ['¿Cómo vamos hoy?', '¿Qué combina con negro?'] : ['¿Qué permisos tengo?', '¿Cómo vamos hoy?']);
    }

    return { answer };
})();
