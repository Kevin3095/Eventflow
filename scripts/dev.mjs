// npm run dev: arranca la base de datos local y la aplicación. Ctrl+C detiene ambas.
import { spawn } from 'node:child_process';
import { connect } from 'node:net';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { hasOrganizers, measurePhotos, prepareDatabase, saveOrganizer, startLocalPostgres } from './local-postgres.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
let child;
// Al pulsar Ctrl+C esperamos a que Next.js termine para cerrar bien la base de datos.
for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(signal, () => child?.kill());

// Antes de tocar la base de datos: si ya hay otra copia abierta, no hay que apagársela.
const portInUse = await new Promise((resolve) => {
  const socket = connect({ host: 'localhost', port: 3000 });
  socket.on('connect', () => { socket.destroy(); resolve(true); });
  socket.on('error', () => resolve(false));
});
if (portInUse) {
  console.error('El puerto 3000 ya está en uso. Si EventFlow ya está abierto, entra en http://localhost:3000');
  console.error('Si no, cierra el programa que lo usa y vuelve a intentarlo.');
  process.exit(1);
}
console.log('Arrancando la base de datos local…');
const db = await startLocalPostgres(join(root, '.local'), 54329);
try {
  await prepareDatabase(db);
  await measurePhotos(db, join(root, '.local/fotos'));
  if (!(await hasOrganizers(db))) {
    const email = 'organizador@example.com';
    const password = await saveOrganizer(db, email, 'Organizador de prueba');
    console.log(`\n  Cuenta de prueba creada. Apunta la contraseña: no se volverá a mostrar.`);
    console.log(`    Correo:     ${email}\n    Contraseña: ${password}\n`);
  }
  child = spawn(process.execPath, [join(root, 'node_modules/next/dist/bin/next'), 'dev', '-H', 'localhost', '-p', '3000'], {
    cwd: root, stdio: 'inherit',
    env: { ...process.env, DATABASE_URL: db.appUrl, PHOTOS_DIR: join(root, '.local/fotos'),
      // Los correos no se envían a nadie: se guardan aquí para poder verlos.
      MAIL_DIR: join(root, '.local/correos'), NEXT_TELEMETRY_DISABLED: '1' },
  });
  process.exitCode = await new Promise((resolve) => child.on('close', (code) => resolve(code ?? 0)));
} finally {
  await db.stop();
}
