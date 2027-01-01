// Reglas de instalaciones, series y cuentas de participante contra un PostgreSQL real y temporal.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import pg from 'pg';
import { prepareDatabase, removeLocalPostgres, startLocalPostgres } from '../scripts/local-postgres.mjs';

const ORG = '00000000-0000-4000-8000-00000000000a';
const SANSE = '00000000-0000-4000-8000-000000000001';
const ALCO = '00000000-0000-4000-8000-000000000002';
const people = { admin: randomUUID(), manager: randomUUID(), organizer: randomUUID(), other: randomUUID(), collaborator: randomUUID() };
let server, pool, dir;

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
const by = (who, sql, params) => as('authenticated', people[who], async (c) => (await c.query(sql, params)).rows);
const service = (sql, params) => as('service_role', null, async (c) => (await c.query(sql, params)).rows);
const root = async (sql, params) => (await pool.query(sql, params)).rows;
const hash = (text) => createHash('sha256').update(text).digest('hex');
const claim = (limit = 300) => as('eventflow_app', null, async (c) => (await c.query('select * from private.claim_emails($1)', [limit])).rows);
const finish = (id, sent = true) => as('eventflow_app', null, (c) => c.query('select private.finish_email($1, $2)', [id, sent]));

/** Mañana a las 0:00 UTC más `day` días y `hour` horas. */
const at = (day, hour) => new Date(Math.ceil(Date.now() / 864e5) * 864e5 + day * 864e5 + hour * 36e5);
async function place(name, { center = SANSE, who = 'admin', shared = false } = {}) {
  await by(who, `select public.save_place(null, $1, $2, 'pista', 12, 'Calle de ejemplo, 1', 'Calle de ejemplo, 1', $3)`, [center, name, shared]);
  return (await root('select id from public.places where name = $1', [name]))[0].id;
}
const event = async (placeId, day, from, to, { who = 'admin', status = 'published', center = SANSE, series = null, capacity = 10, name = 'Actividad' } = {}) => (await by(who,
  `insert into public.events (center_id, name, category, location, contact, starts_at, ends_at, registration_deadline, capacity, status, place_id, series_id)
   values ($1, $2, 'deporte', 'Escrito a mano', 'eventos@example.com', $3, $4, $3, $5, $6, $7, $8) returning *`,
  [center, name, at(day, from), at(day, to), capacity, status, placeId, series]))[0];
const join_ = (events, email, { waitlist = [], name = 'Persona Ficticia', center = SANSE } = {}) => service(
  'select public.register_for_dates($1, $2, $3, $4, $5, $6)', [events, events.map(() => hash(randomUUID())), waitlist, name, email, center]);

before(async () => {
  dir = await mkdtemp(join(tmpdir(), 'eventflow-repeat-'));
  server = await startLocalPostgres(dir, 54973);
  await prepareDatabase(server);
  pool = new pg.Pool({ connectionString: server.adminUrl, max: 10 });
  await pool.query('delete from public.registrations; delete from public.events');
  for (const [role, id] of Object.entries(people)) {
    await pool.query('insert into accounts.users (id, email) values ($1, $2)', [id, `${role}@example.com`]);
    await pool.query('insert into public.organizers (id, organization_id, role, full_name) values ($1, $2, $3, $4)', [id, ORG, role === 'other' ? 'organizer' : role, `Ficticio ${role}`]);
    if (role !== 'admin') await pool.query('insert into public.organizer_centers values ($1, $2)', [id, SANSE]);
  }
});
after(async () => {
  await pool?.end();
  await server?.stop();
  if (dir) await removeLocalPostgres(dir);
});

test('crean y cambian instalaciones la administración y el responsable del centro, nadie más', async () => {
  await place('Pista A', { who: 'manager' });
  await assert.rejects(place('Campo ajeno', { who: 'manager', center: ALCO }), /NOT_AUTHORIZED/);
  await assert.rejects(place('Pista B', { who: 'organizer' }), /NOT_AUTHORIZED/);
  await assert.rejects(place('pista a'), /PLACE_EXISTS/);
  await place('Campo de Alcobendas', { center: ALCO });
  assert.deepEqual((await by('organizer', 'select name from public.places')).map((p) => p.name), ['Pista A'], 'quien organiza solo ve las de sus centros');
  assert.equal((await by('collaborator', 'select 1 from public.places')).length, 0);
  assert.equal((await service('select 1').then(() => service('select 1 from public.places'), () => []).catch(() => [])).length, 0);
  await assert.rejects(by('organizer', `update public.places set name = 'Otra'`), /permission denied/);
});

test('la actividad toma el nombre y el mapa de su instalación, y solo de una de su centro', async () => {
  const id = await place('Pista C');
  const e = await event(id, 1, 10, 11);
  assert.equal(e.location, 'Pista C');
  assert.equal(e.map_target, 'Calle de ejemplo, 1');
  await assert.rejects(event(id, 2, 10, 11, { center: ALCO }), /INVALID_PLACE/);
  await join_([e.id], 'nombre@example.com');
  await root('update private.emails set sent_at = now()');
  await by('admin', `select public.save_place($1, null, 'Pista C cubierta', 'pista', null, '', null, false)`, [id]);
  const [after] = await root('select location, map_target from public.events where id = $1', [e.id]);
  assert.deepEqual(after, { location: 'Pista C cubierta', map_target: null });
  assert.equal((await root(`select 1 from private.emails where kind = 'changed'`)).length, 0, 'cambiar el nombre no es un cambio de lugar');
});

test('dos actividades publicadas no coinciden; los borradores no ocupan', async () => {
  const id = await place('Pista D');
  await event(id, 1, 10, 12);
  await assert.rejects(event(id, 1, 11, 13), (e) => e.message === 'PLACE_BUSY' && /^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(e.detail));
  const draft = await event(id, 1, 11, 13, { status: 'draft', who: 'organizer' });
  await assert.rejects(by('organizer', `update public.events set status = 'published' where id = $1`, [draft.id]), /PLACE_BUSY/);
  await event(id, 1, 12, 13, { name: 'Justo después' });
  const moved = await event(id, 2, 10, 12);
  await assert.rejects(by('admin', 'update public.events set starts_at = $2, registration_deadline = $2, ends_at = $3 where id = $1', [moved.id, at(1, 9), at(1, 11)]), /PLACE_BUSY/);
  await by('admin', `update public.events set status = 'cancelled' where id = $1`, [moved.id]);
  await event(id, 2, 10, 12, { name: 'En el hueco de la cancelada' });
});

test('si dos personas publican a la vez en el mismo hueco, solo entra una', async () => {
  const id = await place('Pista E');
  const results = await Promise.allSettled(Array.from({ length: 6 }, () => event(id, 1, 10, 12)));
  assert.equal(results.filter((r) => r.status === 'fulfilled').length, 1);
  assert.ok(results.filter((r) => r.status === 'rejected').every((r) => r.reason.message === 'PLACE_BUSY'));
});

test('cerrar impide publicar; reservar también, salvo que se comparta; nada se cancela solo', async () => {
  const id = await place('Pista F');
  const before = await event(id, 3, 10, 11);
  const block = (who, place, kind, day) => by(who, 'select public.add_place_block($1, $2, $3, $4, $5)', [place, kind, at(day, 0), at(day, 23), 'Motivo ficticio']);
  await assert.rejects(block('organizer', id, 'closed', 3), /NOT_AUTHORIZED/);
  await block('manager', id, 'closed', 3);
  assert.equal((await root('select status from public.events where id = $1', [before.id]))[0].status, 'published');
  await by('admin', `update public.events set description = 'Se puede corregir' where id = $1`, [before.id]);
  await assert.rejects(event(id, 3, 12, 13), /PLACE_CLOSED/);
  await block('manager', id, 'reserved', 4);
  await assert.rejects(event(id, 4, 12, 13), /PLACE_RESERVED/);
  const shared = await place('Pabellón compartido', { shared: true });
  await block('manager', shared, 'reserved', 4);
  await event(shared, 4, 12, 13);
  await event(shared, 4, 12, 13);
  await block('manager', shared, 'closed', 5);
  await assert.rejects(event(shared, 5, 12, 13), /PLACE_CLOSED/);
  const [{ id: closed }] = await root(`select id from public.place_blocks where place_id = $1 and kind = 'closed'`, [id]);
  await assert.rejects(by('organizer', 'select public.remove_place_block($1)', [closed]), /NOT_AUTHORIZED/);
  await by('manager', 'select public.remove_place_block($1)', [closed]);
  await event(id, 3, 12, 13);
});

test('una instalación con actividades se desactiva, no se borra', async () => {
  const id = await place('Pista G');
  const e = await event(id, 1, 10, 11);
  await assert.rejects(by('manager', 'select public.delete_place($1)', [id]), /PLACE_IN_USE/);
  await by('manager', 'select public.set_place_active($1, false)', [id]);
  await assert.rejects(event(id, 2, 10, 11), /INVALID_PLACE/);
  await by('admin', `update public.events set description = 'Sigue en su sitio' where id = $1`, [e.id]);
  const empty = await place('Pista vacía');
  await by('manager', 'select public.delete_place($1)', [empty]);
});

test('la ocupación enseña lo publicado de sus centros, sin borradores', async () => {
  const id = await place('Pista H');
  await event(id, 6, 10, 11, { name: 'Publicada' });
  await event(id, 6, 12, 13, { name: 'Borrador ajeno', status: 'draft' });
  const see = async (who) => (await by(who, 'select * from public.list_occupancy($1, $2, $3)', [SANSE, at(6, 0), at(7, 0)])).filter((o) => o.placeId === id);
  assert.deepEqual((await see('organizer')).map((o) => [o.name, o.mine]), [['Publicada', false]]);
  assert.equal((await see('collaborator')).length, 0);
  assert.equal((await by('organizer', 'select * from public.list_occupancy($1, $2, $3)', [ALCO, at(0, 0), at(9, 0)])).length, 0);
});

const series = async (who = 'organizer') => (await by(who, `insert into public.series (center_id, frequency, weekdays, opens_before) values ($1, 'weekly', '{4}', 7) returning id`, [SANSE]))[0].id;
/** Cambia varias fechas en una sola transacción, como hace la aplicación. */
const together = (who, sql, params) => as('authenticated', people[who], async (c) => {
  await c.query(`select set_config('eventflow.batch', gen_random_uuid()::text, true), set_config('eventflow.quiet', '1', true)`);
  await c.query('set constraints all deferred');
  await c.query(sql, params);
  await c.query('set constraints all immediate');
});

test('una serie es de quien la crea; quien administra el centro puede añadir fechas sin quitársela', async () => {
  const id = await series();
  const first = await event(null, 8, 18, 19, { who: 'organizer', series: id });
  await assert.rejects(event(null, 15, 18, 19, { who: 'other', series: id }), /NOT_AUTHORIZED/);
  assert.equal((await by('other', 'select 1 from public.series')).length, 0);
  await event(null, 15, 18, 19, { who: 'manager', series: id });
  await by('manager', `select public.log_series($1, 'dates_added', 1)`, [first.id]);
  assert.equal((await by('organizer', 'select 1 from public.events where series_id = $1', [id])).length, 2);
  const [log] = await root(`select action, target from public.activity_log order by id desc limit 1`);
  assert.deepEqual(log, { action: 'series_dates_added', target: '1' });
  await assert.rejects(by('other', `select public.log_series($1, 'updated', 1)`, [first.id]), /NOT_AUTHORIZED/);
});

test('mover una semana todas las fechas no choca consigo misma', async () => {
  const id = await series('admin');
  const court = await place('Pista I');
  for (const day of [8, 15, 22]) await event(court, day, 18, 19, { series: id });
  const week = `update public.events set starts_at = starts_at + interval '7 days', ends_at = ends_at + interval '7 days', registration_deadline = registration_deadline + interval '7 days' where series_id = $1`;
  await together('admin', week, [id]);
  await event(court, 36, 18, 19, { name: 'De otra persona' });
  await assert.rejects(together('admin', week, [id]), /PLACE_BUSY/);
});

test('un cambio en varias fechas es un solo correo por persona', async () => {
  const id = await series('admin');
  const dates = [];
  for (const day of [8, 15, 22]) dates.push(await event(null, day, 18, 19, { series: id }));
  const ids = dates.map((d) => d.id);
  await root('delete from private.emails');
  await join_(ids, 'varias@example.com');
  await join_([ids[1]], 'una@example.com');
  const confirmed = await claim();
  assert.deepEqual(confirmed.map((m) => [m.recipient, m.items?.length]), [['varias@example.com', 3], ['una@example.com', 1]]);
  assert.ok(confirmed[0].items.every((i) => i.place === null && i.facts.location === 'Escrito a mano'));
  for (const m of confirmed) await finish(m.id);
  assert.equal((await root('select private.sent_today() as n'))[0].n, 2, 'el límite cuenta correos, no fechas');
  assert.equal((await claim()).length, 0);

  await root('delete from private.emails');
  await together('admin', `update public.events set starts_at = starts_at + interval '30 minutes' where series_id = $1`, [id]);
  await root('update private.emails set next_attempt_at = now()');
  const changed = await claim();
  assert.deepEqual(changed.map((m) => [m.kind, m.recipient, m.items.length]), [['changed', 'varias@example.com', 3], ['changed', 'una@example.com', 1]]);
  assert.ok(changed[0].items.every((i) => i.before.startsAt < i.facts.startsAt));
  // Si falla, se repite el mismo correo y los demás siguen dentro.
  await finish(changed[0].id, false);
  await root('update private.emails set next_attempt_at = now() where id = $1', [changed[0].id]);
  assert.deepEqual((await claim()).map((m) => m.items.length), [3]);

  await root('delete from private.emails');
  await together('admin', `update public.events set status = 'cancelled', cancel_reason = 'Obras' where id = any($1)`, [[ids[1], ids[2]]]);
  assert.deepEqual((await claim()).map((m) => [m.kind, m.recipient, m.items.length, m.body]), [['cancelled', 'varias@example.com', 2, 'Obras'], ['cancelled', 'una@example.com', 1, 'Obras']]);
  assert.equal((await root(`select count(*)::int as n from public.registrations where event_id = $1 and status = 'active'`, [ids[0]]))[0].n, 1);
});

test('apuntarse a varias fechas es todo o nada, y dice cuál falla', async () => {
  const id = await series('admin');
  const [a, b, c] = [await event(null, 8, 18, 19, { series: id, capacity: 1 }), await event(null, 15, 18, 19, { series: id }), await event(null, 22, 18, 19, { series: id })];
  await join_([a.id], 'primera@example.com');
  await assert.rejects(join_([b.id, a.id], 'segunda@example.com'), (e) => e.message === 'EVENT_FULL' && e.detail === a.id);
  assert.equal((await root(`select 1 from public.registrations where email = 'segunda@example.com'`)).length, 0);
  await join_([b.id, a.id], 'segunda@example.com', { waitlist: [a.id] });
  assert.deepEqual((await root(`select event_id, status from public.registrations where email = 'segunda@example.com' order by status`)).map((r) => [r.event_id, r.status]), [[b.id, 'active'], [a.id, 'waiting']]);
  await assert.rejects(join_([b.id, c.id], 'segunda@example.com'), (e) => e.message === 'ALREADY_REGISTERED' && e.detail === b.id);
  await assert.rejects(join_([c.id, c.id], 'repetida@example.com'), /INVALID_DATA/);
  await assert.rejects(by('admin', `select public.register_for_dates($1, $2, '{}', 'x', 'x@example.com', $3)`, [[c.id], [hash('x')], SANSE]), /permission denied/);
});

/** Pide el enlace, lo «recibe» y entra. */
async function signIn(email) {
  await service('select public.request_login($1)', [email]);
  const [{ id }] = await root(`select m.id from private.emails m join private.participants p on p.id = m.participant_id where p.email = $1 and m.sent_at is null`, [email]);
  const [link, session] = [hash(randomUUID()), hash(randomUUID())];
  await as('eventflow_app', null, (c) => c.query('select private.add_login_link($1, $2)', [id, link]));
  await finish(id);
  assert.equal((await service('select public.get_login($1) as email', [link]))[0].email, email);
  assert.equal((await service('select public.use_login($1, $2) as ok', [link, session]))[0].ok, true);
  return { session, link };
}

test('se entra con un enlace de un solo uso, y cada persona ve solo lo suyo', async () => {
  const mine = await event(null, 8, 18, 19), others = await event(null, 9, 18, 19);
  await join_([mine.id], 'cuenta@example.com', { name: 'Persona Con Cuenta' });
  await join_([others.id], 'ajena@example.com');
  const { session, link } = await signIn('cuenta@example.com');
  assert.equal((await service('select public.use_login($1, $2) as ok', [link, hash('otra')]))[0].ok, false, 'el enlace no sirve dos veces');
  const [person] = await service('select * from public.get_participant($1)', [session]);
  assert.deepEqual([person.email, person.fullName, person.centerId], ['cuenta@example.com', 'Persona Con Cuenta', SANSE]);
  const list = await service('select * from public.get_own_activities($1)', [session]);
  assert.deepEqual(list.map((a) => a.eventId), [mine.id]);
  assert.match(list[0].entryCode, /^[0-9a-f]{32}$/);

  const [foreign] = await root(`select id from public.registrations where email = 'ajena@example.com'`);
  const own = (key) => service('select event_id from public.get_own_registration($1)', [key]);
  assert.deepEqual((await own(`${session}:${list[0].id}`)).map((r) => r.event_id), [mine.id]);
  assert.equal((await own(`${session}:${foreign.id}`)).length, 0, 'con mi sesión no se llega a la inscripción de otra persona');
  assert.equal((await own(`${hash('inventada')}:${list[0].id}`)).length, 0);
  await assert.rejects(service(`select public.release_own_registration($1, 'active')`, [`${session}:${foreign.id}`]), /REGISTRATION_NOT_FOUND/);

  await service('select public.end_participant_session($1)', [session]);
  assert.equal((await service('select * from public.get_own_activities($1)', [session])).length, 0);
  assert.equal((await own(`${session}:${list[0].id}`)).length, 0);
});

test('un enlace o una sesión caducados no sirven', async () => {
  const { session } = await signIn('caduca@example.com');
  await root(`update private.participant_sessions set expires_at = now() - interval '1 second' where session_hash = $1`, [session]);
  assert.equal((await service('select * from public.get_participant($1)', [session])).length, 0);
  const late = hash('tarde');
  await root(`insert into private.participant_links select $1, id, now() - interval '1 second' from private.participants where email = 'caduca@example.com'`, [late]);
  assert.equal((await service('select public.get_login($1) as email', [late]))[0].email, null);
  assert.equal((await service('select public.use_login($1, $2) as ok', [late, hash('s')]))[0].ok, false);
  for (const role of ['anon', 'authenticated']) await assert.rejects(as(role, people.admin, (c) => c.query(`select public.get_participant('x')`)), /permission denied/);
  for (const table of ['participants', 'participant_links', 'participant_sessions']) {
    for (const role of ['anon', 'authenticated', 'service_role']) await assert.rejects(as(role, people.admin, (c) => c.query(`select 1 from private.${table}`)), /permission denied/);
  }
});

test('cambiar los datos llega a lo que viene, no a lo pasado; borrar la cuenta conserva las plazas', async () => {
  const next = await event(null, 8, 18, 19), past = await event(null, 1, 18, 19);
  await join_([next.id, past.id], 'datos@example.com', { name: 'Nombre Antiguo' });
  await root(`update public.events set registration_deadline = now() - interval '3 hours', starts_at = now() - interval '2 hours', ends_at = now() - interval '1 hour' where id = $1`, [past.id]);
  const { session } = await signIn('datos@example.com');
  await service('select public.save_own_details($1, $2, $3)', [session, 'Nombre Nuevo', ALCO]);
  const names = Object.fromEntries((await root(`select event_id, full_name from public.registrations where email = 'datos@example.com'`)).map((r) => [r.event_id, r.full_name]));
  assert.deepEqual(names, { [next.id]: 'Nombre Nuevo', [past.id]: 'Nombre Antiguo' });
  await assert.rejects(service('select public.save_own_details($1, $2, $3)', [session, 'x', randomUUID()]), /INVALID_CENTER/);

  await service('select public.set_own_announcements($1, true)', [session]);
  assert.deepEqual((await service('select announcements from public.get_participant($1)', [session]))[0].announcements.length, 1);
  await service('select public.delete_participant($1)', [session]);
  assert.equal((await root(`select 1 from private.participants where email = 'datos@example.com'`)).length, 0);
  assert.equal((await root(`select 1 from private.subscribers where email = 'datos@example.com'`)).length, 0);
  assert.equal((await root(`select 1 from public.registrations where email = 'datos@example.com' and status = 'active'`)).length, 2);
  await assert.rejects(service('select public.save_own_details($1, $2, $3)', [session, 'x', ALCO]), /NOT_SIGNED_IN/);
});

test('borrar a una persona borra su cuenta, y las cuentas sin usar caducan', async () => {
  const e = await event(null, 8, 18, 19);
  await join_([e.id], 'borrar@example.com');
  await signIn('borrar@example.com');
  await by('admin', `select public.erase_person('borrar@example.com')`);
  assert.equal((await root(`select 1 from private.participants where email = 'borrar@example.com'`)).length, 0);

  await service(`select public.request_login('nunca-entro@example.com')`);
  await signIn('antigua@example.com');
  await root(`update private.emails set attempts = 3 where sent_at is null`);
  await root(`update private.participants set created_at = now() - interval '2 years', last_seen_at = now() - interval '2 years' where email in ('nunca-entro@example.com', 'antigua@example.com')`);
  const left = async () => (await root(`select email from private.participants where email in ('nunca-entro@example.com', 'antigua@example.com')`)).map((p) => p.email);
  await as('eventflow_app', null, (c) => c.query('select private.purge_old_data()'));
  assert.deepEqual(await left(), ['antigua@example.com'], 'sin plazo fijado no se borra ninguna cuenta usada');
  await root('update public.organizations set keep_registrations = 12');
  await as('eventflow_app', null, (c) => c.query('select private.purge_old_data()'));
  assert.deepEqual(await left(), []);
});

const details = (who, id, { sport = null, text = '', at: p = [null, null, null, null, null], hours = [], photos = [] } = {}) => by(who,
  'select public.save_place_details($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)', [id, sport, text, ...p, JSON.stringify(hours), JSON.stringify(photos)]);
const photoOf = async (who) => (await by(who, 'insert into public.photos (id, width, height) values ($1, 800, 600) returning id', [randomUUID()]))[0].id;

test('los deportes de antes tienen icono y color, y Vóley playa se añade sin tocar Voleibol', async () => {
  const sports = await root('select name, icon, color, active from public.sports');
  assert.equal(sports.length, 8);
  assert.ok(sports.every((s) => s.icon !== 'trofeo' && s.color !== '#9fb4c8' && s.active));
  assert.equal(sports.filter((s) => s.icon === 'voleibol').length, 2);
});

test('una instalación guarda deporte, horario, fotos y sitio, y solo los cambia quien gestiona su centro', async () => {
  const id = await place('Pista del mapa', { who: 'manager' });
  const [sport] = await root("select id from public.sports where name = 'Vóley playa'");
  const photo = await photoOf('manager');
  const full = { sport: sport.id, text: ' Dos pistas ', at: [.5, .4, .52, .41, .3], hours: [{ weekday: 1, opens: '09:00', closes: '24:00' }], photos: [{ id: photo, alt: 'Red', x: 20, y: 80 }] };
  await details('manager', id, full);
  const [saved] = await root('select sport_id, description, map_x, frame_size from public.places where id = $1', [id]);
  assert.deepEqual(saved, { sport_id: sport.id, description: 'Dos pistas', map_x: .5, frame_size: .3 });
  assert.equal((await by('organizer', 'select 1 from public.place_hours where place_id = $1', [id])).length, 1);
  assert.equal((await by('organizer', 'select 1 from public.photos where id = $1', [photo])).length, 1, 'quien organiza en el centro ve la foto');
  assert.equal((await by('collaborator', 'select 1 from public.place_photos')).length, 0);
  assert.equal((await by('collaborator', 'select 1 from public.photos where id = $1', [photo])).length, 0);
  await assert.rejects(details('organizer', id), /NOT_AUTHORIZED/);
  await assert.rejects(by('manager', 'delete from public.place_hours'), /permission denied/);
  const far = await place('Campo del mapa', { center: ALCO });
  await assert.rejects(details('manager', far), /NOT_AUTHORIZED/);
  // La foto la ha subido otra persona, pero ya estaba puesta: se conserva. En otro sitio no se puede usar.
  await details('admin', id, full);
  await assert.rejects(details('admin', far, { photos: full.photos }), /INVALID_PHOTO/);
  for (const bad of [{ at: [.5, .4, null, null, null] }, { at: [1.2, .4, .5, .4, .3] }, { hours: [{ weekday: 1, opens: '12:00', closes: '09:00' }] }, { hours: [{ weekday: 8, opens: '09:00', closes: '10:00' }] }]) {
    await assert.rejects(details('admin', id, { ...full, ...bad }), /INVALID_DATA/);
  }
  assert.equal((await root('select 1 from public.place_hours where place_id = $1', [id])).length, 1, 'un error no deja nada a medias');
  // Una foto en uso no se borra, aunque sea antigua; al quitarla, sí.
  await root("update public.photos set created_at = now() - interval '2 days' where id = $1", [photo]);
  assert.equal((await by('admin', 'select * from public.delete_unused_photos()')).length, 0);
  await details('admin', id, { ...full, photos: [] });
  assert.equal((await by('admin', 'select * from public.delete_unused_photos()')).length, 1);
  await by('admin', 'select public.delete_place($1)', [id]);
  assert.equal((await root('select 1 from public.place_hours where place_id = $1', [id])).length, 0);
});

test('el aspecto de un deporte solo lo cambia la administración, y uno desactivado no se pone en otra instalación', async () => {
  const look = 'select public.save_sport_details($1, $2, $3, $4, $5, $6, $7, 50, 50) as id';
  const [{ id }] = await by('admin', "select public.save_sport(null, 'Tenis') as id");
  const photo = await photoOf('admin');
  await by('admin', look, [id, 'Individual o dobles', 'tenis', '#ff8a5c', 'pista', photo, 'Raqueta']);
  await assert.rejects(by('manager', look, [id, '', 'tenis', '#ff8a5c', 'pista', null, null]), /NOT_AUTHORIZED/);
  await assert.rejects(by('admin', look, [id, '', 'tenis', 'rojo', 'pista', null, null]), /INVALID_DATA/);
  await assert.rejects(by('admin', look, [id, '', 'tenis', '#ff8a5c', 'pista', photo, ' ']), /INVALID_DATA/);
  await root("update public.photos set created_at = now() - interval '2 days' where id = $1", [photo]);
  assert.equal((await by('admin', 'select * from public.delete_unused_photos()')).length, 0);
  const [one, two] = [await place('Tenis 1'), await place('Tenis 2')];
  await details('admin', one, { sport: id });
  await by('admin', 'select public.set_sport_active($1, false)', [id]);
  await details('admin', one, { sport: id });
  await assert.rejects(details('admin', two, { sport: id }), /INVALID_SPORT/);
});

test('la web pública solo ve las instalaciones activas y colocadas, sin datos internos', async () => {
  const seen = async () => (await as('anon', null, (c) => c.query('select * from public.get_public_places()'))).rows;
  const [sport] = await root("select id from public.sports where name = 'Pádel'");
  const id = await place('Pista pública');
  assert.ok(!(await seen()).some((p) => p.id === id), 'sin colocar no se ve');
  await details('admin', id, { sport: sport.id, text: 'Dos pistas', at: [.5, .4, .52, .41, .3], hours: [{ weekday: 1, opens: '09:00', closes: '24:00' }] });
  await root("insert into public.place_blocks (place_id, kind, starts_at, ends_at, reason) values ($1, 'closed', now() - interval '1 hour', now() + interval '1 hour', 'Motivo interno')", [id]);
  const found = (await seen()).find((p) => p.id === id);
  assert.deepEqual([found.sport_name, found.icon, found.map_x, found.frame_size, found.hours], ['Pádel', 'padel', .5, .3, [{ weekday: 1, opens: '09:00', closes: '24:00' }]]);
  assert.ok(found.closed_until > new Date());
  assert.deepEqual(found.photos, []);
  assert.ok(!JSON.stringify(found).includes('Motivo interno') && !('capacity' in found) && !('kind' in found));
  for (const table of ['places', 'place_hours', 'place_photos', 'place_blocks', 'sports']) {
    await assert.rejects(as('anon', null, (c) => c.query(`select * from public.${table}`)), /permission denied/, table);
  }
  const played = await event(id, 40, 10, 11);
  assert.equal((await as('anon', null, (c) => c.query('select place_id from public.get_public_events() where id = $1', [played.id]))).rows[0].place_id, id);
  await root('update public.places set active = false where id = $1', [id]);
  assert.ok(!(await seen()).some((p) => p.id === id), 'desactivada no se ve');
  await root('update public.places set active = true where id = $1', [id]);
  await root('update public.centers set active = false where id = $1', [SANSE]);
  assert.ok(!(await seen()).some((p) => p.id === id), 'de un centro desactivado no se ve');
  await root('update public.centers set active = true where id = $1', [SANSE]);
});
