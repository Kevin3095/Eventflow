// Enlace privado, liberar la propia plaza y lista de espera, de principio a fin en un navegador real.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import sharp from 'sharp';
import { saveOrganizer } from '../scripts/local-postgres.mjs';
import { startApp } from './app-harness.mjs';

const SANSE = '00000000-0000-4000-8000-000000000001';
const EMAIL = 'administracion@example.com';
let app, BASE, admin, browser, page, button, see, shot, id, URL_EVENT, phone, cookie;
const links = {};

const query = async (sql, params) => (await admin.query(sql, params)).rows;
const status = async (who) => (await query('select status from public.registrations where event_id = $1 and email = $2 order by created_at desc limit 1', [id, `${who}@example.com`]))[0]?.status;
const has = (target, text) => target.getByText(text).first().waitFor();

// Cada paso parte de cómo quedó la lista en el anterior: si uno falla, los siguientes no esperan en balde.
let failed;
const step = (name, fn) => test(name, async () => {
  if (failed) throw new Error(`No se ha probado: antes falló «${failed}».`);
  try { await fn(); } catch (error) { failed = name; throw error; }
});

/** Rellena el formulario de la actividad y devuelve el enlace privado que recibe la persona. */
async function signUp(target, who, name = `Persona ${who}`, submit = /^(Apuntarme|Entrar en la lista)$/) {
  await target.goto(URL_EVENT);
  await target.getByLabel('Nombre y apellidos').fill(name);
  await target.getByLabel('Correo electrónico').fill(`${who}@example.com`);
  await target.getByLabel('Centro de trabajo').selectOption({ label: 'Alcobendas' });
  await target.getByRole('button', { name: submit }).click();
  links[who] = await target.getByRole('link', { name: 'Abrir mi página privada' }).getAttribute('href');
  return links[who];
}

before(async () => {
  app = await startApp({ name: 'espera', port: 3993, dbPort: 54994 });
  ({ base: BASE, admin, browser, page, button, see, shot } = app);
  const password = await saveOrganizer(app.db, EMAIL, 'Administración Ficticia');
  await page.goto(`${BASE}/login`);
  await page.getByLabel('Correo electrónico').fill(EMAIL);
  await page.getByLabel('Contraseña').fill(password);
  await button('Entrar').click();
  await page.waitForURL(/\/panel/);
  cookie = (await page.context().cookies()).map((c) => `${c.name}=${c.value}`).join('; ');
  const picture = process.env.PHOTO_SAMPLE ? await readFile(process.env.PHOTO_SAMPLE)
    : await sharp({ create: { width: 1600, height: 1000, channels: 3, background: '#2a9d8f' } }).jpeg().toBuffer();
  const photo = await (await fetch(`${BASE}/panel/fotos`, { method: 'POST', body: picture, headers: { cookie, origin: BASE } })).json();
  [{ id }] = await query(`insert into public.events (center_id, name, category, location, contact, starts_at, ends_at, registration_deadline, capacity, status, photo_id, photo_alt)
    values ($1, 'Torneo por parejas', 'deporte', 'Pabellón municipal', 'eventos@example.com', now() + interval '9 days', now() + interval '9 days 2 hours', now() + interval '7 days', 2, 'published', $2, 'Una pista')
    returning id`, [SANSE, photo.id]);
  URL_EVENT = `${BASE}/eventos/${id}`;
  await query(`select public.register_for_event($1, 'Persona Cero', 'cero@example.com', $2)`, [id, SANSE]);

  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, timezoneId: 'America/New_York', permissions: ['clipboard-read', 'clipboard-write'] });
  phone = await context.newPage();
  phone.setDefaultTimeout(20_000);
  phone.on('pageerror', (e) => app.browserErrors.push(`${phone.url()} ${e.stack}`));
  phone.on('console', (m) => { if (m.type() === 'error') app.browserErrors.push(`${phone.url()} ${m.text()}`); });
});
after(() => app?.stop());

const phoneShot = async (file) => {
  if (!process.env.SCREENSHOT_DIR) return;
  await phone.waitForTimeout(800);
  await phone.screenshot({ path: `${process.env.SCREENSHOT_DIR}/${file}.png`, fullPage: true });
};

step('quien se apunta recibe un enlace privado que se puede copiar', async () => {
  const url = await signUp(phone, 'uno');
  await has(phone, 'Estás dentro');
  await phoneShot('espera-dentro');
  assert.match(url, new RegExp(`^${BASE}/mi-inscripcion/[\\w-]{43}$`));
  await phone.getByRole('button', { name: 'Copiar' }).click();
  await phone.getByRole('button', { name: 'Copiado' }).waitFor();
  assert.equal(await phone.evaluate(() => navigator.clipboard.readText()), url);
  const [{ link_hash }] = await query(`select link_hash from public.registrations where email = 'uno@example.com' and event_id = $1`, [id]);
  assert.match(link_hash, /^[0-9a-f]{64}$/);
  assert.ok(!url.includes(link_hash));
});

step('con la actividad completa se entra en la lista y se ve el puesto, sin decir quién espera', async () => {
  await phone.goto(URL_EVENT);
  await has(phone, 'Cómo funciona la lista de espera');
  await has(phone, 'Ahora serías la 1.ª persona.');
  await signUp(phone, 'dos');
  await phone.getByRole('heading', { name: /^Tu puesto en la lista\s*: 1$/ }).waitFor();
  await has(phone, 'Eres la siguiente persona.');
  await signUp(phone, 'tres');
  await phone.getByRole('heading', { name: /^Tu puesto en la lista\s*: 2$/ }).waitFor();
  await has(phone, 'Hay 1 persona delante.');
  await phoneShot('espera-puesto');
  await signUp(phone, 'cuatro');

  await phone.goto(URL_EVENT);
  await has(phone, '2 de 2 · 3 personas esperan');
  await phoneShot('espera-completa-390');
  // El recuadro oculta lo que sobresale: hay que mirar dentro.
  assert.ok(await phone.locator('.signup').evaluate((e) => e.scrollWidth <= e.clientWidth), 'el recuadro de inscripción corta su contenido');
  await phone.getByLabel('Nombre y apellidos').fill('Otra vez');
  await phone.getByLabel('Correo electrónico').fill('DOS@example.com');
  await phone.getByLabel('Centro de trabajo').selectOption({ label: 'Alcobendas' });
  await phone.getByRole('button', { name: 'Entrar en la lista' }).click();
  await has(phone, 'Este correo ya está en la lista de espera.');
  const html = await (await fetch(URL_EVENT)).text();
  for (const secret of ['Persona dos', 'dos@example.com', 'uno@example.com']) assert.ok(!html.includes(secret), secret);
});

step('abrir el enlace no cambia nada y no se indexa', async () => {
  const before = await query('select * from public.registrations order by id');
  const response = await fetch(links.uno);
  const html = await response.text();
  assert.equal(response.status, 200);
  assert.match(html, /<meta name="robots" content="noindex, nofollow"/);
  assert.match(html, /<meta name="referrer" content="same-origin"/);
  assert.ok(!/<title>[^<]*Persona/.test(html));
  await (await fetch(`${links.uno}?liberar=1`)).text();
  assert.deepEqual(await query('select * from public.registrations order by id'), before);
  assert.match(await (await fetch(`${BASE}/mi-inscripcion/inventado`)).text(), /Este enlace ya no sirve/);
});

step('liberar pide confirmación, y la plaza pasa a la primera persona, que lo ve en su mismo enlace', async () => {
  // Dos tiene abierta su página de espera desde antes.
  const stale = await phone.context().newPage();
  await stale.goto(links.dos);
  await stale.getByRole('button', { name: 'Salir de la lista' }).click();

  await phone.goto(links.uno);
  await phone.getByRole('heading', { name: 'Tienes plaza', exact: true }).waitFor();
  await phoneShot('espera-mia-390');
  await phone.getByRole('button', { name: 'Liberar mi plaza' }).click();
  const dialog = phone.getByRole('dialog', { name: '¿Liberar tu plaza?' });
  await dialog.getByText('Hay 3 personas esperando: la plaza será de la primera y no podrás recuperarla.').waitFor();
  await phoneShot('espera-confirmar');
  await dialog.getByRole('button', { name: 'No, me la quedo' }).click();
  assert.equal(await status('uno'), 'active');
  await phone.getByRole('button', { name: 'Liberar mi plaza' }).click();
  await dialog.getByRole('button', { name: 'Sí, liberar mi plaza' }).click();
  await phone.getByRole('heading', { name: 'Plaza liberada' }).waitFor();
  assert.equal(await phone.evaluate(() => document.activeElement?.tagName), 'H1');
  await phone.getByRole('link', { name: 'Entrar en la lista de espera' }).waitFor();
  await phoneShot('espera-liberada');
  assert.deepEqual([await status('uno'), await status('dos'), await status('tres')], ['cancelled', 'active', 'waiting']);

  // Pulsar «Salir de la lista» en la página antigua no le quita la plaza que acaba de conseguir.
  await stale.getByRole('button', { name: 'Sí, salir de la lista' }).click();
  await stale.getByRole('heading', { name: 'Ya tienes plaza' }).waitFor();
  assert.equal(await status('dos'), 'active');
  assert.equal(await stale.getByRole('dialog').count(), 0);
  await stale.close();
  await phone.goto(links.dos);
  await has(phone, 'Se ha liberado una y te tocaba a ti.');
  await phoneShot('espera-conseguida');
  await phone.goto(links.tres);
  await has(phone, 'Eres la siguiente persona.');
  await phoneShot('espera-mi-puesto-390');
});

step('el panel dice a quién hay que avisar hasta que se marca', async () => {
  await page.goto(`${BASE}/panel`);
  await see('Persona dos tiene plaza y aún no lo sabe');
  await shot('espera-inicio');
  await page.getByRole('link', { name: /^Avisar\s*: Persona dos/ }).click();
  const call = page.getByRole('region', { name: 'Avisar a Persona dos' });
  assert.match(await call.innerText(), /Hoy, \d+:\d\d: Persona uno liberó la suya\. EventFlow no envía correos, avísale tú\./);
  const mail = await call.getByRole('link', { name: 'Escribir correo a Persona dos' }).getAttribute('href');
  assert.ok(mail.startsWith('mailto:dos@example.com?subject='));
  assert.ok(!mail.includes('mi-inscripcion'));
  assert.match(decodeURIComponent(mail), /Ha quedado una plaza en Torneo por parejas y es tuya\./);
  await see('2 de 2 plazas ocupadas · 2 en espera');
  assert.equal(await button('En espera 2').getAttribute('aria-pressed'), 'true');
  assert.match(await page.getByRole('row').nth(1).innerText(), /1[\s\S]*Persona tres[\s\S]*Alcobendas/);
  assert.equal(await page.getByRole('button', { name: /^Dar plaza/ }).count(), 0);
  await shot('espera-panel');
  await button('Ya le he avisado a Persona dos').click();
  await see('Persona dos ya lo sabe.');
  assert.equal(await call.count(), 0);
  await page.goto(`${BASE}/panel`);
  await see('Inicio');
  assert.equal(await page.getByText('Persona dos tiene plaza').count(), 0);
});

step('cancelar una plaza dice a quién pasa; quitar de la lista pide confirmación', async () => {
  await page.goto(`${BASE}/panel/eventos/${id}/inscritos`);
  await button('Todas 2').click();
  await button('Ficha de Persona Cero').click();
  await button('Cancelar plaza').click();
  await page.getByRole('dialog').getByText('y pasará a Persona tres, la primera persona en espera').waitFor();
  await button('Sí, cancelar la plaza').click();
  await see('Persona tres tiene plaza y aún no lo sabe');
  await has(page, 'se canceló la plaza de Persona Cero');
  assert.equal(await status('tres'), 'active');

  await button('En espera 1').click();
  await button('Quitar a Persona cuatro').click();
  await page.getByRole('dialog', { name: '¿Quitar de la lista?' }).waitFor();
  await button('No, volver').click();
  assert.equal(await status('cuatro'), 'waiting');
  await button('Quitar a Persona cuatro').click();
  await button('Sí, quitar de la lista').click();
  await see('Persona cuatro ya no está en la lista de espera.');
  assert.equal(await button(/En espera/).count(), 0);
  await button('Canceladas 2').click(); // Quien solo esperaba no cuenta como plaza cancelada.
  await phone.goto(links.cuatro);
  await has(phone, 'Ya no estás en la lista');
  await button('Ficha de Persona uno').click();
  await has(page, 'La liberó la propia persona');
});

step('un enlace nuevo anula el anterior, también para quien se añadió a mano', async () => {
  await page.goto(`${BASE}/panel/eventos/${id}/inscritos`);
  await button('Ficha de Persona dos').click();
  await button('Crear enlace nuevo').click();
  const field = page.getByLabel('Enlace privado');
  await field.waitFor();
  await shot('espera-enlace-nuevo');
  const renewed = await field.inputValue();
  assert.notEqual(renewed, links.dos);
  assert.match(await (await fetch(links.dos)).text(), /Este enlace ya no sirve/);
  await phone.goto(renewed);
  await phone.getByRole('heading', { name: 'Ya tienes plaza' }).waitFor();
  links.dos = renewed;
});

step('sin JavaScript también se entra en la lista, se confirma y se sale', async () => {
  const context = await browser.newContext({ javaScriptEnabled: false });
  const plain = await context.newPage();
  const url = await signUp(plain, 'cinco');
  assert.equal(await plain.getByRole('button', { name: 'Copiar' }).count(), 0);
  await plain.goto(url);
  await plain.getByRole('button', { name: 'Salir de la lista' }).click();
  await plain.waitForURL(/liberar=1/);
  assert.equal(await status('cinco'), 'waiting');
  await plain.getByRole('button', { name: 'Sí, salir de la lista' }).click();
  await plain.getByText('Has salido de la lista').waitFor();
  assert.equal(await status('cinco'), 'cancelled');
  await context.close();
});

step('después del plazo la plaza no se da sola: decide quien organiza', async () => {
  await signUp(phone, 'seis');
  await signUp(phone, 'siete');
  await query(`update public.events set registration_deadline = now() - interval '1 minute' where id = $1`, [id]);
  await phone.goto(links.dos);
  await phone.getByRole('button', { name: 'Liberar mi plaza' }).click();
  await has(phone, 'quien organiza dará tu plaza');
  await phone.getByRole('button', { name: 'Sí, liberar mi plaza' }).click();
  await phone.getByRole('heading', { name: 'Plaza liberada' }).waitFor();
  assert.equal(await status('seis'), 'waiting');
  await phone.goto(links.seis);
  await has(phone, 'El plazo ha terminado: si queda alguna libre, quien organiza decide');

  await page.goto(`${BASE}/panel`);
  await see('Torneo por parejas: hay 1 plaza libre');
  await page.getByRole('link', { name: /^Dar plaza/ }).click();
  await see('Hay una plaza libre');
  await shot('espera-dar-plaza');
  await app.fits('ancho-espera-panel', page.url());
  await button('Añadir persona').click();
  await has(page, 'Quien añadas aquí ocupará la plaza antes.');
  await button('Cerrar').click();
  await button('Dar plaza a Persona siete').click();
  await see('Persona siete ya tiene plaza. Díselo si aún no lo sabe.');
  assert.deepEqual([await status('seis'), await status('siete')], ['waiting', 'active']);
  assert.equal(await page.getByRole('button', { name: /^Dar plaza/ }).count(), 0);

  const csv = await (await fetch(`${BASE}/panel/eventos/${id}/inscritos/csv`, { headers: { cookie } })).text();
  assert.match(csv, /Persona seis;seis@example\.com;Alcobendas;[^;]+;En espera;;\r/);
  assert.ok(!csv.includes('cuatro@example.com'));
  await page.goto(`${BASE}/panel/actividad`);
  for (const text of ['Dio plaza a una persona en espera', 'Quitó a una persona de la lista de espera', 'Creó un enlace privado nuevo para una persona']) await see(text);
});

step('si los correos no salen de verdad, el panel pide avisar a mano del cambio de fecha', async () => {
  const [{ day }] = await query(`select to_char(starts_at at time zone 'Europe/Madrid', 'YYYY-MM-DD') as day from public.events where id = $1`, [id]);
  await page.goto(`${BASE}/panel/calendario?vista=agenda&fecha=${day}`);
  await page.getByRole('link', { name: 'Torneo por parejas', exact: true }).click();
  await button('Cambiar fecha').click();
  await page.getByLabel('Empieza a las').fill('00:05');
  await see(/EventFlow aún no puede enviar correos: avísales tú/);
  assert.equal(await page.getByText(/Les llegará/).count(), 0);
  await button('Mover evento').waitFor();
  await button('No mover').click();
  await page.goto(`${BASE}/panel/eventos/${id}`);
  await page.getByLabel('Ubicación').fill('Otro sitio');
  await see(/no pierden* su sitio.*avisa tú del cambio/);
});

step('las pantallas nuevas caben en móvil, tableta y ordenador', async () => {
  await app.fits('ancho-mi-plaza', links.siete);
  await app.fits('ancho-mi-espera', links.seis);
  await app.fits('ancho-mi-confirmar', `${links.siete}?liberar=1`);
  await app.fits('ancho-liberada', links.uno);
  await query(`update public.events set registration_deadline = now() + interval '1 day' where id = $1`, [id]);
  await app.fits('ancho-completa', URL_EVENT);
  await page.goto(links.siete);
  await shot('espera-mia-1280');
  await page.goto(links.seis);
  await shot('espera-mi-puesto-1280');
  await page.goto(URL_EVENT);
  await shot('espera-completa-1280');
});

step('cuando empieza o se cancela, el enlace lo dice y ya no se puede liberar', async () => {
  const none = async (link, heading) => {
    await phone.goto(link);
    await phone.getByRole('heading', { name: heading }).waitFor();
    assert.equal(await phone.getByRole('button', { name: /Liberar|Salir/ }).count(), 0);
  };
  await query(`update public.events set registration_deadline = now() - interval '2 hours', starts_at = now() - interval '1 hour', ends_at = now() + interval '1 hour' where id = $1`, [id]);
  await none(links.siete, 'Tienes plaza');
  await none(links.seis, 'No has conseguido plaza');
  await query(`update public.events set status = 'cancelled' where id = $1`, [id]);
  await none(links.siete, 'Actividad cancelada');
  await none(links.seis, 'Actividad cancelada');
});

test('el navegador no ha registrado errores', () => assert.deepEqual(app.browserErrors, []));
