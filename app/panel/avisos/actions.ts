'use server';

import { revalidatePath } from 'next/cache';
import { requireOrganizer } from '@/lib/auth';
import { asUser } from '@/lib/db';
import { isUuid } from '@/lib/events';
import { mailSoon, sendPending } from '@/lib/mail';
import { INSERTS, ORIGINAL, type EditableKind, type MailText } from '@/lib/mail-templates';

export type NoticeState = { ok?: string; message?: string; errors?: Partial<Record<keyof MailText, string>> };

// La base de datos comprueba quién lo pide y a cuántas personas afecta.
const ERRORS: Record<string, string> = {
  NOT_AUTHORIZED: 'No tienes permiso para hacer este cambio.',
  INVALID_DATA: 'Revisa los datos.',
  EMAIL_NOT_FOUND: 'Este correo ya no está pendiente. Recarga la página.',
  EVENT_NOT_UPCOMING: 'Solo se puede escribir antes de que empiece una actividad publicada.',
  EVENT_NOT_OPEN: 'Ya no se puede anunciar: está completa o el plazo ha terminado.',
  ALREADY_ANNOUNCED: 'Este aviso ya se envió. Cada uno se puede enviar una vez por actividad.',
  AUDIENCE_CHANGED: 'Ha cambiado el número de personas. Recarga la página y revísalo antes de enviar.',
};

async function run(sql: string, params: unknown[], ok: string): Promise<NoticeState> {
  const organizer = await requireOrganizer();
  try {
    await asUser(organizer.id, (c) => c.query(sql, params));
  } catch (error) {
    const { message = '' } = error as { message?: string };
    if (!Object.hasOwn(ERRORS, message)) {
      console.error('Error en los avisos:', message);
      return { message: 'No se ha podido completar. Inténtalo de nuevo.' };
    }
    return { message: ERRORS[message] };
  }
  revalidatePath('/panel', 'layout');
  return { ok };
}

export async function retryNotice(id: number): Promise<NoticeState> {
  if (!Number.isSafeInteger(id)) return { message: ERRORS.EMAIL_NOT_FOUND };
  const state = await run('select public.retry_email($1)', [id], 'Lo hemos vuelto a intentar.');
  if (state.ok) await sendPending();
  return state;
}

const isTime = (time: unknown) => typeof time === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(time);

export async function saveReminders(enabled: boolean, time: string): Promise<NoticeState> {
  if (typeof enabled !== 'boolean' || !isTime(time)) return { message: 'Elige una hora.' };
  const state = await run('select public.save_reminder_settings($1, $2::time)', [enabled, time], enabled ? 'Recordatorios guardados.' : 'Recordatorios quitados.');
  if (state.ok) mailSoon();
  return state;
}

export async function saveReviews(enabled: boolean, time: string): Promise<NoticeState> {
  if (typeof enabled !== 'boolean' || !isTime(time)) return { message: 'Elige una hora.' };
  const state = await run('select public.save_review_settings($1, $2::time)', [enabled, time], enabled ? 'Petición de opinión guardada.' : 'Ya no se pide opinión.');
  if (state.ok) mailSoon();
  return state;
}

const LIMITS = { subject: 150, title: 80, body: 1000 };

/** Sin texto, vuelve al original. */
export async function saveText(kind: EditableKind, text: MailText | null): Promise<NoticeState> {
  if (!Object.hasOwn(ORIGINAL, kind)) return { message: ERRORS.INVALID_DATA };
  if (text === null) return run('select public.save_mail_text($1, null, null, null)', [kind], 'Vuelve a tener el texto original.');
  const errors: NonNullable<NoticeState['errors']> = {};
  const clean = {} as MailText;
  for (const field of ['subject', 'title', 'body'] as const) {
    clean[field] = String(text[field] ?? '').replace(/\r\n/g, '\n').trim();
    const unknown = clean[field].match(/\{([^{}]*)\}/g)?.find((x) => !Object.hasOwn(INSERTS, x.slice(1, -1)));
    if (!clean[field] && (field === 'body' || ORIGINAL[kind][field])) errors[field] = 'No puede quedar vacío.';
    else if (clean[field].length > LIMITS[field]) errors[field] = `Usa como máximo ${LIMITS[field]} letras.`;
    else if (unknown) errors[field] = `${unknown} no se puede usar. Prueba con {nombre}, {actividad} o {centro}.`;
  }
  if (Object.keys(errors).length) return { errors };
  return run('select public.save_mail_text($1, $2, $3, $4)', [kind, clean.subject, clean.title, clean.body], 'Texto guardado. Se usa desde el próximo correo.');
}

export async function sendMessage(eventId: string, audience: string, subject: string, body: string, expected: number): Promise<NoticeState> {
  if (!isUuid(eventId) || typeof subject !== 'string' || typeof body !== 'string' || !Number.isInteger(expected)) return { message: ERRORS.INVALID_DATA };
  if (!subject.trim() || !body.trim()) return { message: 'Escribe el asunto y el mensaje.' };
  if (subject.length > 150 || body.length > 1000) return { message: 'El mensaje es demasiado largo.' };
  const state = await run('select public.send_event_message($1, $2, $3, $4, $5)', [eventId, audience, subject, body, expected], 'Mensaje preparado.');
  if (state.ok) mailSoon();
  return state;
}

export async function announce(eventId: string, kind: string, body: string, expected: number): Promise<NoticeState> {
  if (!isUuid(eventId) || typeof body !== 'string' || !Number.isInteger(expected)) return { message: ERRORS.INVALID_DATA };
  if (body.length > 1000) return { message: 'El mensaje es demasiado largo.' };
  const state = await run('select public.announce_event($1, $2, $3, $4)', [eventId, kind, body, expected], 'Aviso preparado.');
  if (state.ok) mailSoon();
  return state;
}
