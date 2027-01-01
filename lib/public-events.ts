import { connection } from 'next/server';
import { cache } from 'react';
import { asAnon } from './db';
import { formatDay, formatWhen, type Category, type Level } from './event-options';
import type { Photo } from './photo-options';
import { repeatLabel, type Frequency } from './repeat';

export type PublicEvent = {
  id: string; name: string; description: string; category: Category; centerId: string; centerName: string;
  location: string; contact: string; startsAt: Date; endsAt: Date; registrationDeadline: Date;
  capacity: number; spots: number; availability: Availability;
  sportId: string | null; sportName: string | null; level: Level | null; whatToBring: string; rules: string; registrationOpensAt: Date | null; photo: Photo | null;
  mapPlace: string; mapTarget: string | null; featured: boolean;
  /** Personas en la lista de espera. Nunca se dice quiénes. */
  waiting: number;
  /** Si se repite, la serie a la que pertenece. */
  seriesId: string | null; seriesFrequency: Frequency | null; seriesWeekdays: number[] | null;
  /** La instalación en la que se hace, si es una de la lista. */
  placeId: string | null;
};
/** Una fecha que se puede marcar al apuntarse. */
export type DateChoice = {
  id: string; day: string; note: string;
  /** Otra hora u otro lugar que el resto. */
  differs: string;
  open: boolean;
  /** Se entraría en la lista de espera. */
  full: boolean;
};
/** Resumen de una serie para su tarjeta. */
export type SeriesSummary = { label: string; next: string | null; count: number };
export type Availability = 'open' | 'soon' | 'full' | 'closed' | 'past' | 'cancelled';

const SELECT = `
  select id, name, description, category, center_id as "centerId", center_name as "centerName", location, contact,
         starts_at as "startsAt", ends_at as "endsAt", registration_deadline as "registrationDeadline",
         capacity, available_spots as spots, sport_id as "sportId", sport_name as "sportName", level, what_to_bring as "whatToBring", rules,
         registration_opens_at as "registrationOpensAt", photo,
         map_place as "mapPlace", map_target as "mapTarget", featured, waiting, series_id as "seriesId", series_frequency as "seriesFrequency", series_weekdays as "seriesWeekdays", place_id as "placeId",
         case when status = 'cancelled' then 'cancelled'
              when ends_at < now() then 'past'
              when registration_deadline < now() then 'closed'
              when available_spots <= 0 then 'full'
              when registration_opens_at > now() then 'soon'
              else 'open' end as availability
  from public.get_public_events()`;

/** Completa, pero con la inscripción abierta: se puede entrar en la lista de espera. */
export const canWait = (e: PublicEvent) => e.availability === 'full' && !(e.registrationOpensAt && e.registrationOpensAt.getTime() > Date.now());

const clock = new Intl.DateTimeFormat('es-ES', { hour: 'numeric', minute: '2-digit', timeZone: 'Europe/Madrid' });
const madridDay = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Madrid' });
const shortDate = new Intl.DateTimeFormat('es-ES', { day: 'numeric', month: 'short', timeZone: 'Europe/Madrid' });
const longDate = new Intl.DateTimeFormat('es-ES', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'Europe/Madrid' });
export const dayOf = (date: Date) => { const text = longDate.format(date).replace(',', ''); return text.charAt(0).toUpperCase() + text.slice(1); };
const hours = (e: PublicEvent) => `de ${clock.format(e.startsAt)} a ${clock.format(e.endsAt)}`;
/** «Cada jueves» */
const labelOf = (dates: PublicEvent[]) => repeatLabel({ frequency: dates[0].seriesFrequency!, weekdays: dates[0].seriesWeekdays! }, dates.map((e) => madridDay.format(e.startsAt)));
/** «Cada jueves, de 18:00 a 19:30» */
export const seriesWhen = (dates: PublicEvent[]) => `${labelOf(dates)}, ${hours(dates[0])}`;
/** Lo mismo por partes, para enseñarlo en dos líneas. */
export const seriesParts = (dates: PublicEvent[]) => ({ day: labelOf(dates), time: hours(dates[0]) });
export const dayAndTime = (e: PublicEvent) => (madridDay.format(e.startsAt) === madridDay.format(e.endsAt) ? { day: dayOf(e.startsAt), time: hours(e) } : { day: formatWhen(e.startsAt, e.endsAt), time: '' });

/** Una sola tarjeta por serie: la de su próxima fecha con plaza. `all`: todo lo que falta, para contar sus fechas. */
export function groupSeries(events: PublicEvent[], all: PublicEvent[]): (PublicEvent & { series?: SeriesSummary })[] {
  const cards: (PublicEvent & { series?: SeriesSummary })[] = [];
  const seen = new Set<string>();
  for (const event of events) {
    const dates = event.seriesId ? all.filter((e) => e.seriesId === event.seriesId && e.availability !== 'cancelled' && e.availability !== 'past') : [];
    if (!event.seriesId || dates.length < 2) { cards.push(event); continue; }
    if (seen.has(event.seriesId)) continue;
    seen.add(event.seriesId);
    // De las que encajan con lo buscado, la primera con plaza.
    const fits = events.filter((e) => e.seriesId === event.seriesId && dates.includes(e));
    const open = fits.find((e) => e.availability === 'open');
    const shown = open ?? fits[0] ?? dates[0];
    cards.push({ ...shown, series: { label: `${labelOf(dates)}, ${clock.format(shown.startsAt)}`, next: open ? shortDate.format(open.startsAt) : null, count: dates.length } });
  }
  return cards;
}

/** Las fechas de una serie que faltan, para elegirlas. Lo que tienen distinto se compara con la primera. */
export const datesToChoose = (dates: PublicEvent[], mine: Map<string, string>): DateChoice[] => dates.map((e) => {
  const open = e.availability === 'open', full = canWait(e), own = e.availability === 'cancelled' ? undefined : mine.get(e.id);
  return {
    id: e.id, day: dayOf(e.startsAt), open: (open || full) && !own, full: full && !own,
    differs: [hours(e) !== hours(dates[0]) && `${hours(e).replace(/^d/, 'D')}`, e.location !== dates[0].location && e.location].filter(Boolean).join(' · '),
    note: own ?? (open ? e.spots === 1 ? 'Queda 1 plaza' : `Quedan ${e.spots} plazas` : full ? 'Completa. Entrarías en la lista de espera'
      : e.availability === 'soon' || (e.availability === 'full' && e.registrationOpensAt && e.registrationOpensAt.getTime() > Date.now()) ? `Se abre el ${formatDay.format(e.registrationOpensAt!)}`
        : e.availability === 'cancelled' ? 'Cancelada' : 'Inscripción cerrada'),
  };
});

/** Para «Otras actividades»: con plazas, primero las del mismo centro, sin repetir la que se está viendo. */
export const othersThan = (event: PublicEvent, upcoming: PublicEvent[]) =>
  groupSeries(upcoming.filter((e) => e.id !== event.id && (!event.seriesId || e.seriesId !== event.seriesId) && e.availability === 'open')
    .sort((a, b) => Number(b.centerId === event.centerId) - Number(a.centerId === event.centerId)), upcoming).slice(0, 3);

export const whenOf = (e: PublicEvent) => formatWhen(e.startsAt, e.endsAt);

export const listActiveCenters = cache(async (): Promise<{ id: string; name: string }[]> => {
  await connection();
  return asAnon(async (c) => (await c.query('select id, name from public.centers where active order by name')).rows);
});

/** Actividades que aún no han terminado, incluidas las canceladas. */
export const listPublicEvents = cache(async (): Promise<PublicEvent[]> => {
  await connection();
  return asAnon(async (c) => (await c.query(
    `${SELECT} where ends_at >= now() order by starts_at, name`)).rows);
});

export const getPublicEvent = cache(async (id: string): Promise<PublicEvent | null> => {
  await connection(); // Las plazas y los plazos cambian: nunca se sirve una copia guardada.
  return asAnon(async (c) => (await c.query(`${SELECT} where id = $1`, [id])).rows[0] ?? null);
});
