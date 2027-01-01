'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { isEmail, type RegistrationState } from '@/lib/event-options';
import { isUuid } from '@/lib/events';
import { mailSoon, writesMail } from '@/lib/mail';
import { getOwnRegistration, isExpected, ownUrl, register, registerForDates, release, reviewPath, saveOwnReview } from '@/lib/own-registration';
import { dayOf, getPublicEvent } from '@/lib/public-events';
import { allowAttempt, clientAddress } from '@/lib/rate-limit';
import { MAX_COMMENT } from '@/lib/reviews';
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

// Al apuntarse a varias fechas hay que decir en cuál está el problema.
const DATE_ERRORS: Record<string, (day: string) => string> = {
  EVENT_NOT_FOUND: (day) => `El ${day} ya no está disponible.`,
  EVENT_CANCELLED: (day) => `El ${day} se ha cancelado.`,
  REGISTRATION_CLOSED: (day) => `La inscripción del ${day} ha terminado.`,
  REGISTRATION_NOT_OPEN: (day) => `La inscripción del ${day} aún no está abierta.`,
  ALREADY_REGISTERED: (day) => `Este correo ya está inscrito el ${day}. Quita esa fecha.`,
  ALREADY_WAITING: (day) => `Este correo ya está en la lista de espera del ${day}. Quita esa fecha.`,
  EVENT_FULL: (day) => `El ${day} se acaba de completar. Si dejas la fecha marcada, entrarás en su lista de espera.`,
};

/** Apunta a las fechas elegidas, todas o ninguna. */
async function registerDates(person: { fullName: string; email: string; workCenterId: string }, dates: string[], waitlist: string[]): Promise<NonNullable<RegistrationState['registered']>['dates']> {
  const tokens = await registerForDates(person, dates, waitlist);
  const site = await siteUrl();
  const all = await Promise.all(tokens.map(async (token) => {
    const own = await getOwnRegistration(token);
    const event = own && await getPublicEvent(own.eventId);
    return { at: event?.startsAt.getTime() ?? 0, when: event ? dayOf(event.startsAt) : '', url: ownUrl(site, token), position: own?.status === 'waiting' ? own.ahead + 1 : undefined };
  }));
  return all.sort((a, b) => a.at - b.at).map(({ when, url, position }) => ({ when, url, position }));
}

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
  const several = value('series') === '1';
  const dates = [...new Set(formData.getAll('dates').map(String))];

  const errors: NonNullable<RegistrationState['errors']> = {};
  if (!fullName) errors.fullName = 'Escribe tu nombre y apellidos.';
  else if (fullName.length > 120) errors.fullName = 'Usa como máximo 120 caracteres.';
  if (!isEmail(email)) errors.email = 'Escribe un correo válido, como nombre@ejemplo.com.';
  if (!isUuid(workCenterId)) errors.workCenterId = 'Elige tu centro de trabajo.';
  if (several && (!dates.length || dates.length > 60 || !dates.every(isUuid))) errors.dates = 'Elige al menos una fecha.';
  if (Object.keys(errors).length) return { errors };

  let state: RegistrationState;
  try {
    const announcements = value('announcements') === '1' && writesMail();
    const chosen = several ? await registerDates({ fullName, email, workCenterId }, dates, formData.getAll('waitlistFor').map(String).filter(isUuid)) : undefined;
    const token = chosen ? '' : await register({ eventId, fullName, email, workCenterId }, value('waitlist') === '1');
    // Si esto falla, la inscripción ya está hecha y es lo que importa.
    if (announcements) await requestSubscription(email, [workCenterId]).catch((error) => console.error('Error al pedir avisos:', error.message));
    mailSoon();
    // Puede haber entrado con plaza aunque pidiera la lista: lo dice la base de datos.
    const own = chosen ? null : await getOwnRegistration(token);
    state = chosen ? { registered: { email, url: '', announcements, dates: chosen } } : { registered: { email, url: ownUrl(await siteUrl(), token), position: own?.status === 'waiting' ? own.ahead + 1 : undefined, announcements } };
  } catch (error) {
    const { message = '', detail = '' } = error as { message?: string; detail?: string };
    if (several && Object.hasOwn(DATE_ERRORS, message) && isUuid(detail)) {
      const event = await getPublicEvent(detail);
      revalidatePath(`/eventos/${eventId}`);
      return { errors: { dates: DATE_ERRORS[message](event ? dayOf(event.startsAt).toLowerCase() : 'día elegido') } };
    }
    if (!Object.hasOwn(ERRORS, message)) {
      // Solo el mensaje: el detalle del error podría incluir datos personales.
      console.error('Error al inscribir:', message);
      return { message: 'No se ha podido completar la inscripción. Inténtalo de nuevo.' };
    }
    state = ERRORS[message];
  }
  // Actualiza las plazas libres en la misma respuesta, en la página de la actividad y en el mapa.
  revalidatePath(`/eventos/${eventId}`);
  revalidatePath('/');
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
