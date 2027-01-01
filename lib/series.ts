import type { PoolClient } from 'pg';
import { asUser } from './db';
import { LATER, type EventDetail } from './events';
import type { EventStatus, EventValues } from './event-options';
import { minutesBetween, weekdayOf, type Frequency } from './repeat';

export type SeriesDate = {
  id: string; name: string; status: EventStatus; startsAt: string; endsAt: string; start: Date; past: boolean; location: string; placeId: string | null;
  capacity: number; registrations: number; waiting: number; opensAt: Date | null; closesAt: Date; archived: boolean;
};
export type Series = {
  id: string; centerId: string; frequency: Frequency; weekdays: number[]; opensBefore: number | null;
  /** Todas, por fecha. */
  dates: SeriesDate[];
};

const local = (column: string) => `to_char(e.${column} at time zone 'Europe/Madrid', 'YYYY-MM-DD"T"HH24:MI')`;

/** Una serie con sus fechas, o null si no es de quien pregunta. */
export const getSeries = (userId: string, id: string): Promise<Series | null> => asUser(userId, async (c) => {
  const { rows: [series] } = await c.query(
    `select id, center_id as "centerId", frequency, weekdays, opens_before as "opensBefore" from public.series where id = $1`, [id]);
  if (!series) return null;
  const { rows: dates } = await c.query(
    `select e.id, e.name, e.status, ${local('starts_at')} as "startsAt", ${local('ends_at')} as "endsAt", e.starts_at as start, e.ends_at < now() as past,
            e.location, e.place_id as "placeId", e.capacity, private.active_registrations(e.id) as registrations,
            (select count(*)::int from public.registrations r where r.event_id = e.id and r.status = 'waiting') as waiting,
            e.registration_opens_at as "opensAt", e.registration_deadline as "closesAt", e.archived_at is not null as archived
     from public.events e where e.series_id = $1 order by e.starts_at, e.id`, [id]);
  return dates.length ? { ...series, dates } : null;
});

/**
 * Varias fechas en una sola operación: cada persona recibe un solo correo, el registro de actividad lo anota una vez y
 * las instalaciones se comprueban al final, cuando ya se han movido todas.
 */
export const together = <T>(userId: string, fn: (c: PoolClient) => Promise<T>) => asUser(userId, async (c) => {
  await c.query(`select set_config('eventflow.batch', gen_random_uuid()::text, true), set_config('eventflow.quiet', '1', true)`);
  await c.query('set constraints all deferred');
  const result = await fn(c);
  await c.query('set constraints all immediate');
  return result;
});
export type SeriesAction = 'created' | 'published' | 'updated' | 'cancelled' | 'dates_added' | 'drafts_deleted';
export const logSeries = (c: PoolClient, eventId: string, action: SeriesAction, count: number) =>
  c.query('select public.log_series($1, $2, $3)', [eventId, action, count]);

const DATES = { endsAt: 'ends_at', registrationOpensAt: 'registration_opens_at', registrationDeadline: 'registration_deadline' } as const;
type Columns = Record<keyof EventValues, [column: string, sql: (n: number) => string]>;

/**
 * Lleva a las fechas siguientes lo que se ha cambiado en `before`, y nada más: lo que cada fecha tenga distinto se respeta.
 * El inicio se mueve lo mismo, y las demás horas guardan la misma distancia con él. Devuelve cuántas ha cambiado.
 */
export async function updateLater(c: PoolClient, before: EventDetail, values: EventValues, columns: Columns, publish: boolean): Promise<number> {
  const params: unknown[] = [before.id];
  const param = (value: unknown) => params.push(value);
  const madrid = (column: string) => `l.${column} at time zone 'Europe/Madrid'`;
  const shift = (column: string, minutes: number) => `(${madrid(column)} + make_interval(mins => $${param(minutes)}::int)) at time zone 'Europe/Madrid'`;
  const moved = minutesBetween(before.startsAt, values.startsAt);
  const set: string[] = [];
  if (moved) set.push(`starts_at = ${shift('starts_at', moved)}`);
  for (const [field, column] of Object.entries(DATES) as [keyof typeof DATES, string][]) {
    const distance = values[field] ? minutesBetween(values.startsAt, values[field]) : null;
    const old = before[field] ? minutesBetween(before.startsAt, before[field]) : null;
    if (distance === null) { if (old !== null) set.push(`${column} = null`); }
    else if (distance !== old) set.push(`${column} = ${shift('starts_at', moved + distance)}`);
    else if (moved) set.push(`${column} = ${shift(column, moved)}`);
  }
  for (const field of Object.keys(columns) as (keyof EventValues)[]) {
    if (field === 'startsAt' || field in DATES || before[field] === values[field]) continue;
    // El lugar escrito lo pone la instalación.
    if (values.placeId && (field === 'location' || field === 'mapPlace' || field === 'mapTarget')) continue;
    const [column, sql] = columns[field];
    set.push(`${column} = ${sql(param(values[field]))}`);
  }
  if (publish) set.push(`status = 'published'`);
  if (!set.length) return 0;
  // La fecha de partida ya puede haberse movido: se compara con la que tenía.
  const later = LATER.replaceAll('e.starts_at', `$${param(before.start)}::timestamptz`);
  const { rowCount } = await c.query(`update public.events l set ${set.join(', ')} from public.events e where e.id = $1 and ${later}`, params);
  const days = (weekdayOf(values.startsAt.slice(0, 10)) - weekdayOf(before.startsAt.slice(0, 10)) + 7) % 7;
  if (days || before.centerId !== values.centerId) {
    await c.query(`update public.series s set center_id = $2, weekdays = array(select ((d - 1 + $3::int) % 7 + 1)::smallint from unnest(s.weekdays) d) where s.id = $1`,
      [before.seriesId, values.centerId, days]);
  }
  return rowCount ?? 0;
}
