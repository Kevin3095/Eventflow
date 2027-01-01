// Recorre la demo en un navegador real. Sin DEMO_URL usa dist/ (hay que construirla antes);
// con DEMO_URL prueba la publicada. Capturas opcionales en SCREENSHOT_DIR.
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import jsQR from 'jsqr';
import { chromium } from 'playwright-core';
import { serve } from './serve.mjs';

const BASE = (process.env.DEMO_URL ?? 'http://localhost:4173/Eventflow').replace(/\/$/, '');
const PADEL = '00000000-0000-4000-8000-000000000102';
const YOGA = '00000000-0000-4000-8000-000000000103';
const BASKET = '00000000-0000-4000-8000-000000000101';
const WEEKLY = '00000000-0000-4000-8000-000000000302';
const SOON = '00000000-0000-4000-8000-000000000109';
const DINNER = '00000000-0000-4000-8000-000000000201';
let server, browser, page;
const errors = [];

async function open(viewport = { width: 1280, height: 900 }) {
  const context = await browser.newContext({ viewport, acceptDownloads: true });
  const target = await context.newPage();
  target.setDefaultTimeout(process.env.CI || process.env.DEMO_URL ? 30_000 : 8_000);
  target.on('crash', () => errors.push(`${target.url()} se ha cerrado`));
  target.on('pageerror', (e) => errors.push(`${target.url()} ${e.message}`));
  // Las direcciones sin página propia llegan con 404.html: GitHub Pages contesta 404 aunque la demo se vea.
  target.on('console', (m) => { if (m.type() === 'error' && !/status of 404/.test(m.text())) errors.push(`${target.url()} ${m.text()}`); });
  target.on('response', (r) => { if (r.status() >= 400 && r.request().resourceType() !== 'document') errors.push(`${r.status()} ${r.url()}`); });
  target.on('dialog', (d) => d.accept());
  return target;
}
const shot = (name, target = page) => (process.env.SCREENSHOT_DIR ? target.screenshot({ path: join(process.env.SCREENSHOT_DIR, `demo-${name}.png`), fullPage: true }) : null);
const button = (name) => page.getByRole('button', { name, exact: true });
const enter = async (role, target = page) => {
  await target.goto(`${BASE}/login`);
  await target.getByRole('button', { name: role, exact: true }).click();
  await target.locator('.panel').waitFor();
};

/** Lee un QR de una captura con el mismo lector que usa la aplicación. */
async function readQr(image) {
  const { data, width, height } = await page.evaluate(async (base64) => {
    const bitmap = await createImageBitmap(await (await fetch(`data:image/png;base64,${base64}`)).blob());
    const canvas = Object.assign(document.createElement('canvas'), { width: bitmap.width, height: bitmap.height });
    const context = canvas.getContext('2d');
    context.drawImage(bitmap, 0, 0);
    return { data: [...context.getImageData(0, 0, canvas.width, canvas.height).data], width: canvas.width, height: canvas.height };
  }, image.toString('base64'));
  return jsQR(Uint8ClampedArray.from(data), width, height);
}

before(async () => {
  if (!process.env.DEMO_URL) server = await serve(4173);
  browser = await chromium.launch({ channel: process.platform === 'win32' ? 'msedge' : 'chrome' });
  page = await open();
  const started = Date.now();
  await page.goto(`${BASE}/`);
  await page.locator('.demo-bar').waitFor().catch(() => { throw new Error(`La demo no arranca: ${errors[0]}`); });
  console.log(`  primera visita: ${Date.now() - started} ms`);
});
after(async () => { await browser?.close(); server?.close(); });

test('la portada enseña las actividades con su foto y los filtros funcionan', async () => {
  await page.goto(`${BASE}/?vista=lista`);
  await page.getByRole('heading', { name: 'Próximas actividades' }).waitFor();
  await page.waitForFunction(() => document.querySelector('.featured-media img')?.naturalWidth > 0);
  await shot('portada');
  await page.getByRole('link', { name: 'Pádel', exact: true }).click();
  await page.getByText('2 actividades', { exact: true }).waitFor();
  assert.match(page.url(), /\/Eventflow\/\?/);
  await page.goBack();
  await page.getByRole('heading', { name: 'Próximas actividades' }).waitFor();
});

test('el mapa enseña las instalaciones, vuela a cada una y Atrás la cierra', async () => {
  await page.goto(`${BASE}/`);
  await page.locator('.stage[data-sharp]').waitFor();
  assert.ok((await page.locator('.photos img').evaluateAll((all) => all.map((i) => i.naturalWidth))).includes(3164), 'la foto completa');
  assert.equal(await page.locator('.pin').count(), 3);
  await shot('mapa');
  await page.getByRole('navigation', { name: 'Deportes' }).getByRole('link', { name: 'Vóley playa' }).click();
  await page.getByRole('heading', { name: 'Pistas de vóley playa' }).waitFor();
  assert.match(page.url(), /\/Eventflow\/\?instalacion=/);
  await page.getByText('Completa, 2 en espera').waitFor();
  await page.locator('.stage:not([data-moving])').waitFor();
  await shot('mapa-ficha');
  await page.goBack();
  await page.locator('.immersive:not(.opened)').waitFor();
  await page.goForward();
  const sheet = page.locator('.map-sheet');
  await sheet.getByRole('link', { name: /Vóley playa 4x4/ }).click();
  await sheet.getByText('9 de 16').waitFor();
  assert.match(page.url(), /\/Eventflow\/\?actividad=/);
  await shot('mapa-actividad');
  await page.goBack();
  await sheet.getByRole('heading', { name: 'Pistas de vóley playa' }).waitFor();
});

test('una persona se apunta sin salir del mapa y las plazas cambian', async () => {
  const sheet = page.locator('.map-sheet');
  await sheet.getByRole('link', { name: /Vóley playa 4x4/ }).click();
  await sheet.getByRole('link', { name: 'Apuntarme', exact: true }).click();
  await sheet.getByLabel('Nombre y apellidos').fill('Persona Del Mapa');
  await sheet.getByLabel('Correo electrónico').fill('mapa@example.com');
  await sheet.getByLabel('Centro de trabajo').selectOption({ index: 1 });
  await sheet.getByRole('button', { name: 'Confirmar mi plaza' }).click();
  await sheet.getByRole('heading', { name: 'Tienes plaza' }).waitFor();
  await shot('mapa-confirmacion');
  await sheet.getByRole('link', { name: 'Volver', exact: true }).click();
  await sheet.getByText('10 de 16').waitFor();
  await page.reload();
  await sheet.getByText('10 de 16').waitFor();
});

test('una persona se apunta, abre su enlace privado y libera la plaza', async () => {
  await page.goto(`${BASE}/eventos/${YOGA}`);
  await page.getByLabel('Nombre y apellidos').fill('Persona Ficticia');
  await page.getByLabel('Correo', { exact: false }).first().fill('ficticia@example.com');
  await page.locator('#inscripcion select').selectOption({ label: 'Alcobendas' });
  await shot('inscripcion');
  await page.locator('#inscripcion form button:not([type=button])').click();
  await page.getByRole('link', { name: 'Abrir mi página privada' }).click();
  await page.waitForURL(/\/Eventflow\/mi-inscripcion\//);
  await page.getByText('Persona Ficticia').first().waitFor();
  await page.reload(); // Los datos siguen ahí tras recargar.
  await page.getByText('Persona Ficticia').first().waitFor();
  await page.getByRole('button', { name: /liberar/i }).first().click();
  await page.getByRole('button', { name: /sí, liberar|liberar mi plaza|liberar plaza/i }).last().click();
  await page.getByRole('heading', { level: 1, name: /liberad/i }).waitFor();
  await shot('liberada');
});

test('una actividad completa ofrece la lista de espera', async () => {
  await page.goto(`${BASE}/eventos/${PADEL}`);
  await page.locator('#inscripcion [name=fullName]').fill('Persona Ficticia');
  await page.locator('#inscripcion [name=email]').fill('espera@example.com');
  await page.locator('#inscripcion select').selectOption({ label: 'Alcobendas' });
  await page.locator('#inscripcion form button:not([type=button])').click();
  await page.locator('#inscripcion').getByText(/4/).first().waitFor(); // Había 3 personas esperando.
});

test('se eligen varias fechas de una actividad que se repite', async () => {
  await page.goto(`${BASE}/eventos/${WEEKLY}`);
  await page.locator('.date-choices [type=checkbox]').nth(2).check();
  await shot('fechas');
  await page.locator('#inscripcion [name=fullName]').fill('Persona Ficticia');
  await page.locator('#inscripcion [name=email]').fill('fechas@example.com');
  await page.locator('#inscripcion select').selectOption({ label: 'Alcobendas' });
  await button('Apuntarme a 2 fechas').click();
  await page.getByRole('heading', { name: 'Estás dentro' }).waitFor();
  assert.equal(await page.locator('.joined-dates li').count(), 2);
});

test('«Mis actividades» enseña las plazas y el historial, y no da paso al panel', async () => {
  const target = await open();
  await target.goto(`${BASE}/mis-actividades`);
  await target.getByRole('button', { name: 'Dani Ejemplo' }).click();
  await target.getByRole('heading', { name: 'Hola, Dani' }).waitFor();
  await target.locator('.mine').first().waitFor();
  await shot('cuenta', target);
  await target.getByRole('link', { name: 'Historial', exact: true }).click();
  const [download] = await Promise.all([target.waitForEvent('download'), target.getByRole('link', { name: /^Descargar justificante/ }).first().click()]);
  assert.match(download.suggestedFilename(), /\.pdf$/);
  await shot('historial', target);
  await target.goto(`${BASE}/panel`);
  await target.waitForURL(/\/login/);
  await target.context().close();
});

test('los correos se ven en la demo y sus enlaces abren', async () => {
  await page.getByRole('link', { name: /^Correos \(/ }).click();
  await page.locator('.demo-mailbox li button').first().click();
  await page.frameLocator('#demo-mail').locator('h1').waitFor();
  await shot('correos');
  await page.frameLocator('#demo-mail').locator('a[href*="/Eventflow/"]').first().click();
  await page.waitForURL((url) => !url.pathname.endsWith('/correos'));
});

test('todas las pantallas del panel abren', async () => {
  const paths = ['', '/calendario', '/eventos', '/eventos/nuevo', '/participantes', '/estadisticas', '/avisos', '/avisos?ver=recordatorios', '/avisos?ver=textos',
    '/centros', '/instalaciones', '/instalaciones?vista=ocupacion', '/instalaciones?vista=mapa', '/instalaciones/nueva', '/eventos/series/00000000-0000-4000-8000-000000000300', '/deportes', '/personas', '/actividad', '/privacidad', `/eventos/${YOGA}`, `/eventos/${YOGA}/inscritos`, `/eventos/${YOGA}/escribir`, `/eventos/${YOGA}/anunciar`,
    `/eventos/${BASKET}/cartel`, `/eventos/${DINNER}/opiniones`, `/eventos/${SOON}/inscritos/escanear`];
  // Cada persona de prueba tiene su navegador y sus datos: se pueden mirar tres pantallas a la vez.
  await Promise.all([0, 1, 2].map(async (turn) => {
    const target = await open();
    await enter('Administración', target);
    for (const path of paths.filter((_, i) => i % 3 === turn)) {
      await target.goto(`${BASE}/panel${path}`);
      await target.locator('.panel-main h1').first().waitFor();
      assert.doesNotMatch(await target.title(), /fallado|no encontrada/, path);
      await shot(`panel${path.replace(/[^a-z]+/g, '-')}`, target);
    }
    await target.context().close();
  }));
  await enter('Administración');
});

test('se crea y publica una actividad con foto, y sale en la web', async () => {
  await page.goto(`${BASE}/panel/eventos/nuevo`);
  await page.locator('[name=name]').fill('Partido de prueba');
  await page.locator('[name=category]').selectOption('deporte');
  await page.locator('[name=contact]').fill('eventos@example.com');
  await page.locator('[name=centerId]').selectOption({ label: 'Alcobendas' });
  await page.locator('[name=choosePlace]').selectOption({ label: 'Pista 1' });
  await page.locator('[name=capacity]').fill('5');
  const day = new Date(Date.now() + 5 * 864e5).toISOString().slice(0, 10);
  await page.locator('[name=startsAt]').fill(`${day}T18:00`);
  await page.locator('[name=endsAt]').fill(`${day}T19:00`);
  await page.locator('[name=registrationDeadline]').fill(`${day}T12:00`);
  await page.locator('#photo').setInputFiles(new URL('../../app/images/pista.jpg', import.meta.url).pathname.replace(/^\/([A-Z]:)/, '$1'));
  await button('Guardar encuadre').click();
  await page.locator('[name=photoAlt]').fill('Una pista');
  await page.getByRole('button', { name: /publicar/i }).last().click();
  await page.waitForURL(/aviso=publicado/).catch(async (error) => { await shot('crear-error'); throw new Error(`${page.url()} ${await page.locator('.field-error, .notice.error').allInnerTexts()}`, { cause: error }); });
  await page.goto(`${BASE}/?vista=lista`);
  await page.getByRole('link', { name: 'Partido de prueba' }).click();
  await page.getByRole('heading', { level: 1, name: 'Partido de prueba' }).waitFor();
});

/** Descarga y comprueba que el archivo es lo que dice ser. */
async function downloads(name, file, start) {
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('link', { name }).click()]);
  assert.match(download.suggestedFilename(), file);
  const data = await readFile(await download.path());
  assert.equal(data.subarray(0, start.length).toString('latin1'), start);
  return data;
}

test('se descargan la lista, el informe, el cartel y el calendario', async () => {
  await page.goto(`${BASE}/panel/eventos/${YOGA}/inscritos`);
  for (const [name, file, start] of [[/^Excel/, /\.xlsx$/, 'PK'], [/^PDF/, /\.pdf$/, '%PDF-'], [/^CSV/, /\.csv$/, '\xef\xbb\xbf']]) {
    await button('Descargar lista').click();
    await downloads(name, file, start);
  }
  await page.goto(`${BASE}/panel/estadisticas`);
  await button('Descargar informe').click();
  await downloads('Descargar', /\.pdf$/, '%PDF-');
  await page.goto(`${BASE}/panel/eventos/${BASKET}/cartel`);
  const poster = await downloads(/PDF/, /\.pdf$/, '%PDF-');
  assert.ok(poster.includes('DCTDecode'), 'el cartel lleva la foto');
  if (process.env.SCREENSHOT_DIR) await writeFile(join(process.env.SCREENSHOT_DIR, 'demo-cartel.pdf'), poster);
  await page.goto(`${BASE}/panel/calendario`);
  const [ics] = await Promise.all([page.waitForEvent('download'), page.getByRole('link', { name: /Descargar calendario/ }).click()]);
  assert.match(ics.suggestedFilename(), /\.ics$/);
});

test('el QR de una persona marca que ha venido, y las opiniones se ven', async () => {
  await page.goto(`${BASE}/eventos/${SOON}`);
  await page.locator('#inscripcion [name=fullName]').fill('Persona del QR');
  await page.locator('#inscripcion [name=email]').fill('qr@example.com');
  await page.locator('#inscripcion select').selectOption({ label: 'Alcobendas' });
  await page.locator('#inscripcion form button:not([type=button])').click();
  await page.getByRole('link', { name: 'Abrir mi página privada' }).click();
  await page.waitForURL(/\/mi-inscripcion\//);
  await page.getByRole('img', { name: /QR/ }).waitFor();
  await shot('mi-qr');
  const link = (await readQr(await page.getByRole('img', { name: /QR/ }).screenshot()))?.data;
  assert.match(link, /\/Eventflow\/e\/[0-9a-f]{32}$/);
  await page.goto(link);
  await button('Marcar que ha venido').click();
  await page.locator('.outcome.ok').getByText(/^Ha venido, /).waitFor();
  await shot('entrada');
  await page.goto(`${BASE}/panel/eventos/${DINNER}/opiniones`);
  await page.getByText('La cena, de diez.').waitFor();
});

test('cada rol ve solo lo suyo y se puede salir', async () => {
  await page.goto(`${BASE}/panel`);
  await page.getByRole('button', { name: /salir|cerrar sesión/i }).first().click();
  await page.waitForURL(/\/login/);
  await enter('Colaboración');
  await page.goto(`${BASE}/panel/personas`);
  await page.getByRole('heading', { name: 'Página no encontrada' }).waitFor();
});

test('reiniciar devuelve los datos de ejemplo', async () => {
  await page.goto(`${BASE}/`);
  await Promise.all([page.waitForEvent('load'), button('Reiniciar').click()]);
  await page.locator('.immersive').waitFor();
  await page.goto(`${BASE}/?vista=lista`);
  await page.locator('.event-cards').first().waitFor();
  assert.equal(await page.getByText('Partido de prueba').count(), 0);
});

test('cabe en móvil, tableta y ordenador', async () => {
  await Promise.all([[360, 740], [820, 1100], [1280, 900]].map(async ([width, height]) => {
    const target = await open({ width, height });
    await enter('Administración', target);
    for (const path of ['/', '/?vista=lista', '/mis-actividades', `/eventos/${WEEKLY}`, '/panel/instalaciones', '/demo/correos', '/panel', '/panel/calendario', '/panel/estadisticas']) {
      await target.goto(`${BASE}${path}`);
      await target.locator('h1').first().waitFor();
      await shot(`${width}${path.replace(/[/?]/g, '-')}`, target);
      assert.ok(await target.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${path} se desborda a ${width}`);
    }
    await target.context().close();
  }));
});

test('no hay errores en ninguna página', () => assert.deepEqual(errors, []));
