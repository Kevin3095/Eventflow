// Filtros del calendario. Los comparten la pantalla y la descarga.
import { CATEGORIES, type Category } from './event-options';
import { isUuid } from './events';

export type CalendarFilter = { centro?: string; deporte?: string; categoria?: Category; organiza?: string };

export function readCalendarFilter(get: (key: string) => unknown): CalendarFilter {
  const id = (key: string) => { const value = get(key); return isUuid(value) ? value : undefined; };
  const category = get('categoria');
  return {
    centro: id('centro'), deporte: id('deporte'), organiza: id('organiza'),
    categoria: typeof category === 'string' && Object.hasOwn(CATEGORIES, category) ? category as Category : undefined,
  };
}

export const passes = (f: CalendarFilter, e: { centerId: string; sportId: string | null; category: Category; createdBy: string | null }) =>
  (!f.centro || e.centerId === f.centro) && (!f.deporte || e.sportId === f.deporte)
  && (!f.categoria || e.category === f.categoria) && (!f.organiza || e.createdBy === f.organiza);

export const filterQuery = (f: CalendarFilter) => Object.fromEntries(Object.entries(f).filter(([, value]) => value)) as Record<string, string>;
