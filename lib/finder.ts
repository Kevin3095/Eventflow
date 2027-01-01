// Buscador de la web pública. Los filtros viven en la dirección para poder compartir una búsqueda.
import { fromMadrid, plain } from './event-options.ts';

export const WHEN = { semana: 'Esta semana', finde: 'Este fin de semana', '30dias': 'Próximos 30 días' } as const;
export type When = keyof typeof WHEN;
export type Filters = { text: string; sport: string; center: string; when: When | ''; free: boolean };
export const NO_FILTERS: Filters = { text: '', sport: '', center: '', when: '', free: false };
export const PAGE = 12;

/** Lo que hace falta de una actividad para saber si encaja. */
export type Findable = {
  name: string; description: string; sportId: string | null; sportName: string | null; centerId: string;
  startsAt: Date; endsAt: Date; spots: number; availability: string;
};
export type Params = Record<string, string | string[] | undefined>;

const ID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
export function readFilters(params: Params): Filters {
  const one = (name: string) => { const value = params[name]; return typeof value === 'string' ? value.trim() : ''; };
  const id = (name: string) => (ID.test(one(name)) ? one(name).toLowerCase() : '');
  const when = one('cuando');
  return {
    text: one('buscar').slice(0, 80).replace(/\s+/g, ' '), sport: id('deporte'), center: id('centro'),
    when: Object.hasOwn(WHEN, when) ? when as When : '', free: one('libres') === '1',
  };
}
/** Cuántas se muestran: siempre páginas enteras. */
export const readShown = (params: Params) => {
  const n = typeof params.ver === 'string' && /^\d{1,4}$/.test(params.ver) ? Number(params.ver) : 0;
  return Math.max(1, Math.ceil(n / PAGE)) * PAGE;
};

export const isFiltered = (f: Filters) => Boolean(f.text || f.sport || f.center || f.when || f.free);

/** La lista de actividades. Sin nada más en la dirección, la portada es el mapa. */
export const LIST_URL = '/?vista=lista';
/** Un enlace con filtros, o con la vista pedida, lleva a la lista. */
export const wantsList = (params: Params) => params.vista === 'lista' || (params.vista !== 'mapa' && (isFiltered(readFilters(params)) || params.ver !== undefined));

/** El mapa, con una instalación o una actividad abierta, o solo las de un centro. `?centro=` a secas es la lista. */
export function mapUrl({ place, activity, form, someoneElse, center }: { place?: string; activity?: string;
  /** En el formulario para apuntarse. */
  form?: boolean; someoneElse?: boolean; center?: string }) {
  const query = new URLSearchParams();
  if (center) { query.set('vista', 'mapa'); query.set('centro', center); }
  if (activity) {
    query.set('actividad', activity);
    if (form) query.set('paso', 'inscripcion');
    if (someoneElse) query.set('otra', '1');
  } else if (place) query.set('instalacion', place);
  return query.size ? `/?${query}` : '/';
}

/** Cada ficha de actividad que se guarda en el navegador: con la cuenta abierta, apuntar a otra persona es distinta. */
export const activityKey = (id: string, someoneElse: boolean) => (someoneElse ? `${id}:otra` : id);

export function finderUrl(f: Filters, shown?: number) {
  const query = new URLSearchParams();
  if (f.text) query.set('buscar', f.text);
  if (f.sport) query.set('deporte', f.sport);
  if (f.center) query.set('centro', f.center);
  if (f.when) query.set('cuando', f.when);
  if (f.free) query.set('libres', '1');
  if (shown && shown > PAGE) query.set('ver', String(shown));
  if (!query.size || !isFiltered(f)) query.set('vista', 'lista');
  return `/?${query}`;
}

/** Principio y fin del periodo, en días de Madrid. El fin de semana es el que está en curso o el próximo. */
export function whenRange(when: When, now = new Date()): [from: Date, to: Date] {
  const today = now.toLocaleDateString('sv-SE', { timeZone: 'Europe/Madrid' });
  const weekday = (new Date(`${today}T00:00Z`).getUTCDay() + 6) % 7; // 0 = lunes
  const midnight = (days: number) =>
    fromMadrid(`${new Date(Date.parse(`${today}T00:00Z`) + days * 864e5).toISOString().slice(0, 10)}T00:00`)!;
  if (when === 'semana') return [now, midnight(7 - weekday)];
  if (when === 'finde') return [weekday < 5 ? midnight(5 - weekday) : now, midnight(7 - weekday)];
  return [now, midnight(31)];
}

export function matches(e: Findable, f: Filters, now = new Date()): boolean {
  if (f.sport && e.sportId !== f.sport) return false;
  if (f.center && e.centerId !== f.center) return false;
  if (f.free && !(e.spots > 0 && ['open', 'soon'].includes(e.availability))) return false;
  if (f.when) {
    const [from, to] = whenRange(f.when, now);
    if (e.startsAt >= to || e.endsAt <= from) return false;
  }
  if (f.text) {
    const text = plain(`${e.name} ${e.description} ${e.sportName ?? ''}`);
    if (!plain(f.text).split(' ').every((word) => text.includes(word))) return false;
  }
  return true;
}

/** «No hay bádminton este fin de semana» */
export function nothingFound(f: Filters, sport?: string, center?: string) {
  return [
    `No hay ${sport ? sport.toLowerCase() : 'actividades'}`,
    f.text && `con «${f.text}»`,
    f.free && 'con plazas libres',
    center && `en ${center}`,
    f.when && (f.when === '30dias' ? 'en los próximos 30 días' : WHEN[f.when].toLowerCase()),
  ].filter(Boolean).join(' ');
}
