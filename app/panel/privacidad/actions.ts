'use server';

import { revalidatePath } from 'next/cache';
import { requireOrganizer } from '@/lib/auth';
import { asUser } from '@/lib/db';
import { isEmail } from '@/lib/event-options';
import { sendPending } from '@/lib/mail';
import { purge } from '@/lib/maintenance';

export type SaveState = { message?: string; ok?: string };

// La base de datos comprueba que lo pide la administración general.
const ERRORS: Record<string, string> = {
  NOT_AUTHORIZED: 'No tienes permiso para hacer este cambio.',
  INVALID_DATA: 'Revisa los datos.',
  RETENTION_CHANGED: 'Mientras tanto ha cambiado a cuántas personas afecta. Recarga la página y revísalo.',
  EMAIL_NOT_FOUND: 'Este correo ya no está pendiente. Recarga la página.',
};

async function run(sql: string, params: unknown[], ok: string, then?: () => Promise<unknown>): Promise<SaveState> {
  const admin = await requireOrganizer();
  let state: SaveState = { ok };
  try {
    await asUser(admin.id, (c) => c.query(sql, params));
    await then?.();
  } catch (error) {
    const { message = '' } = error as { message?: string };
    if (!Object.hasOwn(ERRORS, message)) {
      console.error('Error en privacidad y copias:', message);
      return { message: 'No se ha podido guardar. Inténtalo de nuevo.' };
    }
    state = { message: ERRORS[message] };
  }
  revalidatePath('/', 'layout'); // También cambia la página pública de privacidad.
  return state;
}

export async function savePrivacy(formData: FormData): Promise<SaveState> {
  const name = String(formData.get('name') ?? '').trim();
  const email = String(formData.get('email') ?? '').trim();
  if (!name || name.length > 200) return { message: 'Escribe el nombre de la organización, de 1 a 200 caracteres.' };
  if (!isEmail(email)) return { message: 'Escribe un correo válido, como nombre@ejemplo.com.' };
  return run('select public.save_privacy($1, $2)', [name, email], 'Responsable guardado.');
}

const MONTHS = [6, 12, 24];

/** A cuántas personas se les borrarían los datos hoy con ese plazo. */
export async function countExpired(months: number): Promise<number | null> {
  const admin = await requireOrganizer();
  if (!MONTHS.includes(months)) return null;
  return asUser(admin.id, async (c) => (await c.query('select public.count_expired_people($1) as n', [months])).rows[0].n).catch(() => null);
}

export async function saveRetention(registrations: number, log: number, expected: number): Promise<SaveState> {
  if (!MONTHS.includes(registrations) || !MONTHS.includes(log) || !Number.isInteger(expected)) return { message: ERRORS.INVALID_DATA };
  return run('select public.save_retention($1, $2, $3)', [registrations, log, expected], 'Plazos guardados.', purge);
}

export async function retryEmail(id: number): Promise<SaveState> {
  if (!Number.isSafeInteger(id)) return { message: ERRORS.EMAIL_NOT_FOUND };
  const state = await run('select public.retry_email($1)', [id], 'Lo hemos vuelto a intentar.', sendPending);
  return state;
}
