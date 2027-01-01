// Preparación común de las pruebas que ven actividades y se apuntan sobre el mapa.
import { randomUUID } from 'node:crypto';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import sharp from 'sharp';
import { startApp } from './app-harness.mjs';

export const SANSE = '00000000-0000-4000-8000-000000000001', ALCO = '00000000-0000-4000-8000-000000000002', DRAFT = '00000000-0000-4000-8000-000000000102';
export const ids = {};
export let app, BASE, page, query;
export const sheet = (target = page) => target.locator('.map-sheet');
export const action = (name, target = page) => sheet(target).getByRole('link', { name, exact: true });
export const heading = (name, target = page) => sheet(target).getByRole('heading', { name, exact: true }).waitFor();
export const text = (value, target = page) => sheet(target).getByText(value, { exact: true }).first().waitFor();
export const still = async (target = page) => { await target.locator('.stage.live:not([data-moving])').waitFor(); await target.waitForTimeout(150); };
export const shot = async (name, target = page) => { if (process.env.SCREENSHOT_DIR) { await target.waitForTimeout(700); await target.screenshot({ caret: 'initial', path: `${process.env.SCREENSHOT_DIR}/${name}.png` }); } };
export const search = (target = page) => new URL(target.url()).search;
export async function fill(email, target = page, name = 'Persona Ficticia') {
  await sheet(target).getByLabel('Nombre y apellidos').fill(name);
  await sheet(target).getByLabel('Correo electrónico').fill(email);
  await sheet(target).getByLabel('Centro de trabajo').selectOption('Alcobendas');
}
export const send = (name, target = page) => sheet(target).getByRole('button', { name, exact: true }).click();

const addEvent = async (name, place, days, { center = SANSE, capacity = 10, sport = 'Pádel', opens = null, closes = '2 hours', series = null, text = '' } = {}) => (await query(
  `insert into public.events (center_id, place_id, name, description, category, location, contact, starts_at, ends_at, registration_deadline, registration_opens_at, capacity, status, sport_id, series_id, what_to_bring)
   values ($1, $2, $3, $4, 'deporte', 'Aquí', 'eventos@example.com', now() + $5 * interval '1 day', now() + $5 * interval '1 day' + interval '1 hour', now() + $6::interval, now() + $7::interval, $8, 'published',
     (select id from public.sports where name = $9), $10, E'Zapatillas\\nAgua') returning id`, [center, place, name, text, days, closes, opens, capacity, sport, series])).rows[0].id;
async function addPhoto(color, alt, place, position) {
  const id = randomUUID(), folder = join(app.photosDir, id);
  await mkdir(folder, { recursive: true });
  for (const width of [480, 960, 1200]) await sharp({ create: { width, height: width * 3 / 4, channels: 3, background: color } }).webp().toFile(join(folder, `${width}.webp`));
  await query('insert into public.photos (id, organization_id, width, height, bytes) select $1, id, 1200, 900, 1000 from public.organizations limit 1', [id]);
  await query('insert into public.place_photos values ($1, $2, $3, $4, 50, 50)', [place, position, id, alt]);
  return id;
}

/** Una pista con fotos y una actividad en cada situación. */
export async function start(options) {
  app = await startApp(options);
  ({ base: BASE, page } = app);
  query = (...args) => app.admin.query(...args);
  ids.padel = (await query(`insert into public.places (center_id, name, kind, sport_id, map_x, map_y, frame_x, frame_y, frame_size)
    values ($1, 'Pistas de pádel', 'pista', (select id from public.sports where name = 'Pádel'), .5, .385, .472, .36, .3) returning id`, [SANSE])).rows[0].id;
  ids.photos = [await addPhoto('#2a6', 'Las dos pistas', ids.padel, 1), await addPhoto('#26a', 'La entrada', ids.padel, 2)];
  ids.open = await addEvent('Pádel para empezar', ids.padel, 1, { text: 'Una hora para aprender los golpes básicos.' });
  ids.full = await addEvent('Liguilla de pádel', ids.padel, 2, { capacity: 1 });
  await query(`select public.register_for_event($1, 'Nombre Reservado', 'reservado@example.com', $2)`, [ids.full, SANSE]);
  ids.soon = await addEvent('Torneo de primavera', ids.padel, 20, { opens: '5 days', closes: '15 days' });
  ids.closed = await addEvent('Clase cerrada', ids.padel, 3, { closes: '-1 hour' });
  ids.cancelled = await addEvent('Clase cancelada', ids.padel, 4);
  await query(`update public.events set status = 'cancelled' where id = $1`, [ids.cancelled]);
  ids.loose = await addEvent('Paseo por el parque', null, 5, { center: ALCO, sport: null });
  const { rows: [{ id: series }] } = await query(`insert into public.series (center_id, frequency, weekdays) values ($1, 'weekly', '{4}') returning id`, [SANSE]);
  ids.dates = [];
  // Los datos se preparan sin nadie con sesión: esa comprobación tiene sus propias pruebas.
  await query('alter table public.events disable trigger events_series');
  for (const days of [6, 13, 21]) ids.dates.push(await addEvent('Pádel cada semana', ids.padel, days, { series }));
  await query('alter table public.events enable trigger events_series');
}
