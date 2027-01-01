# EventFlow · Documento maestro (PRD)

| | |
|---|---|
| **Versión** | 0.8 |
| **Fecha** | 25/12/2026 |
| **Presupuesto objetivo** | 0 € |
| **Primer contexto** | Deporte del Mes — Decathlon |
| **Estado** | Definición funcional para prototipo |
| **Sustituye a** | v0.3 (22/12/2026) |

## Decisiones aprobadas el 23/12/2026

Describen el objetivo. Hasta que se complete el bloque indicado en [SEGUIMIENTO.md](SEGUIMIENTO.md), la aplicación sigue como se describe en el resto del documento. Si hay contradicción, prevalece esta tabla.

| Tema | Decisión | Bloque |
|---|---|---|
| Organizaciones | Varias organizaciones independientes, con sus datos separados | 3 |
| Permisos | Roles por organización y centro, en lugar de que todo organizador gestione todo | 3 |
| Correos | La confirmación sigue en pantalla; se añade el correo al publicar la aplicación | 8 |
| Baja del participante | Enlace privado que se muestra al inscribirse | 7 |
| Eventos publicados | No se eliminan: se archivan, para conservar las inscripciones | 5 |

## 1. Visión

EventFlow es una aplicación web para crear, organizar, publicar y analizar actividades y eventos. Comenzará resolviendo las necesidades de Deporte del Mes.

El MVP dará servicio a una sola organización con varios centros. Los centros son datos configurables, no valores fijos en el código. El soporte para varias organizaciones queda fuera del MVP.

## 2. Tipos de usuarios

### Personas con acceso al panel

- Acceso privado mediante autenticación.
- Crear, editar, publicar y cancelar eventos.
- Consultar y gestionar inscripciones.
- Controlar asistencia y consultar estadísticas.
- Filtrar actividades por centro.
- Cada persona tiene un rol y uno o varios centros. Las reglas se aplican en la base de datos.

| Permiso | Administración general | Responsable de centro | Organizador/a | Colaborador/a |
|---|---|---|---|---|
| Centros | Todos | Los asignados | Los asignados | Los asignados |
| Eventos | Todos | Todos los de sus centros | Solo los que crea | Ve los de sus centros, salvo borradores |
| Inscritos | Todos | Los de sus centros | Los de sus eventos | Solo nombre, centro y asistencia |
| Pasar lista | Sí | Sí | En sus eventos | Sí |
| Añadir, corregir, cancelar, descargar y lista de espera | Sí | Sí | En sus eventos | No |
| Centros, accesos y actividad | Sí | No | No | No |

- La administración general es una sola persona y no se puede ceder ni quitar desde el panel.
- Da acceso con un enlace de un solo uso, válido 7 días, con el que cada persona elige su contraseña.
- Quitar un acceso cierra las sesiones al momento y conserva los eventos.
- Un centro inactivo no admite eventos nuevos ni se puede elegir al inscribirse. Lo que ya tenía se conserva.
- Queda registrado quién da accesos, descarga listas y cambia eventos, centros o inscripciones, sin datos de los participantes.

### Participantes

- Acceso público sin cuenta.
- Consultar actividades, detalles y plazas disponibles.
- Inscribirse mediante formulario.
- Recibir la confirmación en pantalla y, con la web publicada, también por correo. Si el correo falla, la plaza vale igual.
- Consultar o liberar su plaza, o su puesto en la lista de espera, con un enlace privado.
- Si quiere, reunir sus plazas y su historial en «Mis actividades», sin contraseña.

## 3. Gestión multicentro

Cada evento pertenece a un centro organizador. Centros iniciales de prueba: San Sebastián de los Reyes y Alcobendas.

Cualquier participante puede inscribirse en actividades de cualquier centro. Se distinguen el centro organizador del evento y el centro de trabajo del participante. Ambos se eligen de la misma lista de centros.

## 4. Identificación de participantes

- El correo electrónico identifica la inscripción. No se requiere cuenta.
- Se guarda sin espacios exteriores y en minúsculas.
- Un correo solo puede estar una vez en cada evento: con plaza o en la lista de espera. Tras una cancelación se permite volver a inscribirse.
- El correo no se verifica. Es una limitación aceptada del MVP.

## 5. Módulos del MVP

### A. Inicio

Primera pantalla del panel. Muestra los próximos eventos publicados con sus inscripciones, plazas libres y ocupación; las inscripciones de los últimos 14 días; la ocupación por centro; y lo que necesita atención:

- Persona que ha conseguido plaza desde la lista de espera y a la que nadie ha avisado.
- Plaza libre con personas esperando y el plazo terminado.
- Actividad celebrada con personas sin marcar.
- Evento con menos de la mitad de las plazas y plazo que termina en 14 días o menos.
- Borrador con fecha en los próximos 30 días.
- Persona con acceso que aún no ha entrado (solo administración general).

**Quién lo ve:** administración general, todos los centros; responsable, los suyos; organizador, los eventos que crea. Quien colabora entra directamente en Eventos. Vale también para Estadísticas y Participantes.

### B. Eventos

**Campos:** identificador, nombre, descripción, categoría, centro organizador, ubicación, contacto (preferiblemente un buzón genérico), inicio, fin, cierre de la inscripción, capacidad y estado.

**Campos opcionales:** deporte (solo en la categoría «Deporte»), nivel, foto con su descripción y encuadre, qué llevar, normas, apertura de la inscripción y cómo llegar (enlace de Google Maps o dirección).

**Categorías:** deporte, bienestar, formación, social y otro.

**Reglas:**

- Transiciones permitidas: borrador → publicado → cancelado. Un evento cancelado no se reactiva.
- Un evento publicado vuelve a borrador solo si nunca se ha apuntado nadie.
- Solo pueden eliminarse los borradores. Los eventos pasados o cancelados se archivan: dejan la web, siguen contando en Estadísticas y se pueden recuperar.
- Duplicar crea un borrador sin inscritos; las demás fechas se mueven lo mismo que el inicio.
- El fin es posterior al inicio. La inscripción no se cierra después del inicio y se abre antes de cerrarse.
- Antes de la apertura el evento es visible, pero solo se puede añadir a personas desde el panel.
- La lista de deportes es común a todos los centros y la gestiona la administración general. Un deporte desactivado no se puede elegir, pero los eventos que lo usan lo conservan. Cada uno tiene icono y color de un catálogo, tipo de instalación y, si se quiere, descripción y foto.
- Puede hacer todo esto con un evento quien puede editarlo.
- La capacidad es un entero mayor que 0 y no puede reducirse por debajo de las inscripciones activas.
- Un evento es pasado al superar su hora de fin. Las horas se muestran en Europe/Madrid.
- Los eventos cancelados siguen visibles al público con la etiqueta «Cancelado».

**Fotos:** JPG, PNG o WebP de hasta 10 MB; se recomiendan al menos 1600 × 900 píxeles. Se conserva el original, privado, y se muestran copias WebP de varios tamaños sin ubicación ni datos de la cámara. Quien edita marca el punto más importante, que se conserva al recortar. La descripción para quien no puede verla es obligatoria.

**Web pública:**

- El buscador mira el nombre, la descripción y el deporte, con o sin acentos. Los filtros (deporte, centro, fecha y solo con plazas libres) se combinan, se quitan por separado y van en la dirección, para poder compartir una búsqueda. Solo se ofrecen deportes con actividades próximas.
- Las actividades se ordenan por fecha, de doce en doce. En las completas se puede entrar en la lista de espera. Con tres plazas o menos se avisa de que quedan pocas.
- La administración general puede destacar una actividad publicada que no haya empezado. Solo hay una. Si empieza, se cancela o no hay ninguna, el espacio no aparece. Al filtrar tampoco.
- «Cómo llegar» abre Google Maps, Waze y, en dispositivos Apple, Apple Maps. EventFlow no pide la ubicación de nadie. Si el enlace no dice el punto exacto, solo se ofrece Google Maps y el panel avisa. Sin enlace ni dirección no hay botón.
- «Añadir al calendario» da un archivo con aviso dos horas antes o abre Google Calendar. Si la actividad cambia después, el calendario de la persona no se actualiza: recibe un correo con el cambio.
- «Compartir» usa WhatsApp, copiar el enlace o las opciones del móvil, solo con datos públicos.
- Al final de cada actividad se proponen las tres próximas con plazas, primero las del mismo centro.

**Calendario del panel:**

- Vistas de mes, semana, día y agenda. Cada persona ve lo mismo que en Eventos; quien colabora no ve borradores ni puede crear o mover. Los archivados no aparecen.
- En el mes del móvil, cada día enseña la foto de su primera actividad con foto, sin contar las canceladas, y cuántas más hay. Sin foto, un punto de color por actividad.
- Mover un evento pide siempre confirmación. Conserva la duración y las inscripciones, y las fechas de inscripción se mueven los mismos días. Lo terminado, lo cancelado y lo ya empezado no se mueve.
- Si dos eventos del mismo centro coinciden en lugar y hora se avisa, pero se puede guardar.
- La descarga `.ics` incluye las próximas actividades publicadas, con los filtros puestos, y no se actualiza sola.

**Cambios en una actividad con personas apuntadas:**

- Nadie pierde su plaza ni su puesto en la lista de espera.
- Si cambia el día, la hora, el lugar o el centro, todas reciben un correo con lo nuevo y lo anterior tachado. No se envía por cambiar la descripción, la foto u otros datos.
- El correo espera cinco minutos: varios cambios seguidos dan un solo aviso y, si se deshacen, ninguno.
- Mientras no haya envío real de correos, el panel pide avisar a mano.
- Al cancelar, quienes tienen plaza o esperan reciben un correo enseguida, con el motivo si se escribe.

### Avisos

- **Recordatorio:** el día antes, a la hora que elija la administración general (10:00 al principio), a quien tenía plaza antes de esa hora. Se puede quitar en una actividad o en todas. Si la actividad se mueve, se mueve; si se cancela, no sale.
- **Mensajes:** quien gestiona una actividad puede escribir a quienes tienen plaza o a quienes esperan, hasta que empiece. Cada persona recibe su propio correo y las respuestas llegan al contacto de la actividad.
- **Anuncios:** «Nueva actividad» y «Quedan plazas», una vez cada uno por actividad, a quien ha pedido avisos de ese centro y nunca se ha apuntado a ella.
- **Pedir avisos** no requiere cuenta ni apuntarse. Es siempre opcional, la casilla va sin marcar y nada se envía hasta confirmarlo con un botón desde el correo. Cada anuncio lleva un enlace para dejarlos, que borra la dirección de la lista sin tocar las plazas. Lo que no se confirma en 7 días se borra.
- **Textos:** la administración general cambia el asunto, el título y el mensaje de los correos automáticos, con nombre, actividad y centro. La fecha, el lugar, el botón y la privacidad no se pueden quitar.
- **Orden de envío:** primero confirmaciones, después cambios, cancelaciones y mensajes, luego recordatorios y al final anuncios, que dejan libre una quinta parte del límite diario.
- **Historial:** cada persona ve los avisos de las actividades que gestiona, de los últimos 30 días. Las direcciones solo se muestran si un correo falla. Quien colabora no ve esta pantalla.
- WhatsApp y SMS quedan fuera: tienen coste.

### Instalaciones

- Pistas, campos, pabellones y salas de cada centro. Las crean y cambian la administración general y las personas responsables de centro; quien organiza las elige y consulta, y quien colabora no las ve.
- Dos actividades publicadas no pueden coincidir en la misma instalación. Se proponen otras libres y el siguiente hueco. Los borradores no ocupan. En las que admiten varias actividades a la vez solo se avisa.
- «Otro lugar…» permite escribir una dirección.
- Poner más plazas de las que caben solo avisa.
- Cerrar o reservar un rato nunca cancela ni mueve actividades: dice cuáles quedan dentro. El motivo solo lo ve quien organiza.
- Puede tener deporte principal, descripción, hasta seis fotos, horario habitual por día y un sitio en la foto del complejo, con lo que enfocará la cámara al visitarla. Nada de eso es obligatorio.
- El horario solo informa: una actividad fuera de él avisa, pero se puede crear.
- La foto del complejo es una recreación, común a todos los centros. La web pública enseña en el mapa las instalaciones activas que estén colocadas, con su deporte, horario, descripción y próximas actividades. Si una está cerrada, se dice hasta cuándo, nunca el motivo. Sus fotos también se ven, y dejan de ser públicas si se desactiva, se quita de la foto o se desactiva su centro.
- Desde el mapa se abre cada actividad y se completa la inscripción sin cambiar de página, con las mismas reglas que en la página de la actividad, que se conserva para compartir y para los QR. Se dice cuántas personas hay, nunca quiénes.
- Una instalación con actividades se desactiva; solo se elimina si no se ha usado.

### Actividades que se repiten

- Cada semana, cada dos o cada mes, como mucho durante 6 meses. Cada fecha es una actividad con sus plazas, su espera y su asistencia. Las fechas ocupadas se saltan y se dice por qué.
- La inscripción se abre 7 o 14 días antes de cada fecha, o ya para todas, y se cierra 2 horas antes.
- Al cambiar o cancelar se elige entre esa fecha o esa y las siguientes. Las pasadas nunca cambian. Nadie pierde su sitio y cada persona recibe un solo correo.
- En la web hay una sola tarjeta y una página donde se eligen una o varias fechas. Cada plaza se libera por separado.

### Mis actividades

- Cuenta opcional. Se entra con un enlace enviado al correo, de una hora y un solo uso; la sesión dura 30 días. La web nunca dice si un correo tiene actividades. No da acceso al panel.
- Enseña las plazas próximas con su QR, el historial, las opiniones y un justificante en PDF de las actividades a las que consta que se asistió. El justificante no acredita una relación laboral ni horas trabajadas.
- El nombre y el centro se pueden cambiar, también en lo que aún no se ha celebrado. El correo no: es lo que identifica.
- Borrar la cuenta no quita las plazas. El historial sigue el plazo de borrado de la organización.

### C. Inscripciones

**Datos solicitados:** nombre y apellidos, correo electrónico, centro de trabajo y evento.

**Reglas:**

- Solo en eventos publicados, dentro de plazo y con plazas.
- Estados: activa, en espera y cancelada. Cancelar libera la plaza.
- Se aplica un límite básico de intentos para evitar abusos.
- Mensajes diferenciados: plazo cerrado, evento completo, evento cancelado, correo ya inscrito y correo ya en espera.

**Enlace privado:** al inscribirse, cada persona recibe en pantalla un enlace largo que nadie puede adivinar. No necesita cuenta ni aparece en buscadores, y abrirlo no cambia nada. Con él se ve la plaza y se libera, siempre con confirmación, hasta que empieza la actividad. Solo se guarda su huella: si se pierde, quien organiza crea otro desde la ficha y el anterior deja de servir.

**Lista de espera:**

- Se entra con el mismo formulario, dentro del plazo, cuando no quedan plazas. La web dice cuántas personas esperan, nunca quiénes.
- Hasta el fin del plazo, cada plaza que queda libre pasa sola a la primera persona. También si quien organiza cancela una plaza, amplía el aforo o amplía el plazo.
- Después del plazo decide quien organiza, con «Dar plaza», a cualquiera de la lista.
- Quien consigue plaza recibe un correo. Si no ha salido, el panel dice a quién hay que avisar, hasta que se marca como avisado.
- Quien colabora no ve la lista de espera.

### D. Participantes

Se gestionan dentro de cada evento. El organizador puede:

- Consultar, buscar y filtrar la lista, y ver en la ficha las demás actividades con el mismo correo.
- Añadir personas aunque el plazo haya terminado o la actividad haya empezado. Nunca por encima del aforo ni con un correo ya inscrito.
- Corregir el nombre y el centro, pero no el correo, que identifica a la persona.
- Cancelar una inscripción, siempre con confirmación.
- Descargar la lista en CSV.

La pantalla Participantes reúne a todas las personas, una por correo: quien use dos correos aparece dos veces. La búsqueda se hace en el navegador para que nombres y correos no lleguen a la dirección.

### E. Asistencia

- Valores: sin registrar (por defecto), asistió y no asistió.
- Se registra y corrige en inscripciones activas, desde el inicio del evento.
- **% de asistencia = asistieron ÷ (asistieron + no asistieron) × 100.**
- Se muestra aparte cuántas inscripciones quedan sin registrar. Si no hay registros se muestra «—», no 0 %.

### F. Estadísticas

Actividades ya terminadas, por periodo y centro organizador, comparadas con el periodo anterior equivalente. Asistencia por mes, participación por centro de trabajo, comparación de centros y detalle por actividad.

No cuentan los borradores, los eventos cancelados ni las inscripciones canceladas.

## 6. Base de datos

| Tabla | Contenido |
|---|---|
| `organizations` | Organizaciones independientes. De momento, una |
| `organizers` | Personas con acceso y su rol, vinculadas a `auth.users` |
| `organizer_centers` | Centros asignados a cada persona |
| `activity_log` | Quién hizo qué en el panel |
| `centers` | Centros disponibles |
| `events` | Actividades; cada una pertenece a un centro |
| `sports` | Deportes de cada organización |
| `photos` | Medidas y autoría de cada foto. Los archivos se guardan aparte |
| `places`, `place_blocks` | Instalaciones de cada centro y los ratos en que están cerradas o reservadas |
| `place_hours`, `place_photos` | Horario habitual y fotos de cada instalación |
| `series` | Regla de las actividades que se repiten; cada fecha es un evento |
| `private.participants` | Cuentas opcionales de participantes, con la huella de sus enlaces y sesiones |
| `registrations` | Inscripciones y asistencia; cada una pertenece a un evento y a un centro de trabajo |
| `private.emails`, `messages`, `mail_texts`, `reminders` | Correos por enviar y enviados, mensajes de quien organiza, textos cambiados y recordatorios ya preparados |
| `private.subscribers`, `subscriber_centers` | Quién ha pedido avisos y de qué centros |

- Unicidad de evento y correo entre las inscripciones activas y en espera.
- La inscripción se realiza en una función de PostgreSQL que bloquea el evento, valida e inserta, para no superar nunca la capacidad. La lista de espera avanza con el mismo bloqueo.
- Fechas, estados y capacidad se validan en la base de datos.

La definición exacta está en `supabase/migrations`.

## 7. Diseño

- Interfaz moderna, profesional y minimalista, en español.
- Adaptación a móvil y ordenador, con navegación sencilla.
- Panel administrativo diferenciado del espacio público.
- Accesibilidad (objetivo: WCAG 2.2 AA) y mensajes de error comprensibles.

## 8. Seguridad y privacidad

- Autenticación obligatoria para organizadores, sin registro público.
- Seguridad a nivel de fila (RLS) en todas las tablas.
- El público solo accede a los centros activos y a los eventos publicados o cancelados. De las inscripciones solo conoce cuántas plazas quedan y cuántas personas esperan. Con un enlace privado se ve únicamente la inscripción de esa persona.
- Las inscripciones se validan y envían desde el servidor. Las credenciales de la base de datos nunca llegan al navegador.
- El formulario informa del responsable, la finalidad, la conservación y los derechos.
- Solo se recoge la información necesaria.

**Datos personales y contraseñas**

- Solo la administración general corrige o borra los datos de una persona, en todos los centros a la vez. El borrado no se puede deshacer: pierde sus plazas próximas, que pasan a quien espera, y se conservan las cifras y el centro, sin nombre ni correo.
- El borrado automático no empieza hasta guardar un plazo (6, 12 o 24 meses). Antes se dice a cuántas personas afecta.
- El enlace para cambiar la contraseña dura una hora y sirve una vez. La web nunca dice si un correo tiene cuenta.
- Las copias de seguridad van cifradas con contraseña y se conservan las 8 más recientes.

**Condición de privacidad:** durante las pruebas se usan datos ficticios. No se utilizarán datos reales sin autorización y revisión de la organización responsable, que fijará también el plazo de conservación y el procedimiento de borrado.

## 9. Funcionalidades futuras

Inventario de material, cursos de varios días con una sola inscripción y web pública para otras organizaciones.

## 10. Arquitectura técnica

- **Next.js:** aplicación web.
- **Prototipo en local:** PostgreSQL y acceso de organizadores en el propio equipo, sin servicios externos.
- **Supabase:** opción prevista para publicar la aplicación. El esquema de la base de datos es compatible.
- **GitHub:** control de versiones.
- **VS Code:** entorno de desarrollo.
- **Canva:** recursos gráficos.
- **Alojamiento:** aplazado mientras el prototipo sea local. Antes de elegir, comprobar que el plan gratuito permite el uso previsto y cómo se resuelven las copias de seguridad.

## 11. Criterios de aceptación

1. Un organizador inicia sesión; un usuario sin sesión no puede abrir el panel.
2. Un organizador crea un evento, elige centro y lo publica, y aparece en la zona pública.
3. Un participante se inscribe y ve la confirmación en pantalla.
4. ` Ana@Test.com ` y `ana@test.com` se detectan como el mismo correo.
5. Con una plaza libre y dos inscripciones simultáneas, solo se acepta una.
6. Cancelar una inscripción libera la plaza y permite volver a inscribirse.
7. No se admiten inscripciones en borradores, eventos cancelados o con el plazo vencido.
8. El organizador consulta, busca y filtra los inscritos.
9. El organizador registra y corrige la asistencia.
10. Con 10 inscritos, 6 asistentes, 2 ausentes y 2 sin registrar, la asistencia es del 75 %.
11. Una petición anónima a las inscripciones no devuelve datos.
12. Los datos permanecen tras cerrar sesión y reiniciar la aplicación.
13. Las funciones principales se pueden usar a 360 px y a 1280 px de ancho.

## 12. Principios de desarrollo

- Construcción progresiva y prioridad a la funcionalidad.
- Diseño profesional desde el inicio.
- Código documentado y pruebas antes de incorporar funcionalidades.
- No pagar por herramientas durante el prototipo.
- No utilizar información real sin autorización.

## 13. Fases

Fases originales del prototipo. El plan vigente, por bloques, está en [SEGUIMIENTO.md](SEGUIMIENTO.md).

1. Base de datos, permisos y función de inscripción, con pruebas.
2. Acceso de organizadores y gestión de eventos.
3. Zona pública e inscripción.
4. Inscritos y asistencia.
5. Dashboard y estadísticas.
6. Accesibilidad, móvil y despliegue.
