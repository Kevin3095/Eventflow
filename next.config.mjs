/** @type {import('next').NextConfig} */
export default {
  // Las pruebas usan otra carpeta para poder ejecutarse con la aplicación abierta.
  distDir: process.env.NEXT_DIST_DIR ?? '.next',
  turbopack: { root: import.meta.dirname },
  devIndicators: false,
};
