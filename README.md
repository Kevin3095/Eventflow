# EventFlow

Aplicación web para crear, publicar y analizar actividades. La definición funcional está en [docs/PRD.md](docs/PRD.md) y el progreso en [docs/SEGUIMIENTO.md](docs/SEGUIMIENTO.md).

**Estado:** fase 3. Funcionan el acceso de organizadores, la gestión de eventos y la zona pública con inscripción. De la fase 4 ya se pueden consultar los inscritos; falta cancelar inscripciones y registrar la asistencia.

Todo se ejecuta en este equipo: no necesita Docker, Supabase ni ninguna cuenta externa.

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

Se usa `npm.cmd` porque PowerShell puede bloquear `npm`.

### Crear un organizador o cambiar su contraseña

```
npm.cmd run organizer -- correo@example.com "Nombre y apellidos"
```

Genera una contraseña nueva y cierra las sesiones abiertas de esa cuenta.

## Datos

La base de datos está en `.local/`, que Git ignora. Se conserva entre reinicios. Para hacer una copia, detén la aplicación y copia esa carpeta. Si la borras, se pierden todos los datos y el siguiente arranque empieza de cero.

Usa solo datos ficticios. Antes de recoger datos reales hay que completar el aviso de privacidad de `components/registration-form.tsx` (responsable y plazo de conservación).

## Límite de intentos

Cada 10 minutos se admiten 30 inscripciones por dirección IP y, en el acceso de organizadores, 30 intentos por dirección y 10 por cuenta (`lib/rate-limit.ts`). El contador está en memoria: se reinicia con la aplicación y no se comparte entre servidores. Al publicarla, el proxy debe sobrescribir `X-Forwarded-For`; si no, el límite se puede eludir.

## Pruebas

```
npm.cmd run typecheck
npm.cmd test
```

Usan bases de datos temporales y no tocan `.local/`. Las de la aplicación recorren las pantallas con Microsoft Edge (Chrome fuera de Windows).

## Estructura

| Carpeta | Contenido |
|---|---|
| `app/`, `components/` | Pantallas |
| `lib/` | Acceso, consultas y conexión con la base de datos |
| `supabase/` | Esquema, permisos y datos ficticios |
| `scripts/` | Arranque local y cuentas de organizador |
| `tests/` | Pruebas |

El esquema es compatible con Supabase. Para pasar a la nube habrá que sustituir `lib/auth.ts` y revisar `lib/db.ts`; `scripts/local-setup.sql` es solo para local.
