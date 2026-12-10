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
