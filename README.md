# EventFlow

Aplicación web para crear, publicar y analizar actividades. La definición funcional está en [docs/PRD.md](docs/PRD.md) y el progreso en [docs/SEGUIMIENTO.md](docs/SEGUIMIENTO.md).

**Estado:** bloques 0 a 7 y 9 a 12 y la [experiencia inmersiva](docs/PLAN-INMERSIVO.md) terminados, y el 8 (publicación) preparado en este equipo, sin publicar nada. Funcionan la web pública, con un mapa fotográfico en la portada y una lista con buscador, filtros, inscripción, calendario, cómo llegar y compartir, el enlace privado de cada persona, la lista de espera, los eventos con foto y deporte, el calendario del panel, los avisos por correo, los inscritos y la asistencia con QR, el cartel de cada actividad, las opiniones, las listas e informes en Excel y PDF, los centros, sus instalaciones y los accesos por rol, las actividades que se repiten, la cuenta opcional de participante, y las pantallas de inicio, estadísticas y participantes.

Todo se ejecuta en este equipo: no necesita Docker, Supabase ni ninguna cuenta externa.

**Demo:** <https://kevin3095.github.io/Eventflow/>, con datos inventados. Está en [demo/](demo/README.md) y no necesita servidor.

## Usar la aplicación

Requiere Node.js. La primera vez, instala las dependencias:

```
npm.cmd install
```

Para arrancarla:

```
npm.cmd run dev
```

Abre <http://localhost:3000> para ver la zona pública; el panel está en <http://localhost:3000/panel>. El primer arranque crea una cuenta de prueba y muestra su contraseña **una sola vez** en la terminal. Para detenerlo todo, pulsa Ctrl+C.

Para verla en un móvil conectado a la misma wifi, arráncala con `npm.cmd run movil` y abre la dirección que aparece. La primera vez, Windows pregunta si permites el acceso: acepta solo en redes privadas. Mientras esté así, cualquiera de esa wifi puede abrirla.

Se usa `npm.cmd` porque PowerShell puede bloquear `npm`.

### Tu cuenta y las de los demás

La primera cuenta es la administración general: la única que ve todos los centros. Los demás accesos se dan en el panel, en «Personas y accesos». Para generar una contraseña nueva para una cuenta que ya existe:

```
npm.cmd run organizer -- correo@example.com "Nombre y apellidos"
```

También actualiza el nombre y cierra sus sesiones abiertas. Para que tu cuenta de administración pase a usar otro correo, escribe el correo nuevo y añade `--cambiar-correo` al final.

## Datos

La base de datos y las fotos de los eventos (`.local/fotos`) están en `.local/`, que Git ignora. Se conserva entre reinicios. Si la borras, se pierden todos los datos y el siguiente arranque empieza de cero.

De cada foto se guarda el original y copias WebP de hasta 480, 960, 1600 y 2400 píxeles de ancho (`lib/photos.ts`). El original conserva la ubicación si la cámara la anotó: solo pueden descargarlo quien lo subió y quien edita el evento. Las fotos que ya no usa ningún evento se borran al subir otra, pasado un día.

Usa solo datos ficticios. Antes de recoger datos reales hay que completar el responsable y los plazos en el panel, en «Privacidad y copias».

### Copias de seguridad

Haz doble clic en `Hacer copia.cmd` o escribe `npm.cmd run backup`; da igual que EventFlow esté abierto. Pide una contraseña de 12 caracteres o más: **sin ella nadie puede abrir la copia**. El archivo queda en la carpeta «Copias de EventFlow» de tu usuario, con la base de datos y las fotos. Se conservan las 8 más recientes.

Para recuperar una copia en una carpeta nueva (`.local-recuperada`), sin tocar la actual:

```
npm.cmd run restore -- "C:\ruta\EventFlow 2026-01-31 10.00.00.copia"
```

## Correos

En este equipo no se envía ninguno: se guardan en `.local/correos` y se abren con el navegador. Se enviarán con Brevo cuando existan `BREVO_API_KEY` y `MAIL_FROM`. Si uno falla, se intenta tres veces y después aparece en «Avisos» y en «Privacidad y copias» para reintentarlo.

Los recordatorios salen solos mientras la aplicación esté abierta. La hora y los textos se cambian en «Avisos». Ahí también se activa o desactiva el correo que pide la opinión al día siguiente.

El enlace para entrar en «Mis actividades» también llega por correo: en este equipo está en `.local/correos`.

## QR de asistencia

Cada persona con plaza tiene un QR en su página privada. Una hora antes de empezar se puede pasar lista desde «Escanear QR», que necesita `https`. Mientras EventFlow esté solo en este equipo, abre el panel en el móvil (`npm.cmd run movil`), entra con tu cuenta y escanea con la cámara normal: el enlace abre la ficha para marcar que ha venido.

Los pasos para publicar están en la [guía](docs/GUIA-PUBLICAR.md).

| Variable, solo al publicar | Para qué |
|---|---|
| `DATABASE_URL`, `DATABASE_CA`, `DATABASE_POOL` | Base de datos, su certificado y número de conexiones |
| `SITE_URL` | Dirección de la web en correos y enlaces; en Render se detecta sola |
| `BREVO_API_KEY`, `MAIL_FROM`, `MAIL_DAILY_LIMIT` | Envío de correos y tope diario (300) |
| `SUPABASE_URL`, `SUPABASE_SERVICE_KEY`, `SUPABASE_BUCKET`, `PHOTOS_LIMIT_MB` | Almacén de fotos y su límite |
| `SEARCHABLE` | Con `1`, los buscadores pueden mostrar la web |
| `PROXY_HOPS` | Servidores intermedios de confianza delante de la web |

Son claves privadas: nunca se guardan en Git.

## Enlaces y mapas

Los enlaces que se comparten usan la dirección con la que se abre la web. Mientras la aplicación solo esté en este equipo, no funcionan fuera de él. Al publicarla, define `SITE_URL` (por ejemplo, `https://eventos.example.com`).

Al guardar un enlace corto de Google Maps, el servidor le pregunta a Google adónde lleva (`lib/maps.ts`). Solo consulta direcciones de Google Maps, no envía datos de nadie y no necesita clave.

## Límite de intentos

Cada 10 minutos se admiten 30 inscripciones por dirección IP y, en el acceso de organizadores, 30 intentos por dirección y 10 por cuenta (`lib/rate-limit.ts`). El contador está en la base de datos y no guarda direcciones ni correos legibles. Al publicarla hay que definir `PROXY_HOPS`; si no, el límite se puede eludir.

## Pruebas

```
npm.cmd run typecheck
npm.cmd test
```

Usan bases de datos temporales y no tocan `.local/`. Las de la aplicación recorren las pantallas con Microsoft Edge (Chrome fuera de Windows); van de tres en tres para no saturar el equipo.

## Estructura

| Carpeta | Contenido |
|---|---|
| `app/`, `components/` | Pantallas |
| `lib/` | Acceso, consultas y conexión con la base de datos |
| `supabase/` | Esquema, permisos y datos ficticios |
| `scripts/` | Arranque local, cuentas de organizador y copias |
| `tests/` | Pruebas |

El esquema es compatible con Supabase. Las cuentas del panel son propias (`accounts`), así que sirven igual en la nube; `scripts/local-setup.sql` es solo para local.
