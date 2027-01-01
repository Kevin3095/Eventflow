// npm run backup (o «Hacer copia.cmd»): guarda la base de datos y las fotos en un archivo cifrado con
// contraseña. Para recuperarlo: scripts/restore.mjs.
//
// El archivo es: marca, sal, vector, contenido cifrado con AES-256-GCM y sello. El contenido es una
// sucesión comprimida de piezas (tablas y fotos), cada una con su cabecera y su tamaño.
import { createCipheriv, createDecipheriv, randomBytes, scryptSync } from 'node:crypto';
import { createReadStream, createWriteStream } from 'node:fs';
import { appendFile, mkdir, open, readdir, readFile, rename, rm, stat } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createGunzip, createGzip } from 'node:zlib';
import pg from 'pg';
import { askPassword } from './ask-password.mjs';
import { startLocalPostgres } from './local-postgres.mjs';

export const MIN_PASSWORD = 12;
export const KEEP = 8;
export const backupsDir = () => process.env.BACKUP_DIR ?? join(homedir(), 'Copias de EventFlow');
const NAME = /^EventFlow \d{4}-\d{2}-\d{2} \d{2}\.\d{2}\.\d{2}\.copia$/;

const MARK = Buffer.from('EVENTFLOW-COPIA1');
const HEAD = MARK.length + 16 + 12;
const TAG = 16;
const deriveKey = (password, salt) => scryptSync(password.normalize('NFC'), salt, 32, { N: 2 ** 17, r: 8, p: 1, maxmem: 2 ** 28 });

// Las sesiones, los enlaces de acceso y los correos por salir no se copian: no deben revivir al recuperar.
const SKIP = ['accounts.sessions', 'accounts.invitations', 'accounts.attempts', 'private.emails', 'private.participant_links', 'private.participant_sessions'];

/** Tablas con datos, como «esquema.tabla». */
export async function dataTables(client) {
  const { rows } = await client.query(`select n.nspname || '.' || c.relname as name from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where c.relkind = 'r' and n.nspname in ('public', 'accounts', 'private') order by 1`);
  return rows.map((r) => r.name);
}

function* piece(header, body) {
  const head = Buffer.from(JSON.stringify({ ...header, size: body.length }));
  const length = Buffer.alloc(4);
  length.writeUInt32BE(head.length);
  yield length;
  yield head;
  yield body;
}

/** Las piezas de una copia. Falla al final si el archivo está dañado: no hay que fiarse de nada hasta terminar. */
export async function* readBackup(file, password) {
  const { size } = await stat(file);
  const handle = await open(file);
  const head = Buffer.alloc(HEAD), tag = Buffer.alloc(TAG);
  try {
    if (size <= HEAD + TAG) throw new Error('NOT_A_BACKUP');
    await handle.read(head, 0, HEAD, 0);
    await handle.read(tag, 0, TAG, size - TAG);
  } finally {
    await handle.close();
  }
  if (!head.subarray(0, MARK.length).equals(MARK)) throw new Error('NOT_A_BACKUP');
  const decipher = createDecipheriv('aes-256-gcm', deriveKey(password, head.subarray(MARK.length, MARK.length + 16)), head.subarray(MARK.length + 16));
  decipher.setAAD(head);
  decipher.setAuthTag(tag);
  const plain = createGunzip();
  const done = pipeline(createReadStream(file, { start: HEAD, end: size - TAG - 1 }), decipher, plain);
  done.catch(() => {}); // Se comprueba abajo.
  let buffer = Buffer.alloc(0), header = null;
  try {
    for await (const chunk of plain) {
      buffer = buffer.length ? Buffer.concat([buffer, chunk]) : chunk;
      for (;;) {
        if (!header) {
          if (buffer.length < 4) break;
          const length = buffer.readUInt32BE();
          if (length > 65536) throw new Error('BAD_PIECE');
          if (buffer.length < 4 + length) break;
          header = JSON.parse(buffer.subarray(4, 4 + length).toString());
          buffer = buffer.subarray(4 + length);
        }
        if (buffer.length < header.size) break;
        yield { ...header, body: buffer.subarray(0, header.size) };
        buffer = buffer.subarray(header.size);
        header = null;
      }
    }
    await done;
    if (header || buffer.length) throw new Error('INCOMPLETE');
  } catch (error) {
    throw new Error('BAD_PASSWORD_OR_FILE', { cause: error });
  }
}

/** Lee la copia entera y cuenta lo que hay. Lanza un error si la contraseña no es o el archivo está dañado. */
export async function checkBackup(file, password) {
  const found = { info: null, tables: 0, files: 0 };
  for await (const p of readBackup(file, password)) {
    if (p.type === 'info') found.info = JSON.parse(p.body.toString());
    else if (p.type === 'table') found.tables++;
    else found.files++;
  }
  if (!found.info || found.tables !== found.info.tables || found.files !== found.info.files) throw new Error('BAD_PASSWORD_OR_FILE');
  return found.info;
}

/** Hace una copia, la comprueba leyéndola entera, la anota y retira las más antiguas. */
export async function createBackup({ dbUrl, photosDir, dir, password, now = new Date() }) {
  if (password.length < MIN_PASSWORD) throw new Error('SHORT_PASSWORD');
  await mkdir(dir, { recursive: true });
  const stamp = new Date(now.getTime() - now.getTimezoneOffset() * 60_000).toISOString();
  const name = `EventFlow ${stamp.slice(0, 10)} ${stamp.slice(11, 19).replaceAll(':', '.')}.copia`;
  const file = join(dir, name), partial = `${file}.parcial`;
  const client = new pg.Client({ connectionString: dbUrl });
  await client.connect();
  try {
    // Una sola foto fija de todas las tablas, aunque alguien se apunte mientras tanto.
    await client.query('begin isolation level repeatable read read only');
    const tables = (await dataTables(client)).filter((t) => !SKIP.includes(t));
    if (!tables.includes('private.backups')) throw new Error('OLD_DATABASE');
    const migrations = (await client.query('select name from local_auth.applied_files order by applied_at, name')).rows.map((r) => r.name);
    const photos = (await client.query('select id from public.photos order by id')).rows.map((r) => r.id);
    const files = [];
    const missing = [];
    for (const id of photos) {
      const names = await readdir(join(photosDir, id)).catch(() => []);
      if (names.length === 0) missing.push(id);
      files.push(...names.map((n) => `${id}/${n}`));
    }
    const info = { createdAt: now.toISOString(), migrations, tables: tables.length, files: files.length, photos: photos.length - missing.length };

    async function* pieces() {
      yield* piece({ type: 'info' }, Buffer.from(JSON.stringify(info)));
      for (const table of tables) {
        // PostgreSQL escribe y lee el JSON: así no se pierde precisión en fechas ni números.
        const { rows } = await client.query(`select coalesce(jsonb_agg(to_jsonb(t)), '[]')::text as data from ${table} t`);
        yield* piece({ type: 'table', name: table }, Buffer.from(rows[0].data));
      }
      for (const path of files) yield* piece({ type: 'file', name: path }, await readFile(join(photosDir, path)));
    }
    const salt = randomBytes(16), iv = randomBytes(12);
    const head = Buffer.concat([MARK, salt, iv]);
    const cipher = createCipheriv('aes-256-gcm', deriveKey(password, salt), iv);
    cipher.setAAD(head);
    const out = createWriteStream(partial, { flags: 'wx' });
    out.write(head);
    await pipeline(Readable.from(pieces(), { objectMode: false }), createGzip(), cipher, out);
    await appendFile(partial, cipher.getAuthTag());
    await client.query('commit');

    await checkBackup(partial, password);
    await rename(partial, file);
    const { size } = await stat(file);
    await client.query('insert into private.backups (photos, bytes) values ($1, $2)', [info.photos, size]);
    // Solo se retiran copias hechas por este programa, y siempre después de tener la nueva.
    const old = (await readdir(dir)).filter((n) => NAME.test(n)).sort().slice(0, -KEEP);
    for (const n of old) await rm(join(dir, n));
    return { file, size, photos: info.photos, missing: missing.length, removed: old.length };
  } finally {
    await rm(partial, { force: true });
    await client.end();
  }
}

const MESSAGES = {
  SHORT_PASSWORD: `La contraseña debe tener ${MIN_PASSWORD} caracteres o más.`,
  OLD_DATABASE: 'Abre EventFlow una vez (npm run dev) para poner al día la base de datos y vuelve a intentarlo.',
  DIFFERENT: 'Las dos contraseñas no coinciden. No se ha hecho ninguna copia.',
};

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const local = join(fileURLToPath(new URL('..', import.meta.url)), '.local');
  let db;
  try {
    console.log('Copia de seguridad de EventFlow\n');
    console.log(`Elige una contraseña de ${MIN_PASSWORD} caracteres o más y apúntala: sin ella nadie, tampoco tú, podrá abrir la copia.\n`);
    const password = await askPassword('Contraseña: ');
    if (password.length < MIN_PASSWORD) throw new Error('SHORT_PASSWORD');
    if (password !== await askPassword('Repítela:   ')) throw new Error('DIFFERENT');
    console.log('\nCopiando…');
    db = await startLocalPostgres(local, 54329);
    const made = await createBackup({ dbUrl: db.adminUrl, photosDir: join(local, 'fotos'), dir: backupsDir(), password });
    console.log(`\nCopia hecha y comprobada:\n  ${made.file}\n  ${(made.size / 1024 ** 2).toFixed(1).replace('.', ',')} MB, con ${made.photos === 1 ? '1 foto' : `${made.photos} fotos`}.`);
    if (made.missing) console.log(`  Aviso: faltan los archivos de ${made.missing} foto(s) en este ordenador.`);
    if (made.removed) console.log(`  Se conservan las ${KEEP} más recientes.`);
    console.log('\nGuarda otra copia del archivo fuera de este ordenador, por ejemplo en un USB.');
  } catch (error) {
    console.error(`\n${MESSAGES[error.message] ?? `No se ha podido hacer la copia: ${error.message}`}`);
    process.exitCode = 1;
  } finally {
    if (db && !db.alreadyRunning) await db.stop();
  }
}
