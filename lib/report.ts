// Lo que enseñan Estadísticas y su informe: los mismos datos, calculados una sola vez.
import { requireManager } from './auth';
import { dateParts, formatShort } from './event-options';
import { isUuid, listCenters } from './events';
import { heatOf, sportTotals } from './insights';
import { buckets, madridToday, periodRange, PERIODS, type Period, type Range } from './period';
import { formatRating, listReviewTotals } from './reviews';
import { listPastEvents, percent, showPercent, summarize, total, type PastEvent } from './stats';

export type StatsSearch = { periodo?: string | string[]; centro?: string | string[] };
type Reviewed = PastEvent & { reviews: number; points: number | null };

const noon = (day: string) => new Date(`${day}T12:00:00Z`);
const bucketLabel = (key: string) => (key.length === 4 ? key : dateParts(noon(`${key}-15`)).month);

const longMonth = new Intl.DateTimeFormat('es-ES', { month: 'long', timeZone: 'Europe/Madrid' });
/** El mes o año con más asistencia, si hay varios con gente y uno destaca. */
const bestOf = (items: { label: string; value: number }[]) => {
  const [first, second] = [...items].sort((a, b) => b.value - a.value);
  return second?.value && first.value > second.value ? first : null;
};

/** Media de las actividades con respuestas suficientes. */
export const rating = (events: Reviewed[]) => {
  const enough = events.filter((e) => e.points !== null);
  const count = total(enough, (e) => e.reviews);
  return { count, value: count ? total(enough, (e) => e.points!) / count : null };
};
export const showRating = (value: number | null) => (value === null ? '—' : formatRating(value));

/** Solo cuenta lo que gestiona la persona conectada. */
export async function loadStats({ periodo, centro }: StatsSearch) {
  const organizer = await requireManager();
  const period: Period = typeof periodo === 'string' && Object.hasOwn(PERIODS, periodo) ? periodo as Period : '6m';
  const centers = (await listCenters(organizer.id)).filter((c) => c.mine);
  const center = centers.find((c) => isUuid(centro) && c.id === centro);
  const [past, reviews] = await Promise.all([listPastEvents(organizer.id, center?.id), listReviewTotals(organizer.id)]);
  const all: Reviewed[] = past.map((e) => ({ ...e, reviews: reviews.get(e.id)?.total ?? 0, points: reviews.get(e.id)?.points ?? null }));

  const { now, before } = periodRange(period, madridToday(), all.at(-1)?.day);
  const inside = ({ from, to }: Range) => all.filter((e) => e.day >= from && e.day < to);
  const events = inside(now);
  const stats = summarize(events);
  const old = before && inside(before);
  const previous = old && summarize(old);
  const [rated, ratedBefore] = [rating(events), old && rating(old)];
  const keys = buckets(now);
  // Mes a mes solo se compara si los dos periodos se reparten igual: en 30 días sueltos no hay meses equivalentes.
  const oldKeys = before && period !== '30d' ? buckets(before) : [];
  const comparable = oldKeys.length === keys.length && Boolean(previous?.attended);
  const attendedIn = (list: PastEvent[], key: string) => total(list.filter((e) => e.day.startsWith(key)), (e) => e.attended);
  const origins = new Map<string, number>();
  for (const e of events) for (const [name, count] of Object.entries(e.origins)) origins.set(name, (origins.get(name) ?? 0) + count);

  return {
    period, centers, center, events, stats, rated,
    kpis: [
      ['Actividades', stats.events, previous?.events],
      ['Inscripciones', stats.registrations, previous?.registrations],
      ['Asistieron', stats.attended, previous?.attended],
      ['Asistencia', showPercent(stats.attendance), previous && showPercent(previous.attendance)],
      ['Ocupación', showPercent(stats.occupancy), previous && showPercent(previous.occupancy)],
      ['Valoración', showRating(rated.value), ratedBefore && showRating(ratedBefore.value)],
    ] as [label: string, value: string | number, before: string | number | null | undefined][],
    byYear: keys[0]?.length === 4,
    byBucket: keys.map((key) => ({ key, label: bucketLabel(key), value: attendedIn(events, key) })),
    /** Lo mismo del periodo anterior, mes a mes, o nulo si no se puede comparar. */
    bucketsBefore: comparable ? oldKeys.map((key) => attendedIn(old!, key)) : null,
    capacity: total(events, (e) => e.capacity), capacityBefore: old && total(old, (e) => e.capacity),
    previous, ratedBefore, pending: total(events, (e) => e.pending),
    best: bestOf(keys.map((key) => ({ label: key.length === 4 ? key : longMonth.format(noon(`${key}-15`)), value: attendedIn(events, key) }))),
    heat: heatOf(events), bySport: sportTotals(events),
    byCenter: centers.map((c) => {
      const mine = events.filter((e) => e.centerId === c.id);
      const sum = (value: (e: PastEvent) => number) => total(mine, value);
      return {
        id: c.id, name: c.name, events: mine.length, registrations: sum((e) => e.registrations), capacity: sum((e) => e.capacity),
        attended: sum((e) => e.attended), marked: sum((e) => e.attended + e.absent), rated: rating(mine),
      };
    }).filter((c) => c.events),
    origins: [...origins].sort((a, b) => b[1] - a[1]),
    from: formatShort.format(noon(now.from)), to: formatShort.format(new Date(noon(now.to).getTime() - 864e5)),
  };
}
export type Stats = Awaited<ReturnType<typeof loadStats>>;

/** Asistencia de una actividad, de 0 a 1, o nulo si nadie está marcado. */
export const attendanceOf = (e: { attended: number; absent: number }) => (e.attended + e.absent ? e.attended / (e.attended + e.absent) : null);
export { percent, showPercent };
