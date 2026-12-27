// Calendario del panel en un navegador real: vistas, filtros, crear y mover, avisos y permisos.
// Los correos los recibe un servidor de mentira en este mismo ordenador.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readdir, readFile } from 'node:fs/promises';
import { saveOrganizer } from '../scripts/local-postgres.mjs';
import { calendarOf } from '../lib/calendar.ts';
import { daysBetween, hoursLabel, isDay, occupies, periodOf, placeInDay, shifted } from '../lib/calendar-view.ts';
import { startApp } from './app-harness.mjs';

const SANSE = '00000000-0000-4000-8000-000000000001';
const ALCO = '00000000-0000-4000-8000-000000000002';
const inbox = [];
let app, BASE, admin, page, see, server, ids;

let failed;
const step = (name, fn) => test(name, async () => {
  if (failed) throw new Error(`No se ha probado: antes falló «${failed}».`);
  try { await fn(); } catch (error) { failed = name; throw error; }
});
const query = async (sql, params) => (await admin.query(sql, params)).rows;
const start = async (id) => (await query(`select to_char(starts_at at time zone 'Europe/Madrid', 'YYYY-MM-DD HH24:MI') as s, to_char(ends_at at time zone 'Europe/Madrid', 'YYYY-MM-DD HH24:MI') as e,
  to_char(registration_deadline at time zone 'Europe/Madrid', 'YYYY-MM-DD HH24:MI') as d from public.events where id = $1`, [id])).map((r) => [r.s, r.e, r.d])[0];
const grid = () => page.locator('.cal-wide').first();
const day = (n) => page.locator('.cal-month .cal-day:not(.outside)').nth(n - 1);
const dialog = () => page.getByRole('dialog');
const open = async (path) => { await page.goto(`${BASE}/panel/calendario?${path}`); };

async function add(name, from, to, { center = SANSE, category = 'deporte', location = 'Sala', status = 'published', capacity = 10, sport = null } = {}) {
  return (await query(`insert into public.events (center_id, name, category, location, contact, starts_at, ends_at, registration_deadline, capacity, sport_id, status)
    values ($1, $2, $3, $4, 'eventos@example.com', $5::timestamp at time zone 'Europe/Madrid', $6::timestamp at time zone 'Europe/Madrid', $5::timestamp at time zone 'Europe/Madrid' - interval '2 days', $7, $8,
      case when $9 = 'cancelled' then 'published' else $9 end) returning id`,
  [center, name, category, location, from, to, capacity, sport, status]))[0].id;
}
const join = (id, who, status = 'active') => query(`insert into public.registrations (event_id, work_center_id, full_name, email, status, waitlisted) values ($1, $2, $3, $4, $5, $5 = 'waiting')`,
  [id, SANSE, `Persona ${who}`, `${who}@example.com`, status]);

test('fechas: periodos, cambios de año y de hora', () => {
  const month = periodOf('mes', '2027-01-15');
  assert.deepEqual([month.title, month.gridFrom, month.gridTo, month.previous, month.next], ['Enero de 2027', '2026-12-28', '2027-02-01', '2026-12-01', '2027-02-01']);
  assert.equal(daysBetween(periodOf('mes', '2027-02-10').gridFrom, periodOf('mes', '2027-02-10').gridTo).length, 28);
  assert.equal(periodOf('mes', '2027-01-31').next, '2027-02-01');
  assert.equal(periodOf('semana', '2027-01-01').title, '28 de diciembre de 2026 a 3 de enero de 2027');
  assert.equal(periodOf('semana', '2027-01-17').from, '2027-01-11');
  assert.equal(periodOf('dia', '2027-01-15').title, 'Viernes 15 de enero de 2027');
  assert.deepEqual(['2027-02-29', '2027-1-1', 'x', ['2027-01-01'], '2028-02-29'].map(isDay), [false, false, false, false, true]);
  assert.equal(shifted('2027-03-26T20:30', '2027-03-26T18:30', '2027-03-29T18:30'), '2027-03-29T20:30');

  const night = { startsAt: '2027-01-15T22:00', endsAt: '2027-01-17T00:00' };
  assert.deepEqual(['14', '15', '16', '17'].map((d) => occupies(night, `2027-01-${d}`)), [false, true, true, false]);
  assert.deepEqual([hoursLabel(night, '2027-01-15'), hoursLabel(night, '2027-01-16')], ['Desde las 22:00', 'Todo el día']);
});

test('los eventos que se pisan se reparten el ancho; los demás, no', () => {
  const at = (id, from, to) => ({ id, startsAt: `2027-01-15T${from}`, endsAt: `2027-01-15T${to}` });
  const slots = placeInDay([at('a', '10:00', '12:00'), at('b', '11:00', '13:00'), at('c', '12:00', '14:00'), at('d', '18:00', '18:10'), at('e', '23:50', '23:59')], '2027-01-15');
  assert.deepEqual(slots.map((s) => [s.id, s.lane, s.lanes]), [['a', 0, 2], ['b', 1, 2], ['c', 0, 2], ['d', 0, 1], ['e', 0, 1]]);
  assert.equal(slots[3].end - slots[3].start, 40);
  assert.equal(slots[4].end, 1440);
  const file = calendarOf([1, 2].map((n) => ({ id: String(n), name: `Acto ${n}`, description: '', place: '', contact: '', url: '', startsAt: new Date(0), endsAt: new Date(1) })));
  assert.equal(file.match(/BEGIN:VEVENT/g).length, 2);
  assert.ok(!file.includes('VALARM'));
});

before(async () => {
  server = createServer((request, response) => {
    let body = '';
    request.on('data', (chunk) => { body += chunk; });
    request.on('end', () => { inbox.push(JSON.parse(body)); response.writeHead(201, { 'content-type': 'application/json' }).end('{}'); });
  });
  await new Promise((resolve) => server.listen(4002, '127.0.0.1', resolve));
  app = await startApp({ name: 'calendario', port: 4001, dbPort: 54970, env: {
    BREVO_API_KEY: 'x', MAIL_FROM: 'eventflow@example.com', BREVO_API_URL: 'http://127.0.0.1:4002/', SITE_URL: 'http://localhost:4001' } });
  ({ base: BASE, admin, page, see } = app);
  const password = await saveOrganizer(app.db, 'administracion@example.com', 'Administración Ficticia');
  const [{ id: padel }] = await query(`insert into public.sports (organization_id, name) select id, 'Pádel ficticio' from public.organizations returning id`);
  const court = { location: 'Pista exterior', capacity: 2 };
  ids = {
    basket: await add('Baloncesto de prueba', '2031-01-15 18:30', '2031-01-15 20:30', court),
    volley: await add('Voleibol de prueba', '2031-01-15 19:00', '2031-01-15 20:00', { ...court, location: ' pista EXTERIOR', status: 'draft' }),
    yoga: await add('Yoga de prueba', '2031-01-15 14:00', '2031-01-15 15:00', { category: 'bienestar' }),
    dinner: await add('Cena de prueba', '2031-01-15 21:00', '2031-01-15 23:00', { center: ALCO, category: 'social' }),
    padel: await add('Pádel de prueba', '2031-01-22 18:00', '2031-01-22 19:30', { sport: padel }),
    long: await add('Viaje de prueba', '2031-01-24 9:00', '2031-01-26 18:00', { center: ALCO }),
    gone: await add('Carrera anulada', '2031-01-28 10:00', '2031-01-28 12:00', { status: 'cancelled' }),
    far: await add('Acto lejano', '2031-06-10 10:00', '2031-06-10 12:00', { category: 'formacion' }),
  };
  await query("update public.events set status = 'cancelled' where id = $1", [ids.gone]);
  for (const who of ['uno', 'dos']) await join(ids.basket, who);
  await join(ids.basket, 'tres', 'waiting');
  await query('delete from private.emails');
  await page.goto(`${BASE}/login`);
  await page.getByLabel('Correo electrónico').fill('administracion@example.com');
  await page.getByLabel('Contraseña').fill(password);
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
  await page.waitForURL(`${BASE}/panel`);
});
after(async () => { await app?.stop(); server?.close(); });

step('el mes muestra cada evento en su día, con su estado, y avisa de lo que coincide', async () => {
  await page.getByRole('link', { name: 'Calendario', exact: true }).click();
  await page.waitForURL(`${BASE}/panel/calendario`);
  await open('vista=mes&fecha=2031-01-15');
  await see('Enero de 2031');
  await see('7 eventos en 2 centros');
  assert.equal(await day(15).locator('.cal-ev').count(), 2); // Hay cuatro: dos y «2 más».
  await day(15).getByRole('link', { name: '2 más' }).waitFor();
  for (const n of [24, 25, 26]) assert.match(await day(n).innerText(), /Viaje de prueba/);
  assert.match(await day(25).innerText(), /Sigue/);
  assert.match(await day(28).innerText(), /Cancelado/);
  assert.match(await page.locator('.notice.warning').innerText(), /Coinciden en Pista exterior: «Baloncesto de prueba».*«Voleibol de prueba»/);
  assert.equal(await page.locator('.notice.warning p').count(), 1); // La pareja sale una vez.
  await app.shot('calendario-mes');
  await page.getByRole('link', { name: 'Mes siguiente' }).click();
  await see('Febrero de 2031');
  await page.getByRole('link', { name: 'Ir a esa fecha' }).click(); // Un mes vacío lleva al siguiente evento.
  await see('Junio de 2031');
});

step('semana, día y agenda', async () => {
  await open('vista=semana&fecha=2031-01-15');
  await see('13 a 19 de enero de 2031');
  const box = async (name) => grid().locator('.cal-ev', { hasText: name }).boundingBox();
  const [a, b, y] = [await box('Baloncesto'), await box('Voleibol'), await box('Yoga')];
  assert.ok(a.x + a.width <= b.x + 1, 'lo que coincide va al lado, no encima');
  assert.ok(Math.abs(a.height - 126) < 3 && Math.abs(y.height - 62) < 3, 'la altura es la duración');
  assert.ok(Math.abs((a.y - y.y) - 4.5 * 64) < 2);
  await app.shot('calendario-semana');
  await page.getByRole('navigation', { name: 'Vista' }).getByRole('link', { name: 'Día' }).click();
  await see('Miércoles 15 de enero de 2031');
  assert.deepEqual(await grid().locator('.cal-head b').allInnerTexts(), ['Alcobendas', 'San Sebastián de los Reyes']);
  assert.equal(await page.locator('.cal-narrow:visible').count(), 0); // La lista del móvil no se repite.
  await app.shot('calendario-dia');
  await page.getByRole('navigation', { name: 'Vista' }).getByRole('link', { name: 'Agenda' }).click();
  await see('15 de enero a 13 de febrero de 2031');
  assert.deepEqual(await page.locator('.cal-agenda h2').allInnerTexts(), ['Miércoles 15 de enero', 'Miércoles 22 de enero', 'Viernes 24 de enero', 'Martes 28 de enero']);
  await app.shot('calendario-agenda');
});

step('los filtros se combinan, se conservan al cambiar de fecha y valen para la descarga', async () => {
  await open('vista=mes&fecha=2031-01-15');
  await page.getByLabel('Centro', { exact: true }).selectOption({ label: 'Alcobendas' });
  await page.getByRole('button', { name: 'Filtrar', exact: true }).click();
  await see('2 eventos en 1 centro');
  await page.getByLabel('Categoría').selectOption('social');
  await page.getByRole('button', { name: 'Filtrar', exact: true }).click();
  await see('1 evento en 1 centro');
  await page.getByRole('link', { name: 'Mes siguiente' }).click();
  await see('Ningún evento coincide con estos filtros');
  const file = page.waitForEvent('download');
  await page.getByRole('link', { name: 'Descargar calendario' }).click();
  const text = await (await (await file).createReadStream()).toArray().then((x) => Buffer.concat(x).toString());
  assert.deepEqual(text.match(/SUMMARY:.*/g).map((x) => x.trim()), ['SUMMARY:Cena de prueba']);
  await page.getByLabel('Categoría').selectOption('otro');
  await page.getByRole('button', { name: 'Filtrar', exact: true }).click();
  await page.waitForURL(/categoria=otro/);
  await page.getByRole('link', { name: 'Descargar calendario' }).click();
  await see('No hay actividades publicadas próximas con estos filtros: no hay nada que descargar.');
  await page.getByRole('link', { name: 'Quitar filtros' }).click();
  await page.waitForURL((u) => !u.search.includes('categoria'));
  await page.goto(`${BASE}/panel/calendario?vista=x&fecha=2031-02-31&centro=1&categoria=toString`); // Direcciones raras: sin error.
  await page.getByRole('heading', { level: 1 }).waitFor();
});

step('un evento se abre sin salir del calendario', async () => {
  await open('vista=semana&fecha=2031-01-15');
  await grid().locator('.cal-ev', { hasText: 'Baloncesto' }).click();
  await dialog().getByText('Miércoles 15 de enero, de 18:30 a 20:30').waitFor();
  await dialog().getByText('1 persona en la lista de espera.').waitFor();
  assert.match(await dialog().innerText(), /Coincide en el mismo lugar con «Voleibol de prueba» \(borrador\)/);
  assert.deepEqual(await dialog().locator('.cal-actions > *').allInnerTexts(), ['Inscritos (2)', 'Editar', 'Cambiar fecha', 'Página pública']);
  await app.shot('calendario-evento');
  await dialog().getByRole('button', { name: 'Cerrar' }).click();
  await grid().locator('.cal-ev', { hasText: 'Voleibol' }).click();
  assert.deepEqual(await dialog().locator('.cal-actions > *').allInnerTexts(), ['Editar', 'Cambiar fecha']);
  await page.keyboard.press('Escape');
  await dialog().waitFor({ state: 'detached' });
  await open('vista=mes&fecha=2031-01-15');
  await day(28).locator('.cal-ev').click();
  assert.deepEqual(await dialog().locator('.cal-actions > *').allInnerTexts(), ['Inscritos (0)', 'Página pública']);
});

const emails = () => query(`select r.email, m.kind from private.emails m join public.registrations r on r.id = m.registration_id where m.sent_at is null order by m.id`);
const people = () => query('select id, status from public.registrations where event_id = $1 order by id', [ids.basket]);

step('arrastrar a otro día pregunta antes, no borra a nadie y deja el aviso', async () => {
  const was = await people();
  await open('vista=semana&fecha=2031-01-15');
  // Como con la mano: varios movimientos, no un salto.
  const drag = async () => {
    const event = grid().locator('.cal-ev', { hasText: 'Baloncesto' });
    await event.scrollIntoViewIfNeeded();
    const [from, to] = [await event.boundingBox(), await grid().locator('.cal-column').nth(4).boundingBox()];
    await page.mouse.move(from.x + 20, from.y + 40);
    await page.mouse.down();
    await page.mouse.move(from.x + 60, from.y + 45, { steps: 3 });
    await page.mouse.move(to.x + 40, from.y + 40, { steps: 5 });
    await page.mouse.up();
  };
  await drag();
  await dialog().getByText('Viernes 17 de enero, de 18:30 a 20:30').waitFor();
  assert.match(await dialog().innerText(), /3 personas siguen apuntadas o en espera: nadie pierde su sitio\.\s+Les llegará un correo con el cambio\./);
  assert.match(await dialog().innerText(), /La inscripción se cerrará el miércoles 15 de enero a las 18:30/);
  await app.shot('calendario-mover');
  await dialog().getByRole('button', { name: 'No mover' }).click();
  assert.equal((await start(ids.basket))[0], '2031-01-15 18:30');
  await drag();
  await dialog().getByRole('button', { name: 'Mover y avisar' }).click();
  await see('«Baloncesto de prueba» pasa al viernes 17 de enero a las 18:30. Avisaremos por correo a quien está apuntado.');
  assert.deepEqual(await start(ids.basket), ['2031-01-17 18:30', '2031-01-17 20:30', '2031-01-15 18:30']);
  assert.deepEqual(await people(), was);
  assert.deepEqual((await emails()).map((m) => `${m.kind} ${m.email}`).sort(), ['changed dos@example.com', 'changed tres@example.com', 'changed uno@example.com']);
  assert.equal(inbox.length, 0, 'aún no: espera por si se corrige');
});

step('con «Cambiar fecha» se elige día y hora, y avisa si el lugar está ocupado', async () => {
  await open('vista=mes&fecha=2031-01-15');
  await day(17).locator('.cal-ev').click();
  await dialog().getByRole('button', { name: 'Cambiar fecha' }).click();
  await dialog().getByLabel('Día').fill('2020-01-01');
  await dialog().getByRole('button', { name: 'Mover y avisar' }).click();
  await dialog().getByText('Elige un momento que no haya pasado.').waitFor();
  await dialog().getByLabel('Día').fill('2031-01-15');
  await dialog().getByLabel('Empieza a las').fill('19:30');
  await dialog().getByText(/En ese lugar y a esas horas ya está «Voleibol de prueba» \(borrador\)/).waitFor();
  await dialog().getByLabel('Día').fill('2031-01-20');
  await dialog().getByText(/En ese lugar/).waitFor({ state: 'detached' });
  await dialog().getByRole('button', { name: 'Mover y avisar' }).click();
  await see('«Baloncesto de prueba» pasa al lunes 20 de enero a las 19:30. Avisaremos por correo a quien está apuntado.');
  assert.equal((await emails()).length, 3, 'un solo correo por persona');
});

step('al guardar desde Editar también se avisa, y el correo cuenta lo de antes y lo de ahora', async () => {
  await page.goto(`${BASE}/panel/eventos/${ids.basket}`);
  await page.getByLabel('Descripción (opcional)').fill('Sin cambios importantes');
  assert.equal(await page.getByText(/no pierden su sitio/).count(), 0);
  await page.getByLabel('Ubicación').fill('Pabellón <b>nuevo</b>');
  await see('Las 3 personas apuntadas o en espera no pierden su sitio. Al guardar, avisaremos por correo del cambio.');
  await page.getByRole('button', { name: 'Guardar cambios' }).click();
  await see('Cambios guardados.');
  assert.equal((await emails()).length, 3);
  await query('update private.emails set next_attempt_at = now()');
  await page.getByRole('button', { name: 'Guardar cambios' }).click(); // Guardar despierta la cola.
  for (let i = 0; inbox.length < 3; i++) { assert.ok(i < 100, 'no llegan'); await new Promise((r) => setTimeout(r, 100)); }
  const mail = inbox.find((m) => m.to[0].email === 'uno@example.com');
  assert.equal(mail.subject, 'Cambios: Baloncesto de prueba');
  assert.match(mail.textContent, /Conservas tu plaza[^]*Lunes 20 de enero, de 19:30 a 21:30\nAntes: Miércoles 15 de enero, de 18:30 a 20:30\nPabellón <b>nuevo<\/b>\nAntes: Pista exterior/);
  assert.ok(!mail.htmlContent.includes('<b>nuevo</b>') && mail.htmlContent.includes('<s>Pista exterior</s>'));
  assert.match(inbox.find((m) => m.to[0].email === 'tres@example.com').textContent, /Sigues en la lista de espera, en el puesto 1\./);
  await page.goto(mail.textContent.match(/: (http\S+mi-inscripcion\S+)/)[1]);
  await page.getByText('Persona uno').first().waitFor();
});

step('se crea un evento desde un día, con la fecha puesta', async () => {
  await open('vista=mes&fecha=2031-01-15');
  await day(9).hover();
  await page.getByRole('link', { name: 'Crear evento el jueves 9 de enero' }).click();
  await page.waitForURL(/dia=2031-01-09/);
  assert.deepEqual([await page.getByLabel('Inicio').inputValue(), await page.getByLabel('Fin', { exact: true }).inputValue()], ['2031-01-09T18:00', '2031-01-09T19:30']);
  await page.getByLabel('Inicio').fill('2031-01-15T19:00');
  await page.getByLabel('Fin', { exact: true }).fill('2031-01-15T20:00');
  await page.getByLabel('Centro organizador').selectOption(SANSE);
  await page.getByLabel('Ubicación').fill('PISTA exterior');
  await page.getByText(/En ese lugar y a esas horas ya está «Voleibol de prueba»/).waitFor();
  await open('vista=mes&fecha=2020-01-15');
  await see('Enero de 2020');
  assert.equal(await page.locator('.cal-add').count(), 0); // En el pasado no se crea.
});

step('en el móvil se toca un día y se ven sus eventos; la semana es una lista', async () => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open('vista=mes&fecha=2031-01-22');
  assert.equal(await page.locator('.cal-month').isVisible(), false);
  await page.locator('.cal-list').getByText('Pádel de prueba').waitFor();
  await page.getByRole('link', { name: 'Miércoles 15 de enero, 3 eventos' }).click();
  await page.locator('.cal-list').getByText('Yoga de prueba').waitFor();
  await page.getByRole('link', { name: 'Crear evento el 15' }).waitFor();
  await app.shot('calendario-movil-mes');
  // Un día con foto la enseña detrás del número; si hay más actividades, dice cuántas. Lo cancelado no pone foto.
  const mini = (n) => page.locator('.cal-mini a').nth(n - 1);
  assert.equal(await page.locator('.cal-mini img').count(), 0);
  const file = (await readdir('app/images')).find((f) => /\.(jpe?g|png|webp)$/.test(f));
  const cookie = (await page.context().cookies()).map((c) => `${c.name}=${c.value}`).join('; ');
  const photo = await (await fetch(`${BASE}/panel/fotos`, { method: 'POST', body: await readFile(`app/images/${file}`), headers: { cookie, origin: BASE } })).json();
  await query("update public.events set photo_id = $1, photo_alt = 'Una pista' where id = any($2)", [photo.id, [ids.padel, ids.volley, ids.gone]]);
  await page.reload();
  await page.waitForFunction(() => [...document.querySelectorAll('.cal-mini img')].filter((i) => i.naturalWidth > 0).length === 2);
  assert.deepEqual([await mini(15).innerText(), await mini(22).innerText()].map((t) => t.replace(/\s+/g, ' ')), ['15 +2', '22']);
  assert.deepEqual([await mini(28).locator('img').count(), await mini(28).locator('i').count(), await mini(24).locator('i').count()], [0, 1, 1]);
  await app.shot('calendario-movil-foto');
  await page.getByRole('button', { name: 'Filtros' }).click();
  await page.getByLabel('Categoría').selectOption('bienestar');
  await page.getByRole('button', { name: 'Filtrar', exact: true }).click();
  await page.getByRole('button', { name: 'Filtros (1)' }).waitFor();
  await open('vista=semana&fecha=2031-01-15');
  await page.locator('.cal-week .cal-ev', { hasText: 'Yoga' }).click();
  await app.shot('calendario-movil-evento');
  await dialog().getByRole('button', { name: 'Cambiar fecha' }).click();
  await app.shot('calendario-movil-fecha');
  await dialog().getByRole('button', { name: 'No mover' }).click();
  await page.setViewportSize({ width: 1280, height: 900 });
});

step('quien organiza solo ve lo suyo y quien colabora solo pasa lista', async () => {
  const [{ id }] = await query("select id from accounts.users where email = 'administracion@example.com'");
  const role = async (value) => query('update public.organizers set role = $2 where id = $1', [id, value]);
  await query(`insert into public.organizer_centers values ($1, $2)`, [id, SANSE]);
  try {
    await role('organizer');
    await open('vista=mes&fecha=2031-01-15');
    await see('Sin eventos');
    await role('collaborator');
    await open('vista=mes&fecha=2031-01-15');
    const text = await page.locator('.calendar').innerText();
    assert.ok(/Yoga de prueba/.test(text) && !/Voleibol|Cena|Viaje|Coincide/.test(text));
    assert.equal(await page.getByRole('link', { name: /^Crear evento/ }).count(), 0);
    assert.equal(await page.locator('.cal-ev[draggable="true"]').count(), 0);
    await day(15).locator('.cal-ev').click();
    assert.deepEqual(await dialog().locator('.cal-actions > *').allInnerTexts(), ['Pasar lista', 'Página pública']);
    await app.shot('calendario-colaborador');
  } finally {
    await role('admin');
  }
});

step('las cuatro vistas caben en móvil, tableta y portátil', async () => {
  for (const view of ['mes', 'semana', 'dia', 'agenda']) await app.fits(`calendario-${view}`, `${BASE}/panel/calendario?vista=${view}&fecha=2031-01-15`);
});

step('sin JavaScript se puede mirar, filtrar y abrir un evento', async () => {
  const context = await app.browser.newContext({ javaScriptEnabled: false, storageState: await page.context().storageState(), viewport: { width: 1280, height: 900 } });
  const plain = await context.newPage();
  await plain.goto(`${BASE}/panel/calendario?vista=mes&fecha=2031-01-15`);
  await plain.getByLabel('Categoría').selectOption('bienestar');
  await plain.getByRole('button', { name: 'Filtrar', exact: true }).click();
  await plain.getByText('1 evento en 1 centro').waitFor();
  await plain.locator('.cal-month .cal-ev').click();
  await plain.waitForURL(`${BASE}/panel/eventos/${ids.yoga}/inscritos`);
  await context.close();
});

test('el navegador no ha registrado errores', () => assert.deepEqual(app.browserErrors, []));
