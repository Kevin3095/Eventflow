// Periodos de Estadísticas. Las fechas son días de Madrid (AAAA-MM-DD); el final no se incluye.
export const PERIODS = {
  '6m': { label: 'Últimos 6 meses', before: 'los seis meses anteriores' },
  '30d': { label: 'Últimos 30 días', before: 'los 30 días anteriores' },
  este: { label: 'Este año', before: 'las mismas fechas del año pasado' },
  pasado: { label: 'Año pasado', before: 'el año anterior a ese' },
  todo: { label: 'Todo', before: null },
} as const;
export type Period = keyof typeof PERIODS;
export type Range = { from: string; to: string };

const iso = (year: number, month: number, day: number) => new Date(Date.UTC(year, month, day)).toISOString().slice(0, 10);
export const madridToday = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Madrid' }).format(new Date());

/** Periodo elegido y el anterior con el que se compara. «Todo» empieza en `first` y no se compara. */
export function periodRange(period: Period, today: string, first = today): { now: Range; before: Range | null } {
  const [y, month, d] = today.split('-').map(Number);
  const m = month - 1;
  const tomorrow = iso(y, m, d + 1);
  const range = (from: string, to: string, prevFrom: string, prevTo = from) =>
    ({ now: { from, to }, before: { from: prevFrom, to: prevTo } });
  switch (period) {
    case '6m': return range(iso(y, m - 5, 1), tomorrow, iso(y, m - 11, 1));
    case '30d': return range(iso(y, m, d - 29), tomorrow, iso(y, m, d - 59));
    case 'este': return range(iso(y, 0, 1), tomorrow, iso(y - 1, 0, 1), iso(y - 1, m, d + 1));
    case 'pasado': return range(iso(y - 1, 0, 1), iso(y, 0, 1), iso(y - 2, 0, 1));
    default: return { now: { from: first, to: tomorrow }, before: null };
  }
}

/** Meses del periodo (AAAA-MM), también los vacíos; o años (AAAA) si pasa de doce meses. */
export function buckets({ from, to }: Range): string[] {
  const last = new Date(Date.parse(to) - 864e5).toISOString().slice(0, 7);
  const months: string[] = [];
  for (let [y, m] = from.split('-').map(Number); iso(y, m - 1, 1).slice(0, 7) <= last; m += 1) months.push(iso(y, m - 1, 1).slice(0, 7));
  return months.length > 12 ? [...new Set(months.map((month) => month.slice(0, 4)))] : months;
}
