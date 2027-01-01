// Gráficos de Estadísticas: cuándo viene más gente y qué deportes llenan más. Solo cuentan datos reales de actividades celebradas.
import type { SportLook } from './sport-options';
import type { PastEvent } from './stats';

type Counted = Pick<PastEvent, 'registrations' | 'attended' | 'absent' | 'pending'>;

/** Franjas del día, por la hora a la que empieza la actividad. */
export const BANDS = [
  { name: 'Mañana', when: 'por la mañana', until: 12 }, { name: 'Mediodía', when: 'a mediodía', until: 16 },
  { name: 'Tarde', when: 'por la tarde', until: 19 }, { name: 'Noche', when: 'por la noche', until: 24 },
] as const;
export const WEEKDAYS = ['lun', 'mar', 'mié', 'jue', 'vie', 'sáb', 'dom'] as const;
const LONG_DAYS = ['lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábados', 'domingos'];

/** Personas que asistieron en cada franja y día de la semana, con un tono de 0 (nadie) a 4 (lo más lleno). */
export function heatOf(events: Pick<PastEvent, 'weekday' | 'hour' | 'attended'>[]) {
  const values = BANDS.map(() => WEEKDAYS.map(() => 0));
  for (const e of events) values[BANDS.findIndex((b) => e.hour < b.until)][e.weekday - 1] += e.attended;
  const max = Math.max(...values.flat());
  const best = values.flatMap((row, band) => row.flatMap((n, day) => (max > 0 && n === max ? [`los ${LONG_DAYS[day]} ${BANDS[band].when}`] : [])));
  return {
    rows: BANDS.map((b, i) => ({ name: b.name, cells: values[i].map((n) => ({ value: n, tone: n ? Math.ceil((n / max) * 4) : 0 })) })),
    /** «Los jueves por la noche», o nulo si no ha venido nadie o hay demasiados empates. */
    best: best.length === 1 || best.length === 2 ? best.join(' y ').replace(/^l/, 'L') : null,
  };
}

export type SportTotal = Counted & { key: string; name: string; look: SportLook | null };
const MAX_SPORTS = 8;

/** Por deporte, de más a menos inscripciones. Los que no caben se suman en «Otros deportes». */
export function sportTotals(events: (Counted & Pick<PastEvent, 'sportId' | 'sportName' | 'look'>)[]): SportTotal[] {
  const add = (into: SportTotal, e: Counted) => { for (const key of ['registrations', 'attended', 'absent', 'pending'] as const) into[key] += e[key]; return into; };
  const empty = { registrations: 0, attended: 0, absent: 0, pending: 0 };
  const totals = new Map<string, SportTotal>();
  for (const e of events) {
    const key = e.sportId ?? 'ninguno';
    totals.set(key, add(totals.get(key) ?? { ...empty, key, name: e.sportName ?? 'Sin deporte', look: e.look }, e));
  }
  const sorted = [...totals.values()].filter((t) => t.registrations > 0).sort((a, b) => b.registrations - a.registrations || a.name.localeCompare(b.name, 'es'));
  if (sorted.length <= MAX_SPORTS) return sorted;
  return [...sorted.slice(0, MAX_SPORTS - 1), sorted.slice(MAX_SPORTS - 1).reduce(add, { ...empty, key: 'otros', name: 'Otros deportes', look: null })];
}
