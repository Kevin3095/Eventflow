# EventFlow inmersivo · Diagnóstico y plan

Fecha: 01/01/2027. Versión analizada: 0.15.0 (`898407e`). Estado: **aprobado el 01/01/2027**, con la escena y la propuesta de pantallas. Todas las fases hechas.

## En resumen

- El mapa no obliga a empezar de cero. Las actividades, inscripciones, listas de espera, permisos, correos, QR e informes se conservan. Cambia sobre todo la web pública y se amplían los deportes y las instalaciones.
- No hace falta 3D. Bastan una fotografía de mucha calidad, marcadores con coordenadas relativas, zoom y transiciones.
- **Lo primero es la fotografía.** La imagen de referencia no se puede usar tal cual: mide 1586 × 992 píxeles, lleva la interfaz pintada encima y muestra baloncesto en lugar de vóley playa. La sección 8 explica qué hay que crear y cómo.

## 1. Qué tenemos

| Parte | Situación |
|---|---|
| Tecnología | Next.js 16, React 19, TypeScript y PostgreSQL. Sin biblioteca de estilos: una hoja propia (`app/globals.css`, 1.333 líneas) |
| Reglas | En la base de datos: aforo, espera, permisos por centro y coincidencia de instalaciones. No dependen del aspecto |
| Web pública | Portada con buscador y filtros, actividad, inscripción, enlace privado, avisos y «Mis actividades» |
| Panel | Inicio, eventos, calendario, avisos, participantes, estadísticas, centros, instalaciones, deportes, accesos, registro y privacidad |
| Fotos | Original guardado y copias WebP de 480 a 2400 píxeles |
| Pruebas | 244, más 14 de la demo. Muchas recorren las pantallas en un navegador real |

Lo que falta para el mapa:

| Hoy | Hace falta |
|---|---|
| Un deporte solo tiene nombre y estado | Descripción, icono, color, imagen y tipo de instalación |
| Una instalación tiene nombre, tipo, centro, aforo y dirección | Deporte, descripción, horario, fotos y posición en el mapa |
| Las instalaciones solo se ven en el panel | Una consulta pública que no revele motivos de cierre ni datos internos |
| La portada es una página con tarjetas | El escenario a pantalla completa, con la lista como segunda vista |

## 2. Qué se conserva

- Toda la base de datos y sus reglas. Los cambios solo añaden.
- La inscripción sin cuenta y su formulario, el enlace privado, la lista de espera, las actividades que se repiten y «Mis actividades».
- Todas las direcciones actuales: los enlaces y QR ya repartidos seguirán funcionando.
- Los filtros, que ya viven en la dirección y servirán igual para el mapa y la lista.
- Los cuatro roles, los correos, las descargas, las copias de seguridad y la demo.
- Los siete deportes y las actividades que ya existen.

## 3. Qué cambia

| Pieza | Cambio |
|---|---|
| Portada, cabecera y buscador | Nuevos: el escenario, con la interfaz encima |
| Página de actividad | El mismo contenido, también como ficha sobre el mapa. La página se mantiene para compartir |
| Formulario de inscripción y confirmación | El mismo funcionamiento, con otro aspecto |
| Colores, tipografía y logotipo | Los de la referencia: azul noche, verde menta, crema y títulos en cursiva |
| Deportes e instalaciones del panel | Ampliados, con colocación visual en el mapa |
| Resto del panel | Nueva identidad. Se mantiene claro en tablas y formularios: ahí importa leer bien |
| Estadísticas | Rediseño con los mismos datos reales |

## 4. Arquitectura visual

De abajo arriba:

1. **Fotografía.** Solo se carga el ambiente que toca y en el tamaño de esa pantalla. Los otros dos, después y solo si se necesitan.
2. **Degradados** hechos en el navegador, para que los textos se lean. No van pintados en la foto.
3. **Marcadores.** Botones reales, accesibles con teclado. No crecen con el zoom.
4. **Interfaz:** cabecera, centro, deportes, ambiente, zoom y Mapa o Lista.
5. **Ficha:** panel lateral en ordenador y tableta horizontal; hoja inferior en móvil y tableta vertical. La cámara se desplaza para que la instalación quede visible.

**Coordenadas.** Cada marcador guarda dos números entre 0 y 1: su posición sobre la fotografía completa. Foto y marcadores usan el mismo cálculo, así que no se separan al recortar, acercar o girar el móvil.

**Ambiente.** La salida y la puesta del sol se calculan en el navegador para Madrid y la fecha, sin servicios externos. Se usa la hora de Madrid, que es donde están los centros. El atardecer abarca desde una hora antes de ponerse el sol hasta media hora después. El amanecer usa la misma luz. La elección manual se recuerda en ese navegador hasta volver a «Automático».

**Móvil.** La foto ocupa toda la altura y se recorre con el dedo. Al tocar un deporte, la cámara va a su instalación. Una pantalla vertical solo ve cerca de un tercio de la foto: por eso la escena debe entenderse también por partes.

**Accesibilidad.** La lista contiene todo lo que hay en el mapa y funciona sin JavaScript. Si alguien ha pedido menos movimiento en su dispositivo, los cambios son inmediatos.

## 5. Cómo se construye el entorno

- Componentes nuevos: escenario, marcador, ficha, ambiente y controles. Los datos llegan del servidor como ahora.
- Lo abierto queda en la dirección (`/?instalacion=…`, `/?actividad=…`): el botón Atrás cierra la ficha y se puede compartir.
- Zoom con botones, rueda, dos dedos y teclado. El límite depende de la resolución de la foto, para que nunca se vea borrosa.
- Sin dependencias nuevas: `sharp`, que ya está, crea las versiones AVIF y WebP.

**Three.js o similares: no.** Obligarían a modelar el complejo y empeorarían el fotorrealismo, la batería y la carga. Separar la foto en capas para dar algo de profundidad queda como mejora posterior, solo si aporta.

**Cómo ha quedado en I5:**

- La portada es el mapa. La lista (`/?vista=lista`) conserva el buscador, los filtros, la destacada, los avisos y «Cómo funciona», y añade las instalaciones. Un enlace antiguo con filtros sigue llevando a la lista.
- La foto ligera es WebP de 1600 píxeles; la completa y las de cerca, AVIF. Solo se descarga la luz que se ve, y las otras al cambiarla. Con el ahorro de datos activado se queda en la ligera.
- La ficha de la instalación ya existe en su versión sencilla: datos, horario, cierre (sin el motivo), «Cómo llegar» y próximas actividades, que abren su página de siempre. Las fotos de la instalación, la actividad y la inscripción sobre el mapa son la I6.
- La web pública lee las instalaciones con `get_public_places()`: solo las activas, colocadas y de centros activos.
- La luz elegida se guarda en el navegador, no en una cookie.

**Cómo ha quedado en I6:**

- La actividad se abre en la misma ficha (`/?actividad=…`) y el formulario es su segundo paso (`&paso=inscripcion`). Atrás deshace paso a paso, el enlace se puede compartir y todo funciona sin JavaScript.
- La página `/eventos/[id]` sigue igual. Las dos usan el mismo código (`lib/activity.ts` y `components/activity-form.tsx`), así que no pueden decir cosas distintas.
- Al pulsar una actividad, el mapa pide solo sus datos (`/eventos/[id]/ficha`), siempre actuales y sin guardarse. Si no hay conexión, se explica y se puede reintentar.
- Con el formulario a medias, tocar el mapa o pulsar Escape no cierra la ficha, y volver a mirar los detalles no borra lo escrito.
- Una actividad sin instalación en el mapa también se abre, con la vista general detrás.
- Las fotos de una instalación son públicas solo mientras se ve en el mapa (migración `20270105000000_public_place_photos.sql`).

**Cómo ha quedado en I7:**

- Inicio abre con la foto del complejo, con la luz de la hora real. Cada instalación colocada lleva su hora y sus plazas de hoy; si no hay ninguna colocada, se ve la foto sin marcadores. No hay textos ni cifras de ejemplo.
- El menú conserva todas las opciones, en grupos, con «Crear evento» arriba. En el móvil sigue mostrando solo los iconos. Cada rol ve lo suyo.
- Inscritos, opiniones y cartel llevan la foto de la instalación de la actividad o, si no tiene, la del complejo. En el móvil, «Escanear QR» queda fijo abajo.
- Estadísticas añade tres lecturas con datos reales: cuándo viene más gente, asistencia por deporte y cada mes frente al periodo anterior.
- Calendario y Eventos usan el color de cada deporte. Las tablas y los formularios siguen en blanco.
- No ha hecho falta cambiar la base de datos.

**Cómo ha quedado en I8** (02/01/2027, con la aplicación compilada):

| Primera visita en un móvil (4G, 8 Mb/s, procesador cuatro veces más lento) | Peso | Lo principal se ve en |
|---|---|---|
| Mapa | 1,3 MB, casi todo la foto completa, que llega después de la ligera | 1,3 s |
| Actividad en el mapa | 1,5 MB | 1,3 s |
| Lista | 0,6 MB | 1,5 s |
| Inicio del panel | 0,6 MB | 1,4 s |
| Estadísticas y calendario | 0,3 MB | 0,9 s |

- Nada se mueve mientras carga. Con el ahorro de datos del móvil activado, el mapa se queda con la foto ligera.
- El contraste se mide sobre la imagen real, texto a texto, en todas las pantallas; el mapa, las fichas e Inicio, con las tres luces. Todo llega al nivel AA.
- Con el teclado siempre se ve dónde se está. Todas las pantallas caben a 320 px.
- Se ha corregido lo que no cumplía: «Saltar al contenido», foco en las ventanas, campos tapados por las barras fijas, títulos de las fichas del mapa, páginas no encontradas, enlaces pequeños y fotos de las tarjetas, más ligeras en el móvil.

## 6. Los tres deportes iniciales

| Deporte | Lugar en la escena | Posición orientativa (x, y) |
|---|---|---|
| Pádel | Zona intermedia, dos pistas de cristal | 0,47 · 0,34 |
| Fútbol 7 | Al fondo a la derecha | 0,85 · 0,34 |
| Vóley playa | En primer plano, donde hoy está el baloncesto | 0,61 · 0,65 |

Pádel y Fútbol ya existen. «Vóley playa» se añade como deporte nuevo, sin tocar «Voleibol». Los demás siguen disponibles: sus actividades salen en la lista y, cuando tengan instalación colocada, también en el mapa.

## 7. Preparado para crecer

Cambios previstos en la base de datos, todos añadidos:

| Tabla | Añade |
|---|---|
| `sports` | Descripción, icono, color, foto y tipo de instalación |
| `scenes` (nueva) | Nombre, medidas y las tres imágenes de cada escenario. Un centro puede tener el suyo o usar el común |
| `places` | Deporte principal, descripción, escenario y posición |
| `place_hours` y `place_photos` (nuevas) | Horario por día y fotos |

**Cómo ha quedado en I4:** sin la tabla `scenes`. Como hay una sola foto para todos los centros, habría estado vacía de sentido; si algún día hay varias, se añade sin tocar lo demás. El encuadre guarda centro y ancho, y el alto va en proporción. Colocar una instalación en la foto es opcional: un aula puede no estar en ella.

Para añadir un deporte: se crea, se elige icono y color de un catálogo, se crea su instalación, se pulsa su sitio en la foto y se guarda. El marcador, el filtro y la ficha aparecen solos, sin programar.

**Límite importante:** el marcador es automático, pero **la pista no se dibuja sola en la fotografía**. Si se añade baloncesto y no hay pista de baloncesto en la escena, el marcador señalará otra cosa. Para verla hará falta una nueva versión de las tres imágenes. El sistema permitirá sustituirlas conservando los marcadores.

## 8. Recursos visuales: la escena maestra

### Qué se necesita

| Recurso | Requisito |
|---|---|
| Tres imágenes: día, atardecer y noche | Misma cámara, arquitectura, pistas, árboles, coches y personas |
| Tamaño | Ideal, 3840 × 2400 o más. Mínimo, 2560 × 1600, con poco zoom |
| Formato | PNG o JPG de máxima calidad, horizontal 16:10 |
| Limpieza | Sin textos, logotipos, botones, marcadores ni zonas oscurecidas |
| Una foto cercana por deporte | Para las fichas; puede llegar después |

Claude Code no genera fotografías. Hay que crearlas con la herramienta con la que se hizo la referencia u otra similar, y revisar que sus condiciones permitan este uso. Después se encarga de comprobar que coinciden, corregir desviaciones pequeñas, crear las versiones para web y situar los marcadores.

### Estado (01/01/2027)

Recibidas las versiones de atardecer, noche y día con pádel, fútbol 7 y vóley playa, sin interfaz. Superpuestas, coinciden: la diferencia medida es de unos 2 píxeles. El atardecer definitivo es el dorado, la tercera versión. Hay una [propuesta visual navegable](https://claude.ai/artifact/5Vgjb11DqtuJPbD2JvFzYT) (privada) con el mapa, las fichas, la inscripción, el móvil y la gestión de deportes e instalaciones. Todo aprobado el 01/01/2027. Las imágenes están en `.local/escena/`, fuera del repositorio. Las instrucciones de abajo son las iniciales; al final la imagen de partida fue el atardecer.

**Cambios pedidos tras ver la propuesta (01/01/2027), ya en la maqueta:**

- Al entrar se ve la foto entera, con el cielo y las torres. Si sobra pantalla, la foto se funde con el fondo.
- Elegir un deporte lleva la cámara a su pista hasta que llena el espacio libre. Cada instalación guarda su encuadre: centro, ancho y alto.
- La ficha va a la izquierda en ordenador, porque las pistas están en el centro y a la derecha.
- La luz cambia poco a poco, y del día a la noche se pasa siempre por el atardecer.
- Las imágenes se alinean por zonas y se sirven a 3164 × 1976. Cada pista tiene además su versión de cerca, de 2152 a 2800 píxeles de ancho, que se descarga solo al visitarla.
- Ampliación con Real-ESRGAN v0.2.5.0, autorizada por el usuario y ejecutada en su ordenador. Se mezcla con la foto original para que los árboles no parezcan pintados. No forma parte de la aplicación.

### Orden de trabajo

1. Crear **solo la de noche**, con la referencia adjunta y la instrucción A.
2. Revisarla y aprobarla. Todo lo demás parte de ella.
3. Con la imagen aprobada adjunta, crear el día (B) y el atardecer (C), cada uno en una conversación nueva.
4. Ampliarlas si no llegan al tamaño, las tres con el mismo método.

### Instrucción A: noche, escena maestra

```
Edita la imagen adjunta. Conserva exactamente la cámara de dron, la perspectiva elevada y diagonal, la composición, los edificios de ladrillo rojizo, los pinos, las calles, los coches y las Cuatro Torres de Madrid en el horizonte.

1. Elimina toda la interfaz: logotipo, menú, título, selector, etiquetas, líneas, tarjeta y botones. Reconstruye de forma natural lo que hay detrás.
2. Elimina el degradado oscuro del lado izquierdo: debe verse la calle, los edificios y los árboles con la misma luz que el resto.
3. Sustituye la pista de baloncesto del primer plano por dos pistas de vóley playa reales: arena clara con huellas, red, postes, líneas de cinta azul y borde de hormigón. Conserva el vallado, las gradas y los focos. Quita las canastas.
4. Mantén las dos pistas de pádel azules con paredes de cristal y el campo de fútbol 7 de césped.
5. Noche: cielo azul marino, focos encendidos, ventanas y farolas iluminadas. Las tres instalaciones deben verse con claridad.

Fotografía aérea realista, nítida en toda la escena, con materiales y sombras creíbles. Pocas personas, sin rostros reconocibles. Sin textos, marcas, logotipos ni marcas de agua. Formato horizontal 16:10 y la máxima resolución posible.
```

### Instrucción B: día

```
Cambia únicamente la iluminación de la imagen adjunta a un día despejado, hacia las doce. No muevas, añadas ni quites nada: misma cámara, encuadre, edificios, árboles, pistas, coches y personas, en el mismo lugar exacto.

Cielo azul natural con alguna nube, luz solar realista, sombras definidas y colores naturales. Focos, farolas y ventanas apagados. Suelo seco. Fotografía aérea realista, sin textos ni logotipos, con el mismo formato y resolución.
```

### Instrucción C: atardecer

```
Cambia únicamente la iluminación de la imagen adjunta a la hora dorada en Madrid, con el sol muy bajo. No muevas, añadas ni quites nada: misma cámara, encuadre, edificios, árboles, pistas, coches y personas, en el mismo lugar exacto.

Cielo dorado y anaranjado, sombras largas, reflejos cálidos en ladrillo y cristal. Farolas, focos y algunas ventanas empiezan a encenderse. Fotografía aérea realista, sin textos ni logotipos, con el mismo formato y resolución.
```

### Qué se revisa antes de aprobar

- Las Cuatro Torres se reconocen y los edificios parecen de Madrid.
- Las redes, líneas, porterías y paredes de cristal son correctas.
- No hay personas, coches ni árboles deformes al ampliar.
- El lado izquierdo no está oscurecido y no quedan restos de la interfaz.
- Cada instalación tiene aire alrededor y se entiende también en un recorte vertical.
- En las tres imágenes todo está en el mismo sitio.

## 9. Fases

Cada una termina con pruebas, revisión en móvil, tableta y ordenador, y aprobación.

| Fase | Contenido | Depende de |
|---|---|---|
| I1 · Diagnóstico | Este documento | — |
| I2 · Escena maestra | Noche; después, día y atardecer | Las imágenes |
| I3 · Sistema visual | Propuesta de pantallas sobre la escena real: navegación, marcadores, fichas, lista, móvil y panel | I2, al menos la noche |
| I4 · Datos | Deportes, instalaciones, horarios, fotos y posición; gestión y colocación en el panel | I1. Puede avanzar durante I2 |
| I5 · Mapa | Escenario, marcadores, filtros, zoom, ambiente y vista de lista | I3 e I4 |
| I6 · Fichas e inscripción | Instalación, actividad, inscripción y confirmación sin salir del mapa | I5 |
| I7 · Panel | Identidad nueva y estadísticas. [Propuesta visual](https://claude.ai/artifact/PuYie1dqd1UEBBVK2mD5Mq) del 01/01/2027, aprobada y programada | I3 |
| I8 · Revisión final | Rendimiento, accesibilidad, demo y documentos. Hecha el 02/01/2027 | Todo |

El bloque 13 y la publicación real (bloque 8) quedan después. Nada de este plan tiene coste obligatorio.

## 10. Riesgos y cómo se previenen

| Riesgo | Prevención |
|---|---|
| Las tres imágenes no coinciden y el cambio de luz se ve doble | Comprobarlo antes de aceptarlas, corregir lo pequeño y repetir lo grande |
| La foto pierde detalle al acercarse | Límite de zoom según su resolución |
| Carga lenta en móvil | Un solo ambiente, tamaño por pantalla y versión ligera mientras llega |
| La interfaz no se lee sobre el día | Revisar el contraste en los tres ambientes |
| El complejo parece un lugar real | Indicar que es una recreación. «Cómo llegar» usa siempre la dirección verdadera |
| El borrado de fotos sin uso elimina las de deportes e instalaciones | Hoy solo mira las actividades: se amplía en la misma migración, con pruebas |
| Muchos marcadores juntos | Agrupar los cercanos y separarlos al acercarse |
| Se rompe algo que funciona | Migraciones que solo añaden, ensayo con una copia de los datos y todas las pruebas en cada fase |
| La demo y el repositorio pesan más | Publicar solo las versiones web; los originales se guardan aparte |

## Decisiones que propongo

1. **Participantes:** la ficha enseña cuántas personas hay, no quiénes. Publicar nombres revelaría datos personales.
2. **Quién organiza:** se muestra el centro y el contacto, como ahora, no el nombre de una persona.
3. **Horario:** es informativo. Crear una actividad fuera de él avisa, pero no lo impide.
4. **Logotipo:** redibujar el de la referencia como archivo propio, tras comprobar que gusta en pequeño.
5. **Escenario:** uno común para todos los centros al principio. El selector de centro filtra sus instalaciones.
