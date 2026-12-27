/** @type {import('next').NextConfig} */
export default {
  // Las pruebas usan otra carpeta para poder ejecutarse con la aplicación abierta.
  distDir: process.env.NEXT_DIST_DIR ?? '.next',
  turbopack: { root: import.meta.dirname },
  // Solo con «npm run movil»: la dirección de este equipo en la wifi.
  allowedDevOrigins: process.env.LAN_HOST ? [process.env.LAN_HOST] : [],
  devIndicators: false,
  poweredByHeader: false,
  headers: async () => [{
    source: '/:path*',
    headers: [
      { key: 'X-Content-Type-Options', value: 'nosniff' },
      { key: 'X-Frame-Options', value: 'DENY' },
      // Los buscadores no deben mostrarla hasta la apertura.
      ...(process.env.SEARCHABLE === '1' ? [] : [{ key: 'X-Robots-Tag', value: 'noindex, nofollow' }]),
    ],
  }],
};
