// La ficha de una actividad y las fotos de la instalación en el mapa, en un navegador real.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { action, app, BASE, DRAFT, fill, heading, ids, page, query, SANSE, send, sheet, shot, start, still, text } from './map-fixtures.mjs';

before(() => start({ name: 'mapa-actividad', port: 4014, dbPort: 54966 }));
after(() => app?.stop());

test('el enlace de una actividad se comparte: abre su ficha, con su título, y Atrás y Volver van paso a paso', async () => {
  await page.goto(`${BASE}/?actividad=${ids.open}`);
  await still();
  await text('0 de 10');
  assert.match(await page.title(), /^Pádel para empezar/);
  assert.match(await page.locator('meta[property="og:url"]').getAttribute('content'), new RegExp(`/eventos/${ids.open}$`));
  await action('Volver').click();
  await heading('Pistas de pádel');
  await page.goBack();
  await text('0 de 10');
  // Una ventana abierta se cierra con Escape sin llevarse la ficha.
  await sheet().getByRole('link', { name: 'Añadir al calendario' }).click();
  await page.locator('dialog[open]').waitFor();
  await shot('i6-calendario-1280');
  await page.keyboard.press('Escape');
  await page.locator('dialog[open]').waitFor({ state: 'detached' });
  await text('0 de 10');
  await page.keyboard.press('Escape');
  await page.locator('.immersive:not(.opened)').waitFor();
});

test('sin instalación en el mapa también se abre, y lo que no es público no dice nada', async () => {
  await page.goto(`${BASE}/?actividad=${ids.loose}`);
  await still();
  await heading('Paseo por el parque');
  assert.equal(await action('Volver').count(), 0);
  await shot('i6-sin-instalacion-1280');
  for (const id of [DRAFT, randomUUID(), 'no-existe', '../../login']) {
    await page.goto(`${BASE}/?actividad=${encodeURIComponent(id)}`);
    await heading('Esta actividad ya no está disponible');
    assert.equal((await fetch(`${BASE}/eventos/${encodeURIComponent(id)}/ficha`)).status, 404);
  }
  const response = await fetch(`${BASE}/eventos/${ids.open}/ficha`);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  assert.equal((await response.json()).form.person, null);
});

test('aún sin abrir, cerrada o cancelada: se explica y no se ofrece apuntarse', async () => {
  for (const [id, message] of [[ids.soon, /^Podrás apuntarte desde el /], [ids.closed, 'El plazo de inscripción ha terminado.'], [ids.cancelled, 'Este evento se ha cancelado y no admite inscripciones.']]) {
    for (const step of ['', '&paso=inscripcion']) {
      await page.goto(`${BASE}/?actividad=${id}${step}`);
      await sheet().getByText(message).filter({ visible: true }).waitFor();
      assert.equal(await sheet().getByRole('link', { name: 'Apuntarme', exact: true }).count() + await sheet().getByRole('button', { name: 'Confirmar mi plaza' }).count(), 0);
    }
  }
});

test('las fotos de la instalación se ven en su ficha y en la lista, y dejan de ser públicas si se desactiva', async () => {
  await page.goto(`${BASE}/?instalacion=${ids.padel}`);
  await still();
  const photos = sheet().getByRole('group', { name: 'Fotos de la instalación' }).getByRole('img');
  assert.deepEqual(await photos.evaluateAll((all) => all.map((i) => i.alt)), ['Las dos pistas', 'La entrada']);
  await page.waitForFunction(() => document.querySelector('.sheet-gallery img').naturalWidth > 0);
  await shot('i6-fotos-1280');
  await page.goto(`${BASE}/?vista=lista`);
  await page.locator('#instalaciones').getByRole('img', { name: 'Las dos pistas' }).waitFor();
  const status = async () => (await fetch(`${BASE}/fotos/${ids.photos[0]}/480`)).status;
  assert.equal(await status(), 200);
  await query('update public.places set active = false where id = $1', [ids.padel]);
  assert.equal(await status(), 404);
  await query('update public.places set active = true where id = $1', [ids.padel]);
  await query('update public.centers set active = false where id = $1', [SANSE]);
  assert.equal(await status(), 404);
  await query('update public.centers set active = true where id = $1', [SANSE]);
});

test('sin conexión se explica y se puede volver a intentar', async () => {
  const context = await app.browser.newContext({ viewport: { width: 1280, height: 900 } });
  const lost = await context.newPage();
  await lost.goto(`${BASE}/?instalacion=${ids.padel}`);
  await still(lost);
  await lost.route('**/ficha', (route) => route.abort());
  await sheet(lost).getByRole('link', { name: /Pádel para empezar/ }).click();
  await text('No se ha podido cargar la actividad. Comprueba la conexión.', lost);
  await shot('i6-sin-conexion-1280', lost);
  await lost.unroute('**/ficha');
  await send('Volver a intentarlo', lost);
  await action('Apuntarme', lost).waitFor();
  await context.close();
});

test('cada paso cabe y el botón principal queda a la vista en móvil, tableta y ordenador', async () => {
  const wrong = [];
  // Sin animaciones no hay que esperar a que la cámara y la ficha lleguen.
  const context = await app.browser.newContext({ reducedMotion: 'reduce' }), calm = await context.newPage();
  for (const [width, height] of [[360, 600], [390, 844], [844, 390], [820, 1180], [1024, 768], [1440, 900]]) {
    await calm.setViewportSize({ width, height });
    for (const [name, path, main] of [['instalacion', `instalacion=${ids.padel}`, ''], ['actividad', `actividad=${ids.open}`, '.sheet-foot .map-go'], ['formulario', `actividad=${ids.open}&paso=inscripcion`, '.signup-form > .button'], ['fechas', `actividad=${ids.dates[0]}&paso=inscripcion`, '.signup-form > .button']]) {
      await calm.goto(`${BASE}/?${path}`);
      await still(calm);
      await shot(`i6-${name}-${width}`, calm);
      const out = await calm.evaluate((main) => {
        const panel = document.querySelector('.map-sheet'), box = panel.getBoundingClientRect();
        const button = main && [...document.querySelectorAll(`.map-sheet ${main}`)].find((e) => e.checkVisibility()), at = button && button.getBoundingClientRect();
        return [box.left < -1 || box.right > innerWidth + 1 || box.bottom > innerHeight + 1 ? 'la ficha se sale' : '', panel.scrollWidth > panel.clientWidth ? 'se desborda a lo ancho' : '',
          main && !(at && at.top > box.top && at.bottom <= box.bottom + 1) ? 'no se ve el botón' : ''].filter(Boolean);
      }, main);
      // En el móvil tumbado, el botón del formulario va al final para no tapar lo que se escribe.
      if (height < 400 && main.startsWith('.signup')) out.splice(out.indexOf('no se ve el botón') >>> 0, 1);
      if (out.length) wrong.push(`${width} ${name}: ${out.join(', ')}`);
    }
  }
  await calm.setViewportSize({ width: 390, height: 844 });
  await calm.goto(`${BASE}/?actividad=${ids.open}&paso=inscripcion`);
  await still(calm);
  await fill('hugo@example.com', calm);
  await send('Confirmar mi plaza', calm);
  await heading('Tienes plaza', calm);
  await shot('i6-confirmacion-390', calm);
  await context.close();
  assert.deepEqual(wrong, []);
});

test('el navegador no ha registrado errores', () => assert.deepEqual(app.browserErrors, []));
