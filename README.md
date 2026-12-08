# TIENDA DE ROPA POS — HTML + CIFRADO AES-256-GCM + SUPABASE STORAGE + LICENCIAS 5 MIN (v3)

100% estática (**HTML + CSS + JS**, cero PHP, cero XAMPP). Lista para subir a **Netlify** o **GitHub Pages** con HTTPS automático.

## Novedades en v3
1. **Fotos en Supabase Storage (`tienda-media`):** todas las fotos de prendas, logos y QR de Yape se suben automáticamente al bucket de Storage (1 GB gratis aparte), dejando los **500 MB de la base de datos** libres solo para texto y números (cientos de miles de ventas).
2. **Panel Exclusivo de Proveedor (`proveedor.html`):**
   - Protegido con PIN maestro (inicial: `PROV-2026-MASTER`, editable desde el mismo panel).
   - Genera **claves de activación temporales de 5 minutos** (`ROPA-XXXX-XXXX`) con contador en vivo que rota automáticamente al llegar a `00:00` y se consume tras 1 solo uso.
   - Muestra todas las cuentas Gmail registradas para activar o revocar licencias con 1 clic.
3. **Licencia Permanente por Gmail (`tiendas_admin.html` + RLS en PostgreSQL):**
   - Cualquier cuenta Gmail nueva que entre a `login_admin.html` no puede crear tiendas hasta ingresar la clave temporal vigente de 5 minutos (bloqueado en interfaz y en PostgreSQL RLS).
   - Una vez activada, esa cuenta Gmail queda desbloqueada **para siempre**; si el cliente comparte el link a otra persona con otro Gmail, esa nueva cuenta volverá a pedir licencia.

## Despliegue rápido (Netlify + Supabase)
1. En **supabase.com → SQL Editor**, pega y ejecuta **`sql/supabase_schema.sql`** una sola vez.
2. Activa **Google** en **Authentication → Providers → Google** y agrega `https://tu-sitio.netlify.app/**` en **URL Configuration → Redirect URLs**.
3. Pega tu `SUPABASE_URL` y `SUPABASE_ANON_KEY` en **`assets/js/supabase-config.js`** (o con el botón **Conectar Nube**).
4. Arrastra esta carpeta a **app.netlify.com → Sites → Add new site → Deploy manually**.
5. Abre **`https://tu-sitio.netlify.app/proveedor.html`** para generar claves de 5 minutos y activar las cuentas Gmail de tus clientes.
