// Envío de los correos pendientes. La base de datos decide cuáles tocan; aquí se escriben y se entregan.
import { mkdir, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { after } from 'next/server';
import { getPool } from './db';
import { isEmail } from './event-options';
import { renderMail, type MailData } from './mail-templates';
import { ownUrl } from './own-registration';
import { publishedUrl } from './site';
import { digest, newToken } from './token';

/** Correos al día que admite el plan gratuito de Brevo. */
export const MAIL_LIMIT = Number(process.env.MAIL_DAILY_LIMIT ?? 300);

/**
 * `real`: se envían con Brevo. `folder`: se guardan como archivos en este ordenador, para verlos sin
 * escribir a nadie. `off`: no hay correo.
 */
export const mailMode = (): 'real' | 'folder' | 'off' =>
  (process.env.BREVO_API_KEY && process.env.MAIL_FROM ? 'real' : process.env.MAIL_DIR ? 'folder' : 'off');
export const sendsMail = () => mailMode() === 'real';

type Pending = MailData & { id: string; recipient: string; userId: string | null };
type Message = { subject: string; html: string; text: string; to: string; name: string; replyTo?: string };

async function deliver(m: Message, file: string) {
  if (mailMode() === 'folder') {
    const dir = resolve(/* turbopackIgnore: true */ process.env.MAIL_DIR!);
    await mkdir(dir, { recursive: true });
    await writeFile(join(dir, file), m.html.replace('<body', `<!-- Para: ${m.to.replace(/--/g, '- -')} · Asunto: ${m.subject.replace(/--/g, '- -')} -->\n<body`));
    return;
  }
  const response = await fetch(process.env.BREVO_API_URL ?? 'https://api.brevo.com/v3/smtp/email', {
    method: 'POST', signal: AbortSignal.timeout(15_000),
    headers: { 'api-key': process.env.BREVO_API_KEY!, 'content-type': 'application/json', accept: 'application/json' },
    body: JSON.stringify({
      sender: { name: 'EventFlow', email: process.env.MAIL_FROM }, to: [{ email: m.to, name: m.name }],
      ...(m.replyTo && { replyTo: { email: m.replyTo } }), subject: m.subject, htmlContent: m.html, textContent: m.text,
    }),
  });
  // La respuesta puede repetir la dirección: solo interesa el código.
  if (!response.ok) throw new Error(`el servicio de correo respondió ${response.status}`);
}

async function send(m: Pending) {
  const site = publishedUrl() ?? `http://localhost:${process.env.PORT ?? 3000}`;
  // El enlace se crea ahora: en la cola no hay nada que sirva para entrar.
  const token = newToken();
  let link = '';
  if (m.userId) {
    await getPool().query(`insert into accounts.invitations (token_hash, user_id, expires_at, reset)
      values ($1, $2, now() + $3::interval, $4)`, [digest(token), m.userId, m.kind === 'reset' ? '1 hour' : '7 days', m.kind === 'reset']);
    link = `${site}/entrar/${token}`;
  } else if (m.kind !== 'released') {
    await getPool().query('select private.add_email_link($1, $2)', [m.id, digest(token)]);
    link = ownUrl(site, token);
  }
  await deliver({
    ...renderMail(m, site, link), to: m.recipient, name: m.fullName, replyTo: m.contact && isEmail(m.contact) ? m.contact : undefined,
  }, `${new Date().toISOString().slice(0, 19).replace(/[T:]/g, '-')}-${m.kind}-${m.id}.html`);
}

const store = globalThis as unknown as { eventflowMail?: Promise<void> };

async function work() {
  for (;;) {
    const { rows } = await getPool().query<Pending>(
      `select id, kind, recipient, full_name as "fullName", event_name as "eventName", starts_at as "startsAt", ends_at as "endsAt",
              location, contact, place, user_id as "userId", role, centers,
              before, now_facts as "nowFacts" from private.claim_emails($1)`, [MAIL_LIMIT]);
    if (!rows.length) return;
    for (const mail of rows) {
      let sent = true;
      try {
        await send(mail);
      } catch (error) {
        sent = false;
        console.error(`Correo ${mail.id} sin enviar:`, (error as Error).message);
      }
      await getPool().query('select private.finish_email($1, $2)', [mail.id, sent]);
    }
  }
}

/** Envía lo pendiente. Si ya hay un envío en marcha, espera y mira si ha quedado algo. */
export async function sendPending(): Promise<void> {
  if (mailMode() === 'off') return;
  const previous = store.eventflowMail ?? Promise.resolve();
  const current = previous.then(work).catch((error) => console.error('Error al enviar correos:', (error as Error).message));
  store.eventflowMail = current;
  await current;
}

/** Tras una acción que puede haber dejado correos: se envían después de responder. Lo que falle lo recoge `instrumentation.ts`. */
export const mailSoon = () => after(sendPending);
