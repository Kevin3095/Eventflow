// npm run organizer -- correo "Nombre": contraseña nueva para una cuenta.
// Con --cambiar-correo, la administración general pasa a usar ese correo.
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { prepareDatabase, saveOrganizer, startLocalPostgres } from './local-postgres.mjs';

const args = process.argv.slice(2).map((v) => v.trim());
const changeEmail = args.includes('--cambiar-correo');
const [email, name] = args.filter((v) => v !== '--cambiar-correo');
if (!email || !/^[^\s@]+@[^\s@]+$/.test(email) || !name) {
  console.error('Uso: npm run organizer -- correo@example.com "Nombre y apellidos"');
  process.exit(1);
}
const db = await startLocalPostgres(join(fileURLToPath(new URL('..', import.meta.url)), '.local'), 54329);
try {
  await prepareDatabase(db);
  const password = await saveOrganizer(db, email, name, changeEmail);
  console.log(`Acceso listo.\n  Correo:     ${email.toLowerCase()}\n  Contraseña: ${password}`);
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
} finally {
  if (!db.alreadyRunning) await db.stop();
}
