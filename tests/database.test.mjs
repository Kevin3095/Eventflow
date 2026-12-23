// Pruebas de la base de datos contra un PostgreSQL real y temporal.
// scripts/local-setup.sql reproduce lo mínimo de Supabase; las migraciones son las reales.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import pg from 'pg';
import { prepareDatabase, removeLocalPostgres, startLocalPostgres } from '../scripts/local-postgres.mjs';

const ORGANIZER = '11111111-1111-4111-8111-111111111111';
const OUTSIDER = '22222222-2222-4222-8222-222222222222';
const INACTIVE = '33333333-3333-4333-8333-333333333333';
const CENTER = '00000000-0000-4000-8000-000000000001';

let server, pool, dir;

// Ejecuta fn con el rol indicado, igual que hace la API de Supabase.
async function as(role, userId, fn) {
  const client = await pool.connect();
  try {
    await client.query('begin');
    await client.query(`select set_config('request.jwt.claim.sub', $1, true)`, [userId ?? '']);
    await client.query(`set local role ${role}`);
    const result = await fn(client);
    await client.query('commit');
    return result;
  } catch (error) {
    await client.query('rollback');
    throw error;
  } finally {
    client.release();
  }
}
const organizer = (sql, params) => as('authenticated', ORGANIZER, (c) => c.query(sql, params));
const anon = (sql, params) => as('anon', null, (c) => c.query(sql, params));
const register = (eventId, email, name = 'Persona Ficticia', center = CENTER) =>
  as('service_role', null, async (c) =>
    (await c.query('select public.register_for_event($1,$2,$3,$4) as id', [eventId, name, email, center])).rows[0].id);

async function createEvent({ status = 'published', capacity = 10, start = '7 days', deadline = '5 days' } = {}) {
  const { rows } = await organizer(
    `insert into public.events (center_id, name, category, location, contact, starts_at, ends_at,
       registration_deadline, capacity, status)
     values ($1, 'Prueba', 'deporte', 'Sala', 'eventos@example.com', now() + $2::interval,
       now() + $2::interval + interval '1 hour', now() + $3::interval, $4, $5) returning id, created_by`,
    [CENTER, start, deadline, capacity, status]);
  assert.equal(rows[0].created_by, ORGANIZER);
  return rows[0].id;
}

// Adelanta el inicio del evento para poder registrar asistencia.
const startEvent = (id) => organizer(
  `update public.events set registration_deadline = now() - interval '2 hours',
     starts_at = now() - interval '1 hour', ends_at = now() + interval '1 hour' where id = $1`, [id]);

before(async () => {
  dir = await mkdtemp(join(tmpdir(), 'eventflow-pg-'));
  server = await startLocalPostgres(dir, 54987);
  await prepareDatabase(server);
  pool = new pg.Pool({ connectionString: server.adminUrl, max: 25 });
  await pool.query(await readFile(new URL('../supabase/seed.sql', import.meta.url), 'utf8')); // Debe poder repetirse.
  await pool.query(`insert into auth.users (id) values ('${ORGANIZER}'), ('${OUTSIDER}'), ('${INACTIVE}');
    insert into public.organizers (id, full_name, active) values
      ('${ORGANIZER}', 'Organizador Ficticio', true), ('${INACTIVE}', 'Inactivo Ficticio', false);`);
});

after(async () => {
  await pool?.end();
  await server?.stop();
  if (dir) await removeLocalPostgres(dir);
});

test('los datos de ejemplo se cargan sin duplicarse', async () => {
  const { rows } = await pool.query('select (select count(*)::int from public.events) e, (select count(*)::int from public.registrations) r');
  assert.deepEqual(rows[0], { e: 3, r: 4 });
});

test('20 inscripciones simultáneas para 1 plaza: solo entra una', async () => {
  const id = await createEvent({ capacity: 1 });
  const results = await Promise.allSettled(Array.from({ length: 20 }, (_, i) => register(id, `p${i}@example.com`)));
  assert.equal(results.filter((r) => r.status === 'fulfilled').length, 1);
  for (const r of results.filter((r) => r.status === 'rejected')) assert.match(r.reason.message, /EVENT_FULL/);
});

test('el mismo correo enviado a la vez solo se inscribe una vez', async () => {
  const id = await createEvent();
  const results = await Promise.allSettled(Array.from({ length: 10 }, () => register(id, 'ana@example.com')));
  assert.equal(results.filter((r) => r.status === 'fulfilled').length, 1);
});

test('mayúsculas y espacios no evitan la detección de duplicados', async () => {
  const id = await createEvent();
  await register(id, ' Ana@Example.com \n');
  await assert.rejects(register(id, 'ana@example.com'), /ALREADY_REGISTERED/);
});

test('cancelar libera la plaza y permite volver a inscribirse', async () => {
  const id = await createEvent({ capacity: 1 });
  const reg = await register(id, 'ana@example.com');
  await assert.rejects(register(id, 'luis@example.com'), /EVENT_FULL/);
  await organizer('select public.cancel_registration($1)', [reg]);
  await register(id, 'ana@example.com');
  await assert.rejects(organizer('select public.cancel_registration($1)', [reg]), /REGISTRATION_NOT_FOUND/);
});

test('el alta manual ignora el plazo, pero no el aforo ni los duplicados', async () => {
  const add = (id, email, name = 'Persona Ficticia', center = CENTER) =>
    organizer('select public.add_registration($1,$2,$3,$4)', [id, name, email, center]);
  const id = await createEvent({ capacity: 2, deadline: '-1 minute' });
  await assert.rejects(register(id, 'ana@example.com'), /REGISTRATION_CLOSED/);
  await add(id, ' ANA@example.com ');
  await assert.rejects(add(id, 'ana@example.com'), /ALREADY_REGISTERED/);
  await assert.rejects(add(id, 'sin-arroba'), /INVALID_DATA/);
  await assert.rejects(add(id, 'luis@example.com', 'Luis', OUTSIDER), /INVALID_CENTER/);
  await startEvent(id);
  // Una plaza libre y diez altas a la vez: solo entra una.
  const results = await Promise.allSettled(Array.from({ length: 10 }, (_, i) => add(id, `p${i}@example.com`)));
  assert.equal(results.filter((r) => r.status === 'fulfilled').length, 1);
  assert.ok(results.every((r) => r.status === 'fulfilled' || /EVENT_FULL/.test(r.reason.message)));
  await assert.rejects(add(await createEvent({ status: 'draft' }), 'a@example.com'), /EVENT_NOT_FOUND/);
  await organizer(`update public.events set status = 'cancelled' where id = $1`, [id]);
  await assert.rejects(add(id, 'otra@example.com'), /EVENT_CANCELLED/);
});

test('corregir datos cambia el nombre y el centro de una inscripción activa', async () => {
  const id = await createEvent();
  const reg = await register(id, 'ana@example.com');
  const update = (name, center) => organizer('select public.update_registration($1,$2,$3)', [reg, name, center]);
  const other = (await pool.query(`select id from public.centers where name = 'Alcobendas'`)).rows[0].id;
  await update(' Ana Corregida ', other);
  const row = async () => (await organizer('select full_name, email, work_center_id from public.registrations where id = $1', [reg])).rows[0];
  assert.deepEqual(await row(), { full_name: 'Ana Corregida', email: 'ana@example.com', work_center_id: other });
  await assert.rejects(update('  ', other), /INVALID_DATA/);
  await assert.rejects(update('Ana', OUTSIDER), /INVALID_CENTER/);
  // Un centro inactivo se puede conservar, pero no elegir.
  try {
    await pool.query('update public.centers set active = false where id = any($1)', [[other, CENTER]]);
    await update('Ana', other);
    await assert.rejects(update('Ana', CENTER), /INVALID_CENTER/);
  } finally {
    await pool.query('update public.centers set active = true where id = any($1)', [[other, CENTER]]);
  }
  await organizer('select public.cancel_registration($1)', [reg]);
  await assert.rejects(update('Ana', other), /REGISTRATION_NOT_FOUND/);
});

test('se rechazan borradores, cancelados, plazos vencidos y datos no válidos', async () => {
  await assert.rejects(register(await createEvent({ status: 'draft' }), 'a@example.com'), /EVENT_NOT_FOUND/);
  await assert.rejects(register(await createEvent({ deadline: '-1 minute' }), 'a@example.com'), /REGISTRATION_CLOSED/);
  const id = await createEvent();
  await assert.rejects(register(id, 'sin-arroba'), /INVALID_DATA/);
  await assert.rejects(register(id, 'a@example.com', '   '), /INVALID_DATA/);
  await assert.rejects(register(id, 'a@example.com', 'Ana', OUTSIDER), /INVALID_CENTER/);
  await organizer(`update public.events set status = 'cancelled' where id = $1`, [id]);
  await assert.rejects(register(id, 'a@example.com'), /EVENT_CANCELLED/);
});

test('reglas de estado, fechas y capacidad del evento', async () => {
  const id = await createEvent({ capacity: 3 });
  await register(id, 'a@example.com');
  await register(id, 'b@example.com');
  await assert.rejects(organizer('update public.events set capacity = 1 where id = $1', [id]), /CAPACITY_BELOW_REGISTRATIONS/);
  await organizer('update public.events set capacity = 2 where id = $1', [id]);
  await assert.rejects(organizer(`update public.events set status = 'draft' where id = $1`, [id]), /INVALID_STATUS_TRANSITION/);
  await organizer(`update public.events set status = 'cancelled' where id = $1`, [id]);
  await assert.rejects(organizer(`update public.events set status = 'published' where id = $1`, [id]), /INVALID_STATUS_TRANSITION/);
  await assert.rejects(createEvent({ deadline: '8 days' }), /events_deadline_before_start/);
  await assert.rejects(createEvent({ capacity: 0 }), /events_capacity_check/);
});

test('solo se eliminan borradores', async () => {
  const draft = await createEvent({ status: 'draft' });
  const published = await createEvent();
  assert.equal((await organizer('delete from public.events where id = $1', [draft])).rowCount, 1);
  assert.equal((await organizer('delete from public.events where id = $1', [published])).rowCount, 0);
});

test('asistencia: se registra tras el inicio, se corrige y el cálculo da 75 %', async () => {
  const id = await createEvent();
  const regs = [];
  for (let i = 0; i < 10; i++) regs.push(await register(id, `a${i}@example.com`));
  const mark = (reg, value) => organizer('select public.set_attendance($1,$2)', [reg, value]);
  const stats = async () => (await organizer('select * from public.event_stats where event_id = $1', [id])).rows[0];

  await assert.rejects(mark(regs[0], 'attended'), /EVENT_NOT_STARTED/);
  assert.equal((await stats()).attendance_pct, null);
  await startEvent(id);
  for (const r of regs.slice(0, 7)) await mark(r, 'attended');
  await mark(regs[7], 'absent');
  await mark(regs[6], 'absent'); // Corrección.
  const s = await stats();
  assert.deepEqual([s.registrations, s.attended, s.absent, s.pending, Number(s.attendance_pct)], [10, 6, 2, 2, 75]);
});

test('el público no accede a datos privados ni puede inscribir directamente', async () => {
  const draft = await createEvent({ status: 'draft' });
  for (const table of ['registrations', 'organizers', 'events', 'event_stats']) {
    await assert.rejects(anon(`select * from public.${table}`), /permission denied/);
  }
  await assert.rejects(anon('select public.register_for_event($1,$2,$3,$4)', [draft, 'A', 'a@example.com', CENTER]), /permission denied/);
  await assert.rejects(anon('select public.cancel_registration($1)', [draft]), /permission denied/);
  await assert.rejects(anon('select public.add_registration($1,$2,$3,$4)', [draft, 'A', 'a@example.com', CENTER]), /permission denied/);
  await assert.rejects(anon('select public.update_registration($1,$2,$3)', [draft, 'A', CENTER]), /permission denied/);
  await assert.rejects(anon(`insert into public.centers (name) values ('X')`), /permission denied/);

  const { rows } = await anon('select * from public.get_public_events()');
  assert.ok(rows.length > 0);
  assert.ok(!rows.some((e) => e.id === draft));
  assert.ok(!('created_by' in rows[0]));
  assert.equal(rows.find((e) => e.id.endsWith('101')).available_spots, 11);
});

test('usuarios que no son organizadores activos no ven ni modifican nada', async () => {
  const id = await createEvent();
  const reg = await register(id, 'a@example.com');
  for (const user of [OUTSIDER, INACTIVE]) {
    const q = (sql, params) => as('authenticated', user, (c) => c.query(sql, params));
    assert.equal((await q('select * from public.registrations')).rowCount, 0);
    assert.equal((await q('select * from public.events')).rowCount, 0);
    assert.equal((await q('select * from public.event_stats')).rowCount, 0);
    assert.equal((await q(`update public.events set name = 'X'`)).rowCount, 0);
    await assert.rejects(q('select public.cancel_registration($1)', [reg]), /NOT_AUTHORIZED/);
    await assert.rejects(q('select public.add_registration($1,$2,$3,$4)', [id, 'A', 'b@example.com', CENTER]), /NOT_AUTHORIZED/);
    await assert.rejects(q('select public.update_registration($1,$2,$3)', [reg, 'A', CENTER]), /NOT_AUTHORIZED/);
    await assert.rejects(q('select public.set_attendance($1,$2)', [reg, 'attended']), /NOT_AUTHORIZED/);
    await assert.rejects(q(`insert into public.organizers (id, full_name) values ('${OUTSIDER}', 'X')`), /permission denied/);
  }
});

test('un organizador no puede saltarse las funciones ni falsear la autoría', async () => {
  const id = await createEvent();
  const reg = await register(id, 'a@example.com');
  await assert.rejects(organizer(`update public.registrations set attendance = 'attended' where id = $1`, [reg]), /permission denied/);
  await assert.rejects(organizer('select private.insert_registration($1,$2,$3,$4,true)', [id, 'A', 'b@example.com', CENTER]), /permission denied/);
  await assert.rejects(organizer('update public.events set created_by = null where id = $1', [id]), /permission denied/);
});
