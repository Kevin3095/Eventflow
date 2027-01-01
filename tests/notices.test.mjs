// Avisos en un navegador real: recordatorios, textos, mensajes, cancelación y anuncios a quien los pide.
// Los correos los recibe un servidor de mentira en este mismo ordenador.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { registerHooks } from 'node:module';
import { saveOrganizer } from '../scripts/local-postgres.mjs';
import { hashPassword } from '../lib/password.mjs';
import { startApp } from './app-harness.mjs';

// La aplicación importa sin extensión; Node la necesita.
registerHooks({ resolve: (name, context, next) => next(/^\.\/[\w-]+$/.test(name) && context.parentURL?.includes('/lib/') ? name + '.ts' : name, context) });
const { ORIGINAL, renderMail, SAMPLE } = await import('../lib/mail-templates.ts');

const SANSE = '00000000-0000-4000-8000-000000000001';
const ALCO = '00000000-0000-4000-8000-000000000002';
const inbox = [];
let app, BASE, admin, page, see, button, server, ids, down = false;

let failed;
const step = (name, fn) => test(name, async () => {
  if (failed) throw new Error(`No se ha probado: antes falló «${failed}».`);
  try { await fn(); } catch (error) { failed = name; throw error; }
});
const query = async (sql, params) => (await admin.query(sql, params)).rows;
const dialog = () => page.getByRole('dialog');
const link = (name) => page.getByRole('link', { name, exact: true });
/** Espera a que lleguen `count` correos y los saca del buzón. */
async function received(count) {
  for (let i = 0; inbox.length < count && i < 100; i++) await new Promise((r) => setTimeout(r, 100));
  assert.equal(inbox.length, count, inbox.map((m) => `${m.subject} → ${m.to[0].email}`).join('\n'));
  return inbox.splice(0).sort((a, b) => a.to[0].email.localeCompare(b.to[0].email));
}
const linkIn = (mail, path) => mail.textContent.match(new RegExp(`http://localhost:4005${path}[^\\s]*`))[0];

async function add(name, { center = SANSE, capacity = 10, days = 10, by = null } = {}) {
  return (await query(`insert into public.events (center_id, name, category, location, contact, what_to_bring, created_by, starts_at, ends_at, registration_deadline, capacity, status)
    select $1, $2, 'deporte', 'Pista ficticia', 'eventos@example.com', E'agua\\nropa de abrigo', $5, d, d + interval '2 hours', d - interval '1 hour', $3, 'published'
    from (select ((now() at time zone 'Europe/Madrid')::date + $4::int + time '18:30') at time zone 'Europe/Madrid' as d) x returning id`, [center, name, capacity, days, by]))[0].id;
}
const join = (id, who, status = 'active') => query(`insert into public.registrations (event_id, work_center_id, full_name, email, status, waitlisted, created_at)
  values ($1, $2, $3, $4, $5, $5 = 'waiting', now() - interval '3 days')`, [id, SANSE, `Persona ${who}`, `${who}@example.com`, status]);
async function login(target, email, password) {
  await target.goto(`${BASE}/login`);
  await target.getByLabel('Correo electrónico').fill(email);
  await target.getByLabel('Contraseña').fill(password);
  await target.getByRole('button', { name: 'Entrar', exact: true }).click();
  await target.waitForURL(`${BASE}/panel`);
}

test('cada correo se escribe con los datos del momento y no deja colar contenido ajeno', () => {
  const mail = (data) => renderMail({ ...SAMPLE, ...data }, 'https://web', 'https://web/enlace');
  assert.equal(mail({ kind: 'reminder' }).subject, 'Mañana: Baloncesto al aire libre');
  assert.match(mail({ kind: 'reminder' }).text, /Qué llevar: agua, ropa de abrigo/);
  assert.doesNotMatch(mail({ kind: 'reminder', whatToBring: '' }).text, /Qué llevar/);
  const custom = { subject: 'Aviso para {nombre}', title: '{centro}', body: 'Nos vemos en {actividad}.\nLlega antes.' };
  assert.match(mail({ kind: 'reminder', custom }).text, /^Centro de ejemplo\n\nHola, Persona Ficticia Uno\. Nos vemos en Baloncesto al aire libre\.\n\nLlega antes\./);
  assert.equal(mail({ kind: 'reminder', custom, today: true }).subject, 'Hoy: Baloncesto al aire libre'); // Si sale tarde, no dice «mañana».
  assert.doesNotMatch(mail({ kind: 'cancelled' }).text, /Motivo/);
  assert.match(mail({ kind: 'cancelled', body: 'Lluvia.' }).text, /Motivo: Lluvia\./);
  assert.doesNotMatch(mail({ kind: 'message', contact: '600 000 000', body: 'x' }).text, /responder/);
  assert.match(mail({ kind: 'new', fullName: '', spots: 1 }).text, /Hola\. Hay una actividad nueva en Centro de ejemplo\. Queda 1 plaza\./);
  const bad = mail({ kind: 'message', fullName: '<b>x', subject: 'a\nb', body: '<script>1</script>' });
  assert.ok(!bad.html.includes('<script>') && !bad.html.includes('<b>x'));
  assert.equal(bad.subject, 'a b');
  // Un nombre con llaves no se vuelve a sustituir.
  assert.match(mail({ kind: 'confirmed', fullName: '{actividad}', custom: { ...ORIGINAL.confirmed, body: '{nombre}' } }).text, /Hola, \{actividad\}\. \{actividad\}/);
});

before(async () => {
  server = createServer((request, response) => {
    let body = '';
    request.on('data', (chunk) => { body += chunk; });
    request.on('end', () => {
      if (!down) inbox.push(JSON.parse(body));
      response.writeHead(down ? 500 : 201, { 'content-type': 'application/json' }).end('{}');
    });
  });
  await new Promise((resolve) => server.listen(4006, '127.0.0.1', resolve));
  app = await startApp({ name: 'avisos', port: 4005, dbPort: 54972, env: {
    BREVO_API_KEY: 'x', MAIL_FROM: 'eventflow@example.com', BREVO_API_URL: 'http://127.0.0.1:4006/', SITE_URL: 'http://localhost:4005' } });
  ({ base: BASE, admin, page, see, button } = app);
  const password = await saveOrganizer(app.db, 'administracion@example.com', 'Administración Ficticia');
  ids = { basket: await add('Baloncesto de prueba', { capacity: 3 }), yoga: await add('Yoga de prueba'), dinner: await add('Cena de prueba', { center: ALCO }) };
  for (const who of ['uno', 'dos']) await join(ids.basket, who);
  await join(ids.basket, 'tres');
  await join(ids.basket, 'cuatro', 'waiting');
  await join(ids.dinner, 'cinco');
  await query('delete from private.emails');
  await login(page, 'administracion@example.com', password);
});
after(async () => { await app?.stop(); server?.close(); });

step('sin avisos todavía: la pantalla lo dice y enseña los próximos recordatorios', async () => {
  await link('Avisos').click();
  await see('Todavía no hay avisos. Aparecerán aquí cuando alguien se apunte.');
  await see('0 de 300');
  await see('Salen solos, el día antes a las 10:00.');
  assert.deepEqual((await page.locator('.rows li b').allInnerTexts()).sort(), ['Baloncesto de prueba', 'Cena de prueba', 'Iniciación al pádel']); // La última viene con los datos de ejemplo.
});

step('la administración cambia la hora del recordatorio y se ve al editar cada actividad', async () => {
  await link('Cambiar la hora').click();
  await page.getByLabel('El día antes, a las').fill('09:30');
  await page.locator('.card', { hasText: 'Recordatorio antes de la actividad' }).getByRole('button', { name: 'Guardar' }).click();
  await see('Recordatorios guardados.');
  await app.shot('avisos-recordatorios');
  await page.goto(`${BASE}/panel/eventos/${ids.yoga}`);
  await page.getByText(/^El \S+ \d+ de \S+ a las 9:30, a quienes tengan plaza\.$/).waitFor();
  await page.getByLabel('Enviar recordatorio').uncheck();
  await button('Guardar cambios').click();
  await see('Cambios guardados.');
  assert.equal((await query('select send_reminder from public.events where id = $1', [ids.yoga]))[0].send_reminder, false);
  await page.reload();
  assert.equal(await page.getByLabel('Enviar recordatorio').isChecked(), false);
  assert.equal((await query('select send_reminder from public.events where id = $1', [ids.basket]))[0].send_reminder, true);
});

step('un texto se cambia, se ve cómo queda, se usa y se puede volver al original', async () => {
  await page.goto(`${BASE}/panel/avisos?ver=textos`);
  await link('Recordatorio').click();
  await page.waitForURL(/correo=reminder/);
  const preview = page.frameLocator('.mail-preview iframe');
  await preview.getByText('Mañana tienes plan').waitFor();
  await page.getByLabel('Mensaje').fill('Llega antes a ');
  await button('Actividad').click();
  await preview.getByText('Hola, Persona Ficticia Uno. Llega antes a Baloncesto al aire libre').waitFor();
  await page.getByLabel('Asunto').fill('Mañana, {fecha}');
  await button('Guardar texto').click();
  await see('{fecha} no se puede usar. Prueba con {nombre}, {actividad} o {centro}.');
  await page.getByLabel('Asunto').fill('Mañana te esperamos, {nombre}');
  await button('Guardar texto').click();
  await see('Texto guardado. Se usa desde el próximo correo.');
  await see('Cambiado');
  await app.shot('avisos-textos');
  await link('Cambio en la actividad').click();
  await preview.getByText('Cambia la hora').waitFor();
  assert.equal(await page.getByLabel('Asunto').count(), 0); // Lo decide lo que haya cambiado.

  // Lo que ya toca sale solo, con el texto cambiado, y a quien tiene plaza.
  await query("update public.organizations set reminder_time = '00:00'");
  const soon = await add('Carrera de prueba', { days: 1 });
  await join(soon, 'seis');
  await join(soon, 'siete', 'waiting');
  await query('delete from private.emails');
  await page.goto(`${BASE}/panel/avisos?ver=recordatorios`);
  await page.locator('.card', { hasText: 'Recordatorio antes de la actividad' }).getByRole('button', { name: 'Guardar' }).click(); // Guarda la hora 00:00 y pone en marcha el envío.
  await see('Recordatorios guardados.');
  const [mail] = await received(1);
  assert.deepEqual([mail.to[0].email, mail.subject], ['seis@example.com', 'Mañana te esperamos, Persona seis']);
  assert.match(mail.textContent, /Llega antes a Carrera de prueba[\s\S]*Qué llevar: agua, ropa de abrigo/);
  assert.equal(mail.replyTo.email, 'eventos@example.com');
  assert.match(linkIn(mail, '/mi-inscripcion/'), /mi-inscripcion\/.{40}/);

  await page.goto(`${BASE}/panel/avisos?ver=textos&correo=reminder`);
  await button('Volver al original').click();
  await see('Vuelve a tener el texto original.');
  assert.equal(await page.getByLabel('Asunto').inputValue(), 'Mañana: {actividad}');
});

step('escribir a los apuntados: se revisa, se confirma y cada persona recibe el suyo', async () => {
  await page.goto(`${BASE}/panel/eventos/${ids.basket}/inscritos`);
  await page.getByRole('link', { name: 'Escribir a los apuntados' }).click();
  await see('0 de 1000 letras');
  await page.getByLabel('Asunto').fill('No hace falta balón');
  await page.getByLabel('Mensaje', { exact: true }).fill('Ya tenemos.\n¡Nos vemos!');
  await page.frameLocator('.mail-preview iframe').getByText('Ya tenemos.').waitFor();
  await button('Enviar a 3 personas').click();
  await dialog().getByText('¿Enviar a 3 personas?').waitFor();
  assert.match(await dialog().innerText(), /quedan 299 correos/);
  await app.shot('avisos-escribir');
  await button('Volver al mensaje').click();
  assert.equal(inbox.length, 0);
  assert.equal(await page.getByLabel('Asunto').inputValue(), 'No hace falta balón');
  await button('Enviar a 3 personas').click();
  await button('Sí, enviar').click();
  await see('Mensaje en camino a 3 personas');
  const mails = await received(3);
  assert.deepEqual(mails.map((m) => [m.to.length, m.to[0].email]), [[1, 'dos@example.com'], [1, 'tres@example.com'], [1, 'uno@example.com']]);
  assert.match(mails[0].textContent, /Hola, Persona dos\.\n\nYa tenemos\.\n\n¡Nos vemos!/);
  await link('Avisos').first().click();
  await see('Mensaje: No hace falta balón');
  await page.goto(`${BASE}/panel/actividad`);
  await see('Escribió a 3 personas');
});

let manage;
step('pedir avisos en la web: nada empieza hasta confirmarlo desde el correo', async () => {
  await page.goto(`${BASE}/?vista=lista`);
  await link('Quiero avisos').click();
  await page.waitForURL(`${BASE}/avisos`);
  await page.getByLabel('Correo electrónico').fill('Veinte@example.com');
  await button('Quiero avisos').click();
  await see('Elige al menos un centro.');
  await page.getByLabel('San Sebastián de los Reyes').check();
  await button('Quiero avisos').click();
  await see('Falta un paso');
  await app.shot('avisos-pedidos');
  const [mail] = await received(1);
  assert.equal(mail.subject, 'Confirma que quieres recibir avisos');
  manage = linkIn(mail, '/avisos/');
  assert.equal((await fetch(manage)).status, 200);
  assert.equal((await query('select count(*)::int as n from private.subscriber_centers where confirmed_at is not null'))[0].n, 0, 'abrir el enlace no confirma');
  await page.goto(manage);
  await see('Un último paso');
  await button('Sí, quiero avisos').click();
  await see('Listo. Te avisaremos cuando haya actividades nuevas.');
  await see('veinte@example.com');
});

step('la casilla al apuntarse es opcional y viene sin marcar', async () => {
  const signUp = async (who, ask) => {
    await page.goto(`${BASE}/eventos/${ids.yoga}`);
    const box = page.getByLabel('Avisadme de las actividades nuevas');
    assert.equal(await box.isChecked(), false);
    await page.getByLabel('Nombre y apellidos').fill(`Persona ${who}`);
    await page.getByLabel('Correo electrónico').fill(`${who}@example.com`);
    await page.getByLabel('Centro de trabajo').selectOption({ label: 'San Sebastián de los Reyes' });
    if (ask) await box.check();
    await button('Apuntarme').click();
    await see('Estás dentro');
  };
  await signUp('ocho', false);
  assert.equal(await page.getByText('Falta un paso para los avisos.').count(), 0);
  await received(1);
  await signUp('nueve', true);
  await see('Falta un paso para los avisos.');
  const mails = await received(2);
  assert.deepEqual(mails.map((m) => m.subject).sort(), ['Confirma que quieres recibir avisos', 'Tienes plaza en Yoga de prueba']);
  await page.goto(linkIn(mails.find((m) => m.subject.startsWith('Confirma')), '/avisos/'));
  await button('Sí, quiero avisos').click();
  await see('Tus avisos');
});

step('anunciar llega a quien lo pidió y no se ha apuntado, una sola vez', async () => {
  await page.goto(`${BASE}/panel/eventos/${ids.yoga}`);
  await link('Anunciar la actividad').click();
  await see('1 persona lo recibirá'); // La otra ya está apuntada.
  await page.getByLabel('Mensaje (opcional)').fill('Ven aunque no hayas probado nunca.');
  await app.shot('avisos-anunciar');
  await button('Avisar a 1 persona').click();
  await button('Sí, enviar').click();
  await see('Aviso en camino a 1 persona');
  const [mail] = await received(1);
  assert.deepEqual([mail.to, mail.subject], [[{ email: 'veinte@example.com' }], 'Nueva actividad: Yoga de prueba']);
  assert.match(mail.textContent, /Quedan 8 plazas\.\n\nVen aunque no hayas probado nunca\./);
  assert.match(mail.textContent, new RegExp(`Ver y apuntarme: http://localhost:4005/eventos/${ids.yoga}`));
  assert.match(mail.headers['List-Unsubscribe'], /^<http:\/\/localhost:4005\/avisos\//);
  manage = linkIn(mail, '/avisos/');
  await page.goto(`${BASE}/panel/eventos/${ids.yoga}/anunciar`);
  assert.ok(await page.getByRole('radio', { name: 'Nueva actividad' }).isDisabled());
  assert.ok(await page.getByRole('radio', { name: 'Quedan plazas' }).isChecked());
  await page.goto(`${BASE}/panel/eventos/${ids.dinner}/anunciar`);
  await page.getByText('Todavía nadie más ha pedido avisos de Alcobendas.').waitFor();
  await button('Copiar enlace').waitFor(); // Compartir el enlace siempre se puede.
});

step('desde cualquier aviso se cambian los centros o se dejan, también sin JavaScript', async () => {
  const context = await app.browser.newContext({ javaScriptEnabled: false });
  const plain = await context.newPage();
  await plain.goto(manage);
  await plain.getByLabel('San Sebastián de los Reyes').uncheck();
  await plain.getByRole('button', { name: 'Guardar' }).click();
  await plain.getByText('Elige al menos un centro.').waitFor();
  await plain.getByLabel('San Sebastián de los Reyes').uncheck();
  await plain.getByLabel('Alcobendas').check();
  await plain.getByRole('button', { name: 'Guardar' }).click();
  await plain.getByText('Cambios guardados.').waitFor();
  assert.deepEqual([await plain.getByLabel('Alcobendas').isChecked(), await plain.getByLabel('San Sebastián de los Reyes').isChecked()], [true, false]);
  await plain.getByRole('button', { name: 'No quiero más avisos' }).click();
  await plain.getByText('Ya no recibes avisos').waitFor();
  await plain.goto(manage);
  await plain.getByText('Este enlace ya no sirve').waitFor();
  await plain.goto(`${BASE}/avisos`);
  await plain.getByLabel('Correo electrónico').fill('veintiuno@example.com');
  await plain.getByLabel('Alcobendas').check();
  await plain.getByRole('button', { name: 'Quiero avisos' }).click();
  await plain.getByText('Falta un paso').waitFor();
  await context.close();
  assert.equal((await query("select 1 from private.subscribers where email = 'veinte@example.com'")).length, 0);
  await received(1);
});

step('un correo que falla se ve con su dirección y se puede reintentar', async () => {
  down = true;
  await query("insert into private.emails (kind, registration_id, attempts) select 'confirmed', id, 2 from public.registrations where email = 'cinco@example.com'");
  await query("insert into private.emails (kind, registration_id) select 'confirmed', id from public.registrations where email = 'uno@example.com'");
  await page.goto(`${BASE}/panel/avisos?ver=recordatorios`);
  await page.locator('.card', { hasText: 'Recordatorio antes de la actividad' }).getByRole('button', { name: 'Guardar' }).click(); // Pone en marcha el envío.
  for (let i = 0; !(await query("select 1 from private.emails m join public.registrations r on r.id = m.registration_id where r.email = 'cinco@example.com' and m.attempts = 3 and m.next_attempt_at <= now()")).length; i++) {
    assert.ok(i < 100, 'el tercer intento no ha terminado');
    await new Promise((r) => setTimeout(r, 100));
  }
  await page.goto(`${BASE}/panel/avisos`);
  await see('No ha salido el correo a cinco@example.com');
  await see('No ha salido');
  assert.equal(await page.getByText('uno@example.com').count(), 0); // Las demás direcciones no salen.
  await app.shot('avisos-enviados');
  down = false;
  await page.getByRole('button', { name: 'Reintentar el correo a cinco@example.com' }).click();
  await page.getByText('No ha salido el correo a cinco@example.com').waitFor({ state: 'detached' });
  await received(1);
  await page.getByLabel('Tipo de aviso').selectOption({ label: 'Nueva actividad' });
  await button('Filtrar').click();
  await page.waitForURL(/tipo=new/);
  await page.locator('.notices tbody tr').nth(1).waitFor({ state: 'detached' });
  assert.match(await page.locator('.notices tbody').innerText(), /Yoga de prueba[\s\S]*1 persona/); // Aunque quien lo recibió ya se dio de baja.
  await query('delete from private.emails where sent_at is null');
});

step('cada persona ve los avisos de lo que gestiona, y solo la administración cambia textos y horas', async () => {
  const add = async (email, name, role) => {
    const [{ id }] = await query('insert into accounts.users (email) values ($1) returning id', [email]);
    await query('insert into accounts.credentials (user_id, password_hash) values ($1, $2)', [id, await hashPassword('clave-de-prueba-larga')]);
    await query('insert into public.organizers (id, full_name, role, organization_id) select $1, $2, $3, id from public.organizations', [id, name, role]);
    await query('insert into public.organizer_centers (organizer_id, center_id) values ($1, $2)', [id, ALCO]);
    const other = await app.browser.newPage();
    await login(other, email, 'clave-de-prueba-larga');
    return other;
  };
  const manager = await add('responsable@example.com', 'Responsable Ficticia', 'manager');
  await manager.goto(`${BASE}/panel/avisos`);
  await manager.getByRole('heading', { name: 'Avisos', exact: true }).waitFor();
  const shown = await manager.locator('main').innerText();
  assert.match(shown, /Cena de prueba/);
  assert.doesNotMatch(shown, /Baloncesto|Yoga|Carrera/);
  assert.equal(await manager.getByRole('link', { name: 'Textos' }).count(), 0);
  assert.equal((await manager.goto(`${BASE}/panel/avisos?ver=textos`)).status(), 404);
  await manager.goto(`${BASE}/panel/avisos?ver=recordatorios`);
  assert.equal(await manager.getByRole('button', { name: 'Guardar' }).count(), 0);
  assert.equal((await manager.goto(`${BASE}/panel/eventos/${ids.yoga}/escribir`)).status(), 404);
  assert.equal((await manager.goto(`${BASE}/panel/eventos/${ids.yoga}/anunciar`)).status(), 404);
  await manager.close();
  const helper = await add('colabora@example.com', 'Colabora Ficticia', 'collaborator');
  assert.equal(await helper.getByRole('link', { name: 'Avisos' }).count(), 0);
  assert.equal((await helper.goto(`${BASE}/panel/avisos`)).status(), 404);
  await helper.goto(`${BASE}/panel/eventos/${ids.dinner}/inscritos`);
  assert.equal(await helper.getByRole('link', { name: /Escribir/ }).count(), 0);
  await helper.close();
});

step('en el móvil el correo se elige en una lista y la vista previa se ve', async () => {
  await page.setViewportSize({ width: 360, height: 740 });
  await page.goto(`${BASE}/panel/avisos?ver=textos`);
  await page.getByLabel('Correo', { exact: true }).selectOption({ label: 'Actividad cancelada' });
  await page.waitForURL(/correo=cancelled/);
  const title = page.frameLocator('.mail-preview iframe').getByRole('heading', { name: 'Actividad cancelada' });
  // Primero se baja hasta la vista previa: el navegador no dibuja un marco que está fuera de la pantalla.
  await page.locator('.mail-preview iframe').scrollIntoViewIfNeeded();
  await title.waitFor();
  if (process.env.SCREENSHOT_DIR) await page.screenshot({ caret: 'initial', path: `${process.env.SCREENSHOT_DIR}/avisos-movil-previa.png` });
  await page.setViewportSize({ width: 1280, height: 900 });
});

step('las pantallas nuevas caben en móvil, tableta y portátil', async () => {
  await app.fits('avisos', `${BASE}/panel/avisos`);
  await app.fits('recordatorios', `${BASE}/panel/avisos?ver=recordatorios`);
  await app.fits('textos', `${BASE}/panel/avisos?ver=textos&correo=reminder`);
  await app.fits('escribir', `${BASE}/panel/eventos/${ids.basket}/escribir`);
  await app.fits('anunciar', `${BASE}/panel/eventos/${ids.yoga}/anunciar`);
  await app.fits('pedir-avisos', `${BASE}/avisos`);
  await app.fits('portada-avisos', BASE);
});

step('cancelar pide confirmación, admite un motivo y avisa a todas las personas', async () => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${BASE}/panel/eventos/${ids.basket}`);
  await button('Cancelar evento').click();
  await dialog().getByText('¿Cancelar «Baloncesto de prueba»?').waitFor();
  assert.match(await dialog().innerText(), /4 personas recibirán un correo, también en la lista de espera/);
  await page.getByLabel('Motivo (opcional)').fill('Se espera lluvia.');
  if (process.env.SCREENSHOT_DIR) await page.screenshot({ caret: 'initial', path: `${process.env.SCREENSHOT_DIR}/avisos-cancelar.png` });
  await button('No cancelar').click();
  assert.equal((await query('select status from public.events where id = $1', [ids.basket]))[0].status, 'published');
  await button('Cancelar evento').click();
  await button('Cancelar y avisar').click();
  await see('Este evento está cancelado y ya no se puede modificar. Motivo: Se espera lluvia.');
  const mails = await received(4);
  assert.equal(mails[0].subject, 'Cancelada: Baloncesto de prueba');
  assert.match(mails[0].textContent, /Motivo: Se espera lluvia\./);
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto(`${BASE}/panel/eventos/${ids.basket}/escribir`);
  await see('La actividad está cancelada: ya no se puede escribir a quienes se apuntaron.');
});

test('ninguna página ha dado errores', () => {
  assert.deepEqual(app.browserErrors.filter((e) => !e.includes('404')), []);
});
