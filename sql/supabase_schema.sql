-- ============================================================================
-- AF SYSTEM — SUPABASE POSTGRESQL SCHEMA + STRICT RLS + E2EE READY
-- Pega y ejecuta este script UNA SOLA VEZ en Supabase -> SQL Editor -> Run
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. PERFILES DE USUARIO (vinculados 1:1 con Google Auth en auth.users)
CREATE TABLE IF NOT EXISTS public.profiles (
    id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    nombre TEXT NOT NULL DEFAULT 'Usuario',
    apodo TEXT NOT NULL DEFAULT '',
    username TEXT UNIQUE NOT NULL,
    email TEXT UNIQUE,
    google_foto TEXT NOT NULL DEFAULT '',
    rol TEXT NOT NULL DEFAULT 'VENDEDOR' CHECK (rol IN ('ADMIN', 'VENDEDOR')),
    permisos_modulos JSONB NOT NULL DEFAULT '{"modulos":true,"dashboard":false,"ventas":true,"productos":true,"inventario":true,"lotes":false,"kardex":false,"categorias":true,"clientes_credito":true,"caja":true,"reportes":false,"personalizacion":false,"usuarios":false}'::jsonb,
    activo BOOLEAN NOT NULL DEFAULT TRUE,
    licencia_activa BOOLEAN NOT NULL DEFAULT FALSE,
    licencia_activada_en TIMESTAMPTZ NULL,
    licencia_clave_usada TEXT NOT NULL DEFAULT '',
    tutorial_admin_visto BOOLEAN NOT NULL DEFAULT FALSE,
    tutorial_empleado_visto BOOLEAN NOT NULL DEFAULT FALSE,
    en_linea BOOLEAN NOT NULL DEFAULT FALSE,
    tienda_actual_id BIGINT NULL,
    ultimo_latido TIMESTAMPTZ NULL,
    creado_en TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    actualizado_en TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Trigger automatico al iniciar sesion con Google por primera vez
CREATE OR REPLACE FUNCTION public.handle_new_auth_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_email TEXT := LOWER(COALESCE(NEW.email, ''));
    v_name TEXT := COALESCE(NEW.raw_user_meta_data->>'full_name', NEW.raw_user_meta_data->>'name', SPLIT_PART(v_email, '@', 1), 'Usuario');
    v_pic TEXT := COALESCE(NEW.raw_user_meta_data->>'avatar_url', NEW.raw_user_meta_data->>'picture', '');
    v_base TEXT := REGEXP_REPLACE(LOWER(SPLIT_PART(v_email, '@', 1)), '[^a-z0-9_]', '', 'g');
    v_user TEXT;
BEGIN
    IF v_base = '' THEN v_base := 'user'; END IF;
    v_user := LEFT(v_base, 18) || '_' || SUBSTRING(REPLACE(NEW.id::TEXT, '-', ''), 1, 4);

    INSERT INTO public.profiles (id, nombre, apodo, username, email, google_foto, en_linea, ultimo_latido)
    VALUES (NEW.id, v_name, v_name, v_user, NULLIF(v_email, ''), v_pic, TRUE, NOW())
    ON CONFLICT (id) DO UPDATE SET
        google_foto = CASE WHEN EXCLUDED.google_foto <> '' THEN EXCLUDED.google_foto ELSE profiles.google_foto END,
        en_linea = TRUE,
        ultimo_latido = NOW();
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
AFTER INSERT ON auth.users
FOR EACH ROW EXECUTE FUNCTION public.handle_new_auth_user();

-- 2. TIENDAS (privadas por dueño + ID especial unico + metadatos de boveda E2EE)
CREATE TABLE IF NOT EXISTS public.tiendas (
    id BIGSERIAL PRIMARY KEY,
    nombre TEXT NOT NULL,
    ruc TEXT NOT NULL DEFAULT '',
    direccion TEXT NOT NULL DEFAULT '',
    telefono TEXT NOT NULL DEFAULT '',
    camara_token TEXT NOT NULL DEFAULT ('CAM-' || UPPER(SUBSTRING(ENCODE(gen_random_bytes(6), 'hex'), 1, 12))),
    codigo_acceso TEXT UNIQUE NOT NULL DEFAULT ('ROP-' || UPPER(SUBSTRING(ENCODE(gen_random_bytes(4), 'hex'), 1, 6))),
    requiere_aprobacion BOOLEAN NOT NULL DEFAULT FALSE,
    creado_por UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    activo BOOLEAN NOT NULL DEFAULT TRUE,
    suspendida BOOLEAN NOT NULL DEFAULT FALSE,
    e2ee_salt TEXT NOT NULL DEFAULT '',
    e2ee_check TEXT NOT NULL DEFAULT '',
    creado_en TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    actualizado_en TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. MIEMBROS Y SOLICITUDES DE TIENDA
CREATE TABLE IF NOT EXISTS public.tienda_miembros (
    id BIGSERIAL PRIMARY KEY,
    tienda_id BIGINT NOT NULL REFERENCES public.tiendas(id) ON DELETE CASCADE,
    usuario_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    estado TEXT NOT NULL DEFAULT 'APROBADO' CHECK (estado IN ('PENDIENTE', 'APROBADO', 'RECHAZADO')),
    creado_en TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    actualizado_en TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (tienda_id, usuario_id)
);

-- 4. CONFIGURACION POR TIENDA
CREATE TABLE IF NOT EXISTS public.configuracion_sistema (
    id BIGINT PRIMARY KEY REFERENCES public.tiendas(id) ON DELETE CASCADE,
    nombre_bodega TEXT NOT NULL DEFAULT 'BOUTIQUE PRINCIPAL',
    ruc TEXT NOT NULL DEFAULT '',
    direccion TEXT NOT NULL DEFAULT '',
    telefono TEXT NOT NULL DEFAULT '',
    lema TEXT NOT NULL DEFAULT 'MODA, TALLAS Y CONTROL DE VENTAS',
    moneda TEXT NOT NULL DEFAULT 'PEN',
    simbolo_moneda TEXT NOT NULL DEFAULT 'S/',
    modo_tema TEXT NOT NULL DEFAULT 'dark',
    color_primario TEXT NOT NULL DEFAULT '#f43f5e',
    color_secundario TEXT NOT NULL DEFAULT '#f43f5e',
    color_fondo TEXT NOT NULL DEFAULT '#09090b',
    color_panel TEXT NOT NULL DEFAULT '#141418',
    color_texto TEXT NOT NULL DEFAULT '#f1f5f9',
    grid_visible BOOLEAN NOT NULL DEFAULT TRUE,
    patron_fondo TEXT NOT NULL DEFAULT 'cuadricula',
    densidad_ui TEXT NOT NULL DEFAULT 'normal',
    modulos_visibles JSONB NULL,
    notif_config JSONB NOT NULL DEFAULT '{"silenciar_todo":false,"segundo_plano":true,"sonido":true,"ventas":true,"stock_bajo":true,"vencimientos":true,"caja":true,"fiados":true}'::jsonb,
    ia_config JSONB NOT NULL DEFAULT '{"nombre_ia":"Asistente de Moda"}'::jsonb,
    logo_url TEXT NOT NULL DEFAULT '',
    yape_qr_url TEXT NOT NULL DEFAULT '',
    alerta_vencimiento_dias INT NOT NULL DEFAULT 30,
    alerta_stock_minimo NUMERIC(12,3) NOT NULL DEFAULT 3,
    actualizado_en TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 5. CATEGORIAS Y PRENDAS
CREATE TABLE IF NOT EXISTS public.categorias (
    id BIGSERIAL PRIMARY KEY,
    tienda_id BIGINT NOT NULL REFERENCES public.tiendas(id) ON DELETE CASCADE,
    nombre TEXT NOT NULL,
    descripcion TEXT NOT NULL DEFAULT '',
    color_hex TEXT NOT NULL DEFAULT '#f43f5e',
    icono TEXT NOT NULL DEFAULT 'package',
    activo BOOLEAN NOT NULL DEFAULT TRUE,
    creado_en TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (tienda_id, nombre)
);

CREATE TABLE IF NOT EXISTS public.productos (
    id BIGSERIAL PRIMARY KEY,
    tienda_id BIGINT NOT NULL REFERENCES public.tiendas(id) ON DELETE CASCADE,
    codigo_barras TEXT NOT NULL DEFAULT '',
    qr_code TEXT NOT NULL DEFAULT '',
    nombre TEXT NOT NULL,
    descripcion TEXT NOT NULL DEFAULT '',
    categoria_id BIGINT NULL REFERENCES public.categorias(id) ON DELETE SET NULL,
    talla TEXT NOT NULL DEFAULT 'Única',
    color TEXT NOT NULL DEFAULT '',
    marca TEXT NOT NULL DEFAULT '',
    unidad_medida TEXT NOT NULL DEFAULT 'PRENDA',
    precio_compra NUMERIC(12,2) NOT NULL DEFAULT 0,
    precio_venta NUMERIC(12,2) NOT NULL DEFAULT 0,
    stock_actual NUMERIC(12,3) NOT NULL DEFAULT 0,
    stock_minimo NUMERIC(12,3) NOT NULL DEFAULT 3,
    foto_url TEXT NOT NULL DEFAULT '',
    requiere_lote BOOLEAN NOT NULL DEFAULT TRUE,
    activo BOOLEAN NOT NULL DEFAULT TRUE,
    creado_en TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    actualizado_en TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.lotes (
    id BIGSERIAL PRIMARY KEY,
    tienda_id BIGINT NOT NULL REFERENCES public.tiendas(id) ON DELETE CASCADE,
    producto_id BIGINT NOT NULL REFERENCES public.productos(id) ON DELETE CASCADE,
    codigo_lote TEXT NOT NULL,
    fecha_fabricacion DATE NULL,
    fecha_vencimiento DATE NULL,
    cantidad_inicial NUMERIC(12,3) NOT NULL DEFAULT 0,
    cantidad_actual NUMERIC(12,3) NOT NULL DEFAULT 0,
    costo_unitario NUMERIC(12,2) NOT NULL DEFAULT 0,
    proveedor TEXT NOT NULL DEFAULT '',
    estado TEXT NOT NULL DEFAULT 'ACTIVO',
    creado_en TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 6. CLIENTES FIADO (campos sensibles cifrados E2EE con AES-256-GCM en el navegador)
CREATE TABLE IF NOT EXISTS public.clientes_credito (
    id BIGSERIAL PRIMARY KEY,
    tienda_id BIGINT NOT NULL REFERENCES public.tiendas(id) ON DELETE CASCADE,
    codigo_cliente TEXT NOT NULL DEFAULT '',
    nombre_completo TEXT NOT NULL,
    telefono TEXT NOT NULL DEFAULT '',
    documento_identidad TEXT NOT NULL DEFAULT '',
    direccion TEXT NOT NULL DEFAULT '',
    limite_credito NUMERIC(12,2) NOT NULL DEFAULT 500,
    deuda_actual NUMERIC(12,2) NOT NULL DEFAULT 0,
    dia_corte_mes INT NOT NULL DEFAULT 30,
    notas TEXT NOT NULL DEFAULT '',
    activo BOOLEAN NOT NULL DEFAULT TRUE,
    creado_en TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 7. CAJA, VENTAS, PAGOS, ABONOS, KARDEX
CREATE TABLE IF NOT EXISTS public.caja_sesiones (
    id BIGSERIAL PRIMARY KEY,
    tienda_id BIGINT NOT NULL REFERENCES public.tiendas(id) ON DELETE CASCADE,
    usuario_apertura_id UUID NOT NULL REFERENCES public.profiles(id),
    usuario_cierre_id UUID NULL REFERENCES public.profiles(id),
    fecha_apertura TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    fecha_cierre TIMESTAMPTZ NULL,
    monto_apertura NUMERIC(12,2) NOT NULL DEFAULT 0,
    monto_esperado_efectivo NUMERIC(12,2) NOT NULL DEFAULT 0,
    monto_cierre_declarado NUMERIC(12,2) NULL,
    diferencia_caja NUMERIC(12,2) NOT NULL DEFAULT 0,
    total_ventas_efectivo NUMERIC(12,2) NOT NULL DEFAULT 0,
    total_ventas_digital NUMERIC(12,2) NOT NULL DEFAULT 0,
    total_ventas_credito NUMERIC(12,2) NOT NULL DEFAULT 0,
    total_costo_vendido NUMERIC(12,2) NOT NULL DEFAULT 0,
    ganancia_bruta_dia NUMERIC(12,2) NOT NULL DEFAULT 0,
    observaciones_apertura TEXT NOT NULL DEFAULT '',
    observaciones_cierre TEXT NOT NULL DEFAULT '',
    estado TEXT NOT NULL DEFAULT 'ABIERTA' CHECK (estado IN ('ABIERTA', 'CERRADA'))
);

CREATE TABLE IF NOT EXISTS public.caja_movimientos_extra (
    id BIGSERIAL PRIMARY KEY,
    caja_sesion_id BIGINT NOT NULL REFERENCES public.caja_sesiones(id) ON DELETE CASCADE,
    tienda_id BIGINT NOT NULL REFERENCES public.tiendas(id) ON DELETE CASCADE,
    usuario_id UUID NULL REFERENCES public.profiles(id),
    tipo TEXT NOT NULL CHECK (tipo IN ('INGRESO', 'EGRESO')),
    monto NUMERIC(12,2) NOT NULL,
    concepto TEXT NOT NULL DEFAULT '',
    creado_en TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.ventas (
    id BIGSERIAL PRIMARY KEY,
    tienda_id BIGINT NOT NULL REFERENCES public.tiendas(id) ON DELETE CASCADE,
    codigo_venta TEXT NOT NULL,
    caja_sesion_id BIGINT NULL REFERENCES public.caja_sesiones(id) ON DELETE SET NULL,
    usuario_id UUID NOT NULL REFERENCES public.profiles(id),
    cliente_credito_id BIGINT NULL REFERENCES public.clientes_credito(id) ON DELETE SET NULL,
    tipo_pago TEXT NOT NULL CHECK (tipo_pago IN ('EFECTIVO','YAPE','PLIN','YAPE_PLIN','BCP','TARJETA','MIXTO','FIADO')),
    subtotal NUMERIC(12,2) NOT NULL DEFAULT 0,
    descuento NUMERIC(12,2) NOT NULL DEFAULT 0,
    total NUMERIC(12,2) NOT NULL DEFAULT 0,
    costo_total_venta NUMERIC(12,2) NOT NULL DEFAULT 0,
    ganancia_venta NUMERIC(12,2) NOT NULL DEFAULT 0,
    monto_recibido NUMERIC(12,2) NOT NULL DEFAULT 0,
    vuelto NUMERIC(12,2) NOT NULL DEFAULT 0,
    estado TEXT NOT NULL DEFAULT 'COMPLETADA' CHECK (estado IN ('COMPLETADA', 'ANULADA')),
    creado_en TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.venta_detalles (
    id BIGSERIAL PRIMARY KEY,
    venta_id BIGINT NOT NULL REFERENCES public.ventas(id) ON DELETE CASCADE,
    producto_id BIGINT NOT NULL REFERENCES public.productos(id),
    cantidad NUMERIC(12,3) NOT NULL DEFAULT 1,
    precio_unitario NUMERIC(12,2) NOT NULL DEFAULT 0,
    costo_unitario NUMERIC(12,2) NOT NULL DEFAULT 0,
    subtotal NUMERIC(12,2) NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS public.venta_pagos (
    id BIGSERIAL PRIMARY KEY,
    venta_id BIGINT NOT NULL REFERENCES public.ventas(id) ON DELETE CASCADE,
    metodo TEXT NOT NULL CHECK (metodo IN ('EFECTIVO','YAPE','PLIN','YAPE_PLIN','BCP','TARJETA')),
    monto NUMERIC(12,2) NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS public.abonos_credito (
    id BIGSERIAL PRIMARY KEY,
    tienda_id BIGINT NOT NULL REFERENCES public.tiendas(id) ON DELETE CASCADE,
    cliente_credito_id BIGINT NOT NULL REFERENCES public.clientes_credito(id) ON DELETE CASCADE,
    caja_sesion_id BIGINT NULL REFERENCES public.caja_sesiones(id) ON DELETE SET NULL,
    usuario_id UUID NOT NULL REFERENCES public.profiles(id),
    monto_abono NUMERIC(12,2) NOT NULL,
    metodo_pago TEXT NOT NULL DEFAULT 'EFECTIVO',
    saldo_anterior NUMERIC(12,2) NOT NULL DEFAULT 0,
    saldo_posterior NUMERIC(12,2) NOT NULL DEFAULT 0,
    observaciones TEXT NOT NULL DEFAULT '',
    creado_en TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.kardex_movimientos (
    id BIGSERIAL PRIMARY KEY,
    tienda_id BIGINT NOT NULL REFERENCES public.tiendas(id) ON DELETE CASCADE,
    producto_id BIGINT NOT NULL REFERENCES public.productos(id) ON DELETE CASCADE,
    lote_id BIGINT NULL REFERENCES public.lotes(id) ON DELETE SET NULL,
    tipo_movimiento TEXT NOT NULL,
    cantidad NUMERIC(12,3) NOT NULL,
    costo_unitario NUMERIC(12,2) NOT NULL DEFAULT 0,
    valor_total NUMERIC(12,2) NOT NULL DEFAULT 0,
    stock_anterior NUMERIC(12,3) NOT NULL DEFAULT 0,
    stock_posterior NUMERIC(12,3) NOT NULL DEFAULT 0,
    referencia_tipo TEXT NOT NULL DEFAULT '',
    referencia_id BIGINT NULL,
    motivo TEXT NOT NULL DEFAULT '',
    usuario_id UUID NULL REFERENCES public.profiles(id),
    creado_en TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.pos_camara_cola (
    id BIGSERIAL PRIMARY KEY,
    tienda_id BIGINT NOT NULL REFERENCES public.tiendas(id) ON DELETE CASCADE,
    producto_id BIGINT NULL REFERENCES public.productos(id) ON DELETE SET NULL,
    codigo_leido TEXT NOT NULL DEFAULT '',
    nombre_producto TEXT NOT NULL DEFAULT '',
    cantidad NUMERIC(12,3) NOT NULL DEFAULT 1,
    foto_url TEXT NOT NULL DEFAULT '',
    estado TEXT NOT NULL DEFAULT 'PENDIENTE' CHECK (estado IN ('PENDIENTE', 'PROCESADO')),
    creado_en TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.notificaciones_sistema (
    id BIGSERIAL PRIMARY KEY,
    tienda_id BIGINT NOT NULL REFERENCES public.tiendas(id) ON DELETE CASCADE,
    tipo TEXT NOT NULL,
    titulo TEXT NOT NULL,
    mensaje TEXT NOT NULL,
    modulo TEXT NOT NULL DEFAULT 'dashboard',
    leida BOOLEAN NOT NULL DEFAULT FALSE,
    creado_en TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.auditoria_sistema (
    id BIGSERIAL PRIMARY KEY,
    tienda_id BIGINT NOT NULL REFERENCES public.tiendas(id) ON DELETE CASCADE,
    usuario_id UUID NULL REFERENCES public.profiles(id),
    modulo TEXT NOT NULL,
    accion TEXT NOT NULL,
    detalle JSONB NOT NULL DEFAULT '{}'::jsonb,
    creado_en TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.usuario_historial_cambios (
    id BIGSERIAL PRIMARY KEY,
    usuario_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    campo TEXT NOT NULL,
    valor_anterior TEXT NOT NULL DEFAULT '',
    valor_nuevo TEXT NOT NULL DEFAULT '',
    creado_en TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.tutorial_vistos_email (
    id BIGSERIAL PRIMARY KEY,
    email TEXT NOT NULL,
    portal TEXT NOT NULL CHECK (portal IN ('admin', 'empleado')),
    creado_en TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (email, portal)
);

-- ============================================================================
-- FUNCIONES AUXILIARES DE SEGURIDAD RLS (CANDADO REAL EN POSTGRESQL)
-- ============================================================================
CREATE OR REPLACE FUNCTION public.is_store_owner(p_tid BIGINT)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT EXISTS (
        SELECT 1 FROM public.tiendas
        WHERE id = p_tid AND creado_por = auth.uid() AND activo = TRUE
    );
$$;

CREATE OR REPLACE FUNCTION public.is_store_approved_member(p_tid BIGINT)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT EXISTS (
        SELECT 1 FROM public.tienda_miembros tm
        JOIN public.tiendas t ON t.id = tm.tienda_id
        WHERE tm.tienda_id = p_tid
          AND tm.usuario_id = auth.uid()
          AND tm.estado = 'APROBADO'
          AND t.activo = TRUE
          AND t.suspendida = FALSE
    );
$$;

CREATE OR REPLACE FUNCTION public.can_access_store(p_tid BIGINT)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT public.is_store_owner(p_tid) OR public.is_store_approved_member(p_tid);
$$;

-- ============================================================================
-- ACTIVAR ROW LEVEL SECURITY (RLS) EN TODAS LAS TABLAS
-- ============================================================================
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tiendas ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tienda_miembros ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.configuracion_sistema ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.categorias ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.productos ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.lotes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.clientes_credito ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.caja_sesiones ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.caja_movimientos_extra ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ventas ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.venta_detalles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.venta_pagos ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.abonos_credito ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.kardex_movimientos ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pos_camara_cola ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notificaciones_sistema ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.auditoria_sistema ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.usuario_historial_cambios ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tutorial_vistos_email ENABLE ROW LEVEL SECURITY;

-- PROFILES: funcion SECURITY DEFINER para evitar recursion RLS entre profiles y tiendas
CREATE OR REPLACE FUNCTION public.puede_ver_perfil(p_uid UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT EXISTS (
        SELECT 1
        FROM public.tienda_miembros tm
        JOIN public.tiendas t ON t.id = tm.tienda_id
        WHERE (tm.usuario_id = p_uid AND t.creado_por = auth.uid())
           OR (t.creado_por = p_uid AND tm.usuario_id = auth.uid())
           OR (
               tm.usuario_id = p_uid
               AND EXISTS (
                   SELECT 1 FROM public.tienda_miembros tm2
                   WHERE tm2.tienda_id = tm.tienda_id
                     AND tm2.usuario_id = auth.uid()
               )
           )
    );
$$;

DROP POLICY IF EXISTS "profiles_select_isolated" ON public.profiles;
CREATE POLICY "profiles_select_isolated" ON public.profiles FOR SELECT USING (
    id = auth.uid()
    OR public.puede_ver_perfil(id)
);
ALTER TABLE public.profiles NO FORCE ROW LEVEL SECURITY;
ALTER TABLE public.tiendas NO FORCE ROW LEVEL SECURITY;
ALTER TABLE public.tienda_miembros NO FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "profiles_update_self" ON public.profiles;
CREATE POLICY "profiles_update_self" ON public.profiles FOR UPDATE USING (id = auth.uid()) WITH CHECK (id = auth.uid());

-- TIENDAS: solo dueño o vendedor vinculado (aprobado/pendiente)
DROP POLICY IF EXISTS "tiendas_select_isolated" ON public.tiendas;
CREATE POLICY "tiendas_select_isolated" ON public.tiendas FOR SELECT USING (
    creado_por = auth.uid()
    OR id IN (SELECT tienda_id FROM public.tienda_miembros WHERE usuario_id = auth.uid() AND estado IN ('APROBADO', 'PENDIENTE'))
);
DROP POLICY IF EXISTS "tiendas_insert_owner" ON public.tiendas;
CREATE POLICY "tiendas_insert_owner" ON public.tiendas FOR INSERT WITH CHECK (
    creado_por = auth.uid()
    AND EXISTS (SELECT 1 FROM public.profiles WHERE id = auth.uid() AND licencia_activa = TRUE)
);
DROP POLICY IF EXISTS "tiendas_update_owner" ON public.tiendas;
CREATE POLICY "tiendas_update_owner" ON public.tiendas FOR UPDATE USING (creado_por = auth.uid());
DROP POLICY IF EXISTS "tiendas_delete_owner" ON public.tiendas;
CREATE POLICY "tiendas_delete_owner" ON public.tiendas FOR DELETE USING (creado_por = auth.uid());

-- TIENDA_MIEMBROS
DROP POLICY IF EXISTS "tm_select_isolated" ON public.tienda_miembros;
CREATE POLICY "tm_select_isolated" ON public.tienda_miembros FOR SELECT USING (
    usuario_id = auth.uid() OR public.is_store_owner(tienda_id)
);
DROP POLICY IF EXISTS "tm_manage_owner" ON public.tienda_miembros;
CREATE POLICY "tm_manage_owner" ON public.tienda_miembros FOR ALL USING (
    public.is_store_owner(tienda_id) OR usuario_id = auth.uid()
);

-- TABLAS OPERATIVAS DE TIENDA (aisladas estrictamente por tienda_id)
DO $$
DECLARE
    tbl TEXT;
BEGIN
    FOREACH tbl IN ARRAY ARRAY[
        'categorias','productos','lotes','clientes_credito','caja_sesiones',
        'caja_movimientos_extra','ventas','abonos_credito','kardex_movimientos',
        'pos_camara_cola','notificaciones_sistema','auditoria_sistema'
    ] LOOP
        EXECUTE format('DROP POLICY IF EXISTS "%s_store_access" ON public.%I', tbl, tbl);
        EXECUTE format(
            'CREATE POLICY "%s_store_access" ON public.%I FOR ALL USING (public.can_access_store(tienda_id)) WITH CHECK (public.can_access_store(tienda_id))',
            tbl, tbl
        );
    END LOOP;
END $$;

DROP POLICY IF EXISTS "cfg_store_access" ON public.configuracion_sistema;
CREATE POLICY "cfg_store_access" ON public.configuracion_sistema FOR SELECT USING (
    public.can_access_store(id)
    OR id IN (SELECT tienda_id FROM public.tienda_miembros WHERE usuario_id = auth.uid() AND estado IN ('APROBADO','PENDIENTE'))
);
DROP POLICY IF EXISTS "cfg_owner_write" ON public.configuracion_sistema;
CREATE POLICY "cfg_owner_write" ON public.configuracion_sistema FOR ALL USING (public.is_store_owner(id)) WITH CHECK (public.is_store_owner(id));

DROP POLICY IF EXISTS "vd_store_access" ON public.venta_detalles;
CREATE POLICY "vd_store_access" ON public.venta_detalles FOR ALL USING (
    EXISTS (SELECT 1 FROM public.ventas v WHERE v.id = venta_id AND public.can_access_store(v.tienda_id))
);
DROP POLICY IF EXISTS "vp_store_access" ON public.venta_pagos;
CREATE POLICY "vp_store_access" ON public.venta_pagos FOR ALL USING (
    EXISTS (SELECT 1 FROM public.ventas v WHERE v.id = venta_id AND public.can_access_store(v.tienda_id))
);
DROP POLICY IF EXISTS "uhc_self_or_owner" ON public.usuario_historial_cambios;
CREATE POLICY "uhc_self_or_owner" ON public.usuario_historial_cambios FOR ALL USING (
    usuario_id = auth.uid()
    OR usuario_id IN (
        SELECT tm.usuario_id FROM public.tienda_miembros tm
        JOIN public.tiendas t ON t.id = tm.tienda_id
        WHERE t.creado_por = auth.uid()
    )
);
DROP POLICY IF EXISTS "tut_email_auth" ON public.tutorial_vistos_email;
CREATE POLICY "tut_email_auth" ON public.tutorial_vistos_email FOR ALL USING (auth.uid() IS NOT NULL);

-- ============================================================================
-- RPCs SERVIDOR (PRECIOS REALES + UNION POR ID ESPECIAL + CAMARA CELULAR)
-- ============================================================================
CREATE OR REPLACE FUNCTION public.rpc_join_store_by_code(p_code TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_uid UUID := auth.uid();
    v_store RECORD;
    v_exist RECORD;
    v_state TEXT;
BEGIN
    IF v_uid IS NULL THEN RAISE EXCEPTION 'No autenticado'; END IF;
    SELECT id, nombre, requiere_aprobacion INTO v_store
    FROM public.tiendas
    WHERE UPPER(codigo_acceso) = UPPER(TRIM(p_code)) AND activo = TRUE
    LIMIT 1;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'No se encontró ninguna tienda con ese ID.';
    END IF;

    SELECT id, estado INTO v_exist
    FROM public.tienda_miembros
    WHERE tienda_id = v_store.id AND usuario_id = v_uid
    LIMIT 1;

    IF FOUND AND v_exist.estado = 'APROBADO' THEN
        RETURN jsonb_build_object('estado', 'APROBADO', 'tienda_id', v_store.id, 'tienda_nombre', v_store.nombre, 'message', 'Ya tienes acceso a ' || v_store.nombre);
    END IF;

    v_state := CASE WHEN v_store.requiere_aprobacion THEN 'PENDIENTE' ELSE 'APROBADO' END;

    IF FOUND THEN
        UPDATE public.tienda_miembros SET estado = v_state, actualizado_en = NOW() WHERE id = v_exist.id;
    ELSE
        INSERT INTO public.tienda_miembros (tienda_id, usuario_id, estado) VALUES (v_store.id, v_uid, v_state);
    END IF;

    INSERT INTO public.notificaciones_sistema (tienda_id, tipo, titulo, mensaje, modulo)
    VALUES (
        v_store.id, 'usuarios',
        CASE WHEN v_state = 'PENDIENTE' THEN 'Nueva solicitud de acceso' ELSE 'Nuevo vendedor unido' END,
        'Un vendedor usó el ID especial para ' || v_store.nombre,
        'personalizacion'
    );

    RETURN jsonb_build_object(
        'estado', v_state,
        'tienda_id', v_store.id,
        'tienda_nombre', v_store.nombre,
        'message', CASE WHEN v_state = 'PENDIENTE'
            THEN 'Solicitud enviada a ' || v_store.nombre || '. Quedará pendiente hasta que el administrador la acepte.'
            ELSE '¡Listo! Ya tienes acceso directo a ' || v_store.nombre || '.'
        END
    );
END;
$$;

-- RPC seguro para escanear desde celular.html usando token de camara
CREATE OR REPLACE FUNCTION public.rpc_camara_catalogo(p_tid BIGINT, p_tok TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_t RECORD;
BEGIN
    SELECT id, nombre INTO v_t FROM public.tiendas WHERE id = p_tid AND camara_token = p_tok AND activo = TRUE LIMIT 1;
    IF NOT FOUND THEN RAISE EXCEPTION 'Enlace de cámara inválido'; END IF;
    RETURN jsonb_build_object(
        'tienda', jsonb_build_object('id', v_t.id, 'nombre', v_t.nombre),
        'productos', COALESCE((SELECT jsonb_agg(row_to_json(p)) FROM (
            SELECT id, codigo_barras, qr_code, nombre, talla, color, marca, precio_venta, stock_actual, unidad_medida, foto_url
            FROM public.productos WHERE tienda_id = p_tid AND activo = TRUE ORDER BY nombre ASC
        ) p), '[]'::jsonb),
        'categorias', COALESCE((SELECT jsonb_agg(row_to_json(c)) FROM (
            SELECT id, nombre FROM public.categorias WHERE tienda_id = p_tid AND activo = TRUE ORDER BY nombre ASC
        ) c), '[]'::jsonb)
    );
END;
$$;

CREATE OR REPLACE FUNCTION public.rpc_camara_enviar(p_tid BIGINT, p_tok TEXT, p_prod_id BIGINT, p_codigo TEXT, p_cantidad NUMERIC, p_foto TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_t RECORD;
    v_p RECORD;
BEGIN
    SELECT id INTO v_t FROM public.tiendas WHERE id = p_tid AND camara_token = p_tok AND activo = TRUE LIMIT 1;
    IF NOT FOUND THEN RAISE EXCEPTION 'Token de cámara inválido'; END IF;

    IF p_prod_id IS NOT NULL AND p_prod_id > 0 THEN
        SELECT * INTO v_p FROM public.productos WHERE id = p_prod_id AND tienda_id = p_tid AND activo = TRUE LIMIT 1;
    ELSE
        SELECT * INTO v_p FROM public.productos
        WHERE tienda_id = p_tid AND activo = TRUE
          AND (LOWER(TRIM(qr_code)) = LOWER(TRIM(COALESCE(p_codigo, ''))) OR LOWER(TRIM(codigo_barras)) = LOWER(TRIM(COALESCE(p_codigo, ''))))
        LIMIT 1;
    END IF;

    IF NOT FOUND THEN RAISE EXCEPTION 'Prenda no encontrada para el código indicado'; END IF;
    IF v_p.stock_actual <= 0 THEN RAISE EXCEPTION 'Sin stock disponible para %', v_p.nombre; END IF;

    INSERT INTO public.pos_camara_cola (tienda_id, producto_id, codigo_leido, nombre_producto, cantidad, foto_url, estado)
    VALUES (p_tid, v_p.id, COALESCE(NULLIF(p_codigo, ''), v_p.qr_code, v_p.codigo_barras), v_p.nombre, GREATEST(0.1, COALESCE(p_cantidad, 1)), COALESCE(p_foto, ''), 'PENDIENTE');

    RETURN jsonb_build_object(
        'queued', TRUE,
        'producto', jsonb_build_object('id', v_p.id, 'nombre', v_p.nombre, 'talla', v_p.talla, 'color', v_p.color, 'precio_venta', v_p.precio_venta)
    );
END;
$$;

-- Habilitar Supabase Realtime para sincronizacion instantanea
DO $$
BEGIN
    BEGIN ALTER PUBLICATION supabase_realtime ADD TABLE public.tiendas; EXCEPTION WHEN OTHERS THEN NULL; END;
    BEGIN ALTER PUBLICATION supabase_realtime ADD TABLE public.tienda_miembros; EXCEPTION WHEN OTHERS THEN NULL; END;
    BEGIN ALTER PUBLICATION supabase_realtime ADD TABLE public.ventas; EXCEPTION WHEN OTHERS THEN NULL; END;
    BEGIN ALTER PUBLICATION supabase_realtime ADD TABLE public.productos; EXCEPTION WHEN OTHERS THEN NULL; END;
    BEGIN ALTER PUBLICATION supabase_realtime ADD TABLE public.caja_sesiones; EXCEPTION WHEN OTHERS THEN NULL; END;
    BEGIN ALTER PUBLICATION supabase_realtime ADD TABLE public.pos_camara_cola; EXCEPTION WHEN OTHERS THEN NULL; END;
    BEGIN ALTER PUBLICATION supabase_realtime ADD TABLE public.notificaciones_sistema; EXCEPTION WHEN OTHERS THEN NULL; END;
END $$;


-- ============================================================================
-- SUPABASE STORAGE: BUCKET DE IMAGENES (NO CONSUME LOS 500 MB DE LA BD)
-- ============================================================================
INSERT INTO storage.buckets (id, name, public)
VALUES ('tienda-media', 'tienda-media', TRUE)
ON CONFLICT (id) DO NOTHING;

DROP POLICY IF EXISTS "media_public_read" ON storage.objects;
CREATE POLICY "media_public_read" ON storage.objects FOR SELECT USING (bucket_id = 'tienda-media');

DROP POLICY IF EXISTS "media_auth_upload" ON storage.objects;
CREATE POLICY "media_auth_upload" ON storage.objects FOR INSERT WITH CHECK (bucket_id = 'tienda-media' AND auth.uid() IS NOT NULL);

DROP POLICY IF EXISTS "media_auth_update" ON storage.objects;
CREATE POLICY "media_auth_update" ON storage.objects FOR UPDATE USING (bucket_id = 'tienda-media' AND auth.uid() IS NOT NULL);

-- ============================================================================
-- SISTEMA DE LICENCIAS PERMANENTES POR GMAIL + CLAVES ROTATIVAS DE 5 MINUTOS
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.licencias_temporales (
    id BIGSERIAL PRIMARY KEY,
    clave TEXT UNIQUE NOT NULL,
    expira_en TIMESTAMPTZ NOT NULL,
    usada_por UUID NULL REFERENCES public.profiles(id) ON DELETE SET NULL,
    usada_email TEXT NOT NULL DEFAULT '',
    usada_en TIMESTAMPTZ NULL,
    activa BOOLEAN NOT NULL DEFAULT TRUE,
    creado_en TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.licencias_temporales ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "lic_no_direct_access" ON public.licencias_temporales;
CREATE POLICY "lic_no_direct_access" ON public.licencias_temporales FOR ALL USING (FALSE);

CREATE TABLE IF NOT EXISTS public.proveedor_config (
    id INT PRIMARY KEY DEFAULT 1,
    pin_hash TEXT NOT NULL
);

ALTER TABLE public.proveedor_config ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "prov_no_direct" ON public.proveedor_config;
CREATE POLICY "prov_no_direct" ON public.proveedor_config FOR ALL USING (FALSE);

-- Por seguridad, el PIN del proveedor NO se crea con un valor público por defecto.
-- Después de ejecutar este esquema, configura tu propio PIN desde SQL Editor.

-- RPC 1: Obtener o rotar clave temporal vigente de 5 minutos (Solo Proveedor)
CREATE OR REPLACE FUNCTION public.rpc_generar_clave_5min(p_pin TEXT, p_forzar BOOLEAN DEFAULT FALSE)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_ok BOOLEAN;
    v_cur RECORD;
    v_clave TEXT;
    v_exp TIMESTAMPTZ;
BEGIN
    SELECT EXISTS (
        SELECT 1 FROM public.proveedor_config
        WHERE id = 1 AND pin_hash = ENCODE(DIGEST(COALESCE(p_pin, ''), 'sha256'), 'hex')
    ) INTO v_ok;
    IF NOT v_ok THEN RAISE EXCEPTION 'PIN de proveedor incorrecto.'; END IF;

    IF NOT p_forzar THEN
        SELECT clave, expira_en INTO v_cur
        FROM public.licencias_temporales
        WHERE activa = TRUE AND usada_por IS NULL AND expira_en > NOW()
        ORDER BY id DESC LIMIT 1;

        IF FOUND THEN
            RETURN jsonb_build_object(
                'clave', v_cur.clave,
                'expira_en', v_cur.expira_en,
                'segundos_restantes', GREATEST(0, EXTRACT(EPOCH FROM (v_cur.expira_en - NOW()))::INT)
            );
        END IF;
    END IF;

    UPDATE public.licencias_temporales SET activa = FALSE WHERE usada_por IS NULL AND activa = TRUE;

    v_clave := 'ROPA-' || UPPER(SUBSTRING(ENCODE(gen_random_bytes(3), 'hex'), 1, 4)) || '-' || UPPER(SUBSTRING(ENCODE(gen_random_bytes(3), 'hex'), 1, 4));
    v_exp := NOW() + INTERVAL '5 minutes';

    INSERT INTO public.licencias_temporales (clave, expira_en, activa) VALUES (v_clave, v_exp, TRUE);

    RETURN jsonb_build_object(
        'clave', v_clave,
        'expira_en', v_exp,
        'segundos_restantes', 300
    );
END;
$$;

-- RPC 2: Activar cuenta Gmail del cliente para siempre con la clave vigente de 5 minutos
CREATE OR REPLACE FUNCTION public.rpc_activar_licencia(p_clave TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_uid UUID := auth.uid();
    v_prof RECORD;
    v_lic RECORD;
BEGIN
    IF v_uid IS NULL THEN RAISE EXCEPTION 'Inicia sesión con tu Gmail primero.'; END IF;

    SELECT id, email, licencia_activa INTO v_prof FROM public.profiles WHERE id = v_uid LIMIT 1;
    IF NOT FOUND THEN RAISE EXCEPTION 'Perfil no encontrado.'; END IF;
    IF v_prof.licencia_activa THEN
        RETURN jsonb_build_object('activada', TRUE, 'message', 'Tu cuenta Gmail ya está activada de por vida.');
    END IF;

    SELECT * INTO v_lic
    FROM public.licencias_temporales
    WHERE UPPER(TRIM(clave)) = UPPER(TRIM(COALESCE(p_clave, '')))
      AND activa = TRUE
      AND usada_por IS NULL
      AND expira_en > NOW()
    LIMIT 1;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Clave inválida, ya usada o vencida (duran solo 5 minutos). Pide una nueva al proveedor.';
    END IF;

    UPDATE public.licencias_temporales
    SET usada_por = v_uid, usada_email = COALESCE(v_prof.email, ''), usada_en = NOW(), activa = FALSE
    WHERE id = v_lic.id;

    UPDATE public.profiles
    SET licencia_activa = TRUE, licencia_activada_en = NOW(), licencia_clave_usada = v_lic.clave
    WHERE id = v_uid;

    RETURN jsonb_build_object('activada', TRUE, 'message', '¡Cuenta ' || COALESCE(v_prof.email, '') || ' activada para siempre!');
END;
$$;

-- RPC 3: Listar cuentas Gmail registradas e historial de claves (Solo Proveedor)
CREATE OR REPLACE FUNCTION public.rpc_listar_licencias(p_pin TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_ok BOOLEAN;
BEGIN
    SELECT EXISTS (
        SELECT 1 FROM public.proveedor_config
        WHERE id = 1 AND pin_hash = ENCODE(DIGEST(COALESCE(p_pin, ''), 'sha256'), 'hex')
    ) INTO v_ok;
    IF NOT v_ok THEN RAISE EXCEPTION 'PIN de proveedor incorrecto.'; END IF;

    RETURN jsonb_build_object(
        'cuentas', COALESCE((SELECT jsonb_agg(row_to_json(c)) FROM (
            SELECT id, nombre, email, username, rol, licencia_activa, licencia_activada_en, licencia_clave_usada, creado_en
            FROM public.profiles
            ORDER BY licencia_activa DESC, creado_en DESC
            LIMIT 150
        ) c), '[]'::jsonb),
        'historial_claves', COALESCE((SELECT jsonb_agg(row_to_json(k)) FROM (
            SELECT id, clave, expira_en, usada_email, usada_en, activa, creado_en
            FROM public.licencias_temporales
            ORDER BY id DESC LIMIT 25
        ) k), '[]'::jsonb)
    );
END;
$$;

-- RPC 4: Activar o revocar licencia a cualquier cuenta Gmail (Solo Proveedor)
CREATE OR REPLACE FUNCTION public.rpc_toggle_licencia_usuario(p_pin TEXT, p_user_id UUID, p_activar BOOLEAN)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_ok BOOLEAN;
BEGIN
    SELECT EXISTS (
        SELECT 1 FROM public.proveedor_config
        WHERE id = 1 AND pin_hash = ENCODE(DIGEST(COALESCE(p_pin, ''), 'sha256'), 'hex')
    ) INTO v_ok;
    IF NOT v_ok THEN RAISE EXCEPTION 'PIN de proveedor incorrecto.'; END IF;

    UPDATE public.profiles
    SET licencia_activa = p_activar,
        licencia_activada_en = CASE WHEN p_activar THEN COALESCE(licencia_activada_en, NOW()) ELSE NULL END
    WHERE id = p_user_id;

    RETURN jsonb_build_object('ok', TRUE, 'licencia_activa', p_activar);
END;
$$;

-- RPC 5: Cambiar PIN maestro del proveedor desde proveedor.html
CREATE OR REPLACE FUNCTION public.rpc_cambiar_pin_proveedor(p_pin_actual TEXT, p_pin_nuevo TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_ok BOOLEAN;
BEGIN
    SELECT EXISTS (
        SELECT 1 FROM public.proveedor_config
        WHERE id = 1 AND pin_hash = ENCODE(DIGEST(COALESCE(p_pin_actual, ''), 'sha256'), 'hex')
    ) INTO v_ok;
    IF NOT v_ok THEN RAISE EXCEPTION 'El PIN actual es incorrecto.'; END IF;
    IF LENGTH(TRIM(COALESCE(p_pin_nuevo, ''))) < 6 THEN RAISE EXCEPTION 'El nuevo PIN debe tener al menos 6 caracteres.'; END IF;

    UPDATE public.proveedor_config
    SET pin_hash = ENCODE(DIGEST(TRIM(p_pin_nuevo), 'sha256'), 'hex')
    WHERE id = 1;

    RETURN jsonb_build_object('ok', TRUE, 'message', 'PIN de proveedor actualizado.');
END;
$$;


-- AF SYSTEM: añadir cuentas a una tienda por correo Google.
-- Ejecutar una sola vez en Supabase -> SQL Editor -> Run.

CREATE TABLE IF NOT EXISTS public.tienda_invitaciones (
    id BIGSERIAL PRIMARY KEY,
    tienda_id BIGINT NOT NULL REFERENCES public.tiendas(id) ON DELETE CASCADE,
    email TEXT NOT NULL,
    creado_por UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    creado_en TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    aceptada_por UUID NULL REFERENCES public.profiles(id) ON DELETE SET NULL,
    aceptada_en TIMESTAMPTZ NULL,
    UNIQUE (tienda_id, email)
);

ALTER TABLE public.tienda_invitaciones ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "tienda_invitaciones_no_direct_access" ON public.tienda_invitaciones;
CREATE POLICY "tienda_invitaciones_no_direct_access" ON public.tienda_invitaciones FOR ALL USING (FALSE) WITH CHECK (FALSE);

-- Al registrarse una cuenta Google invitada, se incorpora automáticamente a la tienda.
CREATE OR REPLACE FUNCTION public.handle_new_auth_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_email TEXT := LOWER(COALESCE(NEW.email, ''));
    v_name TEXT := COALESCE(NEW.raw_user_meta_data->>'full_name', NEW.raw_user_meta_data->>'name', SPLIT_PART(v_email, '@', 1), 'Usuario');
    v_pic TEXT := COALESCE(NEW.raw_user_meta_data->>'avatar_url', NEW.raw_user_meta_data->>'picture', '');
    v_base TEXT := REGEXP_REPLACE(LOWER(SPLIT_PART(v_email, '@', 1)), '[^a-z0-9_]', '', 'g');
    v_user TEXT;
    v_inv RECORD;
BEGIN
    IF v_base = '' THEN v_base := 'user'; END IF;
    v_user := LEFT(v_base, 18) || '_' || SUBSTRING(REPLACE(NEW.id::TEXT, '-', ''), 1, 4);

    INSERT INTO public.profiles (id, nombre, apodo, username, email, google_foto, en_linea, ultimo_latido)
    VALUES (NEW.id, v_name, v_name, v_user, NULLIF(v_email, ''), v_pic, TRUE, NOW())
    ON CONFLICT (id) DO UPDATE SET
        google_foto = CASE WHEN EXCLUDED.google_foto <> '' THEN EXCLUDED.google_foto ELSE profiles.google_foto END,
        en_linea = TRUE,
        ultimo_latido = NOW();

    FOR v_inv IN
        SELECT id, tienda_id FROM public.tienda_invitaciones
        WHERE LOWER(email) = v_email AND aceptada_por IS NULL
    LOOP
        INSERT INTO public.tienda_miembros (tienda_id, usuario_id, estado)
        VALUES (v_inv.tienda_id, NEW.id, 'APROBADO')
        ON CONFLICT (tienda_id, usuario_id) DO UPDATE SET estado = 'APROBADO', actualizado_en = NOW();

        UPDATE public.tienda_invitaciones
        SET aceptada_por = NEW.id, aceptada_en = NOW()
        WHERE id = v_inv.id;
    END LOOP;

    RETURN NEW;
END;
$$;

-- El administrador solo puede agregar cuentas a tiendas de su propiedad.
-- Si el Gmail ya existe, se agrega de inmediato; si no, queda invitado hasta registrarse.
CREATE OR REPLACE FUNCTION public.rpc_admin_agregar_cuenta(p_tienda_id BIGINT, p_email TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_uid UUID := auth.uid();
    v_email TEXT := LOWER(TRIM(COALESCE(p_email, '')));
    v_store RECORD;
    v_profile RECORD;
BEGIN
    IF v_uid IS NULL THEN RAISE EXCEPTION 'Inicia sesión para continuar.'; END IF;
    IF v_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' THEN
        RAISE EXCEPTION 'Escribe un correo válido.';
    END IF;

    SELECT id, nombre INTO v_store
    FROM public.tiendas
    WHERE id = p_tienda_id AND creado_por = v_uid AND activo = TRUE;
    IF NOT FOUND THEN RAISE EXCEPTION 'No tienes permiso para agregar cuentas a esa tienda.'; END IF;

    SELECT id, nombre, email, rol INTO v_profile
    FROM public.profiles
    WHERE LOWER(email) = v_email
    LIMIT 1;

    IF FOUND THEN
        IF v_profile.rol <> 'VENDEDOR' THEN
            RAISE EXCEPTION 'No puedes agregar una cuenta administradora como empleado.';
        END IF;
        INSERT INTO public.tienda_miembros (tienda_id, usuario_id, estado)
        VALUES (v_store.id, v_profile.id, 'APROBADO')
        ON CONFLICT (tienda_id, usuario_id) DO UPDATE SET estado = 'APROBADO', actualizado_en = NOW();
        DELETE FROM public.tienda_invitaciones WHERE tienda_id = v_store.id AND LOWER(email) = v_email;
        RETURN jsonb_build_object(
            'estado', 'AGREGADO',
            'message', COALESCE(v_profile.nombre, v_email) || ' ya tiene acceso a ' || v_store.nombre || '.'
        );
    END IF;

    INSERT INTO public.tienda_invitaciones (tienda_id, email, creado_por)
    VALUES (v_store.id, v_email, v_uid)
    ON CONFLICT (tienda_id, email) DO UPDATE
        SET creado_por = EXCLUDED.creado_por, creado_en = NOW(), aceptada_por = NULL, aceptada_en = NULL;

    RETURN jsonb_build_object(
        'estado', 'INVITADO',
        'message', 'Invitación guardada. La cuenta tendrá acceso cuando inicie sesión con ese Gmail.'
    );
END;
$$;
REVOKE ALL ON FUNCTION public.rpc_admin_agregar_cuenta(BIGINT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.rpc_admin_agregar_cuenta(BIGINT, TEXT) TO authenticated;

-- Solo el primer usuario puede reclamar el rol inicial de administrador.
CREATE OR REPLACE FUNCTION public.rpc_claim_initial_admin()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_uid UUID := auth.uid();
    v_exists BOOLEAN;
BEGIN
    IF v_uid IS NULL THEN RAISE EXCEPTION 'Inicia sesión con Google.'; END IF;
    PERFORM pg_advisory_xact_lock(824713908);
    SELECT EXISTS (SELECT 1 FROM public.profiles WHERE rol = 'ADMIN') INTO v_exists;
    IF v_exists THEN RETURN jsonb_build_object('claimed', FALSE); END IF;

    UPDATE public.profiles
    SET rol = 'ADMIN', permisos_modulos = '{"modulos":true,"dashboard":true,"ventas":true,"productos":true,"inventario":true,"lotes":true,"kardex":true,"categorias":true,"clientes_credito":true,"caja":true,"reportes":true,"personalizacion":true,"usuarios":true}'::jsonb
    WHERE id = v_uid;

    RETURN jsonb_build_object('claimed', TRUE);
END;
$$;
REVOKE ALL ON FUNCTION public.rpc_claim_initial_admin() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.rpc_claim_initial_admin() TO authenticated;


-- Protección de privilegios: un usuario no puede promocionarse ni activarse una licencia desde REST.
CREATE OR REPLACE FUNCTION public.guard_profile_privileges()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    IF CURRENT_USER = 'authenticated' AND (
        NEW.rol IS DISTINCT FROM OLD.rol OR
        NEW.permisos_modulos IS DISTINCT FROM OLD.permisos_modulos OR
        NEW.activo IS DISTINCT FROM OLD.activo OR
        NEW.licencia_activa IS DISTINCT FROM OLD.licencia_activa OR
        NEW.licencia_activada_en IS DISTINCT FROM OLD.licencia_activada_en OR
        NEW.licencia_clave_usada IS DISTINCT FROM OLD.licencia_clave_usada
    ) THEN
        RAISE EXCEPTION 'Los permisos y licencias solo se cambian desde los paneles autorizados.';
    END IF;
    RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS profiles_guard_privileges ON public.profiles;
CREATE TRIGGER profiles_guard_privileges
BEFORE UPDATE ON public.profiles
FOR EACH ROW EXECUTE FUNCTION public.guard_profile_privileges();

-- El administrador puede modificar el nombre, módulos y estado de un empleado de su tienda.
CREATE OR REPLACE FUNCTION public.rpc_admin_actualizar_cuenta(
    p_tienda_id BIGINT,
    p_usuario_id UUID,
    p_nombre TEXT,
    p_permisos JSONB,
    p_activo BOOLEAN
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_uid UUID := auth.uid();
    v_name TEXT := TRIM(COALESCE(p_nombre, ''));
    v_perms JSONB := COALESCE(p_permisos, '{}'::jsonb) || '{"usuarios":false,"modulos":false}'::jsonb;
BEGIN
    IF v_uid IS NULL THEN RAISE EXCEPTION 'Inicia sesión para continuar.'; END IF;
    IF p_usuario_id IS NULL OR p_usuario_id = v_uid THEN
        RAISE EXCEPTION 'No puedes cambiar los permisos de tu propia cuenta.';
    END IF;
    IF v_name = '' THEN RAISE EXCEPTION 'El nombre es obligatorio.'; END IF;
    IF p_permisos IS NOT NULL AND jsonb_typeof(p_permisos) <> 'object' THEN
        RAISE EXCEPTION 'La lista de permisos no es válida.';
    END IF;
    IF NOT EXISTS (
        SELECT 1 FROM public.tiendas
        WHERE id = p_tienda_id AND creado_por = v_uid AND activo = TRUE
    ) THEN
        RAISE EXCEPTION 'No tienes permiso para administrar esta tienda.';
    END IF;
    IF NOT EXISTS (
        SELECT 1 FROM public.tienda_miembros
        WHERE tienda_id = p_tienda_id AND usuario_id = p_usuario_id AND estado = 'APROBADO'
    ) THEN
        RAISE EXCEPTION 'Esta cuenta no pertenece a la tienda seleccionada.';
    END IF;

    UPDATE public.profiles
    SET nombre = v_name,
        apodo = v_name,
        permisos_modulos = v_perms,
        activo = COALESCE(p_activo, TRUE)
    WHERE id = p_usuario_id AND rol = 'VENDEDOR';

    IF NOT FOUND THEN RAISE EXCEPTION 'No se puede modificar una cuenta administradora.'; END IF;
    RETURN jsonb_build_object('ok', TRUE, 'message', 'Cuenta actualizada.');
END;
$$;
REVOKE ALL ON FUNCTION public.rpc_admin_actualizar_cuenta(BIGINT, UUID, TEXT, JSONB, BOOLEAN) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.rpc_admin_actualizar_cuenta(BIGINT, UUID, TEXT, JSONB, BOOLEAN) TO authenticated;

-- Mantener un único color para todos los botones.
ALTER TABLE public.configuracion_sistema ALTER COLUMN color_secundario SET DEFAULT '#f43f5e';
UPDATE public.configuracion_sistema SET color_secundario = color_primario;


-- ============================================================================
-- AF SYSTEM: CUENTAS DUALES (VENDEDOR + ADMIN) Y PERMISOS GRANT
-- ============================================================================
CREATE OR REPLACE FUNCTION public.rpc_claim_initial_admin()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_uid UUID := auth.uid();
BEGIN
    IF v_uid IS NULL THEN RAISE EXCEPTION 'Inicia sesión con Google.'; END IF;
    UPDATE public.profiles SET rol = 'ADMIN' WHERE id = v_uid;
    RETURN jsonb_build_object('claimed', TRUE);
END;
$$;

CREATE OR REPLACE FUNCTION public.rpc_admin_agregar_cuenta(p_tienda_id BIGINT, p_email TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_uid UUID := auth.uid();
    v_email TEXT := LOWER(TRIM(COALESCE(p_email, '')));
    v_store RECORD;
    v_profile RECORD;
BEGIN
    IF v_uid IS NULL THEN RAISE EXCEPTION 'Inicia sesión para continuar.'; END IF;
    IF v_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' THEN
        RAISE EXCEPTION 'Escribe un correo válido.';
    END IF;
    SELECT id, nombre INTO v_store FROM public.tiendas WHERE id = p_tienda_id AND creado_por = v_uid AND activo = TRUE;
    IF NOT FOUND THEN RAISE EXCEPTION 'No tienes permiso para agregar cuentas a esa tienda.'; END IF;
    SELECT id, nombre, email INTO v_profile FROM public.profiles WHERE LOWER(email) = v_email LIMIT 1;
    IF FOUND THEN
        IF v_profile.id = v_uid THEN RAISE EXCEPTION 'Ya eres el administrador de esta tienda.'; END IF;
        INSERT INTO public.tienda_miembros (tienda_id, usuario_id, estado)
        VALUES (v_store.id, v_profile.id, 'APROBADO')
        ON CONFLICT (tienda_id, usuario_id) DO UPDATE SET estado = 'APROBADO', actualizado_en = NOW();
        DELETE FROM public.tienda_invitaciones WHERE tienda_id = v_store.id AND LOWER(email) = v_email;
        RETURN jsonb_build_object('estado', 'AGREGADO', 'message', COALESCE(v_profile.nombre, v_email) || ' ya tiene acceso a ' || v_store.nombre || '.');
    END IF;
    INSERT INTO public.tienda_invitaciones (tienda_id, email, creado_por)
    VALUES (v_store.id, v_email, v_uid)
    ON CONFLICT (tienda_id, email) DO UPDATE SET creado_por = EXCLUDED.creado_por, creado_en = NOW(), aceptada_por = NULL, aceptada_en = NULL;
    RETURN jsonb_build_object('estado', 'INVITADO', 'message', 'Invitación guardada. La cuenta tendrá acceso cuando inicie sesión con ese Gmail.');
END;
$$;

CREATE OR REPLACE FUNCTION public.rpc_admin_actualizar_cuenta(
    p_tienda_id BIGINT,
    p_usuario_id UUID,
    p_nombre TEXT,
    p_permisos JSONB,
    p_activo BOOLEAN
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_uid UUID := auth.uid();
    v_name TEXT := TRIM(COALESCE(p_nombre, ''));
    v_perms JSONB := COALESCE(p_permisos, '{}'::jsonb) || '{"usuarios":false,"modulos":false}'::jsonb;
BEGIN
    IF v_uid IS NULL THEN RAISE EXCEPTION 'Inicia sesión para continuar.'; END IF;
    IF p_usuario_id IS NULL OR p_usuario_id = v_uid THEN RAISE EXCEPTION 'No puedes cambiar los permisos de tu propia cuenta.'; END IF;
    IF v_name = '' THEN RAISE EXCEPTION 'El nombre es obligatorio.'; END IF;
    IF p_permisos IS NOT NULL AND jsonb_typeof(p_permisos) <> 'object' THEN RAISE EXCEPTION 'La lista de permisos no es válida.'; END IF;
    IF NOT EXISTS (SELECT 1 FROM public.tiendas WHERE id = p_tienda_id AND creado_por = v_uid AND activo = TRUE) THEN
        RAISE EXCEPTION 'No tienes permiso para administrar esta tienda.';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.tienda_miembros WHERE tienda_id = p_tienda_id AND usuario_id = p_usuario_id AND estado = 'APROBADO') THEN
        RAISE EXCEPTION 'Esta cuenta no pertenece a la tienda seleccionada.';
    END IF;
    UPDATE public.profiles SET nombre = v_name, apodo = v_name, permisos_modulos = v_perms, activo = COALESCE(p_activo, TRUE)
    WHERE id = p_usuario_id AND id <> v_uid;
    IF NOT FOUND THEN RAISE EXCEPTION 'Cuenta no encontrada.'; END IF;
    RETURN jsonb_build_object('ok', TRUE, 'message', 'Cuenta actualizada.');
END;
$$;

GRANT USAGE ON SCHEMA public TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE
    public.profiles, public.tiendas, public.tienda_miembros, public.configuracion_sistema,
    public.categorias, public.productos, public.lotes, public.clientes_credito,
    public.caja_sesiones, public.caja_movimientos_extra, public.ventas, public.venta_detalles,
    public.venta_pagos, public.abonos_credito, public.kardex_movimientos, public.pos_camara_cola,
    public.notificaciones_sistema, public.auditoria_sistema, public.usuario_historial_cambios,
    public.tutorial_vistos_email
TO authenticated;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO authenticated;
GRANT EXECUTE ON FUNCTION
    public.is_store_owner(BIGINT), public.is_store_approved_member(BIGINT), public.can_access_store(BIGINT), public.puede_ver_perfil(UUID),
    public.rpc_join_store_by_code(TEXT), public.rpc_activar_licencia(TEXT),
    public.rpc_admin_agregar_cuenta(BIGINT, TEXT), public.rpc_claim_initial_admin(),
    public.rpc_admin_actualizar_cuenta(BIGINT, UUID, TEXT, JSONB, BOOLEAN)
TO authenticated;
GRANT EXECUTE ON FUNCTION
    public.rpc_camara_catalogo(BIGINT, TEXT),
    public.rpc_camara_enviar(BIGINT, TEXT, BIGINT, TEXT, NUMERIC, TEXT),
    public.rpc_listar_licencias(TEXT), public.rpc_cambiar_pin_proveedor(TEXT, TEXT)
TO anon, authenticated;
NOTIFY pgrst, 'reload schema';


-- ============================================================================

-- ============================================================================
-- AF SYSTEM — SQL DEFINITIVO (LICENCIAS + TIENDAS + CLIENTES + RLS SIN ERRORES)
-- Pega y ejecuta este script en Supabase -> SQL Editor -> Run
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

ALTER TABLE public.profiles
    ADD COLUMN IF NOT EXISTS licencia_vence_en TIMESTAMPTZ NULL,
    ADD COLUMN IF NOT EXISTS licencia_plan TEXT NOT NULL DEFAULT '';

UPDATE public.profiles
SET activo = COALESCE(activo, TRUE),
    licencia_vence_en = COALESCE(licencia_vence_en, NOW() + INTERVAL '30 days'),
    licencia_plan = CASE WHEN COALESCE(licencia_plan, '') = '' THEN 'MENSUAL' ELSE licencia_plan END
WHERE licencia_activa = TRUE AND licencia_vence_en IS NULL;

ALTER TABLE public.licencias_temporales
    ADD COLUMN IF NOT EXISTS duracion_dias INT NOT NULL DEFAULT 30,
    ADD COLUMN IF NOT EXISTS plan_tipo TEXT NOT NULL DEFAULT 'MENSUAL';

ALTER TABLE public.tiendas
    ADD COLUMN IF NOT EXISTS password_hash TEXT NOT NULL DEFAULT '';

-- 1. Funciones de acceso y licencia vigente
CREATE OR REPLACE FUNCTION public.usuario_tiene_licencia_vigente(p_uid UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $fn$
    SELECT EXISTS (
        SELECT 1
        FROM public.profiles
        WHERE id = p_uid
          AND COALESCE(activo, TRUE) = TRUE
          AND licencia_activa = TRUE
          AND licencia_vence_en IS NOT NULL
          AND licencia_vence_en > NOW()
    );
$fn$;

CREATE OR REPLACE FUNCTION public.is_store_owner(p_tid BIGINT)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $fn$
    SELECT EXISTS (
        SELECT 1
        FROM public.tiendas t
        WHERE t.id = p_tid
          AND t.creado_por = auth.uid()
          AND t.activo = TRUE
          AND public.usuario_tiene_licencia_vigente(t.creado_por)
    );
$fn$;

CREATE OR REPLACE FUNCTION public.is_store_approved_member(p_tid BIGINT)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $fn$
    SELECT EXISTS (
        SELECT 1
        FROM public.tienda_miembros tm
        JOIN public.tiendas t ON t.id = tm.tienda_id
        WHERE tm.tienda_id = p_tid
          AND tm.usuario_id = auth.uid()
          AND tm.estado = 'APROBADO'
          AND t.activo = TRUE
          AND t.suspendida = FALSE
          AND public.usuario_tiene_licencia_vigente(t.creado_por)
    );
$fn$;

CREATE OR REPLACE FUNCTION public.can_access_store(p_tid BIGINT)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $fn$
    SELECT public.is_store_owner(p_tid) OR public.is_store_approved_member(p_tid);
$fn$;

CREATE OR REPLACE FUNCTION public.is_store_member_any(p_tid BIGINT)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $fn$
    SELECT EXISTS (
        SELECT 1
        FROM public.tienda_miembros
        WHERE tienda_id = p_tid
          AND usuario_id = auth.uid()
          AND estado IN ('APROBADO', 'PENDIENTE')
    );
$fn$;

-- 2. Proteger privilegios en profiles
CREATE OR REPLACE FUNCTION public.guard_profile_privileges()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $fn$
BEGIN
    IF CURRENT_USER = 'authenticated' AND (
        NEW.rol IS DISTINCT FROM OLD.rol OR
        NEW.permisos_modulos IS DISTINCT FROM OLD.permisos_modulos OR
        NEW.activo IS DISTINCT FROM OLD.activo OR
        NEW.licencia_activa IS DISTINCT FROM OLD.licencia_activa OR
        NEW.licencia_activada_en IS DISTINCT FROM OLD.licencia_activada_en OR
        NEW.licencia_vence_en IS DISTINCT FROM OLD.licencia_vence_en OR
        NEW.licencia_plan IS DISTINCT FROM OLD.licencia_plan OR
        NEW.licencia_clave_usada IS DISTINCT FROM OLD.licencia_clave_usada
    ) THEN
        RAISE EXCEPTION 'Los permisos y licencias solo se cambian desde los paneles autorizados.';
    END IF;
    RETURN NEW;
END;
$fn$;

-- 3. Limpiar y recrear políticas RLS limpias en todas las tablas
ALTER TABLE public.profiles NO FORCE ROW LEVEL SECURITY;
ALTER TABLE public.tiendas NO FORCE ROW LEVEL SECURITY;
ALTER TABLE public.tienda_miembros NO FORCE ROW LEVEL SECURITY;

DO $do$
DECLARE
    tbl TEXT;
    pol RECORD;
BEGIN
    FOREACH tbl IN ARRAY ARRAY['tiendas', 'configuracion_sistema'] LOOP
        EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', tbl);
        EXECUTE format('ALTER TABLE public.%I NO FORCE ROW LEVEL SECURITY', tbl);
        FOR pol IN
            SELECT policyname FROM pg_policies WHERE schemaname = 'public' AND tablename = tbl
        LOOP
            EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', pol.policyname, tbl);
        END LOOP;
    END LOOP;

    FOREACH tbl IN ARRAY ARRAY[
        'categorias','productos','lotes','clientes_credito','caja_sesiones',
        'caja_movimientos_extra','ventas','abonos_credito','kardex_movimientos',
        'pos_camara_cola','notificaciones_sistema','auditoria_sistema'
    ] LOOP
        EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', tbl);
        EXECUTE format('ALTER TABLE public.%I NO FORCE ROW LEVEL SECURITY', tbl);
        FOR pol IN
            SELECT policyname FROM pg_policies WHERE schemaname = 'public' AND tablename = tbl
        LOOP
            EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', pol.policyname, tbl);
        END LOOP;
        EXECUTE format(
            'CREATE POLICY "%s_store_access" ON public.%I FOR ALL TO authenticated USING (public.can_access_store(tienda_id)) WITH CHECK (public.can_access_store(tienda_id))',
            tbl, tbl
        );
    END LOOP;
END $do$;

CREATE POLICY "tiendas_select_isolated" ON public.tiendas
FOR SELECT TO authenticated
USING (creado_por = auth.uid() OR public.is_store_member_any(id));

CREATE POLICY "tiendas_insert_owner" ON public.tiendas
FOR INSERT TO authenticated
WITH CHECK (
    creado_por = auth.uid()
    AND public.usuario_tiene_licencia_vigente(auth.uid())
    AND LENGTH(TRIM(COALESCE(password_hash, ''))) >= 4
);

CREATE POLICY "tiendas_update_owner" ON public.tiendas
FOR UPDATE TO authenticated
USING (creado_por = auth.uid() AND public.usuario_tiene_licencia_vigente(auth.uid()))
WITH CHECK (creado_por = auth.uid() AND public.usuario_tiene_licencia_vigente(auth.uid()));

CREATE POLICY "tiendas_delete_owner" ON public.tiendas
FOR DELETE TO authenticated
USING (creado_por = auth.uid() AND public.usuario_tiene_licencia_vigente(auth.uid()));

CREATE POLICY "cfg_store_access" ON public.configuracion_sistema
FOR SELECT TO authenticated
USING (public.can_access_store(id) OR public.is_store_member_any(id));

CREATE POLICY "cfg_owner_write" ON public.configuracion_sistema
FOR ALL TO authenticated
USING (public.is_store_owner(id))
WITH CHECK (public.is_store_owner(id));

-- 4. RPC: Estado exacto de licencia del usuario actual (días, horas, minutos y segundos)
CREATE OR REPLACE FUNCTION public.rpc_mi_licencia()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
    v_uid UUID := auth.uid();
    v_prof RECORD;
    v_sec BIGINT := 0;
    v_active BOOLEAN := FALSE;
BEGIN
    IF v_uid IS NULL THEN
        RAISE EXCEPTION 'Sesión expirada. Vuelve a iniciar sesión con Google.';
    END IF;

    SELECT id, email, licencia_activa, licencia_activada_en, licencia_vence_en, licencia_plan
    INTO v_prof
    FROM public.profiles
    WHERE id = v_uid
    LIMIT 1;

    IF NOT FOUND THEN
        RETURN jsonb_build_object(
            'licencia_activa', FALSE,
            'segundos_restantes', 0,
            'dias_restantes', 0,
            'horas_restantes', 0,
            'minutos_restantes', 0,
            'vence_en', NULL,
            'plan', '',
            'email', ''
        );
    END IF;

    IF v_prof.licencia_activa AND v_prof.licencia_vence_en IS NOT NULL AND v_prof.licencia_vence_en > NOW() THEN
        v_active := TRUE;
        v_sec := GREATEST(0, FLOOR(EXTRACT(EPOCH FROM (v_prof.licencia_vence_en - NOW())))::BIGINT);
    END IF;

    RETURN jsonb_build_object(
        'licencia_activa', v_active,
        'email', COALESCE(v_prof.email, ''),
        'activada_en', v_prof.licencia_activada_en,
        'vence_en', v_prof.licencia_vence_en,
        'plan', COALESCE(v_prof.licencia_plan, ''),
        'segundos_restantes', v_sec,
        'dias_restantes', (v_sec / 86400)::INT,
        'horas_restantes', ((v_sec % 86400) / 3600)::INT,
        'minutos_restantes', ((v_sec % 3600) / 60)::INT
    );
END;
$fn$;

-- 5. RPC: Crear tienda atómicamente (valida licencia + contraseña obligatoria sin errores RLS)
CREATE OR REPLACE FUNCTION public.rpc_crear_tienda(
    p_nombre TEXT,
    p_password_hash TEXT,
    p_moneda TEXT DEFAULT 'PEN',
    p_simbolo TEXT DEFAULT 'S/',
    p_color TEXT DEFAULT '#f43f5e',
    p_requiere_aprobacion BOOLEAN DEFAULT FALSE,
    p_codigo_acceso TEXT DEFAULT '',
    p_camara_token TEXT DEFAULT '',
    p_lema TEXT DEFAULT 'MODA, TALLAS Y CONTROL DE VENTAS',
    p_modo_tema TEXT DEFAULT 'dark',
    p_alerta_stock_minimo INT DEFAULT 3
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $fn$
DECLARE
    v_uid UUID := auth.uid();
    v_nom TEXT := TRIM(COALESCE(p_nombre, ''));
    v_pass TEXT := TRIM(COALESCE(p_password_hash, ''));
    v_code TEXT := TRIM(COALESCE(p_codigo_acceso, ''));
    v_cam TEXT := TRIM(COALESCE(p_camara_token, ''));
    v_row public.tiendas%ROWTYPE;
BEGIN
    IF v_uid IS NULL THEN
        RAISE EXCEPTION 'Tu sesión de Google expiró. Cierra sesión y vuelve a entrar.';
    END IF;

    IF NOT public.usuario_tiene_licencia_vigente(v_uid) THEN
        RAISE EXCEPTION 'Tu licencia venció o fue revocada. Activa una licencia vigente para crear tiendas.';
    END IF;

    IF v_nom = '' THEN
        RAISE EXCEPTION 'El nombre de la tienda es obligatorio.';
    END IF;

    IF LENGTH(v_pass) < 4 THEN
        RAISE EXCEPTION 'Debes ingresar una contraseña obligatoria de al menos 4 caracteres.';
    END IF;

    IF v_code = '' THEN
        v_code := 'ROP-' || UPPER(SUBSTRING(ENCODE(gen_random_bytes(4), 'hex'), 1, 6));
    END IF;
    IF v_cam = '' THEN
        v_cam := 'CAM-' || UPPER(SUBSTRING(ENCODE(gen_random_bytes(6), 'hex'), 1, 10));
    END IF;

    INSERT INTO public.tiendas (
        nombre, creado_por, password_hash, requiere_aprobacion, codigo_acceso, camara_token
    )
    VALUES (
        v_nom, v_uid, v_pass, COALESCE(p_requiere_aprobacion, FALSE), v_code, v_cam
    )
    RETURNING * INTO v_row;

    INSERT INTO public.configuracion_sistema (
        id, nombre_bodega, lema, moneda, simbolo_moneda, modo_tema, color_primario, alerta_stock_minimo
    )
    VALUES (
        v_row.id,
        v_row.nombre,
        COALESCE(NULLIF(TRIM(p_lema), ''), 'MODA, TALLAS Y CONTROL DE VENTAS'),
        COALESCE(NULLIF(TRIM(p_moneda), ''), 'PEN'),
        COALESCE(NULLIF(TRIM(p_simbolo), ''), 'S/'),
        COALESCE(NULLIF(TRIM(p_modo_tema), ''), 'dark'),
        COALESCE(NULLIF(TRIM(p_color), ''), '#f43f5e'),
        COALESCE(p_alerta_stock_minimo, 3)
    );

    INSERT INTO public.categorias (tienda_id, nombre, color_hex) VALUES
        (v_row.id, 'Polos y Camisetas', '#f43f5e'),
        (v_row.id, 'Pantalones y Jeans', '#38bdf8'),
        (v_row.id, 'Poleras y Casacas', '#a855f7'),
        (v_row.id, 'Vestidos y Faldas', '#ec4899'),
        (v_row.id, 'Calzado', '#f59e0b'),
        (v_row.id, 'Accesorios', '#10b981');

    RETURN to_jsonb(v_row) - 'password_hash';
END;
$fn$;

-- 6. RPC: Crear cliente (desde Caja / Vender / Fiados sin problemas RLS)
CREATE OR REPLACE FUNCTION public.rpc_crear_cliente(
    p_tienda_id BIGINT,
    p_codigo_cliente TEXT,
    p_nombre_completo TEXT,
    p_telefono TEXT DEFAULT '',
    p_documento_identidad TEXT DEFAULT '',
    p_direccion TEXT DEFAULT '',
    p_notas TEXT DEFAULT '',
    p_limite_credito NUMERIC DEFAULT 500
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
    v_uid UUID := auth.uid();
    v_row public.clientes_credito%ROWTYPE;
BEGIN
    IF v_uid IS NULL THEN
        RAISE EXCEPTION 'Tu sesión de Google expiró. Vuelve a iniciar sesión.';
    END IF;

    IF NOT public.can_access_store(p_tienda_id) THEN
        RAISE EXCEPTION 'No tienes acceso activo o la licencia de esta tienda venció.';
    END IF;

    INSERT INTO public.clientes_credito (
        tienda_id, codigo_cliente, nombre_completo, telefono,
        documento_identidad, direccion, notas, limite_credito
    )
    VALUES (
        p_tienda_id,
        COALESCE(NULLIF(TRIM(p_codigo_cliente), ''), 'CLI-' || FLOOR(1000 + RANDOM() * 9000)::TEXT),
        TRIM(COALESCE(p_nombre_completo, '')),
        COALESCE(p_telefono, ''),
        COALESCE(p_documento_identidad, ''),
        COALESCE(p_direccion, ''),
        COALESCE(p_notas, ''),
        GREATEST(0, COALESCE(p_limite_credito, 0))
    )
    RETURNING * INTO v_row;

    RETURN to_jsonb(v_row);
END;
$fn$;

-- 7. RPCs de acceso, licencias de tiendas y verificación de contraseña
CREATE OR REPLACE FUNCTION public.rpc_estado_acceso_tienda(p_tienda_id BIGINT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
    v_uid UUID := auth.uid();
    v_owner UUID;
    v_susp BOOLEAN;
    v_has_pass BOOLEAN;
    v_lic_ok BOOLEAN;
    v_vence TIMESTAMPTZ;
    v_sec BIGINT := 0;
    v_is_member BOOLEAN := FALSE;
BEGIN
    IF v_uid IS NULL THEN RAISE EXCEPTION 'No autenticado.'; END IF;

    SELECT t.creado_por, t.suspendida, (LENGTH(TRIM(COALESCE(t.password_hash, ''))) >= 4), p.licencia_vence_en
    INTO v_owner, v_susp, v_has_pass, v_vence
    FROM public.tiendas t
    JOIN public.profiles p ON p.id = t.creado_por
    WHERE t.id = p_tienda_id AND t.activo = TRUE;

    IF NOT FOUND THEN
        RETURN jsonb_build_object('permitido', FALSE, 'licencia_vigente', FALSE, 'motivo', 'Tienda no encontrada.');
    END IF;

    IF v_owner <> v_uid THEN
        SELECT EXISTS (
            SELECT 1 FROM public.tienda_miembros
            WHERE tienda_id = p_tienda_id AND usuario_id = v_uid AND estado = 'APROBADO'
        ) INTO v_is_member;
        IF NOT v_is_member THEN
            RETURN jsonb_build_object('permitido', FALSE, 'licencia_vigente', TRUE, 'motivo', 'Sin acceso aprobado a esta tienda.');
        END IF;
    END IF;

    v_lic_ok := public.usuario_tiene_licencia_vigente(v_owner);
    IF NOT v_lic_ok THEN
        RETURN jsonb_build_object(
            'permitido', FALSE,
            'licencia_vigente', FALSE,
            'tiene_password', v_has_pass,
            'motivo', 'La licencia venció o fue revocada. No se puede ingresar a ninguna tienda.'
        );
    END IF;

    IF v_owner <> v_uid AND v_susp THEN
        RETURN jsonb_build_object('permitido', FALSE, 'licencia_vigente', TRUE, 'tiene_password', v_has_pass, 'motivo', 'Tienda suspendida por el administrador.');
    END IF;

    v_sec := GREATEST(0, FLOOR(EXTRACT(EPOCH FROM (v_vence - NOW())))::BIGINT);

    RETURN jsonb_build_object(
        'permitido', TRUE,
        'licencia_vigente', TRUE,
        'tiene_password', v_has_pass,
        'licencia_vence_en', v_vence,
        'segundos_restantes', v_sec,
        'dias_restantes', (v_sec / 86400)::INT,
        'horas_restantes', ((v_sec % 86400) / 3600)::INT,
        'minutos_restantes', ((v_sec % 3600) / 60)::INT
    );
END;
$fn$;

CREATE OR REPLACE FUNCTION public.rpc_licencias_tiendas(p_tids BIGINT[])
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
    v_uid UUID := auth.uid();
    v_out JSONB := '{}'::jsonb;
    v_row RECORD;
    v_sec BIGINT;
BEGIN
    IF v_uid IS NULL THEN RAISE EXCEPTION 'No autenticado.'; END IF;

    FOR v_row IN
        SELECT
            t.id,
            public.usuario_tiene_licencia_vigente(t.creado_por) AS lic_ok,
            (LENGTH(TRIM(COALESCE(t.password_hash, ''))) >= 4) AS has_pass,
            p.licencia_vence_en
        FROM public.tiendas t
        JOIN public.profiles p ON p.id = t.creado_por
        WHERE t.id = ANY(COALESCE(p_tids, ARRAY[]::BIGINT[]))
          AND (
              t.creado_por = v_uid
              OR EXISTS (
                  SELECT 1 FROM public.tienda_miembros tm
                  WHERE tm.tienda_id = t.id AND tm.usuario_id = v_uid
              )
          )
    LOOP
        v_sec := CASE
            WHEN v_row.lic_ok AND v_row.licencia_vence_en IS NOT NULL
            THEN GREATEST(0, FLOOR(EXTRACT(EPOCH FROM (v_row.licencia_vence_en - NOW())))::BIGINT)
            ELSE 0
        END;
        v_out := v_out || jsonb_build_object(
            v_row.id::TEXT,
            jsonb_build_object(
                'licencia_vigente', v_row.lic_ok,
                'tiene_password', v_row.has_pass,
                'licencia_vence_en', v_row.licencia_vence_en,
                'segundos_restantes', v_sec,
                'dias_restantes', (v_sec / 86400)::INT,
                'horas_restantes', ((v_sec % 86400) / 3600)::INT,
                'minutos_restantes', ((v_sec % 3600) / 60)::INT
            )
        );
    END LOOP;

    RETURN v_out;
END;
$fn$;

CREATE OR REPLACE FUNCTION public.rpc_verificar_password_tienda(p_tienda_id BIGINT, p_password_hash TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $fn$
DECLARE
    v_uid UUID := auth.uid();
    v_stored TEXT;
    v_in TEXT := LOWER(TRIM(COALESCE(p_password_hash, '')));
BEGIN
    IF v_uid IS NULL THEN RAISE EXCEPTION 'No autenticado.'; END IF;

    SELECT password_hash INTO v_stored
    FROM public.tiendas
    WHERE id = p_tienda_id AND activo = TRUE;

    IF NOT FOUND THEN RAISE EXCEPTION 'Tienda no encontrada.'; END IF;

    IF LENGTH(TRIM(COALESCE(v_stored, ''))) < 4 THEN
        RAISE EXCEPTION 'Esta tienda aún no tiene contraseña configurada. Edítala para asignar una contraseña.';
    END IF;

    IF v_in = '' OR (v_in <> LOWER(TRIM(v_stored)) AND v_in <> ENCODE(DIGEST(TRIM(v_stored), 'sha256'), 'hex')) THEN
        RAISE EXCEPTION 'Contraseña de tienda incorrecta.';
    END IF;

    RETURN jsonb_build_object('ok', TRUE);
END;
$fn$;

-- 8. RPCs del Proveedor (Mensual 30d / Anual 365d acumulables + días/horas/minutos)
DROP FUNCTION IF EXISTS public.rpc_generar_clave_5min(TEXT, BOOLEAN);
DROP FUNCTION IF EXISTS public.rpc_generar_clave_5min(TEXT, BOOLEAN, TEXT);
CREATE OR REPLACE FUNCTION public.rpc_generar_clave_5min(
    p_pin TEXT,
    p_forzar BOOLEAN DEFAULT FALSE,
    p_plan TEXT DEFAULT 'MENSUAL'
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $fn$
DECLARE
    v_ok BOOLEAN;
    v_cur RECORD;
    v_clave TEXT;
    v_exp TIMESTAMPTZ;
    v_plan TEXT := UPPER(TRIM(COALESCE(p_plan, 'MENSUAL')));
    v_dias INT := CASE WHEN UPPER(TRIM(COALESCE(p_plan, 'MENSUAL'))) = 'ANUAL' THEN 365 ELSE 30 END;
BEGIN
    IF v_plan NOT IN ('MENSUAL', 'ANUAL') THEN v_plan := 'MENSUAL'; END IF;

    SELECT EXISTS (
        SELECT 1 FROM public.proveedor_config
        WHERE id = 1 AND pin_hash = ENCODE(DIGEST(COALESCE(p_pin, ''), 'sha256'), 'hex')
    ) INTO v_ok;
    IF NOT v_ok THEN RAISE EXCEPTION 'PIN de proveedor incorrecto.'; END IF;

    IF NOT p_forzar THEN
        SELECT clave, expira_en, plan_tipo, duracion_dias INTO v_cur
        FROM public.licencias_temporales
        WHERE activa = TRUE AND usada_por IS NULL AND expira_en > NOW() AND plan_tipo = v_plan
        ORDER BY id DESC LIMIT 1;

        IF FOUND THEN
            RETURN jsonb_build_object(
                'clave', v_cur.clave,
                'expira_en', v_cur.expira_en,
                'plan_tipo', v_cur.plan_tipo,
                'duracion_dias', v_cur.duracion_dias,
                'segundos_restantes', GREATEST(0, EXTRACT(EPOCH FROM (v_cur.expira_en - NOW()))::INT)
            );
        END IF;
    END IF;

    UPDATE public.licencias_temporales SET activa = FALSE WHERE usada_por IS NULL AND activa = TRUE;

    v_clave := CASE WHEN v_plan = 'ANUAL' THEN 'AFAN-' ELSE 'AFMS-' END
        || UPPER(SUBSTRING(ENCODE(gen_random_bytes(3), 'hex'), 1, 4))
        || '-' || UPPER(SUBSTRING(ENCODE(gen_random_bytes(3), 'hex'), 1, 4));
    v_exp := NOW() + INTERVAL '5 minutes';

    INSERT INTO public.licencias_temporales (clave, expira_en, activa, duracion_dias, plan_tipo)
    VALUES (v_clave, v_exp, TRUE, v_dias, v_plan);

    RETURN jsonb_build_object(
        'clave', v_clave,
        'expira_en', v_exp,
        'plan_tipo', v_plan,
        'duracion_dias', v_dias,
        'segundos_restantes', 300
    );
END;
$fn$;

CREATE OR REPLACE FUNCTION public.rpc_activar_licencia(p_clave TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $fn$
DECLARE
    v_uid UUID := auth.uid();
    v_prof RECORD;
    v_lic RECORD;
    v_base TIMESTAMPTZ;
    v_nuevo_vence TIMESTAMPTZ;
    v_dias INT;
    v_sec BIGINT;
BEGIN
    IF v_uid IS NULL THEN RAISE EXCEPTION 'Inicia sesión con tu Gmail primero.'; END IF;

    SELECT id, email, licencia_activa, licencia_vence_en
    INTO v_prof
    FROM public.profiles
    WHERE id = v_uid
    LIMIT 1;

    IF NOT FOUND THEN RAISE EXCEPTION 'Perfil no encontrado.'; END IF;

    SELECT * INTO v_lic
    FROM public.licencias_temporales
    WHERE UPPER(TRIM(clave)) = UPPER(TRIM(COALESCE(p_clave, '')))
      AND activa = TRUE
      AND usada_por IS NULL
      AND expira_en > NOW()
    LIMIT 1;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Clave inválida, ya usada o vencida (duran solo 5 minutos). Pide una nueva al proveedor.';
    END IF;

    v_dias := COALESCE(v_lic.duracion_dias, 30);

    IF v_prof.licencia_activa AND v_prof.licencia_vence_en IS NOT NULL AND v_prof.licencia_vence_en > NOW() THEN
        v_base := v_prof.licencia_vence_en;
    ELSE
        v_base := NOW();
    END IF;

    v_nuevo_vence := v_base + MAKE_INTERVAL(days => v_dias);

    UPDATE public.licencias_temporales
    SET usada_por = v_uid, usada_email = COALESCE(v_prof.email, ''), usada_en = NOW(), activa = FALSE
    WHERE id = v_lic.id;

    UPDATE public.profiles
    SET licencia_activa = TRUE,
        licencia_activada_en = COALESCE(licencia_activada_en, NOW()),
        licencia_vence_en = v_nuevo_vence,
        licencia_plan = COALESCE(v_lic.plan_tipo, 'MENSUAL'),
        licencia_clave_usada = v_lic.clave
    WHERE id = v_uid;

    v_sec := GREATEST(0, FLOOR(EXTRACT(EPOCH FROM (v_nuevo_vence - NOW())))::BIGINT);

    RETURN jsonb_build_object(
        'activada', TRUE,
        'plan_tipo', COALESCE(v_lic.plan_tipo, 'MENSUAL'),
        'dias_agregados', v_dias,
        'licencia_vence_en', v_nuevo_vence,
        'segundos_restantes', v_sec,
        'dias_restantes', (v_sec / 86400)::INT,
        'horas_restantes', ((v_sec % 86400) / 3600)::INT,
        'minutos_restantes', ((v_sec % 3600) / 60)::INT,
        'message', '¡Se sumaron ' || v_dias || ' días a tu licencia! Vigente hasta ' || TO_CHAR(v_nuevo_vence AT TIME ZONE 'America/Lima', 'DD/MM/YYYY HH24:MI')
    );
END;
$fn$;

CREATE OR REPLACE FUNCTION public.rpc_listar_licencias(p_pin TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $fn$
DECLARE
    v_ok BOOLEAN;
BEGIN
    SELECT EXISTS (
        SELECT 1 FROM public.proveedor_config
        WHERE id = 1 AND pin_hash = ENCODE(DIGEST(COALESCE(p_pin, ''), 'sha256'), 'hex')
    ) INTO v_ok;
    IF NOT v_ok THEN RAISE EXCEPTION 'PIN de proveedor incorrecto.'; END IF;

    RETURN jsonb_build_object(
        'cuentas', COALESCE((SELECT jsonb_agg(row_to_json(c)) FROM (
            SELECT
                id, nombre, email, username, rol,
                (licencia_activa AND licencia_vence_en IS NOT NULL AND licencia_vence_en > NOW()) AS licencia_activa,
                licencia_activada_en,
                licencia_vence_en,
                licencia_plan,
                CASE
                    WHEN licencia_activa AND licencia_vence_en IS NOT NULL AND licencia_vence_en > NOW()
                    THEN GREATEST(0, FLOOR(EXTRACT(EPOCH FROM (licencia_vence_en - NOW())))::BIGINT)
                    ELSE 0
                END AS segundos_restantes,
                CASE
                    WHEN licencia_activa AND licencia_vence_en IS NOT NULL AND licencia_vence_en > NOW()
                    THEN (FLOOR(EXTRACT(EPOCH FROM (licencia_vence_en - NOW())))::BIGINT / 86400)::INT
                    ELSE 0
                END AS dias_restantes,
                licencia_clave_usada,
                creado_en
            FROM public.profiles
            ORDER BY (licencia_activa AND licencia_vence_en > NOW()) DESC, creado_en DESC
            LIMIT 150
        ) c), '[]'::jsonb),
        'historial_claves', COALESCE((SELECT jsonb_agg(row_to_json(k)) FROM (
            SELECT id, clave, plan_tipo, duracion_dias, expira_en, usada_email, usada_en, activa, creado_en
            FROM public.licencias_temporales
            ORDER BY id DESC LIMIT 25
        ) k), '[]'::jsonb)
    );
END;
$fn$;

DROP FUNCTION IF EXISTS public.rpc_toggle_licencia_usuario(TEXT, UUID, BOOLEAN);
DROP FUNCTION IF EXISTS public.rpc_toggle_licencia_usuario(TEXT, UUID, BOOLEAN, INT);
CREATE OR REPLACE FUNCTION public.rpc_toggle_licencia_usuario(
    p_pin TEXT,
    p_user_id UUID,
    p_activar BOOLEAN,
    p_dias INT DEFAULT 30
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $fn$
DECLARE
    v_ok BOOLEAN;
    v_prof RECORD;
    v_base TIMESTAMPTZ;
    v_vence TIMESTAMPTZ;
    v_dias INT := GREATEST(1, COALESCE(p_dias, 30));
    v_sec BIGINT;
BEGIN
    SELECT EXISTS (
        SELECT 1 FROM public.proveedor_config
        WHERE id = 1 AND pin_hash = ENCODE(DIGEST(COALESCE(p_pin, ''), 'sha256'), 'hex')
    ) INTO v_ok;
    IF NOT v_ok THEN RAISE EXCEPTION 'PIN de proveedor incorrecto.'; END IF;

    IF NOT p_activar THEN
        UPDATE public.profiles
        SET licencia_activa = FALSE,
            licencia_vence_en = NULL,
            licencia_plan = ''
        WHERE id = p_user_id;

        RETURN jsonb_build_object('ok', TRUE, 'licencia_activa', FALSE, 'dias_restantes', 0, 'segundos_restantes', 0);
    END IF;

    SELECT licencia_activa, licencia_vence_en INTO v_prof FROM public.profiles WHERE id = p_user_id;
    IF v_prof.licencia_activa AND v_prof.licencia_vence_en IS NOT NULL AND v_prof.licencia_vence_en > NOW() THEN
        v_base := v_prof.licencia_vence_en;
    ELSE
        v_base := NOW();
    END IF;

    v_vence := v_base + MAKE_INTERVAL(days => v_dias);

    UPDATE public.profiles
    SET licencia_activa = TRUE,
        licencia_activada_en = COALESCE(licencia_activada_en, NOW()),
        licencia_vence_en = v_vence,
        licencia_plan = CASE WHEN v_dias >= 365 THEN 'ANUAL' ELSE 'MENSUAL' END
    WHERE id = p_user_id;

    v_sec := GREATEST(0, FLOOR(EXTRACT(EPOCH FROM (v_vence - NOW())))::BIGINT);

    RETURN jsonb_build_object(
        'ok', TRUE,
        'licencia_activa', TRUE,
        'licencia_vence_en', v_vence,
        'segundos_restantes', v_sec,
        'dias_restantes', (v_sec / 86400)::INT
    );
END;
$fn$;

CREATE OR REPLACE FUNCTION public.rpc_cambiar_pin_proveedor(p_pin_actual TEXT, p_pin_nuevo TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $fn$
DECLARE
    v_ok BOOLEAN;
BEGIN
    SELECT EXISTS (
        SELECT 1 FROM public.proveedor_config
        WHERE id = 1 AND pin_hash = ENCODE(DIGEST(COALESCE(p_pin_actual, ''), 'sha256'), 'hex')
    ) INTO v_ok;
    IF NOT v_ok THEN RAISE EXCEPTION 'El PIN actual es incorrecto.'; END IF;
    IF LENGTH(TRIM(COALESCE(p_pin_nuevo, ''))) < 6 THEN RAISE EXCEPTION 'El nuevo PIN debe tener al menos 6 caracteres.'; END IF;

    UPDATE public.proveedor_config
    SET pin_hash = ENCODE(DIGEST(TRIM(p_pin_nuevo), 'sha256'), 'hex')
    WHERE id = 1;

    RETURN jsonb_build_object('ok', TRUE, 'message', 'PIN de proveedor actualizado.');
END;
$fn$;

GRANT SELECT, INSERT, UPDATE, DELETE ON
    public.tiendas, public.configuracion_sistema, public.tienda_miembros,
    public.categorias, public.productos, public.lotes, public.clientes_credito,
    public.caja_sesiones, public.caja_movimientos_extra, public.ventas,
    public.venta_detalles, public.venta_pagos, public.abonos_credito,
    public.kardex_movimientos, public.pos_camara_cola,
    public.notificaciones_sistema, public.auditoria_sistema
TO authenticated;

GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO authenticated;

GRANT EXECUTE ON FUNCTION
    public.usuario_tiene_licencia_vigente(UUID),
    public.is_store_owner(BIGINT),
    public.is_store_approved_member(BIGINT),
    public.can_access_store(BIGINT),
    public.is_store_member_any(BIGINT),
    public.rpc_mi_licencia(),
    public.rpc_crear_tienda(TEXT, TEXT, TEXT, TEXT, TEXT, BOOLEAN, TEXT, TEXT, TEXT, TEXT, INT),
    public.rpc_crear_cliente(BIGINT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, NUMERIC),
    public.rpc_estado_acceso_tienda(BIGINT),
    public.rpc_licencias_tiendas(BIGINT[]),
    public.rpc_verificar_password_tienda(BIGINT, TEXT)
TO authenticated;

GRANT EXECUTE ON FUNCTION
    public.rpc_generar_clave_5min(TEXT, BOOLEAN, TEXT),
    public.rpc_listar_licencias(TEXT),
    public.rpc_toggle_licencia_usuario(TEXT, UUID, BOOLEAN, INT),
    public.rpc_cambiar_pin_proveedor(TEXT, TEXT)
TO anon, authenticated;

NOTIFY pgrst, 'reload schema';
