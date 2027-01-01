// QR, opiniones e informes en un navegador real. La cámara es un lienzo en el que la prueba dibuja cada código.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { registerHooks } from 'node:module';
import { join } from 'node:path';
import { strFromU8, unzipSync } from 'fflate';
import jsqr from 'jsqr';
import { PDFDocument } from 'pdf-lib';
import { chromium } from 'playwright-core';
import { saveOrganizer } from '../scripts/local-postgres.mjs';
import { hashPassword } from '../lib/password.mjs';
import { startApp } from './app-harness.mjs';

registerHooks({ resolve: (name, context, next) => next(/^\.\/[\w-]+$/.test(name) && context.parentURL?.includes('/lib/') ? name + '.ts' : name, context) });
const { qrCells, readEntryCode } = await import('../lib/qr.ts');
const { workbook } = await import('../lib/xlsx.ts');

const SANSE = '00000000-0000-4000-8000-000000000001';
const ALCO = '00000000-0000-4000-8000-000000000002';
const inbox = [];
let app, BASE, admin, page, see, button, server, password, ids, failed;

const step = (name, fn) => test(name, async () => {
  if (failed) throw new Error(`No se ha probado: antes falló «${failed}».`);
  try { await fn(); } catch (error) { failed = name; throw error; }
});
const query = async (sql, params) => (await admin.query(sql, params)).rows;
const link = (name, target = page) => target.getByRole('link', { name, exact: true });
const text = (value, target) => target.getByText(value, { exact: true }).first().waitFor();

async function login(target, email) {
  await target.goto(`${BASE}/login`);
  await target.getByLabel('Correo electrónico').fill(email);
  await target.getByLabel('Contraseña').fill(password);
  await target.getByRole('button', { name: 'Entrar', exact: true }).click();
  await target.waitForURL(/\/panel/);
}
/** `start` y `end`, en horas desde ahora. */
async function add(name, start, end, center = SANSE, capacity = 10) {
  return (await query(`insert into public.events (center_id, name, category, location, contact, starts_at, ends_at, registration_deadline, capacity, status)
    values ($1, $2, 'deporte', 'Pista ficticia', 'eventos@example.com', now() + $3 * interval '1 hour', now() + $4 * interval '1 hour',
      now() + ($3 - .25) * interval '1 hour', $5, 'published') returning id`, [center, name, start, end, capacity]))[0].id;
}
const join_ = async (event, name, { status = 'active', attendance = 'pending', center = SANSE } = {}) => (await query(
  `insert into public.registrations (event_id, work_center_id, full_name, email, status, waitlisted, cancelled_at, attendance)
   values ($1, $2, $3, $4, $5, $5 = 'waiting', case $5 when 'cancelled' then now() end, $6) returning id, entry_code`,
  [event, center, name, `${name.toLowerCase().normalize('NFD').replace(/[^a-z]/g, '')}@example.com`, status, attendance]))[0];
/** Enlace privado nuevo, como el que se crea en cada correo. */
async function ownLink(registration) {
  const { digest, newToken } = await import('../lib/token.ts');
  const token = newToken();
  await query('update public.registrations set link_hash = $2 where id = $1', [registration.id, digest(token)]);
  return `${BASE}/mi-inscripcion/${token}`;
}
async function visitor(options = {}) {
  const context = await app.browser.newContext({ viewport: { width: 390, height: 844 }, timezoneId: 'America/New_York', ...options });
  const target = await context.newPage();
  target.setDefaultTimeout(20_000);
  target.on('pageerror', (error) => app.browserErrors.push(`${target.url()} ${error.stack}`));
  target.on('console', (m) => { if (m.type() === 'error') app.browserErrors.push(`${target.url()} ${m.text()}`); });
  return target;
}
async function save(click, target = page) {
  const waiting = target.waitForEvent('download');
  await click();
  const file = await waiting;
  const data = await readFile(await file.path());
  if (process.env.SCREENSHOT_DIR) await writeFile(join(process.env.SCREENSHOT_DIR, file.suggestedFilename()), data);
  return { name: file.suggestedFilename(), data: new Uint8Array(data) };
}
const shotOf = async (target, file) => { if (process.env.SCREENSHOT_DIR) await target.screenshot({ caret: 'initial', path: join(process.env.SCREENSHOT_DIR, `${file}.png`), fullPage: true }); };
const sheets = (data) => Object.fromEntries(Object.entries(unzipSync(data)).map(([name, content]) => [name, strFromU8(content)]));
const fitsIn = async (target) => assert.ok(await target.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${target.url()} se desborda`);

test('un QR lleva solo el código de entrada, y el lector no admite otra cosa', () => {
  const code = 'ab'.repeat(16);
  const url = `https://eventflow.example/e/${code}`;
  const cells = qrCells(url), unit = 4, size = cells.length * unit;
  const pixels = new Uint8ClampedArray(size * size * 4);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) pixels.fill(cells[Math.floor(y / unit)][Math.floor(x / unit)] ? 0 : 255, (y * size + x) * 4, (y * size + x) * 4 + 4);
  for (let i = 3; i < pixels.length; i += 4) pixels[i] = 255;
  assert.equal(jsqr(pixels, size, size).data, url);
  assert.equal(readEntryCode(url), code);
  for (const other of ['https://eventflow.example/eventos/1', code, `${url}x`, 'https://otra.example', '']) assert.equal(readEntryCode(other), null);
});

test('Excel: los nombres no son fórmulas y las fechas y porcentajes son números', () => {
  const sheet = sheets(workbook([{ name: 'A & B', columns: [['Uno', 10], ['Dos', 10]], rows: [['=1+1', { date: '2027-01-15' }], ['<b>\u0000&', { date: '2027-01-15T18:00' }], [null, { percent: 0.5 }]] }]));
  const xml = sheet['xl/worksheets/sheet1.xml'];
  assert.ok(!xml.includes('<f>'));
  assert.match(xml, /t="inlineStr"><is><t xml:space="preserve">=1\+1</);
  assert.match(xml, /&#60;b&#62;&#38;</);
  assert.match(xml, /<c r="B2" s="2"><v>46402<\/v>/);
  assert.match(xml, /<c r="B3" s="3"><v>46402\.75<\/v>/);
  assert.match(xml, /<c r="B4" s="4"><v>0\.5<\/v>/);
  assert.match(sheet['xl/workbook.xml'], /name="A &#38; B"/);
});

before(async () => {
  if (process.env.SCREENSHOT_DIR) await mkdir(process.env.SCREENSHOT_DIR, { recursive: true });
  server = createServer((request, response) => {
    let body = '';
    request.on('data', (chunk) => { body += chunk; });
    request.on('end', () => { inbox.push(JSON.parse(body)); response.writeHead(201, { 'content-type': 'application/json' }).end('{}'); });
  });
  await new Promise((resolve) => server.listen(4008, '127.0.0.1', resolve));
  app = await startApp({ name: 'qr', port: 4007, dbPort: 54974, env: {
    BREVO_API_KEY: 'x', MAIL_FROM: 'eventflow@example.com', BREVO_API_URL: 'http://127.0.0.1:4008/', SITE_URL: 'http://localhost:4007' } });
  ({ base: BASE, admin, page, see, button } = app);
  password = await saveOrganizer(app.db, 'administracion@example.com', 'Administración Ficticia');
  const hash = await hashPassword(password);
  for (const [email, role, center] of [['colabora@example.com', 'collaborator', SANSE], ['otra@example.com', 'manager', ALCO]]) {
    const [{ id }] = await query('insert into accounts.users (email, last_sign_in_at) values ($1, now()) returning id', [email]);
    await query('insert into accounts.credentials (user_id, password_hash) values ($1, $2)', [id, hash]);
    await query(`insert into public.organizers (id, full_name, role, organization_id) values ($1, $2, $3, '00000000-0000-4000-8000-00000000000a')`, [id, email.split('@')[0], role]);
    await query('insert into public.organizer_centers (organizer_id, center_id) values ($1, $2)', [id, center]);
  }
  ids = { now: await add('Baloncesto de hoy', 0.5, 2.5), later: await add('Yoga de mañana', 24, 25), past: await add('Pádel de ayer', -50, -48) };
  ids.people = {};
  for (const [key, name, more] of [['uno', 'Persona Ficticia Uno'], ['dos', 'Persona Ficticia Dos', { center: ALCO }], ['tres', 'Łukasz Ñandú 日本'], ['cuatro', '=SUMA(1;1)'],
    ['espera', 'Persona en Espera', { status: 'waiting' }], ['baja', 'Persona de Baja', { status: 'cancelled' }]]) ids.people[key] = await join_(ids.now, name, more);
  ids.people.yoga = await join_(ids.later, 'Persona de Yoga');
  for (const [key, name] of [['a', 'Ana Ficticia'], ['b', 'Blas Ficticio'], ['c', 'Cleo Ficticia']]) ids.people[key] = await join_(ids.past, name, { attendance: 'attended' });
  ids.people.d = await join_(ids.past, 'Dario Ficticio', { attendance: 'absent' });
  await query('delete from private.emails');
  await login(page, 'administracion@example.com');
});
after(async () => { await app?.stop(); server?.close(); });

let phone;
step('quien tiene plaza ve su QR; en espera o tras liberarla, no', async () => {
  phone = await visitor();
  await phone.goto(await ownLink(ids.people.uno));
  await text('Enséñalo al llegar', phone);
  const box = await phone.getByRole('img', { name: 'Código QR de tu plaza' }).boundingBox();
  assert.ok(box.y < 844, 'El QR debe verse sin bajar mucho');
  // Se lee de verdad, tal como se ve en la pantalla.
  const png = (await phone.getByRole('img', { name: 'Código QR de tu plaza' }).screenshot()).toString('base64');
  const { data, width, height } = await phone.evaluate(async (base64) => {
    const image = await createImageBitmap(await (await fetch(`data:image/png;base64,${base64}`)).blob());
    const canvas = Object.assign(document.createElement('canvas'), { width: image.width, height: image.height });
    const context = canvas.getContext('2d');
    context.drawImage(image, 0, 0);
    return { data: [...context.getImageData(0, 0, image.width, image.height).data], width: image.width, height: image.height };
  }, png);
  const read = jsqr(new Uint8ClampedArray(data), width, height).data;
  assert.equal(read, `${BASE}/e/${ids.people.uno.entry_code}`);
  await fitsIn(phone);
  await shotOf(phone, 'qr-mi-inscripcion-390');
  // Sin sesión no dice nada de la persona.
  await phone.goto(read);
  await text('Este QR es una entrada', phone);
  assert.ok(!(await phone.content()).includes('Ficticia'));
  await shotOf(phone, 'qr-entrada-publica-390');
  await phone.goto(await ownLink(ids.people.espera));
  await text('Tu puesto en la lista', phone);
  assert.equal(await phone.getByRole('img', { name: 'Código QR de tu plaza' }).count(), 0);
});

step('con la cámara normal: se ve a la persona, se marca y se deshace', async () => {
  const { entry_code: code, id } = ids.people.dos;
  await page.goto(`${BASE}/e/${code}`);
  await page.waitForURL(`${BASE}/panel/entrada/${code}`);
  await page.getByRole('heading', { name: 'Persona Ficticia Dos' }).waitFor();
  await app.shot('qr-entrada-panel');
  await button('Marcar que ha venido').click();
  await page.getByText(/^Ha venido, \d+:\d\d$/).first().waitFor();
  assert.ok((await query('select arrived_at from public.registrations where id = $1', [id]))[0].arrived_at);
  await button('Deshacer').click();
  await see('Persona Ficticia Dos vuelve a estar sin marcar.');
  assert.deepEqual(await query('select attendance, arrived_at from public.registrations where id = $1', [id]), [{ attendance: 'pending', arrived_at: null }]);
  await page.goto(`${BASE}/panel/entrada/${ids.people.espera.entry_code}`);
  await see('Está en la lista de espera: no tiene plaza confirmada.');
  assert.equal(await button('Marcar que ha venido').count(), 0);
  await page.goto(`${BASE}/panel/entrada/${ids.people.yoga.entry_code}`);
  await see('La asistencia se marca desde una hora antes de empezar.');
  assert.equal(await button('Marcar que ha venido').count(), 0);
  await page.goto(`${BASE}/panel/entrada/${'0'.repeat(32)}`);
  await page.getByRole('heading', { name: 'QR no reconocido' }).waitFor();
});

/** Sustituye la cámara por un lienzo; `show` dibuja en él un código, o nada. */
async function fakeCamera(target) {
  await target.addInitScript(() => {
    const canvas = Object.assign(document.createElement('canvas'), { width: 640, height: 480 });
    const context = canvas.getContext('2d');
    window.showCells = (cells) => {
      context.fillStyle = '#8a94a0';
      context.fillRect(0, 0, 640, 480);
      if (!cells) return;
      const unit = Math.floor(320 / cells.length);
      cells.forEach((row, y) => row.forEach((dark, x) => { context.fillStyle = dark ? '#111' : '#eee'; context.fillRect(150 + x * unit, 80 + y * unit, unit, unit); }));
    };
    window.showCells(null);
    setInterval(() => { context.fillStyle = `rgb(${Math.random() * 255},0,0)`; context.fillRect(0, 0, 2, 2); }, 50); // Mantiene el vídeo en marcha.
    navigator.mediaDevices.getUserMedia = async () => canvas.captureStream(20);
  });
}
const show = (target, url) => target.evaluate((cells) => window.showCells(cells), url && qrCells(url));

step('el escáner marca a cada persona y explica lo que no cuadra; lo usa también quien colabora', async () => {
  await fakeCamera(phone);
  await login(phone, 'colabora@example.com');
  await phone.goto(`${BASE}/panel/eventos/${ids.now}/inscritos`);
  assert.equal(await phone.getByRole('button', { name: /Descargar/ }).count(), 0);
  assert.equal(await link('Opiniones', phone).count(), 0);
  await shotOf(phone, 'qr-lista-colabora-390');
  await link('Escanear QR', phone).click();
  await text('Apunta al QR de cada persona. Se marca solo.', phone);
  await text('0 de 4 han venido', phone);
  const entry = (who) => `${BASE}/e/${ids.people[who].entry_code}`;
  await show(phone, entry('uno'));
  await text('Persona Ficticia Uno', phone);
  await phone.getByText(/^Ha venido, \d+:\d\d$/).waitFor();
  await text('1 de 4 han venido', phone);
  await text('Quedan 3', phone);
  await fitsIn(phone);
  await shotOf(phone, 'qr-escaner-390');
  // Mientras siga delante de la cámara no se vuelve a leer, tampoco tras deshacer.
  await phone.getByRole('button', { name: 'Deshacer' }).click();
  await text('Persona Ficticia Uno vuelve a estar sin marcar.', phone);
  await phone.waitForTimeout(1000);
  await text('0 de 4 han venido', phone);
  await show(phone, entry('dos'));
  await text('1 de 4 han venido', phone);
  await show(phone, entry('uno'));
  await text('2 de 4 han venido', phone);
  await show(phone, entry('dos'));
  await text('Ya estaba marcada', phone);
  await phone.getByText(/^Persona Ficticia Dos llegó a las \d+:\d\d\.$/).waitFor();
  await show(phone, entry('espera'));
  await text('Persona en Espera no tiene plaza confirmada.', phone);
  await show(phone, entry('baja'));
  await text('Plaza cancelada', phone);
  await show(phone, entry('yoga'));
  await text('Este QR es de «Yoga de mañana».', phone);
  await show(phone, 'https://otra-web.example/menu');
  await text('QR no reconocido', phone);
  await phone.context().setOffline(true);
  await show(phone, entry('tres'));
  await text('Sin conexión', phone);
  await phone.context().setOffline(false);
  assert.equal((await query('select attendance from public.registrations where id = $1', [ids.people.tres.id]))[0].attendance, 'pending');
  await text('2 de 4 han venido', phone);
  await link('Terminar', phone).click();
  await phone.waitForURL(`${BASE}/panel/eventos/${ids.now}/inscritos`);
});

step('sin permiso de cámara o sin https, el escáner dice qué hacer', async () => {
  const plain = await visitor({ storageState: await page.context().storageState() });
  const url = `${BASE}/panel/eventos/${ids.now}/inscritos/escanear`;
  await plain.addInitScript(() => { navigator.mediaDevices.getUserMedia = async () => { throw new DOMException('', 'NotAllowedError'); }; });
  await plain.goto(url);
  await text('No hay permiso para usar la cámara', plain);
  await plain.addInitScript(() => {
    Object.defineProperty(navigator, 'mediaDevices', { value: undefined });
    Object.defineProperty(window, 'isSecureContext', { value: false });
  });
  await plain.goto(url);
  await text('Usa la cámara normal del móvil', plain);
  await fitsIn(plain);
  await shotOf(plain, 'qr-escaner-sin-https-390');
  await plain.goto(`${BASE}/panel/eventos/${ids.later}/inscritos/escanear`);
  await plain.waitForURL(`${BASE}/panel/eventos/${ids.later}/inscritos`); // Aún no toca.
  await text('Una hora antes de empezar podrás pasar lista aquí y escanear los QR.', plain);
  assert.equal(await link('Escanear QR', plain).count(), 0);
  await plain.context().close();
});

step('una cámara de verdad para el navegador: el vídeo de un archivo', async () => {
  // Y4M en blanco y negro con el QR de la tercera persona.
  const cells = qrCells(`${BASE}/e/${ids.people.tres.entry_code}`), [w, h] = [640, 480], unit = Math.floor(360 / cells.length);
  const luma = Buffer.alloc(w * h, 150);
  cells.forEach((row, y) => row.forEach((dark, x) => { for (let j = 0; j < unit; j++) luma.fill(dark ? 20 : 235, (60 + y * unit + j) * w + 140 + x * unit, (60 + y * unit + j) * w + 140 + (x + 1) * unit); }));
  const frame = Buffer.concat([Buffer.from('FRAME\n'), luma, Buffer.alloc(w * h / 2, 128)]);
  const video = join(app.photosDir, '..', 'camara.y4m');
  await writeFile(video, Buffer.concat([Buffer.from(`YUV4MPEG2 W${w} H${h} F10:1 Ip A1:1 C420jpeg\n`), ...Array(5).fill(frame)]));
  const browser = await chromium.launch({ channel: process.platform === 'win32' ? 'msedge' : 'chrome',
    args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', `--use-file-for-fake-video-capture=${video}`] });
  try {
    const context = await browser.newContext({ storageState: await page.context().storageState(), permissions: ['camera'], viewport: { width: 820, height: 1100 } });
    const target = await context.newPage();
    await target.goto(`${BASE}/panel/eventos/${ids.now}/inscritos/escanear`);
    await text('3 de 4 han venido', target);
    await shotOf(target, 'qr-escaner-820');
  } finally { await browser.close(); }
});

step('la lista enseña las llegadas y cierra de una vez a quien no ha venido', async () => {
  const url = `${BASE}/panel/eventos/${ids.now}/inscritos`;
  await app.fits('qr-lista', url);
  await page.goto(url);
  await page.getByRole('columnheader', { name: 'Llegada' }).waitFor();
  assert.equal(await page.locator('td.arrival:not(.none)').count(), 3);
  assert.equal(await button('Marcar que no ha venido').count(), 0); // Aún no ha empezado.
  await query(`update public.events set registration_deadline = now() - interval '2 hours', starts_at = now() - interval '30 minutes' where id = $1`, [ids.now]);
  await join_(ids.now, 'Persona Ficticia Cinco');
  await page.reload();
  await button('Marcar que no han venido').click();
  await page.getByRole('heading', { name: '¿Marcar que 2 personas no han venido?' }).waitFor();
  await app.shot('qr-cerrar-lista');
  await join_(ids.now, 'Persona Ficticia Seis'); // Alguien la apunta mientras tanto.
  await button('Sí, marcar').click();
  await see('La lista ha cambiado mientras tanto. Revísala y vuelve a intentarlo.');
  await button('Marcar que no han venido').click();
  await button('Sí, marcar').click();
  await see('3 personas marcadas como que no han venido.');
  assert.deepEqual(await query(`select attendance, count(*)::int as n from public.registrations where event_id = $1 and status = 'active' group by 1 order by 1`, [ids.now]),
    [{ attendance: 'absent', n: 3 }, { attendance: 'attended', n: 3 }]);
});

step('la lista se descarga en Excel y en PDF, queda anotada y no la obtiene quien colabora', async () => {
  const open = () => button('Descargar lista').click();
  await open();
  await app.shot('qr-descargar');
  const excel = await save(() => page.getByRole('link', { name: /^Excel/ }).click());
  assert.equal(excel.name, 'inscritos-baloncesto-de-hoy.xlsx');
  const xml = sheets(excel.data)['xl/worksheets/sheet1.xml'];
  assert.match(xml, />Łukasz Ñandú 日本</);
  assert.match(xml, />=SUMA\(1;1\)</);
  assert.equal(xml.match(/<row /g).length, 9); // Título, seis con plaza, una en espera y una cancelada.
  await open();
  const pdf = await save(() => page.getByRole('link', { name: /^PDF/ }).click());
  assert.equal(pdf.name, 'lista-baloncesto-de-hoy.pdf');
  const doc = await PDFDocument.load(pdf.data);
  assert.deepEqual([doc.getPageCount(), doc.getTitle()], [1, 'Lista de Baloncesto de hoy']);
  assert.equal((await query(`select count(*)::int as n from public.activity_log where action = 'list_downloaded' and event_id = $1`, [ids.now]))[0].n, 2);
  for (const path of [`eventos/${ids.now}/inscritos/excel`, `eventos/${ids.now}/inscritos/pdf`, `eventos/${ids.now}/cartel/pdf`, 'estadisticas/informe?formato=pdf', `eventos/${ids.past}/opiniones`, `eventos/${ids.later}/cartel`]) {
    assert.equal((await phone.request.get(`${BASE}/panel/${path}`)).status(), 404, path);
    assert.equal((await fetch(`${BASE}/panel/${path}`, { redirect: 'manual' })).status, 307, path);
  }
});

step('el cartel se imprime con el QR de la actividad', async () => {
  const url = `${BASE}/panel/eventos/${ids.later}/cartel`;
  await app.fits('qr-cartel', url);
  await page.goto(url);
  await app.shot('qr-cartel-1280');
  const pdf = await save(() => link('Descargar cartel (PDF)').click());
  assert.equal(pdf.name, 'cartel-yoga-de-manana.pdf');
  const [sheet] = (await PDFDocument.load(pdf.data)).getPages();
  assert.deepEqual([Math.round(sheet.getWidth()), Math.round(sheet.getHeight())], [595, 842]);
  const image = await save(() => button('Descargar imagen').click());
  assert.equal(image.name, 'qr-yoga-de-manana.png');
  const read = await page.evaluate(async (bytes) => {
    const bitmap = await createImageBitmap(new Blob([new Uint8Array(bytes)]));
    const canvas = Object.assign(document.createElement('canvas'), { width: bitmap.width, height: bitmap.height });
    const context = canvas.getContext('2d');
    context.drawImage(bitmap, 0, 0);
    return { data: [...context.getImageData(0, 0, bitmap.width, bitmap.height).data], width: bitmap.width };
  }, [...image.data]);
  assert.equal(jsqr(new Uint8ClampedArray(read.data), read.width, read.width).data, `${BASE}/eventos/${ids.later}`);
  // De una actividad pasada no hay cartel.
  assert.equal((await page.request.get(`${BASE}/panel/eventos/${ids.past}/cartel/pdf`)).status(), 404);
});

step('la administración decide si se pide opinión y cuándo; quien vino la recibe por correo', async () => {
  await query("update public.organizations set reviews_since = now() - interval '5 days'");
  await app.fits('qr-ajustes', `${BASE}/panel/avisos?ver=recordatorios`);
  await page.goto(`${BASE}/panel/avisos?ver=recordatorios`);
  await app.shot('qr-ajustes-1280');
  const card = page.locator('.card', { hasText: 'Opinión después de la actividad' });
  await card.getByLabel('El día después, a las').fill('00:00');
  await card.getByRole('button', { name: 'Guardar' }).click();
  await see('Petición de opinión guardada.');
  await query("update private.emails set next_attempt_at = now() where kind = 'review'");
  await card.getByRole('button', { name: 'Guardar' }).click(); // Guardar también envía lo pendiente.
  for (let i = 0; inbox.length < 3 && i < 150; i++) {
    await query("update private.emails set next_attempt_at = now() where kind = 'review' and sent_at is null and attempts = 0");
    if (i % 20 === 19) await card.getByRole('button', { name: 'Guardar' }).click();
    await new Promise((r) => setTimeout(r, 100));
  }
  assert.deepEqual(inbox.map((m) => m.to[0].email).sort(), ['anaficticia@example.com', 'blasficticio@example.com', 'cleoficticia@example.com']);
  assert.equal(inbox[0].subject, '¿Qué tal fue? Pádel de ayer');
  assert.ok(inbox[0].textContent.includes('Quien organiza la verá sin tu nombre.'));
});

step('opinar desde el correo, cambiarla, y verlas sin nombres a partir de tres', async () => {
  const urls = inbox.map((m) => m.textContent.match(/http:\/\/localhost:4007\/mi-inscripcion\/\S+\/opinion/)[0]);
  const guest = await visitor();
  await guest.goto(urls[0]);
  await text('¿Qué tal fue?', guest);
  await guest.getByRole('radio', { name: '4 de 5: Bien' }).check();
  await guest.getByLabel('¿Quieres contar algo más? (opcional)').fill('Genial, pero se hizo corto.');
  await fitsIn(guest);
  await shotOf(guest, 'qr-opinar-390');
  await guest.getByRole('button', { name: 'Enviar mi opinión' }).click();
  await text('Gracias', guest);
  await text('Genial, pero se hizo corto.', guest);
  await shotOf(guest, 'qr-gracias-390');
  await link('Cambiar mi opinión', guest).click();
  assert.equal(await guest.getByRole('radio', { name: '4 de 5: Bien' }).isChecked(), true);
  await guest.getByRole('radio', { name: '5 de 5: Muy bien' }).check();
  await guest.getByRole('button', { name: 'Guardar los cambios' }).click();
  await guest.getByRole('img', { name: '5 estrellas de 5' }).waitFor();

  const reviews = `${BASE}/panel/eventos/${ids.past}/opiniones`;
  await page.goto(reviews);
  await see('Hay 1 opinión');
  assert.ok(!(await page.content()).includes('se hizo corto'));
  // Sin JavaScript también se puede.
  const plain = await visitor({ javaScriptEnabled: false });
  for (const [i, url] of urls.slice(1).entries()) {
    await plain.goto(url);
    await plain.locator(`input[value="${i + 3}"]`).check({ force: true });
    await plain.getByLabel('¿Quieres contar algo más? (opcional)').fill(i ? '' : 'Faltaba luz.');
    await plain.getByRole('button', { name: 'Enviar mi opinión' }).click();
    await text('Gracias', plain);
  }
  await app.fits('qr-opiniones', reviews);
  await page.goto(reviews);
  await see('4,0');
  await see('3 opiniones');
  assert.ok(!/Ana Ficticia|Blas Ficticio|Cleo/.test(await page.content()));
  await app.shot('qr-opiniones-1280');
  await page.locator('.comments li', { hasText: 'Faltaba luz.' }).getByRole('button', { name: 'Borrar comentario' }).click();
  await button('Sí, borrar').click();
  await see('Comentario borrado. La nota se conserva.');
  await page.getByText('Faltaba luz.').waitFor({ state: 'detached' });
  await see('3 opiniones');

  // Quien no vino no puede, y otro centro no las ve.
  await guest.goto(`${await ownLink(ids.people.d)}/opinion`);
  await text('No se puede opinar', guest);
  const other = await visitor();
  await login(other, 'otra@example.com');
  assert.equal((await other.request.get(reviews)).status(), 404);
  await guest.goto(urls[0].replace('/opinion', ''));
  await link('Ver mi opinión', guest).waitFor();
});

step('una actividad concreta puede no pedir opinión', async () => {
  await page.goto(`${BASE}/panel/eventos/${ids.later}`);
  await page.getByLabel('Pedir opinión').uncheck();
  await button('Guardar cambios').click();
  await see('Cambios guardados.');
  assert.equal((await query('select ask_review from public.events where id = $1', [ids.later]))[0].ask_review, false);
});

step('Estadísticas enseña la valoración y el informe lleva las mismas cifras, sin nombres', async () => {
  await app.fits('qr-estadisticas', `${BASE}/panel/estadisticas`);
  await page.goto(`${BASE}/panel/estadisticas`);
  await page.locator('dl.kpis > div', { hasText: 'Valoración' }).getByText('4,0').waitFor();
  await page.getByRole('row', { name: /Pádel de ayer/ }).getByText('4,0').waitFor();
  await button('Descargar informe').click();
  await app.shot('qr-informe');
  const pdf = await save(() => link('Descargar').click());
  assert.equal(pdf.name, 'informe-ultimos-6-meses.pdf');
  assert.ok((await PDFDocument.load(pdf.data)).getPageCount() >= 1);
  await button('Descargar informe').click();
  await page.getByLabel('Excel, para trabajar').check();
  const excel = await save(() => link('Descargar').click());
  assert.equal(excel.name, 'informe-ultimos-6-meses.xlsx');
  const book = sheets(excel.data);
  assert.match(book['xl/worksheets/sheet1.xml'], /Valoración \(de 1 a 5\)<\/t><\/is><\/c><c r="B9" s="5"><v>4<\/v>/);
  const all = Object.values(book).join('');
  assert.match(all, /Pádel de ayer/);
  assert.ok(!/Ficticia|example\.com|se hizo corto/.test(all));
  // Otro centro solo recibe lo suyo.
  const other = await visitor();
  await login(other, 'otra@example.com');
  const response = await other.request.get(`${BASE}/panel/estadisticas/informe?formato=excel&centro=${SANSE}`);
  assert.ok(!Object.values(sheets(new Uint8Array(await response.body()))).join('').includes('Pádel de ayer'));
});

step('ninguna pantalla ha dado errores en el navegador', () => {
  // Los 404 y el corte de red son parte de las pruebas.
  assert.deepEqual(app.browserErrors.filter((e) => !/404|ERR_INTERNET_DISCONNECTED|Failed to fetch/.test(e)), []);
});
