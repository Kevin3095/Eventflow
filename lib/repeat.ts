// Fechas de una actividad que se repite. Los días son textos «2027-01-15», en hora de Madrid. También se usa en el navegador.
export const FREQUENCIES = { weekly: 'Cada semana', biweekly: 'Cada dos semanas', monthly: 'Cada mes' } as const;
export type Frequency = keyof typeof FREQUENCIES;
export const isFrequency = (value: unknown): value is Frequency => typeof value === 'string' && Object.hasOwn(FREQUENCIES, value);

/** Cuándo se abre la inscripción de cada fecha. */
export const OPENINGS = { 7: '7 días antes de cada fecha', 0: 'Ya, para todas las fechas', 14: '14 días antes de cada fecha' } as const;
/** La inscripción se cierra estas horas antes de cada fecha. */
export const CLOSES_HOURS = 2;

/** Del 1 (lunes) al 7 (domingo). */
export const WEEKDAYS = ['lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado', 'domingo'];
const ORDINALS = ['primer', 'segundo', 'tercer', 'cuarto', 'último'];

const at = (day: string) => new Date(`${day}T00:00:00Z`);
const iso = (date: Date) => date.toISOString().slice(0, 10);
const plus = (day: string, n: number) => iso(new Date(at(day).getTime() + n * 864e5));
export const weekdayOf = (day: string) => at(day).getUTCDay() || 7;
/** Qué jueves del mes es: del 1 al 4, o 5 si es el último de un mes con cinco. */
const ordinalOf = (day: string) => Math.ceil(Number(day.slice(8)) / 7);

/** El último día que se puede elegir: seis meses después del primero. */
export function lastRepeat(from: string) {
  const [y, m, d] = from.split('-').map(Number);
  const end = new Date(Date.UTC(y, m - 1 + 6, 1));
  const days = new Date(Date.UTC(end.getUTCFullYear(), end.getUTCMonth() + 1, 0)).getUTCDate();
  return iso(new Date(Date.UTC(end.getUTCFullYear(), end.getUTCMonth(), Math.min(d, days))));
}

export type Rule = { frequency: Frequency; weekdays: number[] };

/** Días que tocan desde `from` hasta `until`, los dos incluidos. Cada mes: el mismo jueves del mes que el primero. */
export function repeatDays({ frequency, weekdays }: Rule, from: string, until: string): string[] {
  const limit = until < lastRepeat(from) ? until : lastRepeat(from);
  const days: string[] = [];
  if (frequency === 'monthly') {
    const nth = ordinalOf(from), weekday = weekdayOf(from);
    for (let i = 0; i <= 6; i++) {
      const first = new Date(Date.UTC(Number(from.slice(0, 4)), Number(from.slice(5, 7)) - 1 + i, 1));
      const start = plus(iso(first), (weekday - weekdayOf(iso(first)) + 7) % 7);
      let day = plus(start, (nth - 1) * 7);
      if (day.slice(0, 7) !== iso(first).slice(0, 7)) day = plus(day, -7);
      if (day >= from && day <= limit) days.push(day);
    }
    return days;
  }
  const monday = plus(from, 1 - weekdayOf(from));
  for (let day = from; day <= limit; day = plus(day, 1)) {
    const week = Math.floor((at(day).getTime() - at(monday).getTime()) / (7 * 864e5));
    if (weekdays.includes(weekdayOf(day)) && (frequency === 'weekly' || week % 2 === 0)) days.push(day);
  }
  return days;
}

const join = (items: string[]) => new Intl.ListFormat('es', { type: 'conjunction' }).format(items);

/** «Cada martes y jueves», «Cada dos semanas, en jueves» o «El segundo jueves de cada mes». `days`: sus fechas. */
export function repeatLabel({ frequency, weekdays }: Rule, days: string[]): string {
  // La más tardía de su mes distingue «el último» de «el cuarto».
  const day = [...days].sort((a, b) => a.slice(8).localeCompare(b.slice(8))).at(-1)!;
  if (frequency === 'monthly') return `El ${ORDINALS[ordinalOf(day) - 1]} ${WEEKDAYS[weekdayOf(day) - 1]} de cada mes`;
  const names = [...weekdays].sort((a, b) => a - b).map((n) => WEEKDAYS[n - 1]);
  if (names.length === 7 && frequency === 'weekly') return 'Cada día';
  return frequency === 'weekly' ? `Cada ${join(names)}` : `Cada dos semanas, en ${join(names)}`;
}

/** Suma minutos a una hora escrita, sin zona: las 18:00 siguen siendo las 18:00 aunque cambie la hora. */
export const shiftLocal = (local: string, minutes: number) => new Date(Date.parse(`${local}Z`) + minutes * 6e4).toISOString().slice(0, 16);
export const minutesBetween = (from: string, to: string) => (Date.parse(`${to}Z`) - Date.parse(`${from}Z`)) / 6e4;

/** «1 fecha» o «6 fechas». */
export const countDates = (n: number) => (n === 1 ? '1 fecha' : `${n} fechas`);
