'use server';

import { revalidatePath } from 'next/cache';
import { asService } from '@/lib/db';
import { isEmail, type RegistrationState } from '@/lib/event-options';
import { isUuid } from '@/lib/events';
import { allowAttempt, clientAddress } from '@/lib/rate-limit';

// Las reglas viven en register_for_event(); aquí solo se traducen sus errores.
const ERRORS: Record<string, RegistrationState> = {
  INVALID_DATA: { message: 'Revisa el nombre y el correo.' },
  INVALID_CENTER: { errors: { workCenterId: 'Elige un centro de la lista.' } },
  EVENT_NOT_FOUND: { message: 'Este evento ya no está disponible.' },
  EVENT_CANCELLED: { message: 'Este evento se ha cancelado y no admite inscripciones.' },
  REGISTRATION_CLOSED: { message: 'El plazo de inscripción ha terminado.' },
  REGISTRATION_NOT_OPEN: { message: 'La inscripción aún no está abierta.' },
  ALREADY_REGISTERED: { errors: { email: 'Este correo ya está inscrito en el evento.' } },
  EVENT_FULL: { message: 'Este evento está completo.' },
};

export async function registerForEvent(_: RegistrationState, formData: FormData): Promise<RegistrationState> {
  // Es holgado porque en un centro muchas personas comparten la misma dirección.
  if (!allowAttempt(`inscripcion:${await clientAddress()}`, 30)) {
    return { message: 'Demasiados intentos. Espera unos minutos y vuelve a probar.' };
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
    await asService((c) => c.query('select public.register_for_event($1, $2, $3, $4)', [eventId, fullName, email, workCenterId]));
    state = { registeredEmail: email };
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
