// Apuntarse sin salir del mapa, en un navegador real: lista de espera, fechas, cuenta y sin JavaScript.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { action, app, BASE, fill, heading, ids, page, query, SANSE, search, send, sheet, shot, start, still, text } from './map-fixtures.mjs';

before(() => start({ name: 'mapa-apuntarse', port: 4013, dbPort: 54967 }));
after(() => app?.stop());

test('de la pista a la plaza confirmada sin salir del mapa, y las plazas se actualizan', async () => {
  await page.goto(`${BASE}/?instalacion=${ids.padel}`);
  await still();
  await page.evaluate(() => { window.sameMap = true; });
  await sheet().getByRole('link', { name: /Pádel para empezar/ }).click();
  await text('0 de 10');
  assert.equal(search(), `?actividad=${ids.open}`);
  for (const part of ['San Sebastián de los Reyes', 'Una hora para aprender', 'Zapatillas', 'eventos@example.com', 'Apúntate antes del', '10 plazas libres. Sin crear una cuenta.']) assert.ok((await sheet().innerText()).includes(part), part);
  await shot('i6-actividad-1280');
  await action('Apuntarme').click();
  await heading('Apúntate');
  assert.equal(search(), `?actividad=${ids.open}&paso=inscripcion`);
  await fill('ana@example.com', page, 'Ana Ficticia');
  await shot('i6-formulario-1280');
  // A medias no se pierde: ni tocando el mapa, ni con Escape, ni al volver atrás a mirar algo.
  await page.mouse.click(1000, 500);
  await page.keyboard.press('Escape');
  await heading('Apúntate');
  await page.goBack();
  await text('0 de 10');
  await action('Apuntarme').click();
  assert.equal(await sheet().getByLabel('Correo electrónico').inputValue(), 'ana@example.com');
  await send('Confirmar mi plaza');
  await heading('Tienes plaza');
  assert.equal(await page.evaluate(() => document.activeElement.classList.contains('joined')), true, 'el foco va a la confirmación');
  assert.match(await sheet().getByRole('link', { name: 'Abrir mi página privada' }).getAttribute('href'), /\/mi-inscripcion\//);
  await shot('i6-confirmacion-1280');
  await action('Volver').click();
  await text('1 de 10');
  await action('Ver mi confirmación').click();
  await heading('Tienes plaza');
  await action('Volver al mapa').click();
  await page.locator('.immersive:not(.opened)').waitFor();
  assert.equal(search(), '');
  await page.locator(`#pin-${ids.padel}`).click();
  await sheet().getByRole('link', { name: /Pádel para empezar.*9 plazas libres/ }).waitFor();
  assert.equal(await page.evaluate(() => window.sameMap), true, 'la página no se ha vuelto a cargar');
  const { rows } = await query(`select email, full_name from public.registrations where event_id = $1`, [ids.open]);
  assert.deepEqual(rows, [{ email: 'ana@example.com', full_name: 'Ana Ficticia' }]);
});

test('los errores se ven en la ficha y conservan lo escrito; confirmada, tocar el mapa ya cierra', async () => {
  await sheet().getByRole('link', { name: /Pádel para empezar/ }).click();
  await action('Apuntarme').click();
  await fill('ana@example.com');
  await send('Confirmar mi plaza');
  await text('Este correo ya está inscrito en el evento.');
  assert.equal(await sheet().getByLabel('Nombre y apellidos').inputValue(), 'Persona Ficticia');
  await shot('i6-error-1280');
  await fill('berta@example.com');
  await send('Confirmar mi plaza');
  await heading('Tienes plaza');
  await page.mouse.click(1000, 500);
  await page.locator('.immersive:not(.opened)').waitFor();
});

test('completa: se entra en la lista de espera, se ve el puesto y nunca quién está', async () => {
  await page.goto(`${BASE}/?actividad=${ids.full}`);
  await still();
  await text('1 de 1');
  await action('Entrar en la lista de espera').click();
  await fill('carla@example.com');
  await send('Entrar en la lista');
  await sheet().getByRole('heading', { name: /^Estás en la lista de espera ?: 1$/ }).waitFor();
  await shot('i6-espera-1280');
  await action('Volver').click();
  await sheet().getByText('plazas ocupadas, 1 en espera').waitFor();
  for (const url of [`/?actividad=${ids.full}`, `/eventos/${ids.full}/ficha`]) {
    const body = await (await fetch(BASE + url)).text();
    assert.ok(body.includes('Liguilla de pádel') && !/reservad|carla@/i.test(body), url);
  }
});

test('si se repite, se eligen las fechas en la ficha', async () => {
  await page.goto(`${BASE}/?actividad=${ids.dates[0]}`);
  await still();
  await action('Elegir fechas').click();
  await heading('Apúntate');
  await sheet().locator('.choice.date').nth(1).click();
  await fill('dora@example.com');
  await shot('i6-fechas-1280');
  await send('Apuntarme a 2 fechas');
  await heading('Tienes plaza');
  assert.equal(await sheet().locator('.joined-dates li').count(), 2);
  await shot('i6-fechas-confirmadas-1280');
});

test('con la cuenta abierta no se escriben los datos, se ve la plaza propia y se apunta a otra persona', async () => {
  const session = 'sesion-ficticia';
  await query(`with p as (insert into private.participants (email, full_name, center_id, confirmed_at) values ('eva@example.com', 'Eva Ficticia', $1, now()) returning id)
    insert into private.participant_sessions (session_hash, participant_id) select $2, id from p`, [SANSE, createHash('sha256').update(session).digest('hex')]);
  const context = await app.browser.newContext({ viewport: { width: 1280, height: 900 } });
  await context.addCookies([{ name: 'eventflow_persona', value: session, url: BASE }]);
  const own = await context.newPage();
  await own.goto(`${BASE}/?actividad=${ids.open}&paso=inscripcion`);
  await text('Eva Ficticia', own);
  await send('Confirmar mi plaza', own);
  await heading('Tienes plaza', own);
  await own.goto(`${BASE}/?instalacion=${ids.padel}`);
  await still(own);
  await sheet(own).getByRole('link', { name: /Pádel para empezar/ }).click();
  await heading('Ya tienes plaza', own);
  await shot('i6-mia-1280', own);
  await action('Apuntar a otra persona', own).click();
  await heading('Apúntate', own);
  await fill('fran@example.com', own, 'Fran Ficticio');
  await send('Confirmar mi plaza', own);
  await heading('Tienes plaza', own);
  await action('Volver', own).click();
  await action('Apuntar a otra persona', own).click(); // Otra más: el formulario vuelve vacío.
  await heading('Apúntate', own);
  assert.equal(await sheet(own).getByLabel('Correo electrónico').inputValue(), '');
  const { rows } = await query(`select email from public.registrations where event_id = $1 order by email`, [ids.open]);
  assert.deepEqual(rows.map((r) => r.email), ['ana@example.com', 'berta@example.com', 'eva@example.com', 'fran@example.com']);
  await context.close();
});

test('sin JavaScript: se ve, se apunta y se confirma con enlaces y el formulario', async () => {
  const context = await app.browser.newContext({ javaScriptEnabled: false, viewport: { width: 1280, height: 900 } });
  const plain = await context.newPage();
  await plain.goto(`${BASE}/?instalacion=${ids.padel}`);
  await sheet(plain).getByRole('link', { name: /Pádel para empezar/ }).click();
  await action('Apuntarme', plain).click();
  await fill('gala@example.com', plain);
  await send('Confirmar mi plaza', plain);
  await heading('Tienes plaza', plain);
  await action('Volver al mapa', plain).click();
  await plain.locator('.immersive:not(.opened)').waitFor();
  await context.close();
});

test('el navegador no ha registrado errores', () => assert.deepEqual(app.browserErrors, []));
