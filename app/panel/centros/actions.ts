'use server';

import { revalidatePath } from 'next/cache';
import { requireOrganizer } from '@/lib/auth';
import { asUser } from '@/lib/db';
import { isUuid } from '@/lib/events';

// La base de datos comprueba que lo pide la administración general.
const ERRORS: Record<string, string> = {
  NOT_AUTHORIZED: 'No tienes permiso para hacer este cambio.',
  INVALID_DATA: 'Escribe un nombre de 1 a 120 caracteres.',
  INVALID_CENTER: 'Este centro ya no existe. Recarga la página.',
  CENTER_EXISTS: 'Ya hay un centro con ese nombre.',
};

/** Devuelve el mensaje de error, o null si se ha guardado. */
async function run(sql: string, params: unknown[]): Promise<string | null> {
  const admin = await requireOrganizer();
  try {
    await asUser(admin.id, (c) => c.query(sql, params));
  } catch (error) {
    const { message = '' } = error as { message?: string };
    if (Object.hasOwn(ERRORS, message)) return ERRORS[message];
    console.error('Error al gestionar centros:', message);
    return 'No se ha podido guardar. Inténtalo de nuevo.';
  }
  revalidatePath('/', 'layout'); // Los centros también se eligen en la web pública.
  return null;
}

export async function saveCenter(id: string | null, formData: FormData): Promise<string | null> {
  if (id !== null && !isUuid(id)) return ERRORS.INVALID_CENTER;
  return run('select public.save_center($1, $2)', [id, String(formData.get('name') ?? '')]);
}

export async function setCenterActive(id: string, active: boolean): Promise<string | null> {
  if (!isUuid(id) || typeof active !== 'boolean') return ERRORS.INVALID_CENTER;
  return run('select public.set_center_active($1, $2)', [id, active]);
}
