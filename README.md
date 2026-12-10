# AF SYSTEM

Aplicación web conectada directamente a Supabase. No incluye modo demo ni cuentas de muestra.

## Configuración

1. En Supabase abre **SQL Editor** y ejecuta `sql/supabase_schema.sql`.
2. Si ya habías instalado una versión anterior, ejecuta también `sql/upgrade_agregar_cuentas.sql` y `sql/upgrade_licencias_tiendas.sql`.
3. En **Authentication → Providers**, activa Google.
4. En **Authentication → URL Configuration**, añade la URL publicada como Redirect URL.
5. La URL del proyecto y la publishable key ya están en `assets/js/supabase-config.js`. No coloques claves `sb_secret_` ni `service_role` en el navegador.

El primer usuario que inicie sesión con Google y entre al portal de Administrador reclama el rol inicial de administrador. Después, las demás cuentas deben usar el acceso de Vendedor salvo que el propietario las autorice.

## Agregar cuentas al negocio

Desde **Usuarios y Permisos → Agregar cuenta**, o desde **Tiendas → Usuarios de mis tiendas → Agregar cuenta**, escribe el Gmail del empleado y selecciona la tienda. Si el Gmail ya se registró, se agrega de inmediato. Si todavía no existe, queda guardado como invitación dentro del sistema y se vincula cuando su titular inicia sesión con ese mismo Google. No se envía un correo automático.

## Panel de licencias

El panel del propietario es `proveedor.html`. Despliega el archivo en un sitio privado protegido por el hosting; no publiques claves secretas ni el PIN del propietario.

Configura el PIN en Supabase SQL Editor:

```sql
INSERT INTO public.proveedor_config (id, pin_hash)
VALUES (1, ENCODE(DIGEST('TU_PIN_PRIVADO_LARGO', 'sha256'), 'hex'))
ON CONFLICT (id) DO UPDATE SET pin_hash = EXCLUDED.pin_hash;
```

## Despliegue

Publica todos los archivos conservando las carpetas `assets/` y `sql/`. La conexión de Supabase ya está integrada: el usuario no debe copiar URL ni API key en la aplicación.
