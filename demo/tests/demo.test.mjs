// Recorre la demo en un navegador real. Sin DEMO_URL usa dist/ (hay que construirla antes);
// con DEMO_URL prueba la publicada. Capturas opcionales en SCREENSHOT_DIR.
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { join } from 'node:path';
import { chromium } from 'playwright-core';
import { serve } from './serve.mjs';

const BASE = (process.env.DEMO_URL ?? 'http://localhost:4173/Eventflow').replace(/\/$/, '');
const PADEL = '00000000-0000-4000-8000-000000000102';
const YOGA = '00000000-0000-4000-8000-000000000103';
let server, browser, page;
const errors = [];

async function open(viewport = { width: 1280, height: 900 }) {
  const context = await browser.newContext({ viewport, acceptDownloads: true });
  const target = await context.newPage();
  target.setDefaultTimeout(process.env.CI || process.env.DEMO_URL ? 30_000 : 8_000);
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
  await page.goto(`${BASE}/`);
  await page.getByRole('heading', { name: 'Próximas actividades' }).waitFor();
  await page.waitForFunction(() => document.querySelector('.featured-media img')?.naturalWidth > 0);
  await shot('portada');
  await page.getByRole('link', { name: 'Pádel', exact: true }).click();
  await page.getByText('1 actividad', { exact: true }).waitFor();
  assert.match(page.url(), /\/Eventflow\/\?/);
  await page.goBack();
  await page.getByRole('heading', { name: 'Próximas actividades' }).waitFor();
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
    '/centros', '/deportes', '/personas', '/actividad', '/privacidad', `/eventos/${YOGA}`, `/eventos/${YOGA}/inscritos`, `/eventos/${YOGA}/escribir`, `/eventos/${YOGA}/anunciar`];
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
  await page.locator('[name=location]').fill('Pista cubierta');
  await page.locator('[name=contact]').fill('eventos@example.com');
  await page.locator('[name=centerId]').selectOption({ label: 'Alcobendas' });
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
  await page.goto(`${BASE}/`);
  await page.getByRole('link', { name: 'Partido de prueba' }).click();
  await page.getByRole('heading', { level: 1, name: 'Partido de prueba' }).waitFor();
});

test('se pasa lista, se descarga la lista y el calendario', async () => {
  await page.goto(`${BASE}/panel/eventos/${YOGA}/inscritos`);
  for (const [name, file] of [[/Descargar lista/, /\.csv$/]]) {
    const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('link', { name }).click()]);
    assert.match(download.suggestedFilename(), file);
  }
  await page.goto(`${BASE}/panel/calendario`);
  const [ics] = await Promise.all([page.waitForEvent('download'), page.getByRole('link', { name: /Descargar calendario/ }).click()]);
  assert.match(ics.suggestedFilename(), /\.ics$/);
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
  await button('Reiniciar').click();
  await page.waitForFunction(() => !document.body.innerText.includes('Partido de prueba') && document.querySelector('.event-cards'));
});

test('cabe en móvil, tableta y ordenador', async () => {
  await Promise.all([[360, 740], [820, 1100], [1280, 900]].map(async ([width, height]) => {
    const target = await open({ width, height });
    await enter('Administración', target);
    for (const path of ['/', '/demo/correos', '/panel', '/panel/calendario', '/panel/estadisticas']) {
      await target.goto(`${BASE}${path}`);
      await target.locator('h1').first().waitFor();
      await shot(`${width}${path.replace(/\//g, '-')}`, target);
      assert.ok(await target.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${path} se desborda a ${width}`);
    }
    await target.context().close();
  }));
});

test('no hay errores en ninguna página', () => assert.deepEqual(errors, []));
