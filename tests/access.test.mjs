// Centros, personas y accesos, de principio a fin en un navegador real.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { saveOrganizer } from '../scripts/local-postgres.mjs';
import { startApp } from './app-harness.mjs';

const EMAIL = 'administracion@example.com';
const PASSWORD = 'una-clave-ficticia';
const TORNEO = '00000000-0000-4000-8000-000000000103'; // San Sebastián de los Reyes, ya celebrado.
const PADEL = '00000000-0000-4000-8000-000000000101'; // San Sebastián de los Reyes.
let app, BASE, admin, page, password, button, see, shot;
const contexts = [];

before(async () => {
  app = await startApp({ name: 'accesos', port: 3989, dbPort: 54990 });
  ({ base: BASE, admin, page, button, see, shot } = app);
  password = await saveOrganizer(app.db, EMAIL, 'Administración Ficticia');
  await admin.query(`insert into public.events (id, center_id, name, category, location, contact, starts_at, ends_at, registration_deadline, capacity, status)
    values ('00000000-0000-4000-8000-000000000301', '00000000-0000-4000-8000-000000000002', 'Yoga en Alcobendas', 'bienestar', 'Parque', 'eventos@example.com',
      now() + interval '5 days', now() + interval '6 days', now() + interval '4 days', 10, 'published')`);
  await login(page, EMAIL, password);
});
after(() => app?.stop());

async function login(target, email, pass) {
  await target.goto(`${BASE}/login`);
  await target.getByLabel('Correo electrónico').fill(email);
  await target.getByLabel('Contraseña').fill(pass);
  await target.getByRole('button', { name: 'Entrar', exact: true }).click();
  await target.waitForURL(`${BASE}/panel`);
}
/** Otra persona, en su propio navegador. */
async function visitor(options) {
  const context = await app.browser.newContext({ viewport: { width: 1280, height: 900 }, ...options });
  contexts.push(context);
  const target = await context.newPage();
  target.setDefaultTimeout(10_000);
  target.on('pageerror', (error) => app.browserErrors.push(`${target.url()} ${error.stack}`));
  return target;
}
async function grant(name, email, role, centers) {
  await page.goto(`${BASE}/panel/personas`);
  await page.getByLabel('Nombre y apellidos').fill(name);
  await page.getByLabel('Correo electrónico').fill(email);
  await page.getByRole('radio', { name: role }).check();
  for (const center of centers) await page.getByRole('checkbox', { name: center }).check();
  await button('Crear acceso').click();
}
const linkOf = async () => page.getByLabel('Enlace de acceso').inputValue();
async function accept(target, link, pass = PASSWORD) {
  await target.goto(link);
  await target.getByLabel('Elige una contraseña').fill(pass);
  await target.getByLabel('Repite la contraseña').fill(pass);
  await target.getByRole('button', { name: 'Guardar y entrar' }).click();
}
const menu = (target) => target.getByRole('navigation', { name: 'Panel' }).getByRole('link').allInnerTexts();
const status = async (target, path) => (await target.goto(BASE + path)).status();

let link, manager;
test('la administración general da acceso y obtiene un enlace', async () => {
  assert.deepEqual(await menu(page), ['Crear evento', 'Inicio', 'Calendario', 'Eventos', 'Participantes', 'Avisos', 'Estadísticas', 'Centros', 'Instalaciones', 'Deportes', 'Personas y accesos', 'Actividad', 'Privacidad y copias']);
  await grant('Responsable Ficticia', ' Responsable@Example.com', 'Responsable de centro', ['Alcobendas']);
  await page.getByRole('heading', { name: 'Acceso creado' }).waitFor();
  await see('Pendiente de entrar');
  link = await linkOf();
  assert.match(link, new RegExp(`^${BASE}/entrar/[\\w-]{43}$`));
  assert.ok((await page.getByRole('link', { name: 'Enviar por WhatsApp' }).getAttribute('href')).endsWith(encodeURIComponent(link)));
  await see('EventFlow aún no está en internet: este enlace solo se abre en este ordenador.');
  await shot('acceso-creado');
  // En la base de datos solo queda la huella.
  const { rows } = await admin.query('select token_hash from accounts.invitations');
  assert.ok(rows.length === 1 && !link.includes(rows[0].token_hash));

  await button('Dar acceso a otra persona').click();
  await page.getByLabel('Nombre y apellidos').fill('Repetida');
  await page.getByLabel('Correo electrónico').fill('responsable@example.com');
  await page.getByRole('radio', { name: 'Colaborador/a' }).check();
  await button('Crear acceso').click();
  await see('Elige al menos un centro.');
  await page.getByRole('checkbox', { name: 'Alcobendas' }).check();
  await button('Crear acceso').click();
  await see('Este correo ya tiene una cuenta. Búscala en la lista.');
  assert.equal(await page.getByLabel('Nombre y apellidos').inputValue(), 'Repetida');
});

test('la persona invitada elige su contraseña y el enlace deja de servir', async () => {
  manager = await visitor({ permissions: [] });
  await manager.goto(link);
  await manager.getByRole('heading', { name: 'Responsable Ficticia' }).waitFor();
  await manager.goto(link); // Abrirlo no lo gasta: WhatsApp lo abre para la vista previa.
  assert.ok(!(await manager.title()).includes('Responsable'));
  assert.equal(await manager.locator('meta[name=referrer]').getAttribute('content'), 'same-origin');
  await manager.getByLabel('Elige una contraseña').fill(PASSWORD);
  await manager.getByLabel('Repite la contraseña').fill('otra-distinta-1');
  await manager.getByRole('button', { name: 'Guardar y entrar' }).click();
  await manager.getByText('Las dos contraseñas no coinciden.', { exact: true }).first().waitFor();
  await accept(manager, link);
  await manager.waitForURL(`${BASE}/panel`);

  const other = await visitor();
  await other.goto(link);
  await other.getByRole('heading', { name: 'Este enlace ya no sirve' }).waitFor();
  await login(other, 'responsable@example.com', PASSWORD);
});

test('una persona responsable solo ve su centro, también por dirección directa', async () => {
  assert.deepEqual(await menu(manager), ['Crear evento', 'Inicio', 'Calendario', 'Eventos', 'Participantes', 'Avisos', 'Estadísticas', 'Instalaciones']);
  await manager.getByText('Yoga en Alcobendas', { exact: true }).first().waitFor();
  assert.equal(await manager.getByText('Iniciación al pádel').count(), 0);
  if (process.env.SCREENSHOT_DIR) await manager.screenshot({ path: `${process.env.SCREENSHOT_DIR}/vista-responsable.png` });
  for (const path of [`/panel/eventos/${PADEL}`, `/panel/eventos/${TORNEO}/inscritos`, `/panel/eventos/${TORNEO}/inscritos/csv`,
    '/panel/personas', '/panel/centros', '/panel/actividad']) {
    const response = await manager.request.get(BASE + path);
    assert.equal(response.status(), 404, path);
    assert.ok(!(await response.text()).includes('uno@example.com'), path);
  }
  await manager.goto(`${BASE}/panel/eventos/nuevo`);
  assert.deepEqual(await manager.getByLabel('Centro organizador').locator('option:not([disabled])').allInnerTexts(), ['Alcobendas']);
});

test('quien colabora pasa lista y nunca recibe correos', async () => {
  await grant('Colaborador Ficticio', 'colabora@example.com', 'Colaborador/a', ['San Sebastián de los Reyes']);
  const helper = await visitor({ viewport: { width: 390, height: 844 } });
  await page.getByRole('heading', { name: 'Acceso creado' }).waitFor();
  await accept(helper, await linkOf());
  await helper.waitForURL(`${BASE}/panel/eventos`);
  assert.equal(await helper.getByText('Borradores').count(), 0);
  assert.equal(await status(helper, '/panel/eventos/nuevo'), 404);
  assert.equal(await status(helper, `/panel/eventos/${TORNEO}`), 404);
  assert.equal((await helper.request.get(`${BASE}/panel/eventos/${TORNEO}/inscritos/csv`)).status(), 404);

  const bodies = [];
  helper.on('response', async (r) => bodies.push(await r.text().catch(() => '')));
  await helper.goto(`${BASE}/panel/eventos?estado=pasados`);
  await helper.getByRole('link', { name: 'Pasar lista' }).click();
  await helper.getByText('3 inscripciones', { exact: true }).first().waitFor();
  if (process.env.SCREENSHOT_DIR) await helper.screenshot({ path: `${process.env.SCREENSHOT_DIR}/vista-colaborador.png` });
  await helper.getByRole('group', { name: 'Asistencia de Persona Ficticia Tres' }).getByRole('button', { name: 'Asistió', exact: true }).click();
  await helper.getByText('Persona Ficticia Tres: asistió.', { exact: true }).first().waitFor();
  await helper.getByRole('button', { name: 'Ficha de Persona Ficticia Tres' }).click();
  await helper.getByRole('button', { name: 'Dejar sin marcar' }).click();
  await helper.getByText('Persona Ficticia Tres: sin registrar.', { exact: true }).first().waitFor();
  assert.equal(await helper.getByRole('button', { name: 'Cancelar plaza' }).count(), 0);
  await helper.goto(`${BASE}/panel/eventos/${TORNEO}/inscritos`);
  await helper.waitForLoadState('networkidle');
  assert.ok(bodies.length > 3);
  assert.ok(!bodies.some((body) => /(uno|dos|tres)@example\.com/.test(body)), 'ha llegado un correo al navegador');
});

test('un organizador solo ve los eventos que crea', async () => {
  await grant('Organizador Ficticio', 'organiza@example.com', 'Organizador/a', ['Alcobendas', 'San Sebastián de los Reyes']);
  await page.getByRole('heading', { name: 'Acceso creado' }).waitFor();
  const target = await visitor();
  await accept(target, await linkOf());
  await target.getByText('No hay eventos próximos.', { exact: true }).waitFor();
  await target.goto(`${BASE}/panel/eventos`);
  await target.getByText('Todavía no hay eventos. Crea el primero.', { exact: true }).first().waitFor();
  await target.goto(`${BASE}/panel/eventos/nuevo`);
  for (const [label, value] of [['Nombre', 'Taller propio'], ['Ubicación', 'Sala'], ['Contacto', 'eventos@example.com'], ['Inicio', '2030-07-10T10:00'],
    ['La inscripción se cierra', '2030-07-09T20:00'], ['Capacidad', '5']]) await target.getByLabel(label).fill(value);
  await target.getByLabel('Fin', { exact: true }).fill('2030-07-10T12:00');
  await target.getByLabel('Categoría').selectOption('formacion');
  await target.getByLabel('Centro organizador').selectOption({ label: 'Alcobendas' });
  await target.getByRole('button', { name: 'Publicar' }).click();
  await target.getByText('Evento creado.', { exact: true }).first().waitFor();
  await target.goto(`${BASE}/panel/eventos`);
  assert.deepEqual(await target.locator('.events tbody td:first-child a').allInnerTexts(), ['Taller propio']);
  // La persona responsable de Alcobendas también lo ve.
  await manager.goto(`${BASE}/panel/eventos`);
  await manager.getByText('Taller propio', { exact: true }).first().waitFor();
});

test('cambiar el rol y los centros se aplica sin volver a entrar', async () => {
  await page.goto(`${BASE}/panel/personas`);
  await page.getByRole('link', { name: 'Responsable Ficticia' }).click();
  await page.getByRole('heading', { name: 'Responsable Ficticia' }).waitFor();
  assert.ok(await page.getByRole('radio', { name: 'Responsable de centro' }).isChecked());
  await page.getByRole('checkbox', { name: 'Alcobendas' }).uncheck();
  await page.getByRole('checkbox', { name: 'San Sebastián de los Reyes' }).check();
  await button('Guardar cambios').click();
  await see('Cambios guardados.');
  await shot('cambiar-acceso');
  await manager.goto(`${BASE}/panel/eventos`);
  await manager.getByText('Iniciación al pádel', { exact: true }).first().waitFor();
  assert.equal(await manager.getByText('Yoga en Alcobendas').count(), 0);
});

test('un enlace nuevo anula el anterior y cambia la contraseña', async () => {
  await button('Nuevo enlace').click();
  const first = await linkOf();
  await page.reload();
  await page.getByText(/Tiene un enlace sin usar/).waitFor();
  await button('Nuevo enlace').click();
  const second = await linkOf();
  assert.notEqual(first, second);
  const target = await visitor({ javaScriptEnabled: false }); // También sin JavaScript.
  await target.goto(first);
  await target.getByRole('heading', { name: 'Este enlace ya no sirve' }).waitFor();
  await accept(target, second, 'segunda-clave-ficticia');
  await target.waitForURL(`${BASE}/panel`);
  // Las sesiones anteriores se cierran.
  await manager.goto(`${BASE}/panel/eventos`);
  await manager.waitForURL(`${BASE}/login`);
  await login(manager, 'responsable@example.com', 'segunda-clave-ficticia');

  await page.reload();
  await button('Nuevo enlace').click();
  const expired = await linkOf();
  await admin.query(`update accounts.invitations set expires_at = now() - interval '1 minute'`);
  await target.goto(expired);
  await target.getByRole('heading', { name: 'Este enlace ya no sirve' }).waitFor();
});

test('quitar el acceso cierra la sesión al momento y se puede devolver', async () => {
  await page.reload();
  await button('Nuevo enlace').click();
  const pendingLink = await linkOf();
  await button('Quitar acceso').click();
  await page.getByRole('dialog').waitFor();
  await shot('quitar-acceso');
  await button('No, volver').click();
  await button('Quitar acceso').click();
  await button('Sí, quitar el acceso').click();
  await see('Acceso quitado.');
  await manager.goto(`${BASE}/panel/eventos`);
  await manager.waitForURL(`${BASE}/login`);
  await manager.goto(pendingLink);
  await manager.getByRole('heading', { name: 'Este enlace ya no sirve' }).waitFor();
  await manager.goto(`${BASE}/login`);
  await manager.getByLabel('Correo electrónico').fill('responsable@example.com');
  await manager.getByLabel('Contraseña').fill('segunda-clave-ficticia');
  await manager.getByRole('button', { name: 'Entrar' }).click();
  await manager.getByText('Correo o contraseña incorrectos.', { exact: true }).first().waitFor();
  await button('Devolver acceso').click();
  await see('Acceso devuelto.');
  await login(manager, 'responsable@example.com', 'segunda-clave-ficticia');
});

test('los centros se añaden, se renombran y se desactivan', async () => {
  await page.goto(`${BASE}/panel/centros`);
  await button('Añadir centro').click();
  await page.getByLabel('Nombre del centro').fill('alcobendas');
  await button('Guardar').click();
  await see('Ya hay un centro con ese nombre.');
  await page.getByLabel('Nombre del centro').fill('Centro Ficticio');
  await button('Guardar').click();
  await see('Centro añadido.');
  await button('Cambiar nombre de Centro Ficticio').click();
  await page.getByLabel('Nombre del centro').fill('Centro Ficticio Norte');
  await button('Guardar').click();
  await see('Nombre cambiado.');
  await button('Desactivar Centro Ficticio Norte').click();
  await shot('desactivar-centro');
  await button('Sí, desactivar').click();
  await see('Centro Ficticio Norte está desactivado.');
  await see('2 activos y 1 inactivo');
  await shot('centros');
  await page.goto(`${BASE}/panel/eventos/nuevo`);
  assert.equal(await page.getByRole('option', { name: 'Centro Ficticio Norte' }).count(), 0);
});

test('la actividad recoge accesos, descargas y cambios', async () => {
  await manager.request.get(`${BASE}/panel/eventos/${TORNEO}/inscritos/csv`);
  await page.goto(`${BASE}/panel/actividad`);
  await see('Descargó la lista de inscritos');
  await see('Quitó el acceso a Responsable Ficticia');
  await see('Responsable de centro en San Sebastián de los Reyes');
  await see('Desactivó un centro');
  await shot('actividad');
  assert.ok(!(await page.locator('main').innerText()).includes('@'));
  await page.getByLabel('Persona').selectOption({ label: 'Colaborador Ficticio' });
  await button('Filtrar').click();
  await page.waitForURL(/persona=/);
  await page.getByRole('link', { name: 'Quitar filtros' }).waitFor();
  assert.deepEqual(await page.locator('.activity tbody td:nth-child(3)').allInnerTexts(), ['Pasó lista']);
});

test('las pantallas nuevas caben en móvil, tableta y portátil', async () => {
  await app.fits('ancho-personas', `${BASE}/panel/personas`);
  await page.getByRole('link', { name: 'Organizador Ficticio' }).click();
  await page.getByRole('heading', { name: 'Organizador Ficticio' }).waitFor();
  await app.fits('ancho-persona', page.url());
  await app.fits('ancho-centros', `${BASE}/panel/centros`);
  await app.fits('ancho-actividad', `${BASE}/panel/actividad`);
  await page.goto(`${BASE}/panel/personas`);
  await page.getByRole('link', { name: 'Organizador Ficticio' }).click();
  await button('Nuevo enlace').click();
  await app.fits('ancho-entrar', await linkOf());
});

test('la cuenta principal solo se cambia desde este ordenador', async () => {
  await assert.rejects(saveOrganizer(app.db, 'nueva@example.com', 'Otra'), /Ya hay una administración general/);
  await saveOrganizer(app.db, 'nueva@example.com', 'Administración Renombrada', true);
  const { rows } = await admin.query(`select u.email, o.full_name from public.organizers o join accounts.users u on u.id = o.id where o.role = 'admin'`);
  assert.deepEqual(rows, [{ email: 'nueva@example.com', full_name: 'Administración Renombrada' }]);
});

test('el navegador no ha registrado errores', () => {
  assert.deepEqual(app.browserErrors, []);
});
