// PostgreSQL local, sin Docker ni instalación: usa los binarios de embedded-postgres.
// Solo escucha en 127.0.0.1.
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises';
import { arch, platform } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { hashPassword } from '../lib/password.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const os = platform() === 'win32' ? 'windows' : platform();
const { initdb, pg_ctl } = await import(`@embedded-postgres/${os}-${arch()}`);

// stdio "ignore": si PostgreSQL heredara la salida, el proceso no terminaría nunca en Windows.
const run = (file, args) => new Promise((resolve, reject) => {
  const child = spawn(file, args, { stdio: 'ignore', windowsHide: true });
  child.on('error', reject);
  child.on('close', resolve);
});

/** Arranca la base de datos guardada en `dir`, creándola si no existe. */
export async function startLocalPostgres(dir, port) {
  const data = join(dir, 'data');
  const log = join(dir, 'postgres.log');
  const passwordFile = join(dir, 'db-password');
  await mkdir(dir, { recursive: true });
  if (!existsSync(passwordFile)) await writeFile(passwordFile, randomBytes(24).toString('hex'));
  const password = (await readFile(passwordFile, 'utf8')).trim();

  if (!existsSync(join(data, 'PG_VERSION'))) {
    const code = await run(initdb, ['-D', data, '-U', 'postgres', '--auth=scram-sha-256',
      `--pwfile=${passwordFile}`, '--encoding=UTF8', '--locale=C']);
    if (code !== 0) throw new Error(`No se pudo crear la base de datos en ${data}.`);
  }

  const alreadyRunning = (await run(pg_ctl, ['status', '-D', data])) === 0;
  if (alreadyRunning) {
    port = Number((await readFile(join(data, 'postmaster.pid'), 'utf8')).split(/\r?\n/)[3]);
  } else {
    const code = await run(pg_ctl, ['start', '-w', '-t', '60', '-D', data, '-l', log, '-o', `-p ${port} -h 127.0.0.1`]);
    if (code !== 0) throw new Error(`No se pudo arrancar la base de datos (¿puerto ${port} ocupado?). Detalles en ${log}`);
  }

  return {
    alreadyRunning,
    password,
    adminUrl: `postgres://postgres:${password}@127.0.0.1:${port}/postgres`,
    appUrl: `postgres://eventflow_app:${password}@127.0.0.1:${port}/postgres`,
    stop: () => run(pg_ctl, ['stop', '-m', 'fast', '-w', '-D', data]),
  };
}

// `ssl` solo hace falta fuera de este ordenador (scripts/publish-db.mjs).
export async function withClient({ adminUrl, ssl }, fn) {
  const client = new pg.Client({ connectionString: adminUrl, ssl });
  await client.connect();
  try {
    return await fn(client);
  } finally {
    await client.end();
  }
}

/** Aplica lo que falte de supabase/, cada archivo entero o nada. */
export async function applyMigrations(client, names) {
  const migrations = (await readdir(join(root, 'supabase/migrations'))).filter((f) => f.endsWith('.sql')).sort();
  for (const name of [...migrations.map((f) => `migrations/${f}`), 'seed.sql'].filter((n) => !names || names.includes(n))) {
    const done = await client.query('select 1 from local_auth.applied_files where name = $1', [name]);
    if (done.rowCount) continue;
    try {
      await client.query('begin');
      if (!names || name !== 'seed.sql') await client.query(await readFile(join(root, 'supabase', name), 'utf8'));
      await client.query('insert into local_auth.applied_files (name) values ($1)', [name]);
      await client.query('commit');
    } catch (error) {
      await client.query('rollback');
      throw new Error(`Error al aplicar ${name}: ${error.message}`, { cause: error });
    }
  }
}

/**
 * Aplica las migraciones pendientes y, la primera vez, los datos ficticios.
 * Con `names`, solo esas migraciones, dando por puestos los datos: es para recuperar una copia.
 */
export async function prepareDatabase(db, names) {
  await withClient(db, async (client) => {
    await client.query(await readFile(join(root, 'scripts/local-setup.sql'), 'utf8'));
    await applyMigrations(client, names);
    await client.query(`alter role eventflow_app password ${client.escapeLiteral(db.password)}`);
  });
}

/** Anota lo que ocupan las fotos que se subieron antes de que se guardara ese dato. */
export const measurePhotos = (db, photosDir) => withClient(db, async (client) => {
  for (const { id } of (await client.query('select id from public.photos where bytes = 0')).rows) {
    const folder = join(photosDir, id);
    const sizes = await Promise.all((await readdir(folder).catch(() => [])).map(async (name) => (await stat(join(folder, name))).size));
    await client.query('update public.photos set bytes = $2 where id = $1', [id, sizes.reduce((a, b) => a + b, 0)]);
  }
});

export const hasOrganizers = (db) => withClient(db, async (client) =>
  (await client.query('select 1 from public.organizers limit 1')).rowCount > 0);

/**
 * Crea la administración general si aún no existe, o genera una contraseña nueva para una cuenta existente.
 * Los demás accesos se dan desde el panel. Con `changeEmail`, la administración general pasa a usar este correo.
 * Devuelve la contraseña generada.
 */
export async function saveOrganizer(db, email, fullName, changeEmail = false) {
  const password = randomBytes(9).toString('base64url');
  const hash = await hashPassword(password);
  await withClient(db, async (client) => {
    await client.query('begin');
    const find = async (sql, params) => (await client.query(sql, params)).rows[0]?.id;
    const adminId = await find(`select id from public.organizers where role = 'admin'`);
    let id = await find('select id from accounts.users where email = lower($1)', [email]);
    if (!id && adminId && !changeEmail) {
      throw new Error('Ya hay una administración general. Da acceso a otras personas desde el panel, en «Personas y accesos».\n'
        + 'Si lo que quieres es usar este correo para tu propia cuenta, repite el comando añadiendo --cambiar-correo al final.');
    }
    if (!id && adminId) {
      id = adminId;
      await client.query('update accounts.users set email = lower($2) where id = $1', [id, email]);
    }
    id ??= await find('insert into accounts.users (email) values (lower($1)) returning id', [email]);
    if (adminId) await client.query('update public.organizers set full_name = $2, active = true where id = $1', [id, fullName]);
    else {
      await client.query(`insert into public.organizers (id, full_name, organization_id, role)
        select $1, $2, id, 'admin' from public.organizations order by created_at limit 1`, [id, fullName]);
    }
    await client.query(`insert into accounts.credentials values ($1, $2)
      on conflict (user_id) do update set password_hash = excluded.password_hash`, [id, hash]);
    await client.query('delete from accounts.sessions where user_id = $1', [id]);
    await client.query('commit');
  });
  return password;
}

export const removeLocalPostgres = (dir) => rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
