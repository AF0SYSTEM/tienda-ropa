-- TIENDA DE ROPA POS: añadir cuentas a una tienda por correo Google.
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
