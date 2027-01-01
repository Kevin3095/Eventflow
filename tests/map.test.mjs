// Deportes con icono y color, e instalaciones con horario, fotos y sitio en la foto del complejo, en un navegador real.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import sharp from 'sharp';
import { saveOrganizer } from '../scripts/local-postgres.mjs';
import { hashPassword } from '../lib/password.mjs';
import { startApp } from './app-harness.mjs';

registerHooks({ resolve: (name, context, next) => next(/^\.\/[\w-]+$/.test(name) && context.parentURL?.includes('/lib/') ? name + '.ts' : name, context) });
const { hoursText, outsideHours } = await import('../lib/place-view.ts');
const { frameBox } = await import('../lib/scene.ts');

const SANSE = '00000000-0000-4000-8000-000000000001', ALCO = '00000000-0000-4000-8000-000000000002';
let password, app, BASE, page, button, see, failed, placeId, photo;

const step = (name, fn) => test(name, async () => {
  if (failed) throw new Error(`No se ha probado: antes falló «${failed}».`);
  try { await fn(); } catch (error) { failed = name; throw error; }
});
const link = (name, target = page) => target.getByRole('link', { name, exact: true });
async function login(target, email) {
  await target.goto(`${BASE}/login`);
  await target.getByLabel('Correo electrónico').fill(email);
  await target.getByLabel('Contraseña').fill(password);
  await target.getByRole('button', { name: 'Entrar', exact: true }).click();
  await target.waitForURL(/\/panel/);
}
const other = async (email) => {
  const target = await (await app.browser.newContext()).newPage();
  await login(target, email);
  return target;
};
const file = async (name, color) => ({ name, mimeType: 'image/jpeg', buffer: await sharp({ create: { width: 1700, height: 1000, channels: 3, background: color } }).jpeg().toBuffer() });
/** Hora de Madrid a `days` días de hoy que cae en ese día de la semana (1 es lunes). */
const nextDay = (weekday) => {
  const date = new Date(Date.now() + 3 * 864e5);
  while ((date.getUTCDay() || 7) !== weekday) date.setUTCDate(date.getUTCDate() + 1);
  return date.toISOString().slice(0, 10);
};

before(async () => {
  app = await startApp({ name: 'map', port: 4011, dbPort: 54969 });
  ({ base: BASE, page, button, see } = app);
  password = await saveOrganizer(app.db, 'administracion@example.com', 'Persona Ficticia');
  const hash = await hashPassword(password);
  const client = await app.admin.connect();
  try {
    for (const [email, role, center] of [['responsable@example.com', 'manager', SANSE], ['ajena@example.com', 'manager', ALCO], ['organiza@example.com', 'organizer', SANSE], ['colabora@example.com', 'collaborator', SANSE]]) {
      const { id } = (await client.query('insert into accounts.users (email, last_sign_in_at) values ($1, now()) returning id', [email])).rows[0];
      await client.query(`insert into public.organizers (id, full_name, role, organization_id) values ($1, 'Persona Ficticia', $2, '00000000-0000-4000-8000-00000000000a')`, [id, role]);
      await client.query('insert into accounts.credentials (user_id, password_hash) values ($1, $2)', [id, hash]);
      await client.query('insert into public.organizer_centers values ($1, $2)', [id, center]);
    }
  } finally { client.release(); }
  await login(page, 'administracion@example.com');
});
after(() => app?.stop());

test('el horario se escribe agrupado y se sabe si una actividad se sale de él', () => {
  const days = (list, opens, closes) => list.map((weekday) => ({ weekday, opens, closes }));
  assert.equal(hoursText([]), '');
  assert.equal(hoursText(days([1, 2, 3, 4, 5, 6, 7], '09:00', '24:00')), 'Todos los días, de 9:00 a 0:00');
  assert.equal(hoursText([...days([1, 2, 3, 4, 5], '09:00', '21:00'), ...days([6], '10:00', '14:00')]), 'De lunes a viernes, de 9:00 a 21:00; sábado, de 10:00 a 14:00');
  assert.equal(hoursText(days([1, 3, 4], '09:00', '21:00')), 'Lunes, de 9:00 a 21:00; miércoles y jueves, de 9:00 a 21:00');
  // El 4 de enero de 2027 es lunes.
  const monday = days([1], '09:00', '21:00');
  assert.equal(outsideHours([], '2027-01-04T03:00', '2027-01-04T04:00'), null);
  assert.equal(outsideHours(monday, '2027-01-04T09:00', '2027-01-04T21:00'), null);
  assert.equal(outsideHours(monday, '2027-01-04T20:00', '2027-01-04T21:30'), 'de 9:00 a 21:00');
  assert.equal(outsideHours(monday, '2027-01-04T20:00', '2027-01-05T10:00'), 'de 9:00 a 21:00');
  assert.equal(outsideHours(monday, '2027-01-05T10:00', '2027-01-05T11:00'), 'cerrada');
  assert.equal(outsideHours(days([1], '09:00', '24:00'), '2027-01-04T22:00', '2027-01-05T00:00'), null);
});

test('el encuadre de la cámara no se sale de la foto', () => {
  const box = frameBox({ x: 1, y: 0, frameX: 1, frameY: 0, frameSize: .5 });
  assert.deepEqual([box.left, box.top, box.width, box.height], [.5, 0, .5, .44]);
});

step('se crea un deporte con icono, color y foto, y se pasa a colocar su instalación', async () => {
  await page.goto(`${BASE}/panel/deportes`);
  await see('Vóley playa');
  await button('Añadir deporte').click();
  await page.getByLabel('Nombre del deporte').fill('Tenis');
  await page.getByLabel('Tipo de instalación').selectOption('campo');
  await page.getByRole('radio', { name: 'Tenis', exact: true }).check({ force: true });
  await page.getByRole('radio', { name: 'Naranja' }).check({ force: true });
  await page.getByLabel('Descripción (opcional)').fill('Individual o dobles.');
  await page.locator('#photo').setInputFiles(await file('tenis.jpg', '#c60'));
  await button('Guardar encuadre').click();
  await page.getByLabel('Describe la foto').fill('Pista naranja');
  await app.shot('mapa-deporte');
  await button('Crear y colocar su instalación').click();
  await page.waitForURL(/instalaciones\/nueva\?deporte=/);
  assert.equal(await page.getByLabel('Deporte principal').locator('option:checked').innerText(), 'Tenis');
  assert.equal(await page.getByLabel('Tipo', { exact: true }).inputValue(), 'campo');
  const { rows: [sport] } = await app.admin.query(`select description, icon, color, place_kind, photo_alt from public.sports where name = 'Tenis'`);
  assert.deepEqual(sport, { description: 'Individual o dobles.', icon: 'tenis', color: '#ff8a5c', place_kind: 'campo', photo_alt: 'Pista naranja' });
});

step('se coloca pulsando la foto, con horario y fotos, y aparece en el mapa', async () => {
  await page.getByLabel('Nombre', { exact: true }).fill('Tenis central');
  await page.getByLabel('Centro', { exact: true }).selectOption(SANSE);
  await page.getByLabel('Descripción (opcional)').fill('Tierra batida.');
  const scene = page.locator('.scene-photo');
  await scene.scrollIntoViewIfNeeded();
  const box = await scene.boundingBox();
  await page.mouse.click(box.x + box.width * .25, box.y + box.height * .6);
  await page.getByText('Ajustar con precisión').click();
  await page.getByLabel('Cuánto se ve al acercarse').fill('40');
  await page.getByLabel('Cámara: arriba o abajo').fill('55');
  await page.getByLabel('Lunes', { exact: true }).check();
  await page.getByLabel('Lunes, cierra a las').fill('20:00');
  await page.getByLabel('Martes', { exact: true }).check();
  assert.equal(await page.getByLabel('Martes, cierra a las').inputValue(), '20:00', 'copia el horario del día anterior');
  await page.getByLabel('Sábado', { exact: true }).check();
  await page.getByLabel('Sábado, abre a las').fill('23:00');
  for (const [i, color] of ['#900', '#090'].entries()) {
    await page.locator('input[type=file]').last().setInputFiles(await file('pista.jpg', color));
    await button('Guardar encuadre').click();
    await page.getByLabel('Describe la foto').nth(i).fill(`Vista ${i + 1}`);
  }
  await button('Guardar').click();
  await see('Cada día debe cerrar después de abrir.');
  await page.getByLabel('Sábado', { exact: true }).uncheck();
  await app.shot('mapa-editor');
  await button('Guardar').click();
  await see('Instalación añadida.');
  await page.locator('a.mark', { hasText: 'Tenis central' }).waitFor();
  await see('San Sebastián de los Reyes · Lunes y martes, de 9:00 a 20:00');
  await app.shot('mapa-vista');
  const { rows: [saved] } = await app.admin.query('select id, map_x, map_y, frame_x, frame_y, frame_size from public.places');
  assert.ok(Math.abs(saved.map_x - .25) < .01 && Math.abs(saved.map_y - .6) < .01 && Math.abs(saved.frame_x - .25) < .01);
  assert.deepEqual([saved.frame_y, saved.frame_size], [.55, .4]);
  placeId = saved.id;
});

step('al editarla está todo, se cambia el orden de lo guardado y se puede quitar de la foto', async () => {
  await page.locator('a.mark', { hasText: 'Tenis central' }).click();
  await page.getByRole('heading', { level: 1, name: 'Tenis central' }).waitFor();
  assert.equal(await page.getByLabel('Descripción (opcional)').inputValue(), 'Tierra batida.');
  assert.equal(await page.getByLabel('Lunes, cierra a las').inputValue(), '20:00');
  assert.deepEqual(await page.getByLabel('Describe la foto').evaluateAll((all) => all.map((i) => i.value)), ['Vista 1', 'Vista 2']);
  await button('Quitar foto').first().click();
  await page.getByText('Ajustar con precisión').click();
  await page.getByLabel('Marcador: izquierda o derecha').fill('70');
  await button('Guardar').click();
  await see('Instalación guardada.');
  const { rows } = await app.admin.query('select f.alt, f.position, f.photo_id, p.map_x, p.frame_x from public.place_photos f join public.places p on p.id = f.place_id');
  assert.deepEqual(rows.map(({ alt, position, map_x: x, frame_x: f }) => [alt, position, x, f]), [['Vista 2', 1, .7, .7]]);
  photo = rows[0].photo_id;
  await link('Editar Tenis central').first().click();
  await button('Quitar de la foto').click();
  await button('Guardar').click();
  await see('Instalación guardada.');
  await page.goto(`${BASE}/panel/instalaciones?vista=mapa`);
  await see('Sin colocar');
  assert.equal(await page.locator('.mark').count(), 0);
  await link('Colocar Tenis central').click();
  await button('Colocar en el centro y ajustar').click();
  await button('Guardar').click();
  await page.locator('a.mark').waitFor();
});

step('crear una actividad fuera del horario avisa, pero no lo impide', async () => {
  await page.goto(`${BASE}/panel/eventos/nuevo`);
  await page.getByLabel('Centro organizador').selectOption(SANSE);
  await page.getByLabel('Instalación', { exact: true }).selectOption({ label: 'Tenis central' });
  const day = nextDay(1);
  await page.getByLabel('Inicio', { exact: true }).fill(`${day}T19:00`);
  await page.getByLabel('Fin', { exact: true }).fill(`${day}T21:00`);
  await see('Ese día Tenis central suele abrir de 9:00 a 20:00. Puedes seguir, pero confirma que habrá acceso.');
  await see('Tenis central está libre a esa hora.');
  assert.equal(await button('Publicar').isEnabled(), true);
  await app.shot('mapa-fuera-de-horario');
  await page.getByLabel('Fin', { exact: true }).fill(`${day}T20:00`);
  await page.getByText(/suele abrir/).waitFor({ state: 'detached' });
  const sunday = nextDay(7);
  await page.getByLabel('Inicio', { exact: true }).fill(`${sunday}T10:00`);
  await page.getByLabel('Fin', { exact: true }).fill(`${sunday}T11:00`);
  await page.getByText(/no suele abrir/).waitFor();
});

step('cada rol ve y cambia solo lo suyo, y sus fotos solo son públicas si se ve en el mapa', async () => {
  const [responsable, ajena, organiza, colabora] = await Promise.all(['responsable', 'ajena', 'organiza', 'colabora'].map((n) => other(`${n}@example.com`)));
  const status = async (target, path) => (await target.request.get(`${BASE}${path}`)).status();
  const edit = `/panel/instalaciones/${placeId}`, image = `/fotos/${photo}/480`;
  assert.deepEqual(await Promise.all([responsable, ajena, organiza, colabora].map((t) => status(t, edit))), [200, 404, 404, 404]);
  assert.deepEqual(await Promise.all([ajena, organiza, colabora].map((t) => status(t, '/panel/instalaciones/nueva'))), [200, 404, 404]);
  const open = async () => (await fetch(`${BASE}${image}`)).status;
  assert.equal(await open(), 200, 'la instalación está en el mapa de la web');
  const { rows: [{ map_x, map_y, frame_x, frame_y, frame_size }] } = await app.admin.query('select * from public.places where id = $1', [placeId]);
  const put = (...at) => app.admin.query('update public.places set map_x = $2, map_y = $3, frame_x = $4, frame_y = $5, frame_size = $6 where id = $1', [placeId, ...at]);
  await put(null, null, null, null, null);
  assert.deepEqual(await Promise.all([responsable, ajena, organiza, colabora].map((t) => status(t, image))), [200, 404, 200, 404]);
  assert.equal(await open(), 404, 'sin colocar, solo la ve quien ve la instalación en el panel');
  await put(map_x, map_y, frame_x, frame_y, frame_size);
  assert.equal(await status(responsable, `/panel/fotos/${photo}`), 200, 'quien gestiona el centro descarga el original');
  assert.equal(await status(organiza, `/panel/fotos/${photo}`), 404);
  await organiza.goto(`${BASE}/panel/instalaciones?vista=mapa`);
  await organiza.locator('span.mark').waitFor();
  assert.equal(await organiza.locator('a.mark').count() + await organiza.getByRole('link', { name: /^(Editar|Colocar|Añadir inst)/ }).count(), 0);
});

step('las pantallas caben en móvil, tableta y ordenador', async () => {
  await app.fits('mapa-ancho-vista', `${BASE}/panel/instalaciones?vista=mapa`);
  await app.fits('mapa-ancho-lista', `${BASE}/panel/instalaciones`);
  await app.fits('mapa-ancho-editor', `${BASE}/panel/instalaciones/${placeId}`);
  await page.goto(`${BASE}/panel/deportes`);
  for (const width of [360, 820, 1024]) {
    await page.setViewportSize({ width, height: 900 });
    if (width === 360) await button('Editar Tenis').click();
    await app.shot(`mapa-ancho-deporte-${width}`);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
  }
});

test('sin errores en el navegador', () => assert.deepEqual(app.browserErrors, []));
