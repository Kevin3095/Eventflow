// Instalaciones, actividades que se repiten y «Mis actividades», en un navegador real y con un buzón de mentira.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { registerHooks } from 'node:module';
import { join } from 'node:path';
import { PDFDocument } from 'pdf-lib';
import { saveOrganizer } from '../scripts/local-postgres.mjs';
import { hashPassword } from '../lib/password.mjs';
import { startApp } from './app-harness.mjs';

registerHooks({ resolve: (name, context, next) => next(/^\.\/[\w-]+$/.test(name) && context.parentURL?.includes('/lib/') ? name + '.ts' : name, context) });
const { addDays, dayName, periodOf } = await import('../lib/calendar-view.ts');

const SANSE = '00000000-0000-4000-8000-000000000001';
const inbox = [];
let app, BASE, admin, page, see, button, server, password, failed;
const today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Madrid' }).format(new Date());
/** Fechas de la serie: cada semana desde dentro de tres días. */
const first = addDays(today, 3), DATES = Array.from({ length: 8 }, (_, i) => addDays(first, i * 7));

const step = (name, fn) => test(name, async () => {
  if (failed) throw new Error(`No se ha probado: antes falló «${failed}».`);
  try { await fn(); } catch (error) { failed = name; throw error; }
});
const query = async (sql, params) => (await admin.query(sql, params)).rows;
const link = (name, target = page) => target.getByRole('link', { name, exact: true });
const text = (value, target = page) => target.getByText(value).first().waitFor();
const until = async (what, check) => {
  for (const limit = Date.now() + 15_000; Date.now() < limit; await new Promise((r) => setTimeout(r, 100))) { const found = await check(); if (found) return found; }
  assert.fail(`No ha llegado: ${what}`);
};
const mailsTo = (email) => inbox.filter((m) => m.to[0].email === email);

async function login(target, email) {
  await target.goto(`${BASE}/login`);
  await target.getByLabel('Correo electrónico').fill(email);
  await target.getByLabel('Contraseña').fill(password);
  await target.getByRole('button', { name: 'Entrar', exact: true }).click();
  await target.waitForURL(/\/panel/);
}
async function visitor(options = {}) {
  const context = await app.browser.newContext({ viewport: { width: 390, height: 844 }, timezoneId: 'America/New_York', ...options });
  const target = await context.newPage();
  target.setDefaultTimeout(20_000);
  target.on('pageerror', (error) => app.browserErrors.push(`${target.url()} ${error.stack}`));
  target.on('console', (m) => { if (m.type() === 'error') app.browserErrors.push(`${target.url()} ${m.text()}`); });
  return target;
}
const shotOf = async (target, file) => { if (process.env.SCREENSHOT_DIR) await target.screenshot({ caret: 'initial', path: join(process.env.SCREENSHOT_DIR, `${file}.png`), fullPage: true }); };
/** Sin desbordes en móvil pequeño, tableta vertical, tableta horizontal y ordenador. */
async function widths(target, file) {
  const before = target.viewportSize(), wide = [];
  for (const width of [360, 820, 1024, 1280]) {
    await target.setViewportSize({ width, height: width < 800 ? 780 : 900 });
    if (process.env.SCREENSHOT_DIR) await target.waitForTimeout(600); // El menú se cierra con una animación.
    await shotOf(target, `${file}-${width}`);
    if (await target.evaluate(() => document.documentElement.scrollWidth > innerWidth)) wide.push(width);
  }
  await target.setViewportSize(before);
  assert.deepEqual(wide, [], `${target.url()} se desborda a estos anchos`);
}
async function addPlace(name, { capacity = '', shared = false } = {}) {
  await button('Añadir instalación').click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Nombre').fill(name);
  await dialog.getByLabel('Centro', { exact: true }).selectOption(SANSE);
  await dialog.getByLabel(/^Cuántas personas/).fill(capacity);
  if (shared) await dialog.getByLabel(/^Caben varias/).check();
  await dialog.getByRole('button', { name: 'Guardar', exact: true }).click();
  await dialog.waitFor({ state: 'detached' });
}
async function fillEvent(name, day, place, capacity, [from, to] = ['18:00', '19:30']) {
  await page.goto(`${BASE}/panel/eventos/nuevo`);
  await page.getByLabel('Nombre', { exact: true }).fill(name);
  await page.getByLabel('Categoría').selectOption('deporte');
  await page.getByLabel('Centro organizador').selectOption(SANSE);
  await page.getByLabel('Instalación', { exact: true }).selectOption({ label: place });
  await page.getByLabel('Contacto').fill('eventos@example.com');
  await page.getByLabel('Inicio').fill(`${day}T${from}`);
  await page.getByLabel('Fin', { exact: true }).fill(`${day}T${to}`);
  await page.getByLabel('Capacidad').fill(String(capacity));
}

before(async () => {
  if (process.env.SCREENSHOT_DIR) await mkdir(process.env.SCREENSHOT_DIR, { recursive: true });
  server = createServer((request, response) => {
    let body = '';
    request.on('data', (chunk) => { body += chunk; });
    request.on('end', () => { inbox.push(JSON.parse(body)); response.writeHead(201, { 'content-type': 'application/json' }).end('{}'); });
  });
  await new Promise((resolve) => server.listen(4010, '127.0.0.1', resolve));
  app = await startApp({ name: 'repeat', port: 4009, dbPort: 54971, env: {
    BREVO_API_KEY: 'x', MAIL_FROM: 'eventflow@example.com', BREVO_API_URL: 'http://127.0.0.1:4010/', SITE_URL: 'http://localhost:4009' } });
  ({ base: BASE, admin, page, see, button } = app);
  password = await saveOrganizer(app.db, 'administracion@example.com', 'Administración Ficticia');
  const hash = await hashPassword(password);
  for (const [email, role] of [['organiza@example.com', 'organizer'], ['colabora@example.com', 'collaborator']]) {
    const [{ id }] = await query('insert into accounts.users (email, last_sign_in_at) values ($1, now()) returning id', [email]);
    await query('insert into accounts.credentials (user_id, password_hash) values ($1, $2)', [id, hash]);
    await query(`insert into public.organizers (id, full_name, role, organization_id) values ($1, $2, $3, '00000000-0000-4000-8000-00000000000a')`, [id, email.split('@')[0], role]);
    await query('insert into public.organizer_centers (organizer_id, center_id) values ($1, $2)', [id, SANSE]);
  }
  await login(page, 'administracion@example.com');
});
after(async () => { await app?.stop(); server?.close(); });

step('se añaden instalaciones y se ven por centro', async () => {
  await page.goto(`${BASE}/panel/instalaciones`);
  await text('Todavía no hay instalaciones.');
  await addPlace('Pista 1', { capacity: '12' });
  await see('Instalación añadida.');
  await addPlace('Pista 2');
  await addPlace('Pabellón', { capacity: '80', shared: true });
  await see('Se comparte');
  assert.equal(await page.locator('table.places tbody tr').count(), 3);
  await button('Añadir instalación').click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Nombre').fill('pista 1');
  await dialog.getByLabel('Centro', { exact: true }).selectOption(SANSE);
  await dialog.getByRole('button', { name: 'Guardar', exact: true }).click();
  await dialog.getByRole('alert').waitFor();
  await shotOf(page, 'places-form');
  await dialog.getByRole('button', { name: 'No guardar' }).click();
  await widths(page, 'places');
});

step('se reserva una instalación y la semana lo enseña', async () => {
  await page.goto(`${BASE}/panel/instalaciones?vista=ocupacion&fecha=${DATES[2]}`);
  await button('Cerrar o reservar').click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel(/^Reservada/).check();
  await dialog.getByLabel('Instalación').selectOption({ label: 'Pista 1' });
  await dialog.getByLabel('Motivo (opcional)').fill('Colegio ficticio');
  await dialog.getByRole('button', { name: 'Reservar Pista 1' }).click();
  await text(/^Pista 1 está reservada/);
  await page.locator('.occ-week .occ.reserved').waitFor();
  await widths(page, 'week');
});

let series;
step('una actividad que se repite salta la fecha ocupada y crea una por fecha', async () => {
  await fillEvent('Pádel de los jueves ficticio', first, 'Pista 1', 16);
  await text(/caben\s*12 personas/);
  await page.getByLabel('Se repite').selectOption('weekly');
  await see('7 fechas');
  await text('Reservada', page.locator('.repeat-dates'));
  await page.getByLabel('La inscripción se abre').selectOption('14');
  await page.getByLabel(dayName(DATES[7])).uncheck();
  await see('6 fechas');
  await page.getByLabel('Capacidad').fill('2');
  await widths(page, 'repeat-form');
  await button('Publicar 6 actividades').click();
  await page.waitForURL(/\/panel\/eventos\/series\/[\w-]+\?aviso=publicadas/);
  series = (await query(`select id, starts_at from public.events where name = 'Pádel de los jueves ficticio' order by starts_at`)).map((e) => e.id);
  assert.equal(series.length, 6);
  assert.equal(await page.locator('table.series tbody tr').count(), 6);
  await widths(page, 'series');
  await page.goto(`${BASE}/panel/eventos`);
  assert.equal(await page.locator('table.events tbody tr').filter({ hasText: 'Pádel de los jueves ficticio' }).count(), 1, 'la lista la enseña una vez');
  await widths(page, 'events');
});

step('dos actividades no coinciden en la misma instalación, y se proponen otras', async () => {
  await fillEvent('Otra a la misma hora', first, 'Pista 1', 4);
  await text(/está ocupada/);
  assert.equal(await button('Publicar').isDisabled(), true);
  await widths(page, 'busy');
  await button('Pista 2').click();
  await text('Pista 2 está libre a esa hora.');
  await page.getByLabel('La inscripción se cierra').fill(`${first}T12:00`);
  await button('Publicar').click();
  await page.waitForURL(/\/panel\/eventos\/(?!nuevo)/);
  const [row] = await query(`select status, location from public.events where name = 'Otra a la misma hora'`);
  assert.deepEqual(row, { status: 'published', location: 'Pista 2' });
});

step('quien organiza consulta las instalaciones y quien colabora no las ve', async () => {
  const other = await visitor({ viewport: { width: 1280, height: 900 } });
  await login(other, 'organiza@example.com');
  await other.goto(`${BASE}/panel/instalaciones`);
  await text('Pista 2', other);
  assert.equal(await other.getByRole('button', { name: 'Añadir instalación' }).count(), 0);
  assert.equal(await other.getByRole('button', { name: /^Editar/ }).count(), 0);
  await other.context().close();
  const helper = await visitor();
  await login(helper, 'colabora@example.com');
  assert.equal((await helper.request.get(`${BASE}/panel/instalaciones`)).status(), 404);
  assert.equal((await helper.request.get(`${BASE}/panel/eventos/series/${(await query('select series_id from public.events where id = $1', [series[0]]))[0].series_id}`)).status(), 404);
  await helper.context().close();
});

let phone;
step('en la web hay una sola tarjeta y se eligen varias fechas', async () => {
  phone = await visitor();
  await phone.goto(BASE);
  assert.equal(await phone.locator('.event-card, .hero').getByText('Pádel de los jueves ficticio').count() >= 1, true);
  assert.equal(await phone.locator('#actividades').getByText('Pádel de los jueves ficticio').count() <= 1, true);
  await widths(phone, 'home');
  await phone.goto(`${BASE}/eventos/${series[0]}`);
  await text('Elige tus fechas', phone);
  assert.equal(await phone.getByRole('checkbox', { name: new RegExp(`^${dayName(DATES[0])}`) }).isChecked(), true);
  assert.equal(await phone.getByRole('checkbox', { name: new RegExp(`^${dayName(DATES[3])}`) }).isDisabled(), true, 'la que aún no se abre no se puede elegir');
  await widths(phone, 'dates');
  await phone.getByText(/^Ver las \d fechas que faltan$/).click();
  await phone.getByRole('checkbox', { name: new RegExp(`^${dayName(DATES[0])}`) }).uncheck();
  await phone.getByLabel('Nombre y apellidos').fill('Persona Ficticia Uno');
  await phone.getByLabel(/^Correo/).fill('primera@example.com');
  await phone.getByLabel('Centro de trabajo').selectOption(SANSE);
  await phone.getByRole('button', { name: 'Apuntarme', exact: true }).click();
  await text('Elige al menos una fecha.', phone);
  for (const day of DATES.slice(0, 2)) await phone.getByRole('checkbox', { name: new RegExp(`^${dayName(day)}`) }).check();
  await phone.getByRole('button', { name: 'Apuntarme a 2 fechas' }).click();
  await text('Estás dentro', phone);
  assert.equal(await phone.locator('.joined-dates li').count(), 2);
  await widths(phone, 'joined');
  const mail = await until('el correo de la inscripción', () => mailsTo('primera@example.com')[0]);
  assert.equal(mailsTo('primera@example.com').length, 1, 'un solo correo para las dos fechas');
  assert.equal(new Set(mail.htmlContent.match(/mi-inscripcion\/[\w-]{20,}/g)).size, 2, 'un enlace por fecha');
  if (process.env.SCREENSHOT_DIR) await writeFile(join(process.env.SCREENSHOT_DIR, 'mail-dates.html'), mail.htmlContent);
});

step('una fecha completa apunta a la lista de espera, también sin JavaScript', async () => {
  await query(`insert into public.registrations (event_id, work_center_id, full_name, email) values ($1, $2, 'Persona Ficticia Dos', 'segunda@example.com')`, [series[0], SANSE]);
  const plain = await visitor({ javaScriptEnabled: false });
  await plain.goto(`${BASE}/eventos/${series[0]}`);
  await text(/Completa\. Entrarías en la lista de espera/, plain);
  for (const day of DATES.slice(0, 2)) await plain.getByRole('checkbox', { name: new RegExp(`^${dayName(day)}`) }).check();
  await plain.getByLabel('Nombre y apellidos').fill('Persona Ficticia Tres');
  await plain.getByLabel(/^Correo/).fill('tercera@example.com');
  await plain.getByLabel('Centro de trabajo').selectOption(SANSE);
  await plain.getByRole('button', { name: /^Apuntarme/ }).click();
  await text('Estás dentro', plain);
  await text('En espera, puesto 1', plain);
  const rows = await query(`select r.status from public.registrations r join public.events e on e.id = r.event_id where email = 'tercera@example.com' order by e.starts_at`);
  assert.deepEqual(rows.map((r) => r.status), ['waiting', 'active']);
  await plain.context().close();
});

step('cambiar una fecha y las siguientes conserva las plazas y manda un solo correo', async () => {
  inbox.length = 0;
  await page.goto(`${BASE}/panel/eventos/${series[0]}`);
  await page.getByLabel('Inicio').fill(`${DATES[0]}T18:30`);
  await page.getByLabel('Fin', { exact: true }).fill(`${DATES[0]}T20:00`);
  await text('Pista 1 está libre a esa hora.');
  await button('Guardar cambios').click();
  await see('¿Qué fechas quieres cambiar?');
  await shotOf(page, 'scope');
  await button('Cambiar 6 fechas').click();
  await page.getByRole('dialog').waitFor({ state: 'detached' });
  // Los cambios esperan cinco minutos, por si hay más. Aquí se adelanta la espera y otra acción reparte el correo.
  await until('los avisos en la cola', async () => (await query(`select 1 from private.emails where kind = 'changed' and sent_at is null`)).length === 5);
  await query('update private.emails set next_attempt_at = now()');
  const other = await visitor();
  await other.goto(`${BASE}/mis-actividades`);
  await other.getByLabel('Correo electrónico').fill('otra@example.com');
  await other.getByRole('button', { name: 'Enviarme el enlace' }).click();
  await until('el aviso del cambio', () => mailsTo('primera@example.com').length && mailsTo('tercera@example.com').length);
  const hours = await query(`select distinct to_char(starts_at at time zone 'Europe/Madrid', 'HH24:MI') as h from public.events where id = any($1)`, [series]);
  assert.deepEqual(hours, [{ h: '18:30' }]);
  await other.context().close();
  await until('la cola vacía', async () => !(await query('select 1 from private.emails where sent_at is null')).length);
  assert.equal(mailsTo('primera@example.com').length, 1);
  assert.equal((await query(`select 1 from public.registrations where email = 'primera@example.com' and status = 'active'`)).length, 2);
  if (process.env.SCREENSHOT_DIR) await writeFile(join(process.env.SCREENSHOT_DIR, 'mail-changed.html'), mailsTo('primera@example.com')[0].htmlContent);
});

step('cancelar solo una fecha deja las demás', async () => {
  await page.goto(`${BASE}/panel/eventos/${series[1]}`);
  await button('Cancelar evento').click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel(/^Solo el/).check();
  await dialog.getByLabel('Motivo (opcional)').fill('Torneo ficticio');
  await shotOf(page, 'cancel');
  await dialog.getByRole('button', { name: 'Cancelar y avisar' }).click();
  await dialog.waitFor({ state: 'detached' });
  const rows = await query('select status from public.events where id = any($1) order by starts_at', [series]);
  assert.deepEqual(rows.map((r) => r.status), ['published', 'cancelled', 'published', 'published', 'published', 'published']);
  await phone.goto(`${BASE}/eventos/${series[1]}`);
  await text(/se ha cancelado\. Estas son las fechas que faltan/, phone);
  await shotOf(phone, 'dates-cancelled');
});

step('se añaden fechas a la serie', async () => {
  const [{ series_id: id }] = await query('select series_id from public.events where id = $1', [series[0]]);
  await page.goto(`${BASE}/panel/eventos/series/${id}`);
  await button('Añadir fechas').click();
  const dialog = page.getByRole('dialog');
  await shotOf(page, 'add-dates');
  await dialog.getByRole('button', { name: 'Guardar borradores' }).click();
  await page.waitForURL(/aviso=anadidas/);
  await text(/fechas en borrador/);
  await shotOf(page, 'series-drafts');
  await page.getByRole('button', { name: /^Publicar \d+ borradores$/ }).click();
  await page.locator('.series-drafts').waitFor({ state: 'detached' });
  assert.ok((await query(`select 1 from public.events where series_id = $1 and status = 'published'`, [id])).length > 6);
});

step('«Mis actividades»: se entra con el enlace del correo, una sola vez', async () => {
  inbox.length = 0;
  await phone.goto(BASE);
  await phone.goto(`${BASE}/mis-actividades`);
  await widths(phone, 'account-login');
  for (const email of ['nadie@example.com', 'primera@example.com']) {
    await phone.goto(`${BASE}/mis-actividades`);
    await phone.getByLabel('Correo electrónico').fill(email);
    await phone.getByRole('button', { name: 'Enviarme el enlace' }).click();
    await text('Mira tu correo', phone);
  }
  await shotOf(phone, 'account-sent');
  const mail = await until('el enlace para entrar', () => mailsTo('primera@example.com')[0]);
  if (process.env.SCREENSHOT_DIR) await writeFile(join(process.env.SCREENSHOT_DIR, 'mail-login.html'), mail.htmlContent);
  const url = mail.htmlContent.match(/http[^"]+\/mis-actividades\/entrar\/[\w-]+/)[0];
  await phone.goto(url);
  await shotOf(phone, 'account-enter');
  await phone.getByRole('button', { name: 'Entrar', exact: true }).click();
  await phone.waitForURL(`${BASE}/mis-actividades`);
  await text('Hola, Persona', phone);
  await text('Tienes plaza', phone);
  await text('Cancelada', phone);
  await widths(phone, 'account');
  const again = await visitor();
  await again.goto(url);
  await text('Este enlace ya no sirve', again);
  await again.context().close();
  assert.match((await phone.context().cookies()).find((c) => c.name === 'eventflow_persona').sameSite, /Lax|Strict/);
  assert.equal((await phone.context().cookies()).find((c) => c.name === 'eventflow_persona').httpOnly, true);
  await phone.goto(`${BASE}/panel`);
  await phone.waitForURL(/\/login/);
});

step('con la cuenta abierta se apunta sin escribir nada y se ve lo que ya se tiene', async () => {
  await query(`update public.events set registration_opens_at = null where id = $1`, [series[2]]);
  await phone.goto(`${BASE}/eventos/${series[2]}`);
  await text(/Ya tienes plaza/, phone);
  await text('Cancelada', phone.locator('.date-choices'));
  assert.equal(await phone.locator('.date-choices').getByText('Ya tienes plaza').count(), 1);
  assert.equal(await phone.getByLabel('Nombre y apellidos').count(), 0);
  await widths(phone, 'signed-dates');
  await phone.getByRole('button', { name: 'Apuntarme a 1 fecha' }).click();
  await text('Estás dentro', phone);
  assert.equal((await query(`select 1 from public.registrations where email = 'primera@example.com' and event_id = $1`, [series[2]])).length, 1);

  const [{ id: single }] = await query(`select id from public.events where name = 'Otra a la misma hora'`);
  await phone.goto(`${BASE}/eventos/${single}`);
  await phone.getByRole('button', { name: 'Apuntarme', exact: true }).click();
  await text('Estás dentro', phone);
  await phone.goto(`${BASE}/eventos/${single}`);
  await text('Ya tienes plaza', phone);
  await shotOf(phone, 'signed-single');
  await link('Apuntar a otra persona', phone).click();
  assert.equal(await phone.getByLabel('Nombre y apellidos').inputValue(), '');
});

step('desde la cuenta se ve el QR y se libera una plaza', async () => {
  await phone.goto(`${BASE}/mis-actividades`);
  await phone.getByRole('link', { name: 'Ver o liberar Otra a la misma hora' }).click();
  await phone.waitForURL(/mi-inscripcion/);
  await shotOf(phone, 'own');
  await phone.getByRole('button', { name: 'Liberar mi plaza' }).or(phone.getByRole('link', { name: 'Liberar mi plaza' })).first().click();
  await phone.getByRole('button', { name: /^Sí, liberar/ }).click();
  await text('Plaza liberada', phone);
  await phone.goto(`${BASE}/mis-actividades`);
  assert.equal(await phone.getByText('Otra a la misma hora').count(), 0);
});

step('historial, opinión y justificante', async () => {
  await query(`update public.events set starts_at = now() - interval '30 hours', ends_at = now() - interval '28 hours', registration_deadline = now() - interval '31 hours', registration_opens_at = null where id = $1`, [series[0]]);
  await query(`update public.registrations set attendance = 'attended' where event_id = $1 and email = 'primera@example.com'`, [series[0]]);
  await phone.goto(`${BASE}/mis-actividades?ver=historial`);
  await text(/Viniste/, phone);
  await widths(phone, 'history');
  const waiting = phone.waitForEvent('download');
  await phone.getByRole('link', { name: /^Descargar justificante/ }).click();
  const data = await readFile(await (await waiting).path());
  assert.equal((await PDFDocument.load(data)).getPageCount(), 1);
  if (process.env.SCREENSHOT_DIR) await writeFile(join(process.env.SCREENSHOT_DIR, 'justificante.pdf'), data);
  const [{ id: mine }] = await query(`select id from public.registrations where event_id = $1 and email = 'primera@example.com'`, [series[0]]);
  const [{ id: foreign }] = await query(`select id from public.registrations where event_id = $1 and email = 'segunda@example.com'`, [series[0]]);
  const stranger = await visitor();
  assert.equal((await stranger.request.get(`${BASE}/mis-actividades/${mine}/justificante`)).status(), 404);
  await stranger.context().close();
  assert.equal((await phone.request.get(`${BASE}/mis-actividades/${foreign}/justificante`)).status(), 404, 'el justificante de otra persona no se ve');
  const other = await (await phone.request.get(`${BASE}/mi-inscripcion/${foreign}`)).text();
  assert.ok(!/Persona Ficticia Dos|segunda@|Pádel de los jueves/.test(other), 'la plaza de otra persona no se ve');
  await phone.getByRole('link', { name: /^Dar mi opinión/ }).click();
  await phone.waitForURL(/opinion/);
  await phone.getByRole('radio', { name: /^4/ }).check({ force: true });
  await phone.getByRole('button', { name: /opinión/ }).click();
  await until('la opinión', async () => (await query('select rating from private.reviews')).length);
});

step('los datos se cambian, se cierra la sesión y se borra la cuenta sin perder plazas', async () => {
  await phone.goto(`${BASE}/mis-actividades?ver=datos`);
  await phone.getByLabel('Nombre y apellidos').fill('Persona Renombrada');
  await phone.getByRole('button', { name: 'Guardar', exact: true }).click();
  await until('el nombre nuevo', async () => (await query(`select 1 from public.registrations where event_id = $1 and full_name = 'Persona Renombrada'`, [series[2]])).length);
  await phone.reload();
  await phone.getByLabel(/^Avisadme/).check();
  await until('los avisos', async () => (await query(`select 1 from private.subscribers where email = 'primera@example.com'`)).length);
  await widths(phone, 'details');
  const before = (await query(`select 1 from public.registrations where email = 'primera@example.com' and status = 'active'`)).length;
  await phone.getByRole('button', { name: 'Borrar mi cuenta' }).click();
  await phone.getByRole('button', { name: 'Sí, borrar mi cuenta' }).click();
  await text('Cuenta borrada.', phone);
  assert.equal((await query(`select 1 from private.participants where email = 'primera@example.com'`)).length, 0);
  assert.equal((await query(`select 1 from public.registrations where email = 'primera@example.com' and status = 'active'`)).length, before);
});

step('cerrar una instalación dice qué actividades quedan dentro y no las cancela', async () => {
  const day = DATES[3];
  await page.goto(`${BASE}/panel/instalaciones?vista=ocupacion&fecha=${day}`);
  await button('Cerrar o reservar').click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Instalación').selectOption({ label: 'Pista 1' });
  await text('Hay 1 actividad entonces:', dialog);
  await shotOf(page, 'close-place');
  await dialog.getByRole('button', { name: 'Cerrar Pista 1' }).click();
  await text(/^Pista 1 está cerrada/);
  assert.equal(periodOf('semana', day).from <= day, true);
  await page.setViewportSize({ width: 390, height: 844 });
  await shotOf(page, 'week-closed-390');
  await page.setViewportSize({ width: 1280, height: 900 });
  await shotOf(page, 'week-closed-1280');
  await page.locator('.occ-week').getByRole('button', { name: /Cerrada/ }).click();
  await button('Volver a abrir').click();
  await text('Cierre quitado: vuelve a estar libre.');
  await page.goto(`${BASE}/panel/actividad`);
  await shotOf(page, 'log');
  await page.goto(`${BASE}/panel/instalaciones`);
  await page.getByRole('button', { name: 'Editar Pista 1' }).click();
  assert.equal(await button('Eliminar').count(), 0, 'con actividades no se elimina');
  await button('Desactivar').click();
  await button('Sí, desactivar').click();
  await see('Pista 1 está desactivada.');
});

test('sin errores en el navegador', () => assert.deepEqual(app.browserErrors.filter((e) => !/404 \(Not Found\)/.test(e)), []));
