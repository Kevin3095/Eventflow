// Zona pública e inscripción, de principio a fin en un navegador real.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startApp } from './app-harness.mjs';

const YOGA = '00000000-0000-4000-8000-000000000201';
let app, BASE, admin, browser, page, browserErrors, shot, button, see;

before(async () => {
  app = await startApp({ name: 'publico', port: 3988, dbPort: 54989 });
  ({ base: BASE, admin, browser, page, browserErrors, shot, button, see } = app);
  await admin.query(`insert into public.events
      (id, center_id, name, category, location, contact, starts_at, ends_at, registration_deadline, capacity, status)
    values ('${YOGA}', '00000000-0000-4000-8000-000000000002', 'Yoga al aire libre', 'bienestar', 'Parque', 'eventos@example.com',
      '2030-07-10T10:00+02', '2030-07-10T12:00+02', '2030-07-09T20:00+02', 2, 'published')`);
  for (const n of [1, 2]) {
    await admin.query(`select public.register_for_event($1, 'Persona Ficticia', $2, '00000000-0000-4000-8000-000000000001')`, [YOGA, `p${n}@example.com`]);
  }
});
after(() => app?.stop());

const PADEL = '00000000-0000-4000-8000-000000000101';
async function fillRegistration(target, email, name = 'Ana Ficticia') {
  await target.getByLabel('Nombre y apellidos').fill(name);
  await target.getByLabel('Correo electrónico').fill(email);
  await target.getByLabel('Centro de trabajo').selectOption({ label: 'Alcobendas' });
}

test('la zona pública solo muestra actividades próximas y publicadas', async () => {
  await page.goto(`${BASE}/?vista=lista`);
  await see('Iniciación al pádel');
  await see('11 plazas libres');
  await shot('publico-lista');
  for (const hidden of ['Ruta de senderismo', 'Torneo de bádminton']) assert.equal(await page.getByText(hidden).count(), 0);
  await page.getByLabel('Centro').selectOption({ label: 'Alcobendas' });
  await button('Buscar').click();
  await page.waitForURL(/centro=/);
  await see('Yoga al aire libre');
  assert.equal(await page.getByText('Iniciación al pádel').count(), 0);

  for (const id of ['00000000-0000-4000-8000-000000000102', 'no-existe']) {
    assert.equal((await fetch(`${BASE}/eventos/${id}`)).status, 404);
  }
  assert.ok(!(await (await fetch(`${BASE}/eventos/${PADEL}`)).text()).includes('uno@example.com'));
});

test('un participante se inscribe una sola vez y ve la confirmación', async () => {
  await page.goto(`${BASE}/eventos/${PADEL}`);
  await fillRegistration(page, ' Ana@Test.com ');
  await shot('publico-evento');
  await button('Apuntarme').click();
  await see('Estás dentro');
  await see('10 plazas libres');
  if (process.env.SCREENSHOT_DIR) await page.waitForTimeout(800); // La marca de confirmación se dibuja poco a poco.
  await shot('publico-confirmacion');
  const { rows } = await admin.query(`select email, full_name from public.registrations where email = 'ana@test.com'`);
  assert.deepEqual(rows, [{ email: 'ana@test.com', full_name: 'Ana Ficticia' }]);

  await page.reload();
  await fillRegistration(page, 'ana@test.com');
  await button('Apuntarme').click();
  await see('Este correo ya está inscrito en el evento.');
  assert.equal(await page.getByLabel('Nombre y apellidos').inputValue(), 'Ana Ficticia');
  await shot('publico-duplicado');
});

test('el servidor valida aunque el navegador no lo haga', async () => {
  await page.goto(`${BASE}/eventos/${PADEL}`);
  await fillRegistration(page, 'sin-arroba', '   ');
  await page.locator('form').evaluate((form) => { form.noValidate = true; });
  await button('Apuntarme').click();
  await see('Escribe tu nombre y apellidos.');
  await see('Escribe un correo válido, como nombre@ejemplo.com.');
});

test('la última plaza: quien la ocupa ve su confirmación y el siguiente pasa a la lista de espera', async () => {
  const id = YOGA;
  const url = `${BASE}/eventos/${id}`;
  await page.goto(url);
  await see('Entra en la lista de espera');
  assert.equal(await button('Apuntarme').count(), 0);

  await admin.query(`update public.registrations set status = 'cancelled', cancelled_at = now() where event_id = $1 and email = 'p1@example.com'`, [id]);
  const late = await browser.newPage();
  await late.goto(url);
  await fillRegistration(late, 'tarde@example.com');
  await page.goto(url);
  await see('Queda 1 plaza');
  await fillRegistration(page, 'p1@example.com');
  await button('Apuntarme').click();
  await see('Estás dentro');
  await see('Completo');
  await late.getByRole('button', { name: 'Apuntarme' }).click();
  await late.getByText('Se acaba de completar. Si quieres, entra en la lista de espera.').waitFor();
  await late.getByRole('button', { name: 'Entrar en la lista' }).waitFor();
  assert.equal(await late.getByLabel('Correo electrónico').inputValue(), 'tarde@example.com');
  await late.close();
});

test('con el plazo cerrado o el evento pasado no hay formulario', async () => {
  await page.goto(`${BASE}/eventos/00000000-0000-4000-8000-000000000103`);
  await see('Esta actividad ya se ha celebrado.');
  assert.equal(await button('Apuntarme').count(), 0);

  await page.goto(`${BASE}/eventos/${PADEL}`);
  await fillRegistration(page, 'plazo@example.com');
  const { rows } = await admin.query('select registration_deadline d from public.events where id = $1', [PADEL]);
  await admin.query(`update public.events set registration_deadline = now() - interval '1 minute' where id = $1`, [PADEL]);
  await button('Apuntarme').click();
  await see('El plazo de inscripción ha terminado.');
  await see('Plazo cerrado');
  await admin.query('update public.events set registration_deadline = $2 where id = $1', [PADEL, rows[0].d]);
});

test('la inscripción funciona sin JavaScript y no expone datos en la URL', async () => {
  const context = await browser.newContext({ javaScriptEnabled: false });
  const plain = await context.newPage();
  await plain.goto(`${BASE}/eventos/${PADEL}`);
  await fillRegistration(plain, 'sinjs@example.com');
  await plain.getByRole('button', { name: 'Apuntarme' }).click();
  await plain.getByText('Estás dentro').waitFor();
  assert.ok(!plain.url().includes('sinjs'));
  await context.close();
});

test('demasiados intentos seguidos se bloquean', async () => {
  const context = await browser.newContext({ extraHTTPHeaders: { 'x-forwarded-for': '203.0.113.7' } });
  const other = await context.newPage();
  await other.goto(`${BASE}/eventos/${PADEL}`);
  await fillRegistration(other, 'uno@example.com');
  const submit = async () => {
    const response = other.waitForResponse((r) => r.request().method() === 'POST');
    await other.getByRole('button', { name: 'Apuntarme' }).click();
    await (await response).finished();
    await other.getByRole('button', { name: 'Apuntarme' }).waitFor(); // Mientras envía dice «Enviando…».
  };
  const blocked = other.getByText('Demasiados intentos. Espera unos minutos y vuelve a probar.');
  for (let i = 0; i < 30; i++) await submit();
  await other.getByText('Este correo ya está inscrito en el evento.').waitFor();
  assert.equal(await blocked.count(), 0);
  await submit();
  await blocked.waitFor();
  await context.close();
});

test('las pantallas públicas caben en móvil, tableta y portátil', async () => {
  await app.fits('ancho-publico', BASE);
  await app.fits('ancho-acceso', `${BASE}/login`);
  await app.fits('ancho-no-existe', `${BASE}/no-existe`);
  await app.fits('ancho-inscripcion', `${BASE}/eventos/${PADEL}`);
});

test('un evento cancelado sigue visible, sin inscripción', async () => {
  await admin.query(`update public.events set status = 'cancelled' where id = $1`, [YOGA]);
  await page.goto(`${BASE}/?vista=lista`);
  await see('Yoga al aire libre');
  await see('Cancelado');
  await page.goto(`${BASE}/eventos/${YOGA}`);
  await see('Este evento se ha cancelado y no admite inscripciones.');
  assert.equal(await button('Apuntarme').count(), 0);
});

test('el navegador no ha registrado errores', () => {
  // El navegador anota el 404 de la página inexistente, que es lo esperado.
  assert.deepEqual(browserErrors.filter((e) => !(e.startsWith(`${BASE}/no-existe `) && e.includes('404'))), []);
});
