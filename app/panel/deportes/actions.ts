'use server';

import { revalidatePath } from 'next/cache';
import { requireOrganizer } from '@/lib/auth';
import { asUser } from '@/lib/db';
import { isUuid } from '@/lib/events';

// La base de datos comprueba que lo pide la administración general.
const ERRORS: Record<string, string> = {
  NOT_AUTHORIZED: 'No tienes permiso para hacer este cambio.',
  INVALID_DATA: 'Escribe un nombre de 1 a 60 caracteres.',
  INVALID_SPORT: 'Este deporte ya no existe. Recarga la página.',
  SPORT_EXISTS: 'Ya hay un deporte con ese nombre.',
};

/** Devuelve el mensaje de error, o null si se ha guardado. */
async function run(sql: string, params: unknown[]): Promise<string | null> {
  const admin = await requireOrganizer();
  try {
    await asUser(admin.id, (c) => c.query(sql, params));
  } catch (error) {
    const { message = '' } = error as { message?: string };
    if (Object.hasOwn(ERRORS, message)) return ERRORS[message];
    console.error('Error al gestionar deportes:', message);
    return 'No se ha podido guardar. Inténtalo de nuevo.';
  }
  revalidatePath('/', 'layout');
  return null;
}

export async function saveSport(id: string | null, name: string): Promise<string | null> {
  if (id !== null && !isUuid(id)) return ERRORS.INVALID_SPORT;
  return run('select public.save_sport($1, $2)', [id, String(name)]);
}

export async function setSportActive(id: string, active: boolean): Promise<string | null> {
  if (!isUuid(id) || typeof active !== 'boolean') return ERRORS.INVALID_SPORT;
  return run('select public.set_sport_active($1, $2)', [id, active]);
}
