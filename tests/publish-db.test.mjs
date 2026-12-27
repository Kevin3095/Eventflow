// Las migraciones deben poder aplicarse en Supabase, donde quien las ejecuta no es superusuario
// y las tablas de `auth` son de otro.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import pg from 'pg';
import { connection } from '../lib/database-url.mjs';
import { publishDatabase } from '../scripts/publish-db.mjs';
import { hasOrganizers, removeLocalPostgres, saveOrganizer, startLocalPostgres, withClient } from '../scripts/local-postgres.mjs';

let dir, server;
const open = {};

before(async () => {
  dir = await mkdtemp(join(tmpdir(), 'eventflow-nube-'));
  server = await startLocalPostgres(dir, 54986);
  await withClient(server, async (c) => {
    await c.query(await readFile(new URL('../scripts/local-setup.sql', import.meta.url), 'utf8'));
    await c.query(`create role gestor login password 'gestor' createrole createdb bypassrls;
      grant anon, authenticated, service_role to gestor with admin option;`);
    // Con y sin los permisos que Supabase daba antes por defecto en las tablas nuevas.
    for (const [name, defaults] of [['con_permisos', true], ['sin_permisos', false]]) {
      await c.query(`create database ${name}`);
      const url = new URL(server.adminUrl);
      url.pathname = `/${name}`;
      await withClient({ adminUrl: url.href }, async (d) => {
        await d.query(await readFile(new URL('../scripts/local-setup.sql', import.meta.url), 'utf8'));
        await d.query(`drop schema local_auth cascade; grant create on database ${name} to gestor; grant usage, create on schema public to gestor;
          grant usage on schema auth to gestor with grant option; grant select, references on auth.users to gestor with grant option;
          ${defaults ? `alter default privileges for role gestor in schema public grant all on tables to anon, authenticated, service_role;
          alter default privileges for role gestor in schema public grant execute on functions to anon, authenticated, service_role;` : ''}`);
      });
      url.username = 'gestor';
      url.password = 'gestor';
      open[name] = { adminUrl: url.href };
    }
  });
});
after(async () => { await server?.stop(); if (dir) await removeLocalPostgres(dir); });

for (const name of ['con_permisos', 'sin_permisos']) {
  test(`se prepara una base de datos como la de Supabase (${name.replace('_', ' ')})`, async () => {
    const db = open[name];
    const first = await publishDatabase(db, 'clave-de-la-app', { sample: true });
    assert.equal(first.events, 3);
    assert.deepEqual(await publishDatabase(db, 'clave-de-la-app', { sample: true }), first); // Repetible.
    await saveOrganizer(db, 'administracion@example.com', 'Administración Ficticia');
    assert.ok(await hasOrganizers(db));

    const url = new URL(db.adminUrl);
    url.username = 'eventflow_app';
    url.password = 'clave-de-la-app'; // La contraseña convertida sirve para entrar.
    const app = new pg.Client({ connectionString: url.href });
    await app.connect();
    try {
      const as = async (role, sub, sql, params) => {
        await app.query('begin');
        try {
          await app.query(`set local role ${role}`);
          await app.query("select set_config('request.jwt.claim.sub', $1, true)", [sub]);
          return (await app.query(sql, params)).rows;
        } finally { await app.query('commit'); }
      };
      const [event] = await as('anon', '', 'select id from public.get_public_events() where registration_deadline > now()');
      const [center] = await as('anon', '', 'select id from public.centers');
      await as('service_role', '', "select public.register_for_event($1, 'Persona', 'persona@example.com', $2)", [event.id, center.id]);
      const { rows: [user] } = await app.query('select id from accounts.users');
      assert.ok((await as('authenticated', user.id, 'select 1 from public.registrations')).length >= 5);
      assert.equal((await as('authenticated', user.id, 'select * from public.list_people()')).length, 1);
      await as('authenticated', user.id, 'select * from public.get_data_settings()');
      await as('authenticated', user.id, "select public.erase_person('persona@example.com')");
      await as('authenticated', user.id, `insert into public.events (center_id, name, category, location, contact, starts_at, ends_at, registration_deadline, capacity)
        values ($1, 'Nueva', 'otro', 'Sala', 'x', now() + interval '2 days', now() + interval '3 days', now(), 5)`, [center.id]);
      assert.equal((await app.query('select * from private.claim_emails(300)')).rows.length, 0);
      await app.query('select private.purge_old_data()');
      for (const role of ['anon', 'authenticated']) {
        for (const table of ['accounts.credentials', 'private.emails', 'local_auth.applied_files']) {
          await assert.rejects(as(role, '', `select * from ${table}`), /permission denied/, `${role} ${table}`);
        }
      }
      await assert.rejects(as('anon', '', 'select * from public.registrations'), /permission denied/);
    } finally {
      await app.end();
    }
  });
}

test('no se toca una base de datos que ya se usa para otra cosa', async () => {
  await withClient(server, async (c) => {
    await c.query('drop schema local_auth cascade; create table public.ajena (id int)');
  });
  await assert.rejects(publishDatabase(server, 'x', { sample: false }), /ya tiene tablas de otra cosa/);
});

test('fuera de este ordenador se exige una conexión comprobada', () => {
  assert.throws(() => connection('postgres://a:b@db.example.com/x'), /DATABASE_CA/);
  const { connectionString, ssl } = connection('postgres://a:b@db.example.com/x?sslmode=disable', Buffer.from('CERT').toString('base64'));
  assert.ok(!connectionString.includes('sslmode') && ssl.rejectUnauthorized && ssl.ca === 'CERT');
  assert.equal(connection('postgres://a:b@127.0.0.1/x').ssl, undefined);
});
