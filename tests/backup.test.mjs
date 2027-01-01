// Copia de seguridad cifrada y recuperación completa en otra carpeta.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import pg from 'pg';
import { checkBackup, createBackup, dataTables } from '../scripts/backup.mjs';
import { restoreBackup } from '../scripts/restore.mjs';
import { measurePhotos, prepareDatabase, saveOrganizer, startLocalPostgres } from '../scripts/local-postgres.mjs';

const PASSWORD = 'contraseña de prueba ñ';
const PHOTO = '11111111-1111-4111-8111-111111111111';
const picture = Buffer.from(Array.from({ length: 300_000 }, (_, i) => (i * 7919) % 251));
let dir, db, client, copies, photosDir, made;
const backup = (extra = {}) => createBackup({ dbUrl: db.adminUrl, photosDir, dir: copies, password: PASSWORD, ...extra });
const count = async (c, table) => (await c.query(`select count(*)::int as n from ${table}`)).rows[0].n;

before(async () => {
  dir = await mkdtemp(join(tmpdir(), 'eventflow-copia-'));
  copies = join(dir, 'copias');
  photosDir = join(dir, 'fotos');
  db = await startLocalPostgres(join(dir, 'bd'), 54996);
  await prepareDatabase(db);
  await saveOrganizer(db, 'administracion@example.com', 'Administración Ficticia');
  client = new pg.Client({ connectionString: db.adminUrl });
  await client.connect();
  await mkdir(join(photosDir, PHOTO), { recursive: true });
  await writeFile(join(photosDir, PHOTO, 'original.jpeg'), picture);
  await writeFile(join(photosDir, PHOTO, '480.webp'), 'copia');
  await client.query(`insert into public.photos (id, organization_id, created_by, width, height) select $1, organization_id, id, 1600, 1000 from public.organizers limit 1`, [PHOTO]);
  await client.query(`insert into public.activity_log (organization_id, actor_id, action, place) select organization_id, id, 'created', 'Prueba' from public.organizers`);
  await client.query(`insert into accounts.sessions select 'huella', id, now() + interval '1 day' from accounts.users limit 1`);
  await client.query(`insert into private.participants (email, confirmed_at) values ('cuenta@example.com', now())`);
  await client.query(`insert into private.participant_sessions (session_hash, participant_id) select repeat('a', 64), id from private.participants`);
  await client.query(`insert into private.participant_links (link_hash, participant_id) select repeat('b', 64), id from private.participants`);
});
after(async () => {
  await client?.end();
  await db?.stop();
  if (dir) await rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
});

test('las fotos antiguas quedan medidas', async () => {
  await measurePhotos(db, photosDir);
  assert.equal(Number((await client.query('select bytes from public.photos')).rows[0].bytes), picture.length + 5);
});

test('la copia se cifra, se comprueba y queda anotada', async () => {
  await assert.rejects(backup({ password: 'corta' }), /SHORT_PASSWORD/);
  made = await backup();
  assert.equal(made.photos, 1);
  const bytes = await readFile(made.file);
  assert.ok(!bytes.includes('example.com') && !bytes.includes('organizers'));
  const { rows } = await client.query('select photos, bytes from private.backups');
  assert.deepEqual(rows.map((r) => [r.photos, Number(r.bytes)]), [[1, bytes.length]]);
  await assert.rejects(checkBackup(made.file, 'otra contraseña larga'), /BAD_PASSWORD_OR_FILE/);
});

test('se detecta un archivo dañado, cortado o que no es una copia', async () => {
  const bytes = await readFile(made.file);
  const bad = join(dir, 'mala.copia');
  for (const at of [30, 60, bytes.length >> 1, bytes.length - 3]) {
    const copy = Buffer.from(bytes);
    copy[at] ^= 1;
    await writeFile(bad, copy);
    await assert.rejects(checkBackup(bad, PASSWORD), /BAD_PASSWORD_OR_FILE/, `byte ${at}`);
  }
  await writeFile(bad, bytes.subarray(0, bytes.length - 100));
  await assert.rejects(checkBackup(bad, PASSWORD), /BAD_PASSWORD_OR_FILE/);
  await writeFile(bad, 'x'.repeat(500));
  await assert.rejects(checkBackup(bad, PASSWORD), /NOT_A_BACKUP/);
});

test('se recupera todo en una carpeta nueva, sin sesiones abiertas', async () => {
  const target = join(dir, 'recuperada');
  const got = await restoreBackup({ file: made.file, password: PASSWORD, dir: target, port: 54997 });
  assert.equal(got.photos, 1);
  assert.deepEqual(await readFile(join(target, 'fotos', PHOTO, 'original.jpeg')), picture);
  const other = await startLocalPostgres(target, 54997);
  const restored = new pg.Client({ connectionString: other.adminUrl });
  await restored.connect();
  try {
    const all = await dataTables(client);
    assert.deepEqual(await dataTables(restored), all);
    for (const table of all.filter((t) => !['accounts.sessions', 'private.backups', 'private.participant_sessions', 'private.participant_links'].includes(t))) {
      const sql = `select coalesce(jsonb_agg(to_jsonb(t) order by to_jsonb(t)::text), '[]')::text as data from ${table} t`;
      assert.equal((await restored.query(sql)).rows[0].data, (await client.query(sql)).rows[0].data, table);
    }
    assert.ok(await count(restored, 'public.registrations') > 0);
    assert.ok(await count(restored, 'accounts.credentials') > 0);
    for (const table of ['accounts.sessions', 'private.participant_sessions', 'private.participant_links']) assert.equal(await count(restored, table), 0, table);
    assert.equal(await count(restored, 'private.emails'), 0);
    // La copia recuperada funciona: se puede apuntar gente y los contadores siguen.
    const [{ id }] = (await restored.query(`select id from public.events where status = 'published' and registration_deadline > now() limit 1`)).rows;
    await restored.query(`select public.register_for_event($1, 'Persona Nueva', 'nueva@example.com', (select id from public.centers limit 1))`, [id]);
    await restored.query('insert into private.backups (photos, bytes) values (0, 0)');
    const app = new pg.Client({ connectionString: other.appUrl });
    await app.connect();
    await app.query('select private.photo_bytes()');
    await app.end();
  } finally {
    await restored.end();
    await other.stop();
  }
  await assert.rejects(restoreBackup({ file: made.file, password: PASSWORD, dir: target, port: 54997 }), /FOLDER_EXISTS/);
  const never = join(dir, 'nunca');
  await assert.rejects(restoreBackup({ file: made.file, password: 'otra contraseña larga', dir: never, port: 54997 }), /BAD_PASSWORD_OR_FILE/);
  assert.ok(!existsSync(never));
});

test('solo se guardan las 8 copias más recientes y no se toca nada más', async () => {
  await writeFile(join(copies, 'mis notas.txt'), 'importante');
  for (let i = 1; i <= 8; i++) await backup({ now: new Date(Date.now() + i * 60_000) });
  const files = await readdir(copies);
  assert.equal(files.filter((f) => f.endsWith('.copia')).length, 8);
  assert.ok(!files.some((f) => made.file.endsWith(f)));
  assert.ok(files.includes('mis notas.txt') && !files.some((f) => f.endsWith('.parcial')));
});
