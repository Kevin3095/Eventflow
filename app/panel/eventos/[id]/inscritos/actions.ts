'use server';

import { revalidatePath } from 'next/cache';
import { requireOrganizer } from '@/lib/auth';
import { asUser } from '@/lib/db';
import { ATTENDANCE, isEmail, type Attendance, type RegistrationState } from '@/lib/event-options';
import { isUuid } from '@/lib/events';
import { mailSoon } from '@/lib/mail';
import { ownPath } from '@/lib/own-registration';
import { digest, newToken } from '@/lib/token';

// Las reglas viven en la base de datos; aquí solo se traducen sus errores.
const ERRORS: Record<string, RegistrationState> = {
  NOT_AUTHORIZED: { message: 'No tienes permiso para hacer este cambio.' },
  INVALID_DATA: { message: 'Revisa el nombre y el correo.' },
  INVALID_CENTER: { errors: { workCenterId: 'Elige un centro de la lista.' } },
  EVENT_NOT_FOUND: { message: 'El evento ya no existe.' },
  EVENT_CANCELLED: { message: 'El evento está cancelado y no admite cambios.' },
  EVENT_NOT_STARTED: { message: 'La asistencia se marca cuando empiece la actividad.' },
  ALREADY_REGISTERED: { errors: { email: 'Este correo ya está inscrito en el evento.' } },
  ALREADY_WAITING: { errors: { email: 'Este correo ya está en la lista de espera.' } },
  EVENT_FULL: { message: 'El evento está completo.' },
  REGISTRATION_NOT_FOUND: { message: 'Esta inscripción ha cambiado o se ha cancelado. Recarga la página.' },
};

async function run(sql: string, params: unknown[]): Promise<RegistrationState> {
  const organizer = await requireOrganizer();
  let state: RegistrationState = {};
  try {
    await asUser(organizer.id, (c) => c.query(sql, params));
    mailSoon(); // Apuntar, cancelar o dar plaza puede haber dejado algún correo.
  } catch (error) {
    const { message = '' } = error as { message?: string };
    if (!Object.hasOwn(ERRORS, message)) {
      // Solo el mensaje: el detalle del error podría incluir datos personales.
      console.error('Error al gestionar inscritos:', message);
      return { message: 'No se ha podido guardar. Inténtalo de nuevo.' };
    }
    state = ERRORS[message];
  }
  revalidatePath('/panel', 'layout'); // También tras un error: puede que la lista haya cambiado.
  return state;
}

function readPerson(formData: FormData) {
  const value = (name: string) => String(formData.get(name) ?? '').trim();
  const person = { fullName: value('fullName'), email: value('email').toLowerCase(), workCenterId: value('workCenterId') };
  const errors: NonNullable<RegistrationState['errors']> = {};
  if (!person.fullName) errors.fullName = 'Escribe el nombre y los apellidos.';
  else if (person.fullName.length > 120) errors.fullName = 'Usa como máximo 120 caracteres.';
  if (!isUuid(person.workCenterId)) errors.workCenterId = 'Elige un centro de trabajo.';
  return { person, errors };
}

export async function addRegistration(eventId: string, formData: FormData): Promise<RegistrationState> {
  const { person, errors } = readPerson(formData);
  if (!isEmail(person.email)) errors.email = 'Escribe un correo válido, como nombre@ejemplo.com.';
  if (Object.keys(errors).length) return { errors };
  if (!isUuid(eventId)) return ERRORS.EVENT_NOT_FOUND;
  return run('select public.add_registration($1, $2, $3, $4)', [eventId, person.fullName, person.email, person.workCenterId]);
}

export async function updateRegistration(id: string, formData: FormData): Promise<RegistrationState> {
  const { person, errors } = readPerson(formData);
  if (Object.keys(errors).length) return { errors };
  if (!isUuid(id)) return ERRORS.REGISTRATION_NOT_FOUND;
  return run('select public.update_registration($1, $2, $3)', [id, person.fullName, person.workCenterId]);
}

export async function cancelRegistration(id: string): Promise<RegistrationState> {
  if (!isUuid(id)) return ERRORS.REGISTRATION_NOT_FOUND;
  return run('select public.cancel_registration($1)', [id]);
}

export async function setAttendance(id: string, attendance: Attendance): Promise<RegistrationState> {
  if (!isUuid(id) || !Object.hasOwn(ATTENDANCE, attendance)) return ERRORS.REGISTRATION_NOT_FOUND;
  return run('select public.set_attendance($1, $2)', [id, attendance]);
}

export async function removeFromWaitlist(id: string): Promise<RegistrationState> {
  if (!isUuid(id)) return ERRORS.REGISTRATION_NOT_FOUND;
  return run('select public.remove_from_waitlist($1)', [id]);
}

export async function givePlace(id: string): Promise<RegistrationState> {
  if (!isUuid(id)) return ERRORS.REGISTRATION_NOT_FOUND;
  return run('select public.give_place($1)', [id]);
}

export async function markNotified(id: string): Promise<RegistrationState> {
  if (!isUuid(id)) return ERRORS.REGISTRATION_NOT_FOUND;
  return run('select public.mark_notified($1)', [id]);
}

/** Enlace privado nuevo. El anterior deja de servir, y este solo se puede ver ahora. */
export async function renewLink(id: string): Promise<{ message?: string; path?: string }> {
  if (!isUuid(id)) return { message: ERRORS.REGISTRATION_NOT_FOUND.message };
  const token = newToken();
  const { message } = await run('select public.renew_registration_link($1, $2)', [id, digest(token)]);
  return message ? { message } : { path: ownPath(token) };
}
