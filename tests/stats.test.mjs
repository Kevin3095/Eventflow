// Inicio, Estadísticas y Participantes: cifras calculadas a mano sobre datos ficticios conocidos.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { saveOrganizer } from '../scripts/local-postgres.mjs';
import { buckets, periodRange } from '../lib/period.ts';
import { startApp } from './app-harness.mjs';

const SANSE = '00000000-0000-4000-8000-000000000001';
const ALCO = '00000000-0000-4000-8000-000000000002';
const EMAIL = 'administracion@example.com';
let app, BASE, admin, page, password, button, see, shot;

test('los periodos se comparan con el tramo anterior equivalente', () => {
  assert.deepEqual(periodRange('6m', '2026-03-31'), {
    now: { from: '2025-10-01', to: '2026-04-01' }, before: { from: '2025-04-01', to: '2025-10-01' } });
  assert.deepEqual(periodRange('30d', '2026-03-31'), {
    now: { from: '2026-03-02', to: '2026-04-01' }, before: { from: '2026-01-31', to: '2026-03-02' } });
  assert.deepEqual(periodRange('este', '2026-12-31'), {
    now: { from: '2026-01-01', to: '2027-01-01' }, before: { from: '2025-01-01', to: '2026-01-01' } });
  assert.deepEqual(periodRange('pasado', '2026-03-31'), {
    now: { from: '2025-01-01', to: '2026-01-01' }, before: { from: '2024-01-01', to: '2025-01-01' } });
  assert.deepEqual(periodRange('todo', '2026-03-31', '2024-05-06'), { now: { from: '2024-05-06', to: '2026-04-01' }, before: null });
  assert.deepEqual(buckets({ from: '2025-11-15', to: '2026-02-01' }), ['2025-11', '2025-12', '2026-01']);
  assert.deepEqual(buckets({ from: '2024-05-06', to: '2026-04-01' }), ['2024', '2025', '2026']);
});

/** Cuenta con contraseña conocida (la de la administración) para no repetir la invitación. */
async function person(email, name, role, centers) {
  const { rows: [{ id }] } = await admin.query('insert into accounts.users (email, last_sign_in_at) values ($1, now()) returning id', [email]);
  await admin.query(`insert into public.organizers (id, full_name, role, organization_id)
    select $1, $2, $3, organization_id from public.organizers where role = 'admin'`, [id, name, role]);
  for (const center of centers) await admin.query('insert into public.organizer_centers (organizer_id, center_id) values ($1, $2)', [id, center]);
  await admin.query(`insert into accounts.credentials select $1, password_hash from accounts.credentials c
    join public.organizers o on o.id = c.user_id where o.role = 'admin'`, [id]);
  return id;
}
/** `start` y `deadline`, en días desde ahora. */
async function event(name, center, start, capacity, { status = 'published', deadline = start - 1, by = null, people = [] } = {}) {
  const { rows: [{ id }] } = await admin.query(
    `insert into public.events (center_id, name, category, location, contact, starts_at, ends_at, registration_deadline, capacity, status, created_by)
     values ($1, $2, 'deporte', 'Sala', 'eventos@example.com', now() + $3 * interval '1 day', now() + $3 * interval '1 day' + interval '1 hour',
       now() + $4 * interval '1 day', $5, $6, $7) returning id`, [center, name, start, deadline, capacity, status, by]);
  for (const [who, attendance, day, work = SANSE, state = 'active'] of people) {
    await admin.query(`insert into public.registrations (event_id, work_center_id, full_name, email, attendance, status, cancelled_at, created_at)
      values ($1, $2, $3, $4, $5, $6, case $6 when 'cancelled' then now() end, now() + $7 * interval '1 day')`,
    [id, work, who, `${who.split(' ')[0].toLowerCase()}@example.com`, attendance, state, day]);
  }
  return id;
}

before(async () => {
  app = await startApp({ name: 'estadisticas', port: 3990, dbPort: 54991 });
  ({ base: BASE, admin, page, button, see, shot } = app);
  password = await saveOrganizer(app.db, EMAIL, 'Administración Ficticia');
  await admin.query('delete from public.registrations; delete from public.events');
  await enter(page, EMAIL);
});
after(() => app?.stop());

async function enter(target, email) {
  await target.goto(`${BASE}/login`);
  await target.getByLabel('Correo electrónico').fill(email);
  await target.getByLabel('Contraseña').fill(password);
  await target.getByRole('button', { name: 'Entrar', exact: true }).click();
  await target.waitForURL(/\/panel/);
}
/** Entra otra persona en su propio navegador, hace algo y se cierra. */
async function visit(email, fn) {
  const context = await app.browser.newContext({ viewport: { width: 1280, height: 900 } });
  const target = await context.newPage();
  target.setDefaultTimeout(20_000);
  target.on('pageerror', (error) => app.browserErrors.push(`${target.url()} ${error.stack}`));
  try {
    await enter(target, email);
    await fn(target);
  } finally {
    await context.close();
  }
}
const kpis = async (target = page) => Object.fromEntries(await target.locator('main > dl.kpis > div').evaluateAll((items) =>
  items.map((d) => [d.querySelector('dt').firstChild.textContent, [d.querySelector('dd').innerText.replace(/\s+/g, ' ').trim(), d.querySelector('dt span')?.textContent].filter(Boolean).join(' · ')])));
const alerts = async (target = page) => target.locator('.alert b').allInnerTexts();
const names = async (target = page) => target.locator('.name-button').allInnerTexts();

test('sin datos, las pantallas lo dicen y no inventan cifras', async () => {
  await see('Todo al día. No hay nada pendiente.');
  await see('No hay eventos próximos.');
  await see('Nadie se ha apuntado en los últimos 14 días.');
  assert.deepEqual(await kpis(), { 'Próximos eventos': '0', Inscripciones: '0', 'Plazas libres': '0', Ocupación: '—' });
  await page.goto(`${BASE}/panel/estadisticas`);
  await see('No se celebró ninguna actividad en este periodo.');
  assert.equal((await kpis()).Asistencia, '— Antes: —');
  await page.goto(`${BASE}/panel/estadisticas?periodo=todo`);
  await see('No se celebró ninguna actividad en este periodo.');
  await page.goto(`${BASE}/panel/participantes`);
  await see('Todavía no se ha apuntado nadie.');
});

test('Inicio cuenta lo próximo y avisa de lo pendiente', async () => {
  const creator = await person('organiza@example.com', 'Organizador Ficticio', 'organizer', [SANSE]);
  await person('responsable@example.com', 'Responsable Ficticia', 'manager', [ALCO]);
  await person('colabora@example.com', 'Colaborador Ficticio', 'collaborator', [SANSE]);
  const guest = await person('invitada@example.com', 'Persona Invitada', 'manager', [ALCO]);
  await admin.query('update accounts.users set last_sign_in_at = null where id = $1', [guest]);

  await event('Carrera', SANSE, -3, 10, { by: creator, people: [
    ['Ana Prueba', 'attended', -4], ['Bea Prueba', 'absent', -4], ['Carlos Prueba', 'attended', -4, ALCO], ['Dora Prueba', 'pending', -4, SANSE, 'cancelled']] });
  await event('Yoga', ALCO, -5, 4, { people: [['Ana Prueba', 'pending', -6], ['Eva Prueba', 'pending', -6, ALCO]] });
  await event('Charla', SANSE, -40, 10, { people: [['Bea Prueba', 'attended', -41]] });
  const suspended = await event('Suspendida', SANSE, -6, 10, { people: [['Fito Prueba', 'pending', -7]] });
  await admin.query(`update public.events set status = 'cancelled' where id = $1`, [suspended]);
  await event('Pádel', SANSE, 5, 10, { people: [['Ana Prueba', 'pending', 0]] });
  await event('Lleno', ALCO, 20, 1, { deadline: 10, people: [['Eva Prueba', 'pending', 0, ALCO]] });
  await event('Con margen', SANSE, 30, 10);
  await event('Ruta', SANSE, 10, 10, { status: 'draft' });
  await event('Ruta lejana', SANSE, 60, 10, { status: 'draft' });

  await page.goto(`${BASE}/panel`);
  assert.deepEqual(await kpis(), { 'Próximos eventos': '3', Inscripciones: '2', 'Plazas libres': '19', Ocupación: '10 %' });
  assert.deepEqual((await alerts()).sort(), ['Persona Invitada aún no ha entrado', 'Pádel tiene 1 persona de 10',
    'Ruta sigue en borrador', 'Yoga: faltan 2 personas por marcar']);
  await see('Su enlace ya no sirve: crea otro.');
  await see('7 en los últimos 14 días');
  assert.deepEqual(await page.locator('.next-event a').allInnerTexts(), ['Pádel', 'Lleno', 'Con margen']);
  await shot('inicio');
  await page.getByRole('link', { name: /^Pasar lista.*Yoga/ }).click();
  await page.waitForURL(/inscritos/);
});

test('Estadísticas solo cuenta lo celebrado y lo marcado', async () => {
  await page.goto(`${BASE}/panel`);
  await page.getByRole('link', { name: 'Estadísticas', exact: true }).click();
  await page.getByLabel('Periodo').selectOption('30d');
  await button('Filtrar').click();
  await page.waitForURL(/periodo=30d/);
  await page.getByText('Antes: 100 %').waitFor();
  assert.deepEqual(await kpis(), { 'Plazas ofrecidas': '14 Antes: 10 · en 2 actividades (antes, 1)', Inscripciones: '5 Antes: 1 · 36 % de ocupación (antes, 10 %)',
    Asistieron: '2 Antes: 1', Asistencia: '67 % Antes: 100 %', Valoración: '— Antes: —' });
  const rows = async (n) => (await page.locator('table.events').nth(n).locator('tbody tr').allInnerTexts()).map((t) => t.replace(/\s+/g, ' ').trim());
  assert.deepEqual(await rows(0), ['Alcobendas 1 2 50 % — —', 'San Sebastián de los Reyes 1 3 30 % 67 % —']);
  assert.match((await rows(1))[0], /^Carrera .* 3 de 10 2 67 % —$/);
  assert.match((await rows(1))[1], /^Yoga .* 2 de 4 0 — —$/);
  assert.equal(await page.getByText('Suspendida').count(), 0);
  assert.deepEqual((await page.locator('.ratio p').allInnerTexts()).map((t) => t.replace(/\s+/g, ' ').trim()),
    ['San Sebastián de los Reyes 60 % 3 de 5', 'Alcobendas 40 % 2 de 5']);
  await shot('estadisticas');

  await page.getByLabel('Centro', { exact: true }).selectOption({ label: 'Alcobendas' });
  await button('Filtrar').click();
  await page.waitForURL(/centro=0/);
  await page.getByText('Antes: 0', { exact: true }).first().waitFor();
  assert.deepEqual(await kpis(), { 'Plazas ofrecidas': '4 Antes: 0 · en 1 actividad (antes, 0)', Inscripciones: '2 Antes: 0 · 50 % de ocupación (antes, —)',
    Asistieron: '0 Antes: 0', Asistencia: '— Antes: —', Valoración: '— Antes: —' });

  await page.goto(`${BASE}/panel/estadisticas?periodo=todo`);
  assert.deepEqual(await kpis(), { 'Plazas ofrecidas': '24 · en 3 actividades', Inscripciones: '6 · 25 % de ocupación', Asistieron: '3', Asistencia: '75 %', Valoración: '—' });
  for (const query of ['periodo=constructor', 'periodo=x&periodo=y', "centro='", 'centro=a&centro=b']) {
    assert.equal((await page.goto(`${BASE}/panel/estadisticas?${query}`)).status(), 200, query);
  }
});

test('Participantes agrupa por correo y la búsqueda no sale del navegador', async () => {
  const urls = [];
  const record = (r) => urls.push(decodeURIComponent(r.url()));
  await page.goto(`${BASE}/panel/participantes`);
  assert.deepEqual(await names(), ['Ana Prueba', 'Bea Prueba', 'Carlos Prueba', 'Eva Prueba']);
  page.on('request', record);
  await page.getByLabel('Buscar por nombre o correo').fill('BEA@');
  await see('1 persona');
  await button('Bea Prueba').click();
  const card = page.getByRole('complementary', { name: 'Bea Prueba' });
  await card.getByText('bea@example.com').waitFor();
  assert.deepEqual((await card.locator('.kpis dd').allInnerTexts()), ['2', '1', '1']);
  assert.deepEqual(await card.locator('.history a').allInnerTexts(), ['Carrera', 'Charla']);
  assert.equal(await page.evaluate(() => document.activeElement.textContent), 'Bea Prueba');
  await shot('participantes');
  await button('Cerrar').click();
  assert.equal(await page.evaluate(() => document.activeElement.className), 'name-button');
  page.off('request', record);
  assert.ok(!urls.some((url) => /bea/i.test(url)) && !/bea/i.test(page.url()));

  await page.getByLabel('Buscar por nombre o correo').fill('');
  await page.getByLabel('Centro de trabajo').selectOption('Alcobendas');
  assert.deepEqual(await names(), ['Carlos Prueba', 'Eva Prueba']);
  await page.getByLabel('Buscar por nombre o correo').fill('nadie');
  await see('Nadie coincide con la búsqueda.');
});

test('cada rol solo ve las cifras y las personas de sus eventos', async () => {
  await visit('responsable@example.com', async (target) => {
    assert.deepEqual(await kpis(target), { 'Próximos eventos': '1', Inscripciones: '1', 'Plazas libres': '0', Ocupación: '100 %' });
    assert.deepEqual(await alerts(target), ['Yoga: faltan 2 personas por marcar']);
    await target.goto(`${BASE}/panel/estadisticas?periodo=todo&centro=${SANSE}`); // Un centro ajeno no abre nada.
    assert.match((await kpis(target)).Inscripciones, /^2 · /);
    assert.equal(await target.getByText('Carrera').count(), 0);
    await target.goto(`${BASE}/panel/participantes`);
    assert.deepEqual(await names(target), ['Ana Prueba', 'Eva Prueba']);
    assert.ok(!(await target.content()).includes('bea@example.com'));
    await target.getByRole('button', { name: 'Ana Prueba' }).click();
    assert.deepEqual(await target.locator('.history a').allInnerTexts(), ['Yoga']);
  });
  await visit('organiza@example.com', async (target) => {
    assert.deepEqual(await alerts(target), []);
    await target.goto(`${BASE}/panel/estadisticas?periodo=todo`);
    assert.match((await kpis(target))['Plazas ofrecidas'], /en 1 actividad$/);
    await target.goto(`${BASE}/panel/participantes`);
    assert.deepEqual(await names(target), ['Ana Prueba', 'Bea Prueba', 'Carlos Prueba']);
  });
  await visit('colabora@example.com', async (target) => {
    await target.waitForURL(`${BASE}/panel/eventos`); // Entra directamente en Eventos.
    for (const path of ['/panel/estadisticas', '/panel/participantes']) {
      const response = await target.request.get(BASE + path);
      assert.equal(response.status(), 404, path);
      assert.ok(!(await response.text()).includes('ana@example.com'), path);
    }
  });
});

test('marcar la asistencia actualiza el aviso y las cifras', async () => {
  await admin.query(`update public.registrations set attendance = 'attended' where event_id = (select id from public.events where name = 'Yoga')`);
  await page.goto(`${BASE}/panel`);
  assert.ok(!(await alerts()).some((text) => text.startsWith('Yoga')));
  await page.goto(`${BASE}/panel/estadisticas?periodo=30d`);
  assert.equal((await kpis()).Asistencia, '80 % Antes: 100 %');
});

test('las pantallas nuevas caben en móvil, tableta y portátil', async () => {
  await app.fits('ancho-inicio', `${BASE}/panel`);
  await app.fits('ancho-estadisticas', `${BASE}/panel/estadisticas`);
  await app.fits('ancho-participantes', `${BASE}/panel/participantes`);
  await page.setViewportSize({ width: 360, height: 740 });
  await button('Ana Prueba').click();
  await page.getByRole('heading', { name: 'Ana Prueba' }).waitFor();
  await shot('ancho-ficha-360');
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
});

test('el navegador no ha registrado errores', () => {
  assert.deepEqual(app.browserErrors, []);
});
