// Lo que enseña el mapa de la web pública, ya escrito: el navegador solo lo coloca.
import { connection } from 'next/server';
import { asAnon } from './db';
import { formatBrief, formatDay, formatLong } from './event-options';
import { mapLinks } from './maps';
import { hoursText, type Hours } from './place-view';
import { canWait, groupSeries, type PublicEvent } from './public-events';
import type { Photo } from './photo-options';
import type { Position } from './scene';
import { NO_SPORT, type SportLook } from './sport-options';

/** Una actividad en la ficha de una instalación o en la tarjeta de la próxima. */
export type MapEvent = {
  id: string; name: string; when: string; centerId: string; centerName: string;
  /** «3 plazas libres», «Completa» o cuándo se abre. */
  spots: string; open: boolean; action: string; featured: boolean;
};
export type MapPlace = SportLook & {
  id: string; name: string; centerId: string; centerName: string; sportId: string | null; sportName: string | null;
  description: string; hours: string; position: Position; directions: string | null;
  /** «Cerrada hasta el 5 ene, 14:00». Nunca por qué. */
  closed: string | null;
  photos: Photo[];
  events: MapEvent[];
};
type Row = Omit<MapPlace, 'hours' | 'directions' | 'closed' | 'events'> & { icon: string | null; color: string | null; hours: Hours[]; mapPlace: string; mapTarget: string | null; closedUntil: Date | null };

const spotsOf = (e: PublicEvent) => (canWait(e) ? `Completa${e.waiting ? `, ${e.waiting} en espera` : ''}`
  : e.availability === 'open' ? e.spots === 1 ? '1 plaza libre' : `${e.spots} plazas libres`
    : e.registrationOpensAt && e.registrationOpensAt.getTime() > Date.now() ? `Se abre el ${formatDay.format(e.registrationOpensAt)}` : 'Inscripción cerrada');

/** Las que faltan y no se han cancelado, por orden. Una serie cuenta una vez, con su próxima fecha. */
function toShow(events: PublicEvent[]): MapEvent[] {
  const coming = events.filter((e) => e.availability !== 'cancelled' && e.availability !== 'past');
  return groupSeries(coming, coming).sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime()).map((e) => ({
    id: e.id, name: e.name, centerId: e.centerId, centerName: e.centerName, featured: e.featured,
    when: e.series ? e.series.label : formatLong(e.startsAt),
    spots: e.series?.next ? `Con plaza el ${e.series.next}` : spotsOf(e), open: e.availability === 'open',
    action: e.series ? 'Ver las fechas' : e.availability === 'open' ? 'Ver y apuntarme' : canWait(e) ? 'Ver y entrar en espera' : 'Ver detalles',
  }));
}

/** Instalaciones colocadas en la foto, con sus próximas actividades. */
export async function listPublicPlaces(events: PublicEvent[]): Promise<MapPlace[]> {
  await connection();
  const rows: Row[] = await asAnon(async (c) => (await c.query(
    `select id, name, center_id as "centerId", center_name as "centerName", sport_id as "sportId", sport_name as "sportName", icon, color, description,
            json_build_object('x', map_x, 'y', map_y, 'frameX', frame_x, 'frameY', frame_y, 'frameSize', frame_size) as position,
            hours, map_place as "mapPlace", map_target as "mapTarget", closed_until as "closedUntil", photos
     from public.get_public_places()`)).rows);
  return rows.sort((a, b) => a.name.localeCompare(b.name, 'es', { numeric: true })).map(({ mapPlace, mapTarget, closedUntil, hours, icon, color, ...place }) => ({
    ...place, icon: icon ?? NO_SPORT.icon, color: color ?? NO_SPORT.color, hours: hoursText(hours),
    directions: mapPlace ? mapLinks(mapPlace, mapTarget)?.google ?? null : null,
    closed: closedUntil && `Cerrada hasta el ${formatBrief.format(closedUntil)}`,
    events: toShow(events.filter((e) => e.placeId === place.id)),
  }));
}

/** La actividad que se ofrece al entrar: la destacada o, si no hay, la próxima con plazas. Una por centro, y la de todos con la clave vacía. */
export function nextByCenter(events: PublicEvent[]): Record<string, MapEvent> {
  const all = toShow(events), chosen: Record<string, MapEvent> = {};
  for (const center of ['', ...new Set(all.map((e) => e.centerId))]) {
    const own = all.filter((e) => !center || e.centerId === center);
    const best = own.find((e) => e.featured) ?? own.find((e) => e.open) ?? own[0];
    if (best) chosen[center] = best;
  }
  return chosen;
}
