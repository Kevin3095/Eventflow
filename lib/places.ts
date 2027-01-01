import { asUser } from './db';
import type { Photo } from './photo-options';
import { blocking, type Busy, type Place } from './place-view';

const local = (column: string) => `to_char(${column} at time zone 'Europe/Madrid', 'YYYY-MM-DD"T"HH24:MI')`;
const fromLocal = (n: number) => `$${n}::timestamp at time zone 'Europe/Madrid'`;
const COLUMNS = `p.id, p.center_id as "centerId", p.name, p.kind, p.capacity, p.shared, p.active, p.map_place as "mapPlace", coalesce(p.map_target, '') as "mapTarget",
  p.sport_id as "sportId", p.description,
  case when p.map_x is not null then json_build_object('x', p.map_x, 'y', p.map_y, 'frameX', p.frame_x, 'frameY', p.frame_y, 'frameSize', p.frame_size) end as position,
  coalesce((select json_agg(json_build_object('weekday', h.weekday, 'opens', left(h.opens::text, 5), 'closes', left(h.closes::text, 5)) order by h.weekday)
            from public.place_hours h where h.place_id = p.id), '[]') as hours,
  (select ${local('max(b.ends_at)')} from public.place_blocks b where b.place_id = p.id and b.kind = 'closed' and b.starts_at <= now() and b.ends_at > now()) as "closedUntil"`;
const byName = <T extends { name: string }>(rows: T[]) => rows.sort((a, b) => a.name.localeCompare(b.name, 'es', { numeric: true }));

/** Instalaciones de los centros de quien pregunta. Quien colabora no ve ninguna. */
export const listPlaces = (userId: string): Promise<Place[]> => asUser(userId, async (c) =>
  byName((await c.query(`select ${COLUMNS} from public.places p`)).rows));

export type PlaceRow = Place & {
  /** Actividades publicadas que faltan, y la primera. */
  upcoming: number; next: { name: string; startsAt: Date } | null;
  /** Nunca se ha usado: se puede borrar. */
  unused: boolean;
};
export const listPlaceRows = (userId: string): Promise<PlaceRow[]> => asUser(userId, async (c) => byName((await c.query(
  `select ${COLUMNS}, (select count(*)::int from public.list_occupancy(p.center_id, now(), 'infinity') o where o.kind = 'event' and o."placeId" = p.id) as upcoming,
          (select json_build_object('name', o.name, 'startsAt', o."startsAt") from public.list_occupancy(p.center_id, now(), 'infinity') o
           where o.kind = 'event' and o."placeId" = p.id order by o."startsAt" limit 1) as next,
          not private.place_used(p.id) as unused
   from public.places p`)).rows.map((p) => ({ ...p, next: p.next && { ...p.next, startsAt: new Date(p.next.startsAt) } }))));

/** Fotos de una instalación, en orden. */
export const listPlacePhotos = (userId: string, placeId: string): Promise<Photo[]> => asUser(userId, async (c) => (await c.query(
  `select p.id, p.width, p.height, f.alt, f.x, f.y from public.place_photos f join public.photos p on p.id = f.photo_id where f.place_id = $1 order by f.position`, [placeId])).rows);

/** Lo que ocupa las instalaciones de un centro entre dos horas de Madrid. */
export const listBusy = (userId: string, centerId: string, from: string, to: string): Promise<Busy[]> => asUser(userId, async (c) => (await c.query(
  `select o.kind, o.id, o."placeId", o.name, o.category, ${local('o."startsAt"')} as "startsAt", ${local('o."endsAt"')} as "endsAt", o.mine
   from public.list_occupancy($1, ${fromLocal(2)}, ${fromLocal(3)}) o`, [centerId, from, to])).rows);

export const getPlace = async (userId: string, id: string): Promise<Place | null> => (await listPlaces(userId)).find((p) => p.id === id) ?? null;

/** Por qué no se puede usar en cada una de esas horas, o nulo si está libre. */
export async function busyAt(userId: string, place: Place, slots: { startsAt: string; endsAt: string }[]): Promise<(Busy | null)[]> {
  if (!slots.length) return [];
  const from = slots.map((s) => s.startsAt).sort()[0];
  const to = slots.map((s) => s.endsAt).sort().at(-1)!;
  const busy = await listBusy(userId, place.centerId, from, to);
  return slots.map((s) => blocking(place, busy, s.startsAt, s.endsAt) ?? null);
}
