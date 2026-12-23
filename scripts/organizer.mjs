// npm run organizer -- correo "Nombre": crea un organizador o genera una contraseña nueva.
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { prepareDatabase, saveOrganizer, startLocalPostgres } from './local-postgres.mjs';

const [email, name] = process.argv.slice(2).map((v) => v.trim());
if (!email || !/^[^\s@]+@[^\s@]+$/.test(email) || !name) {
  console.error('Uso: npm run organizer -- correo@example.com "Nombre y apellidos"');
  process.exit(1);
}
const db = await startLocalPostgres(join(fileURLToPath(new URL('..', import.meta.url)), '.local'), 54329);
try {
  await prepareDatabase(db);
  const password = await saveOrganizer(db, email, name);
  console.log(`Acceso listo.\n  Correo:     ${email.toLowerCase()}\n  Contraseña: ${password}`);
} finally {
  if (!db.alreadyRunning) await db.stop();
}
