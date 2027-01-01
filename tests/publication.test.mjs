// Correos, contraseña olvidada, privacidad y borrado de datos en un navegador real.
// Los correos los recibe un servidor de mentira en este mismo ordenador: nunca sale ninguno.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { createServer } from 'node:http';
import sharp from 'sharp';
import { saveOrganizer } from '../scripts/local-postgres.mjs';
import { startApp } from './app-harness.mjs';

const EMAIL = 'administracion@example.com';
const PASSWORD = 'una-clave-ficticia';
const SANSE = '00000000-0000-4000-8000-000000000001';
const inbox = [];
const rejected = new Set();
let app, BASE, admin, page, button, see, password, id, URL_EVENT, server;

let failed;
const step = (name, fn) => test(name, async () => {
  if (failed) throw new Error(`No se ha probado: antes falló «${failed}».`);
  try { await fn(); } catch (error) { failed = name; throw error; }
});
const query = async (sql, params) => (await admin.query(sql, params)).rows;

/** Espera un correo para esa dirección que cumpla la condición y lo retira. */
async function mailTo(who, subject) {
  const to = who.includes('@') ? who : `${who}@example.com`;
  for (let i = 0; i < 100; i++) {
    const at = inbox.findIndex((m) => m.to[0].email === to && m.subject.includes(subject));
    if (at >= 0) return inbox.splice(at, 1)[0];
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error(`No ha llegado «${subject}» a ${to}. Hay: ${inbox.map((m) => `${m.subject} → ${m.to[0].email}`).join('; ') || 'nada'}`);
}
const linkIn = (mail) => mail.textContent.match(/: (http\S+)/)[1];

async function visitor(viewport = { width: 390, height: 844 }) {
  const context = await app.browser.newContext({ viewport });
  const target = await context.newPage();
  target.setDefaultTimeout(15_000);
  target.on('pageerror', (e) => app.browserErrors.push(`${target.url()} ${e.stack}`));
  return target;
}
async function signUp(target, who) {
  await target.goto(URL_EVENT);
  await target.getByLabel('Nombre y apellidos').fill(`Persona ${who}`);
  await target.getByLabel('Correo electrónico').fill(`${who}@example.com`);
  await target.getByLabel('Centro de trabajo').selectOption({ label: 'Alcobendas' });
  await target.getByRole('button', { name: /^(Apuntarme|Entrar en la lista)$/ }).click();
  await target.getByRole('heading', { name: `Te hemos escrito a ${who}@example.com` }).waitFor();
}
async function login(target, pass) {
  await target.goto(`${BASE}/login`);
  await target.getByLabel('Correo electrónico').fill(EMAIL);
  await target.getByLabel('Contraseña').fill(pass);
  await target.getByRole('button', { name: 'Entrar', exact: true }).click();
}

before(async () => {
  server = createServer((request, response) => {
    let body = '';
    request.on('data', (chunk) => { body += chunk; });
    request.on('end', () => {
      const mail = JSON.parse(body);
      if (request.headers['api-key'] !== 'clave-de-mentira' || rejected.has(mail.to[0].email)) return response.writeHead(500).end();
      inbox.push(mail);
      response.writeHead(201, { 'content-type': 'application/json' }).end('{"messageId":"1"}');
    });
  });
  await new Promise((resolve) => server.listen(3996, '127.0.0.1', resolve));
  app = await startApp({ name: 'publicacion', port: 3995, dbPort: 54998, env: {
    BREVO_API_KEY: 'clave-de-mentira', MAIL_FROM: 'eventflow@example.com', BREVO_API_URL: 'http://127.0.0.1:3996/', SITE_URL: 'http://localhost:3995', PHOTOS_LIMIT_MB: '1',
  } });
  ({ base: BASE, admin, page, button, see } = app);
  password = await saveOrganizer(app.db, EMAIL, 'Administración Ficticia');
  [{ id }] = await query(`insert into public.events (center_id, name, category, location, contact, starts_at, ends_at, registration_deadline, capacity, status)
    values ($1, 'Torneo <b>por</b> parejas', 'deporte', 'Pabellón municipal', 'eventos@example.com', now() + interval '9 days', now() + interval '9 days 2 hours', now() + interval '7 days', 1, 'published') returning id`, [SANSE]);
  URL_EVENT = `${BASE}/eventos/${id}`;
  await login(page, password);
  await page.waitForURL(`${BASE}/panel`);
});
after(async () => { await app?.stop(); server?.close(); });

let phone;
step('al apuntarse llega un correo con un enlace propio que funciona', async () => {
  phone = await visitor();
  await signUp(phone, 'uno');
  const mail = await mailTo('uno', 'Tienes plaza');
  assert.deepEqual([mail.sender.email, mail.replyTo.email], ['eventflow@example.com', 'eventos@example.com']);
  assert.ok(!mail.htmlContent.includes('<b>por</b>') && !/<img|<script/.test(mail.htmlContent));
  const link = linkIn(mail);
  assert.match(link, new RegExp(`^${BASE}/mi-inscripcion/[\\w-]{43}$`));
  assert.notEqual(link, await phone.getByRole('link', { name: 'Abrir mi página privada' }).getAttribute('href'));
  const [{ n }] = await query('select count(*)::int as n from private.registration_links where position(link_hash in $1) > 0', [mail.htmlContent]);
  assert.equal(n, 0);
  await phone.goto(link);
  await phone.getByText('Persona uno').first().waitFor();
});

step('al liberar la plaza desde el correo, pasa a quien espera y se le escribe', async () => {
  const other = await visitor();
  await signUp(other, 'dos');
  await mailTo('dos', 'lista de espera');
  await phone.getByRole('button', { name: /Liberar mi plaza/ }).first().click();
  await phone.getByRole('button', { name: /^Sí, liberar/ }).click();
  await mailTo('uno', 'Has liberado tu plaza');
  await other.goto(linkIn(await mailTo('dos', 'Ya tienes plaza')));
  await other.getByRole('button', { name: /Liberar mi plaza/ }).first().waitFor();
  for (let i = 0; !(await query('select 1 from public.registrations where email = $1 and notified_at is not null', ['dos@example.com'])).length; i++) {
    assert.ok(i < 50, 'no consta el aviso');
    await new Promise((r) => setTimeout(r, 100));
  }
  await page.goto(`${BASE}/panel/eventos/${id}/inscritos`);
  await page.getByText('Persona dos').first().waitFor();
  assert.equal(await page.getByText('avísale tú').count(), 0);
});

step('si un correo falla, la plaza vale y se puede reintentar desde el panel', async () => {
  rejected.add('tres@example.com');
  await query('update public.events set capacity = 5 where id = $1', [id]);
  await signUp(phone, 'tres');
  for (let i = 0; !(await query("select 1 from private.emails where attempts = 1 and sent_at is null")).length; i++) {
    assert.ok(i < 100, 'no se ha intentado');
    await new Promise((r) => setTimeout(r, 100));
  }
  assert.equal((await query("select status from public.registrations where email = 'tres@example.com'"))[0].status, 'active');
  await query('update private.emails set attempts = 3, next_attempt_at = now() where sent_at is null');
  await page.goto(`${BASE}/panel/privacidad`);
  await see('No se pudo enviar a tres@example.com');
  await app.fits('publicacion-privacidad-panel', `${BASE}/panel/privacidad`);
  rejected.clear();
  await page.goto(`${BASE}/panel/privacidad`);
  await button('Reintentar el correo a tres@example.com').click();
  await mailTo('tres', 'Tienes plaza');
  await page.getByText('No se pudo enviar a tres@example.com').waitFor({ state: 'detached' });
});

let manager;
step('quien recibe acceso puede entrar desde el correo', async () => {
  await page.goto(`${BASE}/panel/personas`);
  await page.getByLabel('Nombre y apellidos').fill('Responsable Ficticia');
  await page.getByLabel('Correo electrónico').fill('responsable@example.com');
  await page.getByRole('radio', { name: 'Responsable de centro' }).check();
  await page.getByRole('checkbox', { name: 'San Sebastián de los Reyes' }).check();
  await button('Crear acceso').click();
  await page.getByText('Le hemos enviado un correo').first().waitFor();
  const link = linkIn(await mailTo('responsable', 'Te han dado acceso'));
  manager = await visitor({ width: 1280, height: 900 });
  await manager.goto(link);
  await manager.getByLabel('Elige una contraseña').fill(PASSWORD);
  await manager.getByLabel('Repite la contraseña').fill(PASSWORD);
  await manager.getByRole('button', { name: 'Guardar y entrar' }).click();
  await manager.waitForURL(`${BASE}/panel`);
  assert.equal((await manager.goto(`${BASE}/panel/privacidad`)).status(), 404);
});

step('la contraseña olvidada se cambia con un correo, sin decir si la cuenta existe', async () => {
  const guest = await visitor();
  const ask = async (email) => {
    await guest.context().clearCookies();
    await guest.goto(`${BASE}/login`);
    await guest.getByRole('link', { name: 'He olvidado mi contraseña' }).click();
    await guest.waitForURL(`${BASE}/recuperar`);
    await guest.getByLabel('Correo electrónico').fill(email);
    await guest.getByRole('button', { name: 'Enviar correo' }).click();
    await guest.getByRole('heading', { name: 'Mira tu correo' }).waitFor();
    return (await guest.getByRole('main').innerText()).replace(email, '…');
  };
  assert.equal(await ask('nadie@example.com'), await ask(EMAIL));
  const link = linkIn(await mailTo(EMAIL, 'Cambia tu contraseña'));
  assert.ok(!inbox.some((m) => m.to[0].email === 'nadie@example.com'));
  await guest.goto(link);
  await guest.getByText('Elige otra contraseña').waitFor();
  await guest.getByLabel('Elige una contraseña').fill(PASSWORD);
  await guest.getByLabel('Repite la contraseña').fill(PASSWORD);
  await guest.getByRole('button', { name: 'Guardar y entrar' }).click();
  await guest.waitForURL(`${BASE}/panel`);
  // La sesión anterior se cierra y el enlace no vale dos veces.
  await page.goto(`${BASE}/panel`);
  await page.waitForURL(`${BASE}/login`);
  await page.goto(link);
  await page.getByRole('heading', { name: 'Este enlace ya no sirve' }).waitFor();
  await login(page, PASSWORD);
  await page.waitForURL(`${BASE}/panel`);
  // Una hora después de pedirlo, caduca.
  await ask(EMAIL);
  const late = linkIn(await mailTo(EMAIL, 'Cambia tu contraseña'));
  const [{ minutes }] = await query('select round(extract(epoch from expires_at - now()) / 60)::int as minutes from accounts.invitations where reset');
  assert.ok(minutes > 55 && minutes <= 60);
  await query("update accounts.invitations set expires_at = now() - interval '1 minute' where reset");
  await guest.goto(late);
  await guest.getByRole('heading', { name: 'Este enlace ya no sirve' }).waitFor();
  // A la cuarta no se envía nada, y tampoco se dice.
  await ask(EMAIL);
  await mailTo(EMAIL, 'Cambia tu contraseña');
  await ask(EMAIL);
  await guest.waitForTimeout(1500);
  assert.ok(!inbox.some((m) => m.subject.includes('Cambia tu contraseña')));
  await app.fits('publicacion-recuperar', `${BASE}/recuperar`);
});

step('la página de privacidad dice lo que falta y se completa desde el panel', async () => {
  await app.fits('publicacion-privacidad-pendiente', `${BASE}/privacidad`);
  await page.goto(`${BASE}/?vista=lista`);
  await page.getByRole('contentinfo').getByRole('link', { name: 'Privacidad' }).click();
  await see('Organización pendiente de designar');
  await phone.goto(URL_EVENT);
  await phone.getByText('usa solo datos ficticios').waitFor();

  await query(`insert into public.events (id, center_id, name, category, location, contact, starts_at, ends_at, registration_deadline, capacity, status)
    values ('00000000-0000-4000-8000-000000000999', $1, 'Muy antigua', 'otro', 'Sala', 'x', now() - interval '20 months', now() - interval '20 months' + interval '1 hour', now() - interval '21 months', 9, 'published')`, [SANSE]);
  await query(`insert into public.registrations (event_id, work_center_id, full_name, email) values ('00000000-0000-4000-8000-000000000999', $1, 'Persona Antigua', 'antigua@example.com')`, [SANSE]);
  await page.goto(`${BASE}/panel/privacidad`);
  await see('La web sigue en modo de prueba');
  await page.getByLabel('Organización').fill('Entidad Ficticia');
  await page.getByLabel('Correo para peticiones').fill('privacidad@example.com');
  await button('Guardar').click();
  await see('Responsable guardado.');
  await see('Con este plazo, hoy se borrarían los datos de 1 persona.');
  await page.getByLabel('Datos de participantes').selectOption('24');
  await see('Con este plazo, hoy no se borrarían datos de nadie.');
  await page.getByLabel('Datos de participantes').selectOption('12');
  await see('Con este plazo, hoy se borrarían los datos de 1 persona.');
  await button('Guardar plazos').click();
  await button('No, volver').click();
  assert.equal((await query("select 1 from public.registrations where email = 'antigua@example.com'")).length, 1);
  await button('Guardar plazos').click();
  await button('Sí, guardar y borrar').click();
  await see('Plazos guardados.');
  assert.deepEqual(await query("select full_name from public.registrations where event_id = '00000000-0000-4000-8000-000000000999'"), [{ full_name: 'Datos borrados' }]);
  assert.equal(await page.getByText('La web sigue en modo de prueba').count(), 0);

  await phone.goto(URL_EVENT);
  await phone.getByText('Entidad Ficticia').first().waitFor({ state: 'attached' });
  assert.equal(await phone.getByText('usa solo datos ficticios').count(), 0);
  await app.fits('publicacion-privacidad', `${BASE}/privacidad`);
  assert.equal(await page.locator('.to-decide').count(), 0);
});

step('desde Participantes se corrigen y se borran los datos de una persona', async () => {
  await manager.goto(`${BASE}/panel/participantes`);
  await manager.getByRole('button', { name: 'Persona dos' }).click();
  await manager.getByRole('heading', { name: 'Sus actividades' }).waitFor();
  assert.equal(await manager.getByRole('button', { name: 'Borrar sus datos' }).count(), 0);

  await page.goto(`${BASE}/panel/participantes`);
  await button('Persona dos').click();
  await app.shot('publicacion-ficha');
  await button('Corregir datos').click();
  await page.getByLabel('Nombre y apellidos').fill('Nombre Corregido');
  await button('Guardar cambios').click();
  await see('Datos corregidos en todas sus inscripciones.');
  await page.getByRole('heading', { name: 'Nombre Corregido' }).waitFor();
  await button('Borrar sus datos').click();
  await page.getByText('1 actividad próxima').waitFor();
  await app.shot('publicacion-borrar');
  await button('No borrar').click();
  await button('Borrar sus datos').click();
  await button('Sí, borrar sus datos').click();
  await see('Datos borrados.');
  await page.getByText('Nombre Corregido').first().waitFor({ state: 'detached' });
  assert.equal((await query("select 1 from public.registrations where email = 'dos@example.com'")).length, 0);

  // Quien canceló no sale en la lista, pero también puede pedirlo.
  await page.getByLabel('Buscar por nombre o correo').fill('uno.no@example.com');
  await button('Borrar los datos de uno.no@example.com').click();
  await button('Sí, borrar sus datos').click();
  await see('No hay datos con este correo.');
  await button('No borrar').click();
  await query("insert into public.registrations (event_id, work_center_id, full_name, email, status, cancelled_at) values ($1, $2, 'Quien Canceló', 'cancelo@example.com', 'cancelled', now())", [id, SANSE]);
  await page.getByLabel('Buscar por nombre o correo').fill('cancelo@example.com');
  await button('Borrar los datos de cancelo@example.com').click();
  await button('Sí, borrar sus datos').click();
  await see('Datos borrados.');
  assert.equal((await query("select 1 from public.registrations where email = 'cancelo@example.com'")).length, 0);

  await page.goto(`${BASE}/panel/eventos/${id}/inscritos`);
  assert.equal(await page.getByText('borrado.invalid').count(), 0);
  const csv = await page.evaluate((path) => fetch(path).then((r) => r.text()), `/panel/eventos/${id}/inscritos/csv`);
  assert.ok(csv.includes('Datos borrados') && !csv.includes('borrado.invalid'));
  await page.goto(`${BASE}/panel/actividad`);
  for (const text of ['Borró los datos de una persona', 'Corrigió los datos de una persona', 'Cambió cuánto se guardan los datos']) await page.getByText(text).first().waitFor();
});

step('con el espacio lleno no se admiten más fotos, y la comprobación de estado responde', async () => {
  const noise = await sharp(randomBytes(900 * 900 * 3), { raw: { width: 900, height: 900, channels: 3 } }).png().toBuffer();
  const cookie = (await page.context().cookies()).map((c) => `${c.name}=${c.value}`).join('; ');
  const response = await fetch(`${BASE}/panel/fotos`, { method: 'POST', body: noise, headers: { cookie, origin: BASE } });
  assert.equal(response.status, 507);
  assert.equal((await query('select count(*)::int as n from public.photos'))[0].n, 0);
  const health = await fetch(`${BASE}/salud`);
  assert.deepEqual([health.status, await health.json()], [200, { ok: true }]);
});

step('sin errores en el navegador', () => assert.deepEqual(app.browserErrors, []));
