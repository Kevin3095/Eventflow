# Auditoría de diciembre de 2026

Fecha: 27 de diciembre de 2026 · Commit analizado: `5b5381a` (26 commits) · 159 archivos, unas 14.800 líneas

> **Este informe describe el commit `5b5381a`.** Después se han añadido a `main` los commits `24bae86` y `9b58169` (bloque 9: calendario del panel y correo de cambios a los apuntados), que **no están cubiertos aquí**. Donde el informe dice que el bloque 9 no tiene código, se refiere a aquella versión. Los números de línea también son los de `5b5381a`.
>
> Las mejoras de prioridad alta y media tienen issue propia; la de seguimiento es la [#19](https://github.com/Kevin3095/Eventflow/issues/19). Los hallazgos menores solo están en este documento.

---

## Cómo se ha hecho

- Ocho agentes en paralelo, cada uno leyendo entera su área: base de datos, seguridad, web pública, panel, infraestructura y scripts, pruebas, documentación e historial, y frontend y accesibilidad.
- Todo en solo lectura. El repositorio clonado sigue sin ningún cambio (`git status` limpio) y no se ha subido nada.
- Ejecutado de verdad: instalación de dependencias sin scripts de instalación, comprobación de tipos y auditoría de paquetes.
- **No ejecutado:** la aplicación ni las 152 pruebas. Todo lo que dependa de ver la app funcionando está marcado como sospecha.

Marcas usadas en los hallazgos:

- **[C]** comprobado por mí releyendo el código tras el informe del agente.
- **[V]** verificado por el agente leyendo el flujo de punta a punta.
- **[S]** sospecha razonada, pendiente de confirmar en ejecución o en un servicio externo.

---

## 1. Conclusión en una página

EventFlow es un prototipo avanzado y bien construido, que todavía no está listo para datos reales, y sus propios documentos lo dicen.

**Lo sólido**

- No hay ningún fallo crítico. No se ha encontrado forma de entrar al panel sin sesión, de ver datos de otro centro, de subir de rol, de inyectar SQL ni de superar el aforo de un evento.
- Los permisos se aplican en la base de datos (RLS y funciones), no solo ocultando botones.
- El aforo y la lista de espera son correctos frente a concurrencia.
- No hay secretos ni datos reales en el historial de Git. Las dependencias no tienen vulnerabilidades conocidas.

**Lo que hay que arreglar antes de abrir con datos reales**

| # | Problema | Dónde | Marca |
|---|---|---|---|
| 1 | La web publicada no tendría copia de seguridad ni restauración: el script solo copia este equipo | `scripts/backup.mjs:112,179-180` | [C] |
| 2 | Se puede cancelar un evento ya celebrado, es irreversible y borra sus cifras de Estadísticas y Participantes | `components/event-actions.tsx:67` | [C] |
| 3 | Posible caída por memoria al subir fotos en el plan gratuito de Render (4 copias en paralelo, tope de 120 megapíxeles) | `lib/photos.ts:11,29-31` | [S] |
| 4 | Inscripción sin verificar el correo: cualquiera inscribe a terceros, llena eventos y agota la cuota diaria de 300 correos | `app/(public)/actions.ts:26-63` | [V] |
| 5 | El límite de intentos por IP se elude si `PROXY_HOPS` no está definido al publicar | `lib/rate-limit.ts:25-31` | [C] |
| 6 | La conexión a la base de datos no tiene ningún tiempo de espera | `lib/db.ts:10-12` | [C] |
| 7 | Si falla algo justo después de inscribirse, la persona tiene plaza pero pierde su enlace privado | `app/(public)/actions.ts:46-60` | [C] |

**Lo que condiciona el proyecto**

- Las propuestas visuales de los bloques 1 a 9 y el «prompt maestro» no están en el repositorio. Todas enlazan a un artefacto privado de claude.ai que un colaborador no puede ver.
- La publicación se ha aplazado al final, detrás de los bloques 9 a 13. El correo real, el almacén de fotos y el alojamiento seguirán sin probarse mientras se construyen más funciones encima.
- El bloque 9 (calendario del panel) no tiene código: los dos últimos commits solo cambian una fila de `docs/SEGUIMIENTO.md`.

---

## 2. Qué es el producto

- **Qué hace:** aplicación web para crear, publicar y analizar actividades con inscripción, aforo, lista de espera, control de asistencia y estadísticas por centro.
- **Contexto de origen:** `docs/PRD.md:8` nombra «Deporte del Mes — Decathlon». Es la única mención en todo el historial; la interfaz solo dice «EventFlow».
- **Quién lo usa:** personas con acceso al panel y participantes sin cuenta, identificados por correo y centro de trabajo.
- **Stack:** Next.js 16.5.3, React 19.3, TypeScript 7.1, PostgreSQL con `pg`, `sharp` para fotos. Sin librería de interfaz ni framework CSS: una sola hoja de 761 líneas.
- **En local:** Postgres embebido en `.local/`, sin Docker ni cuentas externas.
- **Publicación prevista:** Render + Supabase + Brevo, todos en plan gratuito. Presupuesto objetivo: 0 €.

### Roles

| Capacidad | Administración | Responsable de centro | Organizador/a | Colaborador/a |
|---|---|---|---|---|
| Ver eventos | todos | los de sus centros | solo los que creó | de sus centros, no borradores |
| Crear, editar, publicar, cancelar, archivar | sí | en sus centros | los suyos | no |
| Ver inscritos con correo, gestionar lista de espera | sí | sí | los suyos | no |
| Pasar lista | sí | sí | los suyos | sí, sin ver correos |
| Descargar CSV | sí | sí | los suyos | no |
| Participantes y Estadísticas | todo | sus centros | sus eventos | no |
| Corregir o borrar datos de una persona | sí | no | no | no |
| Centros, Deportes, Accesos, Actividad, Privacidad | sí | no | no | no |

Solo hay una administración por organización y el panel no permite traspasarla.

---

## 3. Estado real frente a lo documentado

| Bloque | Contenido | Estado real |
|---|---|---|
| A–D, 0–7 | Base de datos, acceso, diseño, inscritos, roles, estadísticas, eventos con foto, web pública, enlace privado, lista de espera | Hecho y coherente con el PRD |
| 8 | Publicación | Hechos 8.1 y 8.2 (correos, privacidad, contraseña, borrado, copias). Faltan 8.3 a 8.7. Aplazado |
| 9 | Calendario del panel y correo si cambia la actividad | Cero código. Solo una fila en el seguimiento |
| 10–13 | Notificaciones, QR, valoraciones, instalaciones, IA, pagos | Sin empezar |

No se ha encontrado ninguna función documentada como hecha que falte en el código.

### Desajustes entre documentos y código

- El PRD dice «RLS en todas las tablas». Lo tienen las 9 de `public`; las 8 de `accounts` y `private` se protegen con permisos, no con RLS.
- El PRD §6 dice que los organizadores cuelgan de `auth.users`; desde el bloque 8 cuelgan de `accounts.users`.
- El PRD se contradice sobre varias organizaciones: las líneas 28 y 219 las dejan fuera, la tabla de decisiones (línea 18) las incluye. El código separa en la base de datos pero no en la web pública.
- `docs/PLAN-BLOQUE-8.md:3` dice que no se ha creado ninguna cuenta externa; `docs/SEGUIMIENTO.md:24` dice que se crearon el 27/12.
- Tres numeraciones sin relación: `package.json` 0.11.0, PRD 0.8 y bloque 8/9. No hay etiquetas de Git ni registro de cambios.
- Los nombres de las migraciones (20261222 a 20261228) son números de orden puestos a mano, no fechas reales. La última lleva fecha de mañana. Una migración creada hoy con el CLI de Supabase se ordenaría antes que ella.
- `.gitignore` exceptúa `.env.example`, pero el archivo no existe. La única plantilla está dentro de `scripts/publish-db.mjs` y usa otros nombres de variable que el README.
- El README asume Windows (`npm.cmd`, `Hacer copia.cmd`, rutas `C:\`). El código sí es multiplataforma.

---

## 4. Hallazgos de severidad alta

### 4.1 La web publicada no tiene copia de seguridad [C]

- `scripts/backup.mjs` solo copia el Postgres local y la carpeta `.local/fotos`. Abre la conexión sin TLS y lee las fotos del disco; no hay ruta para Supabase Storage. La restauración solo crea una carpeta local.
- El plan (`docs/PLAN-BLOQUE-8.md` §3 y §6) dice que Supabase gratuito no hace copias y que «las haremos nosotros». `docs/SEGUIMIENTO.md:112` lo reconoce como pendiente.
- Consecuencia: con datos reales, una pérdida o pausa del proyecto en Supabase no tendría recuperación.
- Arreglo: aceptar una URL remota con certificado y un origen de fotos basado en la interfaz de almacén; añadir restauración hacia un proyecto vacío. Debería bloquear la apertura.

### 4.2 Cancelar un evento ya celebrado [C]

- El botón «Cancelar evento» aparece con `status === 'published' && !archived`, sin comprobar si ya pasó.
- El trigger permite `published → cancelled` siempre y no existe la transición inversa (`supabase/migrations/20261225000000_complete_events.sql:87-95`).
- La vista `event_stats` y `listParticipants` solo cuentan eventos publicados (`20261222000000_initial_schema.sql:295`, `lib/stats.ts:129`).
- Escenario: en un evento de hace un mes con 40 asistencias marcadas, un clic y un `confirm` del navegador lo sacan de Estadísticas y del historial de Participantes, sin vuelta atrás.
- Arreglo: ocultar el botón si el evento ya pasó y rechazarlo también en el trigger.

### 4.3 Memoria al procesar fotos [S]

- `savePhoto` lanza hasta cuatro redimensionados en paralelo sobre la misma imagen, con un tope de 120 megapíxeles, y guarda además el original de hasta 10 MB.
- En una instancia de 512 MB, un retrato de móvil de 50 megapíxeles girado podría agotar la memoria y tumbar la web entera, que es de instancia única.
- El consumo real no está medido. El propio plan (§9) lo lista como algo «a medir».
- Arreglo: bajar el tope a 40–50 megapíxeles, generar la copia grande primero y derivar las pequeñas en serie, y fijar la concurrencia de `sharp` a 1.

---

## 5. Hallazgos de severidad media

### 5.1 Abuso del formulario público y del correo

- **Inscripción sin verificar el correo [V].** Cualquiera inscribe cualquier dirección. Permite llenar un evento con correos falsos, inscribir a un tercero en todo y enviar correo no solicitado desde el dominio legítimo. No hay captcha, honeypot ni doble confirmación.
- **Cuota diaria compartida [V].** Los 300 correos al día van por una cola única ordenada por llegada, sin prioridad para invitaciones ni recuperación de contraseña (`claim_emails`, migración 20261228, líneas 223-230). Se agota con inscripciones falsas o con peticiones de recuperación (3 por cuenta cada 10 minutos son 432 al día).
- **Enumeración de inscritos [V].** El formulario responde «Este correo ya está inscrito» (`app/(public)/actions.ts:21-22`). Sirve para saber si un compañero va a una actividad, y si no iba, lo inscribe.
- **Texto libre en correos [V].** El nombre del inscrito, hasta 120 caracteres, va tal cual en el saludo (`lib/mail-templates.ts:24`). Está escapado, pero una URL escrita ahí se convierte en enlace en el cliente de correo.
- **Lista de espera sin tope [V].** No hay máximo por evento.
- Arreglo conjunto: doble confirmación (la plaza cuenta al abrir el enlace), respuesta neutra, prioridad o cuota reservada para correos de acceso, y tope de lista de espera.

### 5.2 Límite de intentos

- **Eludible sin `PROXY_HOPS` [C].** La clave es la cabecera `X-Forwarded-For` entera, que el cliente controla. En producción solo hay un aviso en el registro. El archivo `render.env` que genera el script no incluye la variable.
- **Cubo compartido [C].** Sin cabecera, la clave es la cadena fija `desconocida` y todos los visitantes comparten los 30 intentos.
- **Demasiado bajo para una apertura [V].** Una oficina entera sale por la misma IP; 30 inscripciones cada 10 minutos se quedan cortas y los errores de formulario también consumen cupo.
- **Bloqueo de cuentas por terceros [V].** Diez intentos fallidos cada 10 minutos impiden entrar a cualquier organizador cuyo correo se conozca (`app/login/actions.ts:12-15`).
- Arreglo: fallar al arrancar en producción si falta la variable; limitar por cuenta+IP con retardo progresivo; clave por IP+evento con umbral mayor.

### 5.3 Robustez de la base de datos y la conexión

- **Sin tiempos de espera [C].** Ni `connectionTimeoutMillis`, ni `statement_timeout`, ni `lock_timeout`. Con Supabase pausado todo se cuelga sin error, incluido `/salud`. Una transacción colgada que retenga el bloqueo de un evento bloquea todas sus inscripciones.
- **Cinco viajes por consulta [C].** Cada operación abre conexión y hace `begin`, `set local role`, `set_config`, consulta y `commit`. El detalle de un evento abre cinco transacciones; una portada con 12 fotos, hasta 14 simultáneas contra un pool de 10 (5 en producción).
- **`get_public_events()` recalcula todo el histórico [V].** Al ser `security definer`, Postgres no la fusiona con el filtro: cada visita a una ficha calcula dos recuentos por cada evento no archivado de la historia (migración 20261227, líneas 368-393).
- **`service_role` con todos los privilegios [V en el repo, S en Supabase].** La app solo necesita de ese rol tres funciones, pero conserva lectura y escritura sobre todas las tablas sin RLS. En Supabase es el rol de la clave secreta, que la app tiene solo para las fotos.
- **Postgres local con `--locale=C` [V].** No ordena ni compara como Supabase: `lower()` no toca «Á» ni «Ñ». Las pruebas pasan en local y el orden de las listas puede cambiar en producción.

### 5.4 Flujo del participante

- **Enlace privado perdido [C].** `register()` ya ha confirmado, pero `getOwnRegistration` y `siteUrl` están en el mismo `try`. Si fallan, la persona ve «No se ha podido completar la inscripción», reintenta y recibe «ya está inscrito»: tiene plaza y no tiene enlace.
- **Diálogo de filtros sin salida [V].** En móvil solo ofrece «Ver N actividades» y «Quitar filtros»; ambos aplican (`components/finder.tsx:78-113`). En iOS no hay Esc.
- **Imagen para compartir sin caché [V].** Se recorta con `sharp` en cada petición, en una ruta pública sin límite (`app/(public)/eventos/[id]/imagen/route.ts`).
- **«Reintentar» no reintenta [V].** `app/error.tsx` usa `reset`, que en esta versión de Next no vuelve a pedir los datos; la documentación instalada recomienda `retry`. Además el texto («Comprueba que la aplicación sigue en marcha») habla al desarrollador.
- **Enlaces privados que no caducan [V].** Siguen mostrando nombre y correo meses después, y cada correo crea uno nuevo, todos válidos a la vez.

### 5.5 Panel

- **Edición simultánea [V].** El guardado reescribe las 21 columnas sin comparar versión (`app/panel/actions.ts:129-132`). El último pisa al anterior en silencio.
- **Evento pasado editable [V].** El formulario solo se bloquea si está cancelado o archivado. Se puede mover al futuro un evento celebrado, lo que reabre la inscripción con asistencias ya marcadas.
- **Evento archivado con inscritos editables [C].** `inscritos/page.tsx:45` pasa `editable={event.status === 'published'}` sin mirar `archived`, y las funciones SQL tampoco lo comprueban.
- **Cancelar una plaza en un evento pasado borra su asistencia [V]**, con un texto que dice que «quedará libre para otra persona».
- **Cambiar el plazo del registro de actividad borra al momento [V].** El diálogo de confirmación solo aparece si hay personas afectadas, no anotaciones (`components/data-settings.tsx:56`).
- **Sesión de 12 horas fijas [V].** Al caducar, guardar redirige al login y se pierde lo escrito.
- **«Reintentar» correo [V].** Espera a toda la cola dentro de la acción y el correo desaparece de la lista de fallidos aunque vuelva a fallar.
- **Avisos tapados [V].** La asistencia sin marcar de todo el histórico ocupa los 6 huecos y deja fuera «sigue en borrador» y «aún no ha entrado».
- **Listados sin paginar [V].** Eventos, eventos pasados y participantes se traen enteros y se filtran en JavaScript. El registro de actividad corta en 200 y lo anterior no se puede consultar.
- **Pasar lista [S en impacto].** Cada marca es una acción en serie que recarga toda la página; 30 marcas rápidas forman una cola de 30 peticiones.
- **La lista no se refresca al empezar la actividad [V].** Quien la abre cinco minutos antes sigue sin botones hasta recargar.

### 5.6 Operación

- **Configuración incompleta que falla en silencio [V].** Sin claves de Brevo, los correos se acumulan y la purga los borra a los 30 días. Sin claves de Supabase, las fotos van al disco efímero de Render. `MAIL_DAILY_LIMIT` vacío equivale a 0 y no sale ningún correo.
- **Fallos del almacén convertidos en 404 mudo [V].** `lib/photos.ts:73-74` traga cualquier error; con la clave caducada todas las fotos «no existen» y no queda rastro en el registro.
- **Archivos huérfanos [V].** Se borran primero las filas y después los archivos; si lo segundo falla, quedan para siempre y cuentan contra el gigabyte de Supabase pero no contra el límite que ve el panel.
- **Secretos de producción en claro [V].** `scripts/publish-db.mjs` deja `claves.env`, `render.env`, `acceso.txt` y `app-password` en `.local/publicar/`, la carpeta que el README y la restauración invitan a borrar o renombrar. Perderla cambia la contraseña de la base de datos en la siguiente publicación.
- **Brevo puede rechazar las llamadas desde Render [S].** La comprobación se hace desde casa; la guía no menciona la lista de IP autorizadas.
- **El build de Render puede fallar [S].** `typescript` está en dependencias de desarrollo y la guía usa `npm ci && npm run build`.
- **Faltan cabeceras [V].** No hay CSP, HSTS, `Referrer-Policy` global ni `Permissions-Policy` (`next.config.mjs:8-16`).

### 5.7 Accesibilidad y frontend

- **Foco inicial de los diálogos de confirmación [S, fuerte].** `Dialog` abre con `showModal()` en un efecto. React no escribe el atributo `autofocus` y llama a `.focus()` con el diálogo aún cerrado, así que el navegador enfoca el primer botón, que es el destructivo. Afectaría a borrar datos de una persona, liberar la plaza y quitar accesos. Hay que confirmarlo en navegador.
- **El foco no vuelve al cerrar [V el código, S el efecto].** Los botones desmontan el diálogo sin llamar a `close()`.
- **Fotos sobredimensionadas en móvil [C].** `components/event-card.tsx:24` declara `100vw` para una miniatura de unos 108 px; un móvil descarga la copia de 960 o 1600.
- **`window.confirm` para lo más grave [V].** Cancelar evento, eliminar borrador y volver a borrador usan el aviso nativo; archivar, que es reversible, usa el diálogo propio.
- **No hay enlace «Saltar al contenido» [V].** En el panel hay hasta 13 elementos enfocables antes del contenido.
- **`<h2 role="status">` [V].** En la portada filtrada deja de ser encabezado y la jerarquía salta de h1 a h3.
- **Componente de 383 líneas [V].** `registration-manager.tsx` reúne 8 estados, 4 referencias, 3 efectos y un diálogo propio que duplica el común.

---

## 6. Hallazgos de severidad baja y notas

### Seguridad

- Cualquier rol del panel puede saber si un correo ya tiene cuenta: `createAccess` inserta antes de comprobar que quien llama es administración (`lib/auth.ts:92-93`). No crea nada.
- `scrypt` con parámetros por defecto y sin guardarlos en el hash, lo que impide subirlos después (`lib/password.mjs`).
- Cookie de sesión sin prefijo `__Host-` y sin caducidad por inactividad.
- Tokens en la ruta de la URL: quedan en los registros del alojamiento y en el historial. Mitigado con `noindex` y `referrer: same-origin`.
- `checkPlace` sin límite: cualquier sesión puede hacer que el servidor consulte a Google sin tope.
- La clave del límite de intentos se deriva de `DATABASE_URL`.
- Retención desactivada por defecto: nada se borra hasta que la administración fija un plazo, y una vez fijado no se puede volver atrás.
- `delete_unused_photos()` no comprueba rol.
- Foto pública cacheada un día: sigue visible hasta 24 horas después de despublicar.

### Base de datos

- El alias de borrado no es estable: una misma persona borrada en dos pasadas cuenta como dos, aunque el comentario promete lo contrario (migración 20261228, líneas 360 y 461-464).
- `EVENT_ARCHIVED` bloquea también actualizaciones del sistema: borrar la cuenta de quien creó un evento archivado fallaría.
- Liberar la propia plaza no pone la asistencia en `pending` y puede violar una restricción si se movió la fecha.
- Las invitaciones de acceso caducadas no se purgan.
- `accounts.users.email` sin restricción de minúsculas.
- Faltan índices en `events.created_by`, `photos.created_by` y `photos.organization_id`.
- Correo «al menos una vez»: si el envío sale bien y el marcado falla, se reenvía.
- La separación por organización es parcial. Hoy hay una sola, así que no es explotable.
- Las promociones automáticas, autocancelaciones y purgas no dejan rastro en el registro de actividad. Tampoco los inicios de sesión.

### Web pública

- Sin JavaScript, un error de validación vacía el formulario de inscripción.
- «Ver toda la información» de privacidad sale de la página y borra lo escrito.
- La búsqueda no cubre centro, ubicación ni categoría, aunque «Cómo funciona» dice que sí.
- La destacada puede anunciar plazas libres con el plazo vencido.
- «Lo próximo» puede salir vacío si solo quedan cancelados.
- El enlace a Google Calendar corta el contacto y la URL si la descripción es larga.
- El `.ics` no lleva `SEQUENCE` ni `LAST-MODIFIED`.
- La página 404 no tiene cabecera ni pie. No hay `loading.tsx`.
- `/salud` devuelve 500 en vez de 503 si falta `DATABASE_URL`.
- Sin `og:image` en portada ni en eventos sin foto; sin `canonical`, `robots.txt` ni `sitemap`.
- Textos: «1 meses», «a las 1:00», siglas en minúsculas («No hay trx»), contacto sin `mailto:`.

### Panel

- No se puede duplicar un evento de un centro desactivado, y el diálogo no deja elegir otro.
- `deleteDraft` sin `try/catch`: un error salta a la página de error general.
- Los errores de fechas llegan de uno en uno.
- `?aviso=creado` se queda en la URL y el aviso reaparece al recargar.
- Corregir los datos de una persona reescribe su centro en todo el histórico.
- La descarga del CSV sin sesión guardaría el HTML del login como archivo [S].
- «Últimos 6 meses» compara el mes en curso parcial con seis meses completos.
- La tabla «Por actividad» no muestra el año.
- «Le hemos enviado un correo» se muestra cuando solo está en cola.
- Estados vacíos sin explicación al crear un evento o dar acceso sin centros activos.

### Scripts

- `backup.mjs` y `organizer.mjs` pueden apagar el Postgres que la app está usando.
- Ctrl+C durante el arranque se ignora.
- La rotación de copias es por nombre: ocho copias seguidas expulsan todo el historial bueno, y con el reloj atrasado la copia recién hecha puede borrarse en la misma ejecución.
- La restauración no comprueba que el repositorio tenga las migraciones de la copia; las columnas desconocidas se descartan sin avisar.
- `askPassword` depende de una API privada de Node.
- La contraseña local es la misma para el superusuario y para el rol de la app.
- `organizer` reactiva a una persona desactivada sin decirlo.
- `dev.mjs` hereda el entorno: con claves reales en el shell, el modo local enviaría correos de verdad.

### Frontend

- Anillo de foco sobre turquesa con contraste 2,91:1, por debajo del 3:1.
- Las tablas pierden las cabeceras al convertirse en tarjetas en móvil; ninguna tiene `caption`.
- Las cifras del gráfico solo se ven al pasar el ratón.
- Sin soporte de `forced-colors`, tema oscuro ni estilos de impresión.
- Unos 20 colores fuera de las variables; `#fff` aparece 57 veces; sin escala de espaciado, radios ni tipografía.
- La foto del héroe es de 960×540 y se ve ampliada en pantallas grandes.
- Vocabulario desigual: «evento» y «actividad» mezclados; la asistencia nombrada de tres formas; el mismo aviso de pruebas con tres redacciones.
- Duplicación: copiar al portapapeles tres veces, ayudantes de formulario cuatro veces, centros y deportes casi idénticos con experiencia distinta.

---

## 7. Lo que está bien hecho

- **Aforo y lista de espera.** Todas las rutas que ocupan o liberan plaza bloquean el evento antes de contar, con orden de bloqueo coherente y un índice único como red de seguridad. No se ha encontrado forma de superar el aforo ni de dar dos veces la misma plaza.
- **Permisos en la base de datos.** RLS en todas las tablas públicas, funciones con `search_path` vacío y revocación explícita en cada migración, sin omisiones. Las funciones responden igual si un id no existe o no hay permiso.
- **Rol de conexión mínimo.** La app entra como `eventflow_app`, sin herencia, y cambia de rol dentro de cada transacción. La zona pública corre como `anon`.
- **Secretos.** En la base de datos solo hay huellas SHA-256 de tokens de 256 bits y contraseñas con `scrypt` y sal. La cola de correo no guarda texto, destinatario ni enlace.
- **Conexión cifrada.** La verificación del certificado nunca se desactiva; sin él no conecta.
- **Sin enumeración de cuentas** en acceso ni en recuperación: mismo mensaje y mismo coste exista o no la cuenta.
- **Entradas.** Todo el SQL parametrizado; sin `dangerouslySetInnerHTML`; CSV protegido contra fórmulas; `.ics` bien escapado; mapas con lista blanca de Google y sin posibilidad de alcanzar direcciones internas; sin redirecciones abiertas.
- **Fotos.** Tipo decidido por contenido, límite de 10 MB aplicado durante la lectura, copias públicas sin EXIF ni ubicación, original descargable solo por quien lo subió o gestiona el evento.
- **Copias locales.** AES-256-GCM con `scrypt` fuerte, foto fija consistente, relectura completa antes de dar la copia por buena.
- **Mejora progresiva real.** Buscador, inscripción, liberar plaza, calendario, mapas, compartir y menú funcionan sin JavaScript.
- **Zona horaria.** Todo fijado a Europe/Madrid en SQL y en `Intl`; un servidor en UTC no altera nada.
- **Contraste de texto.** Ninguna combinación baja de 5,18:1; casi todo cumple AAA.
- **Formularios accesibles.** Etiquetas, `aria-invalid`, mensajes asociados, regiones vivas y gestión de foco deliberada.
- **CSS.** Especificidad baja, sin reglas muertas, container queries bien usadas.
- **Dependencias.** Solo 5 de producción, lock íntegro, 0 vulnerabilidades conocidas.
- **Historial limpio.** Sin secretos, datos reales ni binarios grandes en ningún commit.
- **Documentación honesta.** El seguimiento lista 20 riesgos pendientes sin maquillarlos.

---

## 8. Pruebas

- **152 pruebas en 11 archivos:** 43 de base de datos, 95 de extremo a extremo con navegador real, 5 de copias, 4 de publicación y 5 de cálculo.
- **No se han ejecutado en este análisis.** Necesitan Node 26.15.1 (aquí hay 22.20.0), los binarios de Postgres embebido y Chrome.
- **Comprobación de tipos:** 2 errores en un clon limpio, ambos por la importación de `pista.jpg`. La causa es que `next-env.d.ts` está ignorado por Git y solo aparece al arrancar o compilar. No es un fallo del código.

**Lo mejor cubierto**

- Permisos por rol y concurrencia real en SQL: 20 inscripciones simultáneas para 1 plaza, 10 bajas y 5 altas a la vez.
- Migración paso a paso desde el esquema inicial con datos.
- Flujos completos, también sin JavaScript y en cuatro anchos de pantalla.

**Huecos más serios**

- Las funciones de lista de espera (dar plaza, quitar, avisar, renovar enlace) no tienen prueba con un responsable de otro centro. El código lo impide hoy; nada lo protegería de una regresión.
- El almacén de fotos de Supabase, que es el de producción, no tiene ninguna prueba.
- La restauración solo se prueba con una copia de la misma versión.
- Todo corre en `next dev`; nunca contra la versión compilada. No hay integración continua.
- Ninguna acción de servidor se prueba con una petición directa sin sesión o con un rol inferior.
- No hay auditoría automática de accesibilidad ni pruebas de foco en diálogos.

**Fragilidad**

- Cuatro archivos usan fechas fijas de 2030 y 2031: fallarán a partir del 9 de julio de 2030.
- Cinco archivos encadenan pruebas que dependen del estado dejado por la anterior; no se pueden ejecutar sueltas.
- El arnés hereda el entorno: con un `.env.local` de claves reales, las pruebas intentarían enviar correos y subir fotos de verdad.
- Sin limpieza al interrumpir: quedan procesos ocupando puertos fijos.
- Ejecutarlas probablemente modifica `tsconfig.json` en el repositorio [S].
- Una aserción tautológica (`tests/database.test.mjs:752`) y una de cifrado que pasaría sin cifrar (`tests/backup.test.mjs:52`).

---

## 9. El repositorio como proyecto compartido

- **Autoría anónima.** Los 26 commits firman `EventFlow <eventflow@localhost>` y llevan `Co-Authored-By: Claude Opus 5.6`.
- **Ritmo.** Tres sesiones (23, 25 y 27 de diciembre). Los bloques 0 a 4 se confirmaron en 2 h 18 min; el bloque 8 son 71 archivos y 2.626 líneas, 29 minutos después de su propuesta.
- **Commits monolíticos.** Cada bloque es un commit de 19 a 71 archivos. Una sola rama, sin PR ni revisión.
- **Falta:** licencia, guía de contribución, integración continua, linter y formateador, `.env.example`, `engines` en `package.json`, `render.yaml`, guía para macOS y Linux, plantillas de PR.
- **`AGENTS.md`** solo contiene el bloque que genera `next dev`; no hay instrucciones propias del proyecto.

### Riesgos legales y de producto

- **Datos de empleados y control de asistencia.** Se guarda quién asiste a actividades de empresa, con estadísticas por centro. Puede requerir base jurídica explícita y revisión del delegado de protección de datos. El PRD lo condiciona a una autorización que no consta.
- **Página de privacidad.** Falta la base jurídica, el contacto del delegado y las transferencias internacionales (Render y Supabase son empresas de EE. UU.). Es un borrador sin revisión legal.
- **Aviso plegado.** La información de privacidad del formulario va en un `<details>` cerrado y sin casilla.
- **Copias y borrado.** Restaurar una copia antigua resucita a personas ya borradas.
- **Planes gratuitos.** Render se duerme a los 15 minutos, Supabase se pausa tras una semana sin actividad y Brevo limita a 300 correos al día. Con la web dormida no hay reintentos de correo ni purga.

---

## 10. Pendiente de confirmar

1. Foco inicial y retorno del foco en los diálogos, en Chrome, Safari y Firefox.
2. Consumo de memoria al subir una foto grande en una instancia de 512 MB.
3. Lista de IP autorizadas de Brevo desde Render.
4. Si el build de Render instala las dependencias de desarrollo.
5. Si `instrumentation.register()` se ejecuta durante `next build` con `DATABASE_URL` presente.
6. Privilegios reales de `service_role` y exposición de la API de datos en el proyecto de Supabase.
7. Semántica de las tablas convertidas en tarjetas en Safari con VoiceOver.
8. Resultado real de las 152 pruebas.

---

## 11. Orden de trabajo sugerido

**Antes de programar el bloque 9**

1. Traer al repositorio la propuesta del bloque 9 y el prompt maestro.
2. Impedir cancelar y editar eventos ya celebrados.
3. Separar el `try` de la inscripción para no perder el enlace privado.
4. Añadir integración continua con comprobación de tipos y pruebas, y versionar `next-env.d.ts` o generarlo antes de comprobar tipos.
5. Reconsiderar el orden: al menos la publicación de prueba (8.3 a 8.5) antes de construir más correos sobre un canal nunca probado.

**Antes de abrir con datos reales**

1. Copia y restauración de la base de datos y las fotos publicadas.
2. Fotos en serie y tope de píxeles menor; medirlo en Render.
3. Tiempos de espera en el pool y en el rol de la base de datos.
4. Validar el entorno al arrancar: `PROXY_HOPS`, parejas de claves y números.
5. Doble confirmación de la inscripción, respuesta neutra y cuota reservada para correos de acceso.
6. Sacar los secretos de `.local/`.
7. Cabeceras HSTS, `Referrer-Policy` y CSP.
8. Revocar a `service_role` los privilegios sobre tablas y desactivar la API de datos de Supabase.
9. Confirmar y corregir el foco de los diálogos.
10. Responsable de los datos, base jurídica y textos de privacidad revisados.
