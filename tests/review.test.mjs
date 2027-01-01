// Revisión de todas las pantallas con la aplicación compilada, como cuando esté publicada:
// contraste real de cada texto, nombres, títulos, teclado, tamaño de lo que se pulsa, 320 px de ancho y peso de la primera visita.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import sharp from 'sharp';
import { ALCO, app, BASE, fill, ids, page, query, SANSE, send, start } from './map-fixtures.mjs';
import { saveOrganizer } from '../scripts/local-postgres.mjs';

const EMAIL = 'administracion@example.com';
let mails;
const PUBLIC = {}, PANEL = {}, OUTSIDE = {}; // OUTSIDE: sin haber entrado.

before(async () => {
  mails = await mkdtemp(join(tmpdir(), 'eventflow-revision-correos-'));
  await start({ name: 'revision', port: 4016, dbPort: 54964, production: true, env: { MAIL_DIR: mails } });
  for (const [name, sport, x, y] of [['Campo de fútbol 7', 'Fútbol', .8, .33], ['Pistas de vóley playa', 'Vóley playa', .62, .62]]) {
    const { rows: [{ id }] } = await query(`insert into public.places (center_id, name, kind, sport_id, map_x, map_y, frame_x, frame_y, frame_size)
      values ($1, $2, 'pista', (select id from public.sports where name = $3), $4, $5, $4, $5, .34) returning id`, [SANSE, name, sport, x, y]);
    ids[sport] = id;
  }
  // Una actividad de hoy y otras ya celebradas, para que Inicio y Estadísticas tengan contenido.
  const event = async (name, sport, when, people) => {
    const { rows: [{ id }] } = await query(`insert into public.events (center_id, place_id, name, category, location, contact, starts_at, ends_at, registration_deadline, capacity, status, sport_id)
      select $1, $2, $3, 'deporte', 'Aquí', 'eventos@example.com', t, t + interval '1 hour', t - interval '1 hour', 12, 'published', (select id from public.sports where name = $4)
      from (select ${when} as t) x returning id`, [SANSE, ids[sport], name, sport]);
    for (const [i, attendance] of people.entries()) await query(`insert into public.registrations (event_id, work_center_id, full_name, email, attendance, status)
      values ($1, $2, $3, $4, $5, 'active')`, [id, i % 3 ? SANSE : ALCO, `Persona Ficticia ${i + 1}`, `persona${i + 1}@example.com`, attendance]);
    return id;
  };
  ids.now = await event('Vóley playa mixto', 'Vóley playa', "now() - interval '5 minutes'", ['attended', 'attended', 'absent', 'pending', 'pending']);
  for (const [i, days] of [9, 40, 70].entries()) ids.past = await event(`Fútbol ${i + 1}`, 'Fútbol', `now() - interval '${days} days'`, ['attended', 'attended', 'attended', 'absent', ...(i ? [] : ['pending'])]);

  await page.goto(`${BASE}/?actividad=${ids.open}&paso=inscripcion`);
  await page.locator('.stage.live').waitFor();
  await fill('ana@example.com');
  await send('Confirmar mi plaza');
  ids.mine = await page.locator('.map-sheet a[href*="/mi-inscripcion/"]').first().getAttribute('href');

  const password = await saveOrganizer(app.db, EMAIL, 'Administración Ficticia');
  await page.goto(`${BASE}/login`);
  await page.getByLabel('Correo electrónico').fill(EMAIL);
  await page.getByLabel('Contraseña').fill(password);
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
  await page.waitForURL(/\/panel/);

  Object.assign(PUBLIC, {
    mapa: '/', instalacion: `/?instalacion=${ids.padel}`, actividad: `/?actividad=${ids.open}`, formulario: `/?actividad=${ids.open}&paso=inscripcion`, espera: `/?actividad=${ids.full}&paso=inscripcion`,
    fechas: `/?actividad=${ids.dates[0]}`, lista: '/?vista=lista', evento: `/eventos/${ids.open}`, completa: `/eventos/${ids.full}`, 'mi-inscripcion': new URL(ids.mine, BASE).pathname,
    'mis-actividades': '/mis-actividades', 'pedir-avisos': '/avisos', privacidad: '/privacidad', 'no-existe': '/esto-no-existe',
  });
  Object.assign(OUTSIDE, { acceso: '/login', recuperar: '/recuperar' });
  Object.assign(PANEL, {
    inicio: '/panel', calendario: '/panel/calendario', semana: '/panel/calendario?vista=semana', dia: '/panel/calendario?vista=dia', agenda: '/panel/calendario?vista=agenda', eventos: '/panel/eventos', pasados: '/panel/eventos?estado=pasados',
    crear: '/panel/eventos/nuevo', editar: `/panel/eventos/${ids.open}`, lista: `/panel/eventos/${ids.now}/inscritos`, escaner: `/panel/eventos/${ids.now}/inscritos/escanear`, opiniones: `/panel/eventos/${ids.past}/opiniones`, cartel: `/panel/eventos/${ids.open}/cartel`,
    anunciar: `/panel/eventos/${ids.open}/anunciar`, escribir: `/panel/eventos/${ids.open}/escribir`, participantes: '/panel/participantes', avisos: '/panel/avisos', recordatorios: '/panel/avisos?ver=recordatorios', textos: '/panel/avisos?ver=textos',
    estadisticas: '/panel/estadisticas', centros: '/panel/centros', instalaciones: '/panel/instalaciones', colocadas: '/panel/instalaciones?vista=mapa', ocupacion: '/panel/instalaciones?vista=ocupacion', instalacion: `/panel/instalaciones/${ids.padel}`, nueva: '/panel/instalaciones/nueva',
    deportes: '/panel/deportes', personas: '/panel/personas', actividad: '/panel/actividad', privacidad: '/panel/privacidad',
  });
});
after(async () => { await app?.stop(); await rm(mails, { recursive: true, force: true }); });

/** Una página con la sesión del panel, lista para mirar: fotos cargadas y sin nada moviéndose. */
async function view(width, height, options = {}) {
  const context = await app.browser.newContext({ viewport: { width, height }, reducedMotion: 'reduce', storageState: await page.context().storageState(), ...options });
  const target = await context.newPage();
  target.open = async (path) => {
    await target.goto(BASE + path, { waitUntil: 'load' });
    await target.waitForLoadState('networkidle').catch(() => {});
    await target.waitForFunction(() => [...document.images].every((i) => i.complete || i.loading === 'lazy'));
  };
  return target;
}

// ---- Contraste: se fotografía la pantalla sin letras y se compara cada texto con lo que tiene detrás de verdad.
const linear = (v) => { const c = v / 255; return c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4; };
const light = (r, g, b) => .2126 * linear(r) + .7152 * linear(g) + .0722 * linear(b);
async function contrast(target) {
  const texts = await target.evaluate(() => {
    const canvas = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
    const rgba = (color) => { canvas.clearRect(0, 0, 1, 1); canvas.fillStyle = color; canvas.fillRect(0, 0, 1, 1); return [...canvas.getImageData(0, 0, 1, 1).data]; };
    const hidden = [...document.querySelectorAll('body *')].filter((e) => getComputedStyle(e).clipPath === 'inset(50%)'); // Solo para lectores de pantalla.
    const found = [], walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    while (walk.nextNode()) {
      const node = walk.currentNode, el = node.parentElement;
      if (!node.data.trim() || !el.checkVisibility({ opacityProperty: true, visibilityProperty: true }) || el.closest('option, script, style, .sr-only, [aria-hidden=true], :disabled, [aria-disabled=true]')) continue;
      const range = document.createRange(); range.selectNodeContents(node);
      const css = getComputedStyle(el), size = parseFloat(css.fontSize);
      let opacity = 1; for (let e = el; e; e = e.parentElement) opacity *= Number(getComputedStyle(e).opacity);
      for (const r of range.getClientRects()) {
        // Solo lo que se ve: lo tapado por otra cosa (una barra fija, una ventana) o recortado no cuenta.
        const x = r.x + r.width / 2, y = r.y + r.height / 2;
        if (r.width < 3 || r.height < 3 || x < 0 || y < 0 || x >= innerWidth || y >= innerHeight) continue;
        const shown = [[x, r.y + 2], [x, y], [x, r.y + r.height - 2], [r.x + 2, y], [r.x + r.width - 2, y]].every((at) => { const top = document.elementFromPoint(...at); return top && (el.contains(top) || top.contains(el)); });
        if (!shown || hidden.some((h) => h.contains(el))) continue;
        found.push({ text: node.data.trim().slice(0, 40), on: `${el.tagName.toLowerCase()}.${el.className?.baseVal ?? el.className}`, color: rgba(css.color), opacity, box: [r.x, r.y, r.width, r.height], large: size >= 24 || (size >= 18.66 && Number(css.fontWeight) >= 700) });
      }
    }
    return found;
  });
  const style = await target.addStyleTag({ content: '*, *::before, *::after { color: transparent !important; -webkit-text-fill-color: transparent !important; text-shadow: none !important; text-decoration-color: transparent !important; transition: none !important; caret-color: transparent !important }' });
  const { data, info } = await sharp(await target.screenshot()).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  await style.evaluate((node) => node.remove());
  const bad = [];
  for (const t of texts) {
    const ratios = [], [x, y, w, h] = t.box;
    for (let j = Math.max(0, Math.round(y)); j < Math.min(info.height, y + h); j += 2) for (let i = Math.max(0, Math.round(x)); i < Math.min(info.width, x + w); i += 2) {
      const at = (j * info.width + i) * 3, back = [data[at], data[at + 1], data[at + 2]], alpha = (t.color[3] / 255) * t.opacity;
      const ink = light(...back.map((b, n) => t.color[n] * alpha + b * (1 - alpha))), ground = light(...back);
      ratios.push((Math.max(ink, ground) + .05) / (Math.min(ink, ground) + .05));
    }
    ratios.sort((a, b) => a - b);
    const ratio = ratios[Math.floor(ratios.length * .1)]; // Lo peor, sin contar motas sueltas de la foto.
    if (ratio < (t.large ? 3 : 4.5) - .02) bad.push(`${ratio.toFixed(2)} «${t.text}» ${t.on}`);
  }
  return [...new Set(bad)];
}

/** Recorre la página entera pantalla a pantalla. */
async function contrastOf(target) {
  const bad = new Set();
  const { tall, step } = await target.evaluate(() => ({ tall: document.documentElement.scrollHeight, step: innerHeight - 140 }));
  for (let y = 0; y === 0 || y < tall - 140; y += step) {
    await target.evaluate((top) => scrollTo({ top, behavior: 'instant' }), y);
    await target.waitForTimeout(60);
    for (const line of await contrast(target)) bad.add(line);
  }
  return [...bad];
}

// ---- Nombres, títulos y orden, según lo que el navegador da a un lector de pantalla
const NAMED = new Set(['button', 'link', 'textbox', 'searchbox', 'combobox', 'listbox', 'checkbox', 'radio', 'spinbutton', 'slider', 'image', 'img', 'dialog', 'navigation', 'table', 'tab', 'menuitem', 'Date', 'DateTime', 'InputTime']);
async function structure(target) {
  const cdp = await target.context().newCDPSession(target);
  const { nodes } = await cdp.send('Accessibility.getFullAXTree');
  await cdp.detach();
  const bad = nodes.filter((n) => !n.ignored && NAMED.has(n.role?.value) && !n.name?.value?.trim() && n.role.value !== 'table').map((n) => `sin nombre: ${n.role.value}`);
  const navs = nodes.filter((n) => !n.ignored && n.role?.value === 'navigation').map((n) => n.name?.value);
  if (new Set(navs).size < navs.length) bad.push(`dos menús con el mismo nombre: ${navs}`);
  return bad.concat(await target.evaluate(() => {
    const out = [], seen = (el) => el.checkVisibility({ visibilityProperty: true });
    const headings = [...document.querySelectorAll('h1, h2, h3, h4')].filter(seen).map((h) => [Number(h.tagName[1]), h.textContent.trim()]);
    const first = headings.filter(([n]) => n === 1);
    if (first.length !== 1) out.push(`${first.length} títulos principales: ${first.map((h) => h[1]).join(' / ')}`);
    headings.reduce((last, [n, text]) => { if (n > last + 1) out.push(`salto de título h${last} a h${n}: ${text}`); return n; }, 0);
    if (document.querySelectorAll('main').length !== 1) out.push(`${document.querySelectorAll('main').length} zonas principales`);
    if (!document.title || document.documentElement.lang !== 'es') out.push('sin título o idioma');
    const all = [...document.querySelectorAll('[id]')].map((e) => e.id), twice = all.filter((id, i) => all.indexOf(id) !== i);
    if (twice.length) out.push(`identificadores repetidos: ${twice}`);
    for (const el of document.querySelectorAll('[aria-labelledby], [aria-describedby], label[for]')) if (!el.closest('dialog:not([open])')) for (const name of ['aria-labelledby', 'aria-describedby', 'for']) {
      for (const id of (el.getAttribute(name) ?? '').split(' ').filter(Boolean)) if (!document.getElementById(id)) out.push(`${name} apunta a nada: ${id}`);
    }
    for (const el of document.querySelectorAll('[aria-hidden=true] :is(a[href], button, input, select), [aria-hidden=true]:is(a[href], button)')) if (el.tabIndex >= 0 && seen(el)) out.push(`oculto pero alcanzable: ${el.outerHTML.slice(0, 80)}`);
    // Lo que se pulsa mide al menos 24 px, salvo los enlaces dentro de una frase y las casillas con etiqueta.
    for (const el of document.querySelectorAll('a[href], button, select, input:not([type=hidden]), summary')) {
      if (!seen(el) || el.closest('.sr-only') || el.matches('.sr-only, .skip')) continue;
      const r = (el.closest('label') ?? el).getBoundingClientRect();
      if (r.width && (r.height < 23.5 || r.width < 23.5) && !(el.tagName === 'A' && getComputedStyle(el).display === 'inline')) out.push(`pequeño (${Math.round(r.width)}×${Math.round(r.height)}): ${el.tagName} ${el.textContent.trim().slice(0, 30)} .${el.className}`);
    }
    return [...new Set(out)];
  }));
}

/** Reparte las pantallas entre varias pestañas. */
async function each(screens, tabs, size, check, options) {
  if (screens === OUTSIDE) options = { storageState: undefined };
  const queue = Object.entries(screens), found = {};
  await Promise.all(Array.from({ length: tabs }, async () => {
    const target = await view(...size, options);
    for (let next; (next = queue.shift());) {
      await target.open(next[1]);
      const bad = await check(target, next[0]);
      if (bad.length) found[next[0]] = bad;
    }
    await target.context().close();
  }));
  return found;
}
const none = (found) => assert.deepEqual(found, {}, JSON.stringify(found, null, 1));

test('cada control tiene nombre, los títulos van en orden y todo se puede pulsar', async () => {
  none({ ...await each(OUTSIDE, 2, [390, 844], structure), ...await each(PUBLIC, 3, [390, 844], structure), ...await each(PANEL, 3, [1280, 900], structure) });
});

test('el texto se lee sobre lo que tiene detrás, también sobre las fotos', async () => {
  const found = {};
  for (const [name, screens] of Object.entries({ web: PUBLIC, acceso: OUTSIDE, panel: PANEL })) for (const size of [[1280, 900], [390, 844]]) {
    for (const [screen, bad] of Object.entries(await each(screens, 3, size, contrastOf))) found[`${name} · ${screen} · ${size[0]}`] = bad;
  }
  none(found);
});

test('a 320 px, lo mismo que ampliar al 400 %, nada se sale', async () => {
  none(await each({ ...Object.fromEntries(Object.entries(PUBLIC).map(([k, v]) => [`web ${k}`, v])), ...PANEL }, 3, [320, 640], (target) => target.evaluate(() => {
    const wide = document.documentElement.scrollWidth - innerWidth;
    if (wide <= 0) return [];
    return [`${wide} px de más`, ...[...document.querySelectorAll('body *')].filter((e) => e.getBoundingClientRect().right > innerWidth + 1 && e.checkVisibility()).slice(0, 4).map((e) => `${e.tagName}.${e.className}`)];
  })));
});

// ---- Teclado
/** Recorre la pantalla con el tabulador: lo enfocado se ve, no queda tapado y lleva un borde que destaca. */
async function walk(target) {
  const bad = [], said = new Set();
  for (let n = 0; n < 90; n += 1) {
    await target.keyboard.press('Tab');
    const state = await target.evaluate(async () => {
      await new Promise((done) => setTimeout(done, 30));
      const el = document.activeElement;
      if (!el || el === document.body) return null;
      const r = (el.matches('.sr-only') ? el.nextElementSibling ?? el : el).getBoundingClientRect(), name = `${el.tagName}#${el.id}.${el.className?.baseVal ?? el.className} «${(el.getAttribute('aria-label') ?? el.textContent).trim().slice(0, 30)}»`;
      // Algunos controles enseñan el borde en su etiqueta o en el botón de al lado.
      const marked = [el, el.closest('label'), el.nextElementSibling].filter(Boolean).some((e) => ['', '::after'].some((part) => { const c = getComputedStyle(e, part); return c.outlineStyle !== 'none' && parseFloat(c.outlineWidth) >= 2; }));
      const points = [[.5, .5], [.1, .5], [.9, .5], [.5, .15], [.5, .85]].map(([x, y]) => [r.x + r.width * x, r.y + r.height * y]);
      const seen = points.some(([x, y]) => { const top = document.elementFromPoint(x, y); return top && (el.contains(top) || top.contains(el) || el.nextElementSibling?.contains(top) || el.closest('label')?.contains(top)); });
      return { name, marked, seen };
    });
    if (!state) { if (n) break; continue; }
    if (said.has(`${state.name}${n}`)) continue;
    if (!state.marked) bad.push(`sin borde: ${state.name}`);
    if (!state.seen) bad.push(`tapado: ${state.name}`);
  }
  return [...new Set(bad)];
}

test('con el teclado siempre se ve dónde se está', async () => {
  const some = (screens, ...names) => Object.fromEntries(names.map((name) => [name, screens[name]]));
  const web = some(PUBLIC, 'mapa', 'lista', 'evento', 'mi-inscripcion'), panel = some(PANEL, 'inicio', 'calendario', 'lista', 'editar', 'estadisticas', 'instalacion', 'personas');
  const found = {};
  for (const [name, screens, size] of [['web', { ...web, ...some(PUBLIC, 'formulario') }, [1280, 900]], ['panel', panel, [1280, 900]], ['panel móvil', some(PANEL, 'inicio', 'lista', 'crear'), [390, 844]]]) {
    for (const [screen, bad] of Object.entries(await each(screens, 4, size, walk))) found[`${name} · ${screen}`] = bad;
  }
  none(found);
});

test('se puede saltar el menú', async () => {
  const target = await view(1280, 900);
  for (const path of ['/?vista=lista', '/panel/eventos']) {
    await target.open(path);
    await target.keyboard.press('Tab');
    assert.equal(await target.evaluate(() => document.activeElement.textContent), 'Saltar al contenido', path);
    await target.keyboard.press('Enter');
    await target.keyboard.press('Tab');
    assert.equal(await target.evaluate(() => Boolean(document.activeElement.closest('main'))), true, path);
  }
  await target.context().close();
});

test('las ventanas no empiezan en el botón que borra, y al cerrarlas se vuelve a donde se estaba', async () => {
  const target = await view(1280, 900), found = {};
  const active = () => target.evaluate(() => { const e = document.activeElement; return { text: e.textContent.trim(), danger: e.matches('.destructive'), inside: Boolean(e.closest('dialog[open]')) }; });
  for (const [path, opener, cancel] of [
    ['/panel/centros', /^Desactivar/, 'No, volver'], [`/panel/eventos/${ids.past}`, /^Archivar/, 'No, volver'], [PANEL.instalacion, /^Desactivar/, 'No, volver'], [PUBLIC['mi-inscripcion'], /^Liberar/, null], [PANEL.lista, /^Marcar que no han venido/, 'No, volver'],
  ]) for (const way of ['botón', 'Escape']) {
    await target.open(path);
    const button = target.getByRole('button', { name: opener }).or(target.getByRole('link', { name: opener })).first();
    const label = (await button.textContent()).trim();
    await button.focus();
    await target.keyboard.press('Enter');
    await target.locator('dialog[open]').waitFor();
    const at = await active();
    if (!at.inside || at.danger) found[`${path} al abrir`] = at;
    if (way === 'Escape') await target.keyboard.press('Escape');
    else await target.locator('dialog[open]').getByRole('button', { name: cancel ?? /^No/ }).click();
    await target.locator('dialog[open]').waitFor({ state: 'detached' });
    await target.waitForTimeout(50);
    const back = await active();
    if (back.text !== label) found[`${path} al cerrar con ${way}`] = back;
  }
  await target.context().close();
  none(found);
});

// ---- Las tres luces
test('los textos se leen igual de día, al atardecer y de noche', async () => {
  const found = {};
  await Promise.all(['dia', 'tarde', 'noche'].map(async (choice) => {
    const scene = Object.fromEntries(await Promise.all([390, 1280].map(async (w) => [w, await sharp(`app/images/escena/${choice}.webp`).webp().toBuffer()])));
    for (const [width, height] of [[1280, 900], [390, 844]]) {
      const target = await view(width, height);
      await target.addInitScript((value) => localStorage.setItem('eventflow:luz', value), choice);
      // Las demás pantallas usan la luz de la hora: se les da la foto que toca.
      await target.route(/_next\/image.*(dia|tarde|noche)\./, (route) => route.fulfill({ contentType: 'image/webp', body: scene[width] }));
      for (const [name, path] of [...['mapa', 'instalacion', 'formulario', 'lista'].map((n) => [n, PUBLIC[n]]), ...['inicio', 'lista'].map((n) => [`panel ${n}`, PANEL[n]])]) {
        await target.open(path);
        if (name !== 'lista' && !name.startsWith('panel')) { await target.locator('.stage.live:not([data-moving])').waitFor(); await target.waitForTimeout(300); }
        const bad = await contrast(target);
        if (bad.length) found[`${choice} · ${name} · ${width}`] = bad;
        if (process.env.SCREENSHOT_DIR) await target.screenshot({ path: `${process.env.SCREENSHOT_DIR}/i8-${choice}-${name.replace(' ', '-')}-${width}.png` });
      }
      await target.context().close();
    }
  }));
  none(found);
});

// ---- Peso y velocidad de la primera visita, como un móvil corriente con 4G
test('la primera visita pesa poco y se ve pronto', async (t) => {
  const report = {};
  for (const [name, path] of Object.entries({ mapa: PUBLIC.mapa, 'ficha de actividad': PUBLIC.actividad, lista: PUBLIC.lista, evento: PUBLIC.evento, acceso: '/login', Inicio: PANEL.inicio, calendario: PANEL.calendario, estadisticas: PANEL.estadisticas })) {
    const target = await view(390, 844, { deviceScaleFactor: 3, isMobile: true, ...(path === '/login' && { storageState: undefined }) });
    const cdp = await target.context().newCDPSession(target), kinds = {}, size = {};
    await cdp.send('Network.enable');
    await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 150, downloadThroughput: 1.6e6 / 8 * 5, uploadThroughput: 750e3 / 8 });
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
    cdp.on('Network.responseReceived', (e) => { kinds[e.requestId] = e.type; });
    cdp.on('Network.loadingFinished', (e) => { const kind = kinds[e.requestId] ?? 'Other'; size[kind] = (size[kind] ?? 0) + e.encodedDataLength; });
    await target.addInitScript(() => {
      window.marks = { shift: 0, paint: 0, what: '' };
      new PerformanceObserver((list) => { for (const e of list.getEntries()) { marks.paint = e.startTime; marks.what = e.element?.className || e.element?.tagName; } }).observe({ type: 'largest-contentful-paint', buffered: true });
      new PerformanceObserver((list) => { for (const e of list.getEntries()) if (!e.hadRecentInput) marks.shift += e.value; }).observe({ type: 'layout-shift', buffered: true });
    });
    await target.goto(BASE + path, { waitUntil: 'load' });
    await target.waitForLoadState('networkidle');
    await target.waitForTimeout(500);
    const marks = await target.evaluate(() => window.marks);
    report[name] = { KB: Math.round(Object.values(size).reduce((a, b) => a + b, 0) / 1024), ...Object.fromEntries(Object.entries(size).map(([k, v]) => [k, Math.round(v / 1024)])), segundos: +(marks.paint / 1000).toFixed(2), salto: +marks.shift.toFixed(3), what: marks.what };
    await target.context().close();
  }
  for (const [name, r] of Object.entries(report)) {
    t.diagnostic(`${name}: ${JSON.stringify(r)}`);
    assert.ok(r.KB < (/^(mapa|ficha)/.test(name) ? 1800 : 800), `${name} pesa ${r.KB} KB`); // El mapa lleva la foto completa.
    assert.ok(r.segundos < 2.5, `${name} tarda ${r.segundos} s`);
    assert.ok(r.salto < .1, `${name} se mueve al cargar: ${r.salto}`);
  }
});

test('el navegador no ha registrado errores', () => assert.deepEqual(app.browserErrors, []));
