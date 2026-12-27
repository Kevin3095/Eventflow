// npm run publish:db: prepara Supabase para EventFlow con las claves de .local/publicar/claves.env.
// Nunca escribe una clave en pantalla. Se puede repetir: solo hace lo que falte.
import { createHash, createHmac, pbkdf2Sync, randomBytes } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { connection } from '../lib/database-url.mjs';
import { applyMigrations, hasOrganizers, saveOrganizer, withClient } from './local-postgres.mjs';

const TEMPLATE = `# Claves para publicar EventFlow. Rellena lo que va detrás de cada "=" y guarda el archivo.
# Es privado: no lo envíes, no lo pegues en el chat y no lo subas a ningún sitio.

# Supabase > botón "Connect" > "Session pooler": la dirección que empieza por postgresql://
SUPABASE_CONEXION=
# La contraseña de la base de datos que elegiste al crear el proyecto
SUPABASE_CONTRASENA=
# Supabase > Project Settings > API Keys > clave secreta (empieza por sb_secret_)
SUPABASE_CLAVE_SECRETA=

# Brevo > SMTP y API > Claves API (empieza por xkeysib-)
BREVO_CLAVE=
# El correo que confirmaste en Brevo como remitente
BREVO_REMITENTE=

# Con qué correo y nombre entrarás tú en el panel publicado
ADMIN_CORREO=
ADMIN_NOMBRE=
`;

/** Contraseña ya convertida: así la original no puede quedar en los registros del servidor. */
export function scramVerifier(password) {
  const salt = randomBytes(16);
  const salted = pbkdf2Sync(password, salt, 4096, 32, 'sha256');
  const hmac = (text) => createHmac('sha256', salted).update(text).digest();
  const stored = createHash('sha256').update(hmac('Client Key')).digest('base64');
  return `SCRAM-SHA-256$4096:${salt.toString('base64')}$${stored}:${hmac('Server Key').toString('base64')}`;
}

/** Crea o pone al día las tablas. `db` lleva la dirección de administración. */
export const publishDatabase = (db, appPassword, { sample }) => withClient(db, async (client) => {
  const { rows: [found] } = await client.query(`select to_regclass('local_auth.applied_files') is not null as ours,
    exists (select from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r') as used`);
  if (found.used && !found.ours) throw new Error('Ese proyecto de Supabase ya tiene tablas de otra cosa. No se ha tocado nada: usa un proyecto nuevo.');
  await client.query(`create schema if not exists local_auth;
    create table if not exists local_auth.applied_files (name text primary key, applied_at timestamptz not null default now());
    alter table local_auth.applied_files enable row level security;`);
  const names = (await readdir(fileURLToPath(new URL('../supabase/migrations', import.meta.url)))).map((f) => `migrations/${f}`);
  await applyMigrations(client, names);
  if (sample) await applyMigrations(client);
  await client.query(`alter role eventflow_app password ${client.escapeLiteral(scramVerifier(appPassword))}`);
  const { rows: [now] } = await client.query(`select (select count(*)::int from public.events) as events, (select count(*)::int from local_auth.applied_files) as files`);
  return now;
});

async function photosBucket(url, key) {
  const headers = { apikey: key, ...(!key.startsWith('sb_') && { authorization: `Bearer ${key}` }), 'content-type': 'application/json' };
  const current = await fetch(`${url}/storage/v1/bucket/fotos`, { headers });
  if (current.ok) {
    if ((await current.json()).public) throw new Error('El almacén «fotos» es público. Hazlo privado en Supabase antes de seguir.');
    return;
  }
  const made = await fetch(`${url}/storage/v1/bucket`, { method: 'POST', headers, body: JSON.stringify({ id: 'fotos', name: 'fotos', public: false }) });
  if (!made.ok) throw new Error(`Supabase no ha aceptado la clave secreta para crear el almacén de fotos (${made.status}).`);
}

async function checkBrevo(key, sender) {
  const response = await fetch('https://api.brevo.com/v3/senders', { headers: { 'api-key': key, accept: 'application/json' } });
  if (!response.ok) throw new Error(`Brevo no ha aceptado la clave (${response.status}). Puede ser la clave o que Brevo bloquee direcciones desconocidas.`);
  const { senders = [] } = await response.json();
  if (!senders.some((s) => s.active && s.email.toLowerCase() === sender.toLowerCase())) throw new Error('El correo de BREVO_REMITENTE no está confirmado como remitente en Brevo.');
}

async function main() {
  const dir = join(fileURLToPath(new URL('..', import.meta.url)), '.local', 'publicar');
  const file = join(dir, 'claves.env');
  await mkdir(dir, { recursive: true });
  if (!existsSync(file)) {
    await writeFile(file, TEMPLATE);
    console.log(`He creado ${file}. Rellénalo y vuelve a ejecutar esta orden.`);
    return;
  }
  // Todo lo que va detrás del primer «=»: una contraseña puede llevar cualquier símbolo.
  const keys = Object.fromEntries((await readFile(file, 'utf8')).split(/\r?\n/).filter((l) => /^\w+=/.test(l))
    .map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1).trim()]));
  const empty = [...TEMPLATE.matchAll(/^(\w+)=$/gm)].map((m) => m[1]).filter((name) => !keys[name]);
  const crt = (await readdir(dir)).find((f) => /\.(crt|cer|pem)$/i.test(f));
  if (!crt) empty.push('el certificado de Supabase (archivo .crt en la misma carpeta)');
  if (empty.length) throw new Error(`Falta por completar:\n  - ${empty.join('\n  - ')}`);

  const ca = (await readFile(join(dir, crt))).toString('base64');
  const admin = new URL(keys.SUPABASE_CONEXION.replace(/:\[[^\]]*\]@/, ':x@'));
  const ref = admin.username.split('.')[1];
  if (!ref || !admin.hostname.endsWith('.pooler.supabase.com') || (admin.port || '5432') !== '5432') {
    throw new Error('SUPABASE_CONEXION no es la de «Session pooler»: debe llevar «pooler.supabase.com» y el puerto 5432.');
  }
  admin.password = encodeURIComponent(keys.SUPABASE_CONTRASENA);
  const { connectionString, ssl } = connection(admin.href, ca);
  const db = { adminUrl: connectionString, ssl };
  const url = `https://${ref}.supabase.co`;

  const passwordFile = join(dir, 'app-password');
  if (!existsSync(passwordFile)) await writeFile(passwordFile, randomBytes(32).toString('hex'), { flag: 'wx' });
  const appPassword = (await readFile(passwordFile, 'utf8')).trim();

  console.log(`Región: ${admin.hostname.split('.')[0].replace(/^aws-\d+-/, '')}`);
  const now = await publishDatabase(db, appPassword, { sample: process.argv.includes('--datos-inventados') });
  console.log(`Base de datos lista: ${now.files} archivos aplicados, ${now.events} actividades.`);
  if (!(await hasOrganizers(db))) {
    const password = await saveOrganizer(db, keys.ADMIN_CORREO, keys.ADMIN_NOMBRE);
    await writeFile(join(dir, 'acceso.txt'), `Panel publicado de EventFlow\nCorreo: ${keys.ADMIN_CORREO}\nContraseña: ${password}\n`);
    console.log('Tu cuenta está creada. La contraseña está en .local/publicar/acceso.txt');
  }
  await photosBucket(url, keys.SUPABASE_CLAVE_SECRETA);
  console.log('Almacén privado de fotos listo.');
  await checkBrevo(keys.BREVO_CLAVE, keys.BREVO_REMITENTE);
  console.log('Brevo acepta la clave y el remitente. No se ha enviado ningún correo.');

  const app = new URL(connectionString);
  app.username = `eventflow_app.${ref}`;
  app.password = appPassword;
  await withClient({ adminUrl: app.href, ssl }, (c) => c.query('begin; set local role anon; select * from public.get_public_events(); rollback'));
  await writeFile(join(dir, 'render.env'), Object.entries({
    DATABASE_URL: app.href, DATABASE_CA: ca, DATABASE_POOL: '5', SUPABASE_URL: url, SUPABASE_SERVICE_KEY: keys.SUPABASE_CLAVE_SECRETA,
    PHOTOS_LIMIT_MB: '900', BREVO_API_KEY: keys.BREVO_CLAVE, MAIL_FROM: keys.BREVO_REMITENTE,
  }).map(([k, v]) => `${k}=${v}\n`).join(''));
  console.log('La aplicación puede conectarse. Lo que hay que pegar en Render está en .local/publicar/render.env');
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  await main().catch((error) => { console.error(error.message); process.exitCode = 1; });
}
