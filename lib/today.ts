// Lo que pasa hoy, para la cabecera de Inicio.
import type { EventRow } from './events';
import type { Place } from './place-view';
import { NO_SPORT, type SportLook } from './sport-options.ts';

type Today = Pick<EventRow, 'id' | 'name' | 'status' | 'archived' | 'past' | 'registrations' | 'capacity' | 'placeId' | 'look' | 'local' | 'startsAt'>;
type Spot = Pick<Place, 'id' | 'name' | 'position'>;
export type TodayPin = SportLook & { id: string; eventId: string; name: string; text: string; x: number; y: number; /** Sin sitio para el nombre: solo el icono. */ small: boolean };

const LEFT = .36;
const NUMBERS = ['', 'una', 'dos', 'tres', 'cuatro', 'cinco', 'seis', 'siete', 'ocho', 'nueve', 'diez'];
const clock = (local: string) => local.slice(11).replace(/^0/, '');
const at = (local: string) => `${/T0?1:/.test(local) ? 'a la' : 'a las'} ${clock(local)}`;

/** `today` es el día de Madrid. Cuenta las publicadas que empiezan hoy, también las que ya han terminado. */
export function todayOf(events: Today[], places: Spot[], today: string, now = Date.now()) {
  const list = events.filter((e) => e.status === 'published' && !e.archived && e.local.startsAt.startsWith(today))
    .sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime());
  const people = list.reduce((sum, e) => sum + e.registrations, 0);
  const left = list.filter((e) => !e.past);
  const coming = left.find((e) => e.startsAt.getTime() > now);
  const signed = people === 1 ? '1 persona apuntada.' : people ? `${people} personas apuntadas.` : 'Aún no se ha apuntado nadie.';
  const text = !list.length ? null : !left.length ? `${signed} Ya ${list.length === 1 ? 'ha terminado' : 'han terminado'}.`
    : left.length === list.length && coming === list[0] ? `${signed} Se empieza ${at(list[0].local.startsAt)}.`
      : coming ? `${signed} La siguiente, ${at(coming.local.startsAt)}.` : `${signed} La última está en marcha.`;

  const pins: TodayPin[] = [];
  for (const place of places) {
    const here = list.filter((e) => e.placeId === place.id);
    // A la izquierda de la foto va el texto: lo de ahí se lee en «Lo siguiente».
    if (!place.position || place.position.x < LEFT || !here.length) continue;
    const shown = here.find((e) => !e.past) ?? here.at(-1)!;
    pins.push({
      ...(shown.look ?? NO_SPORT), id: place.id, eventId: shown.id, name: place.name, x: place.position.x, y: place.position.y, small: false,
      text: `${clock(shown.local.startsAt)} · ${shown.registrations} de ${shown.capacity}${here.length > 1 ? ` · y ${here.length - 1} más` : ''}`,
    });
  }
  // Dos instalaciones muy juntas: la segunda se queda en el icono para no tapar el nombre de la primera.
  for (const [i, pin] of pins.entries()) pin.small = pins.slice(0, i).some((p) => !p.small && Math.abs(p.x - pin.x) < .2 && Math.abs(p.y - pin.y) < .09);

  return {
    title: !list.length ? 'Hoy no hay actividades' : list.length === 1 ? 'Hoy hay una actividad' : `Hoy hay ${NUMBERS[list.length] ?? list.length} actividades`,
    text, pins,
    /** Donde se pasa lista: la primera que no ha terminado o, si ya han terminado todas, la última. */
    target: left[0]?.id ?? list.at(-1)?.id ?? null,
  };
}
