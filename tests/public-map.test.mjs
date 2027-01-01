// El mapa de la web pública: cámara, marcadores, luz, filtros, y lo mismo en la lista y sin JavaScript, en un navegador real.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { startApp } from './app-harness.mjs';

registerHooks({ resolve: (name, context, next) => next(/^\.\/[\w-]+$/.test(name) && context.parentURL?.includes('/lib/') ? name + '.ts' : name, context) });
const { lightAt, sunTimes } = await import('../lib/daylight.ts');
const { groupSpots } = await import('../lib/stage.ts');
const { finderUrl, mapUrl, NO_FILTERS, wantsList } = await import('../lib/finder.ts');

const SANSE = '00000000-0000-4000-8000-000000000001', ALCO = '00000000-0000-4000-8000-000000000002';
const ids = {};
let app, BASE, page, query, button, see;
const link = (name, target = page) => target.getByRole('link', { name, exact: true });
const sport = (name, target = page) => target.getByRole('navigation', { name: 'Deportes' }).getByRole('link', { name, exact: true });
const sheet = (target = page) => target.locator('.map-sheet');
const pins = () => page.locator('.pin').evaluateAll((all) => all.map((p) => p.innerText.split('\n')[0].trim()).sort());
/** La cámara quieta y la luz puesta. */
const still = async (target = page) => { await target.locator('.stage.live:not([data-moving])').waitFor(); await target.waitForTimeout(120); await target.locator('.stage.live:not([data-moving])').waitFor(); };
const camera = (target = page) => target.locator('.world').evaluate((w) => { const m = new DOMMatrix(getComputedStyle(w).transform); return { s: m.a, x: m.e, y: m.f }; });
const sized = async (width, height, fn) => { await page.setViewportSize({ width, height }); try { await fn(); } finally { await page.setViewportSize({ width: 1280, height: 900 }); } };
const shot = async (name) => { if (process.env.SCREENSHOT_DIR) { await page.waitForTimeout(500); await page.screenshot({ caret: 'initial', path: `${process.env.SCREENSHOT_DIR}/${name}.png` }); } };

async function addPlace(name, center, sport, [x, y, fx, fy, size], { active = true, text = '', map = '' } = {}) {
  const { rows } = await query(`insert into public.places (center_id, name, kind, sport_id, description, active, map_x, map_y, frame_x, frame_y, frame_size, map_place)
    values ($1, $2, 'pista', (select id from public.sports where name = $3), $4, $5, $6, $7, $8, $9, $10, $11) returning id`, [center, name, sport, text, active, x, y, fx, fy, size, map]);
  await query(`insert into public.place_hours select $1, d, '09:00', '22:00' from generate_series(1, 7) d`, [rows[0].id]);
  return rows[0].id;
}
const addEvent = async (name, center, place, days, { capacity = 10, sport = null } = {}) => (await query(
  `insert into public.events (center_id, place_id, name, category, location, contact, starts_at, ends_at, registration_deadline, capacity, status, sport_id)
   values ($1, $2, $3, 'deporte', 'Aquí', 'eventos@example.com', now() + $4 * interval '1 day', now() + $4 * interval '1 day' + interval '1 hour', now() + interval '2 hours', $5, 'published',
     (select id from public.sports where name = $6)) returning id`, [center, place, name, days, capacity, sport])).rows[0].id;

before(async () => {
  app = await startApp({ name: 'mapa-publico', port: 4012, dbPort: 54968 });
  ({ base: BASE, page, button, see } = app);
  query = (...args) => app.admin.query(...args);
  ids.padel = await addPlace('Pistas de pádel', SANSE, 'Pádel', [.5, .385, .472, .36, .3], { text: 'Dos pistas de cristal con iluminación.', map: 'Calle Inventada, 1, Madrid' });
  ids.futbol = await addPlace('Campo de fútbol 7', ALCO, 'Fútbol', [.845, .355, .835, .345, .33]);
  ids.voley = await addPlace('Pistas de vóley playa', SANSE, 'Vóley playa', [.63, .65, .675, .69, .52], { text: 'Dos pistas de arena con grada.' });
  ids.closed = await addPlace('Instalación desactivada', SANSE, 'Pádel', [.2, .2, .2, .2, .3], { active: false });
  await query(`insert into public.places (center_id, name, kind) values ($1, 'Aula sin colocar', 'sala')`, [SANSE]);
  ids.event = await addEvent('Pádel para empezar', SANSE, ids.padel, 1, { sport: 'Pádel' });
  await addEvent('Liguilla de pádel', SANSE, ids.padel, 3, { sport: 'Pádel' });
  await addEvent('Fútbol 7 abierto', ALCO, ids.futbol, 2, { sport: 'Fútbol' });
  await addEvent('Vóley playa 4x4', SANSE, ids.voley, 4, { sport: 'Vóley playa' });
  await query(`insert into public.place_blocks (place_id, kind, starts_at, ends_at, reason) values ($1, 'closed', now() - interval '1 hour', now() + interval '3 hours', 'Motivo interno reservado')`, [ids.voley]);
});
after(() => app?.stop());

test('la luz sigue al sol de Madrid, también con el cambio de hora', () => {
  const at = (text) => lightAt(new Date(text));
  // En enero el sol sale a las 8:38 y se pone hacia las 18:00; en julio, a las 6:50 y a las 21:48.
  const clock = (minutes) => `${Math.floor(minutes / 60)}:${String(Math.round(minutes % 60)).padStart(2, '0')}`;
  const winter = sunTimes(new Date('2027-01-06T12:00Z')), summer = sunTimes(new Date('2027-07-01T12:00Z'));
  assert.ok(Math.abs(winter.up - (7 * 60 + 38)) < 4 && Math.abs(winter.down - (17 * 60 + 2)) < 4, `${clock(winter.up)} ${clock(winter.down)}`);
  assert.ok(Math.abs(summer.up - (4 * 60 + 48)) < 4 && Math.abs(summer.down - (19 * 60 + 48)) < 4, `${clock(summer.up)} ${clock(summer.down)}`);
  assert.deepEqual(['05:00', '07:30', '12:00', '16:30', '17:20', '18:00', '23:00'].map((h) => at(`2027-01-06T${h}Z`)), ['noche', 'tarde', 'dia', 'tarde', 'tarde', 'noche', 'noche']);
  assert.deepEqual(['16:30', '19:20', '20:10', '21:00'].map((h) => at(`2027-07-01T${h}Z`)), ['dia', 'tarde', 'tarde', 'noche']);
});

test('los marcadores que se pisan van juntos y se separan al acercarse', () => {
  const spots = [{ id: 'a', x: .5, y: .5, width: 120 }, { id: 'b', x: .55, y: .5, width: 120 }, { id: 'c', x: .6, y: .5, width: 120 }, { id: 'd', x: .9, y: .2, width: 120 }];
  const names = (scale) => groupSpots(spots, scale).map((g) => g.map((s) => s.id).sort().join('')).sort();
  assert.deepEqual(names(.8), ['abc', 'd']);
  assert.deepEqual(names(2), ['a', 'b', 'c', 'd']);
});

test('direcciones: la portada es el mapa y los enlaces con filtros llevan a la lista', () => {
  assert.equal(mapUrl({}), '/');
  assert.equal(mapUrl({ place: 'p' }), '/?instalacion=p');
  assert.equal(mapUrl({ place: 'p', center: SANSE }), `/?vista=mapa&centro=${SANSE}&instalacion=p`);
  assert.equal(finderUrl(NO_FILTERS), '/?vista=lista');
  assert.equal(finderUrl({ ...NO_FILTERS, center: SANSE }), `/?centro=${SANSE}`);
  const list = (query) => wantsList(Object.fromEntries(new URLSearchParams(query)));
  assert.deepEqual(['', 'vista=lista', `centro=${SANSE}`, 'buscar=a', 'ver=24', `vista=mapa&centro=${SANSE}`, 'instalacion=x'].map(list), [false, true, true, true, true, false, false]);
});

test('al entrar se ve la escena entera, con un marcador por instalación activa y la próxima actividad', async () => {
  await page.goto(BASE);
  await still();
  assert.deepEqual(await pins(), ['Fútbol', 'Pádel', 'Vóley playa']);
  assert.deepEqual(await page.getByRole('navigation', { name: 'Deportes' }).getByRole('link').allInnerTexts(), ['Vista general', 'Fútbol', 'Pádel', 'Vóley playa']);
  const next = page.locator('.map-next');
  assert.match(await next.innerText(), /Iniciación al pádel|Pádel para empezar/);
  await link('Lista').waitFor();
  await page.locator('.stage[data-sharp]').waitFor(); // La foto completa ya ha sustituido a la ligera.
  assert.ok((await page.locator('.photos img').evaluateAll((all) => all.map((i) => i.naturalWidth))).includes(3164), 'la foto completa');
  assert.equal(await page.evaluate(() => document.documentElement.scrollHeight > innerHeight), false);
  await shot('i5-portada-1280');
});

test('elegir un deporte lleva la cámara a su pista; Atrás y Escape vuelven', async () => {
  const home = await camera();
  await sport('Pádel').click();
  await sheet().getByRole('heading', { name: 'Pistas de pádel' }).waitFor();
  assert.equal(new URL(page.url()).search, `?instalacion=${ids.padel}`);
  await still();
  const near = await camera();
  assert.ok(near.s > home.s * 1.6, `${home.s} → ${near.s}`);
  // La pista queda en el centro de lo que la ficha deja libre.
  const box = await sheet().boundingBox(), x = near.x + .472 * 1582 * near.s;
  assert.ok(Math.abs(x - (1280 + box.x + box.width) / 2) < 40, `x ${x}`);
  const text = await sheet().innerText();
  for (const part of ['San Sebastián de los Reyes', 'Todos los días, de 9:00 a 22:00', 'Dos pistas de cristal', 'Pádel para empezar', 'Liguilla de pádel', '10 plazas libres']) assert.ok(text.includes(part), part);
  assert.match(await sheet().getByRole('link', { name: 'Cómo llegar' }).getAttribute('href'), /^https:\/\/www\.google\.com\/maps\//);
  assert.equal(await page.locator('.pin').first().isVisible(), false);
  await page.locator('.close-up.ready').waitFor();
  assert.equal(await page.locator('.close-up img').first().evaluate((i) => i.naturalWidth), 2278);
  await shot('i5-padel-1280');

  await sport('Fútbol').click();
  await sheet().getByRole('heading', { name: 'Campo de fútbol 7' }).waitFor();
  await still();
  await shot('i5-futbol-1280');
  await page.goBack();
  await sheet().getByRole('heading', { name: 'Pistas de pádel' }).waitFor();
  await page.goBack();
  await page.locator('.immersive:not(.opened)').waitFor();
  await still();
  assert.ok(Math.abs((await camera()).s - home.s) < .01);

  await page.locator(`#pin-${ids.voley}`).click();
  await sheet().getByText(/^Cerrada hasta el /).waitFor();
  assert.ok(!(await page.content()).includes('Motivo interno'), 'no se dice por qué está cerrada');
  await still();
  await shot('i5-voley-1280');
  await page.keyboard.press('Escape');
  await page.locator('.immersive:not(.opened)').waitFor();
  assert.equal(await page.evaluate(() => document.activeElement.id), `pin-${ids.voley}`, 'el foco vuelve al marcador');
});

test('un enlace compartido abre esa instalación, y de la ficha se va a la actividad y se vuelve', async () => {
  await page.goto(`${BASE}/?instalacion=${ids.padel}`);
  await still();
  await sheet().getByRole('link', { name: /Pádel para empezar/ }).click();
  await page.waitForURL(`${BASE}/?actividad=${ids.event}`);
  await sheet().getByRole('link', { name: 'Apuntarme', exact: true }).waitFor();
  await page.goBack();
  await sheet().getByRole('heading', { name: 'Pistas de pádel' }).waitFor();
  await sheet().getByRole('button', { name: 'Cerrar' }).click();
  await page.waitForURL(`${BASE}/`);
  await page.goto(`${BASE}/?instalacion=${ids.closed}`); // Desactivada: el mapa, sin ficha.
  await still();
  assert.equal(await page.locator('.immersive.opened').count(), 0);
});

test('el centro filtra marcadores, deportes y próxima actividad, y se conserva al pasar a la lista', async () => {
  await page.goto(BASE);
  await still();
  await page.getByLabel('Centro').selectOption('Alcobendas');
  await page.waitForURL(`${BASE}/?vista=mapa&centro=${ALCO}`);
  assert.deepEqual(await pins(), ['Fútbol']);
  await page.locator('.map-next').getByText('Fútbol 7 abierto').waitFor();
  await link('Lista').click();
  await page.waitForURL(`${BASE}/?centro=${ALCO}`);
  await page.locator('#instalaciones').getByRole('heading', { name: 'Campo de fútbol 7' }).waitFor();
  assert.equal(await page.locator('.place-rows li').count(), 1);
  await link('Mapa').click();
  await page.waitForURL(`${BASE}/?vista=mapa&centro=${ALCO}`);
  assert.deepEqual(await pins(), ['Fútbol']);
});

test('se acerca y se aleja con botones, rueda y teclado, se arrastra y no se sale de la foto', async () => {
  await page.goto(BASE);
  await still();
  const home = await camera();
  for (let i = 0; i < 8; i++) { await button('Acercar').click(); await still(); }
  const close = await camera();
  assert.ok(close.s > home.s && close.s <= 2.41, `hasta ${close.s}`);
  await page.mouse.move(900, 450);
  await page.mouse.down();
  await page.mouse.move(600, 450, { steps: 5 });
  await page.mouse.up();
  const moved = await camera();
  assert.ok(Math.abs(close.x - moved.x - 300) < 2, `${close.x} → ${moved.x}`);
  await page.mouse.move(900, 450);
  for (let i = 0; i < 12; i++) await page.mouse.wheel(0, 400);
  await still();
  assert.ok(Math.abs((await camera()).s - home.s) < .01, 'no se aleja más que la vista general');
  // La rueda acerca lo que hay bajo el puntero.
  const under = async () => { const c = await camera(); return (900 - c.x) / c.s; };
  const point = await under();
  await page.mouse.wheel(0, -300);
  await page.waitForTimeout(150);
  assert.ok(Math.abs(await under() - point) < 3);
  await page.locator('.stage').focus();
  const before = await camera();
  await page.keyboard.press('+');
  await still();
  assert.ok((await camera()).s > before.s);
  await page.keyboard.press('ArrowRight');
  await still();
  await page.keyboard.press('0');
  await still();
  assert.ok(Math.abs((await camera()).s - home.s) < .01);
});

test('en el móvil se recorre con el dedo y se amplía con dos', async () => {
  const context = await app.browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
  const phone = await context.newPage();
  await phone.goto(BASE);
  await still(phone);
  const touch = await context.newCDPSession(phone);
  const send = (type, ...points) => touch.send('Input.dispatchTouchEvent', { type, touchPoints: points.map(([x, y], id) => ({ x, y, id })) });
  const from = await camera(phone);
  await send('touchStart', [150, 350]);
  for (let i = 1; i <= 6; i++) await send('touchMove', [150 + i * 20, 350]);
  await send('touchEnd');
  await phone.waitForTimeout(200); // El navegador reparte los movimientos en el siguiente fotograma.
  assert.equal(await sheet(phone).isVisible(), false, 'arrastrar desde un rótulo no lo abre');
  const dragged = await camera(phone);
  assert.ok(dragged.x > from.x + 80, `${from.x} → ${dragged.x}`);
  await send('touchStart', [150, 350], [250, 350]);
  for (let i = 1; i <= 6; i++) await send('touchMove', [150 - i * 12, 350], [250 + i * 12, 350]);
  await send('touchEnd');
  await phone.waitForTimeout(200); // El navegador reparte los movimientos en el siguiente fotograma.
  const pinched = await camera(phone);
  assert.ok(pinched.s > from.s * 1.8, `${from.s} → ${pinched.s}`);
  // La ficha sube desde abajo y la pista queda a la vista encima.
  await sport('Vóley playa', phone).click();
  await sheet(phone).getByRole('heading', { name: 'Pistas de vóley playa' }).waitFor();
  await still(phone);
  const box = await sheet(phone).boundingBox(), view = await camera(phone), y = view.y + .69 * 988 * view.s;
  assert.ok(box.width === 390 && y > 0 && y < box.y, `y ${y}, ficha ${box.y}`);
  await context.close();
});

test('la luz se elige, pasa por el atardecer y se recuerda en ese navegador', async () => {
  await page.goto(BASE);
  await still();
  await button('Día').click();
  await page.locator('.stage[data-light="dia"]').waitFor();
  await page.evaluate(() => {
    window.seen = [];
    const dusk = document.querySelectorAll('.photos > .layer')[1];
    new MutationObserver(() => { if (dusk.childElementCount) window.seen.push(Number(dusk.style.opacity)); }).observe(dusk, { attributes: true });
  });
  await button('Noche').click();
  await page.locator('.stage[data-light="noche"]').waitFor();
  const seen = await page.evaluate(() => window.seen);
  assert.ok(seen.some((o) => o > .2 && o < .8) && seen.includes(1), 'el atardecer aparece poco a poco entre el día y la noche');
  await page.reload();
  await page.locator('.stage[data-light="noche"]').waitFor();
  assert.equal(await button('Noche').getAttribute('aria-pressed'), 'true');
  await button('Automático').click();
  await page.locator(`.stage[data-light="${lightAt(new Date())}"]`).waitFor();
  assert.equal(await page.evaluate(() => localStorage.getItem('eventflow:luz')), null);
});

test('con «reducir movimiento», la cámara y la luz cambian al momento', async () => {
  const context = await app.browser.newContext({ reducedMotion: 'reduce', viewport: { width: 1280, height: 900 } });
  const calm = await context.newPage();
  await calm.goto(BASE);
  await still(calm);
  const from = await camera(calm);
  await calm.evaluate(() => { window.steps = 0; new MutationObserver((all) => { window.steps += all.length; }).observe(document.querySelector('.world'), { attributes: true, attributeFilter: ['style'] }); });
  await sport('Pádel', calm).click();
  await sheet(calm).getByRole('heading', { name: 'Pistas de pádel' }).waitFor();
  assert.ok((await camera(calm)).s > from.s * 1.5);
  assert.ok(await calm.evaluate(() => window.steps) < 12);
  await context.close();
});

test('instalaciones muy juntas: un solo marcador que las enseña, y otro deporte aparece sin programar nada', async () => {
  const extra = [await addPlace('Tenis 1', SANSE, 'Baloncesto', [.44, .8, .44, .8, .3]), await addPlace('Tenis 2', SANSE, 'Baloncesto', [.445, .8, .445, .8, .3])];
  await page.goto(BASE);
  await still();
  await sport('Baloncesto').waitFor(); // Tiene su filtro.
  await page.getByRole('button', { name: '2 instalaciones' }).click();
  await sheet().getByRole('heading', { name: '2 instalaciones juntas' }).waitFor();
  await still();
  await shot('i5-juntas-1280');
  await sheet().getByRole('link', { name: /Tenis 2/ }).click();
  await sheet().getByRole('heading', { name: 'Tenis 2' }).waitFor();
  await sheet().getByText('Todavía no hay actividades programadas').waitFor();
  await query('delete from public.places where id = any($1)', [extra]);
});

test('sin JavaScript: las fichas, los filtros y la lista funcionan con enlaces', async () => {
  const context = await app.browser.newContext({ javaScriptEnabled: false, viewport: { width: 1280, height: 900 } });
  const plain = await context.newPage();
  await plain.goto(BASE);
  const pin = await plain.locator(`#pin-${ids.padel}`).boundingBox();
  assert.ok(pin.x > 300 && pin.x < 900 && pin.y > 100, 'los marcadores están sobre la foto');
  if (process.env.SCREENSHOT_DIR) await plain.screenshot({ path: `${process.env.SCREENSHOT_DIR}/i5-sin-js.png` });
  await plain.locator(`#pin-${ids.padel}`).click();
  await sheet(plain).getByRole('heading', { name: 'Pistas de pádel' }).waitFor();
  await sheet(plain).getByRole('button', { name: 'Cerrar' }).click();
  await plain.getByLabel('Centro').selectOption('Alcobendas');
  await plain.getByRole('button', { name: 'Ver', exact: true }).click();
  await plain.locator('.map-next').getByText('Fútbol 7 abierto').waitFor();
  await link('Lista', plain).click();
  await plain.goto(`${BASE}/?vista=lista`);
  for (const name of ['Pistas de pádel', 'Campo de fútbol 7', 'Pistas de vóley playa']) await plain.locator('#instalaciones').getByRole('heading', { name }).waitFor();
  assert.ok(!(await plain.content()).includes('Motivo interno'));
  await context.close();
});

test('cabe en móvil, tableta y ordenador, con la ficha abierta y cerrada', async () => {
  const wide = [];
  for (const [width, height] of [[360, 600], [360, 740], [390, 844], [844, 390], [820, 1180], [1024, 768], [1440, 900], [1920, 1080]]) {
    await sized(width, height, async () => {
      for (const [name, path] of [['mapa', '/'], ['ficha', `/?instalacion=${ids.voley}`]]) {
        await page.goto(BASE + path);
        await still();
        await shot(`i5-${name}-${width}`);
        const out = await page.evaluate(() => {
          const visible = [...document.querySelectorAll('.immersive :is(h1, select, .map-next, .map-lights, .map-tools, .map-zoom, .map-sheet)')].filter((e) => e.checkVisibility({ visibilityProperty: true, opacityProperty: true }));
          const boxes = visible.map((e) => [e.className || e.tagName, e.getBoundingClientRect()]);
          const off = boxes.filter(([, b]) => b.left < -1 || b.right > innerWidth + 1 || b.bottom > innerHeight + 1 || b.top < 0).map(([n]) => `${n} se sale`);
          const parts = boxes.filter(([n]) => ['map-next', 'map-lights', 'view-switch', 'map-zoom', 'SELECT'].includes(n));
          const hit = parts.flatMap(([a, x], i) => parts.slice(i + 1).filter(([, y]) => x.left < y.right && y.left < x.right && x.top < y.bottom && y.top < x.bottom).map(([b]) => `${a} pisa ${b}`));
          return [...off, ...hit, ...(document.documentElement.scrollWidth > innerWidth ? ['se desborda'] : [])];
        });
        if (out.length) wide.push(`${width} ${name}: ${out.join(', ')}`);
      }
    });
  }
  assert.deepEqual(wide, []);
  await app.fits('i5-lista', `${BASE}/?vista=lista`);
});

test('el navegador no ha registrado errores', () => assert.deepEqual(app.browserErrors, []));
