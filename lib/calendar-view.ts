// Fechas del calendario del panel. Los días son textos «2027-01-15» y las horas, las escritas en Madrid:
// así un cambio de hora no mueve nada de sitio.
import type { Category, EventStatus } from './event-options';
import type { Photo } from './photo-options';
import type { SportLook } from './sport-options';

export const VIEWS = { mes: 'Mes', semana: 'Semana', dia: 'Día', agenda: 'Agenda' } as const;
export type View = keyof typeof VIEWS;
export const isView = (value: unknown): value is View => typeof value === 'string' && Object.hasOwn(VIEWS, value);

const AGENDA_DAYS = 30;
const at = (day: string) => new Date(`${day}T00:00:00Z`);
export const isDay = (value: unknown): value is string => typeof value === 'string' && /^20\d\d-\d\d-\d\d$/.test(value)
  && !Number.isNaN(at(value).getTime()) && at(value).toISOString().slice(0, 10) === value;
export const addDays = (day: string, n: number) => new Date(at(day).getTime() + n * 864e5).toISOString().slice(0, 10);
const addMonths = (day: string, n: number) => {
  const [y, m] = day.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1 + n, 1)).toISOString().slice(0, 10);
};
/** El lunes de esa semana. */
const monday = (day: string) => addDays(day, -((at(day).getUTCDay() + 6) % 7));
/** Días desde `from` hasta el anterior a `to`. */
export const daysBetween = (from: string, to: string) => {
  const days: string[] = [];
  for (let day = from; day < to; day = addDays(day, 1)) days.push(day);
  return days;
};

const text = (day: string, options: Intl.DateTimeFormatOptions) => {
  const written = at(day).toLocaleDateString('es-ES', { ...options, timeZone: 'UTC' }).replace(',', '');
  return written.charAt(0).toUpperCase() + written.slice(1);
};
export const dayNumber = (day: string) => Number(day.slice(8));
/** «Viernes» */
export const weekday = (day: string) => text(day, { weekday: 'long' });
/** «Viernes 15 de enero» */
export const dayName = (day: string) => text(day, { weekday: 'long', day: 'numeric', month: 'long' });

function rangeName(from: string, last: string) {
  const sameYear = from.slice(0, 4) === last.slice(0, 4);
  const start = from.slice(0, 7) === last.slice(0, 7) ? String(dayNumber(from))
    : text(from, { day: 'numeric', month: 'long', ...(!sameYear && { year: 'numeric' }) });
  return `${start} a ${text(last, { day: 'numeric', month: 'long', year: 'numeric' })}`;
}

export type Period = {
  title: string; unit: string;
  /** Días del periodo. `to` no se incluye. */
  from: string; to: string;
  /** Días que se dibujan: el mes completa sus semanas. */
  gridFrom: string; gridTo: string;
  previous: string; next: string;
};

export function periodOf(view: View, day: string): Period {
  const make = (title: string, unit: string, from: string, to: string, previous: string, next: string, gridFrom = from, gridTo = to) =>
    ({ title, unit, from, to, previous, next, gridFrom, gridTo });
  switch (view) {
    case 'mes': {
      const from = addMonths(day, 0);
      const to = addMonths(day, 1);
      return make(text(from, { month: 'long', year: 'numeric' }), 'Mes', from, to, addMonths(day, -1), to, monday(from), addDays(monday(addDays(to, -1)), 7));
    }
    case 'semana': {
      const from = monday(day);
      const to = addDays(from, 7);
      return make(rangeName(from, addDays(from, 6)), 'Semana', from, to, addDays(from, -7), to);
    }
    case 'dia': return make(text(day, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }), 'Día', day, addDays(day, 1), addDays(day, -1), addDays(day, 1));
    default: {
      const to = addDays(day, AGENDA_DAYS);
      return make(rangeName(day, addDays(to, -1)), 'Periodo', day, to, addDays(day, -AGENDA_DAYS), to);
    }
  }
}

/** Un evento tal como lo dibuja el calendario. Las fechas locales son «2027-01-15T18:30», en hora de Madrid. */
export type CalendarItem = {
  id: string; name: string; category: Category; sportId: string | null; centerId: string; centerName: string; location: string;
  placeId: string | null; seriesId: string | null;
  startsAt: string; endsAt: string; registrationOpensAt: string; registrationDeadline: string;
  /** «Viernes 15 de enero, de 18:30 a 20:30» */
  when: string;
  status: EventStatus; capacity: number; registrations: number; waiting: number; past: boolean; started: boolean;
  createdBy: string | null; photo: Photo | null;
  /** Aspecto y foto de su deporte. La foto se usa si la actividad no tiene la suya. */
  look: SportLook | null; sportPhoto: Photo | null; clashes: { id: string; name: string; status: EventStatus; when: string }[];
};

/** Último día que ocupa. Si termina a medianoche, el anterior. */
const lastDay = (e: Pick<CalendarItem, 'startsAt' | 'endsAt'>) => {
  const day = e.endsAt.slice(0, 10);
  return e.endsAt.endsWith('T00:00') && day > e.startsAt.slice(0, 10) ? addDays(day, -1) : day;
};
export const occupies = (e: Pick<CalendarItem, 'startsAt' | 'endsAt'>, day: string) => e.startsAt.slice(0, 10) <= day && day <= lastDay(e);
export const during = (e: Pick<CalendarItem, 'startsAt' | 'endsAt'>, from: string, to: string) => e.startsAt.slice(0, 10) < to && lastDay(e) >= from;

const clock = (local: string) => local.slice(11).replace(/^0/, '');
/** Hora de inicio, o lo que toca si viene de otro día. */
export const startLabel = (e: Pick<CalendarItem, 'startsAt'>, day: string) => (e.startsAt.slice(0, 10) === day ? clock(e.startsAt) : 'Sigue');
/** «18:30 a 20:30», «Desde las 22:00», «Hasta las 2:00» o «Todo el día». */
export function hoursLabel(e: Pick<CalendarItem, 'startsAt' | 'endsAt'>, day: string) {
  const starts = e.startsAt.slice(0, 10) === day;
  const ends = lastDay(e) === day;
  if (starts && ends) return `${clock(e.startsAt)} a ${clock(e.endsAt)}`;
  if (starts) return `Desde las ${clock(e.startsAt)}`;
  return ends && !e.endsAt.endsWith('T00:00') ? `Hasta las ${clock(e.endsAt)}` : 'Todo el día';
}

const minutes = (local: string) => Number(local.slice(11, 13)) * 60 + Number(local.slice(14, 16));
/** Lo más corto que se puede leer. */
const SHORTEST = 40;
export type Slot = { id: string; start: number; end: number; lane: number; lanes: number };

/** Sitio de cada evento en la columna de un día. Los que se pisan se reparten el ancho. */
export function placeInDay(events: CalendarItem[], day: string): Slot[] {
  const slots = events.filter((e) => occupies(e, day)).map((e) => {
    const start = e.startsAt.slice(0, 10) < day ? 0 : minutes(e.startsAt);
    const end = e.endsAt.slice(0, 10) > day ? 1440 : minutes(e.endsAt);
    const from = Math.min(start, 1440 - SHORTEST);
    return { id: e.id, start: from, end: Math.max(end, from + SHORTEST), lane: 0, lanes: 1 };
  }).sort((a, b) => a.start - b.start || b.end - a.end);
  let group: Slot[] = [];
  let until = 0;
  const close = () => { const lanes = Math.max(0, ...group.map((s) => s.lane)) + 1; for (const s of group) s.lanes = lanes; group = []; };
  for (const slot of slots) {
    if (slot.start >= until) close();
    const busy = new Set(group.filter((s) => s.end > slot.start).map((s) => s.lane));
    while (busy.has(slot.lane)) slot.lane += 1;
    group.push(slot);
    until = Math.max(until, slot.end);
  }
  close();
  return slots;
}

/** Horas que se dibujan: de 9 a 22, o más si hace falta. */
export const hoursFor = (slots: Slot[]) => ({
  first: Math.min(9, ...slots.map((s) => Math.floor(s.start / 60))), last: Math.max(22, ...slots.map((s) => Math.ceil(s.end / 60))),
});

/** Pasa el inicio a otro día sin cambiar la hora. */
export const onDay = (local: string, day: string) => `${day}${local.slice(10)}`;
/** Mueve una fecha lo mismo que el inicio, en hora escrita. */
export const shifted = (local: string, from: string, to: string) => {
  const time = Date.parse(`${local}Z`) + Date.parse(`${to}Z`) - Date.parse(`${from}Z`);
  return Number.isNaN(time) ? '' : new Date(time).toISOString().slice(0, 16);
};
