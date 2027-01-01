// Web pública completa: buscador, destacada, calendario, cómo llegar y compartir.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import sharp from 'sharp';
import { saveOrganizer } from '../scripts/local-postgres.mjs';
import { calendarFile } from '../lib/calendar.ts';
import { finderUrl, matches, NO_FILTERS, nothingFound, readFilters, readShown, whenRange } from '../lib/finder.ts';
import { findTarget, mapLinks, readPlace, targetFromLink } from '../lib/maps.ts';
import { startApp } from './app-harness.mjs';

const SANSE = '00000000-0000-4000-8000-000000000001';
const ALCO = '00000000-0000-4000-8000-000000000002';
const EMAIL = 'administracion@example.com';
const PIN = 'https://www.google.com/maps/place/Pista/@40.1,-3.1,17z/data=!3m1!4b1!4m6!3m5!1s0x1:0x2!8m2!3d40.5512!4d-3.6261!16s%2Fg%2F1';
let app, BASE, admin, browser, page, button, see, shot, ids;

const query = async (sql, params) => (await admin.query(sql, params)).rows;
const names = () => page.locator('.event-cards h3').allInnerTexts();
const link = (name) => page.getByRole('link', { name, exact: true });
const dialog = () => page.getByRole('dialog');

/** Fotos de verdad si PHOTO_SAMPLES dice la carpeta; si no, un color liso. */
const picture = (name) => (process.env.PHOTO_SAMPLES
  ? readFile(join(process.env.PHOTO_SAMPLES, `${name}.jpg`))
  : sharp({ create: { width: 1600, height: 1000, channels: 3, background: '#2a9d8f' } }).jpeg().toBuffer());

before(async () => {
  app = await startApp({ name: 'web', port: 3992, dbPort: 54993 });
  ({ base: BASE, admin, browser, page, button, see, shot } = app);
  const password = await saveOrganizer(app.db, EMAIL, 'Administración Ficticia');
  await admin.query('delete from public.registrations; delete from public.events');
  await page.goto(`${BASE}/login`);
  await page.getByLabel('Correo electrónico').fill(EMAIL);
  await page.getByLabel('Contraseña').fill(password);
  await button('Entrar').click();
  await page.waitForURL(/\/panel/);
  const cookie = (await page.context().cookies()).map((c) => `${c.name}=${c.value}`).join('; ');

  ids = {};
  for (const [key, name, sport, center, days, capacity, taken, photo, description] of [
    ['padel', 'Iniciación al pádel', 'Pádel', SANSE, 2, 12, 9, 'padel', 'Sesión para principiantes.'],
    ['futbol', 'Partido de fútbol 7', 'Fútbol', ALCO, 5, 14, 14, 'futbol', 'Partido amistoso.'],
    ['basket', 'Baloncesto al aire libre', 'Baloncesto', SANSE, 12, 24, 1, 'pista', 'Partidos cortos por equipos mezclados.'],
    ['ruta', 'Ruta de senderismo', 'Senderismo', ALCO, 20, 20, 2, 'senderismo', 'Ruta circular de dificultad baja, abierta a gente de cualquier centro.'],
    ['yoga', 'Yoga en el parque', null, ALCO, 45, 10, 0, null, 'Trae esterilla.'],
  ]) {
    const upload = photo && await (await fetch(`${BASE}/panel/fotos`, { method: 'POST', body: await picture(photo), headers: { cookie, origin: BASE } })).json();
    const [row] = await query(`insert into public.events (center_id, name, description, category, sport_id, location, contact, starts_at, ends_at, registration_deadline, capacity, status, photo_id, photo_alt)
      values ($1, $2, $3, $4, (select id from public.sports where name = $5), 'Pista exterior municipal', 'eventos@example.com', now() + $6 * interval '1 day', now() + $6 * interval '1 day' + interval '2 hours',
        now() + $6 * interval '1 day' - interval '1 hour', $7, 'published', $8, $9) returning id`,
    [center, name, description, sport ? 'deporte' : 'bienestar', sport, days, capacity, upload?.id ?? null, upload ? 'Foto de la actividad' : null]);
    ids[key] = row.id;
    await query(`insert into public.registrations (event_id, work_center_id, full_name, email) select $1, $2, 'Persona Ficticia', 'p' || n || '@example.com' from generate_series(1, $3::int) n`, [row.id, SANSE, taken]);
  }
});
after(() => app?.stop());

test('enlaces de mapas: se entienden los de Google, se rechazan los demás y no se confunde el centro de la pantalla', async () => {
  assert.equal(targetFromLink(PIN), '40.5512,-3.6261');
  assert.equal(targetFromLink('https://maps.google.com/?q=40.5,-3.6'), '40.5,-3.6');
  assert.equal(targetFromLink('https://www.google.es/maps/@40.1,-3.1,15z'), null);
  assert.equal(targetFromLink('https://www.google.com/maps/place/Polideportivo/@40.1,-3.1,15z'), null); // Un nombre suelto no basta.
  assert.equal(targetFromLink('https://www.google.com/maps/place/Pista,+C.+de+Ejemplo,+1,+Alcobendas/data=!4m2!3m1!1s0x1:0x2'), 'Pista, C. de Ejemplo, 1, Alcobendas');
  assert.equal(targetFromLink('https://www.google.com/maps/place/%E0%A4%A/'), null);
  for (const bad of ['https://example.com/maps', 'https://maps.google.example.com/', 'https://www.google.com/search?q=x', 'https://www.google.com.example.com/maps', 'https://user@maps.app.goo.gl/x', 'https://maps.app.goo.gl:8443/x', 'www.pista.es']) {
    assert.equal(readPlace(bad), 'invalid', bad);
    assert.equal(mapLinks(bad, null), null, bad);
  }
  assert.deepEqual(readPlace('  Calle de  Ejemplo, 1 '), { address: 'Calle de Ejemplo, 1' });
  assert.deepEqual(readPlace('Mira: https://maps.app.goo.gl/abc'), { link: 'https://maps.app.goo.gl/abc' });
  assert.equal(readPlace('  '), null);

  // Enlaces cortos: se siguen solo por direcciones de Google Maps.
  const asked = [];
  const google = (location) => async (url) => { asked.push(url); return new Response(null, location ? { status: 302, headers: { location } } : { status: 404 }); };
  assert.equal(await findTarget('https://maps.app.goo.gl/abc', google(PIN)), '40.5512,-3.6261');
  assert.equal(await findTarget('https://maps.app.goo.gl/abc', google('http://169.254.169.254/latest')), null);
  assert.equal(await findTarget('https://maps.app.goo.gl/abc', google(null)), null);
  assert.equal(await findTarget('https://maps.app.goo.gl/abc', async () => { throw new Error('sin red'); }), null);
  assert.deepEqual(asked, Array(3).fill('https://maps.app.goo.gl/abc'));
  assert.deepEqual(mapLinks('https://maps.app.goo.gl/abc', '40.5,-3.6'), {
    google: 'https://maps.app.goo.gl/abc', apple: 'https://maps.apple.com/?daddr=40.5%2C-3.6', waze: 'https://waze.com/ul?ll=40.5%2C-3.6&navigate=yes' });
  assert.deepEqual(mapLinks('https://maps.app.goo.gl/abc', null), { google: 'https://maps.app.goo.gl/abc', apple: null, waze: null });
  assert.equal(mapLinks('Calle A, 1', 'Calle A, 1').waze, 'https://waze.com/ul?q=Calle%20A%2C%201&navigate=yes');
});

test('buscador: periodos en días de Madrid, texto sin acentos y direcciones', () => {
  const range = (when, now) => whenRange(when, new Date(now)).map((d) => d.toISOString());
  // Jueves 14 de enero de 2027.
  assert.deepEqual(range('semana', '2027-01-14T10:00Z'), ['2027-01-14T10:00:00.000Z', '2027-01-17T23:00:00.000Z']);
  assert.deepEqual(range('finde', '2027-01-14T10:00Z'), ['2027-01-15T23:00:00.000Z', '2027-01-17T23:00:00.000Z']);
  assert.deepEqual(range('finde', '2027-01-17T10:00Z'), ['2027-01-17T10:00:00.000Z', '2027-01-17T23:00:00.000Z']);
  // Domingo a las 23:30 UTC ya es lunes en Madrid; y ese fin de semana cambia la hora.
  assert.deepEqual(range('finde', '2027-03-21T23:30Z'), ['2027-03-26T23:00:00.000Z', '2027-03-28T22:00:00.000Z']);

  const now = new Date('2027-01-14T10:00Z');
  const event = { name: 'Iniciación al pádel', description: 'Con monitor', sportId: 's', sportName: 'Pádel', centerId: 'c',
    startsAt: new Date('2027-01-16T10:00Z'), endsAt: new Date('2027-01-16T12:00Z'), spots: 2, availability: 'open' };
  const found = (change, e = event) => matches(e, { ...NO_FILTERS, ...change }, now);
  for (const text of ['padel', 'PÁDEL', 'monitor iniciacion', '']) assert.ok(found({ text }), text);
  assert.ok(!found({ text: 'pádel fútbol' }));
  assert.ok(found({ when: 'finde', free: true, sport: 's', center: 'c' }));
  assert.ok(!found({ center: 'otro' }));
  assert.ok(!found({ free: true }, { ...event, availability: 'closed' }));
  assert.ok(!found({ when: 'semana' }, { ...event, startsAt: new Date('2027-01-18T10:00Z'), endsAt: new Date('2027-01-18T11:00Z') }));

  const filters = { text: 'pádel y más', sport: SANSE, center: ALCO, when: '30dias', free: true };
  assert.deepEqual(readFilters(Object.fromEntries(new URL(finderUrl(filters), 'http://x').searchParams)), filters);
  assert.deepEqual(readFilters({ deporte: 'x', centro: [SANSE], cuando: 'toString', libres: 'si' }), NO_FILTERS);
  assert.deepEqual(['0', '13', '-1', 'x', '99999'].map((ver) => readShown({ ver })), [12, 24, 12, 12, 12]);
  assert.equal(nothingFound({ ...NO_FILTERS, when: 'finde' }, 'Bádminton'), 'No hay bádminton este fin de semana');
});

test('calendario: horas en UTC, textos protegidos y líneas cortas', () => {
  const file = calendarFile({ id: 'x', name: 'Fútbol; 7, mixto', description: `Línea 1\nBEGIN:VEVENT ${'ñ'.repeat(80)}`, place: 'Calle A, 1', contact: 'a@example.com',
    startsAt: new Date('2027-01-15T17:30Z'), endsAt: new Date('2027-01-15T19:30Z'), url: 'https://example.com/eventos/x' }, new Date('2027-01-01T00:00Z'));
  assert.match(file, /DTSTART:20270115T173000Z\r\nDTEND:20270115T193000Z\r\nSUMMARY:Fútbol\\; 7\\, mixto\r\nLOCATION:Calle A\\, 1\r\n/);
  assert.match(file, /TRIGGER:-PT2H/);
  assert.equal(file.match(/^BEGIN:VEVENT/gm).length, 1);
  assert.ok(file.split('\r\n').every((line) => Buffer.byteLength(line) <= 75));
  assert.ok(file.replaceAll('\r\n ', '').includes('ñ'.repeat(80)));
});

test('la administración pone el mapa y destaca una actividad', async () => {
  await page.goto(`${BASE}/panel/eventos/${ids.ruta}`);
  const place = page.getByLabel('Enlace de Google Maps o dirección (opcional)');
  await place.fill('https://example.com/mapa');
  await see('Pega un enlace de Google Maps o escribe la dirección.');
  await place.fill('https://www.google.com/maps/@40.1,-3.1,15z');
  await page.getByText('Solo se podrá abrir en Google Maps').waitFor();
  await place.fill(PIN);
  await page.getByText('Se podrá abrir en Google Maps, Apple Maps y Waze.').waitFor();
  assert.equal(await link('Probar').getAttribute('href'), 'https://www.google.com/maps/search/?api=1&query=40.5512%2C-3.6261');
  await button('Guardar cambios').click();
  await see('Cambios guardados.');
  assert.deepEqual(await query('select map_place, map_target from public.events where id = $1', [ids.ruta]), [{ map_place: PIN, map_target: '40.5512,-3.6261' }]);
  await query(`update public.events set map_place = 'Calle de Ejemplo, 1', map_target = 'Calle de Ejemplo, 1' where id = $1`, [ids.basket]);

  await page.goto(`${BASE}/panel/eventos/${ids.padel}`);
  await button('Destacar').click();
  await see('Ahora ocupa el espacio grande de la portada.');
  await page.goto(`${BASE}/panel/eventos/${ids.ruta}`);
  await see('Ocupa el espacio grande de la portada. Solo puede haber una: sustituye a «Iniciación al pádel».');
  await shot('b6-panel');
  await button('Destacar').click();
  await button('Quitar de la portada').waitFor();
  await page.goto(`${BASE}/panel/actividad`);
  assert.equal(await page.getByText('Destacó un evento en la portada').count(), 2);
});

test('portada: destacada, lista por fecha y avisos de pocas plazas', async () => {
  await page.goto(`${BASE}/?vista=lista`);
  const featured = page.locator('.event-featured');
  assert.match(await featured.innerText(), /Destacada · [\s\S]*Ruta de senderismo[\s\S]*Alcobendas[\s\S]*18 plazas libres de 20[\s\S]*Ver y apuntarme/);
  assert.deepEqual(await names(), ['Iniciación al pádel', 'Partido de fútbol 7', 'Baloncesto al aire libre', 'Yoga en el parque']);
  await see('Quedan 3 plazas');
  const full = page.locator('.event-card.full');
  assert.match(await full.innerText(), /Completo[\s\S]*Ver detalles/);
  for (const img of await page.locator('.event-cards img, .event-featured img').all()) { await img.scrollIntoViewIfNeeded(); await img.evaluate((e) => e.decode()); }
  await shot('b6-portada');
});

test('buscar y combinar filtros; cada uno se quita por separado y viven en la dirección', async () => {
  await page.goto(`${BASE}/?vista=lista`);
  await page.getByLabel('Qué te apetece').fill('FUTBOL');
  await button('Buscar').click();
  await page.waitForURL(`${BASE}/?buscar=FUTBOL`);
  await see('1 actividad');
  assert.deepEqual(await names(), ['Partido de fútbol 7']);
  assert.equal(await page.locator('.event-featured').count(), 0);

  await page.goto(`${BASE}/?vista=lista`);
  await page.getByLabel('Centro').selectOption('Alcobendas');
  await page.getByLabel('Cuándo').selectOption('Próximos 30 días');
  await button('Buscar').click();
  await see('2 actividades');
  assert.deepEqual(await page.getByRole('navigation', { name: 'Deporte' }).getByRole('link').allInnerTexts(), ['Todos', 'Fútbol', 'Senderismo']);
  await page.getByLabel('Solo con plazas libres').check();
  await see('1 actividad');
  assert.deepEqual(await names(), ['Ruta de senderismo']);
  await shot('b6-resultados');
  const shared = page.url();
  await link('Quitar filtro: Con plazas libres').click();
  await see('2 actividades');
  await link('Fútbol').click();
  await see('1 actividad');
  await page.goBack();
  await see('2 actividades');
  await page.goto(shared); // La búsqueda se puede compartir.
  assert.deepEqual(await names(), ['Ruta de senderismo']);
  assert.equal(await page.getByLabel('Centro').locator('option:checked').innerText(), 'Alcobendas');
  assert.ok(await page.getByLabel('Solo con plazas libres').isChecked());
  await link('Quitar filtros').click();
  await page.waitForURL(`${BASE}/?vista=lista`);

  await page.goto(`${BASE}/?buscar=esgrima&cuando=semana`);
  await see('No hay actividades con «esgrima» esta semana');
  await see('Lo próximo');
  assert.equal((await names()).length, 3);
});

test('en el móvil el menú se pliega y los filtros se eligen en una ventana con el recuento al momento', async () => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${BASE}/?vista=lista`);
  assert.ok(!(await link('Cómo funciona').isVisible()));
  await button('Menú').click();
  await link('Cómo funciona').waitFor();
  await shot('b6-movil-menu');
  await button('Menú').click();
  await button('Filtros').click();
  await dialog().getByText('Senderismo', { exact: true }).click();
  await dialog().getByRole('button', { name: 'Ver 1 actividad' }).waitFor();
  await dialog().getByLabel('Centro').selectOption('San Sebastián de los Reyes');
  await dialog().getByRole('button', { name: 'Ver 0 actividades' }).waitFor();
  await dialog().getByLabel('Centro').selectOption('Alcobendas');
  await page.screenshot({ path: process.env.SCREENSHOT_DIR ? join(process.env.SCREENSHOT_DIR, 'b6-movil-filtros.png') : undefined });
  await dialog().getByRole('button', { name: 'Ver 1 actividad' }).click();
  await button('Filtros (2)').waitFor();
  assert.deepEqual(await names(), ['Ruta de senderismo']);
  await page.getByLabel('Qué te apetece').fill('padel'); // Conserva los filtros elegidos.
  await page.keyboard.press('Enter');
  await see('No hay senderismo con «padel» en Alcobendas');
  await shot('b6-movil-vacio');
  await page.setViewportSize({ width: 1280, height: 900 });
});

test('«Ver más» añade de doce en doce', async () => {
  await query(`insert into public.events (center_id, name, category, location, contact, starts_at, ends_at, registration_deadline, capacity, status)
    select $1, 'Charla ' || lpad(n::text, 2, '0'), 'formacion', 'Sala', 'x', now() + (100 + n) * interval '1 day', now() + (101 + n) * interval '1 day', now() + interval '9 days', 9, 'published' from generate_series(1, 26) n`, [SANSE]);
  await page.goto(`${BASE}/?buscar=charla`);
  await see('26 actividades');
  assert.equal((await names()).length, 12);
  await link('Ver más').click();
  await page.waitForURL(/ver=24/);
  await page.locator('.event-cards > :nth-child(24)').waitFor();
  await link('Ver más').click();
  await page.locator('.event-cards > :nth-child(26)').waitFor();
  assert.equal(await link('Ver más').count(), 0);
  await query(`delete from public.events where name like 'Charla%'`);
});

test('página de la actividad: calendario, cómo llegar, compartir y otras actividades', async () => {
  const url = `${BASE}/eventos/${ids.basket}`;
  await page.goto(url);
  await see('Calle de Ejemplo, 1');
  assert.deepEqual(await names(), ['Iniciación al pádel', 'Ruta de senderismo', 'Yoga en el parque']); // Con plazas, y antes el mismo centro.
  await page.locator('.hero img').evaluate((e) => e.decode());
  await shot('b6-evento');

  await link('Añadir al calendario').click();
  await dialog().getByText('2 horas antes').waitFor();
  const google = new URL(await dialog().getByRole('link', { name: /Google Calendar/ }).getAttribute('href'));
  assert.equal(google.host, 'calendar.google.com');
  assert.equal(google.searchParams.get('location'), 'Pista exterior municipal, Calle de Ejemplo, 1');
  const download = page.waitForEvent('download');
  await dialog().getByRole('link', { name: /Apple, Outlook/ }).click();
  assert.equal((await download).suggestedFilename(), 'baloncesto-al-aire-libre.ics');
  const ics = await fetch(`${url}/calendario`);
  assert.match(ics.headers.get('content-type'), /^text\/calendar/);
  assert.ok((await ics.text()).replaceAll('\r\n ', '').includes(`URL:${url}\r\n`));

  await link('Cómo llegar').click();
  assert.match(await dialog().getByRole('link', { name: 'Google Maps' }).getAttribute('href'), /destination=Calle%20de%20Ejemplo%2C%201$/);
  await dialog().getByRole('link', { name: 'Waze' }).waitFor();
  assert.equal(await dialog().getByRole('link', { name: 'Apple Maps' }).count(), 0); // Solo en iPhone, iPad y Mac.
  await dialog().getByRole('button', { name: 'Cerrar' }).click();

  await page.context().grantPermissions(['clipboard-read', 'clipboard-write'], { origin: BASE });
  await link('Compartir').click();
  const whatsapp = new URL(await dialog().getByRole('link', { name: /WhatsApp/ }).getAttribute('href')).searchParams.get('text');
  assert.match(whatsapp, /^Baloncesto al aire libre\n[\s\S]*\nSan Sebastián de los Reyes\nhttp/);
  assert.ok(whatsapp.endsWith(url));
  await dialog().getByRole('button', { name: 'Copiar enlace' }).click();
  await dialog().getByRole('button', { name: 'Enlace copiado' }).waitFor();
  assert.equal(await page.evaluate(() => navigator.clipboard.readText()), url);
  await page.keyboard.press('Escape');
  await dialog().waitFor({ state: 'detached' });

  // Lo que ven WhatsApp y las redes.
  const image = await page.locator('meta[property="og:image"]').getAttribute('content');
  assert.equal(image, `${url}/imagen`);
  const info = await sharp(Buffer.from(await (await fetch(image)).arrayBuffer())).metadata();
  assert.deepEqual([info.format, info.width, info.height, info.exif], ['jpeg', 1200, 630, undefined]);
});

test('en un iPhone, las ventanas caben y aparece Apple Maps', async () => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, permissions: [] });
  await context.addInitScript(() => {
    Object.defineProperty(navigator, 'platform', { get: () => 'iPhone' });
    navigator.share = async (data) => { window.shared = data; };
  });
  const phone = await context.newPage();
  const errors = [];
  phone.on('pageerror', (e) => errors.push(e.stack));
  phone.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await phone.goto(`${BASE}/eventos/${ids.basket}`);
  for (const [name, file] of [['Añadir al calendario', 'calendario'], ['Cómo llegar', 'llegar'], ['Compartir', 'compartir']]) {
    await phone.getByRole('link', { name, exact: true }).click();
    const sheet = phone.getByRole('dialog');
    if (file === 'llegar') assert.equal(await sheet.getByRole('link', { name: 'Apple Maps' }).getAttribute('href'), 'https://maps.apple.com/?daddr=Calle%20de%20Ejemplo%2C%201');
    if (file === 'compartir' && process.env.SCREENSHOT_DIR) await phone.waitForTimeout(500);
    if (process.env.SCREENSHOT_DIR) await phone.screenshot({ path: join(process.env.SCREENSHOT_DIR, `b6-movil-${file}.png`) });
    if (file === 'compartir') {
      await sheet.getByRole('button', { name: /Más opciones/ }).click();
      await sheet.waitFor({ state: 'detached' });
      assert.equal(await phone.evaluate(() => window.shared.url), `${BASE}/eventos/${ids.basket}`);
    } else await sheet.getByRole('button', { name: 'Cerrar' }).click();
  }
  await phone.getByLabel('Nombre y apellidos').fill('Ana Ficticia');
  await phone.getByLabel('Correo electrónico').fill('ana@example.com');
  await phone.getByLabel('Centro de trabajo').selectOption('Alcobendas');
  await phone.getByRole('button', { name: 'Apuntarme' }).click();
  const joined = phone.locator('.joined');
  await joined.getByRole('link', { name: 'Añadir al calendario' }).click();
  await phone.getByRole('dialog').getByRole('button', { name: 'Cerrar' }).click();
  if (process.env.SCREENSHOT_DIR) { await phone.waitForTimeout(700); await joined.screenshot({ path: join(process.env.SCREENSHOT_DIR, 'b6-movil-exito.png') }); }
  assert.deepEqual(errors, []);
  await context.close();
});

test('sin mapa no hay botón, y lo cancelado o pasado no se ofrece', async () => {
  await page.goto(`${BASE}/eventos/${ids.yoga}`);
  await link('Compartir').waitFor();
  assert.equal(await link('Cómo llegar').count(), 0);
  assert.equal((await fetch(`${BASE}/eventos/${ids.yoga}/imagen`)).status, 404);
  await query(`update public.events set status = 'cancelled' where id = any($1)`, [[ids.yoga, ids.ruta]]);
  await page.reload();
  await see('Cancelado');
  assert.equal(await link('Añadir al calendario').count(), 0);
  assert.equal((await fetch(`${BASE}/eventos/${ids.yoga}/calendario`)).status, 404);
  assert.equal((await fetch(`${BASE}/eventos/no-existe/calendario`)).status, 404);
  await page.goto(`${BASE}/?vista=lista`); // La destacada se ha cancelado: el espacio desaparece.
  await page.locator('.event-cards').waitFor();
  assert.equal(await page.locator('.event-featured').count(), 0);
  await query(`update public.organizations set featured_event_id = $1`, [ids.basket]);
});

test('sin JavaScript se puede buscar, filtrar y usar cada enlace', async () => {
  const context = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 390, height: 844 } });
  const plain = await context.newPage();
  await plain.goto(`${BASE}/?vista=lista`);
  await plain.getByRole('navigation', { name: 'Principal' }).getByRole('link', { name: 'Cómo funciona' }).waitFor();
  await plain.getByLabel('Centro').selectOption('San Sebastián de los Reyes');
  await plain.getByLabel('Qué te apetece').fill('padel');
  await plain.getByRole('button', { name: 'Buscar' }).click();
  await plain.getByText('1 actividad', { exact: true }).waitFor();
  await plain.goto(`${BASE}/eventos/${ids.basket}`);
  assert.equal(await plain.getByRole('link', { name: 'Añadir al calendario' }).getAttribute('href'), `/eventos/${ids.basket}/calendario`);
  assert.match(await plain.getByRole('link', { name: 'Cómo llegar' }).getAttribute('href'), /^https:\/\/www\.google\.com\/maps\//);
  assert.match(await plain.getByRole('link', { name: 'Compartir' }).getAttribute('href'), /^https:\/\/wa\.me\//);
  await context.close();
});

test('las pantallas nuevas caben en móvil, tableta y portátil', async () => {
  await app.fits('b6-ancho-portada', `${BASE}/?vista=lista`);
  await app.fits('b6-ancho-resultados', `${BASE}/?centro=${SANSE}&cuando=30dias&libres=1&buscar=a`);
  await app.fits('b6-ancho-vacio', `${BASE}/?buscar=${'esgrima'.repeat(10)}&libres=1`);
  await app.fits('b6-ancho-evento', `${BASE}/eventos/${ids.basket}`);
  await app.fits('b6-ancho-panel', `${BASE}/panel/eventos/${ids.basket}`);
});

test('el navegador no ha registrado errores', () => assert.deepEqual(app.browserErrors, []));
