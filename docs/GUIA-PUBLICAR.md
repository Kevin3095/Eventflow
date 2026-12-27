# Guía para publicar la prueba

Para quien administra EventFlow. Las claves se escriben solo en `.local/publicar/claves.env`, un archivo de este ordenador que no se sube a GitHub. Nunca se pegan en un chat ni se envían.

Los menús de estos servicios pueden cambiar de nombre.

## 1. Supabase

1. Crea un proyecto. Región: **Central EU (Frankfurt)**. Plan gratuito. Elige una contraseña para la base de datos y guárdala.
2. Pulsa **Connect** y copia la dirección de **Session pooler** (lleva `pooler.supabase.com` y el puerto `5432`) → `SUPABASE_CONEXION`. La contraseña → `SUPABASE_CONTRASENA`.
3. En **Project Settings → API Keys**, copia la clave secreta (`sb_secret_…`) → `SUPABASE_CLAVE_SECRETA`.
4. En **Project Settings → Database → SSL Configuration**, pulsa **Download certificate** y guarda el archivo en la carpeta `.local/publicar`. Activa **Enforce SSL on incoming connections**.
5. En **Integrations → Data API**, desactiva **Enable Data API**. EventFlow no lo usa.

## 2. Brevo

1. En **Remitentes**, comprueba que tu correo aparece como verificado → `BREVO_REMITENTE`.
2. En **SMTP y API → Claves API**, crea una clave (`xkeysib-…`) → `BREVO_CLAVE`.

## 3. Tu cuenta del panel

Escribe tu correo en `ADMIN_CORREO` y tu nombre en `ADMIN_NOMBRE`.

## 4. Render

Conecta tu cuenta de GitHub en **Account Settings** y da acceso solo al repositorio `Eventflow`. No añadas tarjeta.

## 5. Preparar y publicar

1. `npm.cmd run publish:db -- --datos-inventados` crea las tablas, tu cuenta y el almacén de fotos, y comprueba las claves. No envía correos. Se puede repetir.
2. Se crea el servicio en Render: Fráncfort, plan gratuito, orden de construcción `npm ci && npm run build`, de arranque `npm start`, comprobación en `/salud` y publicación manual.
3. En Render, **Environment → Add from .env**: pega el contenido de `.local/publicar/render.env` y guarda.
4. Con la web en marcha se fija `PROXY_HOPS` según el aviso que aparece en su registro.

Tu contraseña del panel publicado queda en `.local/publicar/acceso.txt`.

La web lleva un aviso para que los buscadores no la muestren. Se quita con `SEARCHABLE=1`, solo en la apertura.
