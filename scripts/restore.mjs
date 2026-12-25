// npm run restore -- "archivo.copia" ["carpeta nueva"]: recupera una copia en una carpeta NUEVA.
// Nunca toca la base de datos que se está usando.
import { existsSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import pg from 'pg';
import { askPassword } from './ask-password.mjs';
import { checkBackup, dataTables, readBackup } from './backup.mjs';
import { prepareDatabase, removeLocalPostgres, startLocalPostgres } from './local-postgres.mjs';

const PHOTO = /^[0-9a-f-]{36}\/[\w.-]+$/;

/** Devuelve lo recuperado. Si algo falla, no deja la carpeta a medias. */
export async function restoreBackup({ file, password, dir, port }) {
  if (existsSync(dir)) throw new Error('FOLDER_EXISTS');
  const info = await checkBackup(file, password); // Entera, antes de empezar.
  let db, client;
  try {
    db = await startLocalPostgres(dir, port);
    // Las tablas, tal como eran al hacer la copia; después, los cambios posteriores.
    await prepareDatabase(db, info.migrations);
    client = new pg.Client({ connectionString: db.adminUrl });
    await client.connect();
    await client.query('begin');
    await client.query(`set local session_replication_role = replica`); // Los datos ya eran coherentes: sin avisos ni correos.
    await client.query(`truncate ${(await dataTables(client)).join(', ')}`);
    for await (const p of readBackup(file, password)) {
      if (p.type === 'table') {
        if (!/^\w+\.\w+$/.test(p.name)) throw new Error('BAD_PASSWORD_OR_FILE');
        await client.query(`insert into ${p.name} overriding system value select * from jsonb_populate_recordset(null::${p.name}, $1::jsonb)`, [p.body.toString()]);
      } else if (p.type === 'file') {
        if (!PHOTO.test(p.name)) throw new Error('BAD_PASSWORD_OR_FILE');
        const target = join(dir, 'fotos', p.name);
        await mkdir(dirname(target), { recursive: true });
        await writeFile(target, p.body);
      }
    }
    // Los contadores deben seguir por donde iban.
    const { rows } = await client.query(`select table_schema || '.' || table_name as name, column_name as col from information_schema.columns
      where is_identity = 'YES' and table_schema in ('public', 'accounts', 'private')`);
    for (const { name, col } of rows) {
      await client.query(`select setval(pg_get_serial_sequence($1, $2), greatest(coalesce((select max(${col}) from ${name}), 0), 1),
        exists (select 1 from ${name}))`, [name, col]);
    }
    await client.query('commit');
    await prepareDatabase(db);
    const count = async (table) => (await client.query(`select count(*)::int as n from ${table}`)).rows[0].n;
    return { createdAt: info.createdAt, events: await count('public.events'), registrations: await count('public.registrations'), photos: info.photos };
  } catch (error) {
    await client?.end().catch(() => {});
    client = null;
    await db?.stop();
    db = null;
    await removeLocalPostgres(dir); // La ha creado este mismo programa.
    throw error;
  } finally {
    await client?.end();
    await db?.stop();
  }
}

const MESSAGES = {
  FOLDER_EXISTS: 'Esa carpeta ya existe. Elige otra: no se sobrescribe nada.',
  NOT_A_BACKUP: 'Ese archivo no es una copia de EventFlow.',
  BAD_PASSWORD_OR_FILE: 'La contraseña no es correcta o el archivo está dañado. No se ha recuperado nada.',
  ENOENT: 'No encuentro ese archivo.',
};

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const [file, folder] = process.argv.slice(2);
  const root = fileURLToPath(new URL('..', import.meta.url));
  const dir = resolve(folder ?? join(root, '.local-recuperada'));
  if (!file) {
    console.error('Uso: npm run restore -- "C:\\ruta\\EventFlow 2026-01-31 10.00.00.copia"');
    process.exit(1);
  }
  try {
    if (existsSync(dir)) throw new Error('FOLDER_EXISTS');
    const password = await askPassword('Contraseña de la copia: ');
    console.log('Recuperando…');
    const got = await restoreBackup({ file: resolve(file), password, dir, port: 54328 });
    console.log(`\nCopia del ${new Date(got.createdAt).toLocaleString('es-ES')} recuperada en:\n  ${dir}`);
    console.log(`  Actividades: ${got.events}. Inscripciones: ${got.registrations}. Fotos: ${got.photos}.`);
    console.log('\nLo que usas ahora no ha cambiado. Para usar la copia: cierra EventFlow, cambia el nombre de la carpeta');
    console.log('«.local» a «.local-anterior», llama «.local» a la recuperada y vuelve a abrir EventFlow.');
    console.log('Si después de esa fecha borraste los datos de alguien, tendrás que borrarlos otra vez.');
  } catch (error) {
    console.error(`\n${MESSAGES[error.message] ?? MESSAGES[error.code] ?? `No se ha podido recuperar: ${error.message}`}`);
    process.exitCode = 1;
  }
}
