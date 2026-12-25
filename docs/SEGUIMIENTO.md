# EventFlow · Seguimiento del desarrollo

Actualizado: 25/12/2026. Se actualiza al terminar cada bloque.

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
| 8 | Publicación: Supabase, alojamiento, correo, privacidad y copias. [Plan](PLAN-BLOQUE-8.md), aprobado. [Propuesta visual](https://claude.ai/artifact/GVtdmoQKr2mA3wFM8B1JXP), sin aprobar | MVP | Alta | EN PLANIFICACIÓN |
| 9 | Calendario del panel | Segunda fase | Alta | PENDIENTE |
| 10 | Notificaciones, plantillas y recordatorios | Segunda fase | Media | PENDIENTE |
| 11 | QR de asistencia, valoraciones e informes PDF/Excel | Segunda fase | Media | PENDIENTE |
| 12 | Instalaciones, eventos recurrentes, cuenta de participante | Avanzada | Alta | PENDIENTE |
| 13 | IA, pagos, API, webhooks, marca por organización, marketing | Premium | Alta | PENDIENTE |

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
| 1 Dashboard | Inicio con cifras, próximos eventos, inscripciones por día, ocupación por centro y avisos | — | 4 | COMPLETADO |
| 2 Eventos | Listado por estado, búsqueda, crear, editar, borrador, publicar, cancelar, eliminar borradores, centro, fechas, límite, aforo, contacto, deporte, nivel, foto con encuadre, qué llevar, normas, apertura de inscripción, duplicar, archivar, volver a borrador, cómo llegar, destacar en la portada | QR; después recurrentes y sesiones | 11, 12 | EN DESARROLLO |
| 3 Participantes | Listado por evento, búsqueda, filtros, ficha con otras actividades, alta manual, corregir, cancelar, CSV; listado general con búsqueda, filtro por centro y ficha | — | 4 | COMPLETADO |
| 4 Calendario | — | Todo | 9 | PENDIENTE |
| 5 Asistencia | Marcar y corregir desde móvil y ordenador, resumen con porcentaje, exportar | QR y horas | 11 | EN DESARROLLO |
| 6 Web pública | Portada con destacada, buscador, filtros por deporte, centro, fecha y plazas, página de evento, fotos, calendario, cómo llegar, compartir, otras actividades, móvil | — | 6 | COMPLETADO |
| 7 Inscripciones | Sin cuenta, validación, duplicados, aforo, confirmación en pantalla, límite de intentos, enlace privado para consultar o liberar la plaza, enlace nuevo desde la ficha | Campos propios, condiciones, correo | 8 | EN DESARROLLO |
| 8 Lista de espera | Entrar, ver el puesto y salir; avance automático hasta el fin del plazo; después, «Dar plaza»; aviso de a quién hay que decírselo | Avisar por correo | 8 | COMPLETADO, sin correo |
| 9 Notificaciones | — | Todo. Necesita servicio de correo | 8, 10 | PENDIENTE |
| 10 Estadísticas | Pantalla con periodo, centro, comparación con el periodo anterior, asistencia por mes, origen, centros y actividades | Informes PDF y Excel | 11 | EN DESARROLLO |
| 11 Multicentro | Crear, renombrar y desactivar centros; datos separados por centro; comparativa de centros; base preparada para varias organizaciones | Pantalla para varias organizaciones y web pública de cada una | Sin fecha | EN DESARROLLO |
| 12 Usuarios y permisos | Acceso, sesiones, RLS, cuatro roles por centro, invitación con enlace de un solo uso, cambiar y quitar accesos | Enviar enlaces por correo; recuperar la contraseña sin ayuda | 8 | EN DESARROLLO |
| 13 Instalaciones | — | Todo | 12 | PENDIENTE |
| 14 Experiencia del participante | Añadir al calendario, cómo llegar y compartir, también al confirmar; consultar y liberar la plaza con el enlace privado | Historial, cuenta opcional | 12 | EN DESARROLLO |
| 15 Valoraciones | — | Todo | 11 | PENDIENTE |
| 16 IA y automatizaciones | — | Todo. La IA tiene coste | 13 | PENDIENTE |
| 17 Diseño y accesibilidad | Colores, tipografía e iconos comunes; menú lateral, plegable en móvil y tableta; 360, 820 y 1024 px; etiquetas y errores accesibles; fotos adaptadas a cada pantalla | Estados de carga, modo oscuro | Sin fecha | EN DESARROLLO |
| 18 Seguridad y privacidad | RLS, validación en servidor, sesiones cifradas, aviso informativo, separación por centro y organización, registro de actividad | Copias, borrado de datos, política | 8 | EN DESARROLLO |
| 19 Marketing | — | Todo | 13 | PENDIENTE |
| 20 Configuración | Deportes | Datos de la organización, plantillas | 10 | EN DESARROLLO |
| 21 Integraciones | Esquema compatible con Supabase; archivo `.ics`, Google Calendar, Google Maps, Apple Maps, Waze y WhatsApp, por enlaces gratuitos | Correo, pagos, API | 8, 13 | EN DESARROLLO |

## 4. Auditoría técnica

- **Tecnología:** Next.js 16, React 19, TypeScript y PostgreSQL local. Sin dependencias sobrantes ni servicios de pago; las fotos se procesan aquí con `sharp` (gratuito, ya venía con Next.js). Se conserva.
- **Tablas:** `organizations`, `organizers` (personas con acceso y su rol), `organizer_centers`, `centers`, `events`, `registrations`, `sports`, `photos`, `activity_log`, y la vista `event_stats`.
- **Funciones:** `get_public_events`, `register_for_event`, `add_registration`, `update_registration`, `cancel_registration`, `set_attendance`, `get_attendance_list`, `log_download`, `list_people`, `save_access`, `set_access_active`, `authorize_access_link`, `save_center`, `set_center_active`, `save_sport`, `set_sport_active`, `is_public_photo`, `delete_unused_photos`, `set_featured_event`, `get_featured_event`, `get_own_registration`, `release_own_registration`, `remove_from_waitlist`, `give_place`, `mark_notified`, `renew_registration_link`.
- **Pruebas:** 127 (36 de base de datos, 5 de cálculos, 86 con la aplicación en marcha).
- **Diseño:** estilos en `app/globals.css`. Fuentes Barlow (licencia OFL) en `app/fonts/` y foto CC0 en `app/images/`: no se pide nada a terceros.

| Área | Archivos |
|---|---|
| Panel | `app/panel/`, `components/panel-nav.tsx`, `event-form.tsx`, `event-actions.tsx`, `registration-manager.tsx`, `person-form.tsx` |
| Web pública | `app/(public)/`, `components/finder.tsx`, `event-links.tsx`, `public-nav.tsx`, `registration-form.tsx`, `lib/public-events.ts`, `finder.ts`, `maps.ts`, `calendar.ts`, `event-links.ts`, `site.ts` |
| Mi inscripción y lista de espera | `app/(public)/mi-inscripcion/`, `components/private-link.tsx`, `release.tsx`, `lib/own-registration.ts`, `token.ts` |
| Centros y accesos | `app/panel/personas/`, `centros/`, `actividad/`, `app/entrar/`, `components/access-*.tsx`, `grant-access.tsx`, `center-manager.tsx`, `lib/access.ts` |
| Fotos y deportes | `lib/photos.ts`, `lib/photo-options.ts`, `app/fotos/`, `app/panel/fotos/`, `app/panel/deportes/`, `components/photo-field.tsx`, `event-photo.tsx`, `event-dialogs.tsx`, `sport-manager.tsx` |
| Inicio, estadísticas y participantes | `app/panel/page.tsx`, `estadisticas/`, `participantes/`, `components/charts.tsx`, `participant-list.tsx`, `lib/stats.ts`, `lib/period.ts` |
| Acceso y datos | `lib/auth.ts`, `lib/db.ts`, `supabase/migrations/` |
| Pruebas | `tests/database.test.mjs`, `app.test.mjs`, `public.test.mjs`, `access.test.mjs`, `stats.test.mjs`, `events.test.mjs`, `site.test.mjs`, `waitlist.test.mjs` |

### Errores y riesgos pendientes

1. El código se guarda en un repositorio privado de GitHub, pero la base de datos y las fotos (`.local/`) solo están en este equipo. Falta su copia externa. (Bloque 8)
2. Los límites de intentos están en memoria y dependen de `X-Forwarded-For`. Hay que revisarlos al publicar. (Bloque 8)
3. Cualquiera puede bloquear durante 10 minutos el acceso de una cuenta fallando 10 veces a propósito. Es el precio de frenar ataques desde varias direcciones. (Revisar en el bloque 8)
4. `event_stats` se calcula con los permisos de quien consulta: a quien colabora le saldrían cero inscripciones. Por eso ese rol no ve Inicio ni Estadísticas. Participantes carga la lista completa en el navegador para no poner nombres en la dirección; con muchos miles de personas habrá que buscar en el servidor.
5. El aviso de privacidad no tiene responsable ni plazo de conservación. BLOQUEADO hasta que lo decida la organización; impide usar datos reales. (Bloque 8)
6. La lista descargada (CSV) contiene datos personales y queda fuera del control de EventFlow. Quien la descarga debe custodiarla y borrarla. Cada descarga queda anotada en «Actividad».
7. La base de datos separa organizaciones, pero la web pública muestra juntos los eventos y centros de todas. Hoy solo hay una. (Antes de añadir una segunda)
8. El registro de actividad no se borra nunca. Hay que decidir cuánto tiempo se conserva. (Bloque 8)
9. Las fotos ocupan sitio: unos 1 GB por cada 100 originales de 10 MB. Están en una carpeta de este equipo; al publicar habrá que moverlas a un almacenamiento y comprobar que caben en el plan gratuito. (Bloque 8)
10. Los originales conservan la ubicación si la cámara la anotó. Solo los descarga quien los subió o quien edita el evento.
11. Al archivar un evento, su foto deja de servirse, pero quien ya la vio puede conservarla en su navegador hasta un día.
12. Los enlaces para compartir solo funcionan en este equipo hasta publicar la web. Entonces hay que definir `SITE_URL` y comprobar que WhatsApp enseña la foto. (Bloque 8)
13. El formato de los enlaces de Google Maps no está documentado y podría cambiar. Si pasa, los nuevos abrirán solo Google Maps y el panel avisará; con una dirección escrita no afecta.
14. Falta probar en un iPhone y un Android de verdad que se abren las aplicaciones de mapas y el calendario. Hoy está comprobado que cada enlace es el correcto. (Bloque 8)
15. Quien tenga el enlace privado de otra persona puede ver su nombre y correo y liberar su plaza. La página lo advierte, y quien organiza puede dar un enlace nuevo, que anula el anterior.
16. Sin correo, quien consigue plaza desde la lista solo lo sabe si abre su enlace o si alguien se lo dice. El panel lo recuerda hasta que se marca. (Bloque 8)
17. El correo no se verifica: se puede apuntar o poner en la lista a otra persona con su dirección. (Revisar en el bloque 8)

### Resueltos

| Fecha | Problema | Solución |
|---|---|---|
| 23/12/2026 | Sin control de versiones | Repositorio Git local, rama `main` |
| 25/12/2026 | El historial solo estaba en este equipo | Repositorio privado en GitHub, actualizado con cada avance |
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
