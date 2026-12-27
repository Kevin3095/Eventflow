// npm run dev: arranca la base de datos local y la aplicación. Ctrl+C detiene ambas.
// npm run movil: lo mismo, y además se puede abrir desde otros aparatos de la misma wifi.
import { spawn } from 'node:child_process';
import { createSocket } from 'node:dgram';
import { connect } from 'node:net';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { hasOrganizers, measurePhotos, prepareDatabase, saveOrganizer, startLocalPostgres } from './local-postgres.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
let child;

/** Dirección de este equipo en su red. Se pregunta al sistema por dónde saldría, sin enviar nada. */
const lanAddress = () => new Promise((resolve) => {
  const socket = createSocket('udp4');
  const done = (address) => { socket.close(); resolve(address); };
  socket.on('error', () => done(null));
  socket.connect(9, '192.0.2.1', () => done(socket.address().address));
});
const lan = process.argv.includes('--movil') ? await lanAddress() : null;
if (process.argv.includes('--movil') && !lan) {
  console.error('Este equipo no está conectado a ninguna red. Conéctalo a la wifi y vuelve a intentarlo.');
  process.exit(1);
}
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
  if (lan) {
    console.log(`\n  En el móvil, con la misma wifi, abre:  http://${lan}:3000/panel/calendario`);
    console.log('  Mientras esté abierto, cualquiera de esta wifi puede ver la web. Úsalo solo en una red de confianza.\n');
  }
  child = spawn(process.execPath, [join(root, 'node_modules/next/dist/bin/next'), 'dev', '-H', lan ? '0.0.0.0' : 'localhost', '-p', '3000'], {
    cwd: root, stdio: 'inherit',
    env: { ...process.env, DATABASE_URL: db.appUrl, ...(lan && { LAN_HOST: lan }), PHOTOS_DIR: join(root, '.local/fotos'),
      // Los correos no se envían a nadie: se guardan aquí para poder verlos.
      MAIL_DIR: join(root, '.local/correos'), NEXT_TELEMETRY_DISABLED: '1' },
  });
  process.exitCode = await new Promise((resolve) => child.on('close', (code) => resolve(code ?? 0)));
} finally {
  await db.stop();
}
