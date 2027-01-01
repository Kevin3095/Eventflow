'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { requireOrganizer } from '@/lib/auth';
import { asUser } from '@/lib/db';
import { isUuid } from '@/lib/events';
import { findTarget, readPlace } from '@/lib/maps';
import { readPhoto } from '@/lib/photo-options';
import { blocking, busyText, during, KINDS, MAX_PLACE_PHOTOS, nextFree, outsideHours, type Busy, type Hours } from '@/lib/place-view';
import { FRAME, type Position } from '@/lib/scene';
import { busyAt, getPlace, listBusy, listPlaces } from '@/lib/places';
import { shiftLocal } from '@/lib/repeat';

const LOCAL = /^20\d\d-\d\d-\d\dT\d\d:\d\d$/;
const isLocal = (value: unknown): value is string => typeof value === 'string' && LOCAL.test(value) && !Number.isNaN(Date.parse(`${value}Z`));

const ERRORS: Record<string, string> = {
  NOT_AUTHORIZED: 'No tienes permiso para cambiar las instalaciones de este centro.',
  INVALID_DATA: 'Revisa los datos.',
  INVALID_CENTER: 'Este centro está desactivado. Elige otro.',
  PLACE_EXISTS: 'Ya hay una instalación con ese nombre en este centro.',
  INVALID_SPORT: 'Este deporte ya no se puede elegir. Elige otro.',
  INVALID_PHOTO: 'Vuelve a elegir la foto.',
  PLACE_IN_USE: 'Ya se ha usado en alguna actividad. Puedes desactivarla.',
};

/** Devuelve el mensaje de error, o null si se ha guardado. */
async function run(sql: string, params: unknown[]): Promise<string | null> {
  const organizer = await requireOrganizer();
  try {
    await asUser(organizer.id, (c) => c.query(sql, params));
  } catch (error) {
    const { message = '' } = error as { message?: string };
    if (Object.hasOwn(ERRORS, message)) return ERRORS[message];
    console.error('Error al gestionar instalaciones:', message);
    return 'No se ha podido guardar. Inténtalo de nuevo.';
  }
  revalidatePath('/', 'layout'); // Su nombre también se ve en la web pública.
  return null;
}

export type PlaceErrors = Partial<Record<'name' | 'kind' | 'centerId' | 'capacity' | 'mapPlace' | 'sportId' | 'description' | 'position' | 'hours' | 'photos' | 'form', string>>;

const parse = (json: string): unknown => { try { return JSON.parse(json); } catch { return undefined; } };
const isShare = (n: unknown): n is number => typeof n === 'number' && n >= 0 && n <= 1;
function readPosition(json: string): Position | null | 'invalid' {
  if (!json) return null;
  const p = (parse(json) ?? {}) as Position;
  return isShare(p.x) && isShare(p.y) && isShare(p.frameX) && isShare(p.frameY) && isShare(p.frameSize) && p.frameSize >= FRAME.min && p.frameSize <= FRAME.max ? p : 'invalid';
}
const OPENS = /^([01]\d|2[0-3]):[0-5]\d$/;
function readHours(json: string): Hours[] | null {
  const days = parse(json) as Hours[];
  const valid = Array.isArray(days) && days.length <= 7 && new Set(days.map((h) => h?.weekday)).size === days.length
    && days.every((h) => h && Number.isInteger(h.weekday) && h.weekday >= 1 && h.weekday <= 7 && OPENS.test(h.opens) && (h.closes === '24:00' || OPENS.test(h.closes)) && h.closes > h.opens);
  return valid ? days.map(({ weekday, opens, closes }) => ({ weekday, opens, closes })) : null;
}
function readPhotos(json: string) {
  const items = parse(json);
  if (!Array.isArray(items) || items.length > MAX_PLACE_PHOTOS) return null;
  const photos = items.map((p) => readPhoto(JSON.stringify(p)));
  return photos.every((p) => p !== null && p !== 'invalid' && p.alt !== '') ? photos : null;
}

/** Crea o cambia una instalación. Devuelve los errores; si se ha guardado, vuelve a la lista o a la foto. */
export async function savePlace(id: string | null, formData: FormData): Promise<PlaceErrors> {
  const organizer = await requireOrganizer();
  const value = (name: string) => String(formData.get(name) ?? '').trim();
  const [name, kind, centerId, capacity, mapPlace, sportId, description] = ['name', 'kind', 'centerId', 'capacity', 'mapPlace', 'sportId', 'description'].map(value);
  const position = readPosition(value('position')), hours = readHours(value('hours')), photos = readPhotos(value('photos'));
  const errors: PlaceErrors = {};
  if (!name || name.length > 120) errors.name = 'Escribe un nombre de 1 a 120 letras.';
  if (!Object.hasOwn(KINDS, kind)) errors.kind = 'Elige un tipo.';
  if (id === null && !isUuid(centerId)) errors.centerId = 'Elige un centro.';
  if (capacity && (!/^\d{1,5}$/.test(capacity) || Number(capacity) < 1)) errors.capacity = 'Escribe un número entre 1 y 99999, o déjalo vacío.';
  if (mapPlace.length > 1000 || readPlace(mapPlace) === 'invalid') errors.mapPlace = 'Pega un enlace de Google Maps o escribe la dirección.';
  if (sportId && !isUuid(sportId)) errors.sportId = ERRORS.INVALID_SPORT;
  if (description.length > 1000) errors.description = 'Usa como máximo 1000 letras.';
  if (position === 'invalid') errors.position = 'Vuelve a pulsar la foto para colocarla.';
  if (!hours) errors.hours = 'Cada día debe cerrar después de abrir.';
  if (!photos) errors.photos = 'Revisa las fotos: cada una necesita una descripción.';
  if (Object.keys(errors).length || position === 'invalid') return errors;
  if (id !== null && !isUuid(id)) return { form: ERRORS.NOT_AUTHORIZED };
  const saved = id === null ? null : await getPlace(organizer.id, id);
  // Si el enlace no ha cambiado no se vuelve a preguntar: un fallo de red no debe perder el destino.
  const target = !mapPlace ? '' : saved?.mapPlace === mapPlace && saved.mapTarget ? saved.mapTarget : await findTarget(mapPlace) ?? '';
  const message = await run(`select public.save_place_details(public.save_place($1, $2, $3, $4, $5, $6, $7, $8), $9, $10, $11, $12, $13, $14, $15, $16::text::jsonb, $17::text::jsonb)`,
    [id, id === null ? centerId : null, name, kind, capacity ? Number(capacity) : null, mapPlace, target, formData.get('shared') === '1',
      sportId || null, description, position?.x ?? null, position?.y ?? null, position?.frameX ?? null, position?.frameY ?? null, position?.frameSize ?? null, JSON.stringify(hours), JSON.stringify(photos)]);
  if (!message) redirect(`/panel/instalaciones?${position ? 'vista=mapa&' : ''}aviso=${id === null ? 'anadida' : 'guardada'}`);
  const field = Object.entries({ name: ERRORS.PLACE_EXISTS, sportId: ERRORS.INVALID_SPORT, photos: ERRORS.INVALID_PHOTO }).find(([, text]) => text === message)?.[0] ?? 'form';
  return { [field]: message };
}

export async function setPlaceActive(id: string, active: boolean): Promise<string | null> {
  if (!isUuid(id) || typeof active !== 'boolean') return ERRORS.NOT_AUTHORIZED;
  return run('select public.set_place_active($1, $2)', [id, active]);
}
export async function deletePlace(id: string): Promise<string | null> {
  return isUuid(id) ? run('select public.delete_place($1)', [id]) : ERRORS.NOT_AUTHORIZED;
}

/** Cierra o reserva una instalación. No cambia ninguna actividad. */
export async function blockPlace(placeId: string, kind: string, startsAt: string, endsAt: string, reason: string): Promise<string | null> {
  if (!isUuid(placeId)) return 'Elige una instalación.';
  if (kind !== 'closed' && kind !== 'reserved') return ERRORS.INVALID_DATA;
  if (!isLocal(startsAt) || !isLocal(endsAt)) return 'Indica desde cuándo y hasta cuándo.';
  if (endsAt <= startsAt) return 'El final debe ser posterior al principio.';
  if (typeof reason !== 'string' || reason.length > 200) return 'Usa como máximo 200 letras en el motivo.';
  const message = await run(`select public.add_place_block($1, $2, $3::timestamp at time zone 'Europe/Madrid', $4::timestamp at time zone 'Europe/Madrid', $5)`, [placeId, kind, startsAt, endsAt, reason]);
  return message === ERRORS.INVALID_DATA ? 'Elige unas fechas que no hayan pasado.' : message;
}
export async function unblockPlace(id: string): Promise<string | null> {
  return isUuid(id) ? run('select public.remove_place_block($1)', [id]) : ERRORS.NOT_AUTHORIZED;
}

/** Actividades publicadas que hay en una instalación entre dos momentos. */
export async function listAffected(placeId: string, startsAt: string, endsAt: string): Promise<Busy[]> {
  const organizer = await requireOrganizer();
  const place = isUuid(placeId) ? await getPlace(organizer.id, placeId) : null;
  if (!place || !isLocal(startsAt) || !isLocal(endsAt) || endsAt <= startsAt) return [];
  return during(await listBusy(organizer.id, place.centerId, startsAt, endsAt), place.id, startsAt, endsAt).filter((b) => b.kind === 'event');
}

export type PlaceCheck = {
  /** Lo que hay ese día en la instalación, sin contar la propia actividad. */
  day: Busy[];
  /** Impide publicar. */
  blocked: Busy | null;
  /** Coincide, pero caben varias actividades. */
  beside: Busy[];
  /** Lo que suele abrir ese día, si la actividad se sale de su horario. Solo avisa. */
  outside: string | null;
  free: { id: string; name: string }[]; next: { startsAt: string; endsAt: string } | null;
};

/** Si una instalación está libre a esas horas y, si no, qué alternativas hay. */
export async function checkPlaceFree(placeId: string, startsAt: string, endsAt: string, except: string | null): Promise<PlaceCheck | null> {
  const organizer = await requireOrganizer();
  if (!isUuid(placeId) || !isLocal(startsAt) || !isLocal(endsAt) || endsAt <= startsAt) return null;
  const places = await listPlaces(organizer.id);
  const place = places.find((p) => p.id === placeId);
  if (!place) return null;
  const own = isUuid(except) ? except : null;
  const midnight = `${startsAt.slice(0, 10)}T00:00`;
  const busy = await listBusy(organizer.id, place.centerId, midnight, shiftLocal(endsAt, 9 * 1440));
  const blocked = blocking(place, busy, startsAt, endsAt, own) ?? null;
  return {
    day: during(busy, place.id, midnight, shiftLocal(midnight, 1440), own), blocked, outside: outsideHours(place.hours, startsAt, endsAt),
    beside: blocked ? [] : during(busy, place.id, startsAt, endsAt, own),
    free: !blocked ? [] : places.filter((p) => p.active && p.centerId === place.centerId && p.id !== place.id && !blocking(p, busy, startsAt, endsAt, own)).slice(0, 4).map(({ id, name }) => ({ id, name })),
    next: blocked && nextFree(place, busy, startsAt, endsAt, own),
  };
}

/** Por qué no está libre la instalación en cada fecha de una serie; nulo si lo está. */
export async function checkDates(placeId: string, starts: string[], minutes: number): Promise<(string | null)[]> {
  const organizer = await requireOrganizer();
  const place = isUuid(placeId) ? await getPlace(organizer.id, placeId) : null;
  if (!place || !Array.isArray(starts) || starts.length > 200 || !starts.every(isLocal) || !(minutes > 0 && minutes < 1e5)) return [];
  const found = await busyAt(organizer.id, place, starts.map((startsAt) => ({ startsAt, endsAt: shiftLocal(startsAt, minutes) })));
  return found.map((b) => b && `${place.name} ${busyText(b)}`);
}
