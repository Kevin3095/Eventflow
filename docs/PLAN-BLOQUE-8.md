# Bloque 8 · Plan de publicación

Fecha: 25/12/2026. **Estado: aprobado el 25/12/2026.** No se ha creado ninguna cuenta, contratado nada ni publicado nada.
Las condiciones se consultaron el 25/12/2026 y pueden cambiar: se comprobarán otra vez al crear cada cuenta.

## 1. Recomendación

| Pieza | Servicio | Precio |
|---|---|---|
| Web | Render, plan gratuito, región de Fráncfort | 0 € |
| Base de datos y fotos | Supabase, plan gratuito, región de la UE (Fráncfort) | 0 € |
| Correo | Brevo, plan gratuito | 0 € |
| Dirección web | Subdominio gratuito de Render | 0 € |

**Publicar en dos pasos:** primero una prueba con datos inventados y pocas personas; después, si se aprueba, la apertura con datos reales.

**El límite principal de los 0 €:** en Render gratuito la web se duerme tras 15 minutos sin visitas y la siguiente persona espera alrededor de un minuto. Render desaconseja ese plan para uso real. Sirve para la prueba. Antes de abrir hay que elegir entre aceptar la espera, pagar 7 $ al mes o pasar a Netlify.

## 2. Alojamiento: comparación

| Opción | A favor | En contra |
|---|---|---|
| **Render gratuito** (recomendado para la prueba) | La aplicación funciona casi sin cambios. Fráncfort. Pasar a un plan de 7 $/mes quita la espera sin rehacer nada | Se duerme. 5 GB de tráfico al mes; sin tarjeta, al superarlos suspende el servicio hasta el mes siguiente. 512 MB de memoria y poca CPU |
| **Netlify gratuito** (alternativa a 0 €) | No indica que se duerma. Su blog dice que admite proyectos comerciales | En el plan gratuito no se puede elegir región: se ejecuta en EE. UU., lejos de la base de datos y con datos personales fuera de la UE. Máximo de unos 4,5 MB por foto subida, así que hay que rehacer la subida. 300 créditos al mes; al agotarse, la web se para |
| **Vercel gratuito** | El más directo para Next.js | Sus condiciones lo limitan a uso personal o no comercial. Las actividades de una empresa probablemente no encajan |
| **Cloudflare gratuito** | Admite Next.js 16 | 10 ms de CPU por petición. No consta que funcione `sharp`, que prepara las fotos |

Sin confirmar en las páginas de Render: que la región de Fráncfort se pueda elegir en el plan gratuito, que admita repositorios privados y que no pida tarjeta. Se comprobará al crear la cuenta; si pide tarjeta, se para y se consulta.

## 3. Límites de los otros servicios

**Supabase gratuito**
- 500 MB de base de datos, 1 GB de fotos y 5 GB de tráfico al mes.
- Se pausa tras una semana sin actividad suficiente. Avisa antes por correo y se puede recuperar durante un año.
- **No hace copias de seguridad.** Las haremos nosotros (apartado 6).
- En 1 GB caben unos 100 originales de 10 MB. El panel avisará del espacio usado y no dejará subir más al llenarse.
- El plan de pago cuesta desde 25 $ al mes e incluye copias diarias.

**Brevo gratuito**
- 300 correos al día. Brevo tiene que aprobar la cuenta antes de enviar.
- Sin dominio propio, cambia la dirección del remitente por una suya. Los correos salen con el nombre «EventFlow», pero parecen menos oficiales y pueden acabar en correo no deseado.
- Un dominio propio lo resuelve, pero se paga cada año.
- Resend se descarta: exige dominio propio y guarda los datos de la cuenta en EE. UU.

## 4. Cambios en la aplicación

| Cambio | Motivo |
|---|---|
| Cuentas del panel en tablas propias, no en las que gestiona Supabase | Se conserva el acceso actual, ya probado, y funciona igual aquí y publicado |
| Usuario de base de datos propio con los permisos mínimos y conexión cifrada | La aplicación no debe conectarse como administradora |
| Acceso directo de Supabase a las tablas desactivado | Solo se entra a los datos a través de EventFlow |
| Fotos en un almacén privado de Supabase; en este equipo siguen en carpeta | Render borra los archivos al reiniciarse |
| Límites de intentos guardados en la base de datos | Ahora se pierden al reiniciar |
| Lectura correcta de la dirección de quien visita detrás de Render | Si no, el límite se podría esquivar o afectar a todo el mundo |
| Correos en una cola, con reintentos | Si el correo falla, la inscripción sigue siendo válida |
| Claves solo en la configuración privada de cada servicio | Nunca en GitHub ni en el chat |
| Página de comprobación y registro de errores sin datos personales | Saber si algo falla |

La aplicación seguirá funcionando en este equipo como hasta ahora.

## 5. Correos que se enviarán

1. Inscripción confirmada, con el enlace privado.
2. Entrada en la lista de espera, con el enlace privado.
3. Plaza conseguida desde la lista de espera.
4. Plaza liberada.
5. Invitación para entrar en el panel.
6. Recuperar la contraseña del panel.

Sin publicidad ni seguimiento de aperturas, si el servicio permite desactivarlo. Los recordatorios y las plantillas editables quedan para el bloque 10. Antes de programarlos se presentará su diseño.

## 6. Copias de seguridad

- Una orden en este equipo descargará la base de datos y las fotos en un archivo cifrado con contraseña.
- No irán a GitHub, porque contienen datos personales.
- Propuesta: una copia por semana, y otra antes de cada cambio en la base de datos. El panel mostrará la fecha de la última.
- Se probará a restaurar una copia completa. Sin esa prueba, no se considera hecha.

## 7. Privacidad

Hace falta antes de recoger datos reales:

- **Responsable de los datos:** nombre de la organización y contacto. Lo decide la organización.
- **Conservación:** propuesta de borrar los datos de participantes 12 meses después de cada actividad, conservando solo las cifras, y el registro de actividad a los 12 meses.
- **Página de privacidad** con los servicios que tratan datos, y contratos de tratamiento de datos con cada uno.
- **Borrar o corregir** los datos de una persona desde el panel cuando lo pida.

Los textos serán un borrador: debe revisarlos quien lleve la privacidad en la organización.

## 8. Orden de trabajo

| Paso | Qué se hace | Quién |
|---|---|---|
| 8.1 ✔ | Diseño de correos, página de privacidad, recuperar contraseña y borrar datos | Claude propone, tú apruebas |
| 8.2 ✔ | Cambios del apartado 4, correos, borrado y copias, probados en este equipo sin cuentas externas | Claude |
| 8.3 | Crear las cuentas de Supabase, Render y Brevo y poner las claves, con una guía paso a paso | Tú |
| 8.4 | Publicar la prueba con datos inventados y avisar a los buscadores de que no la muestren | Claude, con tu permiso |
| 8.5 | Probar inscripción, fotos, permisos, correos y restauración; WhatsApp, mapas y calendario en un iPhone y un Android | Los dos |
| 8.6 | Decidir alojamiento definitivo y textos de privacidad | Tú y la organización |
| 8.7 | Abrir con datos reales | Solo con tu aprobación expresa |

Los pasos 8.1 y 8.2 no dependen de ninguna decisión externa. Si Render no sirve, casi todo ese trabajo vale también para otra opción.

## 9. Riesgos que se medirán en la prueba

- Preparar fotos grandes con 512 MB de memoria y poca CPU puede ser lento o fallar.
- La vista previa de WhatsApp puede no aparecer si la web está dormida.
- Cuánto tráfico gasta cada visita, para saber cuántas caben en 5 GB al mes.
- Correos que llegan a la carpeta de no deseados.

## 10. Coste si se quiere mejorar

Nada de esto se contratará sin autorización.

| Mejora | Coste |
|---|---|
| Web siempre despierta (Render) | 7 $/mes |
| Copias diarias y sin pausas (Supabase) | Desde 25 $/mes |
| Dominio propio | Pago anual; precio por consultar |

## 11. Decisiones necesarias

| Decisión | Quién | Cuándo |
|---|---|---|
| Aprobar este plan | Tú | Hecho |
| Permiso de la empresa para usar estos servicios con datos de participantes | Organización | Antes de 8.7 |
| Responsable de los datos y plazo de conservación | Organización | Antes de 8.7 |
| Espera de un minuto, 7 $/mes o Netlify | Tú | Paso 8.6 |
| Con o sin dominio propio | Tú | Paso 8.6 |

## Fuentes

- Render: [plan gratuito](https://render.com/docs/free), [precios](https://render.com/pricing), [regiones](https://render.com/docs/regions)
- Netlify: [créditos](https://docs.netlify.com/manage/accounts-and-billing/billing/billing-for-credit-based-plans/how-credits-work/), [funciones](https://docs.netlify.com/build/functions/optional-configuration/), [uso comercial](https://www.netlify.com/blog/introducing-netlify-free-plan/)
- Vercel: [condiciones](https://vercel.com/legal/terms)
- Cloudflare: [límites](https://developers.cloudflare.com/workers/platform/limits/), [Next.js](https://opennext.js.org/cloudflare)
- Supabase: [precios](https://supabase.com/pricing), [pausa](https://supabase.com/docs/guides/platform/free-project-pausing), [copias](https://supabase.com/docs/guides/platform/backups), [regiones](https://supabase.com/docs/guides/platform/regions)
- Brevo: [plan gratuito](https://www.brevo.com/free-smtp-server/), [remitentes gratuitos](https://help.brevo.com/hc/en-us/articles/4410613910418-Why-you-need-to-replace-your-free-email-address-with-a-professional-one). Datos tomados de los resultados de búsqueda: sus páginas no se pudieron leer enteras
- Resend: [dominios](https://resend.com/docs/dashboard/domains/introduction), [regiones](https://resend.com/docs/dashboard/domains/regions)
