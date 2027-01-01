'use server';

import { revalidatePath } from 'next/cache';
import { requireOrganizer } from '@/lib/auth';
import { asUser } from '@/lib/db';
import { isUuid } from '@/lib/events';
import { readPhoto } from '@/lib/photo-options';
import { KINDS } from '@/lib/place-view';
import { SPORT_COLORS, SPORT_ICONS } from '@/lib/sport-options';

// La base de datos comprueba que lo pide la administración general.
const ERRORS: Record<string, string> = {
  NOT_AUTHORIZED: 'No tienes permiso para hacer este cambio.',
  INVALID_DATA: 'Revisa los datos.',
  INVALID_SPORT: 'Este deporte ya no existe. Recarga la página.',
  INVALID_PHOTO: 'Vuelve a elegir la foto.',
  SPORT_EXISTS: 'Ya hay un deporte con ese nombre.',
};
const FAILED = 'No se ha podido guardar. Inténtalo de nuevo.';

/** Devuelve el identificador del deporte, o el código del error. */
async function run(sql: string, params: unknown[]): Promise<{ id: string } | { error: string }> {
  const admin = await requireOrganizer();
  try {
    const { rows } = await asUser(admin.id, (c) => c.query(sql, params));
    revalidatePath('/', 'layout');
    return rows[0];
  } catch (error) {
    const { message = '' } = error as { message?: string };
    if (!Object.hasOwn(ERRORS, message)) console.error('Error al gestionar deportes:', message);
    return { error: message };
  }
}
const textOf = (code: string) => (Object.hasOwn(ERRORS, code) ? ERRORS[code] : FAILED);

export type SportErrors = Partial<Record<'name' | 'description' | 'photo' | 'form', string>>;

/** Crea o cambia un deporte. */
export async function saveSport(id: string | null, formData: FormData): Promise<{ id: string } | { errors: SportErrors }> {
  const value = (name: string) => String(formData.get(name) ?? '').trim();
  const [name, description, icon, color, kind] = ['name', 'description', 'icon', 'color', 'placeKind'].map(value);
  const photo = readPhoto(value('photo'));
  const errors: SportErrors = {};
  if (!name || name.length > 60) errors.name = 'Escribe un nombre de 1 a 60 caracteres.';
  if (description.length > 500) errors.description = 'Usa como máximo 500 letras.';
  if (photo === 'invalid') errors.photo = ERRORS.INVALID_PHOTO;
  else if (photo && !photo.alt) errors.photo = 'Describe la foto.';
  if (id !== null && !isUuid(id)) errors.form = ERRORS.INVALID_SPORT;
  if (!Object.hasOwn(SPORT_ICONS, icon) || !Object.hasOwn(SPORT_COLORS, color) || !Object.hasOwn(KINDS, kind)) errors.form = ERRORS.INVALID_DATA;
  if (Object.keys(errors).length || photo === 'invalid') return { errors };
  const result = await run(`select public.save_sport_details(public.save_sport($1, $2), $3, $4, $5, $6, $7, $8, $9, $10) as id`,
    [id, name, description, icon, color, kind, photo?.id ?? null, photo?.alt ?? null, photo?.x ?? 50, photo?.y ?? 50]);
  if (!('error' in result)) return result;
  const field = result.error === 'SPORT_EXISTS' ? 'name' : result.error === 'INVALID_PHOTO' ? 'photo' : 'form';
  return { errors: { [field]: textOf(result.error) } };
}

/** Devuelve el mensaje de error, o null si se ha guardado. */
export async function setSportActive(id: string, active: boolean): Promise<string | null> {
  if (!isUuid(id) || typeof active !== 'boolean') return ERRORS.INVALID_SPORT;
  const result = await run('select public.set_sport_active($1, $2), $1::uuid as id', [id, active]);
  return 'error' in result ? textOf(result.error) : null;
}
