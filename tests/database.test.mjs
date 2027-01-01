// Pruebas de la base de datos contra un PostgreSQL real y temporal.
// scripts/local-setup.sql reproduce lo mínimo de Supabase; las migraciones son las reales.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdtemp, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import pg from 'pg';
import { prepareDatabase, removeLocalPostgres, startLocalPostgres } from '../scripts/local-postgres.mjs';

const ORGANIZER = '11111111-1111-4111-8111-111111111111';
const OUTSIDER = '22222222-2222-4222-8222-222222222222';
const INACTIVE = '33333333-3333-4333-8333-333333333333';
const ORG = '00000000-0000-4000-8000-00000000000a';
const CENTER2 = '00000000-0000-4000-8000-000000000002';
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
  await pool.query(`insert into accounts.users (id) values ('${ORGANIZER}'), ('${OUTSIDER}'), ('${INACTIVE}');
    insert into public.organizers (id, organization_id, role, full_name, active) values
      ('${ORGANIZER}', '${ORG}', 'admin', 'Organizador Ficticio', true), ('${INACTIVE}', '${ORG}', 'manager', 'Inactivo Ficticio', false);
    insert into public.organizer_centers values ('${INACTIVE}', '${CENTER}');`);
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
  await assert.rejects(organizer(`update public.events set status = 'draft' where id = $1`, [id]), /EVENT_HAS_REGISTRATIONS/);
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

test('usuarios sin acceso activo no ven ni modifican nada', async () => {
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

// ---------------------------------------------------------------------------
// Roles y centros
// ---------------------------------------------------------------------------

const asPerson = (id) => (sql, params) => as('authenticated', id, (c) => c.query(sql, params));
let people = 0;
async function person(role, centers) {
  const { rows } = await pool.query('insert into accounts.users (email) values ($1) returning id', [`persona${++people}@example.com`]);
  await organizer('select public.save_access($1,$2,$3,$4)', [rows[0].id, `Persona ${people}`, role, centers]);
  return { id: rows[0].id, q: asPerson(rows[0].id) };
}
const newEvent = (q, center, status = 'published') => q(
  `insert into public.events (center_id, name, category, location, contact, starts_at, ends_at, registration_deadline, capacity, status)
   values ($1, 'De centro', 'deporte', 'Sala', 'eventos@example.com', now() + interval '7 days', now() + interval '8 days', now() + interval '5 days', 5, $2)
   returning id`, [center, status]).then((r) => r.rows[0].id);
const sees = async (q, id) => (await q('select 1 from public.events where id = $1', [id])).rowCount === 1;

test('una persona responsable gestiona sus centros y no ve nada de los demás', async () => {
  const { q } = await person('manager', [CENTER]);
  const [mine, foreign] = [await createEvent(), await newEvent(organizer, CENTER2)];
  const [regMine, regForeign] = [await register(mine, 'a@example.com'), await register(foreign, 'b@example.com')];
  assert.ok(await sees(q, mine));
  assert.ok(!(await sees(q, foreign)));
  const { rows } = await q('select distinct center_id from public.events');
  assert.deepEqual(rows, [{ center_id: CENTER }]);
  assert.equal((await q('select 1 from public.registrations where id = $1', [regForeign])).rowCount, 0);
  assert.equal((await q('select 1 from public.registrations where id = $1', [regMine])).rowCount, 1);

  assert.equal((await q(`update public.events set name = 'X' where id = $1`, [foreign])).rowCount, 0);
  await assert.rejects(q('update public.events set center_id = $2 where id = $1', [mine, CENTER2]), /row-level security/);
  await assert.rejects(newEvent(q, CENTER2), /row-level security/);
  for (const [sql, params] of [
    ['select public.cancel_registration($1)', [regForeign]], ['select public.set_attendance($1, $2)', [regForeign, 'attended']],
    ['select public.update_registration($1,$2,$3)', [regForeign, 'X', CENTER]], ['select public.add_registration($1,$2,$3,$4)', [foreign, 'X', 'x@example.com', CENTER]],
    ['select * from public.get_attendance_list($1)', [foreign]], ['select public.log_download($1)', [foreign]],
  ]) await assert.rejects(q(sql, params), /NOT_AUTHORIZED/, sql);
  await q('select public.update_registration($1,$2,$3)', [regMine, 'Corregida', CENTER2]);
  await q('select public.log_download($1)', [mine]);
  await q('select public.cancel_registration($1)', [regMine]);
  assert.ok(await sees(q, await newEvent(q, CENTER)));
});

test('un organizador solo gestiona los eventos que ha creado', async () => {
  const { id, q } = await person('organizer', [CENTER]);
  const other = await createEvent();
  const own = await newEvent(q, CENTER, 'draft');
  assert.deepEqual((await q('select id, created_by from public.events')).rows, [{ id: own, created_by: id }]);
  await assert.rejects(q('select public.log_download($1)', [other]), /NOT_AUTHORIZED/);
  await assert.rejects(q('select public.cancel_registration($1)', [await register(other, 'a@example.com')]), /NOT_AUTHORIZED/);
  await q(`update public.events set status = 'published' where id = $1`, [own]);
  const reg = await register(own, 'a@example.com');
  assert.deepEqual((await q('select id from public.registrations')).rows, [{ id: reg }]);
  // Al quitarle el centro deja de ver también lo que creó en él.
  await organizer('select public.save_access($1,$2,$3,$4)', [id, 'Persona', 'organizer', [CENTER2]]);
  assert.ok(!(await sees(q, own)));
  assert.equal((await q('select 1 from public.registrations')).rowCount, 0);
});

test('quien colabora pasa lista sin ver correos ni cambiar nada más', async () => {
  const { q } = await person('collaborator', [CENTER]);
  const [id, draft, foreign] = [await createEvent(), await createEvent({ status: 'draft' }), await newEvent(organizer, CENTER2)];
  const reg = await register(id, 'secreto@example.com');
  assert.deepEqual([await sees(q, id), await sees(q, draft), await sees(q, foreign)], [true, false, false]);
  assert.equal((await q('select * from public.registrations')).rowCount, 0);
  const { rows } = await q('select * from public.get_attendance_list($1)', [id]);
  assert.deepEqual(Object.keys(rows[0]).sort(), ['arrived_at', 'attendance', 'center_id', 'center_name', 'full_name', 'id']);
  await assert.rejects(q('select * from public.get_attendance_list($1)', [draft]), /NOT_AUTHORIZED/);
  await assert.rejects(q('select * from public.get_attendance_list($1)', [foreign]), /NOT_AUTHORIZED/);
  assert.equal((await q(`update public.events set name = 'X'`)).rowCount, 0);
  assert.equal((await q('delete from public.events')).rowCount, 0);
  await assert.rejects(newEvent(q, CENTER), /row-level security/);
  await assert.rejects(q('select public.cancel_registration($1)', [reg]), /NOT_AUTHORIZED/);
  await assert.rejects(q('select public.add_registration($1,$2,$3,$4)', [id, 'X', 'x@example.com', CENTER]), /NOT_AUTHORIZED/);
  await assert.rejects(q('select public.log_download($1)', [id]), /NOT_AUTHORIZED/);
  await startEvent(id);
  await q('select public.set_attendance($1,$2)', [reg, 'attended']);
  await q('select public.set_attendance($1,$2)', [reg, 'absent']);
  // Pasar lista se anota una sola vez.
  assert.equal((await organizer(`select 1 from public.activity_log where action = 'attendance' and event_id = $1`, [id])).rowCount, 1);
});

test('solo la administración general da accesos, gestiona centros y ve la actividad', async () => {
  const target = await person('collaborator', [CENTER]);
  const calls = [
    ['select public.save_access($1,$2,$3,$4)', [target.id, 'X', 'manager', [CENTER, CENTER2]]],
    ['select public.set_access_active($1,false)', [target.id]], ['select public.authorize_access_link($1)', [target.id]],
    ['select * from public.list_people()', []], ['select public.save_center(null,$1)', ['Pirata']], ['select public.set_center_active($1,false)', [CENTER]],
  ];
  for (const q of [(await person('manager', [CENTER, CENTER2])).q, target.q, asPerson(OUTSIDER), asPerson(INACTIVE)]) {
    for (const [sql, params] of calls) await assert.rejects(q(sql, params), /NOT_AUTHORIZED/, sql);
    assert.equal((await q('select * from public.activity_log')).rowCount, 0);
    assert.ok((await q('select * from public.organizers')).rowCount <= 1);
    await assert.rejects(q('select private.log($1,$2)', ['x', 'y']), /permission denied/);
    await assert.rejects(q(`update public.organizers set role = 'admin'`), /permission denied/);
    await assert.rejects(q('insert into public.organizer_centers values ($1,$2)', [target.id, CENTER2]), /permission denied/);
  }
  for (const [sql, params] of calls) await assert.rejects(anon(sql, params), /permission denied/, sql);
  assert.ok((await organizer('select * from public.list_people()')).rows.some((p) => p.id === target.id && p.role === 'collaborator'));
});

test('no puede haber dos administraciones generales ni quitarse la única', async () => {
  const { id } = await person('manager', [CENTER]);
  await assert.rejects(organizer('select public.save_access($1,$2,$3,$4)', [id, 'X', 'admin', [CENTER]]), /INVALID_DATA/);
  await assert.rejects(organizer('select public.save_access($1,$2,$3,$4)', [ORGANIZER, 'X', 'manager', [CENTER]]), /NOT_AUTHORIZED/);
  await assert.rejects(organizer('select public.set_access_active($1,false)', [ORGANIZER]), /ACCESS_NOT_FOUND/);
  await assert.rejects(organizer('select public.save_access($1,$2,$3,$4)', [id, 'X', 'manager', []]), /INVALID_CENTER/);
  await assert.rejects(pool.query(`update public.organizers set role = 'admin' where id = $1`, [id]), /organizers_one_admin/);
});

test('quitar el acceso surte efecto al momento y conserva los eventos', async () => {
  const { id, q } = await person('manager', [CENTER]);
  const event = await newEvent(q, CENTER);
  await organizer('select public.set_access_active($1,false)', [id]);
  assert.ok(!(await sees(q, event)));
  await assert.rejects(newEvent(q, CENTER), /row-level security/);
  assert.ok(await sees(organizer, event));
  await organizer('select public.set_access_active($1,true)', [id]);
  assert.ok(await sees(q, event));
});

test('un centro inactivo no admite eventos nuevos y conserva los que tiene', async () => {
  await organizer('select public.save_center(null,$1)', [' Centro Temporal ']);
  const { id } = (await organizer(`select id from public.centers where name = 'Centro Temporal'`)).rows[0];
  await assert.rejects(organizer('select public.save_center(null,$1)', ['centro temporal']), /CENTER_EXISTS/);
  await assert.rejects(organizer('select public.save_center($1,$2)', [id, 'ALCOBENDAS']), /CENTER_EXISTS/);
  await assert.rejects(organizer('select public.save_center($1,$2)', [id, ' ']), /INVALID_DATA/);
  const event = await newEvent(organizer, id);
  await organizer('select public.set_center_active($1,false)', [id]);
  await assert.rejects(newEvent(organizer, id), /INVALID_CENTER/);
  await organizer(`update public.events set name = 'Sigue editable' where id = $1`, [event]);
  await assert.rejects(organizer('update public.events set center_id = $2 where id = $1', [await createEvent(), id]), /INVALID_CENTER/);
});

test('las organizaciones no comparten datos', async () => {
  const [admin2, center2] = ['44444444-4444-4444-8444-444444444444', '00000000-0000-4000-8000-0000000000c2'];
  await pool.query(`insert into accounts.users (id) values ('${admin2}');
    insert into public.organizations (id, name) values ('${OUTSIDER}', 'Otra organización');
    insert into public.centers (id, organization_id, name) values ('${center2}', '${OUTSIDER}', 'Alcobendas');
    insert into public.organizers (id, organization_id, role, full_name) values ('${admin2}', '${OUTSIDER}', 'admin', 'Otra Administración');`);
  const q = asPerson(admin2);
  const event = await newEvent(q, center2);
  assert.deepEqual((await q('select id from public.events')).rows, [{ id: event }]);
  assert.ok(!(await sees(organizer, event)));
  assert.equal((await q('select * from public.registrations')).rowCount, 0);
  assert.equal((await q('select * from public.list_people()')).rowCount, 1);
  assert.ok((await q('select organization_id from public.activity_log')).rows.every((l) => l.organization_id === OUTSIDER));
  const { id } = await person('manager', [CENTER]);
  await assert.rejects(q('select public.save_access($1,$2,$3,$4)', [id, 'X', 'manager', [center2]]), /NOT_AUTHORIZED/);
  await assert.rejects(q('select public.set_access_active($1,false)', [id]), /ACCESS_NOT_FOUND/);
  await assert.rejects(q('select public.set_center_active($1,false)', [CENTER]), /INVALID_CENTER/);
  await assert.rejects(organizer('select public.save_access($1,$2,$3,$4)', [id, 'X', 'manager', [center2]]), /INVALID_CENTER/);
});

test('antes de la apertura nadie se apunta desde la web, pero sí desde el panel', async () => {
  const id = await createEvent();
  await organizer(`update public.events set registration_opens_at = now() + interval '1 day' where id = $1`, [id]);
  await assert.rejects(register(id, 'ana@example.com'), /REGISTRATION_NOT_OPEN/);
  await organizer('select public.add_registration($1, $2, $3, $4)', [id, 'Ana', 'ana@example.com', CENTER]);
  await organizer(`update public.events set registration_opens_at = now() - interval '1 minute' where id = $1`, [id]);
  await register(id, 'luis@example.com');
  await assert.rejects(organizer('update public.events set registration_opens_at = registration_deadline where id = $1', [id]), /events_opens_before_deadline/);
});

test('volver a borrador solo es posible si nunca se ha apuntado nadie', async () => {
  const draft = `update public.events set status = 'draft' where id = $1`;
  const empty = await createEvent();
  await organizer(draft, [empty]);
  assert.equal((await anon('select 1 from public.get_public_events() where id = $1', [empty])).rows.length, 0);
  const used = await createEvent();
  await organizer('select public.cancel_registration($1)', [await register(used, 'ana@example.com')]);
  await assert.rejects(organizer(draft, [used]), /EVENT_HAS_REGISTRATIONS/);
});

test('solo se archiva lo pasado o cancelado; deja la web, sigue contando y se recupera', async () => {
  const archive = 'update public.events set archived_at = now() where id = $1';
  const visible = async (id) => (await anon('select 1 from public.get_public_events() where id = $1', [id])).rows.length;
  const future = await createEvent();
  await assert.rejects(organizer(archive, [future]), /EVENT_NOT_FINISHED/);
  await assert.rejects(organizer(archive, [await createEvent({ status: 'draft', start: '-2 days', deadline: '-3 days' })]), /EVENT_NOT_FINISHED/);
  const past = await createEvent({ start: '-2 days', deadline: '-3 days' });
  assert.equal(await visible(past), 1);
  await organizer(archive, [past]);
  assert.equal(await visible(past), 0);
  assert.equal((await organizer('select 1 from public.event_stats where event_id = $1', [past])).rows.length, 1);
  await assert.rejects(organizer(`update public.events set name = 'Otro' where id = $1`, [past]), /EVENT_ARCHIVED/);
  await organizer('update public.events set archived_at = null where id = $1', [past]);
  assert.equal(await visible(past), 1);
  await organizer(`update public.events set status = 'cancelled' where id = $1`, [future]);
  await organizer(archive, [future]);
  const log = await organizer('select action from public.activity_log where event_id = $1 order by id', [past]);
  assert.deepEqual(log.rows.map((r) => r.action), ['event_published', 'event_archived', 'event_restored']);
});

test('deportes: solo la administración los cambia y uno desactivado no se elige, pero se conserva', async () => {
  const manager = '77777777-7777-4777-8777-777777777777';
  await pool.query(`insert into accounts.users (id) values ('${manager}');
    insert into public.organizers (id, organization_id, role, full_name) values ('${manager}', '${ORG}', 'manager', 'Otra persona');
    insert into public.organizer_centers values ('${manager}', '${CENTER}')`);
  const asManager = (sql, params) => as('authenticated', manager, (c) => c.query(sql, params));
  await organizer('select public.save_sport(null, $1)', [' Tenis de mesa ']);
  await assert.rejects(organizer('select public.save_sport(null, $1)', ['TENIS DE MESA']), /SPORT_EXISTS/);
  await assert.rejects(organizer('select public.save_sport(null, $1)', ['  ']), /INVALID_DATA/);
  const sport = (await asManager(`select id from public.sports where name = 'Tenis de mesa'`)).rows[0].id;
  await assert.rejects(asManager('select public.save_sport($1, $2)', [sport, 'Mío']), /NOT_AUTHORIZED/);
  await assert.rejects(asManager('select public.set_sport_active($1, false)', [sport]), /NOT_AUTHORIZED/);
  await assert.rejects(asManager(`update public.sports set name = 'Mío'`), /permission denied/);
  await assert.rejects(anon('select * from public.sports'), /permission denied/);
  const set = 'update public.events set sport_id = $2 where id = $1';
  const [one, two] = [await createEvent(), await createEvent()];
  await organizer(set, [one, sport]);
  await organizer('select public.set_sport_active($1, false)', [sport]);
  await assert.rejects(organizer(set, [two, sport]), /INVALID_SPORT/);
  await organizer('update public.events set capacity = 11 where id = $1', [one]);
  assert.equal((await anon('select sport_name from public.get_public_events() where id = $1', [one])).rows[0].sport_name, 'Tenis de mesa');
  await assert.rejects(organizer(`update public.events set category = 'social' where id = $1`, [one]), /events_sport_category/);
});

test('fotos: sin descripción no valen, y solo son públicas las de eventos visibles', async () => {
  const photo = '55555555-5555-4555-8555-555555555555';
  await organizer('insert into public.photos (id, width, height) values ($1, 1600, 900)', [photo]);
  const isPublic = async () => (await anon('select public.is_public_photo($1) as ok', [photo])).rows[0].ok;
  const id = await createEvent({ status: 'draft' });
  await assert.rejects(organizer('update public.events set photo_id = $2 where id = $1', [id, photo]), /events_photo_alt/);
  await organizer(`update public.events set photo_id = $2, photo_alt = 'Pista' where id = $1`, [id, photo]);
  assert.equal(await isPublic(), false);
  await organizer(`update public.events set status = 'published' where id = $1`, [id]);
  assert.equal(await isPublic(), true);
  // Otra persona no puede usar una foto de un evento que no gestiona, ni verla si no ve el evento.
  const stranger = '88888888-8888-4888-8888-888888888888';
  await pool.query(`insert into accounts.users (id) values ('${stranger}');
    insert into public.organizers (id, organization_id, role, full_name) values ('${stranger}', '${ORG}', 'organizer', 'Sin eventos');
    insert into public.organizer_centers values ('${stranger}', '${CENTER}')`);
  const asStranger = (sql, params) => as('authenticated', stranger, (c) => c.query(sql, params));
  assert.equal((await asStranger('select 1 from public.photos')).rows.length, 0);
  await assert.rejects(asStranger(`insert into public.events (center_id, name, category, location, contact, starts_at, ends_at,
    registration_deadline, capacity, photo_id, photo_alt) values ($1, 'Copia', 'otro', 'x', 'x', now() + interval '2 days',
    now() + interval '3 days', now(), 5, $2, 'Pista')`, [CENTER, photo]), /INVALID_PHOTO/);
  // Las que nadie usa se borran al cabo de un día.
  const clean = async () => (await organizer('select * from public.delete_unused_photos() as id')).rows.map((r) => r.id);
  await pool.query(`update public.photos set created_at = now() - interval '2 days'`);
  assert.deepEqual(await clean(), []);
  await organizer('update public.events set photo_id = null, photo_alt = null where id = $1', [id]);
  assert.deepEqual(await clean(), [photo]);
});

test('destacada: solo la elige la administración, hay una como máximo y deja de contar si no va a celebrarse', async () => {
  const collaborator = '99999999-aaaa-4999-8999-999999999999';
  await pool.query(`insert into accounts.users (id) values ('${collaborator}');
    insert into public.organizers (id, organization_id, role, full_name) values ('${collaborator}', '${ORG}', 'manager', 'Responsable');
    insert into public.organizer_centers values ('${collaborator}', '${CENTER}')`);
  const asManager = (sql, params) => as('authenticated', collaborator, (c) => c.query(sql, params));
  const [one, two, draft] = [await createEvent(), await createEvent(), await createEvent({ status: 'draft' })];
  const set = 'select public.set_featured_event($1, $2)';
  const featured = async () => (await anon('select id from public.get_public_events() where featured')).rows.map((r) => r.id);
  await assert.rejects(asManager(set, [one, true]), /NOT_AUTHORIZED/);
  await assert.rejects(asManager('select * from public.get_featured_event()'), /NOT_AUTHORIZED/);
  await assert.rejects(anon(set, [one, true]), /permission denied/);
  await assert.rejects(asManager('update public.organizations set featured_event_id = $1', [one]), /permission denied/);
  await assert.rejects(organizer(set, [draft, true]), /EVENT_NOT_UPCOMING/);

  await organizer(set, [one, true]);
  await organizer(set, [one, true]);
  assert.deepEqual(await featured(), [one]);
  await organizer(set, [two, true]); // Sustituye a la anterior.
  await organizer(set, [one, false]); // Ya no lo era: no quita la nueva.
  assert.deepEqual(await featured(), [two]);
  assert.deepEqual((await organizer('select id from public.get_featured_event()')).rows, [{ id: two }]);
  const { rows } = await organizer(`select action from public.activity_log where event_id = any($1) and action like '%featured' order by id`, [[one, two]]);
  assert.deepEqual(rows.map((r) => r.action), ['event_featured', 'event_featured']);

  await organizer(`update public.events set status = 'cancelled' where id = $1`, [two]);
  assert.deepEqual(await featured(), []);
  assert.equal((await organizer('select 1 from public.get_featured_event()')).rows.length, 0);
  await organizer(set, [one, true]);
  await startEvent(one);
  assert.deepEqual(await featured(), []);
  await assert.rejects(organizer(set, [one, true]), /EVENT_NOT_UPCOMING/);
});

test('cómo llegar: el destino necesita un lugar', async () => {
  const id = await createEvent();
  await assert.rejects(organizer(`update public.events set map_target = '40.5,-3.6' where id = $1`, [id]), /events_map_target/);
  await organizer(`update public.events set map_place = 'Calle de Ejemplo, 1', map_target = 'Calle de Ejemplo, 1' where id = $1`, [id]);
  assert.deepEqual((await anon('select map_place, map_target, featured from public.get_public_events() where id = $1', [id])).rows,
    [{ map_place: 'Calle de Ejemplo, 1', map_target: 'Calle de Ejemplo, 1', featured: false }]);
});

// Lista de espera ----------------------------------------------------------

const link = (n) => String(n).padStart(64, '0');
const service = (sql, params) => as('service_role', null, (c) => c.query(sql, params));
/** Se apunta o entra en la lista, con el enlace privado número n. */
const enter = async (eventId, n, email = `p${n}@example.com`) => (await service(
  'select public.register_for_event($1, $2, $3, $4, $5, true) as id', [eventId, `Persona ${n}`, email, CENTER, link(n)])).rows[0].id;
const own = async (n) => (await service('select * from public.get_own_registration($1)', [link(n)])).rows[0];
const leave = (n, expected) => service('select public.release_own_registration($1, $2)', [link(n), expected]);
const states = async (id) => Object.fromEntries((await pool.query(
  'select email, status from public.registrations where event_id = $1 order by created_at', [id])).rows.map((r) => [r.email.split('@')[0], r.status]));
const closeEvent = (id) => organizer(`update public.events set registration_deadline = now() - interval '1 minute' where id = $1`, [id]);
let nextLink = 1000;
const links = (total) => Array.from({ length: total }, () => ++nextLink);

test('lista de espera: se entra por orden, y al liberar una plaza pasa a la primera persona', async () => {
  const id = await createEvent({ capacity: 1 });
  const [a, b, c] = links(3);
  await enter(id, a); // Queda una plaza: se ocupa aunque se pidiera la lista.
  await enter(id, b);
  await enter(id, c);
  assert.deepEqual(Object.values(await states(id)), ['active', 'waiting', 'waiting']);
  await assert.rejects(register(id, 'sin-lista@example.com'), /EVENT_FULL/);
  await assert.rejects(enter(id, 1, ` P${b}@example.com`), /ALREADY_WAITING/);
  await assert.rejects(enter(id, 1, `p${a}@example.com`), /ALREADY_REGISTERED/);
  assert.deepEqual(await own(c), {
    event_id: id, full_name: `Persona ${c}`, email: `p${c}@example.com`, status: 'waiting', was_waiting: true, promoted: false, self_cancelled: false, ahead: 1, waiting: 2,
  });
  assert.deepEqual((await anon('select available_spots, waiting from public.get_public_events() where id = $1', [id])).rows, [{ available_spots: 0, waiting: 2 }]);

  await assert.rejects(leave(a, 'waiting'), /REGISTRATION_CHANGED/);
  await leave(a, 'active');
  assert.deepEqual(Object.values(await states(id)), ['cancelled', 'active', 'waiting']);
  const promoted = await own(b); // El mismo enlace, ahora con plaza.
  assert.deepEqual([promoted.status, promoted.promoted, promoted.was_waiting], ['active', true, false]);
  assert.equal((await own(c)).ahead, 0);
  const released = await own(a);
  assert.deepEqual([released.status, released.self_cancelled, released.was_waiting], ['cancelled', true, false]);
  await assert.rejects(leave(a, 'active'), /REGISTRATION_CHANGED/);
  await assert.rejects(leave(b, 'waiting'), /REGISTRATION_CHANGED/, 'salir de la lista no quita una plaza recién conseguida');

  await leave(c, 'waiting');
  const left = await own(c);
  assert.deepEqual([left.status, left.self_cancelled, left.was_waiting], ['cancelled', true, true]);
  await enter(id, links(1)[0], `p${c}@example.com`); // Se puede volver a entrar.
  await assert.rejects(leave(999999, 'active'), /REGISTRATION_NOT_FOUND/);
  assert.equal(await own(999999), undefined);
});

test('lista de espera: diez bajas a la vez dan diez plazas a las diez primeras personas', async () => {
  const id = await createEvent({ capacity: 10 });
  const inside = links(10);
  const queue = links(15);
  for (const n of [...inside, ...queue]) await enter(id, n);
  await Promise.all([...inside.map((n) => leave(n, 'active')), ...links(5).map((n) => enter(id, n))]);
  const now = await states(id);
  for (const n of queue.slice(0, 10)) assert.equal(now[`p${n}`], 'active');
  for (const n of queue.slice(10)) assert.equal(now[`p${n}`], 'waiting');
  assert.equal(Object.values(now).filter((s) => s === 'active').length, 10);
  assert.equal((await pool.query('select count(distinct promoted_from)::int as n from public.registrations where event_id = $1', [id])).rows[0].n, 10);
});

test('la lista también avanza al cancelar quien organiza, ampliar plazas o ampliar el plazo', async () => {
  const id = await createEvent({ capacity: 1 });
  const [a, b, c, d, e] = links(5);
  const first = await enter(id, a);
  for (const n of [b, c, d, e]) await enter(id, n);
  await organizer('select public.cancel_registration($1)', [first]);
  assert.equal((await own(b)).status, 'active');
  assert.equal((await own(a)).self_cancelled, false);
  await organizer('update public.events set capacity = 2 where id = $1', [id]);
  assert.deepEqual([(await own(c)).status, (await own(d)).status], ['active', 'waiting']);
  await organizer(`update public.events set name = 'Otro nombre' where id = $1`, [id]);
  assert.equal((await own(d)).status, 'waiting');

  await closeEvent(id);
  await leave(b, 'active');
  assert.equal((await own(d)).status, 'waiting', 'después del plazo no se da sola');
  await assert.rejects(enter(id, links(1)[0]), /REGISTRATION_CLOSED/);
  await organizer(`update public.events set registration_deadline = now() + interval '1 day' where id = $1`, [id]);
  assert.deepEqual([(await own(d)).status, (await own(e)).status], ['active', 'waiting']);

  await organizer(`update public.events set status = 'cancelled' where id = $1`, [id]);
  await assert.rejects(leave(d, 'active'), /EVENT_CANCELLED/);
  assert.equal((await own(e)).status, 'waiting');
});

test('después del plazo decide quien organiza, y hasta el inicio se puede liberar la plaza', async () => {
  const id = await createEvent({ capacity: 1 });
  const [a, b, c] = links(3);
  await enter(id, a);
  const [second, third] = [await enter(id, b), await enter(id, c)];
  const give = (reg) => organizer('select public.give_place($1)', [reg]);
  await assert.rejects(give(third), /EVENT_FULL/);
  await closeEvent(id);
  await leave(a, 'active');
  await give(third);
  assert.deepEqual([(await own(b)).status, (await own(c)).status], ['waiting', 'active']);
  await assert.rejects(give(third), /EVENT_FULL/);
  await organizer('select public.remove_from_waitlist($1)', [second]);
  const removed = await own(b);
  assert.deepEqual([removed.status, removed.self_cancelled], ['cancelled', false]);
  await assert.rejects(organizer('select public.remove_from_waitlist($1)', [third]), /REGISTRATION_NOT_FOUND/, 'quitar de la lista no cancela una plaza');
  await startEvent(id);
  await assert.rejects(leave(c, 'active'), /EVENT_STARTED/);
});

test('el enlace privado se sustituye, y avisar se marca una vez', async () => {
  const id = await createEvent({ capacity: 1 });
  const [a, b, renewed] = links(3);
  const byHand = (await organizer('select public.add_registration($1, $2, $3, $4) as id', [id, 'A mano', 'mano@example.com', CENTER])).rows[0].id;
  await organizer('select public.renew_registration_link($1, $2)', [byHand, link(a)]);
  assert.equal((await own(a)).full_name, 'A mano');
  await organizer('select public.renew_registration_link($1, $2)', [byHand, link(renewed)]);
  assert.equal(await own(a), undefined);
  await assert.rejects(organizer('select public.renew_registration_link($1, $2)', [byHand, 'texto']), /violates check/);
  const waiting = await enter(id, b);
  await assert.rejects(organizer('select public.add_registration($1, $2, $3, $4)', [id, 'X', `p${b}@example.com`, CENTER]), /ALREADY_WAITING/);
  await assert.rejects(organizer('select public.mark_notified($1)', [waiting]), /REGISTRATION_NOT_FOUND/);
  await leave(renewed, 'active');
  const notified = async () => (await pool.query('select notified_at, promoted_from from public.registrations where id = $1', [waiting])).rows[0];
  assert.deepEqual(await notified(), { notified_at: null, promoted_from: byHand });
  await organizer('select public.mark_notified($1)', [waiting]);
  const { notified_at } = await notified();
  assert.ok(notified_at);
  await organizer('select public.mark_notified($1)', [waiting]);
  assert.deepEqual((await notified()).notified_at, notified_at);
  const actions = (await organizer('select action from public.activity_log where event_id = $1', [id])).rows.map((r) => r.action);
  assert.equal(actions.filter((x) => x === 'registration_link').length, 2);
});

test('la lista de espera es privada: ni el público ni otros roles llegan a ella', async () => {
  const id = await createEvent({ capacity: 1 });
  const [a, b] = links(2);
  await enter(id, a);
  const waiting = await enter(id, b);
  for (const who of [anon, organizer]) {
    await assert.rejects(who('select * from public.get_own_registration($1)', [link(b)]), /permission denied/);
    await assert.rejects(who('select public.release_own_registration($1, $2)', [link(b), 'waiting']), /permission denied/);
    await assert.rejects(who('select private.advance_waitlist($1)', [id]), /permission denied/);
  }
  const inactive = (sql, params) => as('authenticated', INACTIVE, (c) => c.query(sql, params));
  for (const [sql, params] of [
    ['select public.give_place($1)', [waiting]], ['select public.remove_from_waitlist($1)', [waiting]], ['select public.mark_notified($1)', [waiting]],
    ['select public.renew_registration_link($1, $2)', [waiting, link(5)]],
  ]) {
    await assert.rejects(anon(sql, params), /permission denied/);
    await assert.rejects(inactive(sql, params), /NOT_AUTHORIZED/);
    await assert.rejects(organizer(sql, [OUTSIDER, ...params.slice(1)]), /NOT_AUTHORIZED/);
  }
  assert.deepEqual((await organizer('select full_name from public.get_attendance_list($1)', [id])).rows, [{ full_name: `Persona ${a}` }]);
  assert.equal((await organizer('select registrations from public.event_stats where event_id = $1', [id])).rows[0].registrations, 1);
  await assert.rejects(organizer(`update public.events set status = 'draft' where id = $1`, [id]), /EVENT_HAS_REGISTRATIONS/);
});

// Correos, privacidad y borrado de datos.
const asService = (sql, params) => as('service_role', null, (c) => c.query(sql, params));
const mails = async (event) => (await pool.query(`select m.kind, r.email from private.emails m join public.registrations r on r.id = m.registration_id
  where r.event_id = $1 order by m.id`, [event])).rows.map((r) => `${r.kind} ${r.email.split('@')[0]}`);
const joinEvent = (event, who, waitlist) => asService('select public.register_for_event($1,$2,$3,$4,$5,$6)',
  [event, `Persona ${who}`, `${who}@example.com`, CENTER, randomUUID().replaceAll('-', '').repeat(2), waitlist]);

test('cada cambio de plaza deja su correo, sin texto ni enlace', async () => {
  await pool.query('delete from private.emails');
  const id = await createEvent({ capacity: 1 });
  await joinEvent(id, 'correo1', false);
  await joinEvent(id, 'correo2', true);
  assert.deepEqual(await mails(id), ['confirmed correo1', 'waiting correo2']);
  const claim = async (limit = 300) => (await pool.query('select * from private.claim_emails($1)', [limit])).rows;
  assert.equal((await claim(0)).length, 0); // Se respeta el tope diario.
  const [one, two] = await claim();
  assert.deepEqual([one.recipient, one.kind, two.recipient, two.place], ['correo1@example.com', 'confirmed', 'correo2@example.com', 1]);
  assert.equal((await claim()).length, 0); // Nadie recibe dos veces el mismo.
  await pool.query('select private.finish_email($1, true)', [one.id]);

  // El enlace del correo sirve igual que el de la pantalla, y al usarlo pasa la siguiente persona.
  const hash = 'a'.repeat(64);
  await pool.query('select private.add_email_link($1, $2)', [one.id, hash]);
  assert.equal((await asService('select full_name from public.get_own_registration($1)', [hash])).rows[0].full_name, 'Persona correo1');
  await asService('select public.release_own_registration($1, $2)', [hash, 'active']);
  assert.deepEqual(await mails(id), ['confirmed correo1', 'waiting correo2', 'released correo1', 'promoted correo2']);
  // El de la lista de espera ya no tiene sentido y no llega a salir.
  await pool.query("update private.emails set next_attempt_at = now()");
  const next = await claim();
  assert.deepEqual(next.map((m) => m.kind), ['released', 'promoted']);
  const promoted = async () => (await pool.query("select notified_at from public.registrations where event_id = $1 and status = 'active'", [id])).rows[0].notified_at;
  assert.equal(await promoted(), null);
  await pool.query('select private.finish_email($1, true)', [next[1].id]);
  assert.ok(await promoted());

  // Tres intentos fallidos: espera a que alguien pulse «Reintentar».
  for (let i = 0; i < 2; i++) {
    await pool.query('select private.finish_email($1, false)', [next[0].id]);
    await pool.query('update private.emails set next_attempt_at = now() where id = $1', [next[0].id]);
    assert.equal((await claim()).length, 1);
  }
  await pool.query('select private.finish_email($1, false)', [next[0].id]);
  assert.equal((await claim()).length, 0);
  const failed = async () => (await organizer('select failed from public.get_data_settings()')).rows[0].failed;
  assert.deepEqual((await failed()).map((m) => [m.kind, m.to]), [['released', 'correo1@example.com']]);
  await organizer('select public.retry_email($1)', [next[0].id]);
  assert.equal((await failed()).length, 0);
  await assert.rejects(organizer('select public.retry_email($1)', [next[0].id]), /EMAIL_NOT_FOUND/);
  assert.equal((await claim()).length, 1);
});

test('no se escribe por borradores, actividades pasadas ni canceladas', async () => {
  const draft = await createEvent({ status: 'draft' });
  await pool.query(`insert into public.registrations (event_id, work_center_id, full_name, email) values ($1, $2, 'Nadie', 'nadie@example.com')`, [draft, CENTER]);
  assert.deepEqual(await mails(draft), []);
  const id = await createEvent();
  await joinEvent(id, 'aviso', false);
  await organizer("update public.events set status = 'cancelled' where id = $1", [id]);
  await pool.query('select * from private.claim_emails(300)');
  assert.deepEqual(await mails(id), ['cancelled aviso']);
});

test('recuperar la contraseña no revela cuentas ni acumula correos', async () => {
  const { id } = await person('manager', [CENTER]);
  const { email } = (await pool.query('select email from accounts.users where id = $1', [id])).rows[0];
  const pending = async () => (await pool.query("select 1 from private.emails where user_id = $1 and kind = 'reset'", [id])).rowCount;
  const ask = (value) => pool.query('select private.request_password_reset($1) as r', [value]).then((r) => r.rows[0].r);
  assert.equal(await ask('desconocida@example.com'), await ask(` ${email.toUpperCase()} `));
  await ask(email);
  assert.equal(await pending(), 1);
  await pool.query('delete from private.emails');
  await pool.query('update public.organizers set active = false where id = $1', [id]);
  await ask(email);
  assert.equal(await pending(), 0);
});

test('borrar a una persona quita su nombre en todas partes, da su plaza a quien espera y conserva las cifras', async () => {
  const { q } = await person('manager', [CENTER]);
  const [next, past] = [await createEvent({ capacity: 1 }), await createEvent()];
  await joinEvent(next, 'borrar', false);
  await joinEvent(next, 'siguiente', true);
  await joinEvent(past, 'borrar', false);
  await pool.query(`update public.events set registration_deadline = now() - interval '3 days', starts_at = now() - interval '2 days', ends_at = now() - interval '1 day' where id = $1`, [past]);
  await pool.query("update public.registrations set attendance = 'attended' where event_id = $1", [past]);
  const erase = 'select public.erase_person($1) as n';
  await assert.rejects(q(erase, ['borrar@example.com']), /NOT_AUTHORIZED/);
  await assert.rejects(anon(erase, ['borrar@example.com']), /permission denied/);
  assert.equal((await organizer(erase, [' Borrar@Example.com '])).rows[0].n, 2);
  assert.equal((await pool.query("select 1 from public.registrations where email = 'borrar@example.com' or full_name = 'Persona borrar'")).rowCount, 0);
  const rows = async (id) => (await pool.query('select full_name, status, attendance, link_hash, work_center_id from public.registrations where event_id = $1 order by created_at', [id])).rows;
  assert.deepEqual(await rows(past), [{ full_name: 'Datos borrados', status: 'active', attendance: 'attended', link_hash: null, work_center_id: CENTER }]);
  assert.deepEqual((await rows(next)).map((r) => [r.full_name, r.status]), [['Datos borrados', 'cancelled'], ['Persona siguiente', 'active']]);
  // La misma persona se sigue contando una vez.
  assert.equal((await pool.query("select count(distinct email)::int as n from public.registrations where event_id = any($1) and erased_at is not null", [[next, past]])).rows[0].n, 1);
  await assert.rejects(organizer(erase, ['borrar@example.com']), /PERSON_NOT_FOUND/);
  // Puede volver a apuntarse, y el registro no guarda a quién se borró.
  await joinEvent(await createEvent(), 'borrar', false);
  assert.equal((await pool.query("select 1 from public.activity_log where to_jsonb(activity_log)::text like '%borrar@%'")).rowCount, 0);
});

test('corregir los datos cambia todas las inscripciones de la persona, solo desde la administración general', async () => {
  const { q } = await person('manager', [CENTER]);
  const [a, b] = [await createEvent(), await createEvent()];
  for (const id of [a, b]) await joinEvent(id, 'corregir', false);
  const set = 'select public.correct_person($1, $2, $3)';
  await assert.rejects(q(set, ['corregir@example.com', 'Otra', CENTER]), /NOT_AUTHORIZED/);
  await assert.rejects(organizer(set, ['corregir@example.com', '  ', CENTER]), /INVALID_DATA/);
  await assert.rejects(organizer(set, ['corregir@example.com', 'Otra', randomUUID()]), /INVALID_CENTER/);
  await assert.rejects(organizer(set, ['ninguna@example.com', 'Otra', CENTER]), /PERSON_NOT_FOUND/);
  await organizer(set, ['corregir@example.com', ' Nombre Bueno ', CENTER]);
  assert.deepEqual((await pool.query("select distinct full_name from public.registrations where email = 'corregir@example.com'")).rows, [{ full_name: 'Nombre Bueno' }]);
});

test('no se borra nada solo hasta fijar un plazo, y entonces solo lo caducado', async () => {
  const { q } = await person('manager', [CENTER]);
  const [old, recent] = [await createEvent(), await createEvent()];
  await joinEvent(old, 'antigua', false);
  await joinEvent(recent, 'reciente', false);
  await pool.query(`update public.events set registration_deadline = now() - interval '15 months', starts_at = now() - interval '14 months', ends_at = now() - interval '13 months' where id = $1`, [old]);
  const name = async (id) => (await pool.query('select full_name from public.registrations where event_id = $1', [id])).rows[0].full_name;
  await pool.query('select private.purge_old_data()');
  assert.equal(await name(old), 'Persona antigua');
  const count = async (n) => (await organizer('select public.count_expired_people($1) as n', [n])).rows[0].n;
  assert.deepEqual([await count(24), await count(12)], [0, 1]);
  const save = 'select public.save_retention($1, $2, $3)';
  await assert.rejects(q(save, [12, 12, 1]), /NOT_AUTHORIZED/);
  await assert.rejects(q('select * from public.get_data_settings()'), /NOT_AUTHORIZED/);
  await assert.rejects(organizer(save, [12, 12, 0]), /RETENTION_CHANGED/);
  await assert.rejects(organizer(save, [3, 12, 1]), /check constraint/);
  await organizer(save, [12, 12, 1]);
  await pool.query('select private.purge_old_data()');
  assert.deepEqual([await name(old), await name(recent)], ['Datos borrados', 'Persona reciente']);
  await organizer('select public.save_privacy($1, $2)', ['Entidad Ficticia', 'privacidad@example.com']);
  assert.deepEqual((await anon('select * from public.get_privacy()')).rows, [{ name: 'Entidad Ficticia', email: 'privacidad@example.com', months: 12 }]);
});

test('el usuario de la aplicación no puede leer correos, copias ni inscripciones por su cuenta', async () => {
  const app = new pg.Client({ connectionString: server.appUrl });
  await app.connect();
  try {
    for (const table of ['private.reviews', 'private.emails', 'private.backups', 'private.registration_links', 'public.registrations', 'public.organizers']) {
      await assert.rejects(app.query(`select * from ${table}`), /permission denied/, table);
    }
    await assert.rejects(app.query('create table public.intrusa ()'), /permission denied/);
  } finally {
    await app.end();
  }
  for (const table of ['accounts.users', 'accounts.credentials', 'accounts.sessions', 'private.emails', 'private.reviews']) {
    await assert.rejects(anon(`select * from ${table}`), /permission denied/, table);
    await assert.rejects(organizer(`select * from ${table}`), /permission denied/, table);
  }
});

test('al actualizar, la cuenta más antigua pasa a administrar y no se pierde nada', async () => {
  const read = (path) => readFile(new URL(`../${path}`, import.meta.url), 'utf8');
  await pool.query('create database actualizacion');
  const old = new pg.Client({ connectionString: server.adminUrl.replace(/postgres$/, 'actualizacion') });
  await old.connect();
  try {
    await old.query(await read('scripts/local-setup.sql'));
    await old.query(await read('supabase/migrations/20261222000000_initial_schema.sql'));
    await old.query(await read('supabase/migrations/20261223000000_manage_registrations.sql'));
    await old.query(`insert into auth.users (id) values ('${ORGANIZER}'), ('${OUTSIDER}');
      insert into public.organizers (id, full_name, created_at) values ('${OUTSIDER}', 'Reciente', now()), ('${ORGANIZER}', 'Antigua', now() - interval '1 day');
      insert into public.centers (id, name) values ('${CENTER}', 'Uno'), ('${CENTER2}', 'Dos');
      insert into public.events (center_id, name, category, location, contact, starts_at, ends_at, registration_deadline, capacity)
        values ('${CENTER}', 'Previo', 'otro', 'Sala', 'x', now() + interval '1 day', now() + interval '2 days', now(), 5);
      insert into public.registrations (event_id, work_center_id, full_name, email) select id, '${CENTER2}', 'Ana', 'ana@example.com' from public.events;`);
    await old.query('begin');
    await old.query(await read('supabase/migrations/20261224000000_roles_and_centers.sql'));
    await old.query('commit');
    const previous = (await old.query('select * from public.events')).rows[0];
    await old.query('begin');
    await old.query(await read('supabase/migrations/20261225000000_complete_events.sql'));
    await old.query('commit');
    await old.query('begin');
    await old.query(await read('supabase/migrations/20261226000000_public_site.sql'));
    await old.query('commit');
    const registration = (await old.query('select * from public.registrations')).rows[0];
    await old.query('begin');
    await old.query(await read('supabase/migrations/20261227000000_waitlist.sql'));
    await old.query('commit');
    assert.deepEqual((await old.query('select * from public.registrations')).rows, [{
      ...registration, link_hash: null, waitlisted: false, promoted_at: null, promoted_from: null, notified_at: null, self_cancelled: false,
    }]);
    // Las cuentas cambian de sitio con su contraseña y sus sesiones: nadie tiene que volver a entrar.
    await old.query(`create table local_auth.credentials (user_id uuid primary key, password_hash text);
      create table local_auth.sessions (token_hash text primary key, user_id uuid, expires_at timestamptz);
      create table local_auth.invitations (token_hash text primary key, user_id uuid, expires_at timestamptz);
      update auth.users set email = 'antigua@example.com' where id = '${ORGANIZER}';
      insert into local_auth.credentials values ('${ORGANIZER}', 'clave');
      insert into local_auth.sessions values ('sesion', '${ORGANIZER}', now() + interval '1 day')`);
    const before = (await old.query('select * from public.registrations')).rows[0];
    await old.query('begin');
    await old.query(await read('supabase/migrations/20261228000000_publication.sql'));
    await old.query('commit');
    assert.deepEqual((await old.query('select * from public.registrations')).rows, [{ ...before, erased_at: null }]);
    assert.deepEqual((await old.query(`select u.email, c.password_hash, s.token_hash from accounts.users u
      join accounts.credentials c on c.user_id = u.id join accounts.sessions s on s.user_id = u.id`)).rows,
    [{ email: 'antigua@example.com', password_hash: 'clave', token_hash: 'sesion' }]);
    assert.equal((await old.query('select count(*)::int as n from private.emails')).rows[0].n, 0);
    const migrated = (await old.query('select * from public.events')).rows[0];
    for (const key of Object.keys(previous)) assert.deepEqual(migrated[key], previous[key], key);
    assert.equal((await old.query('select count(*)::int as n from public.sports')).rows[0].n, 7);
    assert.deepEqual((await old.query('select full_name, role from public.organizers order by role')).rows,
      [{ full_name: 'Antigua', role: 'admin' }, { full_name: 'Reciente', role: 'manager' }]);
    const { rows } = await old.query(`select (select count(*)::int from public.organizer_centers) oc, (select count(*)::int from public.centers) c,
      (select count(*)::int from public.events) e, (select count(*)::int from public.registrations) r`);
    assert.deepEqual(rows[0], { oc: 2, c: 2, e: 1, r: 1 });
  } finally {
    await old.end();
  }
});

const change = (id, set) => organizer(`update public.events set ${set} where id = $1`, [id]);

test('al cambiar una actividad nadie pierde su sitio y se avisa a quien está apuntado o en espera', async () => {
  const id = await createEvent({ capacity: 1 });
  await joinEvent(id, 'cambio1', false);
  await joinEvent(id, 'cambio2', true);
  await joinEvent(id, 'cambio3', true);
  await pool.query("delete from private.emails; update public.registrations set status = 'cancelled', cancelled_at = now() where email = 'cambio3@example.com'");
  const people = async () => (await pool.query('select id, email, status, created_at, work_center_id from public.registrations where event_id = $1 order by email', [id])).rows;
  const before = await people();
  const claim = async () => (await pool.query('select * from private.claim_emails(300)')).rows;
  const due = () => pool.query('update private.emails set next_attempt_at = now()');

  // Lo que no afecta a quien va no avisa.
  await change(id, "description = 'Otra', capacity = 2, contact = 'otro@example.com', location = location");
  await pool.query("delete from private.emails where kind <> 'changed'"); // Con más plazas, la segunda persona entra.
  assert.deepEqual(await mails(id), []);
  await change(id, "starts_at = starts_at + interval '1 day', ends_at = ends_at + interval '1 day'");
  assert.deepEqual(await mails(id), ['changed cambio1', 'changed cambio2']);
  assert.equal((await claim()).length, 0, 'espera cinco minutos');
  await change(id, "location = 'Otra sala'");
  assert.equal((await mails(id)).length, 2, 'dos cambios seguidos son un solo correo');
  await due();
  const sent = await claim();
  assert.deepEqual(sent.map((m) => [m.kind, m.before.location, m.now_facts.location]), [['changed', 'Sala', 'Otra sala'], ['changed', 'Sala', 'Otra sala']]);
  assert.equal(new Date(sent[0].now_facts.startsAt) - new Date(sent[0].before.startsAt), 864e5);

  // Si cambia mientras un correo está saliendo, habrá otro con el dato nuevo.
  await change(id, "location = 'Tercera sala'");
  assert.equal((await mails(id)).length, 4);
  for (const m of sent) await pool.query('select private.finish_email($1, true)', [m.id]);
  // Volver a como estaba anula el aviso.
  await change(id, "location = 'Otra sala'");
  assert.equal((await mails(id)).length, 2);
  assert.equal((await people()).map((p) => p.id).join(), before.map((p) => p.id).join());
  assert.deepEqual((await people()).map((p) => p.status), ['active', 'active', 'cancelled']);
});

test('no se avisa del cambio de un borrador, de lo ya empezado ni de lo cancelado después', async () => {
  const id = await createEvent();
  await joinEvent(id, 'cambio4', false);
  await pool.query('delete from private.emails');
  await change(id, "location = 'Otra'");
  await change(id, "status = 'cancelled'");
  await pool.query('select * from private.claim_emails(300)');
  assert.deepEqual(await mails(id), ['cancelled cambio4']);
  const started = await createEvent();
  await joinEvent(started, 'cambio5', false);
  await pool.query('delete from private.emails');
  await startEvent(started);
  assert.deepEqual(await mails(started), []);
});

test('coincidencias: mismo centro, mismo lugar y a la vez, sin descubrir borradores ajenos', async () => {
  const place = `Pista ${randomUUID()}`;
  const add = async (location, status = 'published', start = '20 days', center = CENTER) => (await organizer(
    `insert into public.events (center_id, name, category, location, contact, starts_at, ends_at, registration_deadline, capacity, status)
     values ($1, $2, 'deporte', $3, 'eventos@example.com', date_trunc('hour', now()) + $4::interval, date_trunc('hour', now()) + $4::interval + interval '2 hours', now(), 5, $5) returning id`,
    [center, `${location} ${status}`, location, start, status])).rows[0].id;
  const mine = await add(place);
  const draft = await add(`  ${place.toUpperCase().replace(' ', '   ')} `, 'draft', '20 days 1 hour');
  await add(place, 'published', '20 days 2 hours'); // Empieza justo al acabar.
  await add(place, 'published', '20 days', CENTER2);
  await add('Otro lugar');
  const sql = `select x.id from public.events e, public.find_clashes(e.center_id, e.location, e.starts_at, e.ends_at, e.id) x where e.id = $1`;
  assert.deepEqual((await organizer(sql, [mine])).rows.map((r) => r.id), [draft]);

  const other = randomUUID();
  await pool.query(`insert into accounts.users (id) values ('${other}');
    insert into public.organizers (id, organization_id, role, full_name, active) values ('${other}', '${ORG}', 'organizer', 'Otra Ficticia', true);
    insert into public.organizer_centers values ('${other}', '${CENTER}')`);
  const find = (user, center = CENTER) => as('authenticated', user, (c) => c.query(
    `select status from public.find_clashes($1, $2, date_trunc('hour', now()) + interval '20 days', date_trunc('hour', now()) + interval '20 days 2 hours', null)`, [center, place]));
  assert.deepEqual((await find(other)).rows, [{ status: 'published' }]);
  assert.deepEqual((await find(other, CENTER2)).rows, []);
  assert.deepEqual((await find(INACTIVE)).rows, []);
  await pool.query('update public.organizers set role = $2 where id = $1', [other, 'collaborator']);
  assert.deepEqual((await find(other)).rows, []);
  await assert.rejects(anon('select * from public.find_clashes($1, $2, now(), now(), null)', [CENTER, place]), /permission denied/);
});

// Avisos: recordatorio, cancelación, mensajes, anuncios y textos.
const claimAll = async (limit = 300) => (await pool.query('select * from private.claim_emails($1)', [limit])).rows;
/** Actividad que empieza mañana a las 18:00 de Madrid, con el recordatorio a la hora `at`. */
async function tomorrow(at) {
  const id = await createEvent();
  await organizer(`update public.events set starts_at = x.d, ends_at = x.d + interval '1 hour', registration_deadline = x.d
    from (select ((now() at time zone 'Europe/Madrid')::date + 1 + time '18:00') at time zone 'Europe/Madrid' as d) x where id = $1`, [id]);
  await organizer('select public.save_reminder_settings(true, $1::time)', [at]);
  return id;
}
const queueReminders = () => pool.query('select private.queue_reminders()');
const signedUpEarlier = (id) => pool.query("update public.registrations set created_at = now() - interval '2 days' where event_id = $1", [id]);

test('el recordatorio sale una vez, solo a quien tenía plaza antes de la hora', async () => {
  const id = await tomorrow('00:00');
  await organizer('update public.events set capacity = 2 where id = $1', [id]);
  await joinEvent(id, 'rec1', false);
  await joinEvent(id, 'rec2', false);
  await joinEvent(id, 'rec3', true);
  await signedUpEarlier(id);
  await pool.query("update public.registrations set created_at = now() where email = 'rec2@example.com'");
  await pool.query('delete from private.emails');
  await organizer("select public.save_reminder_settings(false, '00:00')");
  await queueReminders();
  assert.deepEqual(await mails(id), []);
  await organizer("select public.save_reminder_settings(true, '00:00')");
  await organizer('update public.events set send_reminder = false where id = $1', [id]);
  await queueReminders();
  assert.deepEqual(await mails(id), []);
  await organizer('update public.events set send_reminder = true where id = $1', [id]);
  await Promise.all([queueReminders(), queueReminders()]);
  await queueReminders();
  assert.deepEqual(await mails(id), ['reminder rec1']);
  const [mail] = await claimAll();
  assert.equal(mail.today, false);
});

test('si la actividad se mueve, el recordatorio también; si se cancela, no sale', async () => {
  const id = await tomorrow('00:00');
  await joinEvent(id, 'rec4', false);
  await signedUpEarlier(id);
  await pool.query('delete from private.emails');
  await queueReminders();
  assert.deepEqual(await mails(id), ['reminder rec4']);
  await organizer(`update public.events set starts_at = starts_at + interval '7 days', ends_at = ends_at + interval '7 days', registration_deadline = registration_deadline + interval '7 days' where id = $1`, [id]);
  await claimAll();
  assert.deepEqual(await mails(id), ['changed rec4']); // El de mañana ya no vale.
  await queueReminders();
  assert.deepEqual(await mails(id), ['changed rec4']);
  await pool.query('delete from private.emails');
  await organizer(`update public.events set starts_at = starts_at - interval '6 days 12 hours', ends_at = ends_at - interval '6 days 12 hours', registration_deadline = registration_deadline - interval '6 days 12 hours' where id = $1`, [id]);
  await queueReminders();
  assert.deepEqual((await mails(id)).filter((m) => m.startsWith('reminder')), []); // Acaba de saber la nueva fecha.
  const other = await tomorrow('00:00');
  await joinEvent(other, 'rec5', false);
  await signedUpEarlier(other);
  await queueReminders();
  await organizer("update public.events set status = 'cancelled', cancel_reason = 'Llueve' where id = $1", [other]);
  const claimed = (await claimAll()).filter((m) => m.event_id === other);
  assert.deepEqual(claimed.map((m) => [m.kind, m.body]), [['cancelled', 'Llueve']]);
  await assert.rejects(organizer("update public.events set cancel_reason = 'x' where id = $1", [id]), /events_reason_when_cancelled/);
});

test('primero las confirmaciones, después los recordatorios y al final los anuncios', async () => {
  await pool.query('delete from private.emails; delete from private.subscribers');
  const id = await tomorrow('00:00');
  await joinEvent(id, 'orden1', false);
  await signedUpEarlier(id);
  await asService('select public.request_subscription($1, $2)', ['orden2@example.com', [CENTER]]);
  await pool.query('update private.subscriber_centers set confirmed_at = now(); delete from private.emails');
  await organizer("select public.announce_event($1, 'new', '', 1)", [id]);
  await queueReminders();
  await joinEvent(id, 'orden3', false);
  assert.deepEqual((await claimAll()).map((m) => m.kind), ['confirmed', 'reminder', 'new']);
  // Con cuatro quintos del límite gastados, los anuncios esperan a mañana.
  await pool.query('update private.emails set attempts = 0, next_attempt_at = now()');
  await pool.query(`insert into private.emails (kind, registration_id, sent_at) select 'confirmed', r.id, now() from public.registrations r, generate_series(1, 8) where r.email = 'orden1@example.com'`);
  assert.deepEqual((await claimAll(10)).map((m) => m.kind), ['confirmed', 'reminder']);
});

test('nadie recibe anuncios sin confirmarlo, y puede dejarlos sin perder su plaza', async () => {
  await pool.query('delete from private.emails; delete from private.subscribers');
  const hash = randomUUID().replaceAll('-', '').repeat(2);
  const subscription = async () => (await asService('select * from public.get_subscription($1)', [hash])).rows[0];
  await asService('select public.request_subscription($1, $2)', [' Aviso1@Example.com ', [CENTER]]);
  await asService('select public.request_subscription($1, $2)', ['aviso1@example.com', [CENTER2]]);
  const queued = await claimAll();
  assert.deepEqual(queued.map((m) => [m.kind, m.recipient, m.centers.length]), [['subscribe', 'aviso1@example.com', 2]]); // Un solo correo.
  await pool.query('select private.add_email_link($1, $2)', [queued[0].id, hash]);
  const id = await createEvent();
  const audience = async (event = id) => (await organizer('select subscribers from public.get_audience($1)', [event])).rows[0].subscribers;
  assert.equal(await audience(), 0);
  assert.deepEqual((await subscription()).centers.filter((c) => c.state === 'pending').length, 2);
  await asService('select public.confirm_subscription($1)', [hash]);
  assert.equal(await audience(), 1);
  await assert.rejects(organizer("select public.announce_event($1, 'new', '', 5)", [id]), /AUDIENCE_CHANGED/);
  await organizer("select public.announce_event($1, 'new', 'Ven', 1)", [id]);
  await assert.rejects(organizer("select public.announce_event($1, 'new', 'Ven', 1)", [id]), /ALREADY_ANNOUNCED/);
  // Quien ya se apuntó, o canceló, no lo recibe.
  await joinEvent(id, 'aviso1', false);
  assert.equal(await audience(), 0);
  assert.deepEqual((await claimAll()).filter((m) => m.kind === 'new'), []);
  await asService('select public.save_subscription($1, $2)', [hash, [CENTER2]]);
  assert.equal(await audience(await createEvent()), 0);
  await assert.rejects(asService('select public.save_subscription($1, $2)', [hash, []]), /INVALID_CENTER/);
  await asService('select public.delete_subscription($1)', [hash]);
  assert.equal(await subscription(), undefined);
  assert.equal((await pool.query("select status from public.registrations where event_id = $1 and email = 'aviso1@example.com'", [id])).rows[0].status, 'active');
  await assert.rejects(asService('select public.delete_subscription($1)', [hash]), /SUBSCRIPTION_NOT_FOUND/);
});

test('quien no confirma en una semana se borra, y borrar a una persona la quita de los avisos', async () => {
  await asService('select public.request_subscription($1, $2)', ['caduca@example.com', [CENTER]]);
  await asService('select public.request_subscription($1, $2)', ['sigue@example.com', [CENTER]]);
  await pool.query("update private.subscriber_centers set requested_at = now() - interval '8 days'");
  await pool.query("update private.subscriber_centers set confirmed_at = now() where subscriber_id = (select id from private.subscribers where email = 'sigue@example.com')");
  await pool.query('select private.purge_old_data()');
  const left = async () => (await pool.query("select email from private.subscribers where email in ('caduca@example.com', 'sigue@example.com')")).rows.map((r) => r.email);
  assert.deepEqual(await left(), ['sigue@example.com']);
  await joinEvent(await createEvent(), 'sigue', false);
  await organizer("select public.erase_person('sigue@example.com')");
  assert.deepEqual(await left(), []);
});

test('se escribe a quien tiene plaza o a quien espera, y solo quien gestiona la actividad', async () => {
  const id = await createEvent({ capacity: 1 });
  await joinEvent(id, 'msg1', false);
  await joinEvent(id, 'msg2', true);
  await pool.query('delete from private.emails');
  const write = (who, to, expected, by = organizer) => by('select public.send_event_message($1, $2, $3, $4, $5)', [id, to, 'Asunto', who, expected]);
  await assert.rejects(write('x', 'active', 2), /AUDIENCE_CHANGED/);
  assert.deepEqual(await mails(id), []);
  await write('Hola', 'waiting', 1);
  assert.deepEqual((await claimAll()).map((m) => [m.recipient, m.subject, m.body]), [['msg2@example.com', 'Asunto', 'Hola']]);
  await assert.rejects(anon('select public.get_audience($1)', [id]), /permission denied/);
  for (const user of [INACTIVE, randomUUID()]) {
    const by = (sql, params) => as('authenticated', user, (c) => c.query(sql, params));
    await assert.rejects(write('x', 'active', 1, by), /NOT_AUTHORIZED/);
    await assert.rejects(by('select * from public.get_audience($1)', [id]), /NOT_AUTHORIZED/);
    await assert.rejects(by('select * from public.list_notices(null, null)'), /NOT_AUTHORIZED/);
    await assert.rejects(by("select public.save_mail_text('confirmed', 'a', 'b', 'c')"), /NOT_AUTHORIZED/);
  }
  for (const table of ['subscribers', 'subscriber_links', 'messages', 'mail_texts', 'reminders']) {
    await assert.rejects(organizer(`select * from private.${table}`), /permission denied/);
    await assert.rejects(pool.query(`set role eventflow_app; select * from private.${table}`).finally(() => pool.query('reset role')), /permission denied/);
  }
});

const codeOf = async (event, who) => (await pool.query('select entry_code from public.registrations where event_id = $1 and email = $2', [event, `${who}@example.com`])).rows[0].entry_code;
const moveEvent = (id, start, end) => pool.query(`update public.events set registration_deadline = now() + $2::interval - interval '1 hour',
  starts_at = now() + $2::interval, ends_at = now() + $3::interval where id = $1`, [id, start, end]);

test('QR: desde una hora antes marca a quien tiene plaza, una sola vez, y explica todo lo demás', async () => {
  const [id, other] = [await createEvent({ capacity: 2 }), await createEvent()];
  for (const [who, wait] of [['qr1', false], ['qr2', false], ['qr3', true]]) await joinEvent(id, who, wait);
  await joinEvent(other, 'qr4', false);
  const scan = async (q, event, code) => (await q('select * from public.check_in($1, $2)', [event, code])).rows[0];
  const code = await codeOf(id, 'qr1');
  await assert.rejects(scan(organizer, id, code), /EVENT_NOT_STARTED/);
  await moveEvent(id, '50 minutes', '2 hours');

  const first = await scan(organizer, id, code);
  assert.deepEqual([first.result, first.name, first.attended, first.people], ['ok', 'Persona qr1', 1, 2]);
  assert.ok(first.arrivedAt);
  // Dos móviles a la vez, o el mismo QR otra vez: se conserva la primera hora.
  const again = await Promise.all(Array.from({ length: 5 }, () => scan(organizer, id, code)));
  for (const r of again) assert.deepEqual([r.result, r.arrivedAt, r.attended], ['already', first.arrivedAt, 1]);
  const waiting = await scan(organizer, id, await codeOf(id, 'qr3'));
  assert.deepEqual([waiting.result, waiting.name, waiting.attended], ['waiting', 'Persona qr3', 1]);
  const elsewhere = await scan(organizer, id, await codeOf(other, 'qr4'));
  assert.deepEqual([elsewhere.result, elsewhere.otherEvent, elsewhere.name, elsewhere.id], ['other', 'Prueba', null, null]);
  for (const bad of ['', 'x', '0'.repeat(32), null]) assert.equal((await scan(organizer, id, bad)).result, 'unknown');

  // Deshacer, o corregir a «No asistió», quita la hora. Marcar a mano no la pone.
  const mark = (value) => organizer('select public.set_attendance($1, $2)', [first.id, value]);
  const row = async () => (await organizer('select attendance, arrived_at from public.get_attendance_list($1) where id = $2', [id, first.id])).rows[0];
  for (const value of ['pending', 'attended', 'absent']) {
    await mark(value);
    assert.deepEqual(await row(), { attendance: value, arrived_at: null });
  }
  // Quien estaba marcado como ausente y llega tarde.
  assert.equal((await scan(organizer, id, code)).result, 'ok');

  const gone = (await pool.query("select id from public.registrations where event_id = $1 and email = 'qr2@example.com'", [id])).rows[0].id;
  const goneCode = await codeOf(id, 'qr2');
  await organizer('select public.cancel_registration($1)', [gone]);
  assert.equal((await scan(organizer, id, goneCode)).result, 'cancelled');
});

test('QR: cada rol pasa lista solo donde puede, y el código no abre nada más', async () => {
  const [helper, manager] = [await person('collaborator', [CENTER]), await person('manager', [CENTER2])];
  const id = await createEvent();
  await joinEvent(id, 'rol1', false);
  const code = await codeOf(id, 'rol1');
  const entry = async (q) => (await q('select * from public.get_entry($1)', [code])).rows[0];
  assert.deepEqual([(await entry(helper.q)).fullName, (await entry(helper.q)).open], ['Persona rol1', false]);
  assert.ok(!('email' in await entry(helper.q)));
  assert.equal(await entry(manager.q), undefined);
  await moveEvent(id, '10 minutes', '1 hour');
  await assert.rejects(manager.q('select * from public.check_in($1, $2)', [id, code]), /NOT_AUTHORIZED/);
  // Desde su propia actividad no llega a saber de quién es un QR ajeno.
  const mine = await newEvent(manager.q, CENTER2);
  await moveEvent(mine, '10 minutes', '1 hour');
  const foreign = (await manager.q('select * from public.check_in($1, $2)', [mine, code])).rows[0];
  assert.deepEqual([foreign.result, foreign.name, foreign.otherEvent], ['other', null, null]);
  assert.equal((await helper.q('select result from public.check_in($1, $2)', [id, code])).rows[0].result, 'ok');
  for (const sql of ['select * from public.get_entry($1)', "select * from public.check_in(gen_random_uuid(), $1)"]) await assert.rejects(anon(sql, [code]), /permission denied/);
  // No sirve como enlace privado.
  assert.equal((await service('select * from public.get_own_registration($1)', [code])).rowCount, 0);
  await organizer("update public.events set status = 'cancelled' where id = $1", [id]);
  await assert.rejects(organizer('select * from public.check_in($1, $2)', [id, code]), /EVENT_CANCELLED/);
});

test('marcar de una vez a quien no ha venido: solo tras empezar y solo si son las que se dijo', async () => {
  const id = await createEvent();
  for (const who of ['resto1', 'resto2', 'resto3']) await joinEvent(id, who, false);
  await moveEvent(id, '30 minutes', '1 hour');
  await organizer('select * from public.check_in($1, $2)', [id, await codeOf(id, 'resto1')]);
  const rest = (n) => organizer('select public.mark_rest_absent($1, $2)', [id, n]);
  await assert.rejects(rest(2), /EVENT_NOT_STARTED/);
  await moveEvent(id, '-30 minutes', '1 hour');
  await assert.rejects(rest(3), /AUDIENCE_CHANGED/);
  const count = async () => (await organizer('select attended, absent, pending from public.event_stats where event_id = $1', [id])).rows[0];
  assert.deepEqual(Object.values(await count()).map(Number), [1, 0, 2]);
  await rest(2);
  assert.deepEqual(Object.values(await count()).map(Number), [1, 2, 0]);
  const { q } = await person('manager', [CENTER2]);
  await assert.rejects(q('select public.mark_rest_absent($1, 0)', [id]), /NOT_AUTHORIZED/);
});

/** Una actividad que terminó ayer, con las personas indicadas marcadas como asistentes. */
async function pastVisit(names, attended = names) {
  const id = await createEvent();
  const hashes = {};
  for (const who of names) {
    hashes[who] = randomUUID().replaceAll('-', '').repeat(2);
    await asService('select public.register_for_event($1,$2,$3,$4,$5,false)', [id, `Persona ${who}`, `${who}@example.com`, CENTER, hashes[who]]);
  }
  await moveEvent(id, '-50 hours', '-49 hours');
  for (const who of attended) await pool.query("update public.registrations set attendance = 'attended' where event_id = $1 and email = $2", [id, `${who}@example.com`]);
  return { id, hashes };
}
const say = (hash, rating, comment = '') => asService('select public.save_own_review($1, $2, $3)', [hash, rating, comment]);
const visit = async (hash) => (await asService('select * from public.get_own_visit($1)', [hash])).rows[0];

test('opiniones: solo quien vino, dentro del plazo, y sin nombres ni antes de tres', async () => {
  const { id, hashes: h } = await pastVisit(['op1', 'op2', 'op3', 'op4'], ['op1', 'op2', 'op3']);
  assert.deepEqual([(await visit(h.op1)).canReview, (await visit(h.op1)).entryCode, (await visit(h.op4)).canReview], [true, null, false]);
  await assert.rejects(say(h.op4, 5), /REVIEW_CLOSED/);
  await assert.rejects(say('f'.repeat(64), 5), /REGISTRATION_NOT_FOUND/);
  for (const [n, text] of [[0, ''], [6, ''], [null, ''], [3, 'x'.repeat(501)]]) await assert.rejects(say(h.op1, n, text), /INVALID_DATA/);
  await say(h.op1, 2, ' Regular ');
  await say(h.op1, 4, 'Bien'); // Cambiarla no suma otra.
  await say(h.op2, 5);
  const seen = async (q = organizer) => (await q('select * from public.get_event_reviews($1)', [id])).rows[0];
  assert.deepEqual([(await seen()).total, (await seen()).attended, (await seen()).counts, (await seen()).comments], [2, 3, null, null]);
  const totals = async (q = organizer) => (await q('select total, points from public.get_review_totals() where "eventId" = $1', [id])).rows[0];
  assert.deepEqual(await totals(), { total: 2, points: null });
  await say(h.op3, 5, 'Genial');
  const { counts, comments } = await seen();
  assert.deepEqual(counts, [0, 0, 0, 1, 2]);
  assert.deepEqual(comments.map((c) => [c.rating, c.comment]), [[5, 'Genial'], [4, 'Bien']]);
  assert.deepEqual(Object.keys(comments[0]).sort(), ['comment', 'id', 'rating']);
  assert.deepEqual(await totals(), { total: 3, points: 14 });
  assert.equal((await pool.query('select 1 from public.registrations where id = any($1)', [comments.map((c) => c.id)])).rowCount, 0);

  const [helper, outside] = [await person('collaborator', [CENTER]), await person('manager', [CENTER2])];
  for (const { q } of [helper, outside]) {
    await assert.rejects(seen(q), /NOT_AUTHORIZED/);
    await assert.rejects(q('select public.remove_review_comment($1, $2)', [id, comments[0].id]), /NOT_AUTHORIZED/);
  }
  await assert.rejects(totals(helper.q), /NOT_AUTHORIZED/);
  assert.equal(await totals(outside.q), undefined);

  // Borrar el comentario conserva la nota, y no vuelve aunque la persona cambie su opinión.
  await organizer('select public.remove_review_comment($1, $2)', [id, comments[0].id]);
  await assert.rejects(organizer('select public.remove_review_comment($1, $2)', [id, comments[0].id]), /COMMENT_NOT_FOUND/);
  await say(h.op3, 4, 'Otra vez');
  assert.deepEqual([(await seen()).counts, (await seen()).comments.map((c) => c.comment)], [[0, 0, 0, 2, 1], ['Bien']]);
  assert.equal((await visit(h.op3)).commentRemoved, true);

  // Al corregir la lista deja de contar; al vencer el plazo ya no se cambia.
  await pool.query("update public.registrations set attendance = 'absent' where event_id = $1 and email = 'op2@example.com'", [id]);
  assert.equal((await seen()).total, 2);
  await moveEvent(id, '-20 days', '-19 days');
  await assert.rejects(say(h.op1, 1), /REVIEW_CLOSED/);
  assert.equal((await visit(h.op1)).rating, 4);

  // Si la persona pide que se borren sus datos, su opinión también se borra.
  await organizer('select public.erase_person($1)', ['op1@example.com']);
  assert.equal((await seen()).total, 1);
});

test('correo de opinión: uno por persona que vino, nunca por lo anterior a activarlo', async () => {
  await pool.query('delete from private.emails');
  await pool.query("update public.organizations set reviews_since = now() - interval '5 days'");
  const { id, hashes } = await pastVisit(['pide1', 'pide2', 'pide3'], ['pide1', 'pide2']);
  await pool.query('delete from private.emails');
  const queue = async () => { await pool.query('select private.queue_reviews()'); return mails(id); };
  assert.deepEqual(await queue(), ['review pide1', 'review pide2']);
  assert.equal((await queue()).length, 2); // No se repite.
  const claim = async () => (await pool.query('select * from private.claim_emails(300)')).rows.filter((m) => m.event_id === id);
  assert.equal((await claim()).length, 0); // Se pasó lista tarde: diez minutos para corregir un error.
  await pool.query('update private.emails set next_attempt_at = now()');
  await say(hashes.pide2, 5); // Ya ha opinado: no hace falta pedírselo.
  assert.deepEqual((await claim()).map((m) => [m.kind, m.recipient]), [['review', 'pide1@example.com']]);
  // Desmarcar a alguien antes de que salga lo retira.
  await pool.query("update public.registrations set attendance = 'absent' where event_id = $1", [id]);
  await claim();
  assert.deepEqual(await mails(id), []);

  const save = (on) => organizer('select public.save_review_settings($1, $2)', [on, '09:30']);
  const { q } = await person('manager', [CENTER]);
  await assert.rejects(q('select public.save_review_settings(true, $1)', ['09:30']), /NOT_AUTHORIZED/);
  await pool.query("update public.registrations set attendance = 'attended' where event_id = $1", [id]);
  await save(false);
  assert.deepEqual(await queue(), []);
  assert.equal((await visit(hashes.pide1)).canReview, false);
  await save(true); // Al volver a activarlo no se escribe por lo ya pasado.
  assert.deepEqual(await queue(), []);
  assert.deepEqual((await q('select * from public.get_review_settings()')).rows, [{ enabled: true, time: '09:30' }]);
  await pool.query("update public.organizations set reviews_since = now() - interval '5 days'");
  await pool.query('update public.events set ask_review = false where id = $1', [id]);
  assert.deepEqual(await queue(), []);
});
