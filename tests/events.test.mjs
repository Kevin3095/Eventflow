// Eventos completos: fotografías, deportes, apertura de la inscripción, duplicar, archivar y volver a borrador.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { access, readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import sharp from 'sharp';
import { saveOrganizer } from '../scripts/local-postgres.mjs';
import { formatWhen, fromMadrid } from '../lib/event-options.ts';
import { photoWidths } from '../lib/photo-options.ts';
import { startApp } from './app-harness.mjs';

const SANSE = '00000000-0000-4000-8000-000000000001';
const EMAIL = 'administracion@example.com';
let app, BASE, admin, page, password, button, see, shot, cookie, eventId, photoId, original;

/** Foto de prueba: un degradado, o el archivo de PHOTO_SAMPLE para revisar las pantallas con una de verdad. */
const picture = async (width, height, format = 'jpeg') => {
  const image = process.env.PHOTO_SAMPLE
    ? sharp(process.env.PHOTO_SAMPLE).resize(width, height, { fit: 'cover' })
    : sharp({ create: { width, height, channels: 3, background: '#2a9d8f' } });
  return image.withExif({ IFD0: { Make: 'CamaraFicticia' }, IFD3: { GPSLatitudeRef: 'N', GPSLatitude: '40/1 32/1 0/1' } })[format]().toBuffer();
};
const query = async (sql, params) => (await admin.query(sql, params)).rows;
const upload = (body, headers = {}) => fetch(`${BASE}/panel/fotos`, { method: 'POST', body, headers: { cookie, origin: BASE, ...headers } });
const choose = (buffer, name = 'pista.jpg', mimeType = 'image/jpeg') => page.locator('#photo').setInputFiles({ name, mimeType, buffer });

async function event(name, { start = 10, deadline = start - 1, status = 'published', people = [], capacity = 10 } = {}) {
  const [{ id }] = await query(`insert into public.events (center_id, name, category, location, contact, starts_at, ends_at, registration_deadline, capacity, status)
    values ($1, $2, 'deporte', 'Sala', 'eventos@example.com', now() + $3 * interval '1 day', now() + $3 * interval '1 day' + interval '1 hour',
      now() + $4 * interval '1 day', $5, $6) returning id`, [SANSE, name, start, deadline, capacity, status]);
  for (const who of people) await query('insert into public.registrations (event_id, work_center_id, full_name, email) values ($1, $2, $3, $4)', [id, SANSE, who, `${who.toLowerCase()}@example.com`]);
  return id;
}

before(async () => {
  app = await startApp({ name: 'eventos', port: 3991, dbPort: 54992 });
  ({ base: BASE, admin, page, button, see, shot } = app);
  password = await saveOrganizer(app.db, EMAIL, 'Administración Ficticia');
  await admin.query('delete from public.registrations; delete from public.events');
  await page.goto(`${BASE}/login`);
  await page.getByLabel('Correo electrónico').fill(EMAIL);
  await page.getByLabel('Contraseña').fill(password);
  await button('Entrar').click();
  await page.waitForURL(/\/panel/);
  cookie = (await page.context().cookies()).map((c) => `${c.name}=${c.value}`).join('; ');
  original = await picture(2000, 1300);
});
after(() => app?.stop());

test('fechas en hora de Madrid y tamaños de las copias', () => {
  assert.equal(fromMadrid('2027-01-15T18:30').toISOString(), '2027-01-15T17:30:00.000Z');
  assert.equal(fromMadrid('2027-07-15T00:30').toISOString(), '2027-07-14T22:30:00.000Z');
  assert.equal(fromMadrid('2027-03-28T03:00').toISOString(), '2027-03-28T01:00:00.000Z');
  assert.equal(fromMadrid(''), null);
  assert.equal(formatWhen(fromMadrid('2027-01-15T18:30'), fromMadrid('2027-01-15T20:30')), 'Viernes 15 de enero, de 18:30 a 20:30');
  assert.equal(formatWhen(fromMadrid('2027-01-15T18:30'), fromMadrid('2027-01-16T09:00')), 'Del viernes 15 de enero a las 18:30 al sábado 16 de enero a las 9:00');
  assert.deepEqual(photoWidths(4000), [480, 960, 1600, 2400]);
  assert.deepEqual(photoWidths(1600), [480, 960, 1600]);
  assert.deepEqual(photoWidths(300), [300]);
});

test('crear un evento completo con foto y encuadre', async () => {
  await page.goto(`${BASE}/panel/eventos/nuevo`);
  await page.getByLabel('Nombre').fill('Baloncesto al aire libre');
  assert.equal(await page.getByLabel('Deporte (opcional)').count(), 0); // Solo aparece con la categoría «Deporte».
  await page.getByLabel('Categoría').selectOption('deporte');
  await page.getByLabel('Deporte (opcional)').selectOption('Baloncesto');
  await page.getByLabel('Nivel (opcional)').selectOption('Medio');
  await page.getByLabel('Descripción (opcional)').fill('Partidos cortos por equipos mezclados.');

  await choose(original);
  const dialog = page.getByRole('dialog');
  await dialog.getByText('2000 × 1300 píxeles: se verá nítida en todas las pantallas').waitFor();
  const box = await dialog.locator('.framing-photo').boundingBox();
  await page.mouse.click(box.x + box.width * .25, box.y + box.height * .6);
  assert.equal(await dialog.getByLabel('Posición horizontal').inputValue(), '25');
  await dialog.getByLabel('Posición vertical').press('ArrowRight'); // También con el teclado.
  assert.equal(await dialog.getByLabel('Posición vertical').inputValue(), '61');
  await dialog.locator('img').last().evaluate((e) => e.decode());
  await shot('b5-encuadre');
  await dialog.getByRole('button', { name: 'Guardar encuadre' }).click();

  await page.getByLabel('Ubicación').fill('Pista exterior municipal');
  await page.getByLabel('Centro organizador').selectOption({ label: 'San Sebastián de los Reyes' });
  await page.getByLabel('Contacto').fill('eventos@example.com');
  await page.getByLabel('Qué llevar (opcional)').fill('Ropa deportiva\n\n  Agua  ');
  await page.getByLabel('Inicio').fill('2031-01-15T18:30');
  await page.getByLabel('Fin').fill('2031-01-15T20:30');
  await page.getByLabel('La inscripción se abre (opcional)').fill('2031-01-14T09:00');
  await page.getByLabel('La inscripción se cierra').fill('2031-01-13T18:30');
  await page.getByLabel('Capacidad').fill('24');
  // La foto exige una descripción; la muestra de la tarjeta sigue lo escrito.
  assert.equal(await page.getByLabel('Describe la foto').evaluate((e) => e.validity.valueMissing), true);
  await page.getByLabel('Describe la foto').fill('Pista verde vista desde arriba');
  const card = page.locator('.event-aside .event-card');
  assert.match(await card.innerText(), /15\s+ENE[\s\S]*Baloncesto · miércoles, 18:30[\s\S]*Baloncesto al aire libre[\s\S]*San Sebastián de los Reyes[\s\S]*0 de 24/i);

  await button('Guardar borrador').click();
  await see('La inscripción debe abrirse antes de cerrarse.');
  await page.getByLabel('La inscripción se abre (opcional)').fill('2031-01-01T09:00');
  await button('Guardar borrador').click();
  await see('Evento creado.');
  eventId = page.url().match(/eventos\/([^?]+)/)[1];
  const [saved] = await query('select e.*, s.name as sport from public.events e join public.sports s on s.id = e.sport_id where e.id = $1', [eventId]);
  assert.deepEqual([saved.sport, saved.level, saved.photo_alt, saved.photo_x, saved.photo_y, saved.registration_opens_at.toISOString()],
    ['Baloncesto', 'medio', 'Pista verde vista desde arriba', 25, 61, '2031-01-01T08:00:00.000Z']);
  photoId = saved.photo_id;
});

test('la foto de un borrador es privada; el original se guarda intacto y las copias no llevan datos', async () => {
  const photo = (width, headers) => fetch(`${BASE}/fotos/${photoId}/${width}`, { headers });
  assert.equal((await photo(960)).status, 404);
  assert.equal((await photo(960, { cookie })).status, 200);
  await page.goto(`${BASE}/panel/eventos/${eventId}`);
  await button('Publicar').click();
  await see('Evento publicado.');

  const files = await readdir(join(app.photosDir, photoId));
  assert.deepEqual(files.sort(), ['1600.webp', '2000.webp', '480.webp', '960.webp', 'original.jpeg']);
  assert.deepEqual(await readFile(join(app.photosDir, photoId, 'original.jpeg')), original);
  assert.ok((await sharp(original).metadata()).exif);
  const response = await photo(960);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('content-type'), 'image/webp');
  assert.match(response.headers.get('cache-control'), /public/);
  const copy = await sharp(Buffer.from(await response.arrayBuffer())).metadata();
  assert.deepEqual([copy.format, copy.width, copy.height, copy.exif], ['webp', 960, 624, undefined]);

  for (const path of [`/fotos/${photoId}/original`, `/fotos/${photoId}/961`, `/fotos/${photoId}/..%2F..`]) assert.equal((await fetch(BASE + path)).status, 404, path);
  const download = BASE + await page.getByRole('link', { name: 'Descargar el original' }).getAttribute('href');
  assert.equal((await fetch(download, { redirect: 'manual' })).status, 307); // Lleva a la entrada.
  assert.deepEqual(Buffer.from(await (await fetch(download, { headers: { cookie } })).arrayBuffer()), original);
});

test('se rechazan archivos que no son fotos, enormes, de otra web o sin permiso', async () => {
  const before = (await readdir(app.photosDir)).length;
  const status = async (...args) => (await upload(...args)).status;
  assert.equal(await status(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="9" height="9"/>')), 415);
  assert.equal(await status(await sharp({ create: { width: 9, height: 9, channels: 3, background: 'red' } }).gif().toBuffer()), 415);
  assert.equal(await status(original.subarray(0, 4000)), 415); // Cortada a medias.
  assert.equal(await status(''), 415);
  assert.equal(await status(Buffer.alloc(10 * 1024 * 1024 + 1)), 413);
  assert.equal(await status(original, { origin: 'https://otra.example' }), 403);
  assert.equal(await status(original, { cookie: '' }), 403);
  assert.equal((await readdir(app.photosDir)).length, before);
  // En el formulario se explica qué ha pasado y se conserva la foto anterior.
  await page.goto(`${BASE}/panel/eventos/${eventId}`);
  await choose(Buffer.from('hola'), 'notas.jpg');
  await see('No se puede abrir este archivo. Usa una foto JPG, PNG o WebP.');
  assert.equal(await page.locator('.photo-preview img').count(), 1);
});

test('una foto girada se endereza y una pequeña avisa, pero se admite', async () => {
  const turned = await sharp({ create: { width: 800, height: 500, channels: 3, background: '#e76f51' } }).withMetadata({ orientation: 6 }).png().toBuffer();
  const saved = await (await upload(turned)).json();
  assert.deepEqual([saved.width, saved.height], [500, 800]);
  await page.goto(`${BASE}/panel/eventos/nuevo`);
  await choose(await picture(800, 500, 'webp'), 'corta.webp', 'image/webp');
  await page.getByRole('dialog').getByText('800 × 500 píxeles: puede verse borrosa en pantallas grandes.').waitFor();
  await page.getByRole('dialog').getByRole('button', { name: 'Cancelar' }).click();
  await button('Quitar foto').click();
  await page.locator('.photo-preview').waitFor({ state: 'detached' });
});

test('página pública: foto, listas y aviso de que aún no está abierta', async () => {
  await page.goto(`${BASE}/eventos/${eventId}`);
  await see('Miércoles 15 de enero, de 18:30 a 20:30');
  await see('Aún no está abierta');
  await see('Podrás apuntarte desde el miércoles 1 de enero a las 9:00. Hay 24 plazas.');
  assert.equal(await button('Apuntarme').count(), 0);
  const image = page.getByAltText('Pista verde vista desde arriba');
  await image.evaluate((e) => e.decode());
  assert.deepEqual(await image.evaluate((e) => [getComputedStyle(e).objectPosition, e.loading, e.srcset.split(',').length]), ['25% 61%', 'eager', 4]);
  assert.deepEqual(await page.locator('.ticks li').allInnerTexts(), ['Ropa deportiva', 'Agua']);
  assert.equal(await page.getByRole('heading', { name: 'Normas' }).count(), 0);
  assert.match(await page.locator('.facts').innerText(), /Deporte\s+Baloncesto\s+Nivel\s+Medio/);
  await app.fits('b5-publica', `${BASE}/eventos/${eventId}`);

  await query(`update public.events set registration_opens_at = now() - interval '1 hour', rules = 'Llega 10 minutos antes' where id = $1`, [eventId]);
  await page.goto(`${BASE}/eventos/${eventId}`);
  await button('Apuntarme').waitFor();
  await shot('b5-publica-abierta');
  await page.goto(`${BASE}/?vista=lista`);
  assert.equal(await page.getByAltText('Pista verde vista desde arriba').getAttribute('loading'), 'lazy');
  await app.fits('b5-portada', `${BASE}/?vista=lista`);
});

test('duplicar: borrador sin inscritos y con todas las fechas movidas', async () => {
  await query(`insert into public.registrations (event_id, work_center_id, full_name, email) values ($1, $2, 'Ana Ficticia', 'ana@example.com')`, [eventId, SANSE]);
  await query(`update public.events set registration_opens_at = '2031-01-01T08:00Z' where id = $1`, [eventId]);
  await page.goto(`${BASE}/panel/eventos`);
  await button('Duplicar Baloncesto al aire libre').click();
  const dialog = page.getByRole('dialog');
  assert.equal(await dialog.getByLabel('Nueva fecha de inicio').inputValue(), '2031-01-22T18:30');
  await dialog.getByLabel('Nueva fecha de inicio').fill('2031-07-16T18:30'); // En verano: cambia la hora oficial.
  assert.match(await dialog.locator('dl').innerText(), /Fin\s+16 jul, 20:30\s+Se abre\s+2 jul, 9:00\s+Se cierra\s+14 jul, 18:30/);
  await shot('b5-duplicar');
  await dialog.getByRole('button', { name: 'Crear borrador' }).click();
  await see('Borrador creado. Revísalo y publícalo cuando quieras.');
  const id = page.url().match(/eventos\/([^?]+)/)[1];
  assert.notEqual(id, eventId);
  assert.equal(await page.getByLabel('Inicio').inputValue(), '2031-07-16T18:30');
  assert.equal(await page.getByLabel('Fin').inputValue(), '2031-07-16T20:30');
  assert.equal(await page.getByLabel('La inscripción se abre (opcional)').inputValue(), '2031-07-02T09:00');
  const [copy] = await query('select status, photo_id, photo_x, rules, sport_id is not null as sport, (select count(*)::int from public.registrations where event_id = e.id) as people from public.events e where id = $1', [id]);
  assert.deepEqual(copy, { status: 'draft', photo_id: photoId, photo_x: 25, rules: 'Llega 10 minutos antes', sport: true, people: 0 });
  // Comparten la foto: al borrar la copia, el original la conserva.
  await button('Eliminar borrador').click();
  await see('Borrador eliminado.');
  assert.equal((await fetch(`${BASE}/fotos/${photoId}/480`)).status, 200);
});

test('volver a borrador: solo si nadie se ha apuntado nunca', async () => {
  await page.goto(`${BASE}/panel/eventos/${eventId}`);
  await see('No se puede: ya se ha apuntado alguien.');
  assert.equal(await button('Volver a borrador').count(), 0);
  const id = await event('Torneo sin gente');
  await page.goto(`${BASE}/panel/eventos/${id}`);
  await button('Volver a borrador').click();
  await button('Publicar').waitFor();
  assert.equal((await fetch(`${BASE}/eventos/${id}`)).status, 404);
});

test('archivar avisa de lo pendiente, quita el evento de la web y se puede recuperar', async () => {
  const id = await event('Torneo de bádminton', { start: -3, people: ['Luis', 'Eva'] });
  const alert = 'Torneo de bádminton: faltan 2 personas por marcar';
  await page.goto(`${BASE}/panel`);
  await see(alert);
  await page.goto(`${BASE}/panel/eventos?estado=pasados`);
  await button('Archivar Torneo de bádminton').click();
  await see('Faltan 2 personas por marcar. Si archivas, dejará de avisarte en Inicio.');
  await shot('b5-archivar');
  await button('Sí, archivar').click();
  await see('No hay eventos pasados.');
  await page.getByRole('link', { name: 'Archivados 1' }).click();
  await button('Recuperar Torneo de bádminton').waitFor();
  assert.equal((await fetch(`${BASE}/eventos/${id}`)).status, 404);
  await page.goto(`${BASE}/panel`);
  await page.getByRole('heading', { name: 'Necesita tu atención' }).waitFor();
  assert.equal(await page.getByText(alert).count(), 0);
  await page.goto(`${BASE}/panel/estadisticas`);
  await see('Torneo de bádminton');
  await page.goto(`${BASE}/panel/eventos/${id}`);
  assert.ok(await page.getByLabel('Nombre').isDisabled());
  await button('Recuperar Torneo de bádminton').click();
  await button('Guardar cambios').waitFor();
  assert.equal((await fetch(`${BASE}/eventos/${id}`)).status, 200);
});

test('deportes: añadir, renombrar, desactivar y filtrar la lista', async () => {
  await page.goto(`${BASE}/panel/deportes`);
  await button('Añadir deporte').click();
  await page.getByLabel('Nombre del deporte').fill('pádel');
  await button('Guardar').click();
  await see('Ya hay un deporte con ese nombre.');
  await page.getByLabel('Nombre del deporte').fill('Tenis');
  await shot('b5-deportes');
  await button('Guardar').click();
  await see('Deporte añadido.');
  await button('Editar Tenis').click();
  await page.getByLabel('Nombre del deporte').fill('Tenis de mesa');
  await button('Guardar').click();
  await see('Deporte guardado.');
  await button('Desactivar Baloncesto').click();
  await see('Baloncesto ya no se puede elegir en eventos nuevos. Los que lo usan lo conservan.');
  await page.goto(`${BASE}/panel/eventos/nuevo`);
  await page.getByLabel('Categoría').selectOption('deporte');
  const options = await page.getByLabel('Deporte (opcional)').locator('option').allInnerTexts();
  assert.ok(options.includes('Tenis de mesa') && !options.some((o) => o.startsWith('Baloncesto')));
  await page.goto(`${BASE}/panel/eventos/${eventId}`);
  assert.equal(await page.getByLabel('Deporte (opcional)').locator('option:checked').innerText(), 'Baloncesto (desactivado)');
  await button('Guardar cambios').click();
  await see('Cambios guardados.');
  await event('Otra actividad');
  await page.goto(`${BASE}/panel/eventos`);
  await page.getByLabel('Deporte').selectOption('Baloncesto');
  await button('Filtrar').click();
  await page.waitForURL(/deporte=/);
  assert.equal(await page.locator('.events tbody tr').count(), 1);
});

test('una foto que ya no usa nadie desaparece también del disco', async () => {
  const old = (await (await upload(await picture(500, 400))).json()).id;
  await query(`update public.photos set created_at = now() - interval '2 days' where id = $1`, [old]);
  await upload(await picture(500, 400));
  await assert.rejects(access(join(app.photosDir, old)));
  await access(join(app.photosDir, photoId));
});

test('las pantallas nuevas caben en móvil, tableta y ordenador', async () => {
  await app.fits('b5-formulario', `${BASE}/panel/eventos/${eventId}`);
  await app.fits('b5-eventos', `${BASE}/panel/eventos`);
  await app.fits('b5-pasados', `${BASE}/panel/eventos?estado=pasados`);
  await app.fits('b5-deportes', `${BASE}/panel/deportes`);
  for (const [file, path] of [['formulario', `/${eventId}`], ['eventos', ''], ['pasados', '?estado=pasados']]) {
    await page.goto(`${BASE}/panel/eventos${path}`);
    await shot(`b5-${file}-1280`);
  }
  await page.setViewportSize({ width: 360, height: 740 });
  await page.goto(`${BASE}/panel/eventos/${eventId}`);
  await button('Ajustar encuadre').click();
  await page.getByRole('dialog').locator('img').last().evaluate((e) => e.decode());
  await shot('b5-encuadre-360');
  assert.ok(await page.evaluate(() => { const d = document.querySelector('dialog'); return d.scrollWidth <= d.clientWidth; }));
  await page.setViewportSize({ width: 1280, height: 900 });
  // El rechazo de un archivo es parte de la prueba, y el navegador lo anota.
  assert.deepEqual(app.browserErrors.filter((e) => !/415|404/.test(e)), []);
});
