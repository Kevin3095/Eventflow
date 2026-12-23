// Panel de organizadores, de principio a fin en un navegador real.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { saveOrganizer } from '../scripts/local-postgres.mjs';
import { startApp } from './app-harness.mjs';

const EMAIL = 'prueba@example.com';
let app, BASE, admin, browser, page, password, browserErrors, shot, button, see;

before(async () => {
  app = await startApp({ name: 'panel', port: 3987, dbPort: 54988 });
  ({ base: BASE, admin, browser, page, browserErrors, shot, button, see } = app);
  password = await saveOrganizer(app.db, EMAIL, 'Organizador Ficticio');
});
after(() => app?.stop());

async function login(pass = password) {
  await page.goto(`${BASE}/login`);
  await page.getByLabel('Correo electrónico').fill(EMAIL);
  await page.getByLabel('Contraseña').fill(pass);
  await button('Entrar').click();
}
async function fillEvent(name) {
  await page.goto(`${BASE}/panel/eventos/nuevo`);
  await page.getByLabel('Nombre').fill(name);
  await page.getByLabel('Categoría').selectOption('deporte');
  await page.getByLabel('Centro organizador').selectOption({ label: 'Alcobendas' });
  await page.getByLabel('Ubicación').fill('Polideportivo');
  await page.getByLabel('Contacto').fill('eventos@example.com');
  await page.getByLabel('Inicio').fill('2030-07-10T10:00');
  await page.getByLabel('Fin', { exact: true }).fill('2030-07-10T12:00');
  await page.getByLabel('Límite de inscripción').fill('2030-07-09T20:00');
  await page.getByLabel('Capacidad').fill('5');
}

test('el panel exige iniciar sesión', async () => {
  for (const path of ['/panel', '/panel/eventos/nuevo', '/panel/eventos/00000000-0000-4000-8000-000000000101',
    '/panel/eventos/00000000-0000-4000-8000-000000000101/inscritos']) {
    await page.goto(BASE + path);
    await page.waitForURL(`${BASE}/login`);
  }
  await login('incorrecta');
  await see('Correo o contraseña incorrectos.');
  assert.equal(await page.getByLabel('Correo electrónico').inputValue(), EMAIL);
  await shot('login');
  await login();
  await page.waitForURL(`${BASE}/panel`);
  await see('Iniciación al pádel');
  await shot('lista');
});

let eventUrl;
test('un error de fechas se explica y conserva lo escrito', async () => {
  await fillEvent('Yoga al aire libre');
  await page.getByLabel('Fin', { exact: true }).fill('2030-07-10T09:00');
  await button('Guardar borrador').click();
  await see('El fin debe ser posterior al inicio.');
  assert.equal(await page.getByLabel('Nombre').inputValue(), 'Yoga al aire libre');
  assert.equal(await page.getByLabel('Categoría').inputValue(), 'deporte');
  await shot('error');
  await page.getByLabel('Fin', { exact: true }).fill('2030-07-10T12:00');
  await button('Guardar borrador').click();
  await see('Evento creado.');
  await see('Borrador');
  eventUrl = page.url().split('?')[0];
});

test('publicar hace visible el evento, con la hora de Madrid', async () => {
  const find = async () => (await admin.query(`select * from public.get_public_events() where name = 'Yoga al aire libre'`)).rows;
  assert.equal((await find()).length, 0);
  await button('Publicar').click();
  await see('Evento publicado.');
  const [event] = await find();
  assert.equal(event.starts_at.toISOString(), '2030-07-10T08:00:00.000Z');
  assert.equal(event.center_name, 'Alcobendas');
  await page.goto(eventUrl);
  assert.equal(await page.getByLabel('Inicio').inputValue(), '2030-07-10T10:00');
});

test('editar guarda los cambios y respeta a los inscritos', async () => {
  const id = eventUrl.split('/').pop();
  for (const n of [1, 2]) {
    await admin.query(`select public.register_for_event($1, 'Persona Ficticia', $2, '00000000-0000-4000-8000-000000000001')`, [id, `p${n}@example.com`]);
  }
  await page.getByLabel('Capacidad').fill('1');
  await button('Guardar cambios').click();
  await see('Ya hay más personas inscritas que esa capacidad.');
  await page.getByLabel('Capacidad').fill('2');
  await button('Guardar cambios').click();
  await see('Cambios guardados.');
  assert.equal((await admin.query('select capacity from public.events where id = $1', [id])).rows[0].capacity, 2);
});

test('la lista se filtra por centro', async () => {
  await page.goto(`${BASE}/panel`);
  await page.getByLabel('Centro').selectOption({ label: 'Alcobendas' });
  await button('Filtrar').click();
  await page.waitForURL(/centro=/);
  await see('Yoga al aire libre');
  assert.equal(await page.getByText('Iniciación al pádel').count(), 0);
});

test('los eventos se separan por estado y se buscan por nombre', async () => {
  const names = async () => (await page.locator('.events tbody td:first-child a').allInnerTexts()).sort();
  const tab = (name) => page.getByRole('navigation', { name: 'Estado de los eventos' }).getByRole('link', { name });
  await page.goto(`${BASE}/panel`);
  assert.deepEqual(await names(), ['Iniciación al pádel', 'Yoga al aire libre']);
  await tab('Borradores 1').click();
  await page.waitForURL(/estado=borradores/);
  await see('Ruta de senderismo');
  assert.deepEqual(await names(), ['Ruta de senderismo']);
  await tab('Pasados 1').click();
  await page.waitForURL(/estado=pasados/);
  await see('Torneo de bádminton');
  await page.getByLabel('Buscar evento').fill('BADMINTON');
  await button('Filtrar').click();
  await page.waitForURL(/buscar=/);
  assert.deepEqual(await names(), ['Torneo de bádminton']);
  await tab('Próximos 0').click();
  await see('Ningún evento coincide con estos filtros.');
  await page.getByRole('link', { name: 'Quitar filtros' }).click();
  await see('Iniciación al pádel');
  await page.goto(`${BASE}/panel?estado=constructor&estado=x&buscar=a&buscar=b`);
  await see('Iniciación al pádel');
});

test('en el móvil el menú del panel se abre y se cierra al navegar', async () => {
  await page.setViewportSize({ width: 360, height: 740 });
  await page.goto(`${BASE}/panel`);
  const link = page.getByRole('navigation', { name: 'Panel' }).getByRole('link', { name: 'Crear evento' });
  assert.ok(!(await link.isVisible()));
  await button('Menú').click();
  await link.waitFor();
  await shot('ancho-menu-360');
  await link.click();
  await page.waitForURL(/nuevo/);
  await page.getByRole('heading', { name: 'Crear evento' }).waitFor();
  assert.ok(!(await link.isVisible()));
  await page.setViewportSize({ width: 1280, height: 900 });
  assert.ok(await link.isVisible());
  await shot('nuevo');
});

test('el organizador consulta, busca y filtra los inscritos', async () => {
  const torneo = '00000000-0000-4000-8000-000000000103';
  await admin.query(`insert into public.registrations (event_id, work_center_id, full_name, email, status, cancelled_at)
    values ($1, '00000000-0000-4000-8000-000000000001', 'Íñigo Pérez', 'baja@example.com', 'cancelled', now())`, [torneo]);
  await page.goto(`${BASE}/panel/eventos/${torneo}`);
  await page.getByRole('link', { name: 'Ver inscritos (3)' }).click();
  await see('4 inscripciones');
  const row = page.getByRole('row').filter({ hasText: 'tres@example.com' });
  for (const text of ['Persona Ficticia Tres', 'Alcobendas', 'Activa', 'No asistió']) assert.match(await row.innerText(), new RegExp(text));
  await shot('inscritos');

  await page.getByLabel('Buscar por nombre o correo').fill('inigo perez');
  await see('1 inscripción');
  await see('baja@example.com');
  await see('Cancelada');
  await page.getByLabel('Buscar por nombre o correo').fill('@example');
  await page.getByLabel('Centro de trabajo').selectOption('Alcobendas');
  await see('2 inscripciones');
  await page.getByLabel('Buscar por nombre o correo').fill('nadie');
  await see('Nadie coincide con la búsqueda.');
  assert.ok(!page.url().includes('nadie'));
  await app.fits('ancho-inscritos', page.url());
});

test('las pantallas caben en móvil, tableta y portátil', async () => {
  await app.fits('ancho-lista', `${BASE}/panel`);
  await app.fits('ancho-evento', eventUrl);
});

test('cancelar es definitivo y eliminar solo afecta a borradores', async () => {
  await page.goto(eventUrl);
  await button('Cancelar evento').click();
  await see('Este evento está cancelado y ya no se puede modificar.');
  assert.ok(await page.getByLabel('Nombre').isDisabled());
  assert.equal(await button('Guardar cambios').count(), 0);
  await shot('cancelado');
  await page.goto(eventUrl.replace('/panel', ''));
  await see('Este evento se ha cancelado y no admite inscripciones.');
  assert.equal(await button('Apuntarme').count(), 0);

  await fillEvent('Borrador temporal');
  await button('Guardar borrador').click();
  await see('Evento creado.');
  await button('Eliminar borrador').click();
  await see('Borrador eliminado.');
  assert.equal((await admin.query(`select 1 from public.events where name = 'Borrador temporal'`)).rowCount, 0);
});

test('el acceso funciona sin JavaScript y la contraseña no llega a la URL', async () => {
  const context = await browser.newContext({ javaScriptEnabled: false });
  const plain = await context.newPage();
  const urls = [];
  plain.on('request', (r) => urls.push(r.url()));
  const enter = async (pass) => {
    await plain.goto(`${BASE}/login`);
    await plain.getByLabel('Correo electrónico').fill(EMAIL);
    await plain.getByLabel('Contraseña').fill(pass);
    await plain.getByRole('button', { name: 'Entrar' }).click();
  };
  await enter('clave-erronea');
  await plain.getByText('Correo o contraseña incorrectos.').waitFor();
  await enter(password);
  await plain.waitForURL(`${BASE}/panel`);
  assert.ok(!urls.some((url) => url.includes('clave-erronea') || url.includes(password)));
  await context.close();
});

test('diez contraseñas erróneas bloquean esa cuenta, no las demás', async () => {
  const context = await browser.newContext();
  const other = await context.newPage();
  const enter = async (email, pass) => {
    await other.getByLabel('Correo electrónico').fill(email);
    await other.getByLabel('Contraseña').fill(pass);
    const response = other.waitForResponse((r) => r.request().method() === 'POST');
    await other.getByRole('button', { name: 'Entrar' }).click();
    await (await response).finished();
    await other.getByRole('button', { name: 'Entrar' }).waitFor(); // Mientras envía dice «Entrando…».
  };
  await other.goto(`${BASE}/login`);
  const blocked = other.getByText('Demasiados intentos. Espera 10 minutos y vuelve a probar.');
  for (let i = 0; i < 10; i++) await enter('otra@example.com', 'mal');
  await other.getByText('Correo o contraseña incorrectos.').waitFor();
  assert.equal(await blocked.count(), 0);
  await enter(' OTRA@example.com ', 'mal');
  await blocked.waitFor();
  await context.close();

  await page.goto(`${BASE}/panel`);
  await button('Cerrar sesión').click();
  await page.waitForURL(`${BASE}/login`);
  await login();
  await page.waitForURL(`${BASE}/panel`);
});

test('cerrar sesión y desactivar la cuenta quitan el acceso', async () => {
  await page.goto(`${BASE}/panel`);
  await button('Cerrar sesión').click();
  await page.waitForURL(`${BASE}/login`);
  await page.goto(`${BASE}/panel`);
  await page.waitForURL(`${BASE}/login`);

  await login();
  await page.waitForURL(`${BASE}/panel`);
  await admin.query('update public.organizers set active = false');
  await page.goto(`${BASE}/panel`);
  await page.waitForURL(`${BASE}/login`);
  await login();
  await see('Correo o contraseña incorrectos.');
});

test('el navegador no ha registrado errores', () => {
  assert.deepEqual(browserErrors, []);
});
