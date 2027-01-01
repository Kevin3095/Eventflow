# EventFlow · Seguimiento del desarrollo

Actualizado: 02/01/2027. Se actualiza al terminar cada bloque.

**Estados:** PENDIENTE · EN PLANIFICACIÓN · EN DESARROLLO · IMPLEMENTADO · PROBADO · COMPLETADO · BLOQUEADO.
Una función solo es COMPLETADA si funciona, tiene pruebas y se ha revisado su aspecto en móvil, tableta y escritorio con el diseño definitivo.

## 1. Progreso por bloques

| Bloque | Contenido | Fase | Complejidad | Estado |
|---|---|---|---|---|
| A | Base de datos, permisos e inscripción segura | MVP | — | COMPLETADO (23/12/2026) |
| B | Acceso de organizadores y gestión de eventos | MVP | — | COMPLETADO (23/12/2026) |
| C | Zona pública e inscripción | MVP | — | COMPLETADO (23/12/2026) |
| D | Consulta de inscritos: datos, búsqueda y filtro | MVP | — | COMPLETADO (23/12/2026) |
| 0 | Base segura: Git, formulario de acceso y límite de intentos de acceso | MVP | Baja | COMPLETADO (23/12/2026) |
| 1 | Sistema de diseño y rediseño de las pantallas actuales. [Propuesta visual, versión 2](https://claude.ai/artifact/GVtdmoQKr2mA3wFM8B1JXP), aprobada | MVP | Media | COMPLETADO (23/12/2026) |
| 2 | Inscritos y asistencia: cancelar, marcar asistencia, ficha, alta manual y CSV. [Propuesta visual](https://claude.ai/artifact/GVtdmoQKr2mA3wFM8B1JXP), aprobada | MVP | Media | COMPLETADO (23/12/2026) |
| 3 | Centros, personas, roles y registro de actividad. [Propuesta visual](https://claude.ai/artifact/GVtdmoQKr2mA3wFM8B1JXP), aprobada | MVP | Alta | COMPLETADO (23/12/2026) |
| 4 | Inicio, estadísticas y participantes. [Propuesta visual](https://claude.ai/artifact/GVtdmoQKr2mA3wFM8B1JXP), aprobada | MVP | Media | COMPLETADO (23/12/2026) |
| 5 | Eventos completos: deporte, nivel, imagen con encuadre y copias WebP por tamaño, material, normas, apertura de inscripción, duplicar, archivar. [Propuesta visual](https://claude.ai/artifact/GVtdmoQKr2mA3wFM8B1JXP), aprobada | MVP | Media | COMPLETADO (25/12/2026) |
| 6 | Web pública completa: portada con destacada, buscador, filtros, compartir, añadir al calendario y cómo llegar. [Propuesta visual](https://claude.ai/artifact/GVtdmoQKr2mA3wFM8B1JXP), aprobada | MVP | Media | COMPLETADO (25/12/2026) |
| 7 | Mi inscripción con enlace privado, liberar la propia plaza y lista de espera. [Propuesta visual](https://claude.ai/artifact/GVtdmoQKr2mA3wFM8B1JXP), aprobada | MVP | Alta | COMPLETADO (25/12/2026) |
| 8 | Publicación: Supabase, alojamiento, correo, privacidad y copias. [Plan](PLAN-BLOQUE-8.md) y [propuesta visual](https://claude.ai/artifact/GVtdmoQKr2mA3wFM8B1JXP), aprobados. Pasos 8.1 y 8.2 hechos y probados en este equipo (25/12/2026); cuentas externas creadas el 27/12/2026 y código listo para publicar; faltan las claves, la prueba publicada y la apertura ([guía](GUIA-PUBLICAR.md)). **Aplazado al final del proyecto por decisión del 27/12/2026** | MVP | Alta | EN DESARROLLO, aplazado |
| 9 | Calendario del panel: mes, semana, día y agenda, filtros, crear y mover eventos, avisos de coincidencia, correo a los apuntados si cambia la actividad y descarga. [Propuesta visual](https://claude.ai/artifact/GVtdmoQKr2mA3wFM8B1JXP), aprobada | Segunda fase | Alta | COMPLETADO (27/12/2026) |
| 10 | Avisos: recordatorios, correo al cancelar, mensajes a los apuntados, textos propios, historial y anuncio de actividades a quien pida avisos. [Propuesta visual](https://claude.ai/artifact/GVtdmoQKr2mA3wFM8B1JXP), aprobada | Segunda fase | Media | COMPLETADO (28/12/2026) |
| 11 | QR de asistencia, cartel con QR, opiniones e informes y listas en PDF y Excel. [Propuesta visual](https://claude.ai/artifact/GVtdmoQKr2mA3wFM8B1JXP), aprobada | Segunda fase | Media | COMPLETADO (01/01/2027) |
| 12 | Instalaciones, actividades que se repiten y cuenta opcional de participante. [Propuesta visual](https://claude.ai/artifact/GVtdmoQKr2mA3wFM8B1JXP), aprobada | Avanzada | Alta | COMPLETADO (01/01/2027) |
| 13 | IA, pagos, API, webhooks, marca por organización, marketing | Premium | Alta | PENDIENTE |

Orden acordado el 27/12/2026: 9, 10, 11, 12 y 13; al final, lo que queda del 8.

**Nueva etapa, pedida el 01/01/2027:** experiencia inmersiva con un mapa fotográfico. [Diagnóstico y plan](PLAN-INMERSIVO.md). El plan, la escena y las pantallas se aprobaron el 01/01/2027. Va antes de los bloques 13 y 8.

| Fase | Contenido | Estado |
|---|---|---|
| I1 a I3 | Diagnóstico, escena maestra y propuesta visual | COMPLETADO (01/01/2027) |
| I4 | Deportes con icono, color, descripción y foto; instalaciones con deporte, horario, fotos y sitio en la foto | COMPLETADO (01/01/2027) |
| I5 | Mapa en la web pública: cámara, luz, marcadores, filtros y lista | COMPLETADO (01/01/2027) |
| I6 | Fichas e inscripción sin salir del mapa: actividad, formulario, lista de espera, fechas y confirmación; fotos de las instalaciones | COMPLETADO (01/01/2027) |
| I7 | Nueva imagen del panel y del acceso: Inicio con la foto del complejo y lo de hoy, menú por grupos, pasar lista con marcador, calendario por colores de deporte y estadísticas por día y hora, por deporte y comparadas. [Propuesta visual](https://claude.ai/artifact/PuYie1dqd1UEBBVK2mD5Mq), aprobada | COMPLETADO (01/01/2027) |
| I8 | Revisión final de rendimiento, accesibilidad, demo y documentos, con la aplicación compilada | COMPLETADO (02/01/2027) |

## 2. Criterios de aceptación del PRD

| Criterio | Estado |
|---|---|
| 1 Acceso · 2 Crear y publicar · 3 Inscribirse · 4 Mismo correo · 5 Última plaza · 7 Inscripciones no admitidas · 8 Consultar inscritos · 11 Privacidad · 13 Móvil y escritorio | COMPLETADO |
| 6 Cancelar libera la plaza · 9 Registrar asistencia · 10 Cálculo del porcentaje | COMPLETADO |
| 12 Los datos permanecen tras reiniciar | IMPLEMENTADO, sin prueba automática |

Resultado: 12 de 13 probados de principio a fin.

## 3. Módulos

| Módulo | Hecho | Falta | Bloque | Estado |
|---|---|---|---|---|
| 1 Dashboard | Inicio con la foto del complejo y lo que hay hoy en cada instalación, cifras, próximos eventos, inscripciones por día, ocupación por centro y avisos | — | 4 | COMPLETADO |
| 2 Eventos | Listado por estado, búsqueda, crear, editar, borrador, publicar, cancelar, eliminar borradores, centro, fechas, límite, aforo, contacto, deporte, nivel, foto con encuadre, qué llevar, normas, apertura de inscripción, duplicar, archivar, volver a borrador, cómo llegar, destacar en la portada, cartel con QR para apuntarse; actividades que se repiten, con una actividad por fecha, cambios y cancelación de una o de las siguientes | Cursos de varios días con una sola inscripción | Sin fecha | COMPLETADO |
| 3 Participantes | Listado por evento, búsqueda, filtros, ficha con otras actividades, alta manual, corregir, cancelar, CSV; listado general con búsqueda, filtro por centro y ficha | — | 4 | COMPLETADO |
| 4 Calendario | Mes, semana, día y agenda; filtros por centro, deporte, categoría y quien organiza; abrir, crear en un día y cambiar de fecha arrastrando o con «Cambiar fecha»; aviso si coinciden en el mismo lugar; descarga `.ics` | Sincronización automática con Google y Outlook, con la web publicada | 8 | COMPLETADO |
| 5 Asistencia | Marcar y corregir desde móvil y ordenador, resumen con porcentaje; QR por persona, escáner y hora de llegada; marcar de una vez a quien no vino; lista en Excel, PDF y CSV | — | 11 | COMPLETADO |
| 6 Web pública | Portada con destacada, buscador, filtros por deporte, centro, fecha y plazas, página de evento, fotos, calendario, cómo llegar, compartir, otras actividades, móvil | — | 6 | COMPLETADO |
| 7 Inscripciones | Sin cuenta, validación, duplicados, aforo, confirmación en pantalla, límite de intentos, enlace privado para consultar o liberar la plaza, enlace nuevo desde la ficha, correo de confirmación | Campos propios, condiciones; envío real de correos | 8 | EN DESARROLLO |
| 8 Lista de espera | Entrar, ver el puesto y salir; avance automático hasta el fin del plazo; después, «Dar plaza»; aviso por correo o, si falla, a quién hay que decírselo | Envío real de correos | 8 | COMPLETADO, sin envío real |
| 9 Notificaciones | Correos de plaza confirmada, lista de espera, plaza conseguida, plaza liberada, cambio, recordatorio, cancelación con motivo, mensajes de quien organiza, anuncios a quien pide avisos, petición de opinión, acceso y contraseña. Textos propios, historial, cola con prioridades, tope diario y reintento | Conectar Brevo | 8, 10 | EN DESARROLLO |
| 10 Estadísticas | Pantalla con periodo, centro, comparación con el periodo anterior, plazas, inscripciones y asistentes, asistencia por mes, por día y hora y por deporte, origen, centros y actividades, valoración media; informe en PDF y Excel, solo con cifras | — | 11 | COMPLETADO |
| 11 Multicentro | Crear, renombrar y desactivar centros; datos separados por centro; comparativa de centros; base preparada para varias organizaciones | Pantalla para varias organizaciones y web pública de cada una | Sin fecha | EN DESARROLLO |
| 12 Usuarios y permisos | Acceso, sesiones, RLS, cuatro roles por centro, invitación con enlace de un solo uso, cambiar y quitar accesos, invitación por correo, recuperar la contraseña sin ayuda | Envío real de correos | 8 | PROBADO |
| 13 Instalaciones | Pistas, campos, pabellones y salas de cada centro; no admiten dos actividades a la vez, salvo las compartidas; otras libres y siguiente hueco; cerrar y reservar; ocupación por semana o por día; aviso de aforo; desactivar; deporte, descripción, horario habitual, hasta seis fotos y sitio en la foto del complejo | Inventario de material | Sin fecha | COMPLETADO |
| 14 Experiencia del participante | Añadir al calendario, cómo llegar y compartir, también al confirmar; consultar y liberar la plaza con el enlace privado; cuenta opcional sin contraseña con próximas, historial, justificante en PDF y datos; apuntarse con un toque | Envío real de correos, necesario para entrar | 8 | COMPLETADO, sin envío real |
| 15 Valoraciones | De 1 a 5 estrellas con comentario opcional, solo para quien consta que vino; correo al día siguiente a las 10:00; se ven sin nombres y desde tres opiniones; borrar un comentario sin tocar la nota; no son públicas | Envío real de correos | 8 | COMPLETADO, sin envío real |
| 16 IA y automatizaciones | — | Todo. La IA tiene coste | 13 | PENDIENTE |
| 17 Diseño y accesibilidad | Colores, tipografía e iconos comunes; menú lateral, plegable en móvil y tableta; desde 320 px de ancho; etiquetas y errores accesibles; contraste, teclado y nombres comprobados en cada pantalla; fotos adaptadas a cada pantalla | Estados de carga, modo oscuro | Sin fecha | EN DESARROLLO |
| 18 Seguridad y privacidad | RLS, validación en servidor, sesiones cifradas, aviso informativo, separación por centro y organización, registro de actividad, página de privacidad, corregir y borrar los datos de una persona, borrado automático por plazo, copias cifradas y recuperación | Responsable y plazo, que decide la organización; copia de la web publicada | 8 | EN DESARROLLO |
| 19 Marketing | — | Todo | 13 | PENDIENTE |
| 20 Configuración | Deportes, responsable de los datos, plazos, recordatorios y textos de los correos | Otros datos de la organización | 13 | EN DESARROLLO |
| 21 Integraciones | Esquema compatible con Supabase; archivo `.ics`, Google Calendar, Google Maps, Apple Maps, Waze y WhatsApp, por enlaces gratuitos; código preparado para Brevo y el almacén de Supabase | Conectar esos servicios; pagos, API | 8, 13 | EN DESARROLLO |

## 4. Auditoría técnica

- **Tecnología:** Next.js 16, React 19, TypeScript y PostgreSQL local. Sin dependencias sobrantes ni servicios de pago; las fotos se procesan aquí con `sharp` (gratuito, ya venía con Next.js). Los QR (`uqr`, `jsqr`), el Excel (`fflate`) y los PDF (`pdf-lib`, `@pdf-lib/fontkit`) también se hacen aquí, con bibliotecas libres y sin enviar nada fuera. Se conserva.
- **Tablas:** `organizations`, `organizers` (personas con acceso y su rol), `organizer_centers`, `centers`, `events`, `registrations`, `sports`, `photos`, `places`, `place_blocks`, `place_hours`, `place_photos`, `series`, `activity_log`, y la vista `event_stats`. Aparte, sin acceso desde los roles de la web: `accounts` (cuentas, contraseñas, sesiones, enlaces de acceso e intentos) y `private` (`emails`, `registration_links`, `backups`, `reviews`, `participants` y sus enlaces y sesiones, entre otras).
- **Funciones:** `get_public_events`, `register_for_event`, `add_registration`, `update_registration`, `cancel_registration`, `set_attendance`, `get_attendance_list`, `log_download`, `list_people`, `save_access`, `set_access_active`, `authorize_access_link`, `save_center`, `set_center_active`, `save_sport`, `save_sport_details`, `save_place_details`, `set_sport_active`, `is_public_photo`, `delete_unused_photos`, `set_featured_event`, `get_featured_event`, `get_own_registration`, `release_own_registration`, `remove_from_waitlist`, `give_place`, `mark_notified`, `renew_registration_link`, `get_privacy`, `erase_person`, `correct_person`, `count_expired_people`, `save_privacy`, `save_retention`, `get_data_settings`, `retry_email`, `find_clashes`, `check_in`, `get_entry`, `mark_rest_absent`, `save_own_review`, `get_event_reviews`, `remove_review_comment`, `save_review_settings`. Internas de la aplicación: `claim_emails`, `add_email_link`, `finish_email`, `request_password_reset`, `purge_old_data`, `photo_bytes`.
- **Pruebas:** 305 (76 de base de datos, 4 de preparación de Supabase, 5 de copias y 220 de cálculos y con la aplicación en marcha). `review.test.mjs` recorre todas las pantallas con la aplicación compilada, como cuando esté publicada. Los correos de las pruebas los recibe un servidor simulado en este equipo.
- **Demo:** <https://kevin3095.github.io/Eventflow/>. Usa el código de la aplicación en el navegador, con datos inventados (`demo/`, con 16 pruebas propias). No sustituye a la publicación del bloque 8.
- **Diseño:** estilos en `app/globals.css`. Fuentes Barlow (licencia OFL) en `app/fonts/` y foto CC0 en `app/images/`: no se pide nada a terceros. Las llamadas a la acción destacadas usan `components/button-with-icon.tsx`, adaptado de Shadcn Space (MIT), con iconos de Lucide (ISC). El menú del panel en pantallas pequeñas (`components/fluid-toggle.tsx`) adapta «Fluid menu», de @deepaksslibra en 21st.dev.

| Área | Archivos |
|---|---|
| Panel | `app/panel/`, `components/panel-nav.tsx`, `event-form.tsx`, `event-actions.tsx`, `registration-manager.tsx`, `person-form.tsx` |
| Web pública | `app/(public)/`, `components/map-home.tsx`, `map-sheets.tsx`, `activity-form.tsx`, `finder.tsx`, `event-links.tsx`, `public-nav.tsx`, `registration-form.tsx`, `lib/public-events.ts`, `public-places.ts`, `activity.ts`, `stage.ts`, `finder.ts`, `maps.ts`, `calendar.ts`, `event-links.ts`, `site.ts` |
| Mi inscripción y lista de espera | `app/(public)/mi-inscripcion/`, `components/private-link.tsx`, `release.tsx`, `lib/own-registration.ts`, `token.ts` |
| Centros y accesos | `app/panel/personas/`, `centros/`, `actividad/`, `app/entrar/`, `components/access-*.tsx`, `grant-access.tsx`, `center-manager.tsx`, `lib/access.ts` |
| Fotos y deportes | `lib/photos.ts`, `lib/photo-options.ts`, `app/fotos/`, `app/panel/fotos/`, `app/panel/deportes/`, `components/photo-field.tsx`, `event-photo.tsx`, `event-dialogs.tsx`, `sport-manager.tsx` |
| Inicio, estadísticas y participantes | `app/panel/page.tsx`, `estadisticas/`, `participantes/`, `components/today-hero.tsx`, `charts.tsx`, `participant-list.tsx`, `lib/stats.ts`, `today.ts`, `insights.ts`, `period.ts` |
| Calendario del panel | `app/panel/calendario/`, `components/calendar.tsx`, `calendar-dialogs.tsx`, `calendar-filters.tsx`, `clash-check.tsx`, `lib/calendar-view.ts`, `calendar-filter.ts` |
| Correos | `lib/mail.ts`, `mail-templates.ts`, `maintenance.ts`, `instrumentation.ts`, `app/recuperar/` |
| Avisos | `app/panel/avisos/`, `app/panel/eventos/[id]/escribir/`, `anunciar/`, `app/(public)/avisos/`, `components/notices.tsx`, `write-notice.tsx`, `mail-preview.tsx`, `mail-off.tsx`, `subscribe-form.tsx`, `lib/notices.ts`, `subscriptions.ts` |
| QR, opiniones y descargas | `app/(public)/e/`, `mi-inscripcion/[token]/opinion/`, `app/panel/entrada/`, `app/panel/eventos/[id]/cartel/`, `opiniones/`, `inscritos/escanear/`, `excel/`, `pdf/`, `app/panel/estadisticas/informe/`, `components/qr.tsx`, `qr-share.tsx`, `check-in.tsx`, `event-reviews.tsx`, `review-form.tsx`, `stars.tsx`, `downloads.tsx`, `lib/qr.ts`, `reviews.ts`, `report.ts`, `pdf.ts`, `xlsx.ts` |
| Instalaciones y repetición | `app/panel/instalaciones/`, `app/panel/eventos/series/`, `components/place-*.tsx`, `repeat-fields.tsx`, `scope-choice.tsx`, `series-*.tsx`, `lib/places.ts`, `place-view.ts`, `series.ts`, `repeat.ts` |
| Mis actividades | `app/(public)/mis-actividades/`, `components/account.tsx`, `lib/participant.ts`, `participant-links.ts` |
| Privacidad y copias | `app/(public)/privacidad/`, `app/panel/privacidad/`, `components/data-settings.tsx`, `person-data.tsx`, `lib/privacy.ts`, `storage.ts`, `scripts/backup.mjs`, `restore.mjs`, `Hacer copia.cmd` |
| Acceso y datos | `lib/auth.ts`, `lib/db.ts`, `supabase/migrations/` |
| Pruebas | `tests/database.test.mjs`, `app.test.mjs`, `public.test.mjs`, `access.test.mjs`, `stats.test.mjs`, `events.test.mjs`, `site.test.mjs`, `waitlist.test.mjs`, `backup.test.mjs`, `publication.test.mjs`, `publish-db.test.mjs`, `calendar.test.mjs`, `notices.test.mjs`, `qr.test.mjs`, `repeat-database.test.mjs`, `repeat.test.mjs`, `map.test.mjs`, `public-map.test.mjs`, `map-signup.test.mjs`, `map-activity.test.mjs`, `panel.test.mjs`, `review.test.mjs` |

### Errores y riesgos pendientes

1. Las copias se hacen a mano y se quedan en este equipo, en «Copias de EventFlow». Conviene guardar otra fuera, por ejemplo en un USB. Sin su contraseña no se pueden abrir.
2. El límite de intentos ya está en la base de datos y no se pierde al reiniciar. Al publicar hay que fijar `PROXY_HOPS` para que la dirección de cada visita sea fiable. (Paso 8.4)
3. Cualquiera puede bloquear durante 10 minutos el acceso de una cuenta fallando 10 veces a propósito. Quien lo sufra puede entrar con el correo de «He olvidado mi contraseña».
4. `event_stats` se calcula con los permisos de quien consulta: a quien colabora le saldrían cero inscripciones. Por eso ese rol no ve Inicio ni Estadísticas. Participantes carga la lista completa en el navegador para no poner nombres en la dirección; con muchos miles de personas habrá que buscar en el servidor.
5. Faltan el responsable de los datos, su correo y el plazo. Se rellenan en «Privacidad y copias»; hasta entonces la web pide usar solo datos inventados. BLOQUEADO hasta que lo decida la organización.
6. La lista descargada (Excel, PDF o CSV) contiene datos personales y queda fuera del control de EventFlow. Quien la descarga debe custodiarla y borrarla. Cada descarga queda anotada en «Actividad».
7. La base de datos separa organizaciones, pero la web pública muestra juntos los eventos y centros de todas. Hoy solo hay una. (Antes de añadir una segunda)
8. Nada se borra solo hasta que se guarde un plazo en «Privacidad y copias». Vale para los participantes y para el registro de actividad.
9. Las fotos ocupan sitio: unos 1 GB por cada 100 originales de 10 MB. El panel enseña lo ocupado y, con `PHOTOS_LIMIT_MB`, deja de admitir fotos al llenarse. Pasarlas al almacén de Supabase está programado, pero sin probar con una cuenta real. (Paso 8.4)
10. Los originales conservan la ubicación si la cámara la anotó. Solo los descarga quien los subió o quien edita el evento.
11. Al archivar un evento, su foto deja de servirse, pero quien ya la vio puede conservarla en su navegador hasta un día.
12. Los enlaces para compartir solo funcionan en este equipo hasta publicar la web. Entonces hay que definir `SITE_URL` y comprobar que WhatsApp enseña la foto. (Bloque 8)
13. El formato de los enlaces de Google Maps no está documentado y podría cambiar. Si pasa, los nuevos abrirán solo Google Maps y el panel avisará; con una dirección escrita no afecta.
14. Falta probar en un iPhone y un Android de verdad que se abren las aplicaciones de mapas y el calendario. Hoy está comprobado que cada enlace es el correcto. (Bloque 8)
15. Quien tenga el enlace privado de otra persona puede ver su nombre y correo y liberar su plaza. La página lo advierte, y quien organiza puede dar un enlace nuevo, que anula el anterior.
16. En este equipo los correos no se envían: se guardan en `.local/correos`, con enlaces que funcionan. El envío real está probado solo contra un servidor simulado. (Pasos 8.3 y 8.5)
17. El correo no se verifica: se puede apuntar a otra persona con su dirección. Con el envío real, esa persona recibirá un correo desde el que puede liberar la plaza.
18. Si se recupera una copia antigua, vuelven los datos de quien se borró después de hacerla: hay que borrarlos otra vez. Las copias desaparecen al hacer ocho más nuevas.
19. El borrado conserva el centro de trabajo de la inscripción, sin nombre ni correo, para que no cambien las cifras. En un centro muy pequeño podría dar pistas.

20. La copia de seguridad solo guarda la base de datos de este ordenador. Falta poder copiar la publicada, porque Supabase gratuito no hace copias. (Paso 8.5, antes de usar datos reales)
21. Hasta conectar Brevo, ningún aviso llega a nadie: el panel lo dice en cada pantalla y pide avisar a mano. (Bloque 8)
22. La coincidencia de lugar compara el texto de la ubicación, sin mayúsculas ni acentos: «Pista 1» y «Pista número 1» cuentan como sitios distintos. Solo afecta a «Otro lugar…»: con una instalación, la base de datos impide que coincidan.
23. Los recordatorios salen mientras la aplicación esté en marcha. Si está apagada a esa hora, salen al volver a encenderla, siempre antes de que empiece la actividad. En Render gratuito la web se duerme sin visitas: habrá que despertarla. (Bloque 8)
24. El límite gratuito es de 300 correos al día para todo. Los anuncios usan como mucho cuatro quintas partes; lo que no cabe sale al día siguiente.
25. El escáner del panel necesita una dirección `https`, que llegará al publicar. Hasta entonces se usa la cámara normal del móvil, con la sesión del panel abierta en ese navegador. Falta probarlo con un móvil de verdad: está comprobado con una cámara simulada. (Bloque 8)
26. Una captura del QR de otra persona sirve para marcarla como presente. El QR no permite ver ni liberar su plaza, y quien escanea ve el nombre. Es un control de asistencia, no de seguridad.
27. En una actividad con muy poca gente, un comentario puede delatar a quien lo escribe aunque no lleve nombre. Por eso se enseñan a partir de tres opiniones.
28. Para entrar en «Mis actividades» hace falta el correo. Hasta conectar Brevo, el enlace solo se guarda en este equipo: nadie más puede entrar. (Bloque 8)
29. La sesión de «Mis actividades» dura 30 días en ese navegador. En un ordenador compartido hay que cerrarla en «Mis datos»; la página de entrada lo recuerda.
30. Las actividades anteriores conservan el lugar que tenían escrito. Para que cuenten en la ocupación hay que editarlas y elegir la instalación.
31. El justificante dice que una persona consta como asistente. No lleva firma ni código para comprobarlo.
32. La fluidez del mapa y la voz de un lector de pantalla (VoiceOver o TalkBack) están comprobadas en este equipo con un navegador, no en un iPhone ni en un Android de verdad. (Bloque 8)

### Resueltos

| Fecha | Problema | Solución |
|---|---|---|
| 02/01/2027 | Las ventanas de confirmación no controlaban dónde empezaba el teclado ni a dónde volvía | Empiezan en «No, volver» y devuelven el foco al botón que las abrió (`components/dialog.tsx`) |
| 02/01/2027 | Las barras fijas tapaban el campo enfocado, no se podía saltar el menú y las fichas del mapa no tenían título principal | Corregido y comprobado en todas las pantallas (`tests/review.test.mjs`) |
| 28/12/2026 | Al cancelar una actividad no se avisaba a nadie | Correo inmediato a quien tiene plaza o espera, con motivo opcional |
| 25/12/2026 | No había copia de la base de datos ni de las fotos | Copia cifrada con contraseña y recuperación probada en otra carpeta |
| 25/12/2026 | Quien olvidaba la contraseña dependía de la administración | Enlace por correo de una hora y un solo uso |
| 23/12/2026 | Sin control de versiones | Repositorio Git local, rama `main` |
| 25/12/2026 | El historial solo estaba en este equipo | Repositorio en GitHub, ahora público, actualizado con cada avance |
| 25/12/2026 | La foto de la portada no llenaba su espacio por un estilo del panel | Estilos de Inicio limitados al panel |
| 23/12/2026 | La contraseña podía quedar en la URL | El formulario se envía siempre por POST (`components/login-form.tsx`) |
| 23/12/2026 | Cualquier organizador veía los datos de todos los centros | Roles por centro, aplicados en la base de datos |
| 23/12/2026 | Intentos de contraseña ilimitados | Cada 10 minutos, 10 por cuenta y 30 por dirección (`lib/rate-limit.ts`) |

## 5. Arquitectura objetivo

Una sola aplicación Next.js con dos zonas y una base de datos común. Las reglas críticas siguen en PostgreSQL.

**Datos previstos:** `organizations` → `centers` → `events` → `registrations`, con `organizers` y `organizer_centers` para los accesos y `activity_log` para el registro (hechos en el bloque 3). `sports` y `photos` se añadieron en el bloque 5. Quien espera se guarda en `registrations` con el estado «en espera» (bloque 7): así conserva su enlace al conseguir plaza. Cada tabla con datos privados quedará ligada a una organización y protegida con RLS.

**Roles:** administración general (una sola persona), responsable de centro, organizador y colaborador. Los permisos de cada uno están en el PRD, sección 2. El participante no necesita cuenta.

**Navegación del panel:** Inicio · Eventos (detalle, inscritos, asistencia) · Calendario · Participantes · Estadísticas · Centros · Usuarios · Configuración. Cada entrada aparece cuando su pantalla funcione.

**Navegación pública:** Inicio · Actividades · Evento e inscripción · Mi inscripción · Cómo funciona y contacto.

## 6. Contradicciones entre el PRD y el prompt maestro

Las marcadas con ✔ están aprobadas y recogidas en el PRD: cinco el 23/12/2026, y Despublicar y Categorías el 25/12/2026. Las demás se confirmarán al llegar a su bloque.

| Tema | PRD 0.3 | Prompt maestro | Propuesta |
|---|---|---|---|
| ✔ Organizaciones | Una sola | Varias e independientes | Prepararlo en el bloque 3, antes de que crezcan los datos |
| ✔ Permisos | Todo organizador gestiona todos los centros | Roles por centro | Adoptar roles en el bloque 3 |
| ✔ Correos | No se envían | Confirmación y avisos | Mantener la confirmación en pantalla; correo en el bloque 8 |
| ✔ Baja del participante | Mediante el contacto | Enlace seguro | Mostrar un enlace privado al confirmar; enviarlo por correo desde el bloque 8 |
| Consultar mis inscripciones | No previsto | Sí | Solo con enlace enviado al correo: escribir un correo no demuestra que sea tuyo |
| Lista de espera, QR y Excel | Futuro | Incluidos | Lista de espera hecha en el bloque 7; lo demás en segunda fase. CSV en el bloque 2 |
| ✔ Despublicar | No permitido | Sí | Permitirlo solo si nunca se ha apuntado nadie |
| ✔ Eliminar eventos | Solo borradores | Eliminar | Mantener la regla y añadir archivar, para no perder inscripciones |
| ✔ Categorías | Deporte, bienestar, etc. | Deportes | Mantener la categoría y añadir el deporte |

## 7. Servicios externos y coste

| Necesidad | Coste |
|---|---|
| Compartir por WhatsApp, enlace a mapas y archivo `.ics` | Gratis: son enlaces y archivos |
| Alojamiento, Supabase y correo | Hay planes gratuitos con límites, comparados en el [plan del bloque 8](PLAN-BLOQUE-8.md) |
| WhatsApp automático, IA y pagos | Tienen coste. No se harán sin autorización |

## 8. Método por bloque

Propuesta visual → aprobación → desarrollo → pruebas → revisión en móvil, tableta y escritorio → actualización de este documento y esquema de progreso.
