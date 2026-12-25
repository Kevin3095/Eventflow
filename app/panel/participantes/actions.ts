'use server';

import { revalidatePath } from 'next/cache';
import { requireOrganizer } from '@/lib/auth';
import { asUser } from '@/lib/db';
import { isEmail } from '@/lib/event-options';
import { isUuid } from '@/lib/events';
import { mailSoon } from '@/lib/mail';

// La base de datos comprueba que lo pide la administración general.
const ERRORS: Record<string, string> = {
  NOT_AUTHORIZED: 'Solo la administración general puede hacerlo.',
  INVALID_DATA: 'Escribe un nombre de 1 a 120 caracteres.',
  INVALID_CENTER: 'Elige un centro de la lista.',
  PERSON_NOT_FOUND: 'No hay datos con este correo.',
};

/** Devuelve el mensaje de error, o null si se ha hecho. */
async function run(sql: string, params: unknown[]): Promise<string | null> {
  const admin = await requireOrganizer();
  try {
    await asUser(admin.id, (c) => c.query(sql, params));
  } catch (error) {
    const { message = '' } = error as { message?: string };
    if (Object.hasOwn(ERRORS, message)) return ERRORS[message];
    console.error('Error al cambiar los datos de una persona:', message);
    return 'No se ha podido completar. Inténtalo de nuevo.';
  }
  mailSoon(); // Una plaza liberada puede haber pasado a otra persona.
  revalidatePath('/', 'layout');
  return null;
}

export async function erasePerson(email: string): Promise<string | null> {
  if (typeof email !== 'string' || !isEmail(email.trim())) return ERRORS.PERSON_NOT_FOUND;
  return run('select public.erase_person($1)', [email]);
}

export async function correctPerson(email: string, formData: FormData): Promise<string | null> {
  const center = String(formData.get('centerId') ?? '');
  if (typeof email !== 'string') return ERRORS.PERSON_NOT_FOUND;
  if (!isUuid(center)) return ERRORS.INVALID_CENTER;
  return run('select public.correct_person($1, $2, $3)', [email, String(formData.get('fullName') ?? ''), center]);
}
