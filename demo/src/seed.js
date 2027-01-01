// Datos INVENTADOS. Las fechas se calculan al abrir la demo: siempre hay actividades próximas.
import pista from '../../app/images/pista.jpg';
import { hashPassword } from '../../lib/password.mjs';
import { savePhoto } from '../../lib/photos';
import { asOwner } from './database.js';

export const PASSWORD = 'demo-eventflow';
export const ACCOUNTS = [
  { email: 'administracion@example.com', name: 'Alex Demo', role: 'admin', label: 'Administración', centers: [] },
  { email: 'responsable@example.com', name: 'Noa Demo', role: 'manager', label: 'Responsable de centro', centers: [0] },
  { email: 'organiza@example.com', name: 'Cruz Demo', role: 'organizer', label: 'Organización', centers: [0, 1] },
  { email: 'colabora@example.com', name: 'Mar Demo', role: 'collaborator', label: 'Colaboración', centers: [0] },
];
const ORGANIZATION = '00000000-0000-4000-8000-00000000000a';
const CENTERS = [['00000000-0000-4000-8000-000000000001', 'San Sebastián de los Reyes'], ['00000000-0000-4000-8000-000000000002', 'Alcobendas']];
const PEOPLE = ['Adri', 'Álex', 'Andrea', 'Ariel', 'Cris', 'Dani', 'Eli', 'Fran', 'Gael', 'Izan', 'Jana', 'Leo', 'Lola', 'Luz', 'Marta', 'Nico', 'Olga', 'Pau', 'Rafa', 'Sam', 'Teo', 'Vera']
  .map((name) => [`${name} Ejemplo`, `${name.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()}@example.com`]);

/** Quien puede entrar en «Mis actividades» sin esperar al correo. */
export const MEMBER = PEOPLE[5];

// Centro, nombre, tipo, cuántas personas caben y si caben varias actividades a la vez.
const PLACES = [[0, 'Pista exterior', 'pista', 16], [0, 'Polideportivo', 'pabellon', 80, true], [0, 'Sala polivalente', 'sala', 14], [0, 'Aula 2', 'sala', 20],
  [1, 'Pista 1', 'pista', 4], [1, 'Pista 2', 'pista', 4], [1, 'Campo municipal', 'campo', 22]];
// Las que se ven en la foto del complejo: centro, nombre, tipo, deporte, sitio y encuadre, días y horas que abre, y descripción.
const ON_MAP = [
  [0, 'Pistas de pádel', 'pista', 'Pádel', [.5, .385, .472, .36, .3], [7, '09:00', '22:00'], 'Dos pistas de cristal con iluminación. Hay palas para quien no tenga.'],
  [1, 'Campo de fútbol 7', 'campo', 'Fútbol', [.845, .355, .835, .345, .33], [6, '09:00', '22:00'], 'Césped artificial, porterías de fútbol 7 y focos.'],
  [0, 'Pistas de vóley playa', 'pista', 'Vóley playa', [.63, .65, .675, .69, .52], [7, '10:00', '21:00'], 'Dos pistas de arena con grada. Se juega sin calzado.'],
];
const SERIES = '00000000-0000-4000-8000-000000000300';

// Empieza poco después de abrir la demo: así se puede pasar lista y probar el QR.
const soon = new Date(Math.ceil((Date.now() + 20 * 60_000) / 900_000) * 900_000).toISOString();

// Días desde hoy, hora y duración. `soon`: empieza en `at`, sin contar días. `people`: cuántas personas; `skip`: por quién se empieza a contar.
const EVENTS = [
  { id: 101, name: 'Baloncesto 3x3', sport: 'Baloncesto', center: 0, day: 6, at: '18:30', hours: 2, capacity: 16, people: 9, level: 'todos', photo: true, featured: true, place: 'Pista exterior',
    text: 'Partidos cortos y equipos que cambian en cada ronda. Ven aunque no conozcas a nadie.', bring: 'Zapatillas deportivas\nBotella de agua', rules: 'Llega 10 minutos antes\nLos equipos se hacen en la pista' },
  { id: 102, name: 'Iniciación al pádel', sport: 'Pádel', center: 1, day: 3, at: '19:00', hours: 1.5, capacity: 8, people: 8, waiting: 3, level: 'iniciacion', place: 'Pistas 1 y 2',
    text: 'Primeros golpes con alguien que te guía. Hay palas para quien no tenga.', bring: 'Ropa cómoda' },
  { id: 103, name: 'Yoga al salir', category: 'bienestar', center: 0, day: 1, at: '18:00', hours: 1, capacity: 14, people: 6, place: 'Sala polivalente', text: 'Una hora para estirar y respirar. No hace falta experiencia.', bring: 'Esterilla, si tienes' },
  { id: 104, name: 'Ruta por la sierra', sport: 'Senderismo', center: 1, day: 12, at: '09:30', hours: 4, capacity: 25, people: 11, level: 'todos', place: 'Aparcamiento del parque', text: 'Ruta circular de dificultad baja, con parada para comer algo.', bring: 'Calzado de montaña\nAgua y algo de comer\nGorra' },
  { id: 105, name: 'Torneo de bádminton', sport: 'Bádminton', center: 0, day: 17, at: '17:30', hours: 3, capacity: 24, people: 5, level: 'medio', place: 'Polideportivo', text: 'Torneo amistoso por parejas. Si vienes por tu cuenta, te buscamos pareja.' },
  { id: 106, name: 'Fútbol 7', sport: 'Fútbol', center: 1, day: 9, at: '20:00', hours: 1.5, capacity: 14, people: 12, level: 'todos', place: 'Campo municipal', text: 'Partido entre centros. Quedan muy pocas plazas.' },
  { id: 107, name: 'Taller de primeros auxilios', category: 'formacion', center: 0, day: 21, at: '10:00', hours: 2, capacity: 20, people: 4, place: 'Aula 2', text: 'Qué hacer, y qué no, en los primeros minutos.' },
  { id: 108, name: 'Voleibol mixto', sport: 'Voleibol', center: 0, day: 26, at: '19:00', hours: 2, capacity: 18, people: 0, level: 'todos', place: 'Polideportivo', text: 'Borrador de ejemplo: aún no se ve en la web.', status: 'draft' },
  { id: 109, name: 'Tenis de mesa', category: 'deporte', center: 0, day: 0, at: soon, soon: true, hours: 2, capacity: 12, people: 7, place: 'Sala de juegos', text: 'Partidas rápidas al salir. Hay palas y pelotas.' },
  // En las instalaciones que se ven en el mapa.
  { id: 110, name: 'Vóley playa 4x4', sport: 'Vóley playa', center: 0, day: 2, at: '18:30', hours: 1.5, capacity: 16, people: 9, level: 'todos', place: 'Pistas de vóley playa', text: 'Partidos cortos y equipos mezclados. Vale cualquier nivel.' },
  { id: 111, name: 'Pádel por parejas', sport: 'Pádel', center: 0, day: 5, at: '18:00', hours: 1.5, capacity: 8, people: 5, level: 'medio', place: 'Pistas de pádel', text: 'Partidos a dos sets y cambio de pareja.' },
  { id: 112, name: 'Fútbol 7 abierto', sport: 'Fútbol', center: 1, day: 7, at: '19:00', hours: 1, capacity: 14, people: 11, level: 'todos', place: 'Campo de fútbol 7', text: 'Dos equipos que se hacen al llegar. Trae camiseta clara y oscura.' },
  { id: 113, name: 'Iniciación al vóley playa', sport: 'Vóley playa', center: 0, day: 10, at: '11:30', hours: 1.25, capacity: 12, people: 12, waiting: 2, level: 'iniciacion', place: 'Pistas de vóley playa', text: 'Saque, recepción y desplazamiento sobre la arena.' },
  // Se repite cada semana: una actividad por fecha.
  ...[12, 7, 3, 0, 0, 0].map((people, i) => ({ id: 301 + i, name: 'Voleibol semanal', sport: 'Voleibol', center: 0, day: 4 + i * 7, at: '19:00', hours: 1.5, capacity: 12, people, series: true, opens: i > 2 ? 14 : 0,
    level: 'todos', place: 'Polideportivo', text: 'Cada semana, equipos nuevos. Ven los días que puedas.', bring: 'Zapatillas de suela limpia' })),
  { id: 201, name: 'Cena de bienvenida', category: 'social', center: 0, day: -9, at: '20:30', hours: 3, capacity: 30, people: 18, absent: 2, place: 'Comedor' },
  { id: 202, name: 'Pádel por parejas', sport: 'Pádel', center: 1, day: -16, at: '19:00', hours: 2, capacity: 16, people: 14, absent: 3, place: 'Pistas 1 y 2' },
  { id: 203, name: 'Carrera por el parque', category: 'deporte', center: 0, day: -34, at: '10:00', hours: 2, capacity: 40, people: 21, absent: 4, place: 'Entrada principal' },
  { id: 204, name: 'Ruta en bicicleta', sport: 'Bicicleta', center: 1, day: -58, at: '09:30', hours: 3, capacity: 20, people: 12, absent: 1, place: 'Carril bici' },
  { id: 205, name: 'Baloncesto 3x3', sport: 'Baloncesto', center: 0, day: -83, at: '18:30', hours: 2, capacity: 16, people: 16, absent: 2, place: 'Pista exterior' },
  { id: 206, name: 'Taller de espalda sana', category: 'bienestar', center: 1, day: -112, at: '18:00', hours: 1, capacity: 15, people: 9, absent: 2, place: 'Sala polivalente' },
  { id: 207, name: 'Fútbol 7', sport: 'Fútbol', center: 0, day: -140, at: '20:00', hours: 1.5, capacity: 14, people: 13, absent: 1, place: 'Campo municipal' },
  { id: 208, name: 'Senderismo de otoño', sport: 'Senderismo', center: 1, day: -205, at: '09:30', hours: 4, capacity: 25, people: 15, absent: 3, place: 'Aparcamiento del parque' },
];
const eventId = (n) => `00000000-0000-4000-8000-000000000${n}`;
const START = (e) => (e.soon ? '$7::timestamptz + $6::int * interval \'1 day\'' : "((now() at time zone 'Europe/Madrid')::date + $6::int + $7::time) at time zone 'Europe/Madrid'");
// Opiniones de ejemplo de quienes vinieron. Con menos de tres no se enseñan.
const REVIEWS = {
  201: [[5, 'Muy buen ambiente. Repetiría.'], [4, ''], [5, 'La cena, de diez.'], [4, 'Faltó algo de sitio en las mesas.'], [3, '']],
  202: [[4, ''], [5, 'Parejas muy igualadas.'], [4, ''], [2, 'Empezamos media hora tarde.']],
  203: [[5, ''], [5, 'Recorrido precioso.'], [4, ''], [4, '']],
  205: [[4, ''], [3, 'Hacen falta más balones.'], [5, '']],
  208: [[5, 'La ruta, perfecta.'], [5, '']],
};

export async function seed() {
  const hash = await hashPassword(PASSWORD);
  const ids = await asOwner(async (c) => {
    for (const [id, name] of CENTERS) await c.query('insert into public.centers (id, organization_id, name) values ($1, $2, $3) on conflict do nothing', [id, ORGANIZATION, name]);
    const people = [];
    for (const { email, name, role, centers } of ACCOUNTS) {
      const { id } = (await c.query("insert into accounts.users (email, last_sign_in_at) values ($1, now() - interval '1 day') returning id", [email])).rows[0];
      await c.query('insert into public.organizers (id, full_name, role, organization_id) values ($1, $2, $3, $4)', [id, name, role, ORGANIZATION]);
      await c.query('insert into accounts.credentials (user_id, password_hash) values ($1, $2)', [id, hash]);
      for (const n of centers) await c.query('insert into public.organizer_centers (organizer_id, center_id) values ($1, $2)', [id, CENTERS[n][0]]);
      people.push(id);
    }
    return people;
  });

  const image = await fetch(pista).then((r) => r.arrayBuffer());
  const photo = await savePhoto(ids[2], Buffer.from(image));

  await asOwner(async (c) => {
    for (const [center, name, kind, capacity, shared = false] of PLACES) {
      await c.query('insert into public.places (center_id, name, kind, capacity, shared) values ($1, $2, $3, $4, $5)', [CENTERS[center][0], name, kind, capacity, shared]);
    }
    for (const [center, name, kind, sport, position, [days, opens, closes], text] of ON_MAP) {
      await c.query(`with p as (insert into public.places (center_id, name, kind, sport_id, description, map_x, map_y, frame_x, frame_y, frame_size)
          values ($1, $2, $3, (select id from public.sports where name = $4), $5, $6, $7, $8, $9, $10) returning id)
        insert into public.place_hours (place_id, weekday, opens, closes) select p.id, d, $12, $13 from p, generate_series(1, $11::int) d`,
      [CENTERS[center][0], name, kind, sport, text, ...position, days, opens, closes]);
    }
    await c.query(`insert into public.place_blocks (place_id, kind, starts_at, ends_at, reason)
      select id, 'closed', (current_date + 2 + time '08:00') at time zone 'Europe/Madrid', (current_date + 2 + time '14:00') at time zone 'Europe/Madrid', 'Mantenimiento de ejemplo' from public.places where name = 'Pista exterior'`);
    await c.query(`insert into public.series (id, center_id, created_by, frequency, weekdays)
      values ($1, $2, $3, 'weekly', array[extract(isodow from (now() at time zone 'Europe/Madrid')::date + 4)]::smallint[])`, [SERIES, CENTERS[0][0], ids[0]]);
    for (const [n, e] of EVENTS.entries()) {
      const start = START(e);
      await c.query("select set_config('request.jwt.claim.sub', $1, false)", [ids[n % 3 === 0 && !e.series ? 2 : 0]]);
      await c.query(`insert into public.events (id, center_id, name, description, category, starts_at, ends_at, registration_deadline,
          location, contact, capacity, status, sport_id, level, what_to_bring, rules, photo_id, photo_alt, photo_x, photo_y, place_id, series_id, registration_opens_at)
        values ($1, $2, $3, $4, $5, ${start}, ${start} + $8::float * interval '1 hour', ${start} - interval '${e.soon ? 0 : 2} hours',
          $9, 'eventos@example.com', $10, $11, (select id from public.sports where name = $12), $13, $14, $15, $16, $17, 50, 50,
          (select id from public.places where center_id = $2 and name = $9), $18, ${start} - nullif($19::int, 0) * interval '1 day')`,
      [eventId(e.id), CENTERS[e.center][0], e.name, e.text ?? '', e.category ?? 'deporte', e.day, e.at, e.hours, e.place, e.capacity, e.status ?? 'published',
        e.sport ?? null, e.level ?? null, e.bring ?? '', e.rules ?? '', e.photo ? photo.id : null, e.photo ? 'Pista de baloncesto al aire libre' : null, e.series ? SERIES : null, e.opens ?? 0]);
      const total = e.people + (e.waiting ?? 0);
      for (let i = 0; i < total; i++) {
        const [name, email] = PEOPLE[(i + n * 5) % PEOPLE.length];
        const waits = i >= e.people;
        // Las inscripciones se reparten en los días anteriores a la actividad.
        await c.query(`insert into public.registrations (event_id, work_center_id, full_name, email, status, waitlisted, attendance, created_at)
          values ($1, $2, $3, $4, $5, $6, $7, least(now(), (select starts_at from public.events where id = $1)) - $8::float * interval '1 day')`,
        [eventId(e.id), CENTERS[(i + n) % 3 === 0 ? 1 - e.center : e.center][0], name, email, waits ? 'waiting' : 'active', waits,
          e.day >= 0 ? 'pending' : i < e.absent ? 'absent' : 'attended', (total - i) * 0.6]);
      }
    }
    for (const [id, reviews] of Object.entries(REVIEWS)) {
      await c.query(`insert into private.reviews (registration_id, rating, comment, created_at)
        select r.id, (v.item->>0)::smallint, v.item->>1, r.ends_at + interval '1 day'
        from (select g.id, e.ends_at, row_number() over (order by g.created_at, g.id) as n from public.registrations g join public.events e on e.id = g.event_id
          where e.id = $1 and g.attendance = 'attended') r
        join jsonb_array_elements($2::text::jsonb) with ordinality v (item, n) on v.n = r.n`, [eventId(id), JSON.stringify(reviews)]);
    }
    await c.query('update public.organizations set featured_event_id = $1', [eventId(EVENTS.find((e) => e.featured).id)]);
    for (const [, email] of PEOPLE.slice(0, 3)) {
      await c.query(`with s as (insert into private.subscribers (organization_id, email) values ($1, $2) returning id)
        insert into private.subscriber_centers (subscriber_id, center_id, confirmed_at) select id, $3, now() from s`, [ORGANIZATION, email, CENTERS[0][0]]);
    }
    await c.exec('delete from private.emails'); // Son datos de ejemplo: no se escribe a nadie.
  });
}
