# Demo de EventFlow

Versión para enseñar EventFlow sin instalar nada: <https://kevin3095.github.io/Eventflow/>. Todo es inventado y cada visita tiene sus propios datos, que no salen de su navegador.

No es una copia: usa las pantallas, las reglas y las migraciones de la aplicación (`app/`, `components/`, `lib/`, `supabase/`) sin modificarlas. Lo que necesita un servidor se sustituye al construirla:

| En la aplicación | En la demo |
|---|---|
| PostgreSQL | PostgreSQL dentro del navegador (PGlite), con copia en `localStorage` |
| Next.js en el servidor | `src/router.jsx` |
| Fotos y correos guardados | IndexedDB, porque no caben en `localStorage` |
| Sesiones en cookies | `localStorage` |
| Enlace por correo para «Mis actividades» | Un botón en la barra de la demo, o «Correos» |
| Correos enviados | No se envía ninguno: se ven en «Correos» |

Diferencias: los enlaces privados y los QR de las personas solo funcionan en el navegador donde se crearon, los enlaces cortos de Google Maps no se resuelven y no hay copias de seguridad. No sirve para datos reales.

## Usarla en este equipo

Dentro de `demo/`:

```
npm.cmd install
npm.cmd start
```

Abre <http://localhost:4173/Eventflow/>. Para recorrerla en un navegador: `npm.cmd run build` y `npm.cmd test`. Para comprobar la publicada, define antes `DEMO_URL`.

## Publicarla

Se publica sola con cada cambio en `main` que afecte a la aplicación (`.github/workflows/demo.yml`), si antes se construye y pasa la prueba. En GitHub, Settings → Pages → Source debe ser «GitHub Actions».

Las direcciones de cada actividad contestan con el código 404, porque Pages solo conoce las páginas fijas; aun así se abren bien.
