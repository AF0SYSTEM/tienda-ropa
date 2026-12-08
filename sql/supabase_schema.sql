-- ============================================================================
-- TIENDA DE ROPA POS — SUPABASE POSTGRESQL SCHEMA + STRICT RLS + E2EE READY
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
    color_secundario TEXT NOT NULL DEFAULT '#a855f7',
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

-- PROFILES: solo ves tu propio perfil o el de vendedores vinculados a TUS tiendas
DROP POLICY IF EXISTS "profiles_select_isolated" ON public.profiles;
CREATE POLICY "profiles_select_isolated" ON public.profiles FOR SELECT USING (
    id = auth.uid()
    OR id IN (
        SELECT tm.usuario_id FROM public.tienda_miembros tm
        JOIN public.tiendas t ON t.id = tm.tienda_id
        WHERE t.creado_por = auth.uid()
    )
);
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

-- PIN inicial del proveedor: PROV-2026-MASTER (puedes cambiarlo desde proveedor.html)
INSERT INTO public.proveedor_config (id, pin_hash)
VALUES (1, ENCODE(DIGEST('PROV-2026-MASTER', 'sha256'), 'hex'))
ON CONFLICT (id) DO NOTHING;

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
