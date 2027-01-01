'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { isEmail, type RegistrationState } from '@/lib/event-options';
import { isUuid } from '@/lib/events';
import { mailSoon, writesMail } from '@/lib/mail';
import { getOwnRegistration, isExpected, ownUrl, register, release, reviewPath } from '@/lib/own-registration';
import { allowAttempt, clientAddress } from '@/lib/rate-limit';
import { MAX_COMMENT, saveOwnReview } from '@/lib/reviews';
import { siteUrl } from '@/lib/site';
import { requestSubscription } from '@/lib/subscriptions';

const TOO_MANY = 'Demasiados intentos. Espera unos minutos y vuelve a probar.';

// Las reglas viven en la base de datos; aquí solo se traducen sus errores.
const ERRORS: Record<string, RegistrationState> = {
  INVALID_DATA: { message: 'Revisa el nombre y el correo.' },
  INVALID_CENTER: { errors: { workCenterId: 'Elige un centro de la lista.' } },
  EVENT_NOT_FOUND: { message: 'Este evento ya no está disponible.' },
  EVENT_CANCELLED: { message: 'Este evento se ha cancelado y no admite inscripciones.' },
  REGISTRATION_CLOSED: { message: 'El plazo de inscripción ha terminado.' },
  REGISTRATION_NOT_OPEN: { message: 'La inscripción aún no está abierta.' },
  ALREADY_REGISTERED: { errors: { email: 'Este correo ya está inscrito en el evento.' } },
  ALREADY_WAITING: { errors: { email: 'Este correo ya está en la lista de espera.' } },
  EVENT_FULL: { message: 'Se acaba de completar. Si quieres, entra en la lista de espera.' },
};

export async function registerForEvent(_: RegistrationState, formData: FormData): Promise<RegistrationState> {
  // Es holgado porque en un centro muchas personas comparten la misma dirección.
  if (!await allowAttempt(`inscripcion:${await clientAddress()}`, 30)) {
    return { message: TOO_MANY };
  }
  const value = (name: string) => String(formData.get(name) ?? '').trim();
  const eventId = value('eventId');
  if (!isUuid(eventId)) return ERRORS.EVENT_NOT_FOUND;
  const fullName = value('fullName');
  const email = value('email').toLowerCase();
  const workCenterId = value('workCenterId');

  const errors: NonNullable<RegistrationState['errors']> = {};
  if (!fullName) errors.fullName = 'Escribe tu nombre y apellidos.';
  else if (fullName.length > 120) errors.fullName = 'Usa como máximo 120 caracteres.';
  if (!isEmail(email)) errors.email = 'Escribe un correo válido, como nombre@ejemplo.com.';
  if (!isUuid(workCenterId)) errors.workCenterId = 'Elige tu centro de trabajo.';
  if (Object.keys(errors).length) return { errors };

  let state: RegistrationState;
  try {
    const announcements = value('announcements') === '1' && writesMail();
    const token = await register({ eventId, fullName, email, workCenterId }, value('waitlist') === '1');
    // Si esto falla, la inscripción ya está hecha y es lo que importa.
    if (announcements) await requestSubscription(email, [workCenterId]).catch((error) => console.error('Error al pedir avisos:', error.message));
    mailSoon();
    // Puede haber entrado con plaza aunque pidiera la lista: lo dice la base de datos.
    const own = await getOwnRegistration(token);
    state = { registered: { email, url: ownUrl(await siteUrl(), token), position: own?.status === 'waiting' ? own.ahead + 1 : undefined, announcements } };
  } catch (error) {
    const { message = '' } = error as { message?: string };
    if (!Object.hasOwn(ERRORS, message)) {
      // Solo el mensaje: el detalle del error podría incluir datos personales.
      console.error('Error al inscribir:', message);
      return { message: 'No se ha podido completar la inscripción. Inténtalo de nuevo.' };
    }
    state = ERRORS[message];
  }
  revalidatePath(`/eventos/${eventId}`); // Actualiza las plazas libres en la misma respuesta.
  return state;
}

const RELEASE_ERRORS: Record<string, string> = {
  REGISTRATION_NOT_FOUND: 'Este enlace ya no sirve. Recarga la página.',
  REGISTRATION_CHANGED: 'Tu situación ha cambiado mientras tanto. Recarga la página antes de decidir.',
  EVENT_CANCELLED: 'Esta actividad se ha cancelado.',
  EVENT_STARTED: 'La actividad ya ha empezado.',
};

/** Libera la plaza o sale de la lista. La autorización es el propio enlace. */
export async function releaseRegistration(_: { message?: string }, formData: FormData): Promise<{ message?: string }> {
  if (!await allowAttempt(`liberar:${await clientAddress()}`, 30)) return { message: TOO_MANY };
  const token = String(formData.get('token') ?? '');
  const expected = String(formData.get('expected') ?? '');
  if (!isExpected(expected)) return { message: RELEASE_ERRORS.REGISTRATION_CHANGED };
  let state = {};
  try {
    await release(token, expected);
    mailSoon();
  } catch (error) {
    const { message = '' } = error as { message?: string };
    if (!Object.hasOwn(RELEASE_ERRORS, message)) {
      console.error('Error al liberar una plaza:', message);
      return { message: 'No se ha podido completar. Inténtalo de nuevo.' };
    }
    state = { message: RELEASE_ERRORS[message] };
  }
  revalidatePath('/(public)/mi-inscripcion/[token]', 'page');
  return state;
}

const REVIEW_ERRORS: Record<string, string> = {
  REGISTRATION_NOT_FOUND: 'Este enlace ya no sirve. Recarga la página.',
  INVALID_DATA: 'Elige de una a cinco estrellas.',
  REVIEW_CLOSED: 'Ya no se puede dar la opinión de esta actividad.',
};

/** Guarda o cambia la opinión. La autorización es el propio enlace. */
export async function saveReview(_: { message?: string }, formData: FormData): Promise<{ message?: string }> {
  if (!await allowAttempt(`opinion:${await clientAddress()}`, 30)) return { message: TOO_MANY };
  const token = String(formData.get('token') ?? '');
  const rating = Number(formData.get('rating'));
  const comment = String(formData.get('comment') ?? '').replace(/\r\n/g, '\n').trim();
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) return { message: REVIEW_ERRORS.INVALID_DATA };
  if (comment.length > MAX_COMMENT) return { message: `Usa como máximo ${MAX_COMMENT} letras.` };
  try {
    await saveOwnReview(token, rating, comment);
  } catch (error) {
    const { message = '' } = error as { message?: string };
    if (Object.hasOwn(REVIEW_ERRORS, message)) return { message: REVIEW_ERRORS[message] };
    console.error('Error al guardar una opinión:', message);
    return { message: 'No se ha podido guardar. Inténtalo de nuevo.' };
  }
  redirect(reviewPath(token));
}
