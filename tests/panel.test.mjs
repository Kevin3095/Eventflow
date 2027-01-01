// La imagen del panel: lo de hoy sobre la foto, el menú por grupos, los gráficos nuevos y pasar lista desde el móvil, en un navegador real.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startApp } from './app-harness.mjs';
import { saveOrganizer } from '../scripts/local-postgres.mjs';
const { todayOf } = await import('../lib/today.ts');
const { heatOf, sportTotals } = await import('../lib/insights.ts');

const SANSE = '00000000-0000-4000-8000-000000000001', ALCO = '00000000-0000-4000-8000-000000000002';
const EMAIL = 'administracion@example.com';
let app, BASE, page, query, password, shot;
const ids = {};

// ---- Cuentas, sin navegador
const at = (hour, more = {}) => ({ id: hour, name: 'Algo', status: 'published', archived: false, past: false, registrations: 2, capacity: 8, placeId: null, look: null,
  startsAt: new Date(`2027-01-15T${hour}:00Z`), local: { startsAt: `2027-01-15T${hour}` }, ...more });
const NOW = Date.parse('2027-01-15T12:00:00Z');
const spot = (id, x, y) => ({ id, name: id, position: { x, y, frameX: x, frameY: y, frameSize: .3 } });

test('la cabecera dice cuántas actividades hay hoy y cuándo empieza la siguiente', () => {
  const say = (...events) => { const t = todayOf(events, [], '2027-01-15', NOW); return [t.title, t.text, t.target]; };
  assert.deepEqual(say(), ['Hoy no hay actividades', null, null]);
  assert.deepEqual(say(at('18:30')), ['Hoy hay una actividad', '2 personas apuntadas. Se empieza a las 18:30.', '18:30']);
  assert.deepEqual(say(at('20:00'), at('18:30', { registrations: 0 })), ['Hoy hay dos actividades', '2 personas apuntadas. Se empieza a las 18:30.', '18:30']);
  assert.deepEqual(say(at('09:00', { past: true }), at('18:30')), ['Hoy hay dos actividades', '4 personas apuntadas. La siguiente, a las 18:30.', '18:30']);
  assert.deepEqual(say(at('11:30')), ['Hoy hay una actividad', '2 personas apuntadas. La última está en marcha.', '11:30']);
  assert.deepEqual(say(at('09:00', { past: true, registrations: 1 })), ['Hoy hay una actividad', '1 persona apuntada. Ya ha terminado.', '09:00']);
  // Ni borradores, ni canceladas, ni archivadas, ni las de otro día.
  assert.equal(say(at('18:30', { status: 'draft' }), at('18:30', { status: 'cancelled' }), at('18:30', { archived: true }), at('18:30', { local: { startsAt: '2027-01-16T18:30' } }))[0], 'Hoy no hay actividades');
});

test('cada instalación colocada lleva lo suyo de hoy, sin tapar a otra', () => {
  const events = [at('09:00', { placeId: 'A', past: true }), at('18:30', { placeId: 'A' }), at('19:00', { placeId: 'B' }), at('20:00', { placeId: 'C' }), at('21:00', { placeId: 'D' })];
  const places = [spot('A', .5, .4), spot('B', .55, .42), { id: 'C', name: 'C', position: null }, spot('D', .1, .5), spot('E', .8, .3)];
  assert.deepEqual(todayOf(events, places, '2027-01-15', NOW).pins.map((p) => [p.name, p.eventId, p.text, p.small]),
    [['A', '18:30', '18:30 · 2 de 8 · y 1 más', false], ['B', '19:00', '19:00 · 2 de 8', true]]);
});

test('las horas y los deportes se cuentan sin inventar nada', () => {
  const heat = heatOf([{ weekday: 4, hour: 19, attended: 8 }, { weekday: 4, hour: 21, attended: 2 }, { weekday: 1, hour: 11, attended: 1 }, { weekday: 7, hour: 12, attended: 5 }, { weekday: 2, hour: 16, attended: 0 }]);
  assert.equal(heat.best, 'Los jueves por la noche');
  assert.deepEqual(heat.rows.map((r) => [r.name, r.cells.map((c) => c.value)]), [
    ['Mañana', [1, 0, 0, 0, 0, 0, 0]], ['Mediodía', [0, 0, 0, 0, 0, 0, 5]], ['Tarde', [0, 0, 0, 0, 0, 0, 0]], ['Noche', [0, 0, 0, 10, 0, 0, 0]]]);
  assert.deepEqual([heat.rows[0].cells[0].tone, heat.rows[1].cells[6].tone, heat.rows[3].cells[3].tone, heat.rows[2].cells[1].tone], [1, 2, 4, 0]);
  assert.equal(heatOf([{ weekday: 4, hour: 19, attended: 0 }]).best, null);

  const one = (sportId, registrations, attended, absent, pending) => ({ sportId, sportName: sportId, look: null, registrations, attended, absent, pending });
  assert.deepEqual(sportTotals([one('Pádel', 4, 2, 1, 1), one(null, 3, 3, 0, 0), one('Pádel', 6, 5, 1, 0), one('Yoga', 0, 0, 0, 0)]).map((s) => [s.name, s.registrations, s.attended, s.absent, s.pending]),
    [['Pádel', 10, 7, 2, 1], ['Sin deporte', 3, 3, 0, 0]]);
  const many = sportTotals(Array.from({ length: 10 }, (_, i) => one(`D${i}`, 20 - i, 10, 0, 0)));
  assert.equal(many.length, 8);
  assert.deepEqual([many[7].name, many[7].registrations, many[7].attended], ['Otros deportes', 13 + 12 + 11, 30]);
});

// ---- En el navegador
/** `start`: SQL de la hora de comienzo. `people`: asistencia de cada persona. */
async function event(name, start, capacity, people, { sport = null, place = null, center = SANSE, status = 'published' } = {}) {
  const { rows: [{ id }] } = await query(`insert into public.events (center_id, place_id, name, category, location, contact, starts_at, ends_at, registration_deadline, capacity, status, sport_id)
    select $1, $2, $3, 'deporte', coalesce((select name from public.places where id = $2), 'Parque'), 'eventos@example.com', t, t + interval '1 hour', t - interval '1 hour', $4, $5,
      (select id from public.sports where name = $6) from (select ${start} as t) x returning id`, [center, place, name, capacity, status, sport]);
  for (const [i, attendance] of people.entries()) await query(`insert into public.registrations (event_id, work_center_id, full_name, email, attendance, status, created_at)
    values ($1, $2, $3, $4, $5, 'active', now() - ($6 % 12) * interval '1 day')`, [id, i % 3 ? SANSE : ALCO, `Persona Ficticia ${i + 1}`, `persona${i + 1}@example.com`, attendance, i]);
  return id;
}
const madrid = (day, time) => `((${day})::date + time '${time}') at time zone 'Europe/Madrid'`;
const TODAY = "(now() at time zone 'Europe/Madrid')::date";
const many = (n, value) => Array(n).fill(value);

before(async () => {
  app = await startApp({ name: 'panel', port: 4015, dbPort: 54965 });
  ({ base: BASE, page, shot } = app);
  query = (...args) => app.admin.query(...args);
  password = await saveOrganizer(app.db, EMAIL, 'Administración Ficticia');
  await query('delete from public.registrations; delete from public.events');
  const place = async (name, sport, x, y) => (await query(`insert into public.places (center_id, name, kind, sport_id, map_x, map_y, frame_x, frame_y, frame_size)
    values ($1, $2, 'pista', (select id from public.sports where name = $3), $4, $5, $4, $5, .34) returning id`, [SANSE, name, sport, x, y])).rows[0].id;
  ids.padel = await place('Pistas de pádel', 'Pádel', .5, .385);
  ids.futbol = await place('Campo de fútbol 7', 'Fútbol', .8, .33);
  ids.voley = await place('Pistas de vóley playa', 'Vóley playa', .62, .62);

  ids.now = await event('Vóley playa mixto', "now() - interval '5 minutes'", 12, [...many(6, 'attended'), 'absent', 'pending', 'pending'], { sport: 'Vóley playa', place: ids.voley });
  await event('Iniciación al pádel', `greatest(now() + interval '2 minutes', ${madrid(TODAY, '19:30')})`, 8, many(8, 'pending'), { sport: 'Pádel', place: ids.padel });
  await event('Ruta por la sierra', `${madrid(`${TODAY} + 12`, '09:30')}`, 25, many(11, 'pending'), { sport: 'Senderismo', center: ALCO });
  await event('Café con ideas', `${madrid(`${TODAY} + 1`, '18:00')}`, 14, many(6, 'pending'));
  await event('Fútbol en borrador', `${madrid(`${TODAY} + 20`, '18:00')}`, 14, [], { sport: 'Fútbol', place: ids.futbol, status: 'draft' });
  // Un jueves y un sábado de cada mes, en este periodo y en el anterior.
  for (let m = 1; m <= 11; m += 1) {
    const month = `date_trunc('month', ${TODAY}) - interval '${m} months'`;
    const thursday = `(${month} + ((11 - extract(isodow from ${month})::int) % 7) * interval '1 day')`;
    const more = m < 6 ? 4 : 0;
    await event(`Pádel ${m}`, madrid(thursday, '19:30'), 16, [...many(6 + more, 'attended'), ...many(2, 'absent')], { sport: 'Pádel', place: ids.padel });
    await event(`Fútbol ${m}`, madrid(`${thursday} + interval '2 days'`, '11:00'), 14, [...many(4 + (m % 3), 'attended'), 'absent', ...(m === 1 ? ['pending'] : [])], { sport: 'Fútbol', place: m % 2 ? null : ids.futbol, center: m % 2 ? ALCO : SANSE });
  }
  await page.goto(`${BASE}/login`);
  await shot('panel-entrar');
  await page.getByLabel('Correo electrónico').fill(EMAIL);
  await page.getByLabel('Contraseña').fill(password);
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
  await page.waitForURL(/\/panel/);
});
after(() => app?.stop());

test('Inicio enseña el complejo con lo que hay hoy en cada instalación', async () => {
  const { rows: [{ same }] } = await query(`select (select count(*)::int from public.events where status = 'published' and (starts_at at time zone 'Europe/Madrid')::date = ${TODAY}) as same`);
  await page.getByRole('heading', { level: 1, name: same === 2 ? 'Hoy hay dos actividades' : /^Hoy/ }).waitFor();
  const pins = page.getByRole('list', { name: 'Instalaciones con actividad hoy' }).getByRole('link');
  if (same === 2) assert.deepEqual((await pins.allInnerTexts()).map((t) => t.split('\n')[0]).sort(), ['Pistas de pádel', 'Pistas de vóley playa']);
  const photo = page.locator('.today-photo img');
  await page.waitForFunction(() => document.querySelector('.today-photo img').naturalWidth > 0);
  // El marcador cae en su sitio de la foto, a cualquier ancho.
  for (const width of [1440, 1000, 390]) {
    await page.setViewportSize({ width, height: 900 });
    const [area, badge] = [await photo.boundingBox(), await pins.filter({ hasText: 'pádel' }).locator('.sport-badge').boundingBox()];
    assert.ok(Math.abs((badge.x + badge.width / 2 - area.x) / area.width - .5) < .01, `x a ${width}`);
    assert.ok(Math.abs((badge.y + badge.height / 2 - area.y) / area.height - .385) < .02, `y a ${width}`);
  }
  await page.setViewportSize({ width: 1440, height: 900 });
  await shot('panel-inicio');
  await page.locator('.today-hero').getByRole('link', { name: 'Pasar lista' }).click();
  await page.waitForURL(new RegExp(`${ids.now}/inscritos`));
  await page.getByRole('heading', { level: 1, name: 'Vóley playa mixto' }).waitFor();
});

test('el menú agrupa las opciones y «Crear evento» va el primero', async () => {
  const nav = page.getByRole('navigation', { name: 'Panel' });
  assert.deepEqual(await nav.locator('p').allInnerTexts(), ['El complejo', 'Control']);
  assert.equal(await nav.getByRole('link').first().innerText(), 'Crear evento');
  assert.equal(await nav.locator('[aria-current]').innerText(), 'Eventos');
  await nav.getByRole('link', { name: 'Crear evento' }).click();
  await page.waitForURL(/nuevo$/);
  assert.equal(await nav.locator('[aria-current]').innerText(), 'Crear evento');
  await shot('panel-crear');
  assert.equal(await page.evaluate(() => { const b = document.querySelector('.form-bar').getBoundingClientRect(); return b.bottom <= innerHeight + 1; }), true); // Los botones de guardar, siempre a la vista.
});

test('Estadísticas enseña los meses comparados, las horas y los deportes', async () => {
  await page.goto(`${BASE}/panel/estadisticas`);
  await page.getByText('Los jueves por la noche', { exact: true }).waitFor();
  const heat = page.locator('table.heat');
  // En las horas entra lo del periodo entero: cinco meses completos y, hoy, nada terminado.
  assert.deepEqual((await heat.locator('tbody tr').last().locator('td').allInnerTexts()).map(Number), [0, 0, 0, 50, 0, 0, 0]);
  assert.equal(Number(await heat.locator('tbody tr').first().locator('td').nth(5).innerText()), 5 + 6 + 4 + 5 + 6);
  assert.match(await page.getByRole('img', { name: /^Personas que asistieron/ }).getAttribute('aria-label'), /: 15 \(antes \d+\)/);
  await page.getByText('Seis meses antes', { exact: true }).waitFor();
  const sports = (await page.locator('.sport-bars li').allInnerTexts()).map((t) => t.replace(/\s+/g, ' ').trim());
  assert.deepEqual(sports, ['Pádel 50 de 60 83 %', 'Fútbol 26 de 32, 1 sin marcar 84 %']);
  await page.setViewportSize({ width: 1440, height: 1900 });
  await shot('panel-estadisticas');
  await page.setViewportSize({ width: 1440, height: 900 });
  // En 30 días no hay meses equivalentes: no se dibuja la comparación.
  await page.goto(`${BASE}/panel/estadisticas?periodo=30d`);
  await page.getByRole('heading', { name: 'Por deporte' }).waitFor();
  assert.equal(await page.locator('.chart-columns u').count(), 0);
});

test('Eventos y Calendario llevan el color de cada deporte', async () => {
  await page.goto(`${BASE}/panel/eventos`);
  const row = page.getByRole('row').filter({ hasText: 'Ruta por la sierra' });
  assert.match(await row.innerText(), /9:30/);
  const color = (await query(`select color from public.sports where name = 'Senderismo'`)).rows[0].color;
  const rgb = `rgb(${color.slice(1).match(/../g).map((x) => parseInt(x, 16)).join(', ')})`;
  assert.equal(await row.locator('.sport-badge').evaluate((e) => getComputedStyle(e).backgroundColor), rgb);
  await shot('panel-eventos');
  const day = (await query(`select (${TODAY} + 12)::text as day`)).rows[0].day;
  await page.goto(`${BASE}/panel/calendario?vista=mes&fecha=${day}`);
  const cell = page.locator('.cal-month .cal-day:not(.outside)').nth(Number(day.slice(8)) - 1);
  assert.equal(await cell.locator('.number').evaluate((e) => getComputedStyle(e).backgroundColor), rgb);
  assert.match(await page.locator('.cal-legend').innerText(), /Senderismo/);
  await page.setViewportSize({ width: 1440, height: 1100 });
  await shot('panel-calendario');
});

test('pasar lista: el resumen arriba y, en el móvil, «Escanear QR» siempre a mano', async () => {
  const url = `${BASE}/panel/eventos/${ids.now}/inscritos`;
  await page.goto(url);
  assert.deepEqual((await page.locator('.attendance-summary dd').allInnerTexts()), ['6', '1', '2', '86 %']);
  await shot('panel-lista');
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(url);
  const scan = page.getByRole('link', { name: 'Escanear QR' });
  assert.equal(await scan.count(), 1);
  const seen = async () => { const box = await scan.boundingBox(); return box.y >= 0 && box.y + box.height <= 844; };
  assert.ok(await seen());
  await page.getByRole('button', { name: /^Todas/ }).click();
  await page.evaluate(() => scrollTo(0, 500));
  assert.ok(await seen());
  await shot('panel-lista-390');
  await page.getByRole('button', { name: 'Añadir persona' }).click();
  await page.getByRole('heading', { name: 'Añadir persona' }).waitFor();
  await page.setViewportSize({ width: 1440, height: 900 });
});

test('las pantallas caben en móvil, tableta y portátil', async () => {
  for (const [name, path] of [['inicio', ''], ['estadisticas', '/estadisticas'], ['lista', `/eventos/${ids.now}/inscritos`], ['calendario', '/calendario'], ['crear', '/eventos/nuevo'], ['eventos', '/eventos'],
    ['instalaciones', '/instalaciones?vista=mapa'], ['personas', '/personas'], ['avisos', '/avisos'], ['centros', '/centros'], ['deportes', '/deportes'], ['privacidad', '/privacidad'], ['participantes', '/participantes'], ['actividad', '/actividad']]) {
    await app.fits(`panel-${name}`, `${BASE}/panel${path}`);
  }
});

test('el navegador no ha registrado errores', () => assert.deepEqual(app.browserErrors, []));
