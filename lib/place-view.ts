// Instalaciones: textos y cálculos que también se hacen en el navegador. Las horas son las escritas en Madrid, «2027-01-15T18:30».
import { minutesBetween, shiftLocal } from './repeat.ts';
import type { Category } from './event-options';
import type { Position } from './scene';

export const KINDS = { pista: 'Pista', campo: 'Campo', pabellon: 'Pabellón', sala: 'Sala', otro: 'Otro' } as const;
export type Kind = keyof typeof KINDS;

/** Lo que abre un día de la semana, del lunes (1) al domingo (7). A medianoche cierra a las «24:00». */
export type Hours = { weekday: number; opens: string; closes: string };
export const MAX_PLACE_PHOTOS = 6;

export type Place = {
  id: string; centerId: string; name: string; kind: Kind; capacity: number | null; shared: boolean; active: boolean;
  mapPlace: string; mapTarget: string; sportId: string | null; description: string;
  /** Dónde está en la foto del complejo, si se ha colocado. */
  position: Position | null;
  /** Horario habitual, por orden. Vacío si no se ha indicado. */
  hours: Hours[];
  /** Si ahora está cerrada, hasta cuándo. */
  closedUntil: string | null;
};
/** Algo que ocupa una instalación. En un cierre o una reserva, `name` es el motivo. */
export type Busy = {
  kind: 'event' | 'closed' | 'reserved'; id: string; placeId: string; name: string; category: Category | null;
  startsAt: string; endsAt: string;
  /** Lo puede abrir o quitar quien lo está viendo. */
  mine: boolean;
};

const overlaps = (b: Pick<Busy, 'startsAt' | 'endsAt'>, startsAt: string, endsAt: string) => b.startsAt < endsAt && b.endsAt > startsAt;
/** Lo que hay en ese lugar a esas horas. */
export const during = (busy: Busy[], placeId: string, startsAt: string, endsAt: string, except?: string | null) =>
  busy.filter((b) => b.placeId === placeId && b.id !== except && overlaps(b, startsAt, endsAt));
/** Lo que impide publicar. Donde caben varias actividades, solo un cierre. Lo mismo comprueba la base de datos. */
export const blocking = (place: Pick<Place, 'id' | 'shared'>, busy: Busy[], startsAt: string, endsAt: string, except?: string | null) =>
  during(busy, place.id, startsAt, endsAt, except).find((b) => b.kind === 'closed' || !place.shared);

/** El primer hueco igual de largo en la misma instalación: más tarde ese día o a la misma hora otro día de la semana siguiente. */
export function nextFree(place: Place, busy: Busy[], startsAt: string, endsAt: string, except?: string | null): { startsAt: string; endsAt: string } | null {
  const length = minutesBetween(startsAt, endsAt);
  const limit = shiftLocal(startsAt, 7 * 1440);
  const starts = [
    ...busy.filter((b) => b.placeId === place.id).map((b) => b.endsAt).filter((end) => end.slice(11) >= '07:00' && shiftLocal(end, length).slice(0, 10) === end.slice(0, 10)),
    ...Array.from({ length: 7 }, (_, i) => shiftLocal(startsAt, (i + 1) * 1440)),
  ].filter((start) => start > startsAt && start <= limit).sort();
  for (const start of starts) {
    const end = shiftLocal(start, length);
    if (!blocking(place, busy, start, end, except)) return { startsAt: start, endsAt: end };
  }
  return null;
}

const clock = (local: string) => local.slice(11).replace(/^0/, '');
const shortDay = (local: string) => new Date(`${local.slice(0, 10)}T00:00:00Z`).toLocaleDateString('es-ES', { timeZone: 'UTC', day: 'numeric', month: 'short' });
/** «de 18:00 a 19:30» o «del 18 ene a las 8:00 al 22 ene a las 22:00». */
export const spanText = (b: Pick<Busy, 'startsAt' | 'endsAt'>) => (b.startsAt.slice(0, 10) === b.endsAt.slice(0, 10)
  ? `de ${clock(b.startsAt)} a ${clock(b.endsAt)}`
  : `del ${shortDay(b.startsAt)} a las ${clock(b.startsAt)} al ${shortDay(b.endsAt)} a las ${clock(b.endsAt)}`);
/** «18:00 a 19:30», o lo que toca ese día si viene de otro. */
export function dayText(b: Pick<Busy, 'startsAt' | 'endsAt'>, day: string) {
  const starts = b.startsAt.slice(0, 10) === day, ends = b.endsAt.slice(0, 10) === day;
  return starts && ends ? `${clock(b.startsAt)} a ${clock(b.endsAt)}` : starts ? `Desde las ${clock(b.startsAt)}` : ends ? `Hasta las ${clock(b.endsAt)}` : 'Todo el día';
}
/** Por qué no se puede usar: «está ocupada de 18:00 a 19:30 por «Pádel»». */
export const busyText = (b: Busy) => (b.kind === 'event' ? `está ocupada ${spanText(b)} por «${b.name}»`
  : `está ${b.kind === 'closed' ? 'cerrada' : 'reservada'} ${spanText(b)}${b.name ? ` (${b.name})` : ''}`);
export const shortDayOf = shortDay;

export const WEEKDAYS = ['lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado', 'domingo'];
const hour = (time: string) => (time === '24:00' ? '0:00' : time.replace(/^0/, ''));
const range = (h: Hours) => `de ${hour(h.opens)} a ${hour(h.closes)}`;
/** «De lunes a viernes, de 9:00 a 21:00; sábado, de 10:00 a 14:00». Vacío si no hay horario. */
export function hoursText(hours: Hours[]): string {
  const groups: Hours[][] = [];
  for (const h of hours) {
    const last = groups.at(-1);
    if (last && last.at(-1)!.weekday === h.weekday - 1 && range(last[0]) === range(h)) last.push(h);
    else groups.push([h]);
  }
  const text = groups.map((g) => {
    const from = WEEKDAYS[g[0].weekday - 1], to = WEEKDAYS[g.at(-1)!.weekday - 1];
    return `${g.length === 7 ? 'todos los días' : g.length === 1 ? from : g.length === 2 ? `${from} y ${to}` : `de ${from} a ${to}`}, ${range(g[0])}`;
  }).join('; ');
  return text.charAt(0).toUpperCase() + text.slice(1);
}
/** Lo que abre ese día, si la actividad no cabe en su horario habitual: «de 9:00 a 21:00» o «cerrada». Nulo si cabe o no hay horario. */
export function outsideHours(hours: Hours[], startsAt: string, endsAt: string): string | null {
  if (!hours.length) return null;
  const day = startsAt.slice(0, 10);
  const found = hours.find((h) => h.weekday === (new Date(`${day}T00:00Z`).getUTCDay() || 7));
  if (!found) return 'cerrada';
  const end = endsAt.slice(0, 10) === day ? endsAt.slice(11, 16) : endsAt === shiftLocal(`${day}T00:00`, 1440) ? '24:00' : '99:99';
  return startsAt.slice(11, 16) >= found.opens && end <= found.closes ? null : range(found);
}
